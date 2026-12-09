import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { buildDataCatalog } from '../tools/remix/build-data-catalog.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

test('buildDataCatalog emits all CC0-1.0 records including pre-merge additions, CSV/NDJSON exports, and harm_notice', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'tax-atlas-cat-'));
  try {
    const dirs = readdirSync(join(ROOT, 'data'))
      .filter((d) => /^r\d{3}$/.test(d) && existsSync(join(ROOT, 'data', d, 'data.json')))
      .sort();
    const creditsDoc = JSON.parse(readFileSync(join(ROOT, 'desk/credits.json'), 'utf8'));
    for (const id of dirs) {
      if (!creditsDoc.items[id]) {
        creditsDoc.items[id] = { maker: '~premerge-tester', makers: ['~premerge-tester'] };
      }
    }
    const creditsPath = join(tmp, 'credits.json');
    writeFileSync(creditsPath, JSON.stringify(creditsDoc, null, 2));

    const cat = buildDataCatalog({
      root: ROOT,
      siteDir: tmp,
      commit: 'a'.repeat(40),
      creditsPath,
    });
    assert.equal(cat.schema, 'loopfunder-data-catalog-v1');
    assert.equal(cat.counts.records, dirs.length);
    assert.ok(cat.counts.records >= 36);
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
