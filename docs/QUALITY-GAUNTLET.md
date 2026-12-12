# Quality Gauntlet — Open Freelancer & Schedule C Write-Off Guide

> **MACHINE-CHECKED · PENDING CPA REVIEW**
> Informational deduction reference & receipt organizer citing official IRS publications — not tax advice.

Use the [live board and submission instructions](https://loopfunder.com/projects/tax-writeoff-atlas/join.txt) to select a rule. Your contribution is one file at `data/rNNN/data.json`. The seed item specifications (`r001`–`r036`) list `agree = 2`. Contributor specifications (`r037`–`r060`) list `agree = 1`. Check the individual brief for the assigned path and scope.

## Check the authority and year

1. Identify who qualifies, what the rule covers and which amounts to exclude. Check the form, instructions and effective dates for the specific jurisdiction and tax year. A current web page may still describe an earlier filing year. If a rule changed midyear, state the dates and test both periods.
2. Choose the most relevant official source. Read the passage and follow cross-references. Identify the form, line, publication chapter or regulation in `form_reference` so a reader can find the rule even after the site changes. Use original wording.
3. Fetch the source once and measure the exact saved response body. For example, run the following in a shell with curl and shasum, substituting the official page you checked. Confirm the final destination and inspect the saved page for errors or access challenges before using the digest.

```sh
(
  set -eu
  url='https://www.irs.gov/instructions/i1040sc'
  body=$(mktemp "${TMPDIR:-/tmp}/lf-guide.XXXXXXXX")
  curl --proto '=https' --proto-redir '=https' --fail --silent --show-error --location \
    --output "$body" --write-out '%{http_code} %{url_effective}\n' "$url"
  date -u +%F
  wc -c < "$body"
  shasum -a 256 "$body"
  file "$body"
  echo "Inspect the response saved at $body"
)
```

Record the fetch date, byte count and digest together. The hash describes that particular response. A later fetch may change even if the tax rule stays the same. Remove the temporary copy after inspection and keep any supporting notes outside your submission.

## Check the examples and CSV matches

- Include at least two examples. Show a qualifying expense and the fact that disqualifies a similar expense. Add a partial amount or a boundary case when the rule has an allocation or cap. For example, if records support $39 of a $60 charge, a 65% allocation should return $39. Explain how the records establish that share.
- Recalculate the results independently. The checker trusts the supplied eligibility decision, rates and caps. Its formulas model individual examples and omit some filing constraints.
- Write specific lowercase phrases for the CSV matcher. It chooses the longest substring found in the description or notes. Check an intended match and a close miss against the other rules. A receipt keyword cannot establish business purpose.
- Review the estimate separately from the test vectors. The categorizer uses a shared percentage for mixed expenses and can miss exclusions or per-recipient caps. Use the taxpayer’s records to establish each eligible share. Include the supporting documents and likely mistakes in the rule.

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
| `eligibility_summary` | Plain-English summary (`>= 24` chars) grounded in the fetched official government source |
| `fetch_date` | `"YYYY-MM-DD"` date the official URL was fetched |
| `form_reference` | Non-empty string (e.g. `"Form 1040 Schedule C, Part V and IRS Pub. 463"`) |
| `keywords` | Array of `>= 2` lowercase non-empty strings for local CSV matching |
| `licence` | `"CC0-1.0"` |
| `occupations` | Array of `>= 1` values from: `"all"`, `"freelancer"`, `"developer"`, `"creator"`, `"consultant"`, `"rideshare"` |
| `policyengine_url` | `"https://policyengine.org"` (or a `https://policyengine.org/...` URL) |
| `rule_id` | Slot ID matching `^r\d{3}$` (e.g. `"r037"`) |
| `schedule_c_line` | Non-empty string (e.g. `"Part V"`, `"Line 9"`, `"State (IL-1040)"`) |
| `source_bytes` | Exact positive integer byte count of the live-fetched official source |
| `source_sha256` | Exact 64-char lowercase hex SHA-256 of the live-fetched official source |
| `source_url` | Official HTTPS URL on `*.irs.gov`, `*.gov`, or `*.state.<st>.us` |
| `tax_year` | Integer `2024`..`2027` matching the assigned year and supporting authority |
| `test_vectors` | Array of `>= 2` deterministic test objects (see below) |
| `title` | Descriptive rule title (`>= 4` chars) |
| `treatment_flag` | One of: `"full_deduction"`, `"fifty_percent_meals"`, `"mixed_use_allocation"`, `"capital_or_depreciation"`, `"above_the_line"`, `"qbi_deduction"`, `"state_rule"` |

## Executable `test_vectors` Schema

Each element in `test_vectors` uses these six keys in alphabetical order. For reproducible examples, supply the applicable rates, bases and limits in `params` even when defaults exist. The formulas below assume nonnegative inputs. The checker rounds to cents.

- `deductible_amount` (number, rounded to 2 decimals, matching `evaluateTestVector()` within `0.01`)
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
  - `"se_tax_half"` -> `(Math.min(net * 0.9235, params.ss_wage_base) * 0.124 + net * 0.9235 * 0.029) * 0.5`, where `net` is `params.net_earnings` or, if absent, `expense_amount`
  - `"qbi_20_percent"` -> `Math.min(params.qbi, params.taxable_income) * 0.2`
  - `"phaseout_startup"` -> `Math.max(0, Math.min(params.total_startup, params.base_cap - Math.max(0, params.total_startup - params.phaseout_start)))`
  - `"ineligible"` -> `0` (also whenever `eligible: false`)
- `params` (object with sorted keys; `{}` when no extra params needed)

## Verify locally before submitting

Replace `rNNN` with the assigned ID. Run these commands from the repository root with Node 20+.

```sh
item=rNNN
node tools/desk-check/local.mjs "data/$item/data.json"
node tools/gauntlet-rubric.mjs "data/$item/data.json"
npm test
```

See [the valid fixture](../fixtures/valid/data.json) for structure and [the verifier](../tools/desk-check/data-file.mjs) for formula details. The rubric scores licence, attestation, top-level key order, final newline and size. Even a score of 100 leaves citation accuracy and real-world eligibility for review. Submit only your assigned JSON file.
