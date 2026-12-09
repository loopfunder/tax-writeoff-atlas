#!/usr/bin/env node
// Deterministic 100-point quality rubric scorer for tax-writeoff-atlas (data-atlas).
// Reads a submission strictly as untrusted JSON data (no code execution).
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const MAX_BYTES = 16 * 1024 * 1024;
const ALLOWED_LICENCES = new Set(['CC0-1.0']);

export function scoreSubmission(targetPath) {
  const resolved = resolve(targetPath);
  const isDir = statSync(resolved).isDirectory();
  const filePath = isDir ? join(resolved, 'data.json') : resolved;
  const st = statSync(filePath);
  if (!st.isFile() || st.size > MAX_BYTES) throw new Error('Submission file missing or oversized');
  const raw = readFileSync(filePath, 'utf8');
  const doc = JSON.parse(raw);

  if ('data-atlas' === 'pose-set') {
    const partPath = join(isDir ? resolved : dirname(filePath), 'part.json');
    const part = existsSync(partPath) ? JSON.parse(readFileSync(partPath, 'utf8')) : {};
    const licenceOk = ALLOWED_LICENCES.has(part.licence);
    const attestedOk = part.attested_original === true;
    const kf = Array.isArray(doc.keyframes) ? doc.keyframes : [];
    const fpsOk = doc.fps === 24;
    const advice = [];
    if (!licenceOk) advice.push('Set part.json licence to CC0-1.0.');
    if (!attestedOk) advice.push('Set part.json attested_original to true.');
    if (kf.length < 3) advice.push('Include at least 3 keyframes (neutral, hold, neutral).');
    if (!fpsOk) advice.push('Set pose.json fps to 24.');
    const score = (licenceOk ? 25 : 0) + (attestedOk ? 25 : 0) + (kf.length >= 3 ? 35 : kf.length >= 1 ? 15 : 0) + (fpsOk ? 15 : 0);
    return {
      project: 'tax-writeoff-atlas',
      preset: 'studio_dramatic',
      score,
      tier: score >= 85 ? 'Ready for Review' : score >= 65 ? 'Needs Attestation' : 'Needs Polish',
      metrics: { keyframes: kf.length, fps: doc.fps ?? null, licenceOk, attestedOk, bytes: st.size },
      advice,
    };
  }

  if ('data-atlas' === 'data-atlas') {
    const licenceOk = ALLOWED_LICENCES.has(doc.licence);
    const attestedOk = doc.attested_original === true;
    const keys = Object.keys(doc);
    const sorted = [...keys].sort().every((k, i) => k === keys[i]);
    const hasTrailingNewline = raw.endsWith('\n');
    const sizeOk = st.size <= 65536;
    const advice = [];
    if (!licenceOk) advice.push('Set licence to CC0-1.0.');
    if (!attestedOk) advice.push('Set attested_original to true.');
    if (!sorted) advice.push('Sort top-level JSON keys deterministically for blind agreement.');
    if (!hasTrailingNewline) advice.push('End the canonical file with a single trailing newline.');
    if (!sizeOk) advice.push('Keep canonical file at or under 65536 bytes.');
    const score = (licenceOk ? 25 : 0) + (attestedOk ? 25 : 0) + (sorted ? 25 : 0) + (hasTrailingNewline ? 10 : 0) + (sizeOk ? 15 : 0);
    return {
      project: 'tax-writeoff-atlas',
      preset: 'studio_dramatic',
      score,
      tier: score >= 85 ? 'Canonical Ready' : score >= 65 ? 'Needs Cleanup' : 'Needs Polish',
      metrics: { keys: keys.length, sorted, hasTrailingNewline, licenceOk, attestedOk, bytes: st.size },
      advice,
    };
  }

  if ('data-atlas' === 'audio-bank') {
    const licenceOk = ALLOWED_LICENCES.has(doc.licence);
    const attestedOk = doc.attested_original === true;
    const assets = Array.isArray(doc.assets) ? doc.assets : (doc.sha256 ? [doc] : []);
    const hasAudio = assets.some((a) => typeof a?.media_type === 'string' && ['audio/wav', 'audio/ogg', 'audio/flac'].includes(a.media_type));
    const hasMeta = typeof doc.title === 'string' && doc.title.length >= 3;
    const advice = [];
    if (!licenceOk) advice.push('Set manifest.json licence to CC0-1.0.');
    if (!attestedOk) advice.push('Set manifest.json attested_original to true.');
    if (!hasAudio) advice.push('Include WAV, OGG, or FLAC audio asset metadata.');
    if (!hasMeta) advice.push('Provide a descriptive sound title.');
    const score = (licenceOk ? 25 : 0) + (attestedOk ? 25 : 0) + (hasAudio ? 35 : 0) + (hasMeta ? 15 : 0);
    return {
      project: 'tax-writeoff-atlas',
      preset: 'studio_dramatic',
      score,
      tier: score >= 85 ? 'Ready for Review' : score >= 65 ? 'Needs Attestation' : 'Needs Polish',
      metrics: { assets: assets.length, licenceOk, attestedOk, hasAudio, bytes: st.size },
      advice,
    };
  }

  if ('file' === 'file') {
    const kf = Array.isArray(doc.keyframes) ? doc.keyframes : [];
    const hasMeta = typeof doc.title === 'string' && doc.title.length >= 3;
    const smoothScore = kf.length >= 4 ? 40 : kf.length >= 2 ? 25 : 5;
    const lensScore = doc.lens_mm >= 24 && doc.lens_mm <= 105 ? 30 : 15;
    const lightingScore = typeof doc.lighting === 'string' ? 30 : 10;
    const score = Math.min(100, smoothScore + lensScore + lightingScore - (hasMeta ? 0 : 10));
    return {
      project: 'tax-writeoff-atlas',
      preset: 'studio_dramatic',
      score,
      tier: score >= 85 ? 'Rung 3 Showcase' : score >= 65 ? 'Rung 2 Cycles' : 'Needs Polish',
      metrics: { keyframes: kf.length, bytes: st.size },
      advice: kf.length < 4 ? ['Add at least 4 smooth camera keyframes for cinematic pacing.'] : [],
    };
  }

  const meshes = Array.isArray(doc.meshes) ? doc.meshes : [];
  const materials = Array.isArray(doc.materials) ? doc.materials : [];
  const images = Array.isArray(doc.images) ? doc.images : [];
  const accessors = Array.isArray(doc.accessors) ? doc.accessors : [];

  let triangles = 0;
  let hasNormals = false;
  let hasUVs = false;
  for (const m of meshes) {
    for (const p of m.primitives || []) {
      const attrs = p.attributes || {};
      if (attrs.NORMAL != null) hasNormals = true;
      if (attrs.TEXCOORD_0 != null) hasUVs = true;
      if (p.indices != null && accessors[p.indices]) triangles += Math.floor((accessors[p.indices].count || 0) / 3);
      else if (attrs.POSITION != null && accessors[attrs.POSITION]) triangles += Math.floor((accessors[attrs.POSITION].count || 0) / 3);
    }
  }

  let texturedMats = 0;
  let normalMappedMats = 0;
  let metallicRoughnessMats = 0;
  let clearcoatMats = 0;
  let flatMats = 0;
  for (const mat of materials) {
    const pbr = mat.pbrMetallicRoughness || {};
    const hasBaseTex = !!pbr.baseColorTexture;
    const hasMRTex = !!pbr.metallicRoughnessTexture;
    const hasNorm = !!mat.normalTexture;
    const hasCC = !!(mat.extensions && mat.extensions.KHR_materials_clearcoat);
    if (hasBaseTex || hasMRTex) texturedMats++;
    if (hasNorm) normalMappedMats++;
    if (hasMRTex || (typeof pbr.metallicFactor === 'number' && pbr.metallicFactor > 0.2)) metallicRoughnessMats++;
    if (hasCC) clearcoatMats++;
    if (!hasBaseTex && !hasMRTex && !hasNorm) flatMats++;
  }

  const geoPts = Math.min(25,
    (triangles >= 8000 ? 12 : triangles >= 3000 ? 8 : triangles >= 1000 ? 4 : 1) +
    (meshes.length >= 6 ? 5 : meshes.length >= 3 ? 3 : 1) +
    (hasNormals ? 4 : 0) + (hasUVs ? 4 : 0));
  const texPts = Math.min(35,
    (images.length >= 4 ? 14 : images.length >= 2 ? 9 : images.length >= 1 ? 5 : 0) +
    (texturedMats >= 3 ? 11 : texturedMats >= 1 ? 6 : 0) +
    (normalMappedMats >= 2 ? 10 : normalMappedMats >= 1 ? 6 : 0));
  const matPts = Math.min(25,
    (materials.length >= 5 ? 10 : materials.length >= 3 ? 6 : materials.length >= 2 ? 3 : 1) +
    (metallicRoughnessMats >= 2 ? 8 : metallicRoughnessMats >= 1 ? 4 : 0) +
    (clearcoatMats >= 1 ? 4 : 0) + (flatMats < materials.length ? 3 : 0));
  const rungPts = Math.min(15,
    (images.length > 0 && hasUVs ? 8 : 0) +
    (triangles >= 6000 && materials.length >= 4 ? 7 : triangles >= 2500 ? 3 : 0));

  const score = geoPts + texPts + matPts + rungPts;
  const tier = score >= 85 ? 'Rung 3 Showcase' : score >= 65 ? 'Rung 2 PBR' : score >= 40 ? 'Rung 1 Procedural' : 'Needs Polish';
  const advice = [];
  if (images.length === 0) advice.push('Add baked PBR image textures (albedo, roughness, normal) instead of flat single-color materials.');
  if (normalMappedMats === 0) advice.push('Add normal or bump maps to primary materials for crisp surface grain under Cycles lighting.');
  if (!hasUVs) advice.push('UV-unwrap meshes so baked PBR maps project cleanly without stretching.');
  if (triangles < 5000) advice.push('Increase silhouette detail with bevels, trim, and smooth curves (target 8k+ triangles).');
  if (materials.length < 4) advice.push('Separate the piece into at least 4 physically distinct materials.');

  return {
    project: 'tax-writeoff-atlas',
    preset: 'studio_dramatic',
    score,
    tier,
    breakdown: { geometry: geoPts, textures: texPts, materials: matPts, readiness: rungPts },
    metrics: { triangles, meshes: meshes.length, materials: materials.length, images: images.length, hasUVs, hasNormals, bytes: st.size },
    advice,
  };
}

if (process.argv[1] && realpathSync(resolve(process.argv[1])) === realpathSync(fileURLToPath(import.meta.url))) {
  const target = process.argv[2];
  if (!target) {
    console.error('Usage: node tools/gauntlet-rubric.mjs <slot-path> [--markdown]');
    process.exit(2);
  }
  const r = scoreSubmission(target);
  if (process.argv.includes('--markdown')) {
    console.log(`### Gauntlet Visual & PBR Rubric (${r.project})\n`);
    console.log(`**Score:** ${r.score} / 100 — **${r.tier}** (` + r.preset + `)\n`);
    for (const a of r.advice) console.log('- ' + a);
  } else {
    console.log(JSON.stringify(r, null, 2));
  }
}
