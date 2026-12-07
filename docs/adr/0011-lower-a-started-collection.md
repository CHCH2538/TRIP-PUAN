# Lowering a Collection's amount after collecting has started

Date: 2026-12-07. Status: **Accepted (security, with conditions C1–C8; owner approved 7 Dec 2026, Jira SUC-106)**. Security's review is in Jira SUC-106; the conditions are in section 10. Covers SUC-106.

- The owner approved the scope in a question dialog on 7 Dec, relayed by PM.
- It builds on SUC-11 / SUC-13 (Collections, Slips), SUC-24 (Balances), SUC-27 (Settlement) and SUC-105 (paying part of a Collection).
- The server side is built in SUC-106's first PR; the screens follow from the designer's spec.

The owner's case: R1 ฿4,000 and R2 ฿4,000, and Members have already paid. The Trip creator wants to reduce either round. The owner's words: "it will tell at the reconcile phase how much they need to transfer back to the respective user".

## Context

All facts are from main `e4c3b05` / `0145a33`.

**Amounts can never change today.**
- `updateCollection` (`src/server/data/collections.ts:461-494`) writes only `name` and `dueDate`.
- The edit sheet always shows "จำนวนเงินแก้ไม่ได้ เพราะเริ่มเก็บเงินรอบนี้แล้ว" (`edit-collection-sheet.tsx:112-115`). Nothing computes "started".
- The MCP `update_collection` tool says "Amounts can't be changed" (`src/server/mcp/tools.ts:559`).
- A Collection can be deleted only while it has no payments (`collections.ts:503`, `:537`).

**The data model.**
- `collections.amountSatang` is what each Member owes.
- One `collection_amounts` row per Member overrides it. `0` means exempt. A Left member gets a `0` row (`collections.ts:418-422`).
- What a Member owes is `owedSatangOf` (`collections.ts:129-133`), always read live.

**Standing is worked out live** (`memberStanding`, `src/domain/collections.ts:19-35`):
- `remaining = max(0, owed - paid)`, where `paid` counts confirmed, non-voided payments.
- A Member who has paid more stays `paid`, and the extra stays in their Balance (`src/domain/collections.ts:11-14`, `payments.ts:34-37`).
- `recordPayment` and `confirmSlip` store the full amount received (`payments.ts:278-280`, `slip-review.ts:61-66`).

**Balances never read a Collection's amount** (`src/domain/balance.ts:3-15`, `src/server/data/balance.ts:71`).
- A Balance counts confirmed payments into the Pool wallet, minus the Member's shares.
- The Settlement works transfers out of Balances and the wallet position (`src/domain/settlement.ts:42,54`).
- So money paid over a Collection's amount is already handed back in the Settlement today. **The owner's expectation holds with no Balance or Settlement change.**

**What else reads the amount live**:
- `payGate` (the S09 QR, and SUC-105's maximum);
- `sendingFacts` (Slip send);
- reminders (`src/server/line/reminders.ts:62-67`);
- Trip home progress (`collectionTotals`);
- the bot's replies (`money-replies.ts:185-191`);
- the MCP Collection reads.

**A Slip already sent keeps its amount.** It holds a waiting `payments` row with `amountSatang` = what remained at send time (`slips.ts:205-214`). On confirm, the Money holder types the amount received, which is stored in full (`slip-review.ts:83`).

**Gates.**
- `acceptsChanges` = not Closed and not archived.
- `acceptsSlips` = no Settlement row yet (`settlement.ts:166-168`).
- Collection writes check only `acceptsChanges`.

**No LINE push** is sent when a Collection is created, changed or deleted. Pushes count against a 300-a-month quota.

## Decision

### 1. Who: the Trip creator only
- Only the Trip creator can lower an amount. The Money holder cannot, even though both can edit a Collection's name and due date today.
- Why:
  - The owner named the Trip organizer.
  - Lowering what others owe is a decision about the plan. Taking money in is the Money holder's job, and keeping the two apart means the person who holds the money cannot quietly lower their own or a friend's share.
  - When the Trip creator is also the Money holder, they can of course do it.
- Gate: `creatorOfOpenTrip`. That means the Trip creator, an active Member (not Left), the Trip not Closed and not archived, **and no Settlement row yet** (`acceptsSlips`). After that, the screen says it can't be changed.
- An AI app (MCP) cannot lower amounts in v1. `update_collection` stays limited to name and due date.

### 2. Lower only, never raise
- The new amount must be strictly lower than the current one.
- Raising is refused on the server. To collect more, make a new Collection.
- Why: a raise would ask people for money they never agreed to, after they paid. A new Collection makes that visible and separate.

### 3. Two forms, one action

**a) For everyone.**
- `collections.amountSatang` goes from `old` to `new`, where `1 ≤ new < old`.
- Member override rows above `new` are lowered to `new`. Rows at or below `new`, including 0 = exempt, stay as they are.
- So nobody's amount owed goes up, and nobody who owed less than the new amount is affected.

**b) For one Member.**
- That Member's amount owed goes from `owed` to `new`, where `0 ≤ new < owed`, through their `collection_amounts` row (added, or updated).
- `0` makes them exempt, as today. Allowed for an active Member or a Left member.

**Shared rules.**
- One Server Action covers both forms.
- The request carries the amount the screen showed (`expectedSatang`). The server re-reads the live value and refuses with `amount_changed` if it differs, and the screen reloads. This stops two Trip creator tabs lowering from different starting points without noticing.
- Amounts are whole satang, 2 decimals at most, parsed on the server as SUC-105 does.

