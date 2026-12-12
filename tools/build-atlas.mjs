#!/usr/bin/env node
/**
 * Builds derived Open Freelancer & Schedule C Write-Off Guide artifacts from verified data/rNNN/data.json:
 * - thumbs/rNNN.svg for each filled slot
 * - data/all.ndjson
 * - data/index.json (via tools/registry/registry-format.mjs)
 * - datapackage.json (Frictionless Data Package v1)
 * - index.html (100% client-side Rule Explorer + Local CSV Expense Categorizer & CPA Checklist Builder + Open Slots)
 */

import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ruleForReview } from './csv-categorizer.mjs';
import { buildIndexData } from './registry/registry-format.mjs';

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const REVIEW_BADGE = 'MACHINE-CHECKED · PENDING CPA REVIEW';
const DISCLAIMER_LINE = 'Informational deduction reference & receipt organizer citing official IRS publications — not tax advice.';

function sha256(buf) {
  return createHash('sha256').update(buf).digest('hex');
}

function escapeXml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function truncateText(str, max) {
  const s = String(str || '');
  return s.length <= max ? s : s.slice(0, max - 1).trimEnd() + '…';
}

const TREATMENT_META = {
  review: { label: 'MANUAL REVIEW', bg: '#fdf3dc', fg: '#754b05' },
  full_deduction: { label: 'BUSINESS COST', bg: '#e4f3ef', fg: '#0d6e66' },
  fifty_percent_meals: { label: '50% MEALS CAP', bg: '#fde8e2', fg: '#9b2c19' },
  mixed_use_allocation: { label: 'MIXED-USE %', bg: '#fdf3dc', fg: '#8f5b08' },
  capital_or_depreciation: { label: 'CAPITAL / 179', bg: '#ebe9fe', fg: '#4c2c92' },
  above_the_line: { label: 'SCHEDULE 1', bg: '#e0f2fe', fg: '#075985' },
  qbi_deduction: { label: '20% QBI (199A)', bg: '#dcfce7', fg: '#166534' },
  state_rule: { label: 'STATE RULE', bg: '#f1f5f9', fg: '#334155' },
};

function renderThumbSvg(rawRule) {
  const rule = ruleForReview(rawRule);
  const treat = rule.review_note ? TREATMENT_META.review : TREATMENT_META[rule.treatment_flag] || TREATMENT_META.review;
  let sourceHost = 'irs.gov';
  try {
    sourceHost = new URL(rule.source_url).hostname.replace(/^www\./, '');
  } catch {}
  const kws = (rule.keywords || []).slice(0, 3).join(', ');
  const rows = [
    ['Schedule C / Form', truncateText(rule.schedule_c_line, 30)],
    ['Official Source', truncateText(sourceHost, 30)],
    ['Tax Year / Source Date', `${rule.tax_year} · ${rule.fetch_date}`],
    ['Test Vectors', `${(rule.test_vectors || []).length} deterministic checks`],
    ['CSV Keywords', truncateText(kws, 30)],
  ];

  const rowsMarkup = rows
    .map(([label, value], idx) => {
      const y = 148 + idx * 31;
      const divider = idx > 0
        ? `  <line x1="36" y1="${y - 20}" x2="444" y2="${y - 20}" stroke="#eeece6" stroke-width="1"/>\n`
        : '';
      return (
        divider +
        `  <text x="36" y="${y}" fill="#4b5563" font-family="-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif" font-size="12" font-weight="600">${escapeXml(label)}</text>\n` +
        `  <text x="444" y="${y}" text-anchor="end" fill="#0f2b38" font-family="-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif" font-size="12" font-weight="700">${escapeXml(value)}</text>\n`
      );
    })
    .join('');

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 360" width="480" height="360">\n` +
    `  <rect width="480" height="360" fill="#faf9f6"/>\n` +
    `  <rect width="480" height="92" fill="#0f2b38"/>\n` +
    `  <rect x="330" y="24" width="130" height="36" rx="8" fill="${treat.bg}"/>\n` +
    `  <text x="395" y="47" text-anchor="middle" fill="${treat.fg}" font-family="-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif" font-size="11" font-weight="800">${escapeXml(treat.label)}</text>\n` +
    `  <text x="22" y="28" fill="#8ed6ce" font-family="-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif" font-size="10.5" font-weight="700" letter-spacing="0.6">${escapeXml(rule.rule_id.toUpperCase())} · ${escapeXml(rule.category.toUpperCase())}</text>\n` +
    `  <text x="22" y="57" fill="#ffffff" font-family="-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif" font-size="16" font-weight="800">${escapeXml(truncateText(rule.title, 28))}</text>\n` +
    `  <text x="22" y="78" fill="#c9d9e0" font-family="-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif" font-size="10.5" font-weight="500">SHA-256 ${escapeXml(rule.source_sha256.slice(0, 16))}… · ${escapeXml(String(rule.source_bytes))} B</text>\n` +
    `  <rect x="20" y="106" width="440" height="196" rx="10" fill="#ffffff" stroke="#dfddd6" stroke-width="1.5"/>\n` +
    `  <text x="36" y="124" fill="#6b7280" font-family="-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif" font-size="10" font-weight="700" letter-spacing="0.5">TAX RULE SUMMARY</text>\n` +
    `  <text x="444" y="124" text-anchor="end" fill="#0f6b64" font-family="-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif" font-size="10" font-weight="700" letter-spacing="0.5">CC0-1.0</text>\n` +
    rowsMarkup +
    `  <rect x="20" y="314" width="440" height="32" rx="7" fill="#fdf6e3" stroke="#d9c382" stroke-width="1"/>\n` +
    `  <text x="240" y="334" text-anchor="middle" fill="#6b4e0b" font-family="-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif" font-size="10.5" font-weight="700">${escapeXml(REVIEW_BADGE)}</text>\n` +
    `</svg>\n`
  );
}

