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

export function parseCsvText(csvText) {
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
  if (rows.length < 2) return [];

  const headers = rows[0].map((h) => h.toLowerCase().replace(/[^a-z0-9]+/g, '_'));
  const findCol = (patterns) => headers.findIndex((h) => patterns.some((p) => h.includes(p)));

  const dateCol = findCol(['date', 'posted', 'trans']);
  const descCol = findCol(['description', 'merchant', 'payee', 'vendor', 'name', 'memo']);
  const amountCol = findCol(['amount', 'total', 'usd', 'value']);
  const debitCol = findCol(['debit', 'charge', 'withdrawal', 'outflow']);
  const creditCol = findCol(['credit', 'deposit', 'inflow']);
  const notesCol = findCol(['note', 'category', 'memo']);

  const parsed = [];
  for (let i = 1; i < rows.length; i += 1) {
    const cells = rows[i];
    const date = dateCol >= 0 ? (cells[dateCol] || '') : '';
    const description = descCol >= 0 ? (cells[descCol] || '') : (cells[0] || '');
    const notes = notesCol >= 0 && notesCol !== descCol ? (cells[notesCol] || '') : '';
    if (!description) continue;

    let amount = NaN;
    if (amountCol >= 0 && cells[amountCol]) {
      const cleaned = cells[amountCol].replace(/[$,\s]/g, '').replace(/^\((.*)\)$/, '-$1');
      amount = Number.parseFloat(cleaned);
      // Skip positive inflows if the statement uses negative expenses and positive credits
      if (Number.isFinite(amount)) {
        const hasNegatives = rows.slice(1).some((r) => String(r[amountCol] || '').includes('-') || String(r[amountCol] || '').includes('('));
        if (hasNegatives && amount > 0) continue;
        amount = Math.abs(amount);
      }
    } else if (debitCol >= 0 && cells[debitCol]) {
      const cleaned = cells[debitCol].replace(/[$,\s]/g, '');
      amount = Math.abs(Number.parseFloat(cleaned));
    } else if (creditCol >= 0 && cells[creditCol]) {
      continue;
    }

    if (!Number.isFinite(amount) || amount <= 0) continue;
    parsed.push({
      rowNumber: i + 1,
      date,
      description,
      notes,
      amount: Math.round(amount * 100) / 100,
    });
  }
  return parsed;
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

export function categorizeExpenses(transactions, rules, { mixedUsePct = 70 } = {}) {
  const clampedMixed = Math.max(0, Math.min(100, Number(mixedUsePct) || 70));
  const items = [];
  const byRule = new Map();
  let totalGross = 0;
  let totalEstimatedDeductible = 0;
  let mealFlagCount = 0;
  let mixedUseFlagCount = 0;
  let capitalFlagCount = 0;
  let unmatchedCount = 0;

  for (const tx of transactions) {
    totalGross += tx.amount;
    const hit = matchExpenseToRule(tx, rules);
    if (!hit) {
      unmatchedCount += 1;
      items.push({
        ...tx,
        matched: false,
        rule_id: null,
        rule_title: 'Unmatched — Manual CPA Review',
        schedule_c_line: 'Review Required',
        treatment_flag: 'unmatched',
        matched_keyword: null,
        estimated_deductible: 0,
        flag_note: 'No automatic keyword match; verify business purpose and receipt with your CPA.',
        source_url: null,
      });
      continue;
    }

    const { rule, matchedKeyword } = hit;
    let estimated = tx.amount;
    let flagNote = '100% ordinary & necessary business deduction (retain itemized receipt).';

    if (rule.treatment_flag === 'fifty_percent_meals') {
      estimated = tx.amount * 0.5;
      mealFlagCount += 1;
      flagNote = '50% MEAL CAP (Line 24b): Only 50% deductible; record attendees and business topic.';
    } else if (rule.treatment_flag === 'mixed_use_allocation') {
      estimated = tx.amount * (clampedMixed / 100);
      mixedUseFlagCount += 1;
      flagNote = `MIXED-USE ALLOCATION (${clampedMixed}%): Multiply by documented business-use percentage.`;
    } else if (rule.treatment_flag === 'capital_or_depreciation') {
      capitalFlagCount += 1;
      flagNote = tx.amount <= 2500
        ? 'CAPITAL / DE MINIMIS: <= $2,500 may qualify for De Minimis Safe Harbor election, or Section 179 / Bonus Depreciation.'
        : 'CAPITAL ASSET (> $2,500): Review Section 179 (Form 4562) or Bonus Depreciation with your CPA.';
    } else if (rule.treatment_flag === 'above_the_line') {
      flagNote = 'ABOVE-THE-LINE ADJUSTMENT: Reported on Form 1040 Schedule 1, not Schedule C operating expenses.';
    } else if (rule.treatment_flag === 'qbi_deduction') {
      flagNote = 'QBI DEDUCTION (Form 8995): Calculated on net qualified business income after Schedule 1 adjustments.';
    } else if (rule.treatment_flag === 'state_rule') {
      flagNote = 'STATE CONFORMITY CHECK: Verify state-specific rules and conformity adjustments.';
    }

    estimated = Math.round(estimated * 100) / 100;
    totalEstimatedDeductible += estimated;

    const enriched = {
      ...tx,
      matched: true,
      rule_id: rule.rule_id,
      rule_title: rule.title,
      schedule_c_line: rule.schedule_c_line,
      form_reference: rule.form_reference,
      treatment_flag: rule.treatment_flag,
      matched_keyword: matchedKeyword,
      estimated_deductible: estimated,
      flag_note: flagNote,
      source_url: rule.source_url,
      source_sha256: rule.source_sha256,
    };
    items.push(enriched);

    if (!byRule.has(rule.rule_id)) {
      byRule.set(rule.rule_id, {
        rule_id: rule.rule_id,
        title: rule.title,
        schedule_c_line: rule.schedule_c_line,
        form_reference: rule.form_reference,
        treatment_flag: rule.treatment_flag,
        source_url: rule.source_url,
        source_sha256: rule.source_sha256,
        documentation_required: rule.documentation_required || [],
        count: 0,
        gross_total: 0,
        deductible_total: 0,
      });
    }
    const bucket = byRule.get(rule.rule_id);
    bucket.count += 1;
    bucket.gross_total = Math.round((bucket.gross_total + tx.amount) * 100) / 100;
    bucket.deductible_total = Math.round((bucket.deductible_total + estimated) * 100) / 100;
  }

  const summaryByRule = [...byRule.values()].sort((a, b) => a.rule_id.localeCompare(b.rule_id));

  return {
    items,
    summaryByRule,
    totals: {
      rowCount: items.length,
      matchedCount: items.length - unmatchedCount,
      unmatchedCount,
      mealFlagCount,
      mixedUseFlagCount,
      capitalFlagCount,
      mixedUsePct: clampedMixed,
      grossTotal: Math.round(totalGross * 100) / 100,
      estimatedDeductibleTotal: Math.round(totalEstimatedDeductible * 100) / 100,
    },
  };
}

export function formatMoney(n) {
  return `$${Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function buildCpaMarkdownChecklist(result) {
  const lines = [
    '# Schedule C Expense & Deduction CPA Checklist',
    '',
    `> **${REVIEW_BADGE}**`,
    `> ${DISCLAIMER_LINE}`,
    '> Generated 100% locally in your browser. Zero financial data was transmitted over any network.',
    '',
    '## Summary Totals',
    '',
    `- **Transactions reviewed:** ${result.totals.rowCount} (${result.totals.matchedCount} matched, ${result.totals.unmatchedCount} unmatched for manual review)`,
    `- **Total gross expenses parsed:** ${formatMoney(result.totals.grossTotal)}`,
    `- **Estimated deductible total (pre-CPA review):** ${formatMoney(result.totals.estimatedDeductibleTotal)}`,
    `- **Flagged items:** ${result.totals.mealFlagCount} fifty-percent meals · ${result.totals.mixedUseFlagCount} mixed-use (${result.totals.mixedUsePct}% default) · ${result.totals.capitalFlagCount} capital/equipment`,
    '- **Full tax-bracket modeling:** [PolicyEngine](https://policyengine.org)',
    '',
    '## Schedule C Line-by-Line Breakdown & Official IRS Citations',
    '',
    '| Rule | Schedule C Line | Category / Rule | Rows | Gross | Est. Deductible | Official Source |',
    '| --- | --- | --- | ---: | ---: | ---: | --- |',
  ];

  for (const b of result.summaryByRule) {
    lines.push(
      `| ${b.rule_id} | ${b.schedule_c_line} | ${b.title} | ${b.count} | ${formatMoney(b.gross_total)} | ${formatMoney(b.deductible_total)} | [Official Source](${b.source_url}) |`,
    );
  }

  lines.push('', '## Documentation & Receipt Verification Checklist', '');
  for (const b of result.summaryByRule) {
    lines.push(`### ${b.rule_id.toUpperCase()} — ${b.title} (${b.schedule_c_line})`);
    lines.push(`- **Official reference:** ${b.form_reference} — ${b.source_url} (SHA-256: \`${String(b.source_sha256 || '').slice(0, 16)}...\`)`);
    for (const doc of b.documentation_required) {
      lines.push(`- [ ] ${doc}`);
    }
    lines.push('');
  }

  const flagged = result.items.filter((i) => !i.matched || i.treatment_flag === 'fifty_percent_meals' || i.treatment_flag === 'mixed_use_allocation' || i.treatment_flag === 'capital_or_depreciation');
  if (flagged.length) {
    lines.push('## Flagged Transactions for CPA Review', '');
    lines.push('| Date | Description | Gross | Est. Deductible | Line | Flag Note |');
    lines.push('| --- | --- | ---: | ---: | --- | --- |');
    for (const it of flagged) {
      lines.push(`| ${it.date || '-'} | ${it.description.replace(/\|/g, '/')} | ${formatMoney(it.amount)} | ${formatMoney(it.estimated_deductible)} | ${it.schedule_c_line} | ${it.flag_note.replace(/\|/g, '/')} |`);
    }
    lines.push('');
  }

  lines.push('---', `*${REVIEW_BADGE} — ${DISCLAIMER_LINE}*`, '');
  return lines.join('\n');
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
  ];
  const rows = [header.join(',')];
  for (const it of result.items) {
    rows.push([
      REVIEW_BADGE,
      it.date,
      it.description,
      it.notes,
      it.amount.toFixed(2),
      it.estimated_deductible.toFixed(2),
      it.rule_id || 'UNMATCHED',
      it.schedule_c_line,
      it.rule_title,
      it.treatment_flag,
      it.flag_note,
      it.source_url || '',
    ].map(csvEscape).join(','));
  }
  return rows.join('\n') + '\n';
}
