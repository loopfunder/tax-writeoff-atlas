// Local contributor and CI-free verifier: enforces slot path containment and runs the project checker.
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, readdirSync, realpathSync } from 'node:fs';
import { extname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import {
  DEFAULT_MAX_BUNDLE_FILES, FileLimitError, computeBundleDigest, decodeUtf8,
  finish, isMainModule, isProtected, isSafeBundleRelPath, isSafePath,
  loadProject, matchSlot, readBoundedFile, safeText,
} from './lib/common.mjs';
import { verifySubmission } from './data-file.mjs';

const BINARY_AUDIO_EXTS = new Set(['.wav', '.ogg', '.flac']);

export function readLocalSlot(root, file, project) {
  const path = relative(root, file).split(sep).join('/');
  const bad = isSafePath(path);
  if (bad) throw new Error(`bad path: ${bad}`);
  if (isProtected(project, path)) throw new Error(`path ${path} is protected`);
  const match = matchSlot(project, path);
  if (!match || match.slot.kind === 'bundle') throw new Error(`not a slot path this project accepts: ${path}`);
  let current = root;
  const parts = path.split('/');
  for (const [i, segment] of parts.entries()) {
    current = join(current, segment);
    const st = lstatSync(current);
    if (st.isSymbolicLink()) throw new Error('the slot path must not contain a symlink');
    if (i < parts.length - 1 && (!st.isDirectory() || existsSync(join(current, '.git')))) {
      throw new Error('the slot path must not traverse a submodule or non-directory');
    }
    if (i === parts.length - 1 && !st.isFile()) throw new Error('the slot must be a regular file');
  }
  if (realpathSync(file) !== join(realpathSync(root), path)) throw new Error('the file resolved outside its slot path');
  let bytes;
  try {
    bytes = readBoundedFile(file, match.slot.max_bytes, { nonExecutable: true });
  } catch (error) {
    if (error instanceof FileLimitError) throw new Error(`too large to verify: file exceeds ${match.slot.max_bytes} bytes`);
    throw error;
  }
  if (!bytes.length) throw new Error('file is empty');
  const decoded = decodeUtf8(bytes);
  if (decoded.reason) throw new Error(decoded.reason);
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  const fileName = parts[parts.length - 1];
  const files = [{ rel: fileName, path, bytes: bytes.length, sha256, text: decoded.text }];
  return { root, file, path, slotKind: 'file', itemId: match.itemId, groups: match.groups, text: decoded.text, files, bundleSha256: computeBundleDigest(files) };
}

export function readLocalBundle(root, slotDirAbs, project) {
  const slotPath = relative(root, slotDirAbs).split(sep).join('/');
  const bad = isSafePath(slotPath);
  if (bad) throw new Error(`bad path: ${bad}`);
  if (isProtected(project, slotPath)) throw new Error(`path ${slotPath} is protected`);
  let current = root;
  for (const segment of slotPath.split('/')) {
    current = join(current, segment);
    const st = lstatSync(current);
    if (st.isSymbolicLink()) throw new Error('the slot path must not contain a symlink');
    if (!st.isDirectory() || existsSync(join(current, '.git'))) throw new Error('the bundle slot must be a plain directory');
  }
  if (realpathSync(slotDirAbs) !== join(realpathSync(root), slotPath)) throw new Error('the bundle directory resolved outside its slot path');

  const rawFiles = [];
  function walk(absDir, prefix) {
    for (const name of readdirSync(absDir).sort()) {
      const fullAbs = join(absDir, name);
      const st = lstatSync(fullAbs);
      if (st.isSymbolicLink()) throw new Error(`bundle must not contain a symlink: ${name}`);
      if (name.startsWith('.')) throw new Error(`dotfiles are forbidden in bundles: ${name}`);
      const rel = prefix ? `${prefix}/${name}` : name;
      if (st.isDirectory()) walk(fullAbs, rel);
      else if (st.isFile()) rawFiles.push({ rel, abs: fullAbs });
      else throw new Error(`bundle entry must be a regular file: ${rel}`);
    }
  }
  walk(slotDirAbs, '');
  if (!rawFiles.length) throw new Error('bundle directory is empty');

  let slot = null;
  let itemId = null;
  let groups = null;
  let totalBytes = 0;
  const seenFolded = new Set();
  const files = [];
  rawFiles.sort((a, b) => Buffer.compare(Buffer.from(a.rel, 'utf8'), Buffer.from(b.rel, 'utf8')));

  for (const { rel, abs } of rawFiles) {
    const badRel = isSafeBundleRelPath(rel);
    if (badRel) throw new Error(`bad bundle path (${rel}): ${badRel}`);
    const fullRel = `${slotPath}/${rel}`;
    if (isProtected(project, fullRel)) throw new Error(`path ${fullRel} is protected`);
    const m = matchSlot(project, fullRel);
    if (!m || m.slot.kind !== 'bundle' || m.slotDir !== slotPath) throw new Error(`not a bundle slot path this project accepts: ${fullRel}`);
    if (itemId === null) { slot = m.slot; itemId = m.itemId; groups = m.groups; }
    else if (m.itemId !== itemId) throw new Error('bundle files must belong to one slot');
    const maxFiles = slot.max_files ?? DEFAULT_MAX_BUNDLE_FILES;
    if (rawFiles.length > maxFiles) throw new Error(`bundle has too many files (${rawFiles.length}, max ${maxFiles})`);
    const folded = rel.toLowerCase();
    if (seenFolded.has(folded)) throw new Error(`duplicate or case-colliding bundle path: ${rel}`);
    seenFolded.add(folded);

    let bytes;
    try {
      bytes = readBoundedFile(abs, slot.max_bytes - totalBytes, { nonExecutable: true });
    } catch (error) {
      if (error instanceof FileLimitError) throw new Error(`too large to verify: bundle exceeds ${slot.max_bytes} bytes`);
      throw error;
    }
    if (!bytes.length) throw new Error(`file is empty: ${rel}`);
    let text = null;
    if (!BINARY_AUDIO_EXTS.has(extname(rel).toLowerCase())) {
      const decoded = decodeUtf8(bytes);
      if (decoded.reason) throw new Error(`${rel}: ${decoded.reason}`);
      text = decoded.text;
    }
    totalBytes += bytes.length;
    files.push({ rel, path: fullRel, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex'), text });
  }
  return { root, dir: slotDirAbs, path: slotPath, slotKind: 'bundle', itemId, groups, files, totalBytes, bundleSha256: computeBundleDigest(files) };
}

async function main() {
  try {
    const { positionals } = parseArgs({ allowPositionals: true });
    if (positionals.length !== 1) throw new Error('usage: node tools/desk-check/local.mjs <slot file or bundle directory>');
    const root = fileURLToPath(new URL('../../', import.meta.url));
    const target = resolve(positionals[0]);
    const project = loadProject(join(root, 'desk/project.json'));
    const st = lstatSync(target);
    const submission = st.isDirectory() ? readLocalBundle(root, target, project) : readLocalSlot(root, target, project);
    console.log(`Slot: ${submission.path} | Pull request title must be exactly: ${submission.itemId}`);
    return finish(null, verifySubmission(submission));
  } catch (error) {
    return finish(null, { accepted: false, reason: safeText(error.message) });
  }
}

if (isMainModule(import.meta)) process.exitCode = await main();
