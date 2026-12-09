// Deterministic pure-Node verifier for Open Freelancer & Schedule C Write-Off Guide (stage: data-check).
import { parseStrictJson } from './lib/strict-json.mjs';
import { VENDOR_OR_MODEL_RE } from '../remix/lib.mjs';

export const STAGE = 'data-check';
export const CHECKER_KIND = 'data-file';
export const ALLOWED_LICENCES = new Set(['CC0-1.0']);
export const REQUIRE_ATTESTED_ORIGINAL = true;
export const MAX_BYTES = 65536;

const FORBIDDEN_TIMESTAMP_KEYS = new Set(['timestamp', 'created_at', 'updated_at', 'fetched_at', 'generated_at']);
export const VALID_CATEGORIES = new Set([
  'Schedule C Operating',
  'Vehicle & Travel',
  'Home Office',
  'Equipment & Depreciation',
  'Retirement & Benefits',
  'Above-the-Line & QBI',
  'State Rules & Credits',
  'Occupation-Specific',
]);
export const VALID_TREATMENT_FLAGS = new Set([
  'full_deduction',
  'fifty_percent_meals',
  'mixed_use_allocation',
  'capital_or_depreciation',
  'above_the_line',
  'qbi_deduction',
  'state_rule',
]);
export const VALID_OCCUPATIONS = new Set([
  'all',
  'freelancer',
  'developer',
  'creator',
  'consultant',
  'rideshare',
]);
export const VALID_FORMULAS = new Set([
  'full',
  'percent_50',
  'business_use_percent',
  'mileage_rate',
  'home_office_simplified',
  'cap_limit',
  'se_tax_half',
  'qbi_20_percent',
  'phaseout_startup',
  'ineligible',
]);

