import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { evaluateTestVector, verifySubmission } from '../tools/desk-check/data-file.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

test('all 36 merged rules (r001..r036) pass verifySubmission and executable test_vectors', () => {
  const dirs = readdirSync(join(ROOT, 'data'))
    .filter((d) => /^r\d{3}$/.test(d) && existsSync(join(ROOT, 'data', d, 'data.json')))
    .sort();
  assert.equal(dirs.length, 36, 'expected 36 verified rules');
  assert.equal(dirs[0], 'r001');
  assert.equal(dirs[35], 'r036');

  for (const id of dirs) {
    const raw = readFileSync(join(ROOT, 'data', id, 'data.json'), 'utf8');
    const verdict = verifySubmission({ itemId: id, text: raw });
    assert.equal(verdict.accepted, true, `${id} rejected: ${verdict.reason}`);
    const doc = JSON.parse(raw);
    for (const vec of doc.test_vectors) {
      const computed = evaluateTestVector(vec);
      assert.ok(Math.abs(computed - vec.deductible_amount) <= 0.01, `${id} vector mismatch: ${computed} vs ${vec.deductible_amount}`);
    }
  }
});

test('all 60 desk/items specs exist (36 merged + 24 open r037..r060) and desk/credits.json covers r001..r036', () => {
  const specs = readdirSync(join(ROOT, 'desk/items')).filter((n) => n.endsWith('.json')).sort();
  assert.equal(specs.length, 60);
  const credits = JSON.parse(readFileSync(join(ROOT, 'desk/credits.json'), 'utf8'));
  assert.equal(credits.schema, 'loopfunder-desk-credits-v1');
  assert.equal(Object.keys(credits.items).length, 36);
  for (let i = 1; i <= 36; i += 1) {
    const id = `r${String(i).padStart(3, '0')}`;
    assert.equal(credits.items[id]?.maker, '~tax-atlas-curator');
  }
});

test('valid fixture passes and invalid fixture fails verifySubmission', () => {
  const validRaw = readFileSync(join(ROOT, 'fixtures/valid/data.json'), 'utf8');
  const invalidRaw = readFileSync(join(ROOT, 'fixtures/invalid/data.json'), 'utf8');
  assert.equal(verifySubmission({ itemId: 'r001', text: validRaw }).accepted, true);
  assert.equal(verifySubmission({ itemId: 'r001', text: invalidRaw }).accepted, false);
});

test('verifier rejects non-gov source_url and bad test_vector math', () => {
  const validDoc = JSON.parse(readFileSync(join(ROOT, 'fixtures/valid/data.json'), 'utf8'));
  const nonGov = { ...validDoc, source_url: 'https://example.com/tax-tips' };
  const r1 = verifySubmission({ itemId: 'r001', text: JSON.stringify(nonGov, null, 2) + '\n' });
  assert.equal(r1.accepted, false);
  assert.match(r1.reason, /official \.gov/i);

  const badMath = {
    ...validDoc,
    test_vectors: [
      { ...validDoc.test_vectors[0], deductible_amount: 99999 },
      validDoc.test_vectors[1],
    ],
  };
  const r2 = verifySubmission({ itemId: 'r001', text: JSON.stringify(badMath, null, 2) + '\n' });
  assert.equal(r2.accepted, false);
  assert.match(r2.reason, /does not match evaluated formula/i);
});
