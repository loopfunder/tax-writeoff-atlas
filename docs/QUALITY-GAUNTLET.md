# Quality Gauntlet — Open Freelancer & Schedule C Write-Off Guide

> **MACHINE-CHECKED · PENDING CPA REVIEW**
> Informational deduction reference & receipt organizer citing official IRS publications — not tax advice.

Every rule submission lives at `data/rNNN/data.json` (e.g., `data/r037/data.json`) and is checked deterministically by `tools/desk-check/data-file.mjs` (`stage: data-check`) and requires blind agreement = 2 across independent runs.

## Canonical JSON Requirements

1. **Encoding & Size:** UTF-8, LF line endings only (no `\r`), single trailing `\n`, strict JSON, strictly less than `65536` bytes.
2. **Sorted Keys:** Every object at every nesting depth (root, `test_vectors[i]`, `test_vectors[i].params`) MUST have keys sorted in ascending ASCII alphabetical order.
3. **No Timestamps:** Never include `timestamp`, `created_at`, `updated_at`, `fetched_at`, or `generated_at`. Use `fetch_date` (`YYYY-MM-DD`).
4. **Licence & Attestation:** `"licence": "CC0-1.0"` and `"attested_original": true`.
5. **No Disallowed Vendor/Model Strings:** Zero AI vendor or model references anywhere in the file.

## Required Top-Level Fields (Alphabetical Order)

| Key | Type / Constraint |
| --- | --- |
| `attested_original` | `true` |
| `category` | One of: `"Schedule C Operating"`, `"Vehicle & Travel"`, `"Home Office"`, `"Equipment & Depreciation"`, `"Retirement & Benefits"`, `"Above-the-Line & QBI"`, `"State Rules & Credits"`, `"Occupation-Specific"` |
| `common_audit_flags` | Array of `>= 2` non-empty strings |
| `documentation_required` | Array of `>= 2` non-empty strings |
| `eligibility_summary` | Plain-English summary (`>= 24` chars) grounded in the fetched official `.gov` source |
| `fetch_date` | `"YYYY-MM-DD"` date the official URL was fetched |
| `form_reference` | Non-empty string (e.g. `"Form 1040 Schedule C, Part V; IRS Pub. 463"`) |
| `keywords` | Array of `>= 2` lowercase non-empty strings for local CSV matching |
| `licence` | `"CC0-1.0"` |
| `occupations` | Array of `>= 1` values from: `"all"`, `"freelancer"`, `"developer"`, `"creator"`, `"consultant"`, `"rideshare"` |
| `policyengine_url` | `"https://policyengine.org"` (or a `https://policyengine.org/...` URL) |
| `rule_id` | Slot ID matching `^r\d{3}$` (e.g. `"r037"`) |
| `schedule_c_line` | Non-empty string (e.g. `"Part V"`, `"Line 9"`, `"State (IL-1040)"`) |
| `source_bytes` | Exact positive integer byte count of the live-fetched official source |
| `source_sha256` | Exact 64-char lowercase hex SHA-256 of the live-fetched official source |
| `source_url` | Official HTTPS URL on `*.irs.gov`, `*.gov`, or `*.state.<st>.us` |
| `tax_year` | Integer `2024`..`2027` (use `2026` for current-year rules) |
| `test_vectors` | Array of `>= 2` deterministic test objects (see below) |
| `title` | Descriptive rule title (`>= 4` chars) |
| `treatment_flag` | One of: `"full_deduction"`, `"fifty_percent_meals"`, `"mixed_use_allocation"`, `"capital_or_depreciation"`, `"above_the_line"`, `"qbi_deduction"`, `"state_rule"` |

## Executable `test_vectors` Schema

Each element in `test_vectors` MUST contain these exact 6 keys (alphabetical):

- `deductible_amount` (number, rounded to 2 decimals; must match `evaluateTestVector()` within `0.01`)
- `description` (string, `>= 8` chars)
- `eligible` (boolean)
- `expense_amount` (non-negative number)
- `formula` — one of:
  - `"full"` -> `expense_amount`
  - `"percent_50"` -> `expense_amount * 0.5`
  - `"business_use_percent"` -> `expense_amount * (params.business_use_pct / 100)`
  - `"mileage_rate"` -> `params.miles * params.rate`
  - `"home_office_simplified"` -> `Math.min(params.sq_ft, params.max_sq_ft) * params.rate`
  - `"cap_limit"` -> `Math.min(expense_amount, params.cap)`
  - `"se_tax_half"` -> `(Math.min(net * 0.9235, ss_wage_base) * 0.124 + net * 0.9235 * 0.029) * 0.5`
  - `"qbi_20_percent"` -> `Math.min(params.qbi, params.taxable_income) * 0.2`
  - `"phaseout_startup"` -> `Math.max(0, Math.min(total_startup, base_cap - Math.max(0, total_startup - phaseout_start)))`
  - `"ineligible"` -> `0` (also whenever `eligible: false`)
- `params` (object with sorted keys; `{}` when no extra params needed)

## Verify Locally Before Submitting

```bash
node tools/desk-check/local.mjs data/r037/data.json
```

See `fixtures/valid/data.json` for a complete canonical passing example.