const SHA256_RE = /^[0-9a-f]{64}$/;
const RULE_ID_RE = /^r\d{3}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const HTTPS_RE = /^https:\/\/[^\s<>"']+$/;
const OFFICIAL_GOV_HOST_RE = /(?:^|\.)(?:irs\.gov|gov|state\.[a-z]{2}\.us)$/i;

export const REQUIRED_TOP_KEYS = Object.freeze([
  'attested_original',
  'category',
  'common_audit_flags',
  'documentation_required',
  'eligibility_summary',
  'fetch_date',
  'form_reference',
  'keywords',
  'licence',
  'occupations',
  'policyengine_url',
  'rule_id',
  'schedule_c_line',
  'source_bytes',
  'source_sha256',
  'source_url',
  'tax_year',
  'test_vectors',
  'title',
  'treatment_flag',
]);

const VECTOR_KEYS = Object.freeze([
  'deductible_amount',
  'description',
  'eligible',
  'expense_amount',
  'formula',
  'params',
]);

function isPlainObject(v) {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

function round2(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

export function evaluateTestVector(vec) {
  const amt = Number(vec.expense_amount);
  const p = vec.params || {};
  if (!vec.eligible || vec.formula === 'ineligible') return 0;
  switch (vec.formula) {
    case 'full':
      return round2(Math.max(0, amt));
    case 'percent_50':
      return round2(Math.max(0, amt) * 0.5);
    case 'business_use_percent': {
      const pct = Number(p.business_use_pct);
      if (!Number.isFinite(pct) || pct < 0 || pct > 100) {
        throw new Error('business_use_pct must be between 0 and 100');
      }
      return round2(Math.max(0, amt) * (pct / 100));
    }
    case 'mileage_rate': {
      const miles = Number(p.miles);
      const rate = Number(p.rate);
      if (!Number.isFinite(miles) || miles < 0 || !Number.isFinite(rate) || rate <= 0) {
        throw new Error('mileage_rate requires non-negative miles and positive rate');
      }
      return round2(miles * rate);
    }
    case 'home_office_simplified': {
      const sqFt = Number(p.sq_ft);
      const rate = Number(p.rate ?? 5);
      const maxSqFt = Number(p.max_sq_ft ?? 300);
      if (!Number.isFinite(sqFt) || sqFt < 0 || !Number.isFinite(rate) || !Number.isFinite(maxSqFt)) {
        throw new Error('home_office_simplified requires numeric sq_ft, rate, max_sq_ft');
      }
      return round2(Math.min(sqFt, maxSqFt) * rate);
    }
    case 'cap_limit': {
      const cap = Number(p.cap);
      if (!Number.isFinite(cap) || cap < 0) {
        throw new Error('cap_limit requires non-negative cap');
      }
      return round2(Math.min(Math.max(0, amt), cap));
    }
    case 'se_tax_half': {
      const net = Number(p.net_earnings ?? amt);
      const ssCap = Number(p.ss_wage_base ?? 184500);
      const taxable = Math.max(0, net) * 0.9235;
      const ssTax = Math.min(taxable, ssCap) * 0.124;
      const medicareTax = taxable * 0.029;
      return round2((ssTax + medicareTax) * 0.5);
    }
    case 'qbi_20_percent': {
      const qbi = Math.max(0, Number(p.qbi ?? amt));
      const taxableIncome = Math.max(0, Number(p.taxable_income ?? qbi));
      return round2(Math.min(qbi, taxableIncome) * 0.2);
    }
    case 'phaseout_startup': {
      const total = Math.max(0, Number(p.total_startup ?? amt));
      const baseCap = Number(p.base_cap ?? 5000);
      const phaseoutStart = Number(p.phaseout_start ?? 50000);
      const reduction = Math.max(0, total - phaseoutStart);
      const immediate = Math.max(0, Math.min(total, baseCap - reduction));
      return round2(immediate);
    }
    default:
      throw new Error(`unsupported formula '${vec.formula}'`);
  }
}

function checkSortedKeysRecursive(value, pathLabel) {
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) {
      const err = checkSortedKeysRecursive(value[i], `${pathLabel}[${i}]`);
      if (err) return err;
    }
    return null;
  }
  if (!isPlainObject(value)) return null;
  const keys = Object.keys(value);
  const sorted = [...keys].sort();
  if (!keys.every((k, idx) => k === sorted[idx])) {
    return `${pathLabel} keys must be sorted alphabetically for deterministic blind agreement`;
  }
  for (const k of keys) {
    if (FORBIDDEN_TIMESTAMP_KEYS.has(k)) {
      return `disallowed non-deterministic timestamp key '${k}' at ${pathLabel}`;
    }
    const err = checkSortedKeysRecursive(value[k], `${pathLabel}.${k}`);
    if (err) return err;
  }
  return null;
}

function checkNoForbiddenStrings(value, pathLabel) {
  if (typeof value === 'string') {
    if (VENDOR_OR_MODEL_RE.test(value)) {
      return `${pathLabel} contains disallowed vendor or model reference`;
    }
    return null;
  }
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) {
      const err = checkNoForbiddenStrings(value[i], `${pathLabel}[${i}]`);
      if (err) return err;
    }
    return null;
  }
  if (isPlainObject(value)) {
    for (const [k, v] of Object.entries(value)) {
      const err = checkNoForbiddenStrings(v, `${pathLabel}.${k}`);
      if (err) return err;
    }
  }
  return null;
}

function checkStringArray(val, field, minLen = 1) {
  if (!Array.isArray(val) || val.length < minLen) {
    return `${field} must be an array with at least ${minLen} item(s)`;
  }
  for (let i = 0; i < val.length; i += 1) {
    if (typeof val[i] !== 'string' || !val[i].trim()) {
      return `${field}[${i}] must be a non-empty string`;
    }
  }
  return null;
}

