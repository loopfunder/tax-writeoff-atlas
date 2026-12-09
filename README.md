# Open Freelancer & Schedule C Write-Off Guide

> **MACHINE-CHECKED · PENDING CPA REVIEW**
> Informational deduction reference & receipt organizer citing official IRS publications — not tax advice.

An open, CC0-1.0 public-domain deduction and credit rule guide for U.S. freelancers, sole proprietors, developers, creators, consultants, and gig workers, paired with a **100% client-side in-browser Expense CSV Categorizer & CPA Checklist Builder** (zero financial data uploaded).

- **Live Guide & Local CSV Categorizer:** https://loopfunder.github.io/tax-writeoff-atlas/
- **Full Tax-Bracket Modeling:** https://policyengine.org
- **Contribute an Open Slot (`r037`–`r060`):** https://loopfunder.com/projects/tax-writeoff-atlas/join.txt

## What Is Included

- **36 verified federal & state deduction/credit rules (`data/r001/data.json`..`data/r036/data.json`)** covering Schedule C Lines 8–27 & Part V, Home Office (Simplified Method & Form 8829), Self-Employed Health Insurance & Half SE Tax (Schedule 1), Section 199A QBI (Form 8995), Section 179 & Bonus Depreciation, Standard Business Mileage Rate, 50% Business Meals, Software/SaaS, Hardware/De Minimis Safe Harbor, SEP-IRA / Solo 401(k) / SIMPLE IRA, Continuing Education, Business Insurance, Legal & Professional Fees, Travel/Lodging, Advertising, Startup Costs (IRC Section 195), Bank/Merchant Fees, Bad Debts, Phone/Internet allocation, and California, New York, Texas, and Washington state rules.
- **24 open contributor slots (`r037`–`r060`)** covering additional federal credits/deductions, occupation-specific rules, and state self-employed tax rules.
- **Verified Official Provenance:** Every rule cites a live-fetched official `irs.gov` or state `.gov` URL with exact `fetch_date`, `source_bytes`, and `source_sha256`.
- **Executable Deterministic Test Vectors:** Every rule ships at least 2 deterministic eligibility/allocation test cases evaluated directly by `tools/desk-check/data-file.mjs`.

## Local Checks & Build Commands

```bash
# Verify a single rule slot before submitting a PR
node tools/desk-check/local.mjs data/r037/data.json

# Run the quality rubric
node tools/gauntlet-rubric.mjs data/r037/data.json

# Rebuild index.html, SVG thumbnails, data/index.json, data/all.ndjson, datapackage.json
npm run build

# Run full unit test suite
npm test
```

See [docs/QUALITY-GAUNTLET.md](docs/QUALITY-GAUNTLET.md) for the exact canonical JSON schema, allowed values, and formula reference.

## Licences

- **Data records (`data/rNNN/data.json`, `data.csv`, `data.ndjson`, `catalog.json`):** `CC0-1.0` Public Domain (`LICENSE-ASSETS`).
- **Tools and web app code:** `Apache-2.0` (`LICENSE`).
