// Sandboxed verification runner: executes the project verifier in a secret-free,
// network-free Docker container (CI --mode docker) or stripped local child (--mode local).
import { spawn, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import {
  FileLimitError, ITEM_ID_RE, PINNED_IMAGE_RE, decodeUtf8, finish,
  isMainModule, loadProject, readBaseJson, readBoundedFile, safeText, validateSandbox,
} from './lib/common.mjs';
import { parseStrictJson } from './lib/strict-json.mjs';
import { verifyReceiptDetails } from './receipt.mjs';

const SHA256_RE = /^[a-f0-9]{64}(?![\s\S])/;
const ALLOWED_VERDICT_KEYS = new Set(['stage', 'item_id', 'accepted', 'bundle_sha256', 'summary', 'reason', 'stats']);

export function buildDockerArgs({ project, inputDir, baseDir, outDir, itemId, bundleSha256, containerName }) {
  const s = project.sandbox;
  validateSandbox(s);
  const tmpfsMb = s.tmpfs_mb ?? 64;
  return [
    'run', '--rm', '--init', '--name', containerName,
    '--network=none', '--read-only', '--cap-drop=ALL', '--security-opt=no-new-privileges:true',
    '--user=65532:65532',
    `--pids-limit=${s.pids_limit}`,
    `--cpus=${s.cpus}`,
    `--memory=${s.memory_mb}m`,
    `--memory-swap=${s.memory_mb}m`,
    `--tmpfs=/tmp:rw,noexec,nosuid,size=${tmpfsMb}m`,
    `--mount=type=bind,source=${resolve(inputDir)},target=/work/input,readonly`,
    `--mount=type=bind,source=${resolve(baseDir)},target=/work/base,readonly`,
    `--mount=type=bind,source=${resolve(outDir)},target=/work/out`,
    '-e', 'DESK_SANDBOX=1',
    '-e', `DESK_ITEM_ID=${itemId}`,
    '-e', `DESK_BUNDLE_SHA256=${bundleSha256}`,
    '-e', `DESK_STAGE=${s.stage}`,
    '-e', 'HOME=/tmp',
    '-e', 'TMPDIR=/tmp',
    s.image,
    ...s.command,
  ];
}

function killGroup(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return;
  try { process.kill(-pid, 'SIGKILL'); } catch { /* already exited */ }
  try { process.kill(pid, 'SIGKILL'); } catch { /* already exited */ }
}

function forceRemoveContainer(name, dockerBin = 'docker') {
  if (!name) return;
  try {
    spawnSync(dockerBin, ['rm', '-f', name], {
      stdio: 'ignore', timeout: 10_000,
      env: { PATH: process.env.PATH || '/usr/local/bin:/usr/bin:/bin' },
    });
  } catch { /* best effort */ }
}

export function runBoundedProcess({ command, args, env, cwd, timeoutMs, maxOutputBytes, containerName = null, dockerBin = 'docker' }) {
  return new Promise((resolvePromise) => {
    const startedAt = Date.now();
    let totalBytes = 0;
    let budgetExceeded = null;
    let settled = false;
    let child;
    try {
      child = spawn(command, args, { cwd, env, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (error) {
      resolvePromise({ ok: false, code: null, signal: null, budget: 'spawn_error', reason: `sandbox failed to start (${safeText(error.message, 120)})` });
      return;
    }
    const terminate = (budget, reason) => {
      if (budgetExceeded) return;
      budgetExceeded = { budget, reason };
      killGroup(child.pid);
      if (containerName) forceRemoveContainer(containerName, dockerBin);
    };
    const timer = setTimeout(() => terminate('timeout', `sandbox exceeded wall-clock limit (${Math.ceil(timeoutMs / 1000)}s)`), timeoutMs);
    timer.unref?.();
    const onData = (chunk) => {
      totalBytes += chunk.length;
      if (totalBytes > maxOutputBytes) terminate('output_limit', `sandbox exceeded output limit (max ${maxOutputBytes} bytes)`);
    };
    child.stdout?.on('data', onData);
    child.stderr?.on('data', onData);
    const done = (code, signal, spawnErr = null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      killGroup(child.pid);
      const elapsedMs = Date.now() - startedAt;
      if (spawnErr) return resolvePromise({ ok: false, code: null, signal: null, budget: 'spawn_error', reason: safeText(spawnErr.message, 120), elapsedMs });
      if (budgetExceeded) return resolvePromise({ ok: false, code, signal, budget: budgetExceeded.budget, reason: budgetExceeded.reason, elapsedMs });
      if (signal === 'SIGKILL' || code === 137) return resolvePromise({ ok: false, code, signal, budget: 'resource_limit', reason: 'sandbox was killed (resource limit exceeded)', elapsedMs });
      if (code !== 0 || signal !== null) return resolvePromise({ ok: false, code, signal, budget: 'nonzero_exit', reason: `sandbox exited with status ${code ?? signal}`, elapsedMs });
      resolvePromise({ ok: true, code: 0, signal: null, budget: null, reason: null, elapsedMs });
    };
    child.on('error', (err) => done(null, null, err));
    child.on('close', (code, signal) => done(code, signal, null));
  });
}

export function parseSandboxVerdict(verdictPath, { maxBytes, expectedStage, expectedItemId, expectedBundleSha256 }) {
  let rawBytes;
  try {
    rawBytes = readBoundedFile(verdictPath, maxBytes, 'sandbox verdict', { nonExecutable: true, allowEmpty: false });
  } catch (error) {
    if (error instanceof FileLimitError) throw new Error(`sandbox verdict exceeded limit (max ${maxBytes} bytes)`);
    throw new Error(`missing or unreadable sandbox verdict (${safeText(error.message, 120)})`);
  }
  const decoded = decodeUtf8(rawBytes);
  if (decoded.reason) throw new Error(`sandbox verdict UTF-8 error: ${decoded.reason}`);
  const parsed = parseStrictJson(decoded.text, { maxDepth: 6, unsignedIntegers: false });
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('sandbox verdict must be a JSON object');
  for (const k of Object.keys(parsed)) if (!ALLOWED_VERDICT_KEYS.has(k)) throw new Error(`sandbox verdict contains unknown key ${k}`);
  if (typeof parsed.accepted !== 'boolean') throw new Error('sandbox verdict missing boolean accepted');
  if (parsed.stage !== expectedStage) throw new Error('sandbox verdict stage does not match configured stage');
  if (typeof parsed.item_id !== 'string' || ITEM_ID_RE.exec(parsed.item_id)?.[0] !== parsed.item_id || parsed.item_id !== expectedItemId) {
    throw new Error('sandbox verdict item_id does not match gate item');
  }
  if (typeof parsed.bundle_sha256 !== 'string' || !SHA256_RE.test(parsed.bundle_sha256) || parsed.bundle_sha256 !== expectedBundleSha256) {
    throw new Error('sandbox verdict bundle_sha256 does not match re-derived input hash');
  }
  return parsed;
}

function stageSingleFileInput(outDir, gate) {
  const inputDir = join(outDir, 'sandbox-input');
  mkdirSync(inputDir, { recursive: true, mode: 0o755 });
  const dest = join(inputDir, gate.file);
  copyFileSync(join(outDir, gate.file), dest);
  chmodSync(dest, 0o444);
  return inputDir;
}

export async function runSandboxStage({ project, gate, outDir, baseDir, mode = 'docker', localCommand = null, dockerBin = 'docker', timeoutMsOverride = null }) {
  validateSandbox(project.sandbox);
  const s = project.sandbox;
  const { itemId, bundleSha256 } = verifyReceiptDetails({ out: outDir, project, gate });

  if (gate.kind === 'remove') {
    const verdict = { stage: s.stage, item_id: itemId, accepted: true, kind: 'remove', image: s.image, summary: `authorized removal of ${gate.path}` };
    finish(outDir, verdict);
    return { ok: true, verdict };
  }

  const inputDir = gate.slot_kind === 'bundle' ? join(outDir, 'input') : stageSingleFileInput(outDir, gate);
  const sandboxOutDir = join(outDir, 'sandbox-out');
  mkdirSync(sandboxOutDir, { recursive: true, mode: 0o700 });
  if (mode === 'docker') chmodSync(sandboxOutDir, 0o733);
  const timeoutMs = timeoutMsOverride ?? s.timeout_seconds * 1000;

  let runResult;
  if (mode === 'docker') {
    if (!PINNED_IMAGE_RE.test(s.image)) throw new Error('sandbox image must be pinned with @sha256');
    const containerName = `desk-sbx-${randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const args = buildDockerArgs({ project, inputDir, baseDir, outDir: sandboxOutDir, itemId, bundleSha256, containerName });
    runResult = await runBoundedProcess({
      command: dockerBin, args, cwd: outDir, timeoutMs, maxOutputBytes: s.max_output_bytes, containerName, dockerBin,
      env: { PATH: process.env.PATH || '/usr/local/bin:/usr/bin:/bin', ...(process.env.DOCKER_HOST ? { DOCKER_HOST: process.env.DOCKER_HOST } : {}) },
    });
  } else if (mode === 'local') {
    const tmpDir = mkdtempSync(join(outDir, 'sandbox-tmp-'));
    const resolvedBase = resolve(baseDir);
    const cmd = localCommand ?? s.command.map((arg, idx) => {
      if (idx === 0 && arg === 'node') return process.execPath;
      return arg.startsWith('/work/base/') ? join(resolvedBase, arg.slice('/work/base/'.length)) : arg;
    });
    const strippedEnv = {
      PATH: '/usr/local/bin:/usr/bin:/bin',
      HOME: tmpDir,
      TMPDIR: tmpDir,
      DESK_SANDBOX: '1',
      DESK_NO_NETWORK: '1',
      DESK_ITEM_ID: itemId,
      DESK_BUNDLE_SHA256: bundleSha256,
      DESK_STAGE: s.stage,
      DESK_INPUT_DIR: resolve(inputDir),
      DESK_BASE_DIR: resolvedBase,
      DESK_OUT_DIR: resolve(sandboxOutDir),
    };
    try {
      runResult = await runBoundedProcess({ command: cmd[0], args: cmd.slice(1), env: strippedEnv, cwd: tmpDir, timeoutMs, maxOutputBytes: s.max_output_bytes });
    } finally {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  } else {
    throw new Error(`unsupported sandbox mode: ${mode}`);
  }

  if (!runResult.ok && runResult.budget !== 'nonzero_exit') {
    const verdict = { stage: s.stage, item_id: itemId, accepted: false, bundle_sha256: bundleSha256, image: s.image, budget: runResult.budget, reason: runResult.reason };
    finish(outDir, verdict);
    return { ok: false, verdict, runResult };
  }

  let parsed;
  try {
    parsed = parseSandboxVerdict(join(sandboxOutDir, 'sandbox-verdict.json'), {
      maxBytes: s.max_verdict_bytes, expectedStage: s.stage, expectedItemId: itemId, expectedBundleSha256: bundleSha256,
    });
  } catch (error) {
    const reason = !runResult.ok ? `${runResult.reason}; ${safeText(error.message, 120)}` : safeText(error.message, 180);
    const verdict = { stage: s.stage, item_id: itemId, accepted: false, bundle_sha256: bundleSha256, image: s.image, reason };
    finish(outDir, verdict);
    return { ok: false, verdict, runResult };
  }

  const accepted = runResult.ok && parsed.accepted === true;
  const verdict = {
    stage: s.stage, item_id: itemId, accepted, bundle_sha256: bundleSha256, image: s.image,
    ...(parsed.summary ? { summary: safeText(parsed.summary, 200) } : {}),
    ...(!accepted ? { reason: safeText(parsed.reason ?? runResult.reason ?? 'sandbox rejected submission', 200) } : {}),
    ...(parsed.stats && typeof parsed.stats === 'object' ? { stats: parsed.stats } : {}),
  };
  finish(outDir, verdict);
  return { ok: accepted, verdict, runResult };
}

async function main() {
  let outDir;
  try {
    const { values } = parseArgs({
      options: { project: { type: 'string' }, gate: { type: 'string' }, base: { type: 'string' }, out: { type: 'string' }, mode: { type: 'string' } },
    });
    outDir = values.out;
    if (!values.project || !values.gate || !values.base || !outDir) throw new Error('sandbox requires --project, --gate, --base and --out');
    const project = loadProject(values.project);
    const gate = readBaseJson(values.gate, { unsignedIntegers: false });
    const res = await runSandboxStage({ project, gate, outDir, baseDir: values.base, mode: values.mode || 'docker' });
    return res.ok ? 0 : 1;
  } catch (error) {
    return finish(outDir, { stage: 'sandbox', accepted: false, reason: safeText(error.message) });
  }
}

if (isMainModule(import.meta)) process.exitCode = await main();
