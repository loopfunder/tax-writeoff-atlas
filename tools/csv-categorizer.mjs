// 100% local, zero-network expense CSV parser, IRS Schedule C rule matcher, and CPA checklist exporter.
export const REVIEW_BADGE = 'MACHINE-CHECKED · PENDING CPA REVIEW';
export const DISCLAIMER_LINE = 'Informational deduction reference & receipt organizer citing official IRS publications — not tax advice.';

export const SAMPLE_FREELANCER_CSV = [
  'Date,Description,Amount,Notes',
  '2026-01-14,GITHUB INC SAN FRANCISCO CA,-20.00,Source code hosting',
  '2026-01-22,VERCEL PRO SUBSCRIPTION,-20.00,Client app hosting',
  '2026-02-03,SWEETGREEN CLIENT LUNCH,-48.50,Project scoping lunch with client',
  '2026-02-11,VERIZON WIRELESS AUTOPAY,-95.00,Mobile phone service',
  '2026-02-15,GOOGLE FIBER INTERNET,-70.00,Home office broadband',
  '2026-03-04,APPLE STORE MACBOOK PRO,-2499.00,Primary dev workstation',
  '2026-03-18,FIGMA PROFESSIONAL,-15.00,UI design software',
  '2026-04-02,HISCOX E&O LIABILITY INSURANCE,-480.00,Annual business insurance',
  '2026-04-14,WEWORK COWORKING DESK,-350.00,Monthly dedicated desk',
  '2026-05-09,DELTA AIR LINES CONFERENCE,-412.60,Client summit flight',
  '2026-05-10,MARRIOTT CONFERENCE HOTEL,-620.00,3-night summit lodging',
  '2026-05-11,BISTRO CLIENT DINNER,-164.00,Client dinner with two founders',
  '2026-06-01,GOOGLE ADS CAMPAIGN,-310.00,Lead acquisition ads',
  '2026-06-19,STRIPE PROCESSING FEE,-145.20,Card processing charges',
  '2026-07-08,BEST BUY LOGITECH WEBCAM & SSD,-289.99,Client call webcam and backup SSD',
  '2026-08-12,OREILLY MEDIA SUBSCRIPTION,-49.00,Technical reference library',
  '2026-09-05,USPS PRIORITY MAIL POSTAGE,-34.80,Signed client contract shipping',
  '2026-10-15,LOCAL CPA SCHEDULE C PREP,-650.00,Quarterly bookkeeping and Schedule C',
  '2026-11-02,UNKNOWN CORNER STORE,-42.15,Needs manual review',
].join('\n') + '\n';

