import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  buildCpaCsvExport,
  buildCpaMarkdownChecklist,
  categorizeExpenses,
  DISCLAIMER_LINE,
  parseCsvText,
  REVIEW_BADGE,
  SAMPLE_FREELANCER_CSV,
} from '../tools/csv-categorizer.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const RULES = readdirSync(join(ROOT, 'data'))
  .filter((d) => /^r\d{3}$/.test(d) && existsSync(join(ROOT, 'data', d, 'data.json')))
  .sort()
  .map((id) => JSON.parse(readFileSync(join(ROOT, 'data', id, 'data.json'), 'utf8')));

test('parseCsvText parses sample freelancer CSV and quoted fields accurately', () => {
  const txs = parseCsvText(SAMPLE_FREELANCER_CSV);
  assert.equal(txs.length, 19);
  assert.equal(txs[0].description, 'GITHUB INC SAN FRANCISCO CA');
  assert.equal(txs[0].amount, 20);

  const quoted = 'Date,Merchant,Amount\n2026-04-01,"Bistro, Grill & Cafe","-120.50"\n2026-04-02,"Client Deposit","2500.00"\n';
  const parsed = parseCsvText(quoted);
  assert.equal(parsed.length, 1, 'positive deposit skipped when expenses are negative');
  assert.equal(parsed[0].description, 'Bistro, Grill & Cafe');
  assert.equal(parsed[0].amount, 120.5);
});

test('categorizeExpenses applies 50% meals cap, mixed-use allocation, and flags unmatched rows', () => {
  const txs = parseCsvText(SAMPLE_FREELANCER_CSV);
  const res = categorizeExpenses(txs, RULES, { mixedUsePct: 60 });

  assert.equal(res.totals.rowCount, 19);
  assert.equal(res.totals.unmatchedCount, 1);
  assert.equal(res.totals.mealFlagCount, 2);
  assert.ok(res.totals.mixedUseFlagCount >= 2);
  assert.ok(res.totals.capitalFlagCount >= 1);

  const dinner = res.items.find((i) => i.description.includes('BISTRO CLIENT DINNER'));
  assert.equal(dinner.rule_id, 'r019');
  assert.equal(dinner.treatment_flag, 'fifty_percent_meals');
  assert.equal(dinner.estimated_deductible, 82);

  const fiber = res.items.find((i) => i.description.includes('GOOGLE FIBER'));
  assert.equal(fiber.rule_id, 'r020');
  assert.equal(fiber.estimated_deductible, 42); // 70 * 60%
});

test('CPA Markdown and CSV exports include mandatory review badge, disclaimer, and irs.gov citations', () => {
  const res = categorizeExpenses(parseCsvText(SAMPLE_FREELANCER_CSV), RULES, { mixedUsePct: 70 });
  const md = buildCpaMarkdownChecklist(res);
  assert.ok(md.includes(REVIEW_BADGE));
  assert.ok(md.includes(DISCLAIMER_LINE));
  assert.ok(md.includes('https://www.irs.gov/'));
  assert.ok(md.includes('https://policyengine.org'));
  assert.ok(md.includes('50% MEAL CAP'));

  const csv = buildCpaCsvExport(res);
  const lines = csv.trim().split('\n');
  assert.equal(lines.length, 20); // header + 19 rows
  assert.ok(lines[1].includes(REVIEW_BADGE));
});
