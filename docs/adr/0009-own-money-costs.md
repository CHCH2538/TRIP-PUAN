# Own-money costs, the take-back, who approves Advances, and the daily digest

Date: 2026-12-06. Status: **revised draft, waiting for security's "accepted"** (written by dev; revised twice the same day after security's two reviews and PM's rulings; nothing built). Security accepts it by answering "accepted" to the sha256 of this file (Jira 12355 and 12364). Nothing is built before that. Covers SUC-84. It builds on SUC-22 (Advances), SUC-24 (Balances), SUC-27 (Settlement), SUC-37 (the reminders cron), SUC-77 (the strict group rule), ADR 0007 (AI apps) and ADR 0008 (receiving accounts). File it as `docs/adr/0009`, together with the GLOSSARY changes in section 1, in SUC-84's first PR.

Changes after review (6 Dec). Lines 1 to 8 are security's 8 changes, with security's numbers (Jira 12355):
1. Section 4: the amount owed is the plain sum over the Member's own-money costs, floored at 0 for the total only. Section 6 and test 36 follow it.
2. Section 4 and test 14: the build PR shows Appwrite's documented behaviour for a staged row that changed, or says "not verified". A test on the fake database is not proof.
3. Section 4 and test 37: a take-back is refused once the Settlement has started.
4. Section 3 and test 35: "never the payer" wins over "the Trip creator".
5. Section 2 and test 34: an own-money cost with no Receipt says so, on the Pool log row, the Advance detail and the box.
6. Sections 2 and 4, and test 38: both new mutations come under the write limits a Pool expense has today, per person. The build PR names the numbers.
7. Section 7 and test 39: the digest is refused once the month has used 250 pushes, a digest to a group counts once per Member, and the digest stops at 250 (as every push type but receiving-account notices, SUC-95).
8. The "Open points" section now says "None". Every point is decided in the Decision text.
9. PM's rulings on the 22 open points (Jira 12352), and security's answers to points 2, 3, 7, 10, 14 and 17 (Jira 12355), are written into sections 1 to 8 as decisions. Test 40 covers point 1.
10. The screen words that changed are the designer's (Jira 12353): who holds the money on a "decide later" Trip (sections 2 and 5), and the digest card (section 7).

Second round (6 Dec). Lines 1 to 7 are security's 7 changes, with security's numbers (Jira 12364):
1. Section 4 and test 36: `most` is the smallest of `owed`, `wallet` and what the covered costs are owed. "Covered" is the oldest 49 costs that are still owed something. `run` checks the full sum again.
2. Sections 4 and 6, Context, and tests 14 and 36: the Pool wallet's "out", the Member's Balance and `owed` count every take-back row of the Member, whether or not its cost still exists. A delete at the same moment as a take-back is covered like an edit.
3. Section 4 and test 11: a take-back never makes a Shortfall "by itself", and test 11 runs its actions one at a time.
4. The owner decisions and section 4: the take-back is open until the Settlement starts. The Decision text wins over "at any time"; the owner confirmed it on 6 Dec 2026 ("Yes, stop at Settlement").
5. Consequences: a take-back saved in the same instant as the Settlement's start is not put in order.
6. Section 7 and test 39: a digest that would take the month past 250 is refused. That is the rule, with its edge cases in the test.
7. Small fixes. Context names the commit its facts were checked at. Section 1 and Rejected options count the same readers. Section 9 says `digests_sent` has no permissions.
8. The designer's remaining words are in (Jira 12360): the "no Receipt" marker and the form's take-back lines (section 2), the deleted own-money cost row (section 3), the lines once the Settlement has started (section 4), and the pending Advance whose payer holds the money (section 5).
9. Security's answers to dev's four points (Jira 12364, a to d) are in: section 7 (a), the owner decisions and section 4 (b), "What it replaces" (c), and section 4 with Consequences (d).

**What it replaces.** No ADR on main states who approves an Advance. Today's rule lives in code (`src/server/data/advance-approvers.ts`, "PM, 5 Dec 2026"). Section 5 replaces that rule. ADR 0008 section 5 already says "the creator approves Advances meanwhile (SUC-84)"; this ADR agrees with it (section 5). ADR 0008 section 5 also says the screens say "no Money holder is set yet" while the Trip account is empty. PM ruled other words for that state (Jira 12352, point 1): the screens say the Trip creator holds the money for now. Sections 2 and 5 carry them, and they replace that one display line of ADR 0008. Security: saying so here is enough (Jira 12364). Security adds a one-line pointer to ADR 0008 when this ADR is filed, and dev copies it into ADR 0008 in SUC-84's first PR.

Owner decisions this ADR applies (question dialogs, 6 Dec):
1. The Money holder's costs paid from their own money: "no approval. and the payment from pool doesn't need one too. just notify if the money left the pool".
2. The notice is one LINE group message a day, on days with outflows: "วันนี้มีเงินออกจากกองกลาง N รายการ · ดูในแอป". No name, no ฿.
3. The Money holder can take own-money costs back from the Pool at any time. Whatever is left is settled at the end.
   - This ADR narrows "at any time": the take-back is open until the Settlement starts, and there is no take-back after that (section 4). Where the two differ, the Decision text wins (security, Jira 12364 change 4). The owner confirmed the narrowing on 6 Dec 2026 ("Yes, stop at Settlement").
4. An Advance paid by a Member who is not the Money holder: "Money holder approves" (Jira 12268).
5. A known AI app may record own-money costs: "Yes, same as in the app" (Jira 12287). That tool is built in SUC-89, not here.

PM decisions (6 Dec):
1. The digest goes out at 20:00 Bangkok time.
2. The Trip creator stays Money holder until another Member accepts, and approves Advances meanwhile (Jira SUC-86 12296). This replaces PM's earlier line on SUC-84 that Advances wait.
3. The rulings on the first draft's 22 open points (Jira 12352). They are written into the Decision text.

Security's conditions are Jira 12273 (points 1 to 8) and 12287 (which replaces point 9). Security's review of the first draft is Jira 12355: its answers and its 8 changes are in the text. The screens and wording are the designer's, Jira 12289, with the lines that Jira 12353 replaces. Where an older comment differs, this ADR wins once accepted.

## Context

**Today (main `670c36d`).** The facts were first read at `9b7cc4e0`, where ADR 0008 was not yet on main. They were checked again at `670c36d`, after #275, #277, #279 and #284 merged. What those merges changed here: ADR 0008 and its three GLOSSARY terms (Trip account, Personal account, Receiving method) are on main, and an unverified AI app can connect, with reads only. No file named below changed in a way that changes a fact.

*Advances*
- An Advance is a `pool_expenses` row with `paidByMemberId` set and an `advanceStatus` of `pending`, `approved` or `rejected` (`src/server/data/advances.ts`). Any Member of an open Trip records one. It waits, and counts nowhere, until approved.
- **Who approves** is one rule, `advanceApproversOf` in `src/server/data/advance-approvers.ts`:
  - the Trip creator and the Money holder, never the payer;
  - when the payer is both, any one other Member;
  - only a Member with a LINE account, not a Left member, who had joined before the Advance was recorded (`membersWhenRecorded`, SUC-60);
  - nobody, in a Trip of one Member.
