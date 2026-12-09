// Entry point executed inside the sandbox container (or directly for Rung 0 file projects).
import { createHash } from 'node:crypto';
import { lstatSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { parseArgs } from 'node:util';
import {
  ITEM_ID_RE, computeBundleDigest, decodeUtf8, finish, isMainModule,
  readBaseJson, safeText,
} from './lib/common.mjs';
import { STAGE, verifySubmission } from './data-file.mjs';

const BINARY_AUDIO_EXTS = new Set(['.wav', '.ogg', '.flac']);

function loadInputDir(root, prefix = '') {
  const out = [];
  for (const name of readdirSync(root).sort()) {
    const full = join(root, name);
    const st = lstatSync(full);
    if (st.isSymbolicLink()) throw new Error('symlink found in sandbox input');
    const rel = prefix ? `${prefix}/${name}` : name;
    if (st.isDirectory()) {
      out.push(...loadInputDir(full, rel));
    } else if (st.isFile()) {
      const buf = readFileSync(full);
      let text = null;
      if (!BINARY_AUDIO_EXTS.has(extname(rel).toLowerCase())) {
        const decoded = decodeUtf8(buf);
        if (decoded.reason) throw new Error(`${rel}: ${decoded.reason}`);
        text = decoded.text;
      }
      out.push({
        rel,
        bytes: buf.length,
        sha256: createHash('sha256').update(buf).digest('hex'),
        text,
      });
    }
  }
  return out;
}

export function main() {
  const { values } = parseArgs({
    options: { gate: { type: 'string' }, base: { type: 'string' }, out: { type: 'string' } },
    strict: false,
  });

  // Direct non-sandbox mode (Rung 0 file slots): invoked with --gate --base --out
  if (values.gate && values.out) {
    const gate = readBaseJson(values.gate, { unsignedIntegers: false });
    if (gate.kind === 'remove') {
      return finish(values.out, {
        stage: STAGE,
        item_id: gate.item_id,
        accepted: true,
        kind: 'remove',
        summary: `authorized removal of ${gate.path}`,
      });
    }
    const rawBuf = readFileSync(join(values.out, gate.file));
    const decoded = decodeUtf8(rawBuf);
    if (decoded.reason) {
      return finish(values.out, { stage: STAGE, item_id: gate.item_id, bundle_sha256: gate.bundle_sha256 ?? '', accepted: false, reason: decoded.reason });
    }
    const res = verifySubmission({
      itemId: gate.item_id,
      text: decoded.text,
      files: [{ rel: gate.file, bytes: rawBuf.length, sha256: gate.sha256, text: decoded.text }],
      bundleSha256: gate.bundle_sha256 ?? '',
    });
    return finish(values.out, res);
  }

  // Sandboxed container mode
  const inputDir = process.env.DESK_INPUT_DIR || '/work/input';
  const outDir = process.env.DESK_OUT_DIR || '/work/out';
  const itemId = process.env.DESK_ITEM_ID || '';
  if (!ITEM_ID_RE.test(itemId)) throw new Error('missing or invalid DESK_ITEM_ID');

  const files = loadInputDir(inputDir);
  const bundleSha256 = computeBundleDigest(files);
  const res = verifySubmission({
    itemId,
    files,
    text: files.length === 1 ? files[0].text : undefined,
    bundleSha256,
  });

  const verdict = {
    stage: STAGE,
    item_id: itemId,
    accepted: res.accepted === true,
    bundle_sha256: bundleSha256,
    ...(res.summary ? { summary: res.summary } : {}),
    ...(res.reason ? { reason: res.reason } : {}),
    ...(res.stats ? { stats: res.stats } : {}),
  };
  writeFileSync(join(outDir, 'sandbox-verdict.json'), `${JSON.stringify(verdict, null, 2)}\n`);
  return verdict.accepted ? 0 : 1;
}

if (isMainModule(import.meta)) {
  try {
    process.exitCode = main();
  } catch (error) {
    const outDir = process.env.DESK_OUT_DIR || '/work/out';
    const itemId = process.env.DESK_ITEM_ID || 'unknown';
    const verdict = {
      stage: STAGE,
      item_id: itemId,
      bundle_sha256: process.env.DESK_BUNDLE_SHA256 || '',
      accepted: false,
      reason: safeText(error.message, 180),
    };
    try { writeFileSync(join(outDir, 'sandbox-verdict.json'), `${JSON.stringify(verdict, null, 2)}\n`); } catch { /* ignore */ }
    process.exitCode = 1;
  }
}
