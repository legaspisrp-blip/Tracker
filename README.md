# Ledger · Personal Finance Dashboard

A real working personal-finance app. Track expenses, income, debts, credit utilization, budgets, goals, and forecasts. All numbers are computed live from data you enter — there is no fake or seed data. Data is kept in your browser and, when you sign in, synced through Supabase so every laptop shows the same thing.

---

## Quick start

This is a static-site app — no build step, no framework CLI, no `npm install`. Open `index.html` and you're running.

### Run locally

```bash
# Recommended — serve over http to avoid file:// quirks
python3 -m http.server 8080
# then visit http://localhost:8080
```

### Deploy on GitHub Pages

1. Push this folder to a new GitHub repo (e.g. `ledger-app`).
2. **Settings → Pages → Source**: `Deploy from a branch` → `main` / root.
3. Save. Live at `https://<username>.github.io/ledger-app/` in ~1 minute.

### Deploy on Vercel / Netlify

Drop the folder in or import the repo. Framework preset: **Other**. Build command: *(empty)*. Output directory: *(empty)*. Deploy.

---

## How it works

### Single source of truth
All app state lives in one object managed by a React reducer (`store.js`). Every change runs through `dispatch()` and is auto-persisted to `localStorage` (key `ledger:state:v2`).

### Real computations
The `computed` slice in `useStore()` recomputes derived values (cash on hand, savings rate, DTI, health score, upcoming bills, etc.) every render via `useMemo`. No stale numbers anywhere.

### Reversible transactions
Adding / editing / deleting a transaction correctly applies, reverses, and re-applies its effect on the linked cash account, debt counter, and credit balance. No drift.

### Auto-recurring rules
Monthly recurring rules auto-generate a transaction on the first render of the month at or past their `dueDay`. They only fire once per month.

---

## Features

| Screen | What it does |
|---|---|
| **Overview** | KPI ticker · 6-month cashflow chart · upcoming bills · by-category spend · debt summary · goal previews · recent transactions |
| **Cash Checker** | Survival runway (days until unpaid bills and usual spending use up cash, with no new pay) · safety score · 30-day cash vs obligations · account breakdown |
| **Earnings** | Each client's paydays, and the invoice or timesheet that goes with each one · received vs expected by month · tax withheld |
| **Payments** | Each month's bills under the paycheck that covers them: salary from the 30th to the 14th pays the 1st, from the 15th to the 28th pays the 15th, and the third paycheck of a client paid every two weeks stays in its month · tick to pay, drag to another paycheck · loan payoff sliders |
| **Invoices** | Upload a file, or create an invoice and save it as PDF or email it · draft / sent / paid / overdue |
| **Taxes** | PH self-employed estimate: 8% vs graduated with 40% deduction vs itemized · quarterly forms, deadlines, 2307 credits |
| **Reminders** | Bell, browser notification and daily email while the app is open · calendar file (.ics) for when it is closed |
| **Transactions / Expenses / Income** | Full CRUD · search · filter (date range, category, account) · CSV export |
| **Calendar** | Dynamic month/year navigation · agenda view · debts + recurring + credit cycles + actuals overlaid |
| **Debt** | Per-debt CRUD · snowball / avalanche / due-date sorting · live payoff calculator with months-saved & interest-avoided |
| **Credit** | Per-line CRUD · utilization analyzer · "Record payment" flow (reduces balance + creates linked tx) · pay-to-30% recommendations |
| **Health & Loan** | Composite 0–100 health score · 4 sub-scores · loan eligibility simulator with live amortization, DTI projection, risk level |
| **Forecast** | Live USD to PHP rate, with a slider to try other rates · best/safe/risk scenarios · 60-day cash trajectory · expected-income CRUD · upcoming obligations |
| **Money Coach** | Rule-based real analysis of your data — warnings, recommendations, wins. Spending patterns, DTI, util, savings rate, budget overruns |
| **Budgets** | Per-category caps · pacing · projected close · over-budget chips |
| **Goals** | Targets · contributions · deadlines · progress bars |
| **Recurring** | Monthly rules · auto-generate transactions · last-run timestamp |
| **Reports** | 4 tabs: Personal Income Statement · Personal Ledger · Full Cash Flow Report · Financial Health Summary · Print/Save as PDF · CSV export |
| **Settings** | Profile · Appearance (variant A/B, light/dark, accent) · Categories CRUD · Cash accounts CRUD · Data backup/restore/reset |