function statementAmount(cell) {
  const text = String(cell || '').trim().replace(/^\((.*)\)$/, '-$1');
  // USD with optional thousands separators, sign, decimal cents and dollar sign.
  if (!/^(?:[+-]?\$?|\$[+-])(?:(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?|\.\d{1,2})$/.test(text)) return NaN;
  const value = Number(text.replace(/[$,]/g, ''));
  return Number.isSafeInteger(Math.round(value * 100)) ? value : NaN;
}

export function parseCsvText(csvText) {
  return parseStatement(csvText).transactions;
}

export function parseStatement(csvText) {
  const text = String(csvText || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\n') {
      row.push(field.trim());
      if (row.some((cell) => cell !== '')) rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field !== '' || row.length > 0) {
    row.push(field.trim());
    if (row.some((cell) => cell !== '')) rows.push(row);
  }
  const inputRows = Math.max(0, rows.length - 1);
  const transactions = [];
  const statement = { inputRows, transactions };
  if (inQuotes || rows.length < 2) return statement;

  const headers = rows[0].map((h) => h.toLowerCase().replace(/[^a-z0-9]+/g, '_'));
  const findCol = (patterns) => headers.findIndex((h) => patterns.some((p) => h.includes(p)));

  const dateCol = findCol(['date', 'posted']);
  const descCol = findCol(['description', 'merchant', 'payee', 'vendor', 'name', 'memo']);
  const directionCol = headers.findIndex((h) => /^(?:transaction_type|type|direction|debit_credit|credit_debit|dr_cr|cr_dr)$/.test(h));
  const debitCol = headers.findIndex((h) => /^(?:amount_)?(?:debit|charge|withdrawal|outflow)s?(?:_amount)?(?:_usd)?$/.test(h));
  const creditCol = headers.findIndex((h) => /^(?:amount_)?(?:credit|deposit|inflow)s?(?:_amount)?(?:_usd)?$/.test(h));
  const notesCol = findCol(['note', 'category', 'memo']);
  // A named debit column takes precedence over a generic amount. Never use
  // "Credit Amount" as the amount column, even if it appears before debits.
  const amountCol = debitCol >= 0 ? debitCol : headers.findIndex((h, i) =>
    i !== creditCol && ['amount', 'total', 'usd', 'value'].some((p) => h.includes(p)));
  if (amountCol < 0) return statement;
  const amounts = rows.map((r) => statementAmount(r[amountCol]));
  const hasNegatives = debitCol < 0 && amounts.some((value) => value < 0);

  for (let i = 1; i < rows.length; i += 1) {
    const cells = rows[i];
    const date = dateCol >= 0 ? (cells[dateCol] || '') : '';
    const description = descCol >= 0 ? (cells[descCol] || '') : (cells[0] || '');
    const notes = notesCol >= 0 && notesCol !== descCol ? (cells[notesCol] || '') : '';
    if (!description) continue;

    if (directionCol >= 0 && /^(?:credit|cr|refund|deposit|inflow)$/i.test(cells[directionCol])) continue;
    const value = amounts[i];
    if (!Number.isFinite(value) || value === 0 || (hasNegatives && value > 0)) continue;
    if (creditCol >= 0 && statementAmount(cells[creditCol]) > 0) continue;
    const amount = Math.abs(value);
    transactions.push({
      rowNumber: i + 1,
      date,
      description,
      notes,
      amount: Math.round(amount * 100) / 100,
    });
  }
  return statement;
}

export function matchExpenseToRule(tx, rules) {
  const haystack = `${tx.description || ''} ${tx.notes || ''}`.toLowerCase();
  let best = null;
  let bestLen = 0;

  for (const rule of rules) {
    const kws = Array.isArray(rule.keywords) ? rule.keywords : [];
    for (const kw of kws) {
      const needle = String(kw || '').toLowerCase().trim();
      if (!needle) continue;
      if (haystack.includes(needle) && needle.length > bestLen) {
        best = { rule, matchedKeyword: needle };
        bestLen = needle.length;
      }
    }
  }
  return best;
}

// Keep the credited source records unchanged. These are display and worksheet
// references for the 2026 forms, which can differ from a record's original labels.
const SCHEDULE_C_2026 = 'https://www.irs.gov/instructions/i1040sc';
const FILING_REFERENCES = {
  r008: {
    schedule_c_line: 'Part V, lines 48 and 27b',
    form_reference: '2026 Schedule C, Part V, lines 48 and 27b. De minimis safe harbor for tangible property.',
    filing_url: SCHEDULE_C_2026,
  },
  r032: {
    schedule_c_line: 'Form 1040, line 13b',
    form_reference: '2026 Form 1040, line 13b. Use Form 8995 or 8995-A.',
    filing_url: 'https://www.irs.gov/pub/irs-pdf/f1040.pdf',
    eligibility_summary: 'The qualified business income deduction depends on annual business income, taxable income and other limits. Use the applicable 2026 worksheet and Form 8995 or 8995-A. A bank transaction cannot determine the deduction.',
  },
  r037: {
    schedule_c_line: 'Part V, lines 48 and 27b',
    form_reference: '2026 Schedule C, Part V, lines 48 and 27b. See IRS Pub. 463, chapter 3 and IRC section 274(b).',
    filing_url: SCHEDULE_C_2026,
  },
};

const REVIEW_BY_RULE = {
  r002: 'Check the trip log for business miles and qualifying parking or tolls. Exclude commuting and traffic fines.',
  r003: 'Confirm the actual expense method and business miles. Check for overlap with standard mileage.',
  r008: 'Check the annual election, book treatment and itemized invoice. The de minimis limit is $2,500 per item or invoice without an applicable financial statement, or $5,000 with one.',
  r010: 'Separate principal from interest. Confirm business use of the proceeds and any interest limits.',
  r021: 'Identify the start of business, total startup costs and any amounts to amortize.',
  r024: 'Check the accounting method, income previously recognized and evidence of worthlessness.',
  r025: 'Check qualifying space, dates and income limits. Use the simplified home office worksheet.',
  r026: 'Check eligibility and the actual expense method on Form 8829. Avoid duplicating a simplified home office claim.',
  r037: 'The general limit is $25 per recipient per tax year. Check direct and indirect gifts together, prior gifts, exclusions and incidental costs.',
  r040: 'Match charges to business trips and gross fares. Exclude commuting and traffic fines. Check whether fees already reduced a payout.',
  r042: 'Check the dues notice, business purpose and any nondeductible lobbying, employee or social club share.',
};

const REVIEW_BY_TREATMENT = {
  capital_or_depreciation: 'Review business use, purchase date, placed-in-service date, basis and any election or depreciation calculation.',
  above_the_line: 'Use the annual Schedule 1 calculation and applicable limits. A payment alone does not establish the adjustment.',
  qbi_deduction: 'Use the annual QBI calculation on Form 8995 or 8995-A. Keep this separate from Schedule C expenses.',
  state_rule: 'Check the applicable state return, tax year and thresholds separately from federal expenses.',
};

export function ruleForReview(rule) {
  if (rule.tax_year !== 2026) return { ...rule, review_note: 'Check the instructions for the applicable tax year.' };
  const review = REVIEW_BY_RULE[rule.rule_id] || REVIEW_BY_TREATMENT[rule.treatment_flag] || null;
  return { ...rule, ...FILING_REFERENCES[rule.rule_id], review_note: review };
}

function estimateCharge(tx, rule, share) {
  const hold = (note) => ({ amount: null, note });
  const text = (tx.description || '') + ' ' + (tx.notes || '');
  const date = String(tx.date || '').trim();
  const shortYear = date.match(/^\d{1,2}[/-]\d{1,2}[/-](\d{2})$/)?.[1];
  const year = shortYear ? '20' + shortYear : date.match(/\b(?:19|20)\d{2}\b/)?.[0];
  if (year && Number(year) !== rule.tax_year) {
    return hold('Check the transaction year against the rule year before applying this reference.');
  }
  if (/\b(?:parking|traffic|speeding)\s+(?:ticket|fine|citation|violation)s?\b|\b(?:penalty|penalties)\b/i.test(text)) {
    return hold('Check the receipt. Traffic fines are excluded. A business parking fee requires separate trip evidence.');
  }
  if (/\bgifts?\b/i.test(text)) return hold(REVIEW_BY_RULE.r037);
  if (rule.review_note) return hold(rule.review_note);
  if (/\b(?:personal|commuting|commute|reimbursed|refunded|refund|non[- ]?business)\b/i.test(text)) {
    return hold('Check the business purpose and any personal, reimbursed or refunded amount.');
  }
  const cents = Math.round(tx.amount * 100);
  if (rule.treatment_flag === 'mixed_use_allocation') {
    if (share === null) return hold('Enter a documented business share from 0 to 100% or allocate this expense individually.');
    return { amount: Math.round(cents * share / 100) / 100, note: 'Illustration at ' + share + '% business use. Confirm this receipt supports that share.' };
  }
  if (rule.treatment_flag === 'fifty_percent_meals') {
    if (!/\b(?:client|prospect|customer|business contact|business travel)\b/i.test(text) ||
        /\b(?:cafeteria|employee meals?|employer convenience|entertainment)\b/i.test(text)) {
      return hold('Check meal eligibility, business purpose, attendees and any exceptions before applying a percentage.');
    }
    return { amount: Math.round(cents / 2) / 100, note: '50% MEAL CAP for most eligible business meals. Check attendees, presence, purpose and exceptions.' };
  }
  if (rule.treatment_flag === 'full_deduction') {
    return { amount: tx.amount, note: 'Assumes a current, wholly business expense. Verify eligibility, timing and the itemized receipt.' };
  }
  return hold('Check the applicable rule before assigning an amount.');
}

export function categorizeExpenses(transactions, rules, { mixedUsePct, inputRows = transactions.length } = {}) {
  const share = typeof mixedUsePct === 'number' || (typeof mixedUsePct === 'string' && mixedUsePct.trim())
    ? Number(mixedUsePct) : NaN;
  const documentedShare = Number.isFinite(share) && share >= 0 && share <= 100 ? share : null;
  const items = [];
  const byRule = new Map();
  let grossCents = 0;
  let estimatedCents = 0;
  let reviewCents = 0;
  let reviewCount = 0;
  let mealFlagCount = 0;
  let mixedUseFlagCount = 0;
  let capitalFlagCount = 0;
  let unmatchedCount = 0;

  for (const tx of transactions) {
    const gross = Math.round(tx.amount * 100);
    grossCents += gross;
    const hit = matchExpenseToRule(tx, rules);
    const rule = hit ? ruleForReview(hit.rule) : null;
    const { amount, note } = rule
      ? estimateCharge(tx, rule, documentedShare)
      : { amount: null, note: 'Check the business purpose and receipt. No matching keyword was found.' };
    if (amount === null) {
      reviewCount += 1;
      reviewCents += gross;
    } else {
      estimatedCents += Math.round(amount * 100);
    }
    items.push({
      ...tx,
      matched: Boolean(rule),
      rule_id: rule?.rule_id || null,
      rule_title: rule?.title || 'Unmatched — Manual CPA Review',
      schedule_c_line: rule?.schedule_c_line || 'Review Required',
      form_reference: rule?.form_reference || null,
      filing_url: rule?.filing_url || null,
      treatment_flag: rule?.treatment_flag || 'unmatched',
      matched_keyword: hit?.matchedKeyword || null,
      estimated_deductible: amount,
      flag_note: note,
      source_url: rule?.source_url || null,
      source_sha256: rule?.source_sha256 || null,
    });

    if (!rule) {
      unmatchedCount += 1;
      continue;
    }
    if (rule.treatment_flag === 'fifty_percent_meals') mealFlagCount += 1;
    if (rule.treatment_flag === 'mixed_use_allocation') mixedUseFlagCount += 1;
    if (rule.treatment_flag === 'capital_or_depreciation') capitalFlagCount += 1;
    if (!byRule.has(rule.rule_id)) {
      byRule.set(rule.rule_id, {
        rule_id: rule.rule_id,
        title: rule.title,
        schedule_c_line: rule.schedule_c_line,
        form_reference: rule.form_reference,
        filing_url: rule.filing_url || null,
        treatment_flag: rule.treatment_flag,
        source_url: rule.source_url,
        source_sha256: rule.source_sha256,
        documentation_required: rule.documentation_required || [],
        count: 0,
        review_count: 0,
        gross_total: 0,
        deductible_total: null,
      });
    }
    const bucket = byRule.get(rule.rule_id);
    bucket.count += 1;
    bucket.gross_total = (Math.round(bucket.gross_total * 100) + gross) / 100;
    if (amount === null) bucket.review_count += 1;
    else bucket.deductible_total = (Math.round((bucket.deductible_total ?? 0) * 100) + Math.round(amount * 100)) / 100;
  }

  const summaryByRule = [...byRule.values()].sort((a, b) => a.rule_id.localeCompare(b.rule_id));
  return {
    items,
    summaryByRule,
    totals: {
      inputRows,
      rowCount: items.length,
      matchedCount: items.length - unmatchedCount,
      unmatchedCount,
      reviewCount,
      reviewGross: reviewCents / 100,
      mealFlagCount,
      mixedUseFlagCount,
      capitalFlagCount,
      mixedUsePct: documentedShare,
      grossTotal: grossCents / 100,
      estimatedDeductibleTotal: reviewCount === items.length ? null : estimatedCents / 100,
    },
  };
}

export function formatMoney(n) {
  if (n === null) return 'Review';
  return `$${Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

// One statement row must occupy exactly one table row. Keep punctuation
// visible as text, including brackets copied from a payment processor.
function receiptCell(value) {
  return String(value || '-')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/[|\[\]*_`~\\]/g, ch => '&#' + ch.charCodeAt(0) + ';');
}

