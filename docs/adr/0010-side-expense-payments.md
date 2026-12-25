# Paying Side expenses during the Trip: the Side payment

Date: 2026-12-06. Status: **Proposed** (draft by dev; security accepts it after its 3 changes, Jira 12379, which are in; PM's rulings are Jira 12380; nothing built). Covers SUC-85. It builds on SUC-23 (Side expenses), SUC-24 (Balances), SUC-27 and SUC-82 (Settlement transfers, confirming for a Name-only receiver, undo "โอนแล้ว"), SUC-87 and ADR 0008 (the Personal account) and ADR 0009 (own-money costs; the patterns reused here). File it as `docs/adr/0010`, together with the GLOSSARY changes in section 9, in SUC-85's first PR.

The owner approved the scope (question dialog, 6 Dec). PM's name for it is "no netting during the Trip". Security's 7 conditions are Jira 12274 and are numbered the same way below. The screens and words are the designer's, Jira 12290. Where an older comment differs, this ADR wins once accepted.

Owner's words this ADR applies: "i should be able to settle it immediately or once in the settlement phase", and "they should be able to select the bill they want to settle now ... the system will allow to settle the bill all at once at the reconcile phase."

Words used here. The ticket and the designer say "bill" and "payer". This ADR says **Side expense** (GLOSSARY: "Bill" is on the avoid list of Receipt) and:
- **sender**: the Member who owes and transfers (`fromMemberId`, as in the Settlement tables);
- **receiver**: the Member who paid the Side expense and is paid back (`toMemberId`). The ticket's "payer" is the receiver.

## Context

**Today (main `b4896d59`).**

*Side expenses*
- A Side expense is a `side_expenses` row with `paidByMemberId` (who paid), and one `side_expense_shares` row per Member who shares it, in integer satang, split by `splitEqually` on the server (`src/server/data/side-expenses.ts`). A share can be 0 satang.
- Only the recorder edits or deletes one (`recorderOfOpenTrip`, `updateSideExpense`, `deleteSideExpense`), until the Trip is Closed. The write is one transaction with its Change history row.
- No Side expense can be paid today. It only moves Balances.

*Balances and the Settlement*
- `memberBalances` (`src/domain/balance.ts`) works every Balance out of the records. For a Side expense the payer gets `sideExpensesPaidSatang` (the total less their own share) and each other sharer gets a share taken off. `balancesOf` and `listBalanceRows` (`src/server/data/balance.ts`) feed it, and every reader uses them: the Balance screens, Trip home, the bot and the Settlement.
- The Settlement is never stored as a plan. `readSettlement` works the transfers out of the Balances and the Pool wallet (`settlementTransfers`, `src/domain/settlement.ts`). Only a transfer a receiver confirmed is stored (`settlement_transfers`), and the payer's "โอนแล้ว" is a heads-up row (`settlement_sent`) that closes nothing.
- `markTransferSent`, `undoTransferSent` and `markTransferReceived` (`src/server/data/settlement.ts`) are the transfer flow. A Name-only receiver's transfer is confirmed by whoever `onBehalfConfirmers` names (creator, then any other active Member, then the payer only when nobody else can). `onBehalfOf` applies it to a receiver "with no account on their Member row", so it also covers a Member who deleted their account.
- Two taps at once are made safe by a fixed row ID, so the second write is a 409 and its transaction rolls back (`nextRowIdOf`, `fixedId`).
- `startSettlement` writes the Settlement row, whose ID is the Trip's ID. `acceptsSlips` already treats "the Settlement row exists" as "started".

*The Personal account*
- A Member's Personal account is in `account_promptpay` (ADR 0008). It is masked for everyone. The full number goes only to a Member who owes that receiver right now, through one gate, `payeeRowFor` (`src/server/data/account-promptpay.ts`). Today that gate passes only in the Settling phase and only for a transfer still to make in the Settlement (`owing`, `owesInSettlement`). The show / copy action, the QR and the "account changed" notice all use it.
- ADR 0008 already says the Personal account "pays for ... Side expense bills paid during the Trip (SUC-85)", and that every replace waits 1 hour.

**What changes.** A sender ticks Side expenses they owe one receiver and pays the total in one transfer, now. A receiver confirms. A confirmed payment leaves both Balances. What was not ticked stays in the Balances and settles at the end.

**Why this needs an ADR.** It is a new money path, and a new record that moves Balances. It decides what is stored, what locks a Side expense, who sees a Member's account details before the Settlement, and what the end Settlement does with a payment that is not finished. A mistake here makes a Side expense count twice, or sends money to the wrong place.

## Decision

### 1. The record: a new Side payment, two new tables

**One new record, a Side payment** (GLOSSARY, section 9). It is stored in two new tables:

| Table | One row per | Holds |
|---|---|---|
| `side_expense_payments` | Side payment | sender, receiver, the total in satang, the status, the step, who confirmed and when |
| `side_expense_payment_items` | Side expense in a Side payment | the Side expense, the sender, the amount of the sender's share, its Side payment |

**Why new tables, not an existing one.**
- `settlement_transfers` and `settlement_sent` store only what the Settlement works out and a receiver confirmed. A Side payment exists before it is confirmed and must lock Side expenses. Using them would make the Settlement read rows it did not work out.
- `advance_repayments` and `payments` are Pool wallet money out and in. A Side expense never touches the Pool wallet (GLOSSARY). A Side payment in either table would move the Pool wallet, and every Balance would stop adding up to it.
- One row per Side expense is the lock (section 2). A list of IDs inside one column can't be locked by a unique row ID.

**What the client sends.** Only the Trip and the ticked Side expense IDs (security 1). The receiver, the sender, the amount and every item come from the server. Nothing in the input names a Member or an amount.

**When Side payments stop** (PM, Jira 12380; security agrees, Jira 12379): until the Settlement has started, the Settlement row's existence, the test `acceptsSlips` uses and the same cut-off as the take-back (ADR 0009). It is not the Settling phase. The server and the screens both follow it, so the designer changes "ยังไม่ถึงช่วงเคลียร์เงิน" to "ยังไม่เริ่มเคลียร์เงิน". **The record is called Side payment** (PM, Jira 12380), a new GLOSSARY term filed with this ADR (section 9). **A confirmed Side payment is final, with no undo** (security, Jira 12379): `soleConfirmer` stays on the Change history row.

**What the server checks, for each ID, in `authorize` and again in `run`** (security 1):
- the Side expense is in this Trip;
- the actor is the sender, a Member who is not a Left member (as `markTransferSent`: `writerMemberRow`);
- the actor has a share of it that is more than 0 satang, and is not its payer. The payer's own share is never owed;
- all the ticked Side expenses have the same payer. That payer is the receiver. A mix is refused;
- no item row exists for this Side expense and this sender (section 2);
- the Trip accepts changes and its Settlement has not started (`acceptsChanges`, `getSettlementRow`).

**The total** is the sum of the actor's share rows, read from the database in integer satang, with `assertSatang` on each. It is stored once, on the Side payment, and each item stores its own amount. A page or a QR never works the sum out again from the client.

**A total over `MAX_SATANG` is refused as `too_big`, before anything is written** (security L2). Up to 49 shares can add up to more than the column allows. The sum is checked against `MAX_SATANG` in `authorize` and again in `run`, before the transaction starts. The screen says the person should pay in more than one go.

**At most 49 Side expenses in one Side payment.** One create is 1 payment row, n item rows, n staged updates and 1 Change history row, and Appwrite allows 100 operations in a transaction (`TRANSACTION_MAX_OPERATIONS`; `mustFitOneTransaction`). 2n + 2 is at most 100. The screen says so when more are ticked.

**Statuses** (`status`):

| Status | Words | Meaning |
|---|---|---|
| `to_pay` | ยังไม่โอน | made, bills locked, the sender has not said they sent it |
| `sent` | แจ้งว่าโอนแล้ว | the sender said they sent it; waits for the receiver |
| `confirmed` | จ่ายแล้ว | the receiver says the money came in. Counts in the Balances |
| `cancelled` | (not shown) | released before it counted. Its items are gone |

**Moves:** `to_pay` to `sent` (sender); `sent` to `to_pay` (sender undoes "โอนแล้ว", or the receiver says "ยังไม่เข้า"); `sent` to `confirmed` (receiver); `to_pay` to `cancelled` (sender, or the receiver, section 2). `confirmed` is final, as a received Settlement transfer is.

**One transition at a time: `step`.** Every move writes its Change history row with a fixed ID, `${paymentId}-${step + 1}`, and adds 1 to `step` in the same transaction. This is ADR 0009's pattern (the fixed Change history row ID). Two moves at the same moment read the same `step`, so the second write of that ID is a 409 and rolls back. Undo and confirm at once: one wins. Each move also carries the `step` the screen showed. A stale one is refused as `changed`, and the screen shows SUC-76's ChangedNotice.

**Why the amount is stored on the Side payment.** The QR, the receiver's sheet and the Balances all read the same number. It can't drift if a Side expense changes, because the bills are locked (section 2), and a confirmed amount is a fact either way (section 6).

### 2. Each Side expense is paid once: the lock

**The lock is the item row.** Its row ID is fixed from the Side expense and the sender, in the way `fixedId` makes a Settlement row ID: a 24-hex hash of the two IDs. A second Side payment for the same sender and the same Side expense writes the same ID and gets a 409.

**One transaction** (`inTransaction`, as every money write):
1. the Side payment row (status `to_pay`, step 0);
2. one item row per ticked Side expense, with its fixed ID, so a double tap, or two tabs, can store only one Side payment;
3. an update staged on each Side expense row, so an edit or delete of that Side expense saved in between makes the commit fail (the pattern `decide` uses; ADR 0009 section 4);
4. the Change history row `side_payment_created`, with a fixed ID.

**The evidence for step 3** is held to ADR 0009's rule. The build PR shows Appwrite's documented behaviour for a staged row that changed (a link), or says "not verified". A test on the fake database is not proof. If the guard fails, two things keep the money right: the re-check below, and the rule in section 6 that a confirmed amount is what moved.

**The re-check, and its own guard** (security L1). At "โอนแล้ว" and at confirm, the server compares each item to the Side expense and the sender's share as they are now. A Side expense that is gone, or a share that is not the item's amount, refuses the move as `changed`. The sender cancels and ticks again.
- A re-check alone leaves a gap: an edit can land between the re-check and the commit. So the transactions of "โอนแล้ว" and of confirm stage the same update on each item's Side expense row that step 3 above stages in create. An edit or delete in that gap makes the commit fail.
- **The cost:** at most 49 staged updates, the Side payment row's own update (status and `step`) and the Change history row. That is 49 + 2 = 51 operations, inside the 100 limit, so it fits one transaction (`mustFitOneTransaction`).
- The evidence rule above covers these two as well as create.

**One function says whether an item is live** (security L3): `effectiveStatusOf(status, settlementStarted)`. It returns the Side payment's status, except that once the Settlement row exists a `to_pay` or `sent` one is `cancelled` (section 5). Nothing else decides this. An item is **live** when its effective status is not `cancelled`. Three places call it, and no place reads `status` on its own:
- the lock in `updateSideExpense` and `deleteSideExpense`: locked while the item is live;
- the `payeeRowFor` gate (section 3): open while the effective status is `to_pay` or `sent`;
- the Balances (`listBalanceRows`): a Side payment counts only when the effective status is `confirmed`.

**A Side expense in a Side payment is locked** (security 2; the designer took "blocked", Jira 12290):
- **From the moment the Side payment exists, and until it is dead by that function** (cancelled, or unconfirmed when the Settlement has started). That includes `to_pay`, `sent` and `confirmed`. The designer words it "until the payment is confirmed or undone". After confirmation the Side expense stays locked for good, because the money moved.
- **What is blocked:** delete, a change of the amount, and a change of who shares it. `deleteSideExpense` and `updateSideExpense` read the item rows in `run` and refuse with the code `in_payment`. Title, date, category and note stay editable: they move no money.
- **It is the whole Side expense**, not one share. One item on it, by any sender, locks the amount and the split for everyone. The screen says so on the Side expense (the designer's two lines, Jira 12290).
- **Release.** A `cancelled` Side payment deletes its item rows, in the same transaction, so the bills can be ticked again. The Change history row keeps the count and the amount.

**A sender can abandon a `to_pay` Side payment, and that would lock the receiver's own Side expense.** So either side may cancel a Side payment that is still `to_pay`: the sender, or the receiver (a Name-only receiver: whoever may confirm for them, section 4). Nobody can cancel one that is `sent`: the sender undoes "โอนแล้ว" first, as today. The designer owes the words for the cancel (end of this ADR).

**At most one live Side payment** exists for one sender and one Side expense by the lock itself. The sender may have several to different receivers, or several to one receiver made of different Side expenses.

### 3. The receiver's details: the Personal account, ADR 0008's rules

**The details are the receiver's Personal account.** The Trip account is never used. A Side expense never touches the Pool wallet, so even when the receiver is the Money holder, they are paid to their Personal account. (Settlement transfers to a Money holder who stands for the Pool wallet go to the Trip account; that exception, `owing` in `account-promptpay.ts`, does not apply here.)

**One gate, a second way to pass.** `payeeRowFor` gets one more reason to pass: the actor is the sender of a Side payment to this receiver that is `to_pay` or `sent`, the Trip accepts changes, and the Settlement has not started. It does not need the Settling phase, because this happens during the Trip. Every other check stays: both are Members of this Trip, the receiver has an account on their Member row, and a Receiving method in use. The show / copy action, the QR and the "account changed" notice all read that one gate, so all three work for a Side payment with no other change. ADR 0008 section 6 requires the 7-day "account changed" notice to cover this path, and it does.

**Everything in ADR 0008 sections 6 to 8 holds unchanged:**
- masked for everyone by default, the owner of the account included;
- the full number only inside the QR for the exact total, and from the POST show / copy action, which runs the gate again on every call, is rate limited and answers `no-store`;
- the new Personal account value waits 1 hour on every replace, and the sender keeps seeing the old account meanwhile;
- the show / copy action never answers once the Side payment is `confirmed` or `cancelled`, the Settlement has started, or the Trip is Closed or archived;
- a PromptPay ID that is a national ID gets no copy button, and no sheet that shows it. QR only.

**Where the details are shown** (security 3): the app, and the 1:1 chat. In a LINE group: never, no bank, no digits, no name. The 1:1 messages of section 7 (SUC-116) show none of these details. If one ever does, it follows ADR 0008 section 8: at most the bank's short name and the last 4 digits.

**When the receiver has no Personal account** (none set, a removed one, or a Name-only receiver, who can't have one: ADR 0008 section 4.3): the gate returns nothing. The pay screen says there is no account yet, as SUC-87 says it for a Settlement transfer. The Side payment is still made, and the sender can still press "โอนแล้ว" if they pay another way, such as cash. Reason: it is the Settlement's own behaviour, and the receiver confirms what came in. The app never holds or moves the money. The receiver's confirm is the only proof either way.

### 4. Confirmation

**Only the receiver confirms** (security 4):
- `confirmSideExpensePayment` needs the actor to be the receiver (`actorMemberRow`, as `markTransferReceived`). A Left member may confirm: it only lowers what they are owed.
- Nobody else confirms, and the sender never confirms their own Side payment. The Trip creator and the Money holder have no special right here.
- The status must be `sent`, and the `step` must be the one the sheet showed. Both are read in `authorize` and again in `run`.

**A Name-only receiver follows SUC-82's rule, exactly.** The receiver has no account on their Member row, so `onBehalfConfirmers` names who confirms: the Trip creator, else any other active Member with an account, else the sender only when nobody else can. `onBehalfOf` is private to `settlement.ts` today. The build moves it where both flows can call it. Nobody writes a second copy of the rule. The sheet is the designer's "รอคุณยืนยันแทน" (SUC-82).

**On behalf is its own Change history action**, as in SUC-82, with who confirmed, for whom, and `soleConfirmer` when the sender closed their own.

**The sender can undo "โอนแล้ว" until it is confirmed** (security 4): `undoSideExpensePaymentSent` moves `sent` to `to_pay`. Once the Side payment is `confirmed` it is refused with the code `confirmed`, as `undoTransferSent` refuses `received`. A stale undo is `changed`.

**"ยังไม่เข้า"** (the designer): the receiver, or whoever may confirm for a Name-only receiver, moves `sent` to `to_pay` and sets `notReceivedAt`. The sender sees "{name}แจ้งว่าเงินยังไม่เข้า เช็กแล้วโอนอีกครั้ง หรือกดโอนแล้วใหม่". Sending again clears `notReceivedAt`. The bills stay locked meanwhile.

**Write limits.** All six mutations come under the write limits a Pool expense has today, per person (`WRITES_PER_MINUTE`, `runAction`). The build PR names the numbers. The show / copy action keeps its own limit (ADR 0008).

### 5. The end Settlement

**Only a `confirmed` Side payment reduces a Balance** (security 5). A `to_pay` or `sent` one counts nowhere. Its Side expenses are still in the Balances in full, as if no Side payment existed.

**An unconfirmed Side payment when the Settlement starts is cancelled.** It is not written one by one. It is **worked out**: a Side payment that is `to_pay` or `sent` while the Settlement row exists reads as cancelled, everywhere, through `effectiveStatusOf` (section 2). Reasons:
- `startSettlement` stays small, with no limit of 100 operations to hit when a Trip has many;
- there is no write that can lose a race against a late "โอนแล้ว" or confirm;
- nothing has to be undone. The locks end with it: a Side expense whose only items are unconfirmed is editable again once the Settlement has started.

**What is written at the start:** `startSettlement` reads the live Side payments, and if there are any it adds one Change history row, `side_payments_cancelled`, with the count, in the same transaction as the Settlement row. That is one operation, whatever the count.

**The notice** (security 5; the designer's words, Jira 12290): both the sender and the receiver see "การโอนจ่ายแยกที่ยังไม่ยืนยันถูกยกเลิก รวมอยู่ในเคลียร์เงินแล้ว" on the Side payment and on Trip home. It is worked out from the same rule, not stored, so it shows to both without a write. In-app only.

**After the Settlement starts**, nobody makes, sends, undoes or confirms a Side payment. Each is refused with the code `settlement_started`. A confirm that is saved in the same instant as the start can land just after it (Consequences).

**Confirmed Side payments stand in the Settlement.** They are in the Balances, so the Settlement works out what is left around them, with no other change.

### 6. The math

**A confirmed Side payment of X from sender S to receiver R:** S's Balance goes up by X, R's Balance goes down by X. Each is a fact about money that moved, so it needs no Side expense to be read.

**One change in `src/domain/balance.ts`, additive.** `BalanceRecords` gets `sidePayments` (from, to, satang), `MemberBalance` gets `sidePaymentsSatang` (signed: plus for the sender, minus for the receiver) and the Balance formula in the comment gains it. `hasShares` and `hasRecords` turn on for both. `balancesOf` reads the confirmed rows (`listBalanceRows` gains them). `src/domain/settlement.ts` and `pool-wallet.ts` do not change: they read Balances. The Balance breakdown (`getBalanceFor`) gets one item kind for a confirmed Side payment, so the screen still adds up.

**Balances still sum to 0** (security 6). The Balances plus the Pool wallet position add up to 0, and a Side payment adds +X and -X. `settlementTransfers` still checks it.

**No netting during the Trip** (PM, the designer). The screen lists only what the sender owes each receiver, from the sender's own shares. If the receiver also owes the sender, the screen says so and points to the end Settlement. The server sums only the ticked Side expenses (security 1): it never subtracts what the other way owes.

**Rounding:** none new. Each share was split by `splitEqually` when it was saved. A Side payment is the sum of whole satang.

**If a Side expense is ever changed or deleted under a confirmed item** (section 2's guard failed): the Balances still add up. If a share goes below X, the sender is in credit by the difference. If the Side expense is gone, the sender is +X and the receiver is -X: the receiver owes back money they were paid. Nobody loses, and nothing is floored.

**Worked example** (all in baht, to the satang; A, B and C are Members, and no Pool money moves):
1. A pays a ฿300 Side expense shared by A, B and C: ฿100 each. B and C owe A ฿100 each.
2. B pays a ฿200 Side expense shared by A and B: ฿100 each. A owes B ฿100.

| | A | B | C |
|---|---|---|---|
| Paid for others (300 less own 100; 200 less own 100) | +200 | +100 | |
| Shares owed to others | -100 | -100 | -100 |
| **Balance** | **+100** | **0** | **-100** |

- Sum: 0. With no mid-Trip payment the Settlement is one transfer: C pays A ฿100.
- B ticks A's Side expense and pays A ฿100. A confirms.

| | A | B | C |
|---|---|---|---|
| Before | +100 | 0 | -100 |
| Confirmed Side payment | -100 | +100 | |
| **After** | **0** | **+100** | **-100** |

- Sum: 0. The Settlement is one transfer: C pays B ฿100. B is still owed ฿100 for B's own Side expense. It is not netted against what B just paid A.
- In all: B to A ฿100 now, and C to B ฿100 at the end. Two transfers in place of one. That is the price of paying "now" (Consequences).

### 7. What it writes, and what it says to nobody

**Change history rows**, each in the same transaction as the move (security 7). New actions, with `targetId` the Side payment:

| Action | Written when | Fields |
|---|---|---|
| `side_payment_created` | the sender ticks and the Side payment is made | `amountSatang`, `itemCount`, memberId of the receiver |
| `side_payment_sent` | the sender presses "โอนแล้ว" | as above. This is the designer's "{actor}แจ้งว่าโอนจ่ายแยกให้{name} {amount} · {n} รายการ" |
| `side_payment_sent_undone` | the sender takes it back | as above. "{actor}ยกเลิก “โอนแล้ว” ให้{name} {amount}" |
| `side_payment_not_received` | the receiver says "ยังไม่เข้า" | as above |
| `side_payment_confirmed` | the receiver confirms | as above. "{actor}ยืนยันว่าได้รับจาก{name} {amount}" |
| `side_payment_confirmed_on_behalf` | someone confirms for a Name-only receiver | as above, with the receiver, and `soleConfirmer` when it applies |
| `side_payment_cancelled` | a `to_pay` Side payment is cancelled by the sender or receiver | as above |
| `side_payments_cancelled` | the Settlement starts with live Side payments | `count` only. `targetId`: the Trip |

- The rows carry the amount, the count and the other Member. They carry no title of a Side expense and no account detail. Every Member sees them, like the rest of the Change history.
- `ChangeAction` in `change-history.ts` and the `action` enum in `schema.ts` gain the eight values together (section 8).

**No LINE group message, ever, with a name or ฿** (security 7). This ADR adds no group message at all. The sweep test `group-strict-rule.test.ts` stays as it is, and a new test names the Side payment mutations as writing none.

**The other side is told 1:1** (SUC-116, owner, 25 Dec 2026: "People pay me but there's no notification. I want it"). This replaces "no LINE push to the receiver in the first build". The receiver also still sees it in "รอคุณยืนยัน" on Trip home.

- "โอนแล้ว" tells the receiver. A Name-only receiver: the Trip creator, when they are the one who confirms (SUC-82); when any Member may confirm, nobody.
- "ยืนยัน" and "ยังไม่เข้า" tell the sender. Never a message to the person who pressed it, so the solo confirm (SUC-82) sends none.
- 1:1 only. The card has a name, the amount and the count of Side expenses. No title of a Side expense, no account detail, and one button that only opens the app. `sendPush` refuses these push types in a group.
- The mutations still send nothing. The Server Actions do, after the save and after the response, and a message that fails changes nothing.
- Told once each time round: undo and "โอนแล้ว" again is quiet; "โอนแล้ว" after "ยังไม่เข้า" is told again. The lock is a fixed `push_log` row ID.
- At most 10 "โอนแล้ว" messages a day by one payer and 40 answers a day by one receiver. They stop at 220 (sent, not received) and 180 (confirmed) of the month's 300, so due-date reminders, which stop at 250, always outlast them.
- No new `push_log` value: "โอนแล้ว" is logged as `slip-confirmed` (`push-log.ts` says why).

**Not an MCP tool** (security 7; ADR 0007). No tool makes, sends, undoes, cancels, confirms or declines a Side payment, or reveals a receiver's details. They are not in `src/server/mcp/tools.ts`, and the test that lists what the tools leave out names them. Reads that already work out Balances (they read `listBalanceRows`) show the new Balances with no change.

### 8. Schema: additive only

| Table | Change |
|---|---|
| `side_expense_payments` (new) | `tripId` (varchar 36, required), `fromMemberId` (varchar 36, required), `toMemberId` (varchar 36, required), `amountSatang` (integer 1 to `MAX_SATANG`, required), `itemCount` (integer 1 to 49, required), `status` (enum, required: `to_pay`, `sent`, `confirmed`, `cancelled`), `step` (integer 0 to 1,000,000, required), `sentAt` (datetime, optional), `notReceivedAt` (datetime, optional), `confirmedAt` (datetime, optional), `confirmedByMemberId` (varchar 36, optional: the receiver, or who confirmed for them). Index `trip` (key, `tripId`). |
| `side_expense_payment_items` (new) | `tripId` (varchar 36, required), `paymentId` (varchar 36, required), `sideExpenseId` (varchar 36, required), `fromMemberId` (varchar 36, required), `amountSatang` (integer 1 to `MAX_SATANG`, required). Row ID: the fixed hash of the Side expense and the sender (the lock). Indexes `trip` (key, `tripId`), `payment` (key, `paymentId`), `side_expense` (key, `sideExpenseId`). |
| `change_history` | eight new values in the `action` enum: `side_payment_created`, `side_payment_sent`, `side_payment_sent_undone`, `side_payment_not_received`, `side_payment_confirmed`, `side_payment_confirmed_on_behalf`, `side_payment_cancelled`, `side_payments_cancelled`. |

- Nothing is dropped, renamed or made required on an existing table. No existing row is rewritten. The new tables' required columns are fine because the tables are new.
- Both new tables join the tables a Trip delete clears (`trip-lifecycle.ts`). They have no permissions and row security off, like every table (`schema.ts`). Only the server reads or writes them.
- No `push_log` value, no `pool_wallets` or `account_promptpay` column: the details come from the Personal account as it is.
- Dev lists the change; dev-lead applies it live through `scripts/setup-appwrite.mjs`.

### 9. GLOSSARY changes

| Term | Change | Text |
|---|---|---|
| **Side expense** | reworded | A cost one Member paid for a subset of Members that never touches the Pool wallet; the others owe that Member directly. Each Member's share can be paid to that Member during the Trip, as a Side payment, or is settled at the end. |
| **Side payment** | new | One transfer, during the Trip, from a Member to the Member who paid some Side expenses, covering the ones the sender chose. It counts once the receiver confirms. _Avoid_: early settlement, partial settlement, reimbursement |
| **Settlement** | unchanged | The single set of transfers at the end of a Trip that brings every Member's Balance to zero, each one confirmed by the Member who receives it. |

"Side payment" is the name PM chose (Jira 12380). The Thai word is the designer's.

### 10. Tests the build PRs must have

*The record and the checks (sections 1 and 2)*
1. The client sends only the Trip and Side expense IDs. An input that names a Member, an amount, a status or a receiver is refused.
2. Each ID is checked: one of another Trip, one the actor has no share of, one where their share is 0 satang, one the actor paid, a Side expense paid by someone else mixed in, and a Left member as sender are each refused. Nothing is written.
3. The total is the sum of the share rows in integer satang, exact to the satang, with odd satang from `splitEqually` (฿100 shared by 3 gives 33.34, 33.33, 33.33). The stored total equals the sum of the items.
4. A Side expense already in a Side payment can't be ticked again, by the same sender, in the same call twice, in two calls at once, or from two tabs. One Side payment is stored.
5. More than 49 Side expenses are refused, and 49 fit one transaction.
6. A role, membership or Trip state that changed between `authorize` and `run` is refused: a Left member, a Closed or archived Trip, a started Settlement.

*The lock (section 2)*
7. While any item exists for a Side expense (`to_pay`, `sent` or `confirmed`): delete is refused as `in_payment`; a change of the amount is refused; a change of who shares it is refused; a change of title, date, category or note is allowed.
8. A `cancelled` Side payment releases its Side expenses: they can be ticked, edited and deleted again.
9. An edit or delete saved at the same moment as a Side payment: one fails, and no item ends different from its share. Run on the fake database, so alone it is not proof: the build PR shows Appwrite's documented behaviour for a staged row (a link), or says "not verified". With the guard off, the re-check at "โอนแล้ว" and at confirm still refuses as `changed`.
10. Either the sender or the receiver can cancel a `to_pay` Side payment; nobody else can. Nobody can cancel a `sent` one.

*Moves (sections 1 and 4)*
11. `to_pay` to `sent` to `confirmed`, and each refused move: confirm from `to_pay`, send from `confirmed`, undo from `confirmed` (refused as `confirmed`).
12. Undo and confirm at the same moment: one wins and the other is refused. Two confirms at once store one. A stale `step` is refused as `changed`.
13. Only the receiver confirms. The sender, the Trip creator, the Money holder and a stranger are each refused.
14. A Name-only receiver follows SUC-82: the Trip creator, else any other active Member, else the sender only when nobody else can; never a Left member. A receiver who deleted their account follows the same rule. The same function serves the Settlement and the Side payment.
15. "ยังไม่เข้า": the Side payment is `to_pay` again, the bills stay locked, `notReceivedAt` is set, sending again clears it, and no Balance moved.

*The receiver's details (section 3)*
16. The sender gets the receiver's masked account, the QR for the stored total, and the show / copy action, while the Side payment is `to_pay` or `sent`. No other Member, and not the sender after `confirmed`, `cancelled` or the Settlement start, gets any.
17. The receiver's account number and full name are in no page payload, and no URL, log, Change history row, LINE message or MCP result.
18. With no Personal account (none, removed, or a Name-only receiver), the pay screen says there is no account, the QR and copy are absent, and the sender can still press "โอนแล้ว".
19. A Money holder as receiver is shown their Personal account, never the Trip account.
20. During the receiver's 1-hour wait the sender keeps the old account, and the "account changed" notice shows for 7 days, on a Side payment too.

*The end Settlement (section 5)*
21. A `to_pay` or `sent` Side payment counts in no Balance.
22. At the Settlement start, an unconfirmed Side payment reads as cancelled for both Members, the notice shows to both, its Side expenses are editable again, and the one `side_payments_cancelled` row carries the count. With none, no row is written.
23. After the start, create, send, undo, confirm, "ยังไม่เข้า" and cancel are each refused as `settlement_started`, also when the start lands between `authorize` and `run`.
24. A `confirmed` Side payment stays in the Balances and the Settlement works out around it.

*The math (section 6)*
25. The worked example, with its literal figures: each Balance before and after, and the Settlement's single transfer in each case.
26. The Balances plus the Pool wallet position add up to 0 before and after every Side payment, and across random sequences of Side expenses, Side payments, edits and Settlement starts.
27. A confirmed Side payment moves exactly +X and -X, and the Balance breakdown shows it as one line.
28. A share lowered below a confirmed item, and a deleted Side expense with a confirmed item, still leave every Balance summing to 0. Written straight into the test data.
29. No netting: when the receiver also owes the sender, the sender's total is only the ticked Side expenses.

*History and reach (section 7)*
30. Each of the eight actions writes its Change history row in the same transaction, with the fixed row ID, and no title or account detail.
31. No Side payment mutation sends a LINE group or 1:1 message, or writes a `push_log` row. Changed by SUC-116: their Server Actions send 1:1 messages, never one to a group, and the solo confirm sends none.
32. None of the six mutations, and no reveal of the details, is in the MCP tool registry, and the "what the tools leave out" test names them.
33. All six mutations are refused past the per-person write limit, and nothing is written.

*Schema (section 8)*
34. The schema test: both new tables, every new optional column, and an enum that only gains values. The Trip delete clears both tables.

*Added after security's review (Jira 12379). The numbers above are unchanged.*
35. (L1, section 2.) "โอนแล้ว" and confirm each stage an update on every item's Side expense row. An edit or delete of a Side expense saved between the re-check and the commit makes the commit fail, and no Side payment moves. A move on 49 items is 51 operations and fits one transaction. Fake database: the build PR also links Appwrite's behaviour or says "not verified".
36. (L2, section 1.) Items whose shares add up to more than `MAX_SATANG` are refused as `too_big` in `authorize` and in `run`, and nothing is written. A total of exactly `MAX_SATANG` is allowed.
37. (L3, section 2.) `effectiveStatusOf` is the only reader of a Side payment's status. Before the Settlement row exists, `to_pay` and `sent` are live and `confirmed` is live. Once it exists, `to_pay` and `sent` are dead and `confirmed` stays live. Tests 7, 16 and 22 run through it: the lock, the gate and the Balances each answer the same for the same Side payment.

## Consequences

- **Paying now can mean more transfers in total. PM accepted this** (Jira 12380) as part of the owner's "no netting during the Trip" decision. In the worked example, no mid-Trip payment gives one transfer (C to A). Paying B to A first gives two (B to A now, C to B at the end). The owner asked for the choice ("immediately or once in the settlement phase"), and the design takes no netting during the Trip on purpose. The screen already says what netting at the end would do.
- **A Side payment nobody confirms stays until the Settlement starts.** No push reminds the receiver in the first build. At the start it is cancelled, and both see the notice. The money may have moved. Then the Settlement works the Balances out as if it had not, and the people sort out the difference in the Settlement. That is the same exposure as an unconfirmed Settlement transfer.
- **A confirmed Side payment can't be undone** (security agreed, Jira 12379). A receiver who confirms by mistake can't take it back, as a received Settlement transfer can't. The Balances then say the money arrived. The Settlement still comes out right.
- **A confirm saved in the same instant as the Settlement's start** can land just after it. No money error: the Settlement works out the same transfers from the records and shows its "worked out again" notice.
- **A `to_pay` Side payment locks the receiver's Side expense.** Either side may cancel it (section 2), so the lock can't be held by a sender who walks away.
- **A Side expense in any payment keeps its amount and split for good.** The receiver who mis-typed the amount, after a Side payment was confirmed, can't fix it. They record a correcting Side expense.
- **The Personal account gate has a second way to pass.** More code touches who may see a number. That is why the test list repeats ADR 0008's rules for this path.
- **`balance.ts` changes** by one additive input and one total. Every reader of a Balance sees confirmed Side payments with no change of its own.
- More code to own: two tables, six mutations, the second gate path, one Balance input, eight Change history actions, and a shared `onBehalfOf`.

## Rejected options

- **Reusing `settlement_transfers` and `settlement_sent`.** They hold only what the Settlement worked out. A Side payment exists earlier and must lock Side expenses.
- **Reusing `payments` or `advance_repayments`.** Both are Pool wallet money. A Side expense never touches the Pool wallet.
- **A list of Side expense IDs in one column.** It can't be locked by a unique row ID, so two payments could take the same bill.
- **"Reopen only the difference" for an edited Side expense** (security's other choice in rule 2). It needs a second Side payment for the difference, and a share that rises or falls under a confirmed amount. "Blocked" is simpler, and it is the designer's pick.
- **Netting during the Trip** (a transfer net of what the receiver owes the sender). The server would sum two directions and the sender's amount would no longer be only the ticked Side expenses. The end Settlement nets.
- **Writing the cancel of each unconfirmed Side payment at the Settlement start.** It could pass 100 operations on a big Trip, and a late "โอนแล้ว" could race the write. Working it out has neither.
- **A new Money holder or Trip creator right to confirm for a Member.** The receiver confirms, as in the Settlement. Only a Name-only receiver gets SUC-82's rule.
- **A refusal to make a Side payment when the receiver has no account.** The Settlement does not refuse. People pay in cash, and the receiver's confirm is the proof.
- **The Trip account for a Money holder who is a receiver.** It would send Side expense money into the Pool wallet's account, and the Balances would stop adding up to the Pool wallet.
- **A LINE push to the receiver.** The designer left it out of the first build, as SUC-82 did. It would also use the monthly quota.
- **An MCP tool.** Security, rule 7: this is a money path and stays app-only.
- **Locking only the sender's share.** One item would then lock a share while the amount or the split could still change under others'. The whole Side expense is simpler to state and to test.

## Open points

None. PM decided the draft's first two points the draft's way (Jira 12380): they are in section 1 and Consequences. Security answered the third: a confirmed Side payment is final (Jira 12379).

**Security's answer on the staged row (Jira 12379, point b):** the behaviour of a staged row that changed is **"not verified"**. The re-check, with its own staged update (section 2), is the backstop. After the schema step for the new tables, security tests it on live Appwrite: one row in a new, empty table, an update staged in a transaction, the row changed outside it, commit, and expect a 409. Then the row is deleted.

**Words the designer still owes** (the rule is decided): the cancel of a `to_pay` Side payment, for the sender and for the receiver; the Change history lines for `side_payment_created`, `side_payment_not_received`, `side_payment_cancelled` and `side_payments_cancelled`; the no-account line on the pay screen; the "ticked more than 49" line; the "too big, pay in more than one go" line (L2); and the cut-off wording "ยังไม่เริ่มเคลียร์เงิน".