---

## File map

| File | What it holds |
|---|---|
| `index.html`, `styles.css`, `vendor/` | Entry page, shared styles, local copies of React, supabase-js and EmailJS |
| `store.js` | All state, actions and derived numbers |
| `money.js` | Pay schedules, bills, loan payoff, PH tax rates (`PH_TAX`), reminders, calendar file |
| `cloud-bridge.js`, `supabase-sync.js`, `sync-merge.js` | Sign-in, and syncing and merging between devices |
| `files.js` | Invoice file storage |
| `reminders.js` | Bell, notifications, daily email, reminder settings |
| `theme.js`, `ui.js`, `charts.js`, `shell.js`, `app.js` | Look, shared controls, navigation, routing |
| `screens-*.js` | One file per screen or group of screens |

After changing a script, raise the `?v=` number in `index.html` so browsers fetch the new copy.

---

## How to edit common things

### Change the default categories

Edit `EMPTY_STATE.categories` in `store.js`. Or use the Settings → Categories screen at runtime.

### Add a new screen

1. Create the component, register it on `window` at the bottom of its file.
2. Add a NAV entry in `shell.js` (with `group` and `icon` keys).
3. Add the screen ID to the appropriate role's `canSee` array in `shell.js · ROLE_PERMS`.
4. Wire it into the `<App>` router in `app.js`.

### Add a new icon

Add a path to `ICONS` in `ui.js`. Reference by key in `<Glyph d={ICONS.yourKey} />`.

### Change the palette

`theme.js · PALETTES` — four palettes (`a-light`, `a-dark`, `b-light`, `b-dark`). Edit hex / oklch values.

### The dollar rate
`fx.js` asks Wise for the USD to PHP mid-market rate every minute while the page is visible. If Wise does not answer it uses the daily rate from open.er-api.com, then the last rate it saw. The page always says which one is showing. Wise documents this endpoint as needing sign-in, although it answers without one today, so keep the fallback. `settings.fxRate` in `store.js` is only the last resort.

### Starting a year fresh
Settings → Data → Load plan file → Clear and start fresh. It downloads a backup, then keeps only what the plan file holds. The state gets a `startedAt` stamp; in sync the newest stamp wins outright, so a laptop that was off can't merge the old records back.

### Receipts
`receipt-reader.js` reads PDF receipts in the browser with PDF.js and looks for a receipt, reference, transaction or invoice number, the amount and the date. Add a biller's wording to `LABELS` if its number is missed. `receipts.js` stores them in `state.receipts`; files go to the same private bucket as invoices. Photos and scans have no text to read, so their number is typed in. A payment record made in Ledger is marked as the payer's own, not an official receipt.

### Savings log
`goals.js` keeps `state.savingsLog`: money added, taken out or moved, with its date and place. Entries show only on the Goals page and never create transactions, but they do move the balances of the accounts involved (`acct` on each entry). Cash on hand is account balances plus savings kept outside any account.

### Opening cash and corrections
`cash-records.js` holds `state.opening`; each month's opening and closing cash follow from it and the records, and any difference from the real balances is its own line. A bill rule can name a goal (`goalId`, `goalPlace`, `thenGoalId`): paying it is still spending, and a linked savings entry (`txId`) records the money kept. A correction file (`ledgerFix`), opened with Load plan file, puts named records right after a preview.

### Paying part of a bill
A bill can have several payments (transactions with the same `plannedExpenseId`). `part: true` on it keeps it open until they add up; `billsFor` gives `got` and `left`. `settleBill` in store.js works out the status after any payment is added, edited or removed.

### Payment log
Debt and Credit list every linked payment with what was left after it (`pay-log.js`). It is view only on purpose: changes go through Payments or Transactions.

### Tax filing report
`tax-report.js` fills a worksheet for 1701Q, 1701A/1701, 2551Q or the whole year from `Money.taxYear`. Print it, save it as a PDF, or email it with EmailJS. Nothing is sent to the BIR.

