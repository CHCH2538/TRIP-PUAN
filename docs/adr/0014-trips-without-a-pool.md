# Trips without a pool: treats, budgets and hidden bills

Date: 2026-12-22. Status: **Proposed (owner answered every question on Jira SUC-113; waiting on the owner's look at the screens, the security lead's PR review and the owner's yes to ship)**. Covers SUC-113. Builds on [ADR 0010](0010-side-expense-payments.md).

## Context
Every Trip asked who holds the money, even when nobody collects any: friends who split at the end, or one person paying for everyone. Those Trips need a log of spending, a way to say "this one is on me", and a budget.

## Decision

### 1. Asked on each Trip, first on the money step
- Create trip asks: collect a pool (today's flow), no pool and log what is spent, or "I pay for everyone". The last two are the same kind of Trip; they differ only in how the pay-back switch starts on a new bill.
- Only a no-pool Trip gets any of this. A pool Trip looks and works as before.
- The Trip creator can turn the pool on at any time, and off only before any Pool money is recorded.

### 2. A bill is a Side expense
- No new table. A no-pool Trip's bills are Side expenses, so splitting, Side payments, Settlement and data export work unchanged. `side_expenses.kind` says what is different: empty (others pay back), `treat`, `hidden_amount` or `hidden_item`.
- On a no-pool Trip a bill may be for the payer alone, which a pool Trip still refuses.
- A Treat is the payer's spending: Balance and Settlement skip it. A split Budget counts a bill against the people it was for, Treat or not.

### 3. Budget
- None, one for the Trip, split per Member (equal until the Trip creator edits the parts, which must add up), or private (each Member sets their own). Changed at any time by the Trip creator. Going over blocks nothing.
- A private Budget is returned only to its owner: never in a shared read, another Member's download or an unverified AI app.

### 4. A hidden bill keeps the promise made when it was saved
- The server picks the kind from the Budget at the moment of saving, never from the browser or an AI app: on a split Budget others also see whose it is (`hidden_item`), otherwise only the amount (`hidden_amount`).
- The form sends back the promise it showed. If the Budget changed meanwhile the save is refused (`hide` / `changed`) and the new text is shown.
- An edit that says nothing about hiding leaves a hidden bill as it was saved, so an AI app that changes only the amount never shows it. Showing it, or adding someone to it, has to be asked for (`hide`: `none`, or `hideFromOthers`: `everything` for an AI app); without that, adding someone is refused (`hide` / `not_alone`).
- When the Budget changes later, saved bills keep their kind. An anonymous bill on a Trip that becomes split counts on one "personal" line, not in anyone's part; only its payer sees it in their own.
- Hiding is done on the server, in one place (`side-expense-visibility.ts`). For anyone but the payer a hidden bill has no ID, title, category, note or day, and its page is not found. Charts put hidden bills in one "personal" figure, for the payer too. A day's total on รายจ่าย adds up only the bills the viewer sees under it.

### 5. LINE groups say nothing new
- No names and no amounts of these bills in a group. No pool digest, Shortfall or Money holder message on a no-pool Trip.

### 6. Five optional columns, added by the owner
- `trips.moneyMode`, `trips.budgetType`, `trips.budgetSatang`, `members.budgetSatang`, `side_expenses.kind`, added with `scripts/add-no-pool-columns.mjs` (a dry run unless `--write`).
- They are written only for a no-pool Trip and read as empty when missing. Code that runs before they exist keeps pool Trips working; only creating a no-pool Trip, or turning one's pool off, fails.

## Consequences and caveats
- On a Trip of two, the other person can tell whose a hidden bill is. The switch says so.
- Two small leaks are accepted: a Member with money recorded can't be removed, and Settlement's "recalculated on" date moves when a bill does.
- Money mode and Budget changes are not in the Change history: that would need a wider enum on a live column.
- Turning the pool off keeps the Pool wallet row, its account and its holder, out of sight, so turning it on again brings them back.
- Adding someone to a hidden bill shows all of it to everyone; the form asks first.

## Not done here
- No deploy, no Production database access, no env change. The owner runs the script before the deploy.
- Hidden bills and Budgets on pool Trips.
