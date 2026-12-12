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
  parseStatement,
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

function charge(description, amount, notes = '', date = '2026-06-14') {
  return { description, amount, notes, date };
}

test('an explicit 0% share stays zero while an absent or invalid share needs review', () => {
  const rows = [charge('GOOGLE FIBER', 70)];
  const zero = categorizeExpenses(rows, RULES, { mixedUsePct: 0 });
  assert.equal(zero.totals.mixedUsePct, 0);
  assert.equal(zero.items[0].estimated_deductible, 0);
  assert.equal(zero.totals.estimatedDeductibleTotal, 0);
  for (const mixedUsePct of [undefined, null, '', ' ', -1, 101, NaN, Infinity]) {
    const result = categorizeExpenses(rows, RULES, { mixedUsePct });
    assert.equal(result.items[0].estimated_deductible, null, 'invalid or missing share was priced');
    assert.equal(result.totals.estimatedDeductibleTotal, null);
    assert.equal(result.totals.reviewCount, 1);
  }
});

test('gifts are reviewed per recipient and year, with the 2026 other expenses reference', () => {
  const original = structuredClone(RULES);
  const result = categorizeExpenses([
    charge('GIFT BASKET', 80, 'Client gift'),
    charge('Second client gift', 18),
    charge('Client gift', 5, 'Gift wrap and postage'),
  ], RULES);
  for (const row of result.items) {
    assert.equal(row.rule_id, 'r037');
    assert.equal(row.estimated_deductible, null, 'a statement cannot identify the remaining annual limit');
    assert.match(row.flag_note, /\$25.*recipient.*year/i);
    assert.match(row.schedule_c_line, /27b/);
    assert.match(row.form_reference, /48/);
    assert.doesNotMatch(row.form_reference, /27a/);
  }
  assert.equal(result.summaryByRule[0].gross_total, 103);
  assert.equal(result.summaryByRule[0].deductible_total, null);
  assert.equal(result.totals.reviewCount, 3);
  assert.deepEqual(RULES, original, 'raw credited rules must remain intact');
});

test('traffic penalties and mileage prompts never become a percentage of a bank charge', () => {
  for (const description of ['Parking ticket', 'City parking fine', 'Delivery parking fee penalty', 'MileIQ mileage', 'Parking at regular workplace']) {
    const item = categorizeExpenses([charge(description, 80)], RULES, { mixedUsePct: 100 }).items[0];
    assert.equal(item.estimated_deductible, null, description);
    assert.match(item.flag_note, /fine|penalt|miles|commut/i);
  }
});

test('special elections, returns and adjustments are never booked as ordinary bank deductions', () => {
  const cases = [
    ['Apple Store', 'r006'], ['Best Buy', 'r008'], ['Loan interest charge', 'r010'],
    ['Startup cost', 'r021'], ['Uncollectible invoice', 'r024'], ['Home office simplified', 'r025'],
    ['Mortgage interest', 'r026'], ['Estimated tax', 'r027'], ['Kaiser', 'r028'],
    ['Solo 401k', 'r030'], ['Section 199A', 'r032'], ['NY DTF', 'r034'],
    ['Trade association dues', 'r042'],
  ];
  const rows = cases.map(([description]) => charge(description, 500));
  const result = categorizeExpenses(rows, RULES, { mixedUsePct: 75 });
  for (const [index, row] of result.items.entries()) {
    assert.equal(row.rule_id, cases[index][1], row.description);
    assert.equal(row.estimated_deductible, null, row.description);
    assert.ok(row.flag_note.length > 20);
  }
  assert.equal(result.totals.reviewCount, cases.length);
  assert.equal(result.totals.estimatedDeductibleTotal, null);
  assert.match(result.items.find((it) => it.rule_id === 'r008').schedule_c_line, /27b/);
  assert.match(result.items.find((it) => it.rule_id === 'r032').schedule_c_line, /13b/);
});

test('explicit personal expenses, ambiguous meals and prior-year receipts do not inflate the estimate', () => {
  const result = categorizeExpenses([
    charge('Google Ads', 100),
    charge('Google Ads', 75, 'personal purchase'),
    charge('Google Ads', 20, '', '2025-12-31'),
    charge('STARBUCKS', 10),
    charge('Bistro meeting', 30, 'employee cafeteria'),
    charge('Unidentified transaction', 50),
  ], RULES);
  assert.deepEqual(result.items.map((it) => it.estimated_deductible), [100, null, null, null, null, null]);
  assert.equal(result.totals.estimatedDeductibleTotal, 100);
  assert.equal(result.totals.grossTotal, 285);
  assert.equal(result.totals.reviewCount, 5);
  assert.equal(result.totals.reviewGross, 185);
  const ads = result.summaryByRule.find((r) => r.rule_id === 'r001');
  assert.equal(ads.deductible_total, 100);
  assert.equal(ads.review_count, 2);
});

test('exports keep unpriced rows distinct from a real zero and include the filing authority', () => {
  const rows = [charge('Client gift', 80), charge('Google Fiber', 50), charge('Estimated tax', 100)];
  const result = categorizeExpenses(rows, RULES, { mixedUsePct: 0 });
  const csv = buildCpaCsvExport(result).trim().split('\n');
  assert.match(csv[1], /80\.00,,r037/);
  assert.match(csv[2], /50\.00,0\.00,r020/);
  assert.ok(csv[1].includes('https://www.irs.gov/instructions/i1040sc'));
  const md = buildCpaMarkdownChecklist(result);
  assert.ok(md.includes('Client gift') && md.includes('Estimated tax'));
  assert.match(md, /Client gift \| \$80\.00 \| Review/);
  assert.match(md, /Google Fiber \| \$50\.00 \| \$0\.00/);
  assert.doesNotMatch(md, /27a/);
  assert.match(md, /https:\/\/www\.irs\.gov\/instructions\/i1040sc/);
});

