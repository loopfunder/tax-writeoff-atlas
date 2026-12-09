import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { buildDataCatalog } from '../tools/remix/build-data-catalog.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

test('buildDataCatalog emits 36 verified CC0-1.0 records, CSV/NDJSON exports, and harm_notice', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'tax-atlas-cat-'));
  try {
    const cat = buildDataCatalog({
      root: ROOT,
      siteDir: tmp,
      commit: 'a'.repeat(40),
      creditsPath: join(ROOT, 'desk/credits.json'),
    });
    assert.equal(cat.schema, 'loopfunder-data-catalog-v1');
    assert.equal(cat.counts.records, 36);
    assert.equal(cat.counts.slots, 60);
    assert.match(cat.harm_notice || '', /MACHINE-CHECKED · PENDING CPA REVIEW/);
    assert.ok(cat.exports.csv.bytes > 1000);
    assert.ok(cat.exports.ndjson.bytes > 10000);
    assert.equal(cat.records[0].id, 'r001');
    assert.equal(cat.records[0].maker, '~tax-atlas-curator');
    assert.equal(cat.records[0].licence, 'CC0-1.0');
    assert.ok(cat.records[0].thumbnail?.url?.endsWith('thumbs/r001.svg'));
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});
