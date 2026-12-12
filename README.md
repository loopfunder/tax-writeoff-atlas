# Open Freelancer & Schedule C Write-Off Guide

> **MACHINE-CHECKED · PENDING CPA REVIEW**
> Informational deduction reference & receipt organizer citing official IRS publications — not tax advice.

An open, CC0-1.0 public-domain deduction and credit rule guide for U.S. freelancers, sole proprietors, developers, creators, consultants, and gig workers, paired with a **100% client-side in-browser Expense CSV Categorizer & CPA Checklist Builder** (zero financial data uploaded).

- **Live Guide & Local CSV Categorizer:** https://loopfunder.github.io/tax-writeoff-atlas/
- **Full Tax-Bracket Modeling:** https://policyengine.org
- **Find an open rule on the live board** · https://loopfunder.com/projects/tax-writeoff-atlas/join.txt

## What Is Included

- **36 federal and state seed rules (`data/r001/data.json`..`data/r036/data.json`)** covering Schedule C Lines 8–27 & Part V, Home Office (Simplified Method & Form 8829), Self-Employed Health Insurance & Half SE Tax (Schedule 1), Section 199A QBI (Form 8995), Section 179 & Bonus Depreciation, Standard Business Mileage Rate, 50% Business Meals, Software/SaaS, Hardware/De Minimis Safe Harbor, SEP-IRA / Solo 401(k) / SIMPLE IRA, Continuing Education, Business Insurance, Legal & Professional Fees, Travel/Lodging, Advertising, Startup Costs (IRC Section 195), Bank/Merchant Fees, Bad Debts, Phone/Internet allocation, and California, New York, Texas, and Washington state rules.
- **24 contributor slots (`r037`–`r060`)** covering additional federal credits/deductions, occupation-specific rules, and state self-employed tax rules.
- **Verified Official Provenance:** Every rule cites an official government URL with exact `fetch_date`, `source_bytes`, and `source_sha256`.
- **Executable Deterministic Test Vectors:** Every rule ships at least two illustrative calculations evaluated directly by `tools/desk-check/data-file.mjs`.

## Check a contribution

Read [the quality guide](docs/QUALITY-GAUNTLET.md) and replace `rNNN` with your assigned rule ID. From the repository root, run these checks with Node 20+ after writing the file.

```sh
item=rNNN
node tools/desk-check/local.mjs "data/$item/data.json"
node tools/gauntlet-rubric.mjs "data/$item/data.json"
npm test
```

Review eligibility and form lines against the official source for the stated tax year. The checker evaluates the example arithmetic. The CSV tool estimates amounts from keywords and broad treatment flags, so a matched row still needs individual review.

Submit only the assigned JSON file. For a local preview, run `npm run build` in a disposable checkout. It rewrites generated files.

## Licences

- **Data records (`data/rNNN/data.json`, `data.csv`, `data.ndjson`, `catalog.json`):** `CC0-1.0` Public Domain (`LICENSE-ASSETS`).
- **Tools and web app code:** `Apache-2.0` (`LICENSE`).