export function verifySubmission({ itemId, files, text, bundleSha256 = '' }) {
  const fail = (reason) => ({ stage: STAGE, item_id: itemId, bundle_sha256: bundleSha256, accepted: false, reason });
  const raw = typeof text === 'string' ? text : (Array.isArray(files) && files.length === 1 ? files[0].text : null);
  if (typeof raw !== 'string' || raw.length === 0) return fail('submission file is empty');
  const bytes = Buffer.byteLength(raw, 'utf8');
  if (bytes >= MAX_BYTES) return fail(`file size ${bytes} must be strictly less than ${MAX_BYTES} bytes`);
  if (raw.includes('\r')) return fail('canonical file must use LF line endings (no CR)');
  if (!raw.endsWith('\n')) return fail('canonical file must end with a single trailing LF newline');

  let doc;
  try {
    doc = parseStrictJson(raw, { maxDepth: 10, maxLength: MAX_BYTES });
  } catch (err) {
    return fail(`invalid strict JSON (${err.message})`);
  }
  if (!isPlainObject(doc)) return fail('root JSON value must be an object');

  const sortErr = checkSortedKeysRecursive(doc, 'root');
  if (sortErr) return fail(sortErr);

  const keys = Object.keys(doc);
  for (const reqKey of REQUIRED_TOP_KEYS) {
    if (!Object.hasOwn(doc, reqKey)) return fail(`missing required field '${reqKey}'`);
  }
  const allowedSet = new Set(REQUIRED_TOP_KEYS);
  for (const k of keys) {
    if (!allowedSet.has(k)) return fail(`unknown field '${k}'`);
  }

  if (typeof doc.licence !== 'string' || !ALLOWED_LICENCES.has(doc.licence)) {
    return fail(`licence '${doc.licence ?? 'missing'}' is not allowed (expected CC0-1.0)`);
  }
  if (REQUIRE_ATTESTED_ORIGINAL && doc.attested_original !== true) {
    return fail('attested_original must be boolean true');
  }
  if (typeof doc.rule_id !== 'string' || !RULE_ID_RE.test(doc.rule_id)) {
    return fail('rule_id must match rNNN');
  }
  if (itemId && doc.rule_id !== itemId) {
    return fail(`rule_id '${doc.rule_id}' does not match slot '${itemId}'`);
  }
  if (typeof doc.title !== 'string' || doc.title.trim().length < 4) {
    return fail('title must be a descriptive string');
  }
  if (!VALID_CATEGORIES.has(doc.category)) {
    return fail(`category '${doc.category}' is not in the allowed set`);
  }
  if (!VALID_TREATMENT_FLAGS.has(doc.treatment_flag)) {
    return fail(`treatment_flag '${doc.treatment_flag}' is not valid`);
  }
  if (typeof doc.schedule_c_line !== 'string' || !doc.schedule_c_line.trim()) {
    return fail('schedule_c_line must be a non-empty string');
  }
  if (typeof doc.form_reference !== 'string' || !doc.form_reference.trim()) {
    return fail('form_reference must be a non-empty string');
  }
  if (!Number.isInteger(doc.tax_year) || doc.tax_year < 2024 || doc.tax_year > 2027) {
    return fail('tax_year must be an integer between 2024 and 2027');
  }
  if (typeof doc.eligibility_summary !== 'string' || doc.eligibility_summary.trim().length < 24) {
    return fail('eligibility_summary must be a clear explanation (>= 24 chars)');
  }

  if (typeof doc.source_url !== 'string' || !HTTPS_RE.test(doc.source_url)) {
    return fail('source_url must be an HTTPS URL');
  }
  let parsedSource;
  try {
    parsedSource = new URL(doc.source_url);
  } catch {
    return fail('source_url is not a valid URL');
  }
  if (!OFFICIAL_GOV_HOST_RE.test(parsedSource.hostname)) {
    return fail(`source_url host '${parsedSource.hostname}' must be an official .gov or state government domain`);
  }

  if (typeof doc.policyengine_url !== 'string' || !doc.policyengine_url.startsWith('https://policyengine.org')) {
    return fail('policyengine_url must point to https://policyengine.org');
  }
  if (typeof doc.source_sha256 !== 'string' || !SHA256_RE.test(doc.source_sha256)) {
    return fail('source_sha256 must be a 64-char lowercase hex digest');
  }
  if (!Number.isInteger(doc.source_bytes) || doc.source_bytes <= 0) {
    return fail('source_bytes must be a positive integer');
  }
  if (typeof doc.fetch_date !== 'string' || !DATE_RE.test(doc.fetch_date)) {
    return fail('fetch_date must be YYYY-MM-DD');
  }

  for (const [arrField, minLen] of [
    ['documentation_required', 2],
    ['common_audit_flags', 2],
    ['keywords', 2],
    ['occupations', 1],
  ]) {
    const err = checkStringArray(doc[arrField], arrField, minLen);
    if (err) return fail(err);
  }
  for (let i = 0; i < doc.keywords.length; i += 1) {
    if (doc.keywords[i] !== doc.keywords[i].toLowerCase()) {
      return fail(`keywords[${i}] must be lowercase`);
    }
  }
  for (let i = 0; i < doc.occupations.length; i += 1) {
    if (!VALID_OCCUPATIONS.has(doc.occupations[i])) {
      return fail(`occupations[${i}] '${doc.occupations[i]}' is not valid`);
    }
  }

  if (!Array.isArray(doc.test_vectors) || doc.test_vectors.length < 2) {
    return fail('test_vectors must contain at least 2 deterministic test cases');
  }
  for (let i = 0; i < doc.test_vectors.length; i += 1) {
    const vec = doc.test_vectors[i];
    if (!isPlainObject(vec)) return fail(`test_vectors[${i}] must be an object`);
    const vk = Object.keys(vec);
    for (const reqK of VECTOR_KEYS) {
      if (!Object.hasOwn(vec, reqK)) return fail(`test_vectors[${i}] missing '${reqK}'`);
    }
    const vAllowed = new Set(VECTOR_KEYS);
    for (const k of vk) {
      if (!vAllowed.has(k)) return fail(`test_vectors[${i}] unknown field '${k}'`);
    }
    if (typeof vec.description !== 'string' || vec.description.trim().length < 8) {
      return fail(`test_vectors[${i}].description must be descriptive text`);
    }
    if (typeof vec.eligible !== 'boolean') {
      return fail(`test_vectors[${i}].eligible must be boolean`);
    }
    if (typeof vec.expense_amount !== 'number' || !Number.isFinite(vec.expense_amount) || vec.expense_amount < 0) {
      return fail(`test_vectors[${i}].expense_amount must be a non-negative number`);
    }
    if (typeof vec.deductible_amount !== 'number' || !Number.isFinite(vec.deductible_amount) || vec.deductible_amount < 0) {
      return fail(`test_vectors[${i}].deductible_amount must be a non-negative number`);
    }
    if (typeof vec.formula !== 'string' || !VALID_FORMULAS.has(vec.formula)) {
      return fail(`test_vectors[${i}].formula '${vec.formula}' is not valid`);
    }
    if (!isPlainObject(vec.params)) {
      return fail(`test_vectors[${i}].params must be an object`);
    }
    let expected;
    try {
      expected = evaluateTestVector(vec);
    } catch (err) {
      return fail(`test_vectors[${i}] evaluation error: ${err.message}`);
    }
    if (Math.abs(expected - vec.deductible_amount) > 0.01) {
      return fail(`test_vectors[${i}] deductible_amount (${vec.deductible_amount}) does not match evaluated formula (${expected})`);
    }
  }

  const wordingErr = checkNoForbiddenStrings(doc, 'root');
  if (wordingErr) return fail(wordingErr);

  return {
    stage: STAGE,
    item_id: itemId,
    bundle_sha256: bundleSha256,
    accepted: true,
    summary: `${itemId}: ${doc.title} (${doc.schedule_c_line}, ${doc.tax_year}, ${doc.test_vectors.length} vectors, ${bytes} B)`,
    stats: { keys: keys.length, bytes, test_vectors: doc.test_vectors.length },
  };
}