test('meal estimates round half cents once and flag unconfirmed business purpose', () => {
  const result = categorizeExpenses([charge('Client dinner', 10.03), charge('Coffee', 10.03)], RULES);
  assert.equal(result.items[0].estimated_deductible, 5.02);
  assert.equal(result.items[1].estimated_deductible, null);
  assert.equal(result.totals.estimatedDeductibleTotal, 5.02);
});

test('named credit columns cannot masquerade as expenses, even with credit first or zero placeholders', () => {
  const csv = [
    'Transaction Type,Posted Date,Description,Credit Amount,Debit Amount',
    'Deposit,01/04/2026,Google Ads refund,200.00,0.00',
    'Payment,01/05/2026,Google Ads,0.00,42.10',
    'Payment,01/06/2026,Google Fiber,,($5.50)',
    'Payment,01/07/2026,Google Ads,,"$1,123.45"',
  ].join('\n');
  const rows = parseCsvText(csv);
  assert.deepEqual(rows.map((r) => [r.date, r.amount]), [
    ['01/05/2026', 42.10], ['01/06/2026', 5.50], ['01/07/2026', 1123.45],
  ]);
  assert.deepEqual(parseCsvText('Description,Credit Amount\nGoogle Ads,44'), []);
  assert.equal(parseCsvText('Description,Amount\nGoogle Ads,44')[0].amount, 44, 'positive-only card statements still work');
});

test('malformed amounts are never parsed as partial or exponential charges', () => {
  const csv = 'Date,Description,Amount\n2026-01-01,Google Ads,12oops\n2026-01-02,Google Ads,1e3\n2026-01-03,Google Ads,"1,2"\n2026-01-04,Google Ads,"-$1,020.30"\n';
  const expenses = parseCsvText(csv);
  assert.deepEqual(expenses.map((r) => r.amount), [1020.30]);
  const malformed = 'Description,Amount\nGoogle Ads,12oops\nGoogle Ads,1e3\nGoogle Ads,"1,2"';
  assert.deepEqual(parseCsvText(malformed), []);
});

test('the longest matching keyword cannot silently override a gift or a short prior-year date', () => {
  const result = categorizeExpenses([
    charge('Gift card', 80, 'Google Workspace'),
    charge('Google Ads', 40, 'Gifts for clients'),
    charge('Google Ads', 10, '', '12/31/25'),
    charge('Google Ads', 15, '', '1/1/26'),
  ], RULES, { mixedUsePct: 100 });
  assert.deepEqual(result.items.map((i) => i.estimated_deductible), [null, null, null, 15]);
  assert.match(result.items[0].flag_note, /\$25/);
  assert.match(result.items[2].flag_note, /year/);
});

test('the description and transaction direction cannot be confused with the debit column', () => {
  for (const header of ['Transaction Type', 'Debit/Credit']) {
    const rows = parseCsvText([
      'Posted Date,Charge Description,' + header + ',Amount',
      '1/1/26,Google Ads,Credit,220.00',
      '1/2/26,Google Fiber,Debit,70.00',
      '1/3/26,Google Ads,CR,55.00',
      '1/4/26,Google Ads,DR,35.00',
    ].join('\n'));
    assert.deepEqual(rows.map((r) => [r.date, r.description, r.amount]), [
      ['1/2/26', 'Google Fiber', 70], ['1/4/26', 'Google Ads', 35],
    ]);
  }
});

test('a missing amount column or an unterminated quoted field cannot leave a partial import', () => {
  assert.deepEqual(parseCsvText('Date,Description,Amount\n2026-01-01,Google Ads,40\n2026-02-01,"Google Ads,80'), []);
  assert.deepEqual(parseCsvText('Date,Description,Balance\n2026-01-01,Google Ads,1200'), []);
});

test('the worksheet reconciles imported expenses against the original CSV row count', () => {
  const statement = parseStatement('Date,Description,Amount\n1/2/26,Google Ads,-10\n1/3/26,Refund,10\n1/4/26,Google Fiber,-4x');
  assert.equal(statement.inputRows, 3);
  assert.equal(statement.transactions.length, 1);
  const result = categorizeExpenses(statement.transactions, RULES, { inputRows: statement.inputRows });
  assert.match(buildCpaMarkdownChecklist(result), /1 of 3/);
});

test('preserve statement labels as text when opening a worksheet in a spreadsheet', () => {
  const row = { date: '2026-02-01', description: '=2+2', notes: '+ branch, west', amount: 25 };
  const statement = categorizeExpenses([row], RULES);
  const csv = buildCpaCsvExport(statement);
  assert.ok(csv.includes("2026-02-01,'=2+2,\"'+ branch, west\",25.00,,"), csv);
  assert.equal(statement.items[0].description, '=2+2');
  const invoice = { ...row, date: '@unknown', description: '  -credit', notes: 'vendor "A"' };
  assert.ok(buildCpaCsvExport(categorizeExpenses([invoice], RULES)).includes("'@unknown,'  -credit,\"vendor \"\"A\"\"\""));
});

test('keep multiline merchant text and statement dates in one checklist row', () => {
  const row = { date: 'April | May', description: 'North | South\n<Branch> [B](C)', notes: '', amount: 25 };
  const text = buildCpaMarkdownChecklist(categorizeExpenses([row], RULES));
  const line = text.split('\n').find(s=>s.includes('North'));
  assert.equal(line.split('|').length, 8, line);
  assert.match(line, /North &#124; South &lt;Branch&gt; &#91;B&#93;\(C\)/);
  assert.ok(!line.includes('<Branch>'));
});
