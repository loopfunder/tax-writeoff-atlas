import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { VENDOR_OR_MODEL_RE } from '../tools/remix/lib.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

test('client-side CSV categorizer and index.html perform zero external financial uploads', () => {
  const catSrc = readFileSync(join(ROOT, 'tools/csv-categorizer.mjs'), 'utf8');
  assert.doesNotMatch(catSrc, /\bfetch\s*\(|\bXMLHttpRequest\b|\bnavigator\.sendBeacon\b|\bWebSocket\b/);

  const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
  assert.doesNotMatch(html, /\bfetch\s*\(|\bXMLHttpRequest\b|\bnavigator\.sendBeacon\b|\bWebSocket\b/);
  assert.ok(html.includes('MACHINE-CHECKED · PENDING CPA REVIEW'));
  assert.ok(html.includes('Informational deduction reference &amp; receipt organizer citing official IRS publications — not tax advice.')
    || html.includes('Informational deduction reference & receipt organizer citing official IRS publications — not tax advice.'));
});

test('zero disallowed vendor/model strings across rules, index.html, README, and use.txt', () => {
  for (const rel of ['README.md', 'use.txt', 'index.html', 'docs/QUALITY-GAUNTLET.md']) {
    let text = readFileSync(join(ROOT, rel), 'utf8');
    if (rel === 'index.html') {
      text = text.replace(/<style[\s\S]*?<\/style>/gi, '').replace(/style="[^"]*"/gi, '');
    }
    assert.doesNotMatch(text, VENDOR_OR_MODEL_RE, `disallowed vendor/model string in ${rel}`);
  }
  const dirs = readdirSync(join(ROOT, 'data')).filter((d) => /^r\d{3}$/.test(d));
  for (const id of dirs) {
    const p = join(ROOT, 'data', id, 'data.json');
    if (!existsSync(p)) continue;
    const text = readFileSync(p, 'utf8');
    assert.doesNotMatch(text, VENDOR_OR_MODEL_RE, `disallowed vendor/model string in data/${id}/data.json`);
  }
});
