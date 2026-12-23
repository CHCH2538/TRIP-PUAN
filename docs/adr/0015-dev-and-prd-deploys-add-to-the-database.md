# DEV and PRD: a deploy adds what the database lacks

Date: 2026-12-23. Status: **Proposed (owner answered every question on Jira SUC-115; waiting on the security review, and on the owner's yes to each setup step)**. Covers SUC-115.

## Context
New columns were added to the live database by hand, with a script and a temporary key, before the deploy that needed them. There was one database, the live one, so nothing could be tried anywhere else.

## Decision

### 1. Two branches
- `DEV`: a merge deploys the DEV site by itself. `PRD` (today's `main`, renamed): the live site, and the owner still starts every deploy.
- The steps below run only on branches with those names. A deploy from `main` does what it always did, so merging this changes nothing; renaming the branch is the switch. Remove the `main` path from `deploy.yml` after that.

### 2. The database first, and only additions
- `scripts/sync-schema.mjs` compares `schema.ts` with the live tables and adds missing tables, optional columns and indexes. It has no call that changes or deletes.
- Any other difference stops the deploy with nothing written: a new required column, a longer text, a new enum value, a narrower number range, another type. Those stay a hand-run job.
- What is in the database but not in the code is mentioned and left.
- If a step fails nothing goes live. Columns made before the failure stay, empty and optional; the running version ignores them and the next run carries on.

### 3. On PRD the owner approves the list
- An Appwrite key can't be limited to adding: `columns.write` also deletes. So the key that can write sits in its own GitHub environment, `PRD-schema-write`, which only the `PRD` branch can use and which waits for the owner. The list comes from a read-only key in `PRD-schema-read`.
- The approval is for that list. The adding job compares again and stops if the list is another one. Nothing missing, no question.
- The build is made again after the approval. A build made with live settings is never kept as an artifact: this repo is public.

### 4. DEV can't reach real people
- Its own Appwrite project, Vercel project, LINE provider, Login channel and bot. LINE gives a person another user ID under another provider, so an ID from DEV means nothing to the live bot, and the other way round.
- Everyone the bot writes to comes from the database, and with `APP_STAGE=dev` the app refuses the live database. The DEV deploy also stops if the site's settings point at anything live.
- Never copy live data into DEV, and never add the DEV bot to a real group.

## Consequences and caveats
- An additive unique index can make the running version's writes fail between the two steps. The list shows "unique"; look before approving.
- Appwrite's Free plan pauses a project after 7 days without work in its Console. A paused DEV database fails the DEV deploy; restore it in the Console.
- The DEV bot has its own monthly message allowance, apart from the live bot's.
- `vercel.json`'s daily jobs also run on the DEV site, for its made-up Trips.
