# Weekly plans, and repeating rounds on Create trip

Date: 2026-12-14. Status: **Proposed (owner answered all seven questions on 14 Dec 2026, Jira SUC-111; waiting on the security lead's PR review and the owner's yes to ship)**. Covers SUC-111. Builds on [ADR 0012](0012-monthly-collections.md).

The owner's words: "why couldn't i just set it right when i create the trip?"

## Context
ADR 0012 lets the Trip creator or Money holder make a monthly plan, but only from the new Collection page (S07). The owner wanted to set it while creating the Trip, and asked for weekly as well as monthly.

## Decision

### 1. Every week or every month, on both pages
- A round on the Create trip money step (S03) and a new Collection on S07 is one of: once, every week, every month. No daily (owner's pick: "keep only weekly and monthly").
- A repeating round follows ADR 0012 unchanged: same amount each time, until a last date, a target per Member, or both (whichever first); the last one under a target asks only what is left; refused, never cut short.
- Weekly is every 7 days from the first due date. At most 24 weeks, as 24 months (`stop` / `too_many`).
- The "until" date starts filled in with the Trip's start date (S03: from the details step; S07: when it is today or later), and can be changed or cleared.
- S03's "รวมต่อคน" counts the whole repeating round, not one week or month.

### 2. Saved the same way: no new column
- A repeating round is a plan of ordinary Collections sharing one `planId` (ADR 0012), so stopping, joining and leaving, lowering and delete work on weekly plans unchanged.
- Whether a plan is weekly is read from its own due dates (`planCadence`: two due dates less than 28 days apart make it weekly). No schema change.
- Names: "ออมรายสัปดาห์ 1/4" for weekly, "ออมรายเดือน 1/6" for monthly, in the creator's language, as S07 already did for monthly.

### 3. Create trip is still one transaction
- Creating a Trip writes 5 rows plus 2 per Collection, within Appwrite's 100 operations: at most 47 Collections in all (`MAX_CREATE_TRIP_COLLECTIONS`). More is refused as `collections.<n>.stop` / `too_big` on the last repeating round, with a message to add the rest later on the Trip page.
- At most 3 repeating rounds (ADR 0012's 3 open plans, `too_many_plans` on the fourth).
- The rounds are expanded by one pure function (`src/domain/planned-rounds.ts`) that the browser previews with and the server saves from.

### 4. Reminders
- A weekly plan's Collections get the 1-day reminder only (owner's pick), so a weekly plan sends at most one group push a week. Monthly and one-off Collections keep both.

### 5. Wording
- The stop-plan button, sheet and toast say "แผนเก็บ" and "ครั้ง" instead of "ทุกเดือน" and "เดือน", so they fit weekly plans too.

## Consequences and caveats
- A weekly plan of a single Collection (target reached in one week) reads as monthly and gets both reminders, as any one-off Collection does.
- A weekly plan uses more of the shared monthly LINE budget than a monthly one (about 4 pushes a month instead of 2); the 3-plan cap still holds.

## Not done here
- No deploy, no Production database access, no env change. No migration: nothing new is stored.
- The security lead's review of the PR, which is the merge gate.