- Approving needs a Receipt or a waiver (`hasReceiptOrWaiver`). A decision happens once (`decide`, `nextDecisionId`).
- **Edit and delete** (`mayChange`): the payer until it is approved. After that the Trip creator or Money holder, never the payer. Never below what was paid back (`below_repaid`), and no delete once any of it was paid back (`repaid`).
- **Pay-back** (`recordAdvanceRepayment`): the Money holder pays an approved Advance back early, never their own. It is a row in `advance_repayments` and is money out of the Pool wallet.
- So a Money holder who pays a cost with their own money has two ways today. They record an Advance and wait for someone else. Or they record a Pool expense "from the Pool", which makes a Shortfall when the Pool wallet is short, and later money in covers it with no record of its own.

*The Pool wallet, Balances and the Settlement*
- Pool wallet = confirmed Payments in, less Pool expenses and pay-backs out (`src/domain/pool-wallet.ts`). An Advance itself is never money out. The sum is read in five places, each from `advance_repayments`: `poolSatangOf` and `getTopUpFor` (`pool-expenses.ts`), `poolWalletOf` (`balance.ts`), `getPoolLogFor` (`pool-log.ts`) and `trip-home.ts`.
- Those reads do not treat the rows alike. `poolWalletOf` and the Balances get them through `listApprovedAdvanceRecords`, which keeps only the pay-back rows of an approved Advance that still exists (`src/server/data/advances.ts:914`). The other four add up every row. Today they agree, because an Advance with a pay-back can't be deleted (`repaid`).
- A Balance counts only approved Advances (`src/domain/balance.ts`, `listApprovedAdvanceRecords`). Every Balance added up equals the Pool wallet less the Shortfall.
- The Settlement gives the Pool wallet and the Shortfall to whoever is Money holder now (`src/domain/settlement.ts`): the Money holder's position is their Balance less (wallet less Shortfall).
- That is why the Money holder can change only until money first moves through the Pool wallet (`moneyHolderLock` in `pool-wallets.ts`: a confirmed Payment, a Pool expense, or a pay-back). An Advance does not lock the role.

*The cron and the group rule*
- `/api/cron/reminders` runs daily from `vercel.json` (`0 2 * * *` UTC). `isCronRequest` (`src/server/cron-auth.ts`) checks `Authorization: Bearer <CRON_SECRET>` in constant time. With no secret, or one under 32 characters, nothing runs.
- The job writes a marker row before each push (`reminders_sent`, unique on Collection, kind and Bangkok day, `src/server/data/reminders-sent.ts`). A rerun, or two runs at once, sends nothing twice.
- Every push goes through `sendPush` (`src/server/line/push.ts`). It counts against LINE's free 300 a month, across all Trips, and a group push counts once per Member.
- Nothing that lands in a LINE group carries a Member's name or a ฿ figure (`src/domain/group-disclosure.ts`). The sweep test `src/server/line/group-strict-rule.test.ts` runs every group message through `groupLeaks`.

*AI apps*
- No tool records, edits, approves or pays back an Advance (`src/server/mcp/tools.ts`). An unverified app (SUC-90) has reads only.

**What changes**
- The Money holder's own-money costs count with no approval.
- An Advance by any other Member is approved by the Money holder only.
- The Money holder can take own-money costs back from the Pool.
- A daily LINE group digest says money left the Pool.

**Why this needs an ADR.** It removes an approval step on a money path. The Money holder can record a cost and then take that amount out of the Pool, and nobody has to agree. What replaces approval is that every Member sees everything in the app. So this ADR has to fix what is stored, who may write it, and who sees it.

## Decision

### 1. Terms, and what an own-money cost is in the data

**An own-money cost is an Advance.** It is a `pool_expenses` row with `paidByMemberId` set, like any Advance. Three things mark it:
- `ownMoney: true` (a new column);
- `advanceStatus: "approved"` from the moment it is saved;
- no `decidedBy…` values, because nobody decided it.

**Why `approved`.** In this codebase `advanceStatus: "approved"` is what "counts" means. The Balances, the Settlement, the Pool log, the Advance detail, the Receipt image route and the Balance breakdown all read it. So an own-money cost counts and shows in every one of those places with no change to them. The screens never say that anyone approved it: they say "นับทันที ไม่ต้องอนุมัติ".

**Why a flag, and not a new status value.** A reader that forgets the flag treats the row as an approved Advance: visible to every Member and counted. A reader that forgets a new status value would treat the row as not approved: hidden from other Members (`getAdvanceFor`, the Receipt image route) and not counted. Security's point 1 needs complete visibility, so a mistake must fail towards "shown and counted". Security accepted the flag (Jira 12355).

**Why not its own table.** The split, the Receipt, the Change history and the Balance math exist once, for `pool_expenses`. A second table would copy all four.

**Who writes the flag.** Only `recordOwnMoneyCost`, when it creates the row. No update writes `ownMoney`, and no input names it. An Advance can never become an own-money cost, and the other way round.

**A take-back is stored as pay-back rows.** One take-back writes one `advance_repayments` row for each own-money cost it covers, oldest cost first. The rows share a new `takeBackId`. Why: the Pool wallet's "out" is already read from `advance_repayments` in five places, and the Money holder lock reads it too. A new table would have to be added to each one, and one missed place makes the Balances stop adding up to the Pool wallet. It also makes security's point 3 exact for each cost. Security accepted the pay-back rows per cost (Jira 12355).

**GLOSSARY changes.** PM accepted the three new terms as written here, with their avoid lists (Jira 12352, point 22). All five rows are filed with this ADR in SUC-84's first PR.

| Term | Change | Text |
|---|---|---|
| **Advance** | reworded (PM, Jira 12296) | A Pool expense that a Member paid with their own money, which the Pool wallet owes back to them. One paid by the Money holder counts at once; one paid by another Member counts once the Money holder approves it. |
| **Money holder** | reworded (PM, Jira 12296) | The one Member who operates a Trip's Trip account: Payments into the Pool wallet arrive there, and they pay Pool expenses and pay back Advances from it. The Trip creator holds the role until another Member accepts it. |
| **Own-money cost** | new (PM, Jira 12352) | An Advance paid by the Money holder. It counts at once, with no approval, and every Member sees it. _Avoid_: self-approved Advance, holder expense |
| **Take-back** | new (PM, Jira 12352) | The Money holder taking money out of the Pool wallet for their own-money costs. Money out, shown in the Pool log. _Avoid_: withdrawal, refund, pay-back (a pay-back goes to another Member) |
| **Daily digest** | new (PM, Jira 12352) | The one LINE group message a day that says how many times money left the Pool wallet. Counts only. _Avoid_: report, summary, alert |