### What's still owed
`Money.openBills` and `Money.openPays` list unpaid bills and unlogged pay, late ones included, up to two months back and never before the start date. Overview, Cash Checker, Forecast, Money Coach, Health and Payments all use them, so their totals agree.

### Sent pay periods
`pay-sync.js`: Earnings, Timesheets and Invoices share `state.payLog[key]`. Sending from any of them locks the hours, sets the pay expected and marks the linked invoice sent. Pay date and invoice due date move together.

### Bills for goals
`goal-bills.js`: a bill marked `keep` asks for a goal and a wallet every time it is paid, on Payments and on Expected vs Actual.

### Start date
`state.trackFrom` hides unpaid paydays, bills and reminders before it (`start-date.js`, `Money.periodsFor`, `Money.billsFor`). Single paydays can be deleted (`payLog[key].removed`, `noSend`) and brought back.

### Reconciliation
`reconcile.js` compares typed balances with each account, records or corrects the difference, and can record what `cashGap` (cash held minus opening cash and all records) can't explain. History is in `state.reconciliations`.

### Transfers
`transfers.js` keeps `state.transfers`: money moved between two cash accounts. It changes both balances and nothing else; only a bank fee becomes a transaction (`transferId`). Money moved for a goal is saved as a savings entry instead.

### Timesheets
`print-docs.js` is the shared design of printed invoices, payment records and timesheets. It sets no paper size on purpose, so the page fills any paper and the browser leaves out its own date and web address.

`pay-savings.js` sets money aside for goals from each client's paycheck on Payments. `state.savingPlans` holds one amount per client, column and goal, from a month on or for one month. Ticking one logs a normal savings entry with a `planKey`. Reconcile links entries that were already logged (`matched`), and no money moves. `Money.goalReach` works out the month each goal is reached from the plans and kept bills. `Money.savingOutlook` is the month-by-month table on Goals, and `Money.extraPays` finds the extra paycheck in months with three (or five weekly) paydays.

`timesheets.js` keeps `state.timesheets` (one entry per client and day) and `rates` on each income source. `Money.sheetFor` turns a pay period's hours into pay; dollar rates use the live Wise rate. Pay periods come from the client's schedule on Earnings. Dates picked by hand are kept per payday in `payLog` (`covFrom`, `covTo`), or as a repeating cut-off in the source's `cutoffs`.

### Change the recap film
`motion/recap.html` is a [HyperFrames](https://github.com/heygen-com/hyperframes) composition: a 13-second GSAP timeline. Open it alone and it uses sample numbers; `recap.js` passes it the real month. The wallet itself is drawn in `wallet-art.js` and styled in `wallet.css`.

### Bundled libraries
`vendor/` holds PDF.js (Apache-2.0), GSAP, the HyperFrames player and runtime (Apache-2.0), and the Baloo 2 and Familjen Grotesk fonts (SIL Open Font License).


## Architecture notes

### Why no framework / build step
Plain HTML and scripts, with libraries kept in `vendor/`. It deploys anywhere and still opens when a CDN is blocked.

### Why globals over imports
Scripts are loaded in order and share exports through `window`. It's not pretty, but it keeps the file count small and the deployment trivial.

### Why a reducer instead of Zustand/Redux
React's built-in `useReducer` is enough for this size of app. No external state library to learn. The shape and actions are designed to be drop-in compatible with Supabase/Firebase RPC calls when you want server state.

---

## Known limits

1. **The live rate needs internet.** Offline, Ledger shows the last rate it saw and says so.
2. **Email and browser reminders need the app open.** Use the calendar file for alerts at any time.
3. **Tax figures are estimates**, and created invoices do not replace BIR-registered ones.
4. **PDFs use the browser's print dialog.**

---

## Roles

| Role | Sees |
|---|---|
| **Owner** | All 16 screens · full CRUD · settings |
| **Assistant** | Transactions · Expenses · Income · Calendar · Recurring · Settings (no analytics, debt, credit, reports, forecast) |

Switch role: sign out from the sidebar's user card.

---

## License

Personal use. No license declared — add your own (MIT recommended) before publishing.

### Monthly reports
`report-print.js` works out one month (`monthStats`, `monthPlan`) for every report tab and for the printed report. An item counts in the month it was paid, or the month it is due while unpaid.
