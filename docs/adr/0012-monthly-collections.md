# Monthly plans: a Collection on the same day each month

Date: 2026-12-13. Status: **Proposed (owner answered all nine questions on 13 Dec 2026, Jira SUC-109; pre-check security review done 13 Dec, its medium findings M1 to M3 fixed; waiting on the security lead's PR review and the owner's yes to ship)**. Covers SUC-109.

The owner's words: "i want to add recurring payment feature. lets say i want to collect 500thb every set date every month until it reached either target date or target amount".

It builds on SUC-11 (Collections), SUC-26 (Left member), SUC-37 (reminders), SUC-57 (deleting a Collection), SUC-102 (Trip home pay box) and ADR 0011 (lowering an amount).

## Context

All facts are from main `c5f33ff`.

- A Collection is one request with one amount and one due date. Per-Member amounts live in `collection_amounts`; `0` means exempt. A Member with no row owes the Collection's amount, so a new joiner owes every Collection already made.
- A Left member gets a `0` row only on Collections made after they left. Marking someone Left wrote no amount rows before this change.
- Balances count confirmed Payments minus shares and never read a Collection's amount, so a month nobody paid never becomes a Settlement debt, and money paid over a month is returned in the Settlement.
- Reminders go 3 days and 1 day before each Collection's due date.
- Trip home's pay box already shows only the current due Collection and folds later ones into "จ่ายล่วงหน้า".
- Appwrite transactions take at most 100 operations.

## Decision

The owner picked every recommended answer in three rounds (SUC-109 comments 12644, 12645, 12650).

### 1. Each month is its own Collection, all made at once
- The new-Collection form gets a "Repeat: once / every month" choice. Every month asks for the last date, a target per Member, or both; the plan stops at whichever comes first.
- All months (at most 24) are made up front, in one transaction with their Change history rows. Nothing runs on a schedule, so no cron job, no new failure mode, and every month shows up in history, reminders and the MCP reads like any Collection.
- The target is per Member. The last month asks only what is left to reach it, so it can be smaller. A Member's own amount is kept every month, capped at that last month's amount.
- Names are "{name} 1/n" to "n/n". With no name, the plan is named "ออมรายเดือน" ("Monthly savings" in English).
- Due day 29 to 31 falls on the last day of a shorter month, then goes back to the chosen day (`monthlyDueDate`).

### 2. One new column: `collections.planId`
- Every month of one plan carries the same `planId`; it is empty for a one-off Collection. It is set once and never changed.
- It is how the plan is found again (joining, leaving, stopping) without reading names, which the Trip creator can edit.
- **Migration:** an optional `varchar` in `src/server/data/schema.ts`, and the optional integer `collection_amounts.leftFromSatang` (section 3). `scripts/setup-appwrite.mjs` adds it. It must run on Production **before** the deploy, because the new code writes the column. Existing rows need no backfill (empty means one-off). This is the owner's step after review.

### 3. Joining, leaving and coming back
A second optional column, `collection_amounts.leftFromSatang`, marks a ฿0 that leaving wrote, with what the Member owed before.
Each is written as `collection_amounts` rows, so every existing reader (`own ?? collection.amountSatang`) works unchanged. "Due" means the due date is before today in Bangkok time; a month due today still counts as ahead.
- **Joining** (a new Member, by invite or name-only): a `0` row on each plan month already due. They owe only the months ahead.
- **Marked Left**: a `0` row on each plan month ahead, marked with what they owed. A `0` the Trip creator set is left alone. Months already due and every Payment stay; money paid ahead is returned in the Settlement.
- **Brought back**: each marked `0` on the months ahead goes back to what they owed (capped at the month's amount if it was lowered meanwhile). Unmarked `0` rows stay. A plan made while they were away marks their `0` the same way, so they owe its months ahead when they come back.
- Each changed month gets a `collection_updated` Change history row with the Member's before and after.
- These rows go in the same transaction as the Member write when they fit (49 changes); any rest is written right after, 50 changes per transaction.

### 3b. At most 3 open plans per Trip
Each plan month can send two reminder pushes from the one shared monthly LINE budget, so a Trip can have at most 3 plans with a month still ahead (`stop` / `too_many_plans`).

### 4. Stopping a plan
- The Trip creator can stop a plan from any of its months ("หยุดเก็บทุกเดือน", with a confirm sheet showing how many months go).
- It removes the months ahead (due after today) that have no Payment, with their own amounts and a `collection_deleted` Change history row each. A month with any Payment stays.
- As in SUC-57, each batch re-checks Payments, and the Trip creator's gate (open Trip, no Settlement), before commit; if a Payment landed, that batch is retried one month at a time; if the gate closed, it stops.
- The months that stay are renamed "1/k" to "k/k" by due date, where the name still ends in that pattern.

### 5. What does not change
- Amounts can only be lowered, as ADR 0011 says, month by month.
- Both reminders stay for every month.
- Trip home shows the plan as one current row (SUC-102 already folds the rest).
- Balances and the Settlement are unchanged. The split-funded bill case (Pool 2,000 + 2,500 own money by the Money holder) reconciles; a test covers it in `settlement.test.ts`.

## Consequences and caveats
- With several open plans, the rows beyond the first transaction's room are written in follow-up transactions; a failure between them is reported, but leaves some months unadjusted, which the Trip creator can fix by hand.
- A Slip still in draft does not keep its month from being stopped, the same as deleteCollection today.
- Stop renames only months whose name still ends in "i/n".
- Removing a single month by hand still works through the usual delete.

## Not done here
- No deploy, no Production database access, no env change. The migration ships as the schema change above, for the owner to review and run.
- The security lead's review of the PR, which is the merge gate. The pre-check's findings are in SUC-109.