export function buildCpaMarkdownChecklist(result) {
  const shareLabel = result.totals.mixedUsePct === null ? 'share unset' : result.totals.mixedUsePct + '% scenario';
  const lines = [
    '# Schedule C Expense & Deduction CPA Checklist',
    '',
    `> **${REVIEW_BADGE}**`,
    `> ${DISCLAIMER_LINE}`,
    '> Generated 100% locally in your browser. Zero financial data was transmitted over any network.',
    '',
    '## Summary Totals',
    '',
    '- Imported ' + result.totals.rowCount + ' of ' + result.totals.inputRows + ' statement rows. Reconcile any excluded credits, zero amounts and unreadable rows with the original.',
    '- Excluded from estimates pending review — ' + result.totals.reviewCount + ' rows totaling ' + formatMoney(result.totals.reviewGross) + '.',
    '- A review row has no estimate. A zero is a calculated amount.',
    '',
    `- **Transactions reviewed:** ${result.totals.rowCount} (${result.totals.matchedCount} matched, ${result.totals.unmatchedCount} unmatched for manual review)`,
    `- **Total gross expenses parsed:** ${formatMoney(result.totals.grossTotal)}`,
    `- **Estimated deductible total (pre-CPA review):** ${formatMoney(result.totals.estimatedDeductibleTotal)}`,
    `- **Flagged items:** ${result.totals.mealFlagCount} fifty-percent meals · ${result.totals.mixedUseFlagCount} mixed-use (${shareLabel}) · ${result.totals.capitalFlagCount} capital/equipment`,
    '- **Full tax-bracket modeling:** [PolicyEngine](https://policyengine.org)',
    '',
    '## Matched rules and official references',
    '',
    '| Rule | Schedule C Line | Category / Rule | Rows | Review | Gross | Est. Deductible | Official Source |',
    '| --- | --- | --- | ---: | ---: | ---: | ---: | --- |',
  ];

  for (const b of result.summaryByRule) {
    lines.push(
      `| ${b.rule_id} | ${b.schedule_c_line} | ${b.title} | ${b.count} | ${b.review_count} | ${formatMoney(b.gross_total)} | ${formatMoney(b.deductible_total)} | [Official Source](${b.source_url}) |`,
    );
  }

  lines.push('', '## Documentation & Receipt Verification Checklist', '');
  for (const b of result.summaryByRule) {
    lines.push(`### ${b.rule_id.toUpperCase()} — ${b.title} (${b.schedule_c_line})`);
    lines.push(`- **Official reference:** ${b.form_reference} — ${b.source_url} (SHA-256: \`${String(b.source_sha256 || '').slice(0, 16)}...\`)`);
    if (b.filing_url) lines.push('- [2026 filing reference](' + b.filing_url + ')');
    for (const doc of b.documentation_required) {
      lines.push(`- [ ] ${doc}`);
    }
    lines.push('');
  }

  const flagged = result.items.filter((i) => i.estimated_deductible === null || i.treatment_flag === 'fifty_percent_meals' || i.treatment_flag === 'mixed_use_allocation' || i.treatment_flag === 'capital_or_depreciation');
  if (flagged.length) {
    lines.push('## Flagged Transactions for CPA Review', '');
    lines.push('| Date | Description | Gross | Est. Deductible | Line | Flag Note |');
    lines.push('| --- | --- | ---: | ---: | --- | --- |');
    for (const it of flagged) {
      lines.push(`| ${receiptCell(it.date)} | ${receiptCell(it.description)} | ${formatMoney(it.amount)} | ${formatMoney(it.estimated_deductible)} | ${it.schedule_c_line} | ${it.flag_note.replace(/\|/g, '/')} |`);
    }
    lines.push('');
  }

  lines.push('---', `*${REVIEW_BADGE} — ${DISCLAIMER_LINE}*`, '');
  return lines.join('\n');
}