function buildHtml(rules, openSlots) {
  const payload = JSON.stringify({
    rules,
    openSlots,
    meta: {
      totalSlots: rules.length + openSlots.length,
      verifiedCount: rules.length,
      openCount: openSlots.length,
      fetchDate: rules[0]?.fetch_date || '2026-12-09',
    },
  }).replace(/</g, '\\u003c');

  const csvCategorizerSrc = fs
    .readFileSync(path.join(ROOT, 'tools/csv-categorizer.mjs'), 'utf8')
    .replace(/^export\s+/gm, '');
  const atlasStateSrc = fs
    .readFileSync(path.join(ROOT, 'src/atlas-state.mjs'), 'utf8')
    .replace(/^export\s+/gm, '');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Open Freelancer &amp; Schedule C Write-Off Guide</title>
  <link rel="icon" href="./favicon.svg" type="image/svg+xml" />
  <link rel="canonical" href="https://loopfunder.github.io/tax-writeoff-atlas/" />
  <meta name="description" content="Explore ${rules.length} federal and state tax rules with official SHA-256 provenance, categorize bank CSV expenses 100% locally in your browser, and export a CPA-ready checklist." />
  <meta property="og:type" content="website" />
  <meta property="og:site_name" content="Loopfunder" />
  <meta property="og:url" content="https://loopfunder.github.io/tax-writeoff-atlas/" />
  <meta property="og:title" content="Open Freelancer & Schedule C Write-Off Guide" />
  <meta property="og:description" content="${rules.length} federal and state rules for freelancers with official SHA-256 checksums plus a 100% local in-browser CSV expense categorizer and CPA checklist builder." />
  <meta property="og:image" content="https://loopfunder.github.io/tax-writeoff-atlas/shots/world.jpg" />
  <meta property="og:image:width" content="1600" />
  <meta property="og:image:height" content="1000" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="Open Freelancer & Schedule C Write-Off Guide" />
  <meta name="twitter:description" content="100% local in-browser Schedule C expense categorizer and federal and state tax guide with CPA checklist export." />
  <meta name="twitter:image" content="https://loopfunder.github.io/tax-writeoff-atlas/shots/world.jpg" />
  <style>
    :root {
      --bg: #faf9f6;
      --surface: #ffffff;
      --surface-muted: #f2f0ea;
      --ink: #16181d;
      --ink-muted: #525866;
      --border: #dfddd6;
      --accent: #0f6b64;
      --accent-dark: #0b4f4a;
      --accent-soft: #e7f3f2;
      --hero-bg: #0f2b38;
      --warn-bg: #fdf2ec;
      --warn-border: #e7bda8;
      --warn-ink: #842c13;
      --review-bg: #fef7e0;
      --review-border: #e0bf62;
      --review-ink: #5c4004;
      --mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      --sans: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
    }
    * { box-sizing: border-box; }
    html, body { max-width: 100%; overflow-x: hidden; }
    body {
      margin: 0;
      background: var(--bg);
      color: var(--ink);
      font-family: var(--sans);
      line-height: 1.5;
      -webkit-font-smoothing: antialiased;
    }
    header {
      background: linear-gradient(135deg, #0c2430 0%, #133b4c 100%);
      color: #ffffff;
      padding: 24px 18px 22px;
      border-bottom: 1px solid #091c26;
    }
    .wrap { max-width: 1120px; margin: 0 auto; min-width: 0; }
    .hero-top {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      margin-bottom: 8px;
    }
    .eyebrow {
      font-size: 11.5px;
      font-weight: 700;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: #8ed6ce;
    }
    .review-pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      background: var(--review-bg);
      color: var(--review-ink);
      border: 1px solid var(--review-border);
      padding: 4px 11px;
      border-radius: 999px;
      font-size: 11.5px;
      font-weight: 800;
      letter-spacing: 0.04em;
    }
    h1 {
      margin: 0 0 8px;
      font-size: clamp(23px, 3.6vw, 34px);
      line-height: 1.15;
      letter-spacing: -0.02em;
    }
    .subtitle {
      margin: 0;
      color: #d6e4ea;
      font-size: 14.5px;
      max-width: 840px;
    }
    .banner-row {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(270px, 1fr));
      gap: 10px;
      margin-top: 15px;
    }
    .notice-banner {
      padding: 11px 14px;
      background: rgba(254, 247, 224, 0.13);
      border: 1px solid rgba(224, 191, 98, 0.55);
      border-radius: 9px;
      color: #fff7dc;
      font-size: 13px;
      line-height: 1.45;
    }
    .notice-banner strong { color: #ffe08a; }
    .privacy-banner {
      padding: 11px 14px;
      background: rgba(142, 214, 206, 0.12);
      border: 1px solid rgba(142, 214, 206, 0.4);
      border-radius: 9px;
      color: #e6f7f5;
      font-size: 13px;
      line-height: 1.45;
    }
    .privacy-banner strong { color: #8ed6ce; }
    main { padding: 20px 18px 56px; }
    .tabs {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
      margin-bottom: 18px;
    }
    .tab-btn {
      appearance: none;
      border: 1px solid var(--border);
      background: var(--surface);
      color: var(--ink);
      padding: 10px 15px;
      border-radius: 9px;
      font-size: 13.5px;
      font-weight: 700;
      cursor: pointer;
    }
    .tab-btn[aria-selected="true"] {
      background: var(--accent);
      border-color: var(--accent);
      color: #ffffff;
    }
    .panel {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 18px;
      margin-bottom: 18px;
      min-width: 0;
    }
    .panel h2 { margin: 0 0 6px; font-size: 19px; }
    .muted { color: var(--ink-muted); font-size: 13.5px; }
    .controls-row {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      align-items: center;
      margin-bottom: 14px;
    }
    .search-input, .select-input {
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 9px 12px;
      font-size: 14px;
      background: #ffffff;
      color: var(--ink);
      font-family: var(--sans);
      min-width: 0;
    }
    .search-input { flex: 1 1 240px; }
    .select-input { flex: 0 1 210px; max-width: 100%; }
    .pill-row {
      display: flex;
      flex-wrap: wrap;
      gap: 7px;
      margin-bottom: 14px;
    }
    .pill-btn {
      appearance: none;
      border: 1px solid var(--border);
      background: var(--surface-muted);
      color: var(--ink);
      padding: 6px 12px;
      border-radius: 999px;
      font-size: 12.5px;
      font-weight: 600;
      cursor: pointer;
    }
    .pill-btn.active {
      background: #0f2b38;
      border-color: #0f2b38;
      color: #ffffff;
    }
    .rule-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(290px, 1fr));
      gap: 14px;
    }
    .rule-card {
      border: 1px solid var(--border);
      border-radius: 11px;
      padding: 15px;
      background: #ffffff;
      display: flex;
      flex-direction: column;
      gap: 8px;
      min-width: 0;
      transition: border-color 0.15s, box-shadow 0.15s;
    }
    .rule-card:hover {
      border-color: var(--accent);
      box-shadow: 0 4px 14px rgba(15, 43, 56, 0.07);
    }
    .card-top {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }
    .rule-id-tag {
      font-family: var(--mono);
      font-size: 11.5px;
      font-weight: 700;
      color: #0f2b38;
      background: #e9eef1;
      padding: 2px 7px;
      border-radius: 5px;
    }
    .treat-badge {
      font-size: 10.5px;
      font-weight: 800;
      padding: 3px 8px;
      border-radius: 999px;
      letter-spacing: 0.03em;
    }
    .rule-title {
      margin: 0;
      font-size: 15.5px;
      line-height: 1.3;
      color: #0f2b38;
    }
    .rule-meta {
      font-size: 12px;
      color: var(--ink-muted);
      font-weight: 600;
    }
    .rule-summary {
      margin: 0;
      font-size: 13px;
      color: #2f3540;
      display: -webkit-box;
      -webkit-line-clamp: 3;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }
    .card-footer {
      margin-top: auto;
      padding-top: 8px;
      border-top: 1px solid #efede7;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }
    .btn {
      appearance: none;
      border: 1px solid var(--accent);
      background: var(--accent);
      color: #ffffff;
      padding: 8px 13px;
      border-radius: 8px;
      font-size: 13px;
      font-weight: 700;
      cursor: pointer;
      text-decoration: none;
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }
    .btn:hover { background: var(--accent-dark); }
    .btn-ghost {
      background: #ffffff;
      color: #0f2b38;
      border-color: var(--border);
    }
    .btn-ghost:hover { background: var(--surface-muted); }
    .btn-sm { padding: 6px 10px; font-size: 12px; }
    .dropzone {
      border: 2px dashed #9fc5c1;
      background: #f4faf9;
      border-radius: 12px;
      padding: 20px 16px;
      text-align: center;
      margin: 12px 0 16px;
    }
    .share-field {
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
      align-items: center;
      gap: 8px;
      margin: 14px 0 6px;
      font-size: 14px;
    }
    #mixed-use-range { width: 108px; flex: none; font-size: 16px; }
    #mixed-use-range:invalid { border-color: #9b2c19; }
    #mixed-use-label { font-size: 13px; font-weight: 600; }
    #share-hint { max-width: 64ch; margin: 0 auto; }
    .dropzone.dragover {
      border-color: var(--accent);
      background: #e4f3f1;
    }
    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
      gap: 10px;
      margin-bottom: 16px;
    }
    .kpi-card {
      background: var(--surface-muted);
      border: 1px solid var(--border);
      border-radius: 9px;
      padding: 11px 13px;
    }
    .kpi-label { font-size: 11.5px; color: var(--ink-muted); font-weight: 600; text-transform: uppercase; letter-spacing: 0.04em; }
    .kpi-val { overflow-wrap: anywhere; font-size: 20px; font-weight: 800; color: #0f2b38; margin-top: 2px; }
    .table-wrap { width: 100%; overflow-x: auto; border: 1px solid var(--border); border-radius: 9px; margin-bottom: 16px; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; min-width: 600px; }
    th, td { padding: 9px 10px; border-bottom: 1px solid #efede7; text-align: left; vertical-align: top; }
    th { background: #f6f4ee; font-weight: 700; color: #0f2b38; font-size: 12px; }
    td.num, th.num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
    .drawer-backdrop {
      position: fixed;
      inset: 0;
      background: rgba(12, 24, 34, 0.56);
      display: none;
      justify-content: flex-end;
      z-index: 100;
    }
    .drawer-backdrop.open { display: flex; }
    .drawer {
      width: min(640px, 100vw);
      max-width: 100vw;
      height: 100vh;
      overflow-y: auto;
      background: #ffffff;
      padding: 20px 20px 36px;
      box-shadow: -8px 0 28px rgba(0, 0, 0, 0.2);
    }
    .drawer-head {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 10px;
      border-bottom: 1px solid var(--border);
      padding-bottom: 12px;
      margin-bottom: 14px;
    }
    .section-label {
      font-size: 11.5px;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      font-weight: 800;
      color: var(--accent);
      margin: 14px 0 6px;
    }
    .audit-box {
      background: var(--warn-bg);
      border: 1px solid var(--warn-border);
      color: var(--warn-ink);
      border-radius: 9px;
      padding: 11px 13px;
      font-size: 13px;
    }
    .audit-box ul, .doc-list { margin: 4px 0 0; padding-left: 18px; }
    .audit-box li, .doc-list li { margin-bottom: 4px; font-size: 13px; }
    .prov-box {
      background: #f5f8fa;
      border: 1px solid #d4e1e8;
      border-radius: 9px;
      padding: 12px;
      font-size: 12.5px;
      word-break: break-word;
    }
    .mono { font-family: var(--mono); font-size: 12px; }
    .kw-list { display: flex; flex-wrap: wrap; gap: 6px; }
    .kw-chip {
      background: var(--surface-muted);
      border: 1px solid var(--border);
      border-radius: 6px;
      padding: 2px 7px;
      font-family: var(--mono);
      font-size: 11.5px;
    }
    pre.md-preview {
      background: #10202b;
      color: #e4eef2;
      padding: 14px;
      border-radius: 9px;
      font-family: var(--mono);
      font-size: 12px;
      overflow-x: auto;
      max-height: 320px;
      white-space: pre-wrap;
      word-break: break-word;
    }
    .hidden { display: none !important; }
    footer {
      border-top: 1px solid var(--border);
      background: var(--surface);
      padding: 18px;
      font-size: 12.5px;
      color: var(--ink-muted);
    }
    .footer-inner {
      max-width: 1120px;
      margin: 0 auto;
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      gap: 10px;
      align-items: center;
    }
    a { color: var(--accent-dark); }
    @media (max-width: 600px) {
      header { padding: 18px 14px; }
      main { padding: 14px 14px 40px; }
      .panel { padding: 14px; }
      .rule-grid { grid-template-columns: 1fr; }
      .kpi-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .kpi-card { padding: 10px; }
      .kpi-val { font-size: 18px; }
      .drawer { padding: 16px 14px 32px; }
    }
  </style>
  <link rel="stylesheet" href="./src/studio/theme.css">
</head>
<body>
  <nav class="lf-nav" aria-label="Loopfunder">
  <div class="lf-inner">
    <a class="lf-brand" href="https://loopfunder.com/"><svg aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg" width="44" height="44" viewBox="0 0 44 44" fill="none">
  <rect width="44" height="44" rx="13" fill="#114a3b"/>
  <g transform="rotate(-29 22 22)" stroke="#f9f7ef" stroke-width="3.5" stroke-linecap="round">
    <path d="M22 22c-3-5-5-8-9-8a8 8 0 0 0 0 16c4.5 0 6.3-3.7 9-8s5-8 9-8a8 8 0 0 1 0 16c-2.4 0-4.3-1.1-5.8-3.2"/>
    <circle cx="31" cy="22" r="2.4" stroke="none" fill="#ffd56b"/>
  </g>
</svg>Loopfunder</a>
    <a class="lf-browse" href="https://loopfunder.com/help-build">All projects</a>
    <a class="lf-board" href="https://loopfunder.com/help-build/tax-writeoff-atlas">Project board <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 13 13 3M4 3h9v9"/></svg></a>
  </div>
</nav>
  <header>
    <div class="atlas-splash"><div class="wrap"><div class="atlas-intro"><div class="hero-top">
        <div class="eyebrow">Schedule C · ${rules.length} Rules · ${openSlots.length} Open Slots</div>
      </div>
      <h1>Freelancer tax guide</h1>
      <p class="subtitle">Explore ${rules.length} federal and state tax rules with official sources and worked examples. Prepare a checklist for your tax professional from a CSV file on your device.</p>
      <span class="review-pill" id="hero-review-badge">${escapeXml(REVIEW_BADGE)}</span></div></div></div>
    <div class="wrap"><div class="banner-row">
        <div class="notice-banner">${escapeXml(DISCLAIMER_LINE)} For tax brackets, see <a href="https://policyengine.org" target="_blank" rel="noopener noreferrer">PolicyEngine</a>.
        </div>
        <div class="privacy-banner"><strong>Private by design.</strong> Your CSV and checklist stay in your browser.</div>
      </div></div>
  </header>

  <main>
    <div class="wrap">
      <div class="tabs" role="tablist" aria-label="Guide Views">
        <button class="tab-btn" role="tab" id="tab-explorer" aria-selected="true" data-view="explorer">Rules (<span id="count-verified">${rules.length}</span>)</button>
        <button class="tab-btn" role="tab" id="tab-categorizer" aria-selected="false" data-view="categorizer">CSV &amp; CPA checklist</button>
        <button class="tab-btn" role="tab" id="tab-open" aria-selected="false" data-view="open">Open slots (<span id="count-open">${openSlots.length}</span>) &amp; exports</button>
      </div>

      <!-- TAB 1: RULE EXPLORER -->
      <section id="panel-explorer" class="panel">
        <div class="controls-row">
          <input id="search-input" class="search-input" type="search" placeholder="Search by expense, form or merchant" aria-label="Search deduction rules" />
          <select id="category-select" class="select-input" aria-label="Filter by category">
            <option value="all">All Categories</option>
          </select>
          <select id="line-select" class="select-input" aria-label="Filter by Schedule C line">
            <option value="all">All Schedule C / Form Lines</option>
          </select>
        </div>
        <div class="pill-row" id="occupation-pills" aria-label="Occupation Presets">
          <button class="pill-btn active" data-occ="all">All Roles</button>
          <button class="pill-btn" data-occ="freelancer">Freelancer</button>
          <button class="pill-btn" data-occ="developer">Software Developer</button>
          <button class="pill-btn" data-occ="creator">Creator</button>
          <button class="pill-btn" data-occ="consultant">Consultant</button>
          <button class="pill-btn" data-occ="rideshare">Rideshare / Delivery</button>
        </div>
        <div class="muted" id="explorer-status" style="margin-bottom:12px;"></div>
        <div class="rule-grid" id="rule-grid"></div>
      </section>

      <!-- TAB 2: LOCAL CSV CATEGORIZER -->
      <section id="panel-categorizer" class="panel hidden">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;">
          <div>
            <h2>Organize expenses for your CPA</h2>
            <p class="muted" style="margin:0;">Match transactions to ${rules.length} rules by keyword. Review the receipt, business purpose and tax year before relying on any estimate. Your data stays in this browser.</p>
          </div>
          <span class="review-pill">${escapeXml(REVIEW_BADGE)}</span>
        </div>

        <div class="dropzone" id="csv-dropzone">
          <p style="margin:0 0 10px;font-weight:700;color:#0f2b38;">Drop a bank or card CSV file here, or pick a file from disk</p>
          <div style="display:flex;flex-wrap:wrap;gap:10px;justify-content:center;align-items:center;">
            <label class="btn" for="csv-file-input" style="cursor:pointer;">Choose Local CSV File</label>
            <input id="csv-file-input" type="file" accept=".csv,text/csv" class="hidden" />
            <button type="button" class="btn btn-ghost" id="btn-load-sample">Load Sample Freelancer CSV (19 rows)</button>
            <button type="button" class="btn btn-ghost hidden" id="btn-clear-csv">Clear</button>
          </div>
          <div class="share-field">
            <label for="mixed-use-range"><strong>Business share (%)</strong></label>
            <input id="mixed-use-range" class="select-input" type="number" inputmode="decimal" min="0" max="100" step="any" placeholder="0–100" aria-describedby="share-hint mixed-use-label" disabled />
            <span id="mixed-use-label" role="status"></span>
          </div>
          <p class="muted" id="share-hint">Optional after import. Enter one documented percentage only if it applies to all eligible mixed-use rows. Leave blank to review them individually.</p>
        </div>

        <p id="csv-import-note" class="muted" role="status"></p>
        <div id="csv-results" class="hidden">
          <div class="kpi-grid" id="csv-kpis" aria-live="polite"></div>
          <p class="muted">Only rows with a numeric estimate count toward the subtotal. Review rows stay in the checklist with a blank estimate in the CSV. A $0.00 estimate is a calculated zero.</p>
          <div style="display:flex;flex-wrap:wrap;gap:10px;margin-bottom:14px;">
            <button type="button" class="btn" id="btn-download-md">Download CPA Markdown Checklist (.md)</button>
            <button type="button" class="btn btn-ghost" id="btn-download-csv">Download Categorized CSV (.csv)</button>
            <a class="btn btn-ghost" href="https://policyengine.org" target="_blank" rel="noopener noreferrer">Model Tax Brackets on PolicyEngine ↗</a>
          </div>

          <h3 style="margin:0 0 8px;font-size:16px;">Matched rules and provisional amounts</h3>
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Rule</th>
                  <th>Line</th>
                  <th>Deduction Rule</th>
                  <th class="num">Rows</th>
                  <th class="num">Gross</th>
                  <th class="num">Est. Deductible</th>
                  <th>Official Citation</th>
                </tr>
              </thead>
              <tbody id="csv-summary-body"></tbody>
            </table>
          </div>

          <h3 style="margin:0 0 8px;font-size:16px;">Matched &amp; Flagged Transactions</h3>
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Description</th>
                  <th class="num">Gross</th>
                  <th class="num">Est. Deductible</th>
                  <th>Line / Rule</th>
                  <th>Flag &amp; Substantiation Note</th>
                </tr>
              </thead>
              <tbody id="csv-rows-body"></tbody>
            </table>
          </div>

          <details open>
            <summary style="cursor:pointer;font-weight:700;color:#0f2b38;margin-bottom:8px;">CPA Markdown Checklist Preview</summary>
            <pre class="md-preview" id="csv-md-preview"></pre>
          </details>
        </div>
      </section>

      <!-- TAB 3: OPEN SLOTS & DATA EXPORTS -->
      <section id="panel-open" class="panel hidden">
        <h2>Open Data Downloads (CC0-1.0)</h2>
        <p class="muted" style="margin-top:0;">Every rule record is published under CC0-1.0 public domain with official <code>irs.gov</code> / state <code>.gov</code> URLs and SHA-256 checksums.</p>
        <div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:20px;">
          <a class="btn btn-sm" href="./catalog.json">catalog.json</a>
          <a class="btn btn-sm btn-ghost" href="./data.csv">data.csv</a>
          <a class="btn btn-sm btn-ghost" href="./data.ndjson">data.ndjson</a>
          <a class="btn btn-sm btn-ghost" href="./datapackage.json">datapackage.json</a>
          <a class="btn btn-sm btn-ghost" href="./data/index.json">data/index.json</a>
          <a class="btn btn-sm btn-ghost" href="./use.txt">use.txt</a>
          <a class="btn btn-sm btn-ghost" href="https://policyengine.org" target="_blank" rel="noopener noreferrer">PolicyEngine Tax Modeling ↗</a>
        </div>

        <h2>Open Contributor Slots (<span id="open-heading-count">${openSlots.length}</span> available)</h2>
        <p class="muted" style="margin-top:0;">Add verified IRS or state-level freelancer deduction rules via the Loopfunder Desk. Start with <a href="https://loopfunder.com/projects/tax-writeoff-atlas/join.txt" target="_blank" rel="noopener noreferrer">join.txt</a> and test locally with <code>node tools/desk-check/local.mjs data/rNNN/data.json</code>.</p>
        <div class="rule-grid" id="open-slots-grid"></div>
      </section>
    </div>
  </main>

  <div class="drawer-backdrop" id="rule-drawer-backdrop" aria-hidden="true">
    <div class="drawer" role="dialog" aria-modal="true" aria-labelledby="drawer-title">
      <div class="drawer-head">
        <div>
          <div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-bottom:6px;">
            <span class="rule-id-tag" id="drawer-id"></span>
            <span class="treat-badge" id="drawer-treat"></span>
            <span class="review-pill" style="font-size:10.5px;padding:2px 8px;">${escapeXml(REVIEW_BADGE)}</span>
          </div>
          <h2 id="drawer-title" style="margin:0;font-size:20px;color:#0f2b38;"></h2>
          <div class="muted" id="drawer-form" style="margin-top:4px;"></div>
        </div>
        <button type="button" class="btn btn-ghost btn-sm" id="drawer-close" aria-label="Close rule details">Close ✕</button>
      </div>
      <div id="drawer-body"></div>
    </div>
  </div>

  <footer>
    <div class="footer-inner">
      <div><strong>${escapeXml(REVIEW_BADGE)}</strong> · ${escapeXml(DISCLAIMER_LINE)}</div>
      <div style="display:flex;gap:12px;flex-wrap:wrap;">
        <a href="https://github.com/loopfunder/tax-writeoff-atlas" target="_blank" rel="noopener noreferrer">GitHub Repo</a>
        <a href="https://loopfunder.com/projects/tax-writeoff-atlas/join.txt" target="_blank" rel="noopener noreferrer">Contribute (join.txt)</a>
        <a href="https://policyengine.org" target="_blank" rel="noopener noreferrer">PolicyEngine</a>
        <a href="./LICENSE-ASSETS">CC0-1.0 Data</a>
      </div>
    </div>
  </footer>

  <script>
    window.__TAX_ATLAS__ = ${payload};
  </script>
  <script>
    ${csvCategorizerSrc}
    ${atlasStateSrc}

    (function () {
      const DATA = window.__TAX_ATLAS__;
      const RULES = (DATA.rules || []).map(ruleForReview);
      const OPEN_SLOTS = DATA.openSlots || [];
      const TREAT = ${JSON.stringify(TREATMENT_META)};

      const state = parseAtlasState(window.location.search);
      let statement = null;
      let pendingRead = null;
      const importNote = document.getElementById('csv-import-note');
      const shareField = document.getElementById('mixed-use-range');
      const shareLabel = document.getElementById('mixed-use-label');

      function esc(s) {
        return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
      }

      function syncUrl() {
        const qs = buildAtlasQuery({
          view: state.view,
          id: state.id,
          occupation: state.occupation,
          category: state.category,
          line: state.line,
          q: state.q,
          demo: state.demo,
        });
        const nextUrl = window.location.pathname + qs;
        window.history.replaceState(null, '', nextUrl);
      }

      function populateDropdowns() {
        const cats = [...new Set(RULES.map((r) => r.category))].sort();
        const lines = [...new Set(RULES.map((r) => r.schedule_c_line))];
        const catSel = document.getElementById('category-select');
        const lineSel = document.getElementById('line-select');
        for (const c of cats) {
          const opt = document.createElement('option');
          opt.value = c;
          opt.textContent = c;
          catSel.appendChild(opt);
        }
        for (const l of lines) {
          const opt = document.createElement('option');
          opt.value = l;
          opt.textContent = l;
          lineSel.appendChild(opt);
        }
        catSel.value = state.category;
        lineSel.value = state.line;
        document.getElementById('search-input').value = state.q;
        document.getElementById('count-verified').textContent = String(RULES.length);
        document.getElementById('count-open').textContent = String(OPEN_SLOTS.length);
        document.getElementById('open-heading-count').textContent = String(OPEN_SLOTS.length);
      }

      function setActiveTab(viewName) {
        const effective = viewName === 'rule' ? 'explorer' : viewName;
        for (const btn of document.querySelectorAll('.tab-btn')) {
          btn.setAttribute('aria-selected', btn.dataset.view === effective ? 'true' : 'false');
        }
        document.getElementById('panel-explorer').classList.toggle('hidden', effective !== 'explorer');
        document.getElementById('panel-categorizer').classList.toggle('hidden', effective !== 'categorizer');
        document.getElementById('panel-open').classList.toggle('hidden', effective !== 'open');
      }

      function filteredRules() {
        const needle = state.q.trim().toLowerCase();
        return RULES.filter((r) => {
          if (state.occupation !== 'all' && !(r.occupations || []).includes(state.occupation) && !(r.occupations || []).includes('all')) {
            return false;
          }
          if (state.category !== 'all' && r.category !== state.category) return false;
          if (state.line !== 'all' && r.schedule_c_line !== state.line) return false;
          if (!needle) return true;
          const hay = [
            r.rule_id, r.title, r.category, r.schedule_c_line, r.form_reference,
            r.eligibility_summary, ...(r.keywords || []),
          ].join(' ').toLowerCase();
          return hay.includes(needle);
        });
      }

      function renderExplorer() {
        const list = filteredRules();
        document.getElementById('explorer-status').textContent =
          'Showing ' + list.length + ' of ' + RULES.length + ' federal and state rules (tax year 2026).';
        const grid = document.getElementById('rule-grid');
        if (!list.length) {
          grid.innerHTML = '<div class="muted">No rules match your filter. Try clearing the search box or switching occupation preset.</div>';
          return;
        }
        grid.innerHTML = list.map((r) => {
          const t = r.review_note ? TREAT.review : TREAT[r.treatment_flag] || TREAT.review;
          let host = 'irs.gov';
          try { host = new URL(r.source_url).hostname.replace(/^www\\./, ''); } catch {}
          return '<article class="rule-card">' +
            '<div class="card-top">' +
              '<span class="rule-id-tag">' + esc(r.rule_id.toUpperCase()) + ' · ' + esc(r.schedule_c_line) + '</span>' +
              '<span class="treat-badge" style="background:' + t.bg + ';color:' + t.fg + ';">' + esc(t.label) + '</span>' +
            '</div>' +
            '<h3 class="rule-title">' + esc(r.title) + '</h3>' +
            '<div class="rule-meta">' + esc(r.category) + ' · ' + esc(host) + ' · ' + (r.test_vectors || []).length + ' test vectors</div>' +
            '<p class="rule-summary">' + esc(r.eligibility_summary) + '</p>' +
            '<div class="card-footer">' +
              '<span class="mono muted">' + esc(r.source_sha256.slice(0, 12)) + '…</span>' +
              '<button type="button" class="btn btn-sm" data-open-rule="' + esc(r.rule_id) + '">Inspect Rule →</button>' +
            '</div>' +
          '</article>';
        }).join('');
      }

      function renderOpenSlots() {
        const grid = document.getElementById('open-slots-grid');
        grid.innerHTML = OPEN_SLOTS.map((s) => (
          '<article class="rule-card">' +
            '<div class="card-top">' +
              '<span class="rule-id-tag">' + esc(s.item_id.toUpperCase()) + ' · OPEN</span>' +
              '<span class="treat-badge" style="background:#e7f3f2;color:#0b4f4a;">' + esc(s.spec?.schedule_c_line || 'Schedule C') + '</span>' +
            '</div>' +
            '<h3 class="rule-title">' + esc(s.title) + '</h3>' +
            '<div class="rule-meta">' + esc(s.spec?.category || 'Open Slot') + ' · Slot: data/' + esc(s.item_id) + '/data.json</div>' +
            '<p class="rule-summary">' + esc(s.detail?.summary || '') + '</p>' +
            '<div class="card-footer">' +
              (s.spec?.suggested_source_url
                ? '<a class="btn btn-sm btn-ghost" href="' + esc(s.spec.suggested_source_url) + '" target="_blank" rel="noopener noreferrer">Official Source ↗</a>'
                : '<span></span>') +
              '<a class="btn btn-sm" href="https://loopfunder.com/projects/tax-writeoff-atlas/join.txt" target="_blank" rel="noopener noreferrer">Claim via Desk</a>' +
            '</div>' +
          '</article>'
        )).join('');
      }

      function openDrawer(ruleId) {
        const rule = RULES.find((r) => r.rule_id === ruleId);
        if (!rule) return;
        state.view = 'rule';
        state.id = rule.rule_id;
        syncUrl();

        const t = rule.review_note ? TREAT.review : TREAT[rule.treatment_flag] || TREAT.review;
        document.getElementById('drawer-id').textContent = rule.rule_id.toUpperCase() + ' · ' + rule.schedule_c_line;
        const treatEl = document.getElementById('drawer-treat');
        treatEl.textContent = t.label;
        treatEl.style.background = t.bg;
        treatEl.style.color = t.fg;
        document.getElementById('drawer-title').textContent = rule.title;
        document.getElementById('drawer-form').textContent = rule.form_reference +
          (rule.form_reference.includes(String(rule.tax_year)) ? '' : ' · Tax Year ' + rule.tax_year);

        const shareUrl = window.location.origin + window.location.pathname + '?view=rule&id=' + encodeURIComponent(rule.rule_id);
        const vectorsRows = (rule.test_vectors || []).map((v) => (
          '<tr>' +
            '<td>' + esc(v.description) + '</td>' +
            '<td class="mono">' + esc(v.formula) + '</td>' +
            '<td class="num">' + formatMoney(v.expense_amount) + '</td>' +
            '<td class="num"><strong>' + formatMoney(v.deductible_amount) + '</strong></td>' +
          '</tr>'
        )).join('');

        document.getElementById('drawer-body').innerHTML =
          (rule.review_note ? '<div class="section-label">Before estimating</div><div class="audit-box">' + esc(rule.review_note) + '</div>' : '') +
          (rule.filing_url ? '<p><a href="' + esc(rule.filing_url) + '" target="_blank" rel="noopener noreferrer">2026 filing reference ↗</a> · The original record retains its submitted form label.</p>' : '') +
          '<div class="section-label">Eligibility Summary</div>' +
          '<p style="margin:0 0 10px;font-size:14px;">' + esc(rule.eligibility_summary) + '</p>' +

          '<div class="section-label">Documentation &amp; Receipts Required</div>' +
          '<ul class="doc-list">' + (rule.documentation_required || []).map((d) => '<li>' + esc(d) + '</li>').join('') + '</ul>' +

          '<div class="section-label">Common Audit Flags</div>' +
          '<div class="audit-box"><ul>' + (rule.common_audit_flags || []).map((f) => '<li>' + esc(f) + '</li>').join('') + '</ul></div>' +

          '<div class="section-label">Worked examples from the submitted record</div>' +
          '<div class="table-wrap"><table style="min-width:420px;"><thead><tr><th>Scenario</th><th>Formula</th><th class="num">Input</th><th class="num">Deductible</th></tr></thead><tbody>' + vectorsRows + '</tbody></table></div>' +

          '<div class="section-label">Local CSV Matcher Keywords</div>' +
          '<div class="kw-list">' + (rule.keywords || []).map((k) => '<span class="kw-chip">' + esc(k) + '</span>').join('') + '</div>' +

          '<div class="section-label">Verified Official Source &amp; Provenance</div>' +
          '<div class="prov-box">' +
            '<div><strong>Official URL:</strong> <a href="' + esc(rule.source_url) + '" target="_blank" rel="noopener noreferrer">' + esc(rule.source_url) + '</a></div>' +
            '<div class="mono" style="margin-top:4px;"><strong>SHA-256:</strong> ' + esc(rule.source_sha256) + '</div>' +
            '<div style="margin-top:4px;"><strong>Fetched:</strong> ' + esc(rule.fetch_date) + ' · <strong>Size:</strong> ' + esc(String(rule.source_bytes)) + ' bytes · <strong>Licence:</strong> ' + esc(rule.licence) + '</div>' +
            '<div style="margin-top:10px;display:flex;flex-wrap:wrap;gap:8px;">' +
              '<a class="btn btn-sm" href="' + esc(rule.policyengine_url) + '" target="_blank" rel="noopener noreferrer">Model Tax Impact on PolicyEngine ↗</a>' +
              '<a class="btn btn-sm btn-ghost" href="./data/' + esc(rule.rule_id) + '/data.json" target="_blank" rel="noopener noreferrer">Raw Rule JSON</a>' +
              '<a class="btn btn-sm btn-ghost" href="' + esc(shareUrl) + '">Deep Link</a>' +
            '</div>' +
          '</div>' +
          '<p class="muted" style="margin-top:12px;font-size:12px;">' + esc(DISCLAIMER_LINE) + '</p>';

        const backdrop = document.getElementById('rule-drawer-backdrop');
        backdrop.classList.add('open');
        backdrop.setAttribute('aria-hidden', 'false');
      }

      function closeDrawer() {
        const backdrop = document.getElementById('rule-drawer-backdrop');
        backdrop.classList.remove('open');
        backdrop.setAttribute('aria-hidden', 'true');
        if (state.view === 'rule') {
          state.view = 'explorer';
          state.id = null;
          syncUrl();
        }
      }

      function triggerDownload(filename, content, mime) {
        const blob = new Blob([content], { type: mime });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }

      function renderCategorizerResults() {
        const box = document.getElementById('csv-results');
        const clearBtn = document.getElementById('btn-clear-csv');
        if (!statement?.transactions.length) {
          box.classList.add('hidden');
          clearBtn.classList.add('hidden');
          for (const id of ['csv-kpis', 'csv-summary-body', 'csv-rows-body', 'csv-md-preview']) {
            document.getElementById(id).replaceChildren();
          }
          document.getElementById('btn-download-md').onclick = null;
          document.getElementById('btn-download-csv').onclick = null;
          shareField.disabled = true;
          shareLabel.textContent = '';
          return;
        }
        clearBtn.classList.remove('hidden');
        box.classList.remove('hidden');
        shareField.disabled = false;
        const res = categorizeExpenses(statement.transactions, RULES, {
          mixedUsePct: shareField.value, inputRows: statement.inputRows,
        });
        shareLabel.textContent = !shareField.validity.valid ? 'Enter 0 to 100' :
          res.totals.mixedUsePct === null ? 'Individual review' : res.totals.mixedUsePct + '% scenario';

        document.getElementById('csv-kpis').innerHTML = [
          ['Rows parsed', String(res.totals.rowCount)],
          ['Gross expenses', formatMoney(res.totals.grossTotal)],
          ['Pending review', String(res.totals.reviewCount)],
          ['Pending gross', formatMoney(res.totals.reviewGross)],
          ['Rows estimated', String(res.totals.rowCount - res.totals.reviewCount)],
          ['Est. subtotal', formatMoney(res.totals.estimatedDeductibleTotal)],
        ].map(([k, v]) => '<div class="kpi-card"><div class="kpi-label">' + esc(k) + '</div><div class="kpi-val">' + esc(v) + '</div></div>').join('');

        document.getElementById('csv-summary-body').innerHTML = res.summaryByRule.map((b) => (
          '<tr>' +
            '<td><button type="button" class="btn btn-ghost btn-sm" data-open-rule="' + esc(b.rule_id) + '">' + esc(b.rule_id.toUpperCase()) + '</button></td>' +
            '<td>' + esc(b.schedule_c_line) + '</td>' +
            '<td><strong>' + esc(b.title) + '</strong></td>' +
            '<td class="num">' + b.count + (b.review_count ? '<div class="muted">' + b.review_count + ' pending</div>' : '') + '</td>' +
            '<td class="num">' + formatMoney(b.gross_total) + '</td>' +
            '<td class="num"><strong>' + formatMoney(b.deductible_total) + '</strong></td>' +
            '<td><a href="' + esc(b.source_url) + '" target="_blank" rel="noopener noreferrer">Official Source ↗</a></td>' +
          '</tr>'
        )).join('');

        document.getElementById('csv-rows-body').innerHTML = res.items.map((it) => {
          const t = it.estimated_deductible === null ? TREAT.review : TREAT[it.treatment_flag] || TREAT.review;
          return '<tr>' +
            '<td style="white-space:nowrap;">' + esc(it.date || '-') + '</td>' +
            '<td><strong>' + esc(it.description) + '</strong>' + (it.notes ? '<div class="muted" style="font-size:12px;">' + esc(it.notes) + '</div>' : '') + '</td>' +
            '<td class="num">' + formatMoney(it.amount) + '</td>' +
            '<td class="num"><strong>' + formatMoney(it.estimated_deductible) + '</strong></td>' +
            '<td>' + (it.rule_id ? '<span class="rule-id-tag">' + esc(it.rule_id.toUpperCase()) + '</span> ' : '') + esc(it.schedule_c_line) + '</td>' +
            '<td><span class="treat-badge" style="background:' + t.bg + ';color:' + t.fg + ';margin-right:6px;">' + esc(t.label) + '</span>' + esc(it.flag_note) + '</td>' +
          '</tr>';
        }).join('');

        const md = buildCpaMarkdownChecklist(res);
        const csvOut = buildCpaCsvExport(res);
        document.getElementById('csv-md-preview').textContent = md;
        document.getElementById('btn-download-md').onclick = () => triggerDownload('schedule-c-cpa-checklist.md', md, 'text/markdown;charset=utf-8');
        document.getElementById('btn-download-csv').onclick = () => triggerDownload('schedule-c-categorized-expenses.csv', csvOut, 'text/csv;charset=utf-8');
      }

      function handleCsvText(text) {
        if (pendingRead?.readyState === FileReader.LOADING) pendingRead.abort();
        pendingRead = null;
        document.getElementById('csv-file-input').value = '';
        shareField.value = '';
        statement = parseStatement(text);
        const count = statement.transactions.length;
        importNote.textContent = text === null ? '' : count
          ? 'Imported ' + count + ' of ' + statement.inputRows + ' rows. Check any skipped credits, zeros or unreadable entries against your statement.'
          : 'No expense rows found. Check the file for a description, a debit or amount column, valid dollar amounts and balanced quotes.';
        renderCategorizerResults();
      }

      function readStatement(file) {
        if (!file) return;
        handleCsvText(null);
        document.getElementById('btn-clear-csv').classList.remove('hidden');
        importNote.textContent = 'Reading the file on this device…';
        const reader = new FileReader();
        pendingRead = reader;
        reader.onload = () => handleCsvText(String(reader.result || ''));
        reader.onerror = () => {
          handleCsvText(null);
          importNote.textContent = 'The browser could not read this file. Choose a local CSV file and try again.';
        };
        reader.readAsText(file);
      }

      // Wire events
      document.querySelectorAll('.tab-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.view = btn.dataset.view;
          state.id = null;
          setActiveTab(state.view);
          syncUrl();
        });
      });

      document.getElementById('search-input').addEventListener('input', (e) => {
        state.q = e.target.value;
        renderExplorer();
        syncUrl();
      });
      document.getElementById('category-select').addEventListener('change', (e) => {
        state.category = e.target.value;
        renderExplorer();
        syncUrl();
      });
      document.getElementById('line-select').addEventListener('change', (e) => {
        state.line = e.target.value;
        renderExplorer();
        syncUrl();
      });

      document.getElementById('occupation-pills').addEventListener('click', (e) => {
        const btn = e.target.closest('.pill-btn');
        if (!btn) return;
        state.occupation = btn.dataset.occ;
        document.querySelectorAll('#occupation-pills .pill-btn').forEach((b) => b.classList.toggle('active', b === btn));
        renderExplorer();
        syncUrl();
      });

      document.addEventListener('click', (e) => {
        const trigger = e.target.closest('[data-open-rule]');
        if (trigger) openDrawer(trigger.getAttribute('data-open-rule'));
      });

      document.getElementById('drawer-close').addEventListener('click', closeDrawer);
      document.getElementById('rule-drawer-backdrop').addEventListener('click', (e) => {
        if (e.target === e.currentTarget) closeDrawer();
      });
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') closeDrawer();
      });

      document.getElementById('btn-load-sample').addEventListener('click', () => handleCsvText(SAMPLE_FREELANCER_CSV));
      document.getElementById('btn-clear-csv').addEventListener('click', () => handleCsvText(null));
      shareField.addEventListener('input', renderCategorizerResults);
      document.getElementById('csv-file-input').addEventListener('change', (e) => readStatement(e.target.files?.[0]));

      const dz = document.getElementById('csv-dropzone');
      dz.addEventListener('dragover', (e) => { e.preventDefault(); dz.classList.add('dragover'); });
      dz.addEventListener('dragleave', () => dz.classList.remove('dragover'));
      dz.addEventListener('drop', (e) => {
        e.preventDefault();
        dz.classList.remove('dragover');
        readStatement(e.dataTransfer?.files?.[0]);
      });

      // Boot
      populateDropdowns();
      document.querySelectorAll('#occupation-pills .pill-btn').forEach((b) => {
        b.classList.toggle('active', b.dataset.occ === state.occupation);
      });
      renderExplorer();
      renderOpenSlots();

      if (state.demo) {
        state.view = 'categorizer';
        setActiveTab('categorizer');
        handleCsvText(SAMPLE_FREELANCER_CSV);
      } else {
        setActiveTab(state.view);
        if (state.view === 'rule' && state.id) openDrawer(state.id);
      }
    })();
  </script>
