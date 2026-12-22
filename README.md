# Last Long

**Will the money last?** A comprehensive FIRE (Financial Independence, Retire Early) planning calculator with Monte Carlo simulation, tax modeling, and life event planning.

<p align="center">
  <a href="https://lastlong.app/"><strong>Try it now at lastlong.app</strong></a>
</p>

<!-- SCREENSHOT: Full analysis results page — the main output users see after running a simulation -->
![Analysis Results](assets/analysis-results.png)

---

## What It Does

Last Long models your entire financial life from today through retirement and beyond. You enter your current situation — income, assets, expenses, housing, children — and it projects year-by-year whether your money will last, accounting for taxes, inflation, Social Security, and the unexpected.

Every calculation runs in your browser. There are no accounts, and your plan is not stored on a server. It lives in your browser, and leaves it only in links or files you choose to share. Open source.

### Key Features

- **Year-by-year projections** with inflation-adjusted income, expenses, and portfolio growth
- **Monte Carlo simulation** (up to 25,000 trials) for probability-based retirement confidence
- **Tax modeling** — federal brackets, payroll tax, capital gains, Social Security taxation, early-withdrawal penalties, and an effective state tax rate you can adjust
- **Multiple withdrawal strategies** — constant dollar, percent of portfolio, guardrails, variable percentage withdrawal (VPW)
- **Life event planning** — children's education, career changes, downsizing, inheritances, one-off expenses
- **Stress testing** — recessions, long bear markets, high inflation, a housing crash, a health crisis, or an AI-driven loss of income
- **Cost of living presets** — LCOL through UHCOL with one click
- **Several plans** — save plans under names, or export and import them as files
- **Shareable plans** — copy a link that contains all your inputs

---

## Screenshots

### Inputs

<!-- SCREENSHOT: Personal tab showing age, filing status, state, and cost of living buttons -->
![Personal Details](assets/input-personal.png)

<!-- SCREENSHOT: Income tab with earned income, raises, social security, and pension -->
![Income](assets/input-income.png)

<!-- SCREENSHOT: Assets tab showing account balances and annual contributions -->
![Assets](assets/input-assets.png)

<!-- SCREENSHOT: Expenses tab with category breakdown and LCOL-HCOL range column -->
![Expenses](assets/input-expenses.png)

<!-- SCREENSHOT: Housing tab — either own/mortgage view or rent view -->
![Housing](assets/input-housing.png)

<!-- SCREENSHOT: Children tab with a child card expanded showing post-college support timing -->
![Children](assets/input-children.png)

<!-- SCREENSHOT: Events tab showing one-off expenses and/or stress event cards -->
![Life Events](assets/input-events.png)

<!-- SCREENSHOT: Assumptions tab — return rates, inflation, asset allocation, withdrawal strategy selector, and simulation method -->
![Assumptions](assets/input-assumptions.png)

### Analysis Output

<!-- SCREENSHOT: Summary dashboard with success rate, FI age, key metrics -->
![Summary Dashboard](assets/output-summary.png)

<!-- SCREENSHOT: Income and Expenses charts -->
![Income vs Expenses](assets/output-income-expenses.png)

<!-- SCREENSHOT: Portfolio projection chart (with Monte Carlo bands if enabled) -->
![Portfolio Projection](assets/output-portfolio.png)

<!-- SCREENSHOT: Tax analysis breakdown -->
![Tax Analysis](assets/output-tax.png)

<!-- SCREENSHOT: Scenario comparison table -->
![Scenarios](assets/output-scenarios.png)

<!-- SCREENSHOT: Year-by-year projection table (a few rows visible) -->
![Projection Table](assets/output-projections.png)

<!-- SCREENSHOT: Inputs & Assumptions summary at bottom of results -->
![Inputs Summary](assets/output-inputs-summary.png)

---

## How It Works

All amounts you enter are in **today's dollars**. The projection engine automatically adjusts for inflation:

| Input | How It Grows |
|-------|-------------|
| Salary | Annual raise % you set |
| Expenses | General inflation (or per-category override) |
| Healthcare | While someone works, the amount you enter. In retirement, estimated from age and income (marketplace plans, then Medicare) or your own figure, growing at a separate healthcare inflation rate (default 5.5%) |
| Yearly contributions | Stay the same each year |
| Inheritances, planned income changes, downsizing proceeds | General inflation until they happen |
| Child education | General inflation, applied to the year they start college |
| Child launch costs | General inflation, each expense applied at its specific age |
| One-off expenses | Inflation-adjusted if you check the box |
| Housing costs | Rent, property tax, insurance, and maintenance are inflation-adjusted; the mortgage payment is fixed |
| Social Security | Estimated from your years of work and earnings, or the benefit you enter, with an optional reduction |

### Taxes and Withdrawals

When income does not cover a year's expenses and taxes, the difference is withdrawn from your accounts in a fixed order. Each type of account is taxed by its own rules, including early-withdrawal penalties and required minimum distributions. The tax rules are simplified, and optional strategies such as Roth conversions are not modeled.

### Child Launch Cost Timing

When you enter post-college support amounts, each hits at a specific age:

| Expense | When |
|---------|------|
| Grad school help | Support start age (one-time) |
| Car help | Support start age + 1 year |
| Rent subsidy | Spread evenly over entire support period |
| Wedding help | Child age 28 |
| Down payment help | Support end age (one-time) |

### Withdrawal Strategies

| Strategy | Description |
|----------|-------------|
| Constant Dollar | Fixed inflation-adjusted amount (classic 4% rule) |
| % of Portfolio | Withdraw a fixed percentage of current balance each year |
| Guardrails | Adjust spending up/down based on portfolio performance |
| VPW | Variable Percentage Withdrawal — adjusts by age and balance |

---

## Privacy

Your plan is calculated and saved in your browser. It is never sent to a server.

- **Share links** contain your whole plan, compressed but not encrypted, so anyone with the link can read all your inputs. The plan is in the part of the URL after `#`, which browsers do not send to the server, and it is removed from the address bar when the link is opened.
- **Analytics:** the site uses Vercel Web Analytics for anonymous page-view counts. Anything after `?` or `#` is removed from the page address before it is reported, so analytics never receive your plan.

---

## Development

```bash
npm install
npm run dev     # Start dev server
npm run build   # Production build
npm test        # Run tests
```

Built with Next.js, React, TypeScript, Tailwind CSS, Zustand, and Recharts.