function statementText(value) {
  // A leading apostrophe holds an imported text field as text in a
  // spreadsheet. Amounts below are numeric and must stay numeric.
  const s = String(value ?? '');
  return /^[\s\uFEFF]*[=+@-]/.test(s) ? "'" + s : s;
}

function csvEscape(v) {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function buildCpaCsvExport(result) {
  const header = [
    'review_status',
    'date',
    'description',
    'notes',
    'gross_amount',
    'estimated_deductible',
    'rule_id',
    'schedule_c_line',
    'rule_title',
    'treatment_flag',
    'flag_note',
    'source_url',
    'filing_url',
    'estimate_status',
  ];
  const rows = [header.join(',')];
  for (const it of result.items) {
    rows.push([
      REVIEW_BADGE,
      statementText(it.date),
      statementText(it.description),
      statementText(it.notes),
      it.amount.toFixed(2),
      it.estimated_deductible === null ? '' : it.estimated_deductible.toFixed(2),
      it.rule_id || 'UNMATCHED',
      it.schedule_c_line,
      it.rule_title,
      it.treatment_flag,
      it.flag_note,
      it.source_url || '',
      it.filing_url || '',
      it.estimated_deductible === null ? 'review' : 'estimate',
    ].map(csvEscape).join(','));
  }
  return rows.join('\n') + '\n';
}
