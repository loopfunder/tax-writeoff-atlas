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

Review eligibility and form lines against the official source for the stated tax year. The checker evaluates the example arithmetic. A keyword match still needs individual review.

Submit only the assigned JSON file. For a local preview, run `npm run build` in a disposable checkout. It rewrites generated files.

## Read a 2026 expense worksheet

Import a CSV with a merchant or description and a debit or amount column. Include the posting date and a business purpose when available. A named debit column takes priority. For a single amount column, negative charges imply positive inflows. A positive-only export is treated as a card statement. Check the imported count against the original and remove any remaining deposits. The browser processes the file locally.

- **Review** leaves the CSV estimate blank and excludes the charge from the subtotal. The worksheet shows both the number and gross value of pending rows. A calculated **$0.00** stays zero.
- **Business share** starts blank for every import. Enter 0–100% only when the same documented share applies to each eligible mixed-use expense. Otherwise review those receipts separately.
- **Ordinary costs** assume current, wholly business use. A supported business meal example uses the usual 50% limit. Check who attended, the purpose, the receipt and exceptions in the [2026 Schedule C instructions](https://www.irs.gov/instructions/i1040sc). Vehicle charges, elections, adjustments and annual limits require additional records.
- **Gifts** generally share one [$25 limit per recipient per tax year](https://uscode.house.gov/us/usc/119-120/t26/s274/). Two gifts of $18 and $20 to one client can use up the limit together. Verify prior and indirect gifts, [exclusions and incidental charges](https://www.irs.gov/publications/p463) before assigning any amount.

For the viewer and worksheet, qualifying business gifts and expenses under an elected de minimis safe harbor use [2026 Schedule C, Part V, lines 48 and 27b](https://www.irs.gov/pub/irs-pdf/f1040sc.pdf). Qualified business income uses [2026 Form 1040, line 13b](https://www.irs.gov/pub/irs-pdf/f1040.pdf). The original submitted JSON and its source digest remain available separately. Check the year on any IRS link when preparing a return.

## Licences

- **Data records (`data/rNNN/data.json`, `data.csv`, `data.ndjson`, `catalog.json`):** `CC0-1.0` Public Domain (`LICENSE-ASSETS`).
- **Tools and web app code:** `Apache-2.0` (`LICENSE`).
