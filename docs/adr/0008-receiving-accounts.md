# Receiving accounts: the Trip account, the Personal account, and bank details

Date: 2026-12-06. Status: **final** (security lead; PM accepted the open points on 6 Dec, Jira SUC-86 12296). **Revised 6 Dec:** the Personal account wait (section 6) now applies to every replace, by the owner's choice after the security review of PR #275. Covers SUC-86 and SUC-87. It builds on SUC-48, SUC-53, SUC-54 and SUC-62, and on ADR 0006 (fresh sign-in). File it as `docs/adr/0008`, together with the GLOSSARY terms in Jira 12296.

Terms, as in the GLOSSARY: **Trip account**, **Personal account**, **Receiving method** (PromptPay or bank account).

Owner decisions this ADR applies (question dialogs, 6 Dec):
1. "The Pool account should belong to the Trip and the personal account belongs to the user. And they should be able to choose it." (The owner's words. The GLOSSARY term for the first is Trip account.)
2. Create Trip asks who holds the money. "Me": choose the Trip account. "Someone else / decide later": no account is asked, and no Collection can start until a Money holder with an account is set.
3. The Trip account is chosen once, then it is the Trip's: "use my Personal account" (a copy) or "a separate account for this Trip". A later change to the Personal account does not change the Trip.
4. A receiver may choose PromptPay or bank details. One Receiving method at a time (PM's pick, owner informed). No bank-account QR (dev's research, Jira 12262).
5. A replaced Trip account waits 12 hours (SUC-62, unchanged). A replaced Personal account waits **1 hour**, every time, whether or not anyone owes that person (the owner's answer: "Every replace waits 1 hour"). A first set never waits. This replaces the first version of the rule ("only while someone owes that person").

PM decisions (6 Dec):
1. ~~A Side expense bill being paid to the person (SUC-85) also triggers the 1-hour wait.~~ No longer needed: every replace waits (owner decision 5).
2. For "someone else / decide later", the Trip creator stays Money holder until another Member accepts. The creator approves Advances meanwhile.

The rules were worked out on SUC-87 (Jira 12261, 12263, 12265, 12286). Where an older comment differs, this ADR wins.

## Context

**Today (main `01e1729`)**
- A Trip's receiving account is one PromptPay ID in `pool_wallets.promptPayId`. Create Trip requires it, and the creator becomes the Money holder.
- A person's own PromptPay is in `account_promptpay.promptPayId`, one per LINE account, used across Trips for Settlement transfers to them.
- Both are sealed (AES-256-GCM, `v1:<iv>:<ciphertext>`, the column name bound in, key `PROMPTPAY_KEY`). They are read in one place each: `tripPromptPayIdOf` and the gate `payeeRowFor`.
- Only the masked form leaves the server, except inside a QR for a payer who owes that receiver right now.
- Setting or replacing needs a LINE sign-in in the last 10 minutes.
- A replaced Trip account waits 12 hours once anything has been paid (`receiving-account-delay.ts`), with notices and a cancel. A Personal account change has no wait: only a 1:1 notice and a 7-day "account changed" notice for payers.
- The Money holder can change only until money first moves through the Pool wallet (`moneyHolderLock`). The creator asks a Member, and that Member accepts with their own account.

**What changes**
- Some people have no PromptPay, and some accounts that hold a Trip's shared money aren't PromptPay accounts. So a bank account (bank, account number, account name) becomes a second Receiving method.
- The creator isn't always the person who holds the money. So Create Trip must not force the creator's PromptPay.

**Why this needs an ADR:** it decides where an account number lives, who may set it, who may see it, and how long a change waits. A mistake here sends a Member's money to the wrong account, and the app can't get it back.

## Decision

### 1. Two kinds of account, never linked

| | Belongs to | Stored in | Set by | Pays for |
|---|---|---|---|---|
| **Trip account** | the Trip | `pool_wallets` | the Money holder | Collections (money into the Pool) and Settlement transfers into the Pool |
| **Personal account** | the person | `account_promptpay` | that person | Settlement transfers to them, and Side expense bills paid during the Trip (SUC-85) |

- "Use my Personal account" makes a **copy** on the Trip. The server opens the personal value and seals it again under the Trip's column. The client sends only the choice, never the number.
- After the copy, the two are separate. Changing one never changes the other.
- Each has exactly **one Receiving method at a time**: PromptPay or bank account. Choosing the other replaces the first.

### 2. Bank details: what is stored and how

- **Fields:** bank code (3 digits, from a fixed list in code), account number, account name.
- **Sealed:** the number and the name, each in its own column with its own label, in the same envelope and key as PromptPay. The bank code is plain. A value moved to another column must not open.
- **Columns** (all new and optional; no existing column changes):
  - `account_promptpay`: `receivingMethod`, `bankCode`, `bankAccountNumber`, `bankAccountName`, plus a waiting set for the 1-hour wait;
  - `pool_wallets`: the same four, plus `pending…` copies for the 12-hour wait.
- **Strict from day one:** a plain value in a new sealed column is refused on read in Production, whatever `PROMPTPAY_STRICT` says. A write with no key is refused, as for PromptPay.
- The new sealed columns join `PROMPTPAY_COLUMNS`, so the count script covers them.
- The three bank fields are always written together in one transaction and read together.
- **`pool_wallets.promptPayId` stays required.** A Trip whose account is a bank account, or that has no account yet, stores a fixed marker there, next to today's `REMOVED_PROMPTPAY_ID`. The markers are constants that carry no data. They are read in one place, `tripPromptPayIdOf`, and are never opened, masked, shown or paid to.
- **Never commit a real account number** to the repo, fixtures or tests. The repo is public. Tests use obviously fake numbers.

### 3. What the server checks on input

- The bank code is on the fixed list. Dev verifies the list by hand against the Bank of Thailand page in the PR.
- The account number is 10 to 15 digits after spaces and dashes are stripped. No checksum exists, so a typo can't be caught.
- The account name has a length cap and a character allowlist, with no control characters.
- Text read from an uploaded bank QR is parsed again on the server before it is sealed.
- A **confirm step** reads the bank, number and name back before saving. It shows only what the person just typed; the server never sends those values back for it.
- "Same as on file" compares opened values, never sealed ones.

### 4. Who may set or change an account

1. **Personal:** only the person, signed in. Nothing in the input names whose account it is.
2. **Trip account:** only the current Money holder. The Trip creator can't set or change someone else's.
3. **Never for someone else:** no Member enters details for another Member, and nobody enters them for a Name-only Member. Otherwise one Member could choose where another's money goes.
4. **Fresh sign-in:** every set, replace or switch of Receiving method needs a LINE sign-in in the last 10 minutes (ADR 0006), checked in `authorize` and again in `run`. So does accepting the Money holder role, because it sets where Pool money goes.
5. **Never through an AI app:** no MCP tool sets, changes or reveals an account (ADR 0007).

### 5. A Trip with no account yet (SUC-86)

- When the creator picks "someone else / decide later", the Trip is created with the "not set" marker and no account is asked.
- **The creator holds the Money holder role until someone else accepts it.** The role is never empty and is never given to anyone without their acceptance. This reuses today's flow: the creator asks a Member (`proposeMoneyHolder`), and that Member accepts with a fresh sign-in and chooses the Trip account (`acceptMoneyHolder`).
- **The screens say "no Money holder is set yet"** while the Trip account is empty. That is display only: in the data the creator holds the role, and approves Advances meanwhile (SUC-84).
  - **These screen words are replaced by ADR 0009** (sections 2 and 5; PM, Jira SUC-84 12352 point 1): the screens say the Trip creator holds the money for now. The rule in the data is unchanged.
- **While no account is set:**
  - no Collection can start (owner);
  - no screen, bot reply or share card shows a number, a stale number or a placeholder that looks like one;
  - the Pay sheet says there is no account yet.
- **Setting it the first time has no wait.** Nobody was being sent to an older account, so there is nothing to redirect. The notices still go out.
- **Once set, the Trip account can't be removed, only replaced.** Otherwise remove-then-set would skip the 12-hour wait. The only "removed" state stays SUC-54's (a Closed Trip whose Money holder deleted their account).
- The role can change only until money first moves through the Pool wallet (`moneyHolderLock`, unchanged). The screens must say this before the creator records the first Pool expense on a Trip they meant to hand over.

### 6. Waits on a change

All wait rules live in `receiving-account-delay.ts`. Nothing else decides a wait.

| Account | Waits | When |
|---|---|---|
| Trip account | **12 hours** | A replace once anything has been paid on the Trip (SUC-62, unchanged). No wait for a first set, or while nothing has been paid. |
| Personal account | **1 hour** (owner) | Every replace, whether or not anyone owes the person. No wait for a first set. |

- **A replace** is any set when a value is already on file, including a removed one, and any switch of Receiving method. So remove-then-set can't skip a wait.
- **A first set** is a set by a person with no Personal account row at all. Nobody was being sent to an older account, so there is nothing to redirect.
- **The hour always starts from the newest replace.** A replace made while another waits takes its place and the hour starts again. After a cancel, or after a remove (which also clears a waiting value), the next set waits the full hour, however long ago the cancel or remove was.
- **The Personal account wait reads no Trip data.** It depends only on whether the person has a row. No Settlement, Side expense, Trip date or Trip phase can turn it on or off, so nothing the person (or someone signed in as them) can record or delete changes it.
- **During a wait** payers keep the old account everywhere: the masked line, the QR and the copy action. The new value is sealed in its own waiting column and is never opened as the account in use.
- **Notice and cancel:**
  - Trip account: as SUC-62. The Money holder or the Trip creator can cancel.
  - Personal: a 1:1 LINE notice to the person and a banner on their Account screen. Only they can cancel.
  - A cancel needs only a normal session, because it only keeps the account already in use.
- A waiting value takes effect lazily on the next read, followed by the `forgetReads` re-read (SUC-65).
- **The 1 hour holds only with three other controls**, all required:
  - the fresh sign-in;
  - the 1:1 notice with a cancel;
  - the 7-day "account changed" notice that payers see on the transfer. It must also cover a bank account and a switch of Receiving method.

### 6a. The push reserve: 50 of 300 are for these notices (SUC-95, owner, 6 Dec 2026)

The notices in section 6 are the controls that make the 1-hour wait safe, so they must not be starved by other pushes.

- LINE's free plan gives 300 pushes a month, shared by all Trips. A push to a group counts once per Member.
- **A reserve of 50.** Pushes 251 to 300 of the month are for the receiving-account notices only: the 1:1 Personal account notices and the Trip account notices (push type `receiving-account`).
- **Everything else stops at 250 used:** reminders, celebrations, the daily Pool digest, and any push type added later. It is an allow-list: a new type is capped at 250 until this section names it. SUC-116 (25 Dec 2026) made some of them stop sooner, in a set order with reminders last (ADR 0009 section 7).
- **A group push that would pass 250 is refused whole,** never sent to part of the group. A notice is refused only when it would pass 300.
- The rule lives in one place, the quota check in `src/server/line/push.ts` (`MONTHLY_PUSH_CAP`, `PUSH_RESERVE`), so no caller can skip it.
- The app stays on the free plan (300).
- **A per-person cap on own-account notices (SUC-95, security's MEDIUM on PR #297):** at most 5 a day and 20 a month per person, by the Bangkok calendar day and month (the month as the push quota counts it). Past either the change still saves and the wait still applies; only the notice is skipped. It covers every Personal account notice (they all go through `toPerson` with `to` "me"). Trip account notices are not under it, so one person's own-account notices can't use up the reserve. Counted from `push_log.ownAccountKey` (`<sha256 of the LINE user ID>:<day>`: the day is an equal query, the month a startsWith on `<sha256>:<YYYY-MM>`; no LINE ID stored).

### 7. Who sees what

1. **Masked by default, for everyone, the owner of the account included.**
   - PromptPay: today's masked form.
   - Bank: the bank's short name and the last 4 digits ("กสิกรไทย ···· 7890").
   - Account name: shortened (first name and the first letter of the last name).
   - Masking is done on the server by one function with a branded type. A viewer's page payload must not contain the number at all.
2. **The full number and full account name** go only to a payer who owes that receiver right now. That is the same gate as today's QR: `payeeRowFor` for a Member, and the Pool-wallet rule for the Trip account.
3. **They are never in the first page render.** They come from one "show / copy" action:
   - a POST server action, never a GET route or a URL;
   - it runs the gate again on every call, is rate-limited per person, and answers with `no-store`;
   - it never answers once the transfer is received, the Trip is Closed or archived, or a new Money holder is being asked;
   - the number goes to the clipboard and is not kept in state, a store or browser storage.
4. **If the clipboard write fails,** a sheet shows the number. It opens only after that failed tap, adds no history entry, puts nothing in the URL, and clears the number when it closes.
5. **A PromptPay ID that is a national ID number** gets no copy button and no fallback sheet. QR only, as today. The screen doesn't say it is a national ID.

### 8. Where account details never appear

- **LINE group messages**, share cards and alt text: nothing. No bank, no digits, no account name (SUC-77).
- **LINE 1:1 messages:** at most the bank's short name and the last 4 digits.
- **AI apps:** masked only for known apps, nothing at all for unknown apps (ADR 0007). The show / copy action is never a tool.
- **Logs, errors, analytics, URLs, query strings, page metadata:** never. Errors carry a path and a code.
- **Change history:** the bank's short name and the masked number only, before and after.

### 9. Export and account delete

- **Export:** a person's own bank details appear in full in their own export only. A Trip account appears only in the export of the person who set it, as PromptPay does today.
- **Delete:**
  - the Personal account row is deleted, waiting value included;
  - a Closed Trip account set by them becomes `REMOVED`, with its bank fields and any waiting value cleared;
  - the new bank Change history actions join `PROMPTPAY_ACTIONS` in `account-delete.ts`, so their `fields` are cleared.
- Deleting an account is still blocked while the person is the Trip creator or Money holder of a Trip that isn't Closed.

### 10. Tests the build PRs must have

1. Seal and open per column; a value moved between columns fails; a plain value in a new column is refused in Production.
2. A viewer who isn't an allowed payer gets a page payload with no account number and no full name.
3. The show / copy action refuses each case in section 7, point 3.
4. Each wait:
   - Trip account: 12 hours on a replace after money moved; none on a first set or while nothing is paid;
   - Personal account: 1 hour on every replace, with someone owing and with nobody owing; none on a first set; the wait is the same after the person deletes their own Side expenses or a Trip's dates change;
   - remove-then-set waits, on both;
   - during a wait, payers get the old account only.
5. Create Trip with no account: a Collection can't start, and no surface shows a number.
6. "Use my Personal account": the request carries no number, and a later personal change leaves the Trip account as it was.
7. A bank code off the list, and a malformed number, are refused on the server.
8. Group cards, share cards and MCP results carry no account detail beyond what section 8 allows.
9. Export and delete, as section 9.
10. The push reserve (section 6a): at 250 used a reminder and a celebration are refused and a receiving-account notice is sent; the notice is refused only at 300; 249 plus 1 is sent and 250 plus 1 is refused for any other type; a group of 5 at 248 is refused.

Security checks the live column sizes for the sealed values on the schema PR.

## Consequences

- A receiver without PromptPay can be paid. The payer copies the bank details by hand and types the amount, so a wrong number or amount is possible, and the app can't check or undo it. The confirm step and the account name shown to the payer are the only guards.
- Once a payer has copied a full account number, they keep it. The gate limits who gets it and when.
- A Trip can exist with no account. Every screen and bot reply that assumed one needs a "not set" state.
- The creator may hold the Money holder role for a Trip where someone else will hold the money. If the creator records a Pool expense before handing over, the role is locked to them.
- The Personal account wait is 1 hour, shorter than the Trip account's 12. A person who misses the notice for an hour can have a Settlement transfer or a Side expense bill sent to a replaced account. The fresh sign-in and the payers' "account changed" notice lower that risk; they don't remove it.
- Every replace waits, also when nobody owes the person. Someone who fixes a mistyped account waits 1 hour, and payers are shown the old account meanwhile. They can remove the account at once (payers are then shown none); the new one still starts after the hour. The confirm step before a first save is the guard against the typo.
- More code to own:
  - two Receiving methods and their sealed columns;
  - two markers on the Trip account;
  - a second wait rule;
  - a waiting value on the Personal account;
  - the show / copy action.

## Rejected options

- **One sealed value holding bank, number and name.** Security's first rule. Separate columns let the bank show masked without opening the number.
- **Making `pool_wallets.promptPayId` optional.** It changes an existing column, and every reader would need to handle null. A marker read in one place changes nothing that exists.
- **A bank-account QR** (sub-tag 04 in the PromptPay tag). No source shows which bank apps accept it, and a QR that pays wrongly is worse than no QR.
- **The full number in the payer's first render.** Simpler, but "masked until needed" keeps it out of page payloads, caches and screenshots of a list.
- **An empty Money holder role** in the data while "someone else" is still to be chosen. Many readers assume a Money holder exists, and a Trip with money rules but nobody responsible is a new state to get wrong.
- **Assigning the Money holder without their acceptance.** They would become responsible for money, and for an account they never entered.
- **Removing a Trip account once set.** It would let remove-then-set skip the 12-hour wait.
- **Both Receiving methods kept at once.** More data held, and the payer would have to pick.
- **No wait on a Personal account change** (today's behaviour), and **12 hours** (security's first proposal). The owner chose 1 hour.
- **A wait only while someone owes the person** (this ADR's first version, built in PR #275). The person's own records decided "owed": deleting their own Side expense on a normal session, or a change to a Trip's dates, turned the wait off, and the replace then took effect at once. A wait that the signed-in person can switch off does not protect against someone signed in as them. The owner chose a wait on every replace.