### 4. Until when
- Any time before the Settlement starts, and while the Trip is not Closed or archived.
- Once the Settlement starts, the transfers are worked out from the Balances and the amounts no longer matter. Allowing changes then would only confuse the Settlement screen.

### 5. Members who already paid more than the new amount
- Nothing is refunded during the Trip, and no payment row changes.
- The Member is `paid`. The Collection screen and their Balance show **"จ่ายเกิน ฿X · ได้คืนตอนเคลียร์เงิน"**: the extra is `paid − owed`. The designer owns the exact words and placement.
- The extra is already in their Balance (section "Context"), so the Settlement gives it back with no new code. The Balance screen line, "paid into the Pool wallet", is already correct.
- The Trip home progress (`collectionTotals`) follows the new amounts. A Collection can become fully paid by lowering.
- **No celebration** fires on lowering: `celebrationFor` runs only on a confirmed payment, and lowering is not a payment.

### 6. Members who have not paid, or paid part
- What they owe becomes `max(0, new − paid)`, read live. That covers:
  - the S09 QR and SUC-105's part-pay maximum (both use `payGate`);
  - the bot's replies;
  - reminders.
- No code change is needed there beyond tests that prove it.

### 7. Change history and the LINE group
- **Change history.** One `collection_updated` row per lowering, written in the **same transaction** as the amount write, and visible to every Member as today:
  - for everyone: field `amount`, with before and after, plus one field per override that was lowered;
  - for one Member: field `memberAmount`, with the Member's id, before and after.
- The Pool log labels it "แก้ไข" (edit), as now. The designer may want a clearer line, e.g. "ลดยอดรอบที่ 2 จาก ฿4,000 เป็น ฿3,000".
- **The LINE group is not told.** That matches every other Collection change today, and saves the 300-a-month push quota. Members see the change on the Trip home, the Collection screen and the Change history.
- If the owner wants a group notice later, it is a separate ticket that reuses the reminder card's rule: counts only, no names or amounts.

### 8. Races with Slips
- **A Slip waiting when the amount is lowered.**
  - Its waiting payment row keeps the amount at send time. That row is a claim, not a debt, so nothing is rewritten.
  - On confirm, the Money holder types the amount received, as today. It is stored in full, and any extra over the new amount becomes "paid more", returned in the Settlement.
  - The confirm screen's "what they owe" prefill reads the live amount owed, so it shows the new figure.
- **A QR already on a payer's screen** (the full amount, or a SUC-105 part amount made before the lowering).
  - If they pay the old amount anyway, it is recorded in full and the extra is returned in the Settlement. No money is lost.
  - A SUC-105 "ทำ QR ใหม่" after the lowering is checked against the new amount owed (`owed_changed`, then refresh).
- **Lowering while a Slip is being sent.** `sendingFacts` and the lowering each read the live amount. Whichever lands second sees the other. Both outcomes are correct, because the payment is stored as received.
- **Two lowerings at once.** The `expectedSatang` check in section 3 refuses the second. Appwrite transactions don't lock rows, so the window is the time between read and commit. The worst case is two valid lowerings applied one after the other, and both are in the Change history.

### 9. What does not change
- Balances, the Settlement, Pool wallet figures, payment rows and Slip rows.
- The schema: no new table or column. `collection_amounts` and the `collection_updated` history action already exist.
- Delete still needs zero payments.
- The MCP write tools.
- Side payments (ADR 0010).

## Consequences
- **The fix the owner asked for is small:** one gated server write, plus screen words. The money paths it touches only read the amount live, and that is already the case.
- **"Paid more" becomes a normal state** during the Trip, and the screens must explain it. Until the designer's words ship, a Member sees only `paid`.
- **The Trip creator gains power over what others owe.** It is downward only, every change is in the Change history, and the creator cannot lower after the Settlement starts.
- **The Money holder cannot lower amounts.** If owners ask for that, it is a later decision.

## Security's answers (accepted)
1. Trip creator only, and no MCP. No Money holder lowering in v1, not even their own amount.
2. `expectedSatang` is enough; no marker row. The new amount, every lowered override and the Change history row are written in ONE transaction. For one Member, `expectedSatang` is their live amount owed.
3. Lowering one Member to 0 after they paid is allowed. The extra is returned in the Settlement.

## 10. Build conditions (security, blocking for the build PR)
- **C1.** The Collection is checked to belong to `tripId`, and `memberId` to be a Member row of that Trip, on the server.
- **C2.** The full gate is re-checked on every call: Trip creator, not Left, `acceptsChanges`, no Settlement row.
- **C3.** Amounts are parsed on the server, as SUC-105 does. For everyone: `1 ≤ new < old`. For one Member: `0 ≤ new < owed`.
- **C4.** A rate limit per user, failing closed.
- **C5.** The MCP `update_collection` stays limited to name and due date, with a test that it rejects or ignores an amount.
- **C6.** No LINE push. Any later group notice keeps the rule: no names, no ฿ figures.
- **C7.** The Change history stores ids and satang only.
- **C8.** Tests:
  - refusals for the Money holder (not the creator), a Left creator, a Closed or archived Trip, and after the Settlement starts;
  - a Member or Collection from another Trip;
  - a raise, an equal amount, and a stale `expectedSatang`;
  - an override at 0 stays 0;
  - the payGate maximum follows the new amount;
  - no Balance changes before or after the lowering.

## GLOSSARY
- Add **Paid more**: a Member's confirmed payments for a Collection above what they owe. It stays in their Balance and is returned in the Settlement.