**Thai, from the designer (Jira 12289; the digest card's title is from Jira 12353):**

| Thing | Thai |
|---|---|
| The form choice | "จ่ายจาก": "กองกลาง" or "เงินตัวเอง" |
| An own-money cost | รายจ่ายที่จ่ายเงินตัวเอง |
| What the Pool owes | กองกลางติดเงิน{name} (the Member's name, never the role) |
| Take-back | เอาเงินคืนจากกองกลาง |
| The digest card | เงินออกจากกองกลาง |

### 2. Who records one, who sees it, and whose debt it is

**One mutation, `recordOwnMoneyCost`** (a `defineMutation` in `advances.ts`).
- **Input:** the Trip and the expense fields (title, amount, date spent, category, note, who shares it). Nothing in the input names the payer, the status or the flag.
- **Who:** a Member of a Trip that accepts changes, not a Left member, who is the current Money holder. This is read in `authorize` and again in `run`, just before the write.
- **On a "decide later" Trip** the Trip creator is the current Money holder: they hold the role until another Member accepts it (ADR 0008 section 5). So their own-money costs count at once, like any Money holder's (PM, Jira 12352 point 1). They get the same "จ่ายจาก" choice, the same note ("นับทันที ไม่ต้องรออนุมัติ"), the same box and the same take-back. No new words are needed for that (designer, Jira 12353).
- **As themselves:** `paidByMemberId` and `recordedByMemberId` are the signed-in Member, taken from the session. Nobody records one for someone else. The Trip creator who is not the Money holder can't record one.
- **The split** is computed on the server with `splitEqually`, as for any Pool expense.
- **It counts at once.** No approver, no waiting state.
- **The Receipt is optional**, as security's point 1 says ("Receipt, if any"). A Receipt is not needed for the cost to count, and not for a take-back. That is the owner's decision (PM, Jira 12352 point 7), and security does not ask for a stricter rule (Jira 12355). It is attached after saving, as today. `receipts.ts` must not treat an own-money cost as a locked Advance (`isLockedAdvance`), or no Receipt could ever be attached. The payer never waives their own Receipt (today's rule, unchanged).
- **A cost with no Receipt says so** (security, Jira 12355 change 5). The Pool log row, the Advance detail and the box each show plainly when an own-money cost has no Receipt. Visibility is the only control, so the lack of a Receipt must be as visible as a Receipt. The marker shows only while the cost has no Receipt. The words are the designer's (Jira 12360):

  | Place | Thai |
  |---|---|
  | Pool log row (a pill where a Receipt pill would be) | ไม่มีใบเสร็จ |
  | Advance detail, other Members | ไม่มีใบเสร็จ · {name}ยังไม่ได้แนบใบเสร็จ รายจ่ายนี้นับแล้ว |
  | Advance detail, the payer | ไม่มีใบเสร็จ · ทุกคนในทริปเห็นว่ารายจ่ายนี้ไม่มีใบเสร็จ แนบได้ทุกเมื่อ |
  | The box, a second line while any cost in it has none | ไม่มีใบเสร็จ {n} รายการ |

- **What the form says about taking it back** (designer, Jira 12360). "เอาคืนได้ทุกเมื่อ" (Jira 12289) is gone, because a take-back stops when the Settlement starts (section 4). An own-money cost can still be recorded after that, as a Pool expense can today, so the form has lines for both times:

  | Line | Before the Settlement starts | Once it has started |
  |---|---|---|
  | "เงินตัวเอง" choice, sub | กองกลางติดเงินคุณ เอาคืนได้ก่อนเริ่มเคลียร์เงิน | กองกลางติดเงินคุณ คืนให้ในรายการเคลียร์เงิน |
  | Note body | กองกลางจะติดเงินคุณ {amount} เอาคืนจากกองกลางได้จนกว่าจะเริ่มเคลียร์เงิน ที่เหลือคืนให้ตอนเคลียร์เงิน | กองกลางจะติดเงินคุณ {amount} เริ่มเคลียร์เงินแล้ว จึงคืนให้ในรายการเคลียร์เงิน |

- **Write limits** (security, Jira 12355 change 6). `recordOwnMoneyCost` comes under the write limits a Pool expense has today, per person. Today that is the limit `runAction` puts on every Server Action write (`WRITES_PER_MINUTE`, `src/server/limits/index.ts`). The build PR names the numbers.

**The Money holder no longer records an Advance.** `recordAdvance` refuses the current Money holder with its own code, and the screen sends them to "paid from: my own money" (security's point 7). Every other Member records an Advance as today.

**Who sees what**
- **Every Member**, in the app: the amount, the date, who shares it, the Receipt, or plainly that there is none, and its Change history. It shows as a row in the Pool log, in the "กองกลางติดเงิน{name}" box, on the Advance detail, and in the Balance breakdown.
- The Pool log row does not add to the "in" or "out" totals. An own-money cost is not money out of the Pool wallet.
- **A LINE group:** nothing when it is recorded. Only the daily digest speaks to the group (section 7), and it counts an own-money cost only when it is taken back.

**What the screens say on a "decide later" Trip** (PM, Jira 12352 point 1; designer, Jira 12353). That state is ADR 0008's: the Trip account is not set, and the Trip creator holds the role. No screen says that no Money holder is set. Wherever a screen would have said so, it says who holds the money for now. `{creator}` is the Trip creator's name.

| Who reads it | Thai |
|---|---|
| Other Members | ยังไม่ได้เลือกคนถือเงิน {creator} (คนสร้างทริป) ถือเงินไปก่อน |
| The Trip creator | ยังไม่ได้เลือกคนถือเงิน คุณถือเงินไปก่อน จนกว่าจะมีคนรับเป็นคนถือเงิน |
| Short form (a sub line or pill) | {creator} ถือเงินไปก่อน |

**The debt belongs to the Member who paid, not to the role.**
- Every rule below reads "the costs this Member paid" (`paidByMemberId`, a Member ID). No rule reads "the Money holder's costs".
- **An own-money cost does not lock the Money holder role.** It is not Pool money. A take-back does lock it, because it is money out (a row in `advance_repayments`, which `moneyHolderLock` already reads). `moneyHolderLock` is not changed.
- **When the Money holder changes:**
  - the old holder's own-money costs stay counted, in the old holder's Balance;
  - the old holder can't take them back (they are not the Money holder), and can't edit or delete them (section 3);
  - the new holder can't take them back (they are not the new holder's costs) and can't pay them back early (`mayRepay` refuses an own-money cost; PM, Jira 12352 point 5);
  - the box keeps the old holder's name, shows no button to anyone, and says "คืนให้ตอนเคลียร์เงิน".
- **At the end,** the Settlement pays whatever is left, as it pays any positive Balance.
- A fact that follows from the lock, but that no rule relies on: a take-back needs money in the Pool wallet, and money in the Pool wallet locks the role. So when a role changes, nothing has been taken back in that Trip.

### 3. Edit and delete

- **Who, while the payer is the current Money holder:** the payer only. The Trip creator can't edit, lower or delete it then (PM, Jira 12352 point 6).
- **Who, once the payer is no longer the Money holder:** the Trip creator or the current Money holder, never the payer (PM, point 6). So nobody raises their own cost after they stop being the Money holder.
- **"Never the payer" wins over "the Trip creator"** (security, Jira 12355 change 4). After the role changes, a payer who is also the Trip creator can't edit or delete their own cost. Only the current Money holder can then.
- This is wider than section 5's rule for another Member's approved Advance, which the Money holder alone edits. PM ruled the two separately (points 6 and 12).
- **What an edit can change:** title, amount, date, category, note and who shares it. Never the payer and never the flag. The cost stays counted.
- **Once any of it has been taken back** (security's point 3):
  - it can't be deleted (`repaid`, today's check in `deleteAdvance`);
  - it can't be lowered below the amount taken back (`below_repaid`, today's check in `updateAdvance`);
  - the screen says "เอาคืนไปแล้ว {taken} ลบหรือลดต่ำกว่านี้ไม่ได้".
- **Change history, in the same transaction as the change:** `own_money_cost_added`, `own_money_cost_edited` (each changed field, before and after) and `own_money_cost_deleted` (every field, before). The words are the designer's (Jira 12289, and 12360 for the delete):
  - deleted by the payer, the line starts "{actor}ลบรายจ่ายที่จ่ายเงินตัวเอง";
  - deleted by someone else, after the role changed, it names the payer: "{actor}ลบรายจ่ายที่{payer}จ่ายเงินตัวเอง";
  - an edit by someone else uses the same {payer} form: "{actor}แก้รายจ่ายที่{payer}จ่ายเงินตัวเอง";
  - each line then carries the title and the amount, as written in Jira 12360. Without {payer}, the row would read as the actor's own cost.
- **What the editor saw is checked** (`advanceVersionOf`, today's check). If the cost or its take-backs changed meanwhile, the edit is refused as `changed`.
- **Through an AI app:** no delete, and an edit only under ADR 0007's rule. SUC-89 builds that.

### 4. The take-back

**One mutation, `takeBackFromPool`** (a `defineMutation` in `advances.ts`).
- **Input:** the Trip, the amount, and the version of what the sheet showed. Nothing else: no Member, no cost IDs, no date.
- **Who:** the current Money holder, for their own costs, as themselves, on a Trip that accepts changes. Read in `authorize` and again in `run`.
- **What it covers:** own-money costs only (PM, Jira 12352 point 4). An Advance that someone approved for this Member before they became Money holder is not covered. It settles at the end, as today: `mayRepay` never lets a Money holder pay back their own.
- **No take-back once the Settlement has started; the Settlement's transfers carry what is left** (PM, point 8; security, Jira 12355 change 3). **Pending the owner's confirmation:** owner decision 3 said "at any time", and PM is asking the owner. Until the owner answers, this text is the rule (security, Jira 12364 change 4).
  - "Started" is today's test, the one `acceptsSlips` uses: the Trip has a Settlement row (`getSettlementRow`). It is read in `authorize` and again in `run`, and refused with its own code.
  - A pay-back is not refused there today, and this ADR does not change that.
  - The box then has no button, and in place of "ยังไม่ออกจากกองกลาง" it says "เริ่มเคลียร์เงินแล้ว ที่เหลือรวมอยู่ในรายการเคลียร์เงินแล้ว" (designer, Jira 12360).
  - If the sheet was open when the Settlement started, the refusal says "เริ่มเคลียร์เงินแล้ว เอาคืนจากกองกลางไม่ได้ ที่เหลือรวมอยู่ในรายการเคลียร์เงินแล้ว".
- **No Receipt is needed** (section 2).
- **Write limits** (security, Jira 12355 change 6): `takeBackFromPool` comes under the write limits a Pool expense has today, per person, as `recordOwnMoneyCost` does (section 2). The build PR names the numbers.

**The most allowed is computed on the server, in integer satang:**
- `owed` = the amounts of every own-money cost this Member paid, added up, less every take-back row of this Member, added up. It is the plain sum: a cost with more taken back than its amount counts as a minus, and a take-back row whose cost is gone still counts as a minus. Only the total is floored at 0. No single cost is floored at 0 (security, Jira 12355 change 1 and 12364 change 2);
- `wallet` = the Pool wallet now (`poolWalletFigures`). It is 0 while there is a Shortfall;
- `covered` = the oldest 49 own-money costs of this Member that are still owed something (the limit of one transaction, below);
- `most` = the smallest of `owed`, `wallet` and what the covered costs are owed (security, Jira 12364 change 1).
- An amount under 1 satang or over `most` is refused. The amount the client sends is only a request.
- `run` works all of this out again inside the transaction, the full sum included, and refuses an amount over it.
- Because the amount is never more than `wallet`, the Pool wallet after it is 0 or more. **A take-back never makes a Shortfall by itself.** A take-back and a Pool expense saved in the same instant can still leave a small one (Consequences). With the Pool wallet at ฿0, `most` is 0 and the button is disabled.

**Why the plain sum.** The guard against an edit at the same moment (below) rests on Appwrite refusing a commit when a staged row changed, and that is not verified. If an edit ever lands below what was taken back on a cost, the excess must come off what can still be taken, and off the Balance. With the plain sum it does, and nobody loses money. A floor on each cost would hide the excess.

**Every take-back row counts, whether or not its cost still exists** (security, Jira 12364 change 2). The plain sum covers an edit, not a delete.
- Today one read drops a pay-back row whose cost is gone: `listApprovedAdvanceRecords` keeps only the rows of an approved Advance that still exists (`src/server/data/advances.ts:914`). The Balances and `poolWalletOf` read through it. The other reads of the Pool wallet's "out" add up every row.
- So if a cost were deleted in the same moment as a take-back on it, the take-back would leave the Balance, `owed` and the Pool wallet figure that the Balances and the Settlement use, while the Pool log's totals still counted it. The money would be out of the Pool with no record against the Member.
- The rule: the Pool wallet's "out", the Member's Balance and `owed` count every take-back row of the Member (a row with a `takeBackId`), whether or not its cost still exists. The row carries its own `memberId` and amount, so it needs no cost to be read.
- Such a take-back still shows as its "out" row in the Pool log and in the Member's Balance breakdown, and its Change history row stays.
- Ordinary pay-back rows are read as today.

**Which costs it covers.** Oldest own-money cost first (by time recorded, then by ID). Each cost takes as much as it is still owed, until the amount is used up. A cost that is owed 0 or less takes nothing. One `advance_repayments` row per cost covered: the cost, the Member, the satang, today's Bangkok day (set by the server), and the `takeBackId`.

**One transaction** (`inTransaction`, as every money write):
1. the Change history row, with a fixed ID, first;
2. the `advance_repayments` rows;
3. an update staged on each covered cost row. Then the costs and their take-backs are read again inside the transaction, and the amounts are checked again.

All of it is saved, or none of it.

**Safe against a double tap: the fixed Change history row ID.** This is the pattern `recordAdvanceRepayment` uses today (`${expenseId}-r${earlier.length}`, with `onceOnly`), and `decide` and `startSettlement` use the same idea.
- The row ID is `${memberId}-t${n}`, where `n` is how many take-backs this Member already has in the Trip. The same ID is the `takeBackId`.
- Two take-backs at the same moment read the same `n`. The second write of that ID is a 409, and its whole transaction rolls back. One take-back is stored.
- A second tap that arrives later carries the old version. The sheet showed the amounts before the first take-back, so it is refused as `changed`, and the screen shows SUC-76's ChangedNotice.
- The button also disables on the first tap. That is for the person; it is not the guard.

**Safe against an edit or a delete at the same moment.** Step 3 is the pattern from `decide` (audit L6): the cost row is staged in the transaction, so an edit or a delete of that cost saved in between makes the commit fail. Without it, a cost could end up lower than what was taken back on it, or be deleted with a take-back on it. `decide` relies on the same behaviour today.

**The evidence for that guard** (security, Jira 12355 change 2). The build PR shows Appwrite's documented behaviour for a staged row that changed (a link), or says "not verified". Test 14 on the fake database alone does not count as proof. If the guard ever fails, the two rules above keep the money right: the plain sum for an edit, and "every take-back row counts" for a delete.

**The limit of one transaction.** Appwrite allows 100 operations (`TRANSACTION_MAX_OPERATIONS`). A take-back uses 1 plus 2 per cost, so it covers at most 49 costs: the oldest 49 that are still owed something. That is a third cap on `most`, next to `owed` and `wallet`. It never replaces the plain sum. What is left is taken back in a second go.
- Example (security, Jira 12364): one cost stands at minus ฿500, because an edit landed below what was taken back on it. Then come 49 newer costs of ฿100 each. `owed` is ฿4,400. The 49 covered costs are owed ฿4,900. `most` is ฿4,400, not ฿4,900.

**What it writes for people to see**
- **One Pool log row per take-back:** "{name} เอาเงินคืนจากกองกลาง", an "out" row with its amount and time. The rows of one `takeBackId` show as one row.
- **One Change history row per take-back:** `pool_take_back`, with the amount and the costs it covered.
- It counts in the digest of its window (section 7).
- A take-back can't be edited or deleted, as a pay-back can't today. There is no undo in the first build (PM, Jira 12352 point 9).

**Not needed:** a fresh sign-in. A take-back is a record. The money is already in the Trip account, which the Money holder operates, and the app never holds or moves money.

### 5. Advances by other Members: the Money holder approves

**The rule** (still one function, `advanceApproversOf`):
- the current Money holder approves or rejects;
- never the payer: nobody approves their own Advance;
- only a Member who can act: with a LINE account, not a Left member.

**What goes away**
- "Any other Member approves" (`anyOtherMember`).
- The Trip creator approving. A Trip creator who is not the Money holder records an Advance like any Member, and the Money holder approves it.
- "Joined before the Advance was recorded" (SUC-60), for the approver. It was there to stop a second account from approving under "any other Member". The role now decides. Security wrote that rule and agreed to drop it (Jira 12355): the role needs the Trip creator's ask and the Member's acceptance, and it locks once money moves. A Trip creator who could put a second account in the role could also take the role and record own-money costs with no approval, so the rule protects nothing more.

**Rights are re-read at action time.** `standingOn` reads the Money holder in `authorize` and again in `run`, as today. A Member who stopped being the Money holder between the two is refused.

**Pending Advances move with the role.** Nothing on an Advance names its approver. The approver is worked out from the role each time. So a role change needs no data change, and the new Money holder sees and decides every pending Advance.

**On a "decide later" Trip.** In the data the role is never empty: the Trip creator holds it until another Member accepts (ADR 0008 section 5), and approves Advances meanwhile (PM, Jira 12352 point 1). Nothing waits for a Money holder. This replaces "with no Money holder, Advances wait" in Jira 12268 and in 12273 point 6; security has no objection (Jira 12355). The screens name the creator, in place of the usual "{holder} (คนถือเงิน)" (designer, Jira 12353):
- form help: "นับเมื่อ{creator} (คนสร้างทริป ถือเงินไปก่อน) อนุมัติ แล้วกองกลางจะติดเงินคุณเท่านี้ คืนให้ตอนเคลียร์เงิน";
- detail, pending: "ยังไม่นับในยอดของใคร รอ{creator} (คนสร้างทริป ถือเงินไปก่อน) อนุมัติ".

The designer's earlier line that an Advance waits until a Money holder can approve it (Jira 12289) is removed. If a Trip ever has no Money holder in the data, nobody can approve: its Advances wait, and nothing counts.

**A pending Advance whose payer is the current Money holder** can't be approved by anyone (PM agreed, Jira 12352 point 11). It stays pending. The system never turns it into an own-money cost. The payer deletes it and records an own-money cost, and the screen says so. This happens when the role moves to the payer, and for some Advances pending when this ships. The words are the designer's (Jira 12360). They work for a chosen Money holder and for a Trip creator who holds the money for now:
- they replace the normal pending line on that Advance only, and no approve or reject button shows on it for anyone;
- the payer reads "สำรองจ่ายนี้อนุมัติไม่ได้ เพราะตอนนี้คุณถือเงินของทริปเอง", then is told to delete it, record it again with "เงินตัวเอง", and attach the Receipt again (the full line is in Jira 12360). The Receipt is not carried over: deleting an Advance removes its Receipt;
- other Members read "ยังไม่นับในยอดของใคร และอนุมัติไม่ได้ เพราะตอนนี้{payer}ถือเงินของทริปเอง {payer}ต้องลบแล้วบันทึกใหม่เป็นรายจ่ายที่จ่ายเงินตัวเอง";
- the short form, for a row sub or a pill, is "อนุมัติไม่ได้".

**Unchanged:** approval needs a Receipt or a waiver; a reject needs a reason; an edited rejected Advance waits again; the approver's version check; one decision per Advance.

**Edit and delete of an approved Advance:** the Money holder only, never the payer (PM, Jira 12352 point 12). Today the Trip creator may too. An edit can raise an amount that already counts, so it is the same right as approving.

**Who sees a pending Advance:** its payer, the Money holder, and the Trip creator (read only, and they may still waive its Receipt; PM, point 13). Other Members see it once it is approved, as today.

**Advances that are pending when this ships.** The new rule applies to them from the deploy. There is no data change and no second rule for old rows, because an approver was never stored.
- Paid by a Member who is neither role: only the Money holder approves now. The Trip creator no longer can.
- Paid by a person who is both Trip creator and Money holder (waiting for "any other Member"): nobody can approve it. They delete it and record an own-money cost.
- Paid by a Money holder who is not the Trip creator (waiting for the Trip creator): the same.
- Advances already approved stay approved and counted. Nothing is worked out again.
- Before the deploy, dev-lead counts the pending Advances in Production for each case (read only), so PM can tell the Trips it touches. PM is owed one number before the deploy: the pending Advances whose payer is the Money holder (PM, Jira 12352 point 11).

### 6. How it enters the Balances and the Settlement

**No formula changes.** `src/domain/balance.ts`, `src/domain/settlement.ts` and `src/domain/pool-wallet.ts` stay as they are. The new records reach them through rows they already read. One read changes: `listApprovedAdvanceRecords` keeps every take-back row, whether or not its cost still exists (section 4), so the Balances and `poolWalletOf` count the same rows as the other reads of "out".

- **An own-money cost of X:** the payer's Balance goes up by X. The Balances of the Members who share it go down by X together. The Pool wallet does not move.
- **A take-back of T:** the payer's Balance goes down by T. The Pool wallet's "out" goes up by T.
- So each record adds zero to (all Balances added up) less (Pool wallet less Shortfall). The rule "the Balances add up to the Pool wallet" still holds, and `settlementTransfers` still checks it.
- **The Settlement** is unchanged: the Money holder's position is their Balance less (wallet less Shortfall). Everyone else's is their Balance.
- **Rounding** is `splitEqually`'s: ฿100 shared by 3 is 33.34, 33.33 and 33.33, the spare satang in Trip order. A take-back is whole satang.
- **If a cost is ever below what was taken back on it** (section 4's guard failed): nothing is floored here either. The payer's Balance carries the excess as money they owe, `owed` drops by the same amount, and the rule above still holds.
- **If a cost is ever deleted with a take-back on it** (the same guard failed): its take-back rows still count. The cost and its shares leave the Balances together, which adds zero. The take-back stays as money out of the Pool wallet and as a minus on the payer's Balance, so the payer owes it, and the rule above still holds.

**Worked example.** A is the Money holder. B and C are Members.

1. Each pays ฿1,000 into the Pool. In: ฿3,000.
2. A Pool expense of ฿900 from the Pool, shared by 3: ฿300 each. Out: ฿900. Pool wallet: ฿2,100.
3. A pays a ฿600 deposit with their own money and records an own-money cost, shared by 3: ฿200 each. It counts at once. Pool wallet: still ฿2,100. The Pool owes A ฿600.
4. A takes back ฿400. The most allowed is the smaller of ฿600 and ฿2,100, so ฿600. Out: ฿1,300. Pool wallet: ฿1,700. The Pool owes A ฿200.

| | A | B | C |
|---|---|---|---|
| Paid in | +1,000 | +1,000 | +1,000 |
| Own-money cost paid | +600 | | |
| Shares (300 + 200) | -500 | -500 | -500 |
| Taken back | -400 | | |
| **Balance** | **+700** | **+500** | **+500** |

- The Balances add up to ฿1,700, which is the Pool wallet.
- Settlement: A's position is 700 less 1,700, so -1,000. B is owed 500 and C is owed 500. A pays B ฿500 and C ฿500.
- Check: the Trip cost ฿1,500, so ฿500 each. A paid in 1,000, paid 600, took back 400, holds the Pool's 1,700 and pays out 1,000. A is out ฿500. Correct.

**Example with a role change.** Before any money moves, A (Money holder) records an own-money cost of ฿300, shared by 3. Then B accepts the role.
- A: +300 - 100 = +200. B: -100. C: -100. Pool wallet: ฿0.
- Nobody can take the ฿300 back: A is not the Money holder, and it is not B's cost.
- Settlement: B's position is -100 less 0. B pays A ฿100 and C pays A ฿100.

### 7. The daily digest

**What counts as an outflow** (rows that exist when the digest is built):
- a Pool expense paid from the Pool (a `pool_expenses` row with no `paidByMemberId`);
- a pay-back of another Member's Advance (an `advance_repayments` row with no `takeBackId`);
- a take-back (one per `takeBackId`).

**What does not count:** an own-money cost when it is recorded; an Advance; a Side expense; a Settlement transfer; a Payment in; an edit; a record deleted before the digest is built.
- **An own-money cost is not money out of the Pool** (PM, Jira 12352 point 14; the owner: "just notify if the money left the pool"). Recorded in the app or through an AI app, it shows at once in the app, and it counts in the digest only when it is taken back. Security confirmed this, and that the wording of Jira 12287 point 3 was wrong (Jira 12355).
- **An edit that raises a Pool expense on a later day** gets no digest. Accepted for the first build (PM, point 16); the Change history shows it.

**Which day.** By the time the record was made, not the "date spent" a person typed, so a back-dated record is still announced. The window is 20:00 Bangkok the day before to 20:00 Bangkok today (PM, point 15). The cut-off is the fixed clock time, not the time the job happened to run.

**When and how it runs**
- A new entry in `vercel.json`: `0 13 * * *` UTC, which is 20:00 Bangkok, calling `GET /api/cron/pool-digest`.
- The route checks `isCronRequest` first, exactly as the reminders route does. Anything else gets 401 and nothing runs. With no `CRON_SECRET`, nothing ever runs.
- One message per Trip with a linked group, only when the window has at least one outflow. Never for an Archived Trip. A Closed Trip's last day still gets its digest if its group is still linked (PM, point 20).
- **Not always 20:00 sharp.** Vercel may start a daily cron late (on the Hobby plan, any time in that hour). The fixed cut-off keeps the count the same; only the card arrives later (PM noted it, point 19).

**Nothing is sent twice. What is stored:** one row in a new table `digests_sent` per Trip and Bangkok day, written **before** the push, as `claimReminder` does.
- Columns: the Trip, the Bangkok day, the three counts, and the result of the push.
- A unique index on Trip and day. A cron retry, or two runs at once, fails to write the second row and sends nothing.
- A push that LINE refuses, or that the monthly quota stops, keeps its row and is not tried again that day (as reminders).
- The row holds counts only: no name, no amount, no group ID.

**The message obeys the strict group rule.**
- It goes out only through `sendPush`, as a new push type, so it is counted against the quota.
- The card's input type has no field for a name or an amount, like the other group cards. It carries the Trip's name (allowed, owner, Jira 12266), one count, and a button into the app's Pool log, which needs sign-in.
- Never on it: a Member's name, ฿, an expense name or a category.
- The card joins the sweep test, on a Trip that has real names and amounts.
- The job logs counts only.

**One total, no rows by kind** (PM, Jira 12352 point 17; security, Jira 12355).
- The card shows one number: how many times money left the Pool wallet in the window.
- Why not the designer's first card, with a row for each kind: a row "the Money holder took money back" is always news about one known person, and a LINE group can hold people who are not Members. That is the case `OWING_MEMBERS_MIN_FOR_GROUP` was made for.
- The kinds show in the app. The counts by kind are still stored (section 9), as counts only.

**The card's words** (designer, Jira 12353; they replace the card in Jira 12289):

| Part | Thai |
|---|---|
| Title | เงินออกจากกองกลาง |
| Big line | {n} รายการ |
| Under it | ใน 24 ชั่วโมงที่ผ่านมา |
| Muted line | ดูจำนวนเงินและใบเสร็จในแอป |
| Button | ดูในแอป |
| altText | 24 ชั่วโมงที่ผ่านมา มีเงินออกจากกองกลาง {n} รายการ · ดูในแอป |

- The card does not say "today". The window is 20:00 to 20:00, so a cost recorded at 21:00 is in the next day's card.
- The button opens the Pool log on the same 20:00 to 20:00 window, not on the calendar day. The link names that window and nothing else.
- The owner's line said "วันนี้". The designer changed the altText so that it stays true, and PM tells the designer if the owner wants "วันนี้" kept (Jira 12353).

**The LINE quota** (PM, Jira 12352 point 18; security, Jira 12355 change 7).
- The digest shares LINE's free 300 pushes a month with every other push type and every Trip.
- A digest to a group counts once per Member, as every group push does (`sendPush`).
- **The digest is refused once the month has used 240** (SUC-116, 25 Dec 2026; it was 250). Due-date reminders go on to 250, and the last 50 stay for receiving-account notices only (SUC-95, ADR 0008).
- **A digest that would take the month past 240 is refused too** (security, Jira 12364 change 6). With 238 used, a digest to a group of 5 is refused. With 235 used, it is sent, and the month stands at 240.
- **What stops first** (SUC-116, `PUSH_CAPS` in `push.ts`): the Countdown card alone at 150, "confirmed" to a payer at 180, "sent" to a receiver and "rejected" or "not received" to a payer at 220, celebrations and this digest at 240, reminders at 250. Only receiving-account notices go on to 300 (SUC-95).
- **The Countdown cards ride in the same push** (SUC-116): how many Members sent a first Slip for a Collection in the window and how many are left, at most 4 cards, after the digest card. LINE counts people, not messages, so they cost nothing on a day with a digest. A day with no outflow but a Countdown is one push of its own, with a `digests_sent` row whose counts are 0. No name and no ฿; "sent" counts a rejected Slip too, so the card alone can't tell the group. The "ใครจ่ายแล้ว" reply in a group no longer counts the Slips waiting (the owner, Dec 25 2026): next to the Countdown, that count would have shown that a Slip was rejected. The Money holder still sees it in the 1:1 reply and the app. This covers the group chat only: the app's Collection page still lists each Member's state by name to the Trip's Members, as before. None when under 3 Members owe, when nobody is left, once the Settlement started, or on a Closed Trip.
- How it is checked: `PUSH_CAPS` in `src/server/line/push.ts`, one number for each push type. The push is logged, the month is summed, and over the number the entry is taken back and nothing is sent.
- A refused digest keeps its `digests_sent` row with the result `quota`, and is not tried again that day.
- 250 is PM's pick. PM asks the owner later whether to stay inside the free 300 or pay for more. Until then 250 stands, 240 for the digest itself (SUC-116). Owner, 6 Dec: the reserve of 50 is for receiving-account notices only (SUC-95, ADR 0008).

### 8. AI apps

- **Own-money costs (Jira 12287):** a known AI app (Claude, ChatGPT; ADR 0007) may record one, under the "record money" box. **That tool is built in SUC-89, not in SUC-84.**
- **What SUC-84 delivers for it:** `recordOwnMoneyCost` is one mutation with every check in `authorize` and `run`. Nothing about who may record lives in the Server Action or the form. The tool calls the same mutation, so the connected person must be the current Money holder and the cost is recorded as theirs.
- The Change history row names the app's host (`withChangeSource`, today's mechanism). The stored origin and the retry key are SUC-89's.
- An own-money cost recorded through an AI app shows at once in the app, like one recorded in the app. It counts in the digest only when it is taken back (section 7; security, Jira 12355).
- **Until SUC-89 ships its tool,** no AI app can record an own-money cost.
- **The take-back is app-only, never a tool.** `takeBackFromPool` is not in `src/server/mcp/tools.ts`, and the test that lists what the tools leave out names it.
- **Approving or rejecting an Advance** is not a tool today and does not become one here.

### 9. Schema: additive only

| Table | Change |
|---|---|
| `pool_expenses` | new optional column `ownMoney` (boolean). Empty means "not an own-money cost". |
| `advance_repayments` | new optional column `takeBackId` (varchar 36). Empty means "a pay-back". |
| `change_history` | four new values in the `action` enum: `own_money_cost_added`, `own_money_cost_edited`, `own_money_cost_deleted`, `pool_take_back`. |
| `push_log` | one new value in the `messageType` enum: `pool-digest`. |
| `digests_sent` (new) | `tripId` (varchar 36, required), `date` (varchar 10, required, Bangkok day), `expenseCount`, `payBackCount`, `takeBackCount` (integers, required, 0 or more), `result` (enum, optional: `sent`, `quota`, `no-group`, `failed`, `type-off`). Unique index on `tripId` and `date`. |

- Nothing is dropped, renamed or made required. No existing row is rewritten.
- `digests_sent` joins the tables a Trip delete clears (`trip-lifecycle.ts`).
- `digests_sent` has no permissions and row security off, like every table (`schema.ts`). Only the server reads or writes it.
- Dev lists the change; dev-lead applies it live through `scripts/setup-appwrite.mjs`.

### 10. Tests the build PRs must have

*Own-money costs (sections 1 to 3)*
1. Only `recordOwnMoneyCost` sets the flag. No edit, approve or reject turns an Advance into an own-money cost, or back.
2. Only the current Money holder records one: the Trip creator who is not the Money holder, a plain Member, a Left member and a stranger are refused. A role that changed between `authorize` and `run` is refused.
3. The payer is always the signed-in Member. An input that names another Member, a status or the flag is refused.
4. It counts at once: the payer's Balance and the sharers' Balances move, and the Pool wallet's in and out do not.
5. Every Member sees it: the Advance detail, the Pool log row, the Receipt image and the Change history row all answer for a plain Member.
6. The Money holder's `recordAdvance` is refused.
7. A Receipt can be attached to an own-money cost after it counts. Its payer can't waive it.
8. After the role changes: the old holder's cost still counts in their Balance; the old holder can't take back, edit or delete it; the new holder can't take it back or pay it back; the Settlement pays it.
9. Edit and delete each write their Change history row. A delete after any take-back is refused. An edit below the amount taken back is refused; an edit to exactly that amount is allowed.

*Take-back (section 4)*
10. The most allowed: limited by what is owed; limited by the Pool wallet; 0 with a Shortfall; exact to the satang. One satang over is refused.
11. A take-back never makes a Shortfall by itself, across random sequences of Payments, Pool expenses, own-money costs and take-backs. The actions run one at a time.
12. Oldest first: one take-back across three costs with odd satang. The rows add up to the amount, and none is more than its cost is owed.
13. Double tap: the same call twice stores one take-back. Two calls at the same moment store one. A stale version is refused as `changed`.
14. A take-back and an edit of a covered cost at the same moment: one of them fails, and no cost ends below what was taken back on it. The same for a take-back and a delete of a covered cost: one of them fails, and no cost is deleted with a take-back on it. This test runs on the fake database, so alone it is not proof: the build PR also shows Appwrite's documented behaviour (a link), or says "not verified".
15. One Pool log row and one Change history row per take-back. The Money holder lock is on afterwards.
16. Only the current Money holder, only their own costs: every other Member is refused, and there is no input by which to name another Member's costs.

*Advances by other Members (section 5)*
17. Only the Money holder approves or rejects. The Trip creator who is not the Money holder, "any other Member" and the payer are refused.
18. A role that changed between `authorize` and `run` is refused. After a role change the new Money holder approves a pending Advance, including one recorded before they joined.
19. A pending Advance whose payer is the Money holder can't be approved by anyone, and is never counted. No approve or reject button shows on it for anyone.
20. The three "pending when this ships" cases behave as section 5 says, on rows written under today's rule.
21. Only the Money holder edits or deletes an approved Advance. The Receipt-or-waiver rule is unchanged.

*The math (section 6)*
22. The worked example, with its literal figures: each Balance, the Pool wallet, and the two Settlement transfers.
23. The role-change example, with its literal figures.
24. The Balances add up to the Pool wallet less the Shortfall, before and after every own-money cost, edit, delete and take-back.
25. The Settlement shows its "worked out again" notice after each of the three own-money cost actions. `pool_take_back` is in the same list, though a take-back is refused once the Settlement has started (test 37): it covers one saved in the same instant as the start.

*The digest (section 7)*
26. Counts by kind are right. An own-money cost is not counted until it is taken back. A deleted record is not counted.
27. The window: a record at 19:59:59 is in today's digest, one at 20:00:00 is in tomorrow's. A back-dated "date spent" changes nothing.
28. No message on a day with no outflow, for a Trip with no linked group, or for an Archived Trip. A Closed Trip with a linked group still gets the digest of its last day.
29. A second run on the same day sends nothing. Two runs at once send one message. A refused push keeps its row and is not retried.
30. The route: no header, a wrong secret, and an unset secret each get 401, and nothing runs.
31. The card passes `groupLeaks` on a Trip with real Member names and amounts, and is in the sweep test. Its input type has no field for a name or an amount, and one count only.

*AI apps and schema (sections 8 and 9)*
32. `takeBackFromPool` is not in the tool registry, and the "what the tools leave out" test names it. So are approving and rejecting an Advance.
33. The schema test: every new column is optional, and the enums only gain values.

*Added after review (Jira 12355 and 12352). The numbers above are unchanged.*
34. (Section 2.) An own-money cost with no Receipt says so on the Pool log row, the Advance detail and the box, for a plain Member. Once a Receipt is attached, none of the three says it.
35. (Section 3.) After the role changes, a payer who is also the Trip creator can't edit or delete their own cost, and the current Money holder can. While the payer is still the Money holder, the Trip creator can't edit, lower or delete it.
36. (Sections 4 and 6.) `owed` is the plain sum. Each case is written straight into the test data:
    - one cost below what was taken back on it: the excess comes off `most` and off the payer's Balance. The total is 0 when the sum is below 0. No single cost is floored;
    - a cost deleted with take-back rows on it: the rows still count in the Pool wallet's "out", in the payer's Balance and in `owed`. Every read of the Pool wallet gives the same figure, and the take-back still shows in the Pool log;
    - the limit of 49: one cost at minus ฿500 and 49 newer costs of ฿100 give a `most` of ฿4,400, and ฿4,401 is refused. With more than 49 costs still owed, `most` is never more than the oldest 49 are owed.
37. (Section 4.) A take-back is refused once the Settlement has started, also when the Settlement starts between `authorize` and `run`. Nothing is written.
38. (Sections 2 and 4.) Past the per-person write limit, `recordOwnMoneyCost` and `takeBackFromPool` are refused and nothing is written.
39. (Section 7.) The quota: a digest is refused once the month has used 240 (SUC-116; it was 250), and a reminder at 250; a receiving-account notice is still sent then. The edge: with 238 used, a digest to a group of 5 is refused; with 235 used, it is sent. A digest to a group counts once per Member. A refused digest keeps its row with `quota` and is not retried that day.
40. (Sections 2 and 5.) On a "decide later" Trip: the Trip creator's own-money cost counts at once; the Trip creator approves another Member's Advance; no screen says that no Money holder is set, and the lines name the creator.

## Consequences

- The Money holder can create a debt the Pool owes them, and take it out, with nobody agreeing. Visibility in the app is the only control: every Member sees the cost, its Receipt or the lack of one, the take-back and the Change history.
- On a "decide later" Trip the Trip creator's own costs count with no approval, before anyone has accepted the role. That is accepted on purpose (PM, Jira 12352 point 1). The screens say the creator holds the money for now.
- The digest is a nudge, not a control. It carries no amount, it can be stopped by the LINE quota, and a refused push is not retried. It stops at 250 of the month's 300, like every push type except receiving-account notices.
- The last 50 of the 300 are for receiving-account notices only. Reminders, celebrations and the digest all stop at 250. Built in SUC-95 (the finding of Jira 12355); the rule is in ADR 0008.
- The card says "in the last 24 hours". When the cron starts late, the card arrives up to an hour after the window closed. The count is the same.
- An edit that raises a Pool expense on a later day reaches no digest. The Change history shows it.
- A take-back saved in the same instant as the Settlement's start is not put in order: it can land just after the start. There is no money error. The Settlement works out the same transfers from the records, and shows its "worked out again" notice (test 25).
- The owner said the Money holder can take money back "at any time". This ADR stops the take-back when the Settlement starts. That narrowing waits for the owner's confirmation.
- One existing read changes: `listApprovedAdvanceRecords` keeps a take-back row whose cost is gone. It is the guard for a delete that slips past the staged row.
- A take-back can't be undone in the app. A wrong one stays in the Pool log; the Settlement still comes out right, because the Member's Balance went down by the same amount.
- The Trip creator loses the right to approve Advances and to edit approved ones, unless they are the Money holder.
- A Money holder's Advance that is pending when this ships can no longer be approved. They record it again as an own-money cost.
- An own-money cost shows as a row in the Pool log without changing its totals. That is new for the Pool log, which today lists only money in and out.
- A Shortfall and an own-money cost are two records of the same thing: the Money holder's own money paying a shared cost. The Money holder now chooses. "From the Pool" with too little in it still makes a Shortfall, as today.
- `advanceStatus: "approved"` now means "counts", not "someone approved it". `ownMoney` and the empty `decidedBy…` say which. Any new reader that names an approver must check them.
- A double tap on "save" of an own-money cost still stores two costs, as for a Pool expense today. Both are visible and the second can be deleted. SUC-89's retry key covers the AI path.
- A take-back and a Pool expense saved in the same instant by two people are not put in order. Together they can leave a small Shortfall. No money is lost by anyone: the Shortfall is owed to the same Money holder, and the Settlement comes out the same. PM accepted this (Jira 12352 point 21). Closing it would mean that every Pool expense write also touches the Pool wallet row.
- More code to own: one flag, one grouping column, two mutations, a changed approver rule, a fourth push type, a marker table and a second cron job.

## Rejected options

- **Keep "any other Member approves"** (today's rule when one person is both roles). The owner chose "Money holder approves". It also needed SUC-60's joined-before rule to stop a second account approving.
- **Keep the Trip creator as a second approver.** The owner named one approver. Two approvers also means two people who can raise a counted amount by editing.
- **Own-money costs as a separate ledger** (their own table). It copies the split, the Receipt, the Change history and the Balance math, and every Pool wallet read would need the second table.
- **A new status value** (`own_money`) in place of the flag. A reader that misses it hides the cost and stops counting it. A miss must fail towards "shown and counted".
- **A take-back as its own table, one row per Member.** The five reads of the Pool wallet's "out", and the Money holder lock, would each need the new table, and security's point 3 could only hold in total, not for each cost.
- **Letting the Money holder pick which costs a take-back covers.** It changes no money, and adds an input the server would have to check.
- **Turning a pending Advance into an own-money cost** when its payer becomes the Money holder, or at the deploy. That would make a record count with no approval under a rule it was not recorded under. The person does it themselves, and the Change history shows it.
- **A digest with amounts,** or with names. The strict group rule (SUC-77) and the owner's own line forbid both.
- **A message per outflow.** The owner chose one a day. It would also use the LINE quota several times faster.
- **Approval for the take-back.** The owner: "the payment from pool doesn't need one too".
- **A fresh sign-in for the take-back.** It moves no money and sets no account.
- **A take-back as an AI tool.** Security and the owner: app-only (Jira 12287).
- **Refusing own-money costs until a Trip account is set.** The Trip creator could then not record a cost they paid at all, because nobody could approve their Advance. PM chose to follow ADR 0008 (Jira 12352 point 1).
- **A take-back only for costs with a Receipt, or a waiver by someone else.** The owner decided that no Receipt is needed, and security did not ask for the stricter rule (Jira 12355).
- **A floor at 0 on each cost in the amount owed.** It would hide an excess taken back on one cost. The plain sum takes it off what can still be taken (security, Jira 12355 change 1).
- **Keeping SUC-60's "joined before" rule for the approver.** A new Money holder who joined later could never approve older pending Advances, and the rule protects nothing more (section 5).
- **Rows by kind on the digest card.** The take-back row is always news about one known person (section 7).
- **Undoing a take-back.** Not in the first build, as for pay-backs today (PM, Jira 12352 point 9).

## Open points

None. Every numbered point of the first draft is decided in the Decision text (PM, Jira 12352; security, Jira 12355).

One rule waits for the owner's confirmation, and stands meanwhile: no take-back once the Settlement has started (owner decision 3; section 4). PM is asking the owner.