</body>
</html>
`;
}

function buildDataPackage(rules, ndjsonBytes, ndjsonHash) {
  return {
    profile: 'tabular-data-package',
    name: 'tax-writeoff-atlas',
    title: 'Open Freelancer & Schedule C Write-Off Guide',
    description: `${REVIEW_BADGE}. ${DISCLAIMER_LINE} Canonical CC0-1.0 federal and state tax rules with SHA-256 provenance and deterministic eligibility test vectors.`,
    version: '0.1.0',
    licenses: [
      {
        name: 'CC0-1.0',
        title: 'Creative Commons Zero v1.0 Universal',
        path: 'https://creativecommons.org/publicdomain/zero/1.0/',
      },
    ],
    resources: [
      {
        name: 'rules-ndjson',
        path: 'data/all.ndjson',
        format: 'ndjson',
        mediatype: 'application/x-ndjson',
        bytes: ndjsonBytes,
        hash: `sha256:${ndjsonHash}`,
      },
      ...rules.map((r) => {
        const rel = `data/${r.rule_id}/data.json`;
        const buf = fs.readFileSync(path.join(ROOT, rel));
        return {
          name: r.rule_id,
          title: r.title,
          path: rel,
          format: 'json',
          mediatype: 'application/json',
          bytes: buf.length,
          hash: `sha256:${sha256(buf)}`,
        };
      }),
    ],
  };
}

function main() {
  const dataDir = path.join(ROOT, 'data');
  const thumbsDir = path.join(ROOT, 'thumbs');
  fs.mkdirSync(thumbsDir, { recursive: true });

  const ruleDirs = fs.readdirSync(dataDir)
    .filter((d) => /^r\d{3}$/.test(d) && fs.existsSync(path.join(dataDir, d, 'data.json')))
    .sort();

  const rules = ruleDirs.map((id) => JSON.parse(fs.readFileSync(path.join(dataDir, id, 'data.json'), 'utf8')));

  for (const rule of rules) {
    fs.writeFileSync(path.join(thumbsDir, `${rule.rule_id}.svg`), renderThumbSvg(rule), 'utf8');
  }

  const ndjsonText = rules.map((r) => JSON.stringify(r)).join('\n') + '\n';
  fs.writeFileSync(path.join(dataDir, 'all.ndjson'), ndjsonText, 'utf8');

  const indexData = buildIndexData(ROOT, { local: true });
  fs.writeFileSync(path.join(dataDir, 'index.json'), JSON.stringify(indexData, null, 2) + '\n', 'utf8');

  const builtSet = new Set(rules.map((r) => r.rule_id));
  const deskItemsDir = path.join(ROOT, 'desk/items');
  const openSlots = fs.readdirSync(deskItemsDir)
    .filter((n) => n.endsWith('.json'))
    .sort()
    .map((n) => JSON.parse(fs.readFileSync(path.join(deskItemsDir, n), 'utf8')))
    .filter((item) => !builtSet.has(item.item_id));

  const dp = buildDataPackage(rules, Buffer.byteLength(ndjsonText, 'utf8'), sha256(Buffer.from(ndjsonText, 'utf8')));
  fs.writeFileSync(path.join(ROOT, 'datapackage.json'), JSON.stringify(dp, null, 2) + '\n', 'utf8');

  fs.writeFileSync(path.join(ROOT, 'index.html'), buildHtml(rules, openSlots), 'utf8');
  console.log(`BUILT tax-writeoff-atlas: ${rules.length} verified rules, ${openSlots.length} open slots, ${rules.length} SVG thumbs, index.html, data/index.json, data/all.ndjson, datapackage.json`);
}

main();
