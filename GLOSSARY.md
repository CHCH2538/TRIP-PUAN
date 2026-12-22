# Trip Puan (ทริปป่วน)

Shared money for group trips: collecting contributions before a trip, recording spending during it, and settling up afterwards.

## Language

**Trip**:
A dated group journey with its own members and its own money, which is collected for, spent, and finally settled. The only top-level unit; a person can belong to many.
_Avoid_: Group, event, project

**Pre-trip phase**:
The period of a Trip before its start date, when money is collected and the trip is planned.
_Avoid_: Planning stage, setup

**Trip phase**:
The period between a Trip's start and end dates, when the journey is actually happening.
_Avoid_: Active, live, on-trip

**Settling phase**:
The period after a Trip's end date until every member's balance is cleared.
_Avoid_: Post-trip, wrap-up

**Closed**:
The final state of a Trip, in which its records can no longer be changed.
The group link is the one thing a Closed Trip still lets go of: its Trip creator can unlink its LINE group so the group can link to the next Trip.
_Avoid_: Archived, locked, finished

**Archived Trip**:
A Trip its Trip creator has put away. It is read-only for every Member and the bot stays silent about it, until the Trip creator brings it back.
_Avoid_: Hidden, closed, deleted

**Itinerary**:
A Trip's day-by-day list of planned items, each with a time, a title and a note.
_Avoid_: Schedule, plan, agenda

## People

**Trip creator**:
The person who set up a Trip and controls who belongs to it.
_Avoid_: Owner, admin, organiser

**Member**:
A person who belongs to a Trip and shares in its money.
_Avoid_: Participant, user, friend

**Name-only Member**:
A Member added by name by the Trip creator, with no LINE account behind it (a child, or someone who won't sign in). A person joining by the Invite link can claim it, which keeps its payments.
_Avoid_: Guest, placeholder, dummy

**Invite link**:
The one active link per Trip that adds whoever opens it as a Member, with no approval step. The Trip creator can turn it off and make a new one.
_Avoid_: Join code, referral link

**Left member**:
A Member who dropped out after money was recorded for them; their payments and Balance remain part of the Trip.
_Avoid_: Removed, inactive, deleted

**Money holder**:
The one Member who operates a Trip's Trip account: Payments into the Pool wallet arrive there, and they pay Pool expenses and pay back Advances from it. The Trip creator holds the role until another Member accepts it.
_Avoid_: Treasurer, banker, cashier

## Money

**Pool wallet**:
The single record of a Trip's shared money: what was collected into the Money holder's account and what was spent from it. The app tracks this money and never holds it.
_Avoid_: Pool, kitty, fund

**No-pool Trip**:
A Trip that collects no money into a Pool wallet: Members log what they spend, and each bill is paid back or a Treat. The Trip creator picks it on Create trip, and can turn the pool on later. It has no Money holder, Collection or Shortfall.
_Avoid_: Free trip, solo trip, expense-only trip

**Pool log**:
The dated list of every movement of money into and out of the Pool wallet.
_Avoid_: Ledger, transactions, history

**Trip account**:
The receiving account stored on a Trip, where Payments into the Pool wallet are sent. The Money holder sets it, as a copy of their Personal account or as a separate account; from then on it belongs to the Trip and can only be replaced, never removed.
_Avoid_: Pool account, group account, the Money holder's PromptPay

**Personal account**:
A Member's own receiving account, where other Members pay them directly: Settlement transfers and Side expense bills.
_Avoid_: My PromptPay, wallet

**Receiving method**:
The kind of a Trip account or Personal account: PromptPay or bank account. An account has exactly one at a time.
_Avoid_: Payment method, payout method

**Change history**:
The read-only record of every create, edit and delete of a money record, with who made it, when, and the values before and after. Every Member of the Trip can see it.
_Avoid_: Audit log, activity, edit log

**Balance**:
A Member's running position in a Trip: what they paid in and paid on others' behalf, minus their share of costs. Positive means they are owed money, negative means they owe.
_Avoid_: Own wallet, credit, debt

**Settlement**:
The single set of transfers at the end of a Trip that brings every Member's Balance to zero, each one confirmed by the Member who receives it.
_Avoid_: Settle-up, payout, refund

**Collection**:
A request for every Member to pay a stated amount into the Pool wallet by a due date. A Trip can have several, and the amount can differ per Member.
_Avoid_: Round, fundraising, call for money

**Monthly plan** (also **Weekly plan**, SUC-111):
A set of Collections made together, one per month on the same day (or one every week), until a last date or until each Member reaches a target amount. Each round is its own Collection; the Trip creator can stop the plan, which removes the rounds ahead that have no Payment. Can be made on S07 or as a repeating round while creating a Trip.
_Avoid_: Subscription, recurring payment, instalments

**Payment**:
Money a Member sends into the Pool wallet against a Collection. It counts once it is confirmed, from a checked Slip or by the Money holder recording it.
_Avoid_: Contribution, deposit, top-up

**Paid more**:
A Member's confirmed Payments for a Collection above what they owe in it, for example after the Trip creator lowered the amount. It stays in their Balance and is returned in the Settlement.
_Avoid_: Overpayment, credit, refund

**Pool expense**:
A cost charged to the Pool wallet and shared by all Members or a chosen subset of them.
_Avoid_: Group expense, shared cost

**Advance**:
A Pool expense that a Member paid with their own money, which the Pool wallet owes back to them. One paid by the Money holder counts at once; one paid by another Member counts once the Money holder approves it.
_Avoid_: Out-of-pocket, reimbursement, claim

**Own-money cost**:
An Advance paid by the Money holder. It counts at once, with no approval, and every Member sees it.
_Avoid_: self-approved Advance, holder expense

**Take-back**:
The Money holder taking money out of the Pool wallet for their own-money costs. Money out, shown in the Pool log.
_Avoid_: withdrawal, refund, pay-back (a pay-back goes to another Member)

**Daily digest**:
The one LINE group message a day that says how many times money left the Pool wallet. Counts only.
_Avoid_: report, summary, alert

**Side expense**:
A cost one Member paid for a subset of Members that never touches the Pool wallet; the others owe that Member directly. Each Member's share can be paid to that Member during the Trip, as a Side payment, or is settled at the end.
_Avoid_: Private expense, personal expense, split

**Treat** (no-pool Trips, SUC-113):
A Side expense its payer does not want back. It counts as the payer's own spending, and Settlement skips it.
_Avoid_: Gift, free bill

**Hidden bill** (no-pool Trips, SUC-113):
A Side expense for its payer alone that others see only in part: the amount, and on a split Budget also whose it is. Its payer always sees all of it.
_Avoid_: Secret expense, private expense

**Budget** (no-pool Trips, SUC-113):
What a Trip means to spend: one number for the Trip, one split between the Members, or a private one each Member sets for themselves and only they see. Going over blocks nothing.
_Avoid_: Limit, target, cap

**Side payment**:
One transfer, during the Trip, from a Member to the Member who paid some Side expenses, covering the ones the sender chose. It counts once the receiver confirms.
_Avoid_: early settlement, partial settlement, reimbursement

**Shortfall**:
The amount by which spending from the Pool wallet exceeds what was collected, covered for the time being by the Money holder's own money.
_Avoid_: Overdraft, deficit, negative pool

**Receipt**:
A seller's proof of a purchase, attached to an expense as a photo.
_Avoid_: Bill, invoice, slip

**Slip**:
The image a Thai bank produces as proof of a transfer, carrying a QR code that identifies the transaction.
_Avoid_: Receipt, proof of payment
