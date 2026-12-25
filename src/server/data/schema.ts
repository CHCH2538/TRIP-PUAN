/**
 * The Appwrite database, as code. `scripts/setup-appwrite.mjs` creates whatever is missing, so a new
 * Appwrite project (e.g. one for Preview) gets the same tables.
 *
 * Every table has no permissions and row security off: browsers can neither read nor write rows.
 * All access goes through the server data layer with the API key, after a mutation's `authorize`.
 *
 * Plain data with no imports, so the setup script can load this file with Node's type stripping.
 */

export const DATABASE_ID = "tp";

export const TABLES = {
  trips: "trips",
  members: "members",
  poolWallets: "pool_wallets",
  invites: "invites",
  collections: "collections",
  collectionAmounts: "collection_amounts",
  payments: "payments",
  changeHistory: "change_history",
  groupLinks: "group_links",
  pushLog: "push_log",
  claims: "claims",
  slips: "slips",
  unlinkedNotices: "unlinked_notices",
  remindersSent: "reminders_sent",
  digestsSent: "digests_sent",
  celebrationsSent: "celebrations_sent",
  slipPicks: "slip_picks",
  loginRequests: "login_requests",
  pendingSignIns: "pending_sign_ins",
  freshSessions: "fresh_sessions",
  usedLiffTokens: "used_liff_tokens",
  poolExpenses: "pool_expenses",
  poolExpenseShares: "pool_expense_shares",
  expenseCategories: "expense_categories",
  advanceRepayments: "advance_repayments",
  sideExpenses: "side_expenses",
  sideExpenseShares: "side_expense_shares",
  deletedTrips: "deleted_trips",
  itineraryItems: "itinerary_items",
  accountPromptPay: "account_promptpay",
  settlements: "settlements",
  settlementTransfers: "settlement_transfers",
  settlementSent: "settlement_sent",
  sideExpensePayments: "side_expense_payments",
  sideExpensePaymentItems: "side_expense_payment_items",
  rateLimits: "rate_limits",
  claudeGrants: "claude_grants",
  oauthTokens: "oauth_tokens",
  oauthRequests: "oauth_requests",
} as const;

/**
 * Storage buckets. `slips` holds Slip images: no permissions and file security off, so no browser can
 * read or list them; only the server API key can (SUC-12). The image route decides who may see one.
 * Receipt photos (SUC-21) live in the same bucket, the same way: the Appwrite plan allows one bucket.
 * Every file ID is unique and only reached through its own row (a payment's Slip, an expense's
 * `receiptFileId`), so sharing the bucket lets no route serve the other kind. Every Member of the
 * expense's Trip may see its Receipt.
 */
export const BUCKETS = { slips: "slips", receipts: "slips" } as const;

/** Slips and Receipts are re-encoded on the server to a JPEG of at most 2000 px, so 3 MB is more than any needs. */
export const BUCKET_SPECS = [
  { id: BUCKETS.slips, name: "Slips", maximumFileSize: 3 * 1024 * 1024, allowedFileExtensions: ["jpg"] },
];

export type ColumnSpec =
  | { key: string; type: "varchar"; size: number; required: boolean; encrypt?: boolean }
  | { key: string; type: "integer"; required: boolean; min: number; max: number }
  | { key: string; type: "enum"; required: boolean; elements: string[] }
  | { key: string; type: "datetime"; required: boolean }
  | { key: string; type: "boolean"; required: boolean };

export type IndexSpec = { key: string; type: "key" | "unique"; columns: string[] };

export type TableSpec = { id: string; name: string; columns: ColumnSpec[]; indexes: IndexSpec[] };

/** Appwrite user IDs are LINE user IDs (33 characters); 36 leaves room for Appwrite's own IDs. */
const ID_SIZE = 36;

/**
 * The largest amount any money column holds: ฿10,000,000,000 in satang. Above 2^31, so Appwrite stores
 * these columns as 64-bit integers, and still far below Number.MAX_SAFE_INTEGER.
 */
export const MAX_SATANG = 1_000_000_000_000;

/** The highest Collection number. Numbers are never reused, so no Trip ever has more Collections than this. */
export const MAX_COLLECTION_NUMBER = 1000;

export const SCHEMA: TableSpec[] = [
  {
    id: TABLES.trips,
    name: "Trips",
    columns: [
      { key: "name", type: "varchar", size: 60, required: true },
      { key: "destination", type: "varchar", size: 60, required: true },
      // Calendar dates, YYYY-MM-DD, no time zone.
      { key: "startDate", type: "varchar", size: 10, required: true },
      { key: "endDate", type: "varchar", size: 10, required: true },
      { key: "code", type: "varchar", size: 3, required: true },
      // The look: one of the 36 themes (themeId) or a mixed colour (mixHue + mixTone).
      { key: "themeId", type: "varchar", size: 24, required: false },
      { key: "mixHue", type: "integer", required: false, min: 0, max: 359 },
      { key: "mixTone", type: "enum", required: false, elements: ["sod", "pastel", "khem"] },
      { key: "sticker", type: "varchar", size: 48, required: true },
      { key: "creatorUserId", type: "varchar", size: ID_SIZE, required: true },
      { key: "closedAt", type: "datetime", required: false },
      // SUC-46: put away by the Trip creator: read-only for every Member and the bot stays silent.
      // Beside the phase, not a phase: un-archiving clears it and the Trip is as it was.
      { key: "archivedAt", type: "datetime", required: false },
      // SUC-46: the Trip creator deleted it. Set first, in one write, so the Trip is gone for everyone at
      // once; the delete job then removes its rows and Slip files in batches and this row last.
      { key: "deletingAt", type: "datetime", required: false },
      // ---- SUC-113 (ADR 0014). Written only for a no-pool Trip. Empty moneyMode: a pool Trip, as before.
      // log: spending is logged and others pay back. treat: the payer treats, unless a bill says otherwise.
      { key: "moneyMode", type: "enum", required: false, elements: ["log", "treat"] },
      // Empty: no budget. trip: one number everyone sees. split: shared out per Member. private: each
      // Member sets their own (members.budgetSatang), which only they see.
      { key: "budgetType", type: "enum", required: false, elements: ["trip", "split", "private"] },
      { key: "budgetSatang", type: "integer", required: false, min: 1, max: MAX_SATANG },
      // ---- end SUC-113
    ],
    indexes: [
      // The daily cron finishes any delete that was cut off.
      { key: "deleting", type: "key", columns: ["deletingAt"] },
      // SUC-40: the Trips a person created in the last hour (at most 5 an hour).
      { key: "creator", type: "key", columns: ["creatorUserId"] },
    ],
  },
  {
    id: TABLES.members,
    name: "Members",
    columns: [
      { key: "tripId", type: "varchar", size: ID_SIZE, required: true },
      // The person's Appwrite user ID (their LINE user ID). Empty for name-only Members (SUC-9).
      // Never sent to the browser.
      { key: "userId", type: "varchar", size: ID_SIZE, required: false },
      { key: "name", type: "varchar", size: 80, required: true },
      // SUC-26: when the Trip creator marked this Member as a Left member (null: in the Trip). Their
      // payments and Balance stay; they are read-only and out of "everyone" and new Collections.
      { key: "leftAt", type: "datetime", required: false },
      // SUC-113: this Member's part of a split budget (empty: an equal share), or their own private budget
      // (empty: none). A private one is never in a shared read.
      { key: "budgetSatang", type: "integer", required: false, min: 0, max: MAX_SATANG },
    ],
    indexes: [
      { key: "trip_user", type: "unique", columns: ["tripId", "userId"] },
      { key: "user", type: "key", columns: ["userId"] },
    ],
  },
  {
    id: TABLES.poolWallets,
    name: "Pool wallets",
    columns: [
      { key: "tripId", type: "varchar", size: ID_SIZE, required: true },
      { key: "moneyHolderMemberId", type: "varchar", size: ID_SIZE, required: true },
      // Normalized digits: a Thai mobile number, a national ID, or a 15-digit e-Wallet ID read from the
      // holder's own QR (SUC-48). Never queried, never logged, masked in the UI. Encrypted in the app
      // (SUC-53, src/server/crypto/promptpay-cipher.ts): `v1:<iv>:<ciphertext+tag>`, at most 62
      // characters; older rows hold plain digits until scripts/encrypt-promptpay-ids.mjs converts them.
      // 128 leaves room for a later key version. Read and written only through promptpay-cipher.ts.
      { key: "promptPayId", type: "varchar", size: 128, required: true },
      // The Member the Trip creator asked to become Money holder (SUC-9). Empty when nobody is asked.
      // Only that Member can accept, with their own PromptPay ID.
      { key: "pendingHolderMemberId", type: "varchar", size: ID_SIZE, required: false },
      // When the current Money holder took over: written when the Trip is made and when a new holder
      // accepts. Empty on older rows, which means "since the Trip began". A Slip for a Collection made
      // before this time may have paid an earlier holder's QR, so it is flagged (SUC-13).
      { key: "holderSince", type: "datetime", required: false },
      // SUC-62: a replaced receiving account waits before payers are sent to it (receiving-account-delay.ts).
      // Only one waits at a time; a new one replaces it and restarts the wait. Sealed like promptPayId but
      // under its own column name, so it never opens as the account in use. Empty when nothing waits.
      { key: "pendingPromptPayId", type: "varchar", size: 128, required: false },
      // When the waiting account takes effect. Checked on every read of the account (getEffectiveReceivingAccount).
      { key: "pendingPromptPayEffectiveAt", type: "datetime", required: false },
      // The Money holder who asked for it (a Member ID). A new Money holder drops it.
      { key: "pendingPromptPayRequestedBy", type: "varchar", size: ID_SIZE, required: false },
      // ---- SUC-86 (ADR 0008): the Trip account's Receiving method. Additive; every column optional.
      // `promptPayId` stays required: it holds a fixed marker while the Trip account is a bank account
      // ("bank") or is not set yet ("not-set"), read in one place (receiving-account.ts).
      // Which method is in use. Null on a row saved before SUC-86 (PromptPay) and while none is set.
      { key: "receivingMethod", type: "enum", required: false, elements: ["promptpay", "bank"] },
      // As account_promptpay's: the bank code plain, the number and the name each encrypted under this
      // table's own column name.
      { key: "bankCode", type: "varchar", size: 3, required: false },
      { key: "bankAccountNumber", type: "varchar", size: 128, required: false },
      { key: "bankAccountName", type: "varchar", size: 512, required: false },
      // A replaced Trip account that is a bank account, waiting with pendingPromptPayEffectiveAt (SUC-62).
      // A waiting PromptPay ID stays in pendingPromptPayId. All null when nothing waits.
      { key: "pendingReceivingMethod", type: "enum", required: false, elements: ["promptpay", "bank"] },
      { key: "pendingBankCode", type: "varchar", size: 3, required: false },
      { key: "pendingBankAccountNumber", type: "varchar", size: 128, required: false },
      { key: "pendingBankAccountName", type: "varchar", size: 512, required: false },
      // ---- end SUC-86
    ],
    indexes: [{ key: "trip", type: "unique", columns: ["tripId"] }],
  },
  {
    id: TABLES.invites,
    name: "Invites",
    columns: [
      { key: "tripId", type: "varchar", size: ID_SIZE, required: true },
      // The invite link's bearer token: 192 random bits, base64url. Empty while the link is turned off.
      // Stored as is (not hashed) so the Trip creator can copy the current link at any time (S04).
      // Never logged, never sent to anyone but the Trip creator.
      { key: "token", type: "varchar", size: 32, required: false },
    ],
    indexes: [
      { key: "trip", type: "unique", columns: ["tripId"] },
      { key: "token", type: "unique", columns: ["token"] },
    ],
  },
  {
    id: TABLES.collections,
    name: "Collections",
    columns: [
      { key: "tripId", type: "varchar", size: ID_SIZE, required: true },
      // 1, 2, 3… in the order they were made; never reused. The default name is "เก็บเงินรอบที่ {number}".
      { key: "number", type: "integer", required: true, min: 1, max: MAX_COLLECTION_NUMBER },
      // A custom name from S07. Empty means the default name.
      { key: "name", type: "varchar", size: 60, required: false },
      // Calendar date, YYYY-MM-DD, no time zone.
      { key: "dueDate", type: "varchar", size: 10, required: true },
      // What each Member pays, unless collection_amounts has their own amount.
      { key: "amountSatang", type: "integer", required: true, min: 0, max: MAX_SATANG },
      // ---- SUC-89 origin (record-origin.ts). All empty: made in the app. Set once, when the row is
      // created through an AI app, and never changed: the app's host, the Member who added it, and the
      // add's retry key as a SHA-256 hash (unique, so a retried add stores one row).
      { key: "originHost", type: "varchar", size: 253, required: false },
      { key: "originMemberId", type: "varchar", size: ID_SIZE, required: false },
      { key: "originKey", type: "varchar", size: 64, required: false },
      // ---- end SUC-89
      // SUC-109 / ADR 0012: the monthly plan this Collection is one month of. Empty: a one-off Collection.
      // Set once, when the plan is made, and never changed. Every month of one plan has the same ID.
      { key: "planId", type: "varchar", size: ID_SIZE, required: false },
    ],
    indexes: [
      { key: "trip_number", type: "unique", columns: ["tripId", "number"] },
      // SUC-37: the daily reminder job finds the Collections due in 3 days and tomorrow.
      { key: "due", type: "key", columns: ["dueDate"] },
      { key: "origin_key", type: "unique", columns: ["originKey"] },
    ],
  },
  {
    id: TABLES.collectionAmounts,
    name: "Collection amounts",
    columns: [
      { key: "tripId", type: "varchar", size: ID_SIZE, required: true },
      { key: "collectionId", type: "varchar", size: ID_SIZE, required: true },
      { key: "memberId", type: "varchar", size: ID_SIZE, required: true },
      // This Member's own amount for the Collection, when it differs from the Collection's. 0 = exempt.
      { key: "amountSatang", type: "integer", required: true, min: 0, max: MAX_SATANG },
      // SUC-109 / ADR 0012: set only on a monthly plan month that leaving put at ฿0, to what the Member owed
      // before (their own amount, or the month's). Bringing them back puts it back and clears it. Empty: any
      // other row, so a ฿0 the Trip creator chose stays when a Member comes back.
      { key: "leftFromSatang", type: "integer", required: false, min: 0, max: MAX_SATANG },
    ],
    indexes: [
      { key: "collection_member", type: "unique", columns: ["collectionId", "memberId"] },
      // SUC-46: the delete job finds a Trip's rows by tripId.
      { key: "trip", type: "key", columns: ["tripId"] },
    ],
  },
  {
    id: TABLES.payments,
    name: "Payments",
    columns: [
      { key: "tripId", type: "varchar", size: ID_SIZE, required: true },
      // Empty: a confirmed Slip sent with no Collection open. It only adds to the Member's Balance.
      { key: "collectionId", type: "varchar", size: ID_SIZE, required: false },
      // Who paid: any Member, name-only Members included.
      { key: "memberId", type: "varchar", size: ID_SIZE, required: true },
      { key: "amountSatang", type: "integer", required: true, min: 1, max: MAX_SATANG },
      // waiting: a Slip sent, not confirmed yet (SUC-12/13). Only confirmed payments count.
      { key: "status", type: "enum", required: true, elements: ["waiting", "confirmed"] },
      // manual: recorded by the Trip creator or Money holder (S08 record). slip: a Slip (SUC-12).
      { key: "via", type: "enum", required: true, elements: ["manual", "slip"] },
      { key: "method", type: "enum", required: false, elements: ["transfer", "cash"] },
      // The Bangkok calendar day the money arrived, YYYY-MM-DD.
      { key: "receivedDate", type: "varchar", size: 10, required: true },
      { key: "note", type: "varchar", size: 200, required: false },
      // The Member who recorded or confirmed it. Every Member of the Trip sees who.
      { key: "recordedByMemberId", type: "varchar", size: ID_SIZE, required: false },
      { key: "confirmedAt", type: "datetime", required: false },
      // via slip: the Slip behind it. Unique, so one Slip backs at most one payment.
      { key: "slipId", type: "varchar", size: ID_SIZE, required: false },
      // SUC-56 M5: when the Money holder voided it, and who. A voided payment stays on record (the Pool
      // log shows it struck through) but counts nowhere (domain/payments.ts). Empty: it counts.
      { key: "voidedAt", type: "datetime", required: false },
      { key: "voidedByMemberId", type: "varchar", size: ID_SIZE, required: false },
    ],
    indexes: [
      { key: "slip", type: "unique", columns: ["slipId"] },
      { key: "collection", type: "key", columns: ["collectionId"] },
      { key: "trip_member", type: "key", columns: ["tripId", "memberId"] },
      { key: "trip_status", type: "key", columns: ["tripId", "status"] },
    ],
  },
  {
    id: TABLES.changeHistory,
    name: "Change history",
    columns: [
      { key: "tripId", type: "varchar", size: ID_SIZE, required: true },
      // The Member who made the change. When: the row's $createdAt.
      { key: "memberId", type: "varchar", size: ID_SIZE, required: true },
      // Their name when they made it, so the change still names them once they are removed. Null on
      // rows written before this column existed.
      { key: "memberName", type: "varchar", size: 80, required: false },
      {
        key: "action",
        type: "enum",
        required: true,
        elements: [
          "collection_created",
          "collection_updated",
          "collection_deleted",
          "payment_recorded",
          "payment_confirmed",
          "pool_expense_created",
          "pool_expense_updated",
          "pool_expense_deleted",
          "trip_archived",
          "trip_unarchived",
          "promptpay_set",
          "promptpay_changed",
          // SUC-22. targetId: the Advance (also for advance_repaid).
          "advance_recorded",
          "advance_updated",
          "advance_deleted",
          "advance_approved",
          "advance_rejected",
          "advance_repaid",
          "receipt_attached",
          "receipt_waived",
          "side_expense_created",
          "side_expense_updated",
          "side_expense_deleted",
          // SUC-26. targetId: the Member marked as a Left member, or brought back.
          "member_left",
          "member_brought_back",
          // SUC-27. targetId: the Trip (started, settled) or the settlement_transfers row (received).
          "settlement_started",
          "settlement_transfer_received",
          "settlement_settled",
          "trip_closed",
          // SUC-56 M5. targetId: the payment the Money holder voided. Reason optional.
          "payment_voided",
          // SUC-54. targetId: the Member who deleted their account. No fields, no reason.
          "account_deleted",
          // SUC-61. member_added/removed: targetId the Member (removed keeps their name in fields). Invite
          // links: targetId the Trip, never the token. slip_rejected: targetId the sender, never the Slip
          // (its ID is its image's file ID) nor the reason. settlement_transfer_sent: targetId the sent row.
          "member_added",
          "member_removed",
          "invite_link_created",
          "invite_link_turned_off",
          "slip_rejected",
          "settlement_transfer_sent",
          // SUC-61. Joined by the Invite link (new, a claim at once, or a claim approved later). targetId and
          // memberId: the joiner's Member row. Never the token, the invite or a LINE user ID.
          "member_joined",
          // SUC-62. A replaced receiving account waits 12 hours: asked (fields: masked before/after and
          // effectiveAt), or cancelled by the Money holder or the Trip creator (memberId: who cancelled).
          // targetId: the Trip. Masked values only. promptpay_changed is written when it takes effect.
          "promptpay_change_requested",
          "promptpay_change_cancelled",
          // SUC-82. received_on_behalf: targetId the settlement_transfers row, memberId who confirmed for a
          // Name-only receiver. sent_undone: targetId the settlement_sent row the payer took back.
          "settlement_transfer_received_on_behalf",
          "settlement_transfer_sent_undone",
          // SUC-79. The Trip creator changed the Trip's name, destination or dates. targetId: the Trip.
          // Fields: name, destination, or startDate and endDate, before and after.
          "trip_renamed",
          "trip_destination_changed",
          "trip_dates_changed",
          // SUC-89. An Itinerary item deleted through an AI app. targetId: the item, now gone. Fields:
          // date, time, title, note and mapUrl before.
          "itinerary_item_deleted",
          // SUC-89. An Itinerary item edited through an AI app. targetId: the item. Fields: itemTitle
          // before, then date, time, title and note, before and after, each only when it changed.
          "itinerary_item_edited",
          // SUC-86. A waiting Money holder request cancelled by the first money through the Pool wallet.
          // targetId and memberId: the asked Member. No fields.
          "holder_request_cancelled",
          // SUC-84. targetId: the own-money cost. Each row keeps a `payer` field (the payer's Member ID).
          "own_money_cost_added",
          "own_money_cost_edited",
          "own_money_cost_deleted",
          // SUC-84. targetId: the take-back's ID (the takeBackId of its advance_repayments rows). Fields:
          // the amount (memberId: the payer) and `covered`, the cost IDs it covered, oldest first.
          "pool_take_back",
          // SUC-85 (ADR 0010). targetId: the Side payment (side_payments_cancelled: the Trip). Fields:
          // amountSatang, itemCount, and the Members `sender` and `receiver` (each a memberId). Never a title.
          "side_payment_created",
          "side_payment_sent",
          "side_payment_sent_undone",
          "side_payment_not_received",
          "side_payment_confirmed",
          "side_payment_confirmed_on_behalf",
          "side_payment_cancelled",
          // The Settlement started with Side payments not confirmed: field `count` only.
          "side_payments_cancelled",
        ],
      },
      // The Collection, payment, Pool expense or Side expense that changed; the Trip itself for trip_archived/unarchived.
      { key: "targetId", type: "varchar", size: ID_SIZE, required: true },
      // JSON per-field changes: [{ field, before?, after?, memberId? }]. Money in satang, dates YYYY-MM-DD.
      { key: "fields", type: "varchar", size: 4000, required: false },
      // Why, when the person gave a reason (up to 200 characters).
      { key: "reason", type: "varchar", size: 200, required: false },
      // SUC-29: made through a Claude connection, on rows written before SUC-90. No longer written.
      { key: "via", type: "enum", required: false, elements: ["claude"] },
      // SUC-90: the host of the AI app the change was made through (its client ID's host: claude.ai,
      // chatgpt.com). Null: the app or the bot. Set only by withChangeSource; read by changeViaHost.
      { key: "viaHost", type: "varchar", size: 253, required: false },
      // SUC-54: set when the Member a row names (a member_removed row: the removed Member; any other row:
      // who made the change) is removed from the Trip while they have an account. A random ID kept as
      // an Appwrite label of theirs, never their user ID, so deleting the account finds the row and replaces the
      // name. Cleared then. Never read out to a page, Claude or an export (account-ref.ts).
      { key: "accountRef", type: "varchar", size: 32, required: false },
    ],
    indexes: [
      { key: "trip", type: "key", columns: ["tripId"] },
      { key: "accountRef", type: "key", columns: ["accountRef"] },
    ],
  },
  {
    // SUC-16: the LINE group chat a Trip is linked to, and the one-time code that links it. One row
    // per Trip; the unique indexes make one group chat link to one Trip and one Trip to one group chat.
    id: TABLES.groupLinks,
    name: "Group links",
    columns: [
      { key: "tripId", type: "varchar", size: ID_SIZE, required: true },
      // LINE group ID ("C" + 32 hex). Empty until linked, and again after unlinking. Never logged,
      // never sent to the browser.
      { key: "groupId", type: "varchar", size: ID_SIZE, required: false },
      // The one-time code (6 digits) the Trip creator types in the group. Empty once used.
      { key: "code", type: "varchar", size: 6, required: false },
      { key: "codeExpiresAt", type: "datetime", required: false },
    ],
    indexes: [
      { key: "trip", type: "unique", columns: ["tripId"] },
      { key: "group", type: "unique", columns: ["groupId"] },
      { key: "code", type: "unique", columns: ["code"] },
    ],
  },
  {
    // SUC-16: every push message the bot sends, so it stays within the free monthly quota.
    id: TABLES.pushLog,
    name: "Push log",
    columns: [
      // Bangkok calendar month, YYYY-MM.
      { key: "month", type: "varchar", size: 7, required: true },
      // How many people the push reached: LINE counts a push to a group once per person in it.
      { key: "recipientCount", type: "integer", required: true, min: 1, max: 100000 },
      // SUC-116: "payment-sent" and "countdown" are logged as "slip-confirmed" and "pool-digest" (push-log.ts).
      { key: "messageType", type: "enum", required: true, elements: ["reminder", "slip-confirmed", "slip-rejected", "celebration", "receiving-account", "pool-digest"] },
      // SUC-95: own-account (Personal account) 1:1 notices only: `<sha256 hex of the LINE user ID>:<Bangkok day
      // YYYY-MM-DD>`, to cap them at 5 a person a day and 20 a month (equal, and startsWith on `<sha256>:<YYYY-MM>`). No LINE ID is stored. Unset on every other row.
      { key: "ownAccountKey", type: "varchar", size: 80, required: false },
    ],
    indexes: [
      { key: "month", type: "key", columns: ["month"] },
      { key: "ownAccountKey", type: "key", columns: ["ownAccountKey"] },
    ],
  },
  {
    // A person claiming a Name-only Member as themselves (SUC-9). The unique memberId index makes the
    // claim atomic: whoever creates the row first has it. `pending` waits for the Trip creator's OK
    // (the Member already has money recorded); `done` means the Member is bound to the person.
    id: TABLES.claims,
    name: "Claims",
    columns: [
      { key: "tripId", type: "varchar", size: ID_SIZE, required: true },
      { key: "memberId", type: "varchar", size: ID_SIZE, required: true },
      // The claimant's Appwrite user ID (LINE user ID). Never sent to the browser.
      { key: "userId", type: "varchar", size: ID_SIZE, required: true },
      // The claimant's LINE display name, so the Trip creator knows who is asking.
      { key: "name", type: "varchar", size: 80, required: true },
      // pending: waits for the Trip creator. binding: being bound now. done: the Member is bound.
      { key: "status", type: "enum", required: true, elements: ["pending", "binding", "done"] },
    ],
    indexes: [
      { key: "member", type: "unique", columns: ["memberId"] },
      { key: "trip", type: "key", columns: ["tripId"] },
    ],
  },
  {
    // A Slip a Member sent (SUC-12, SUC-13). Its image is in the `slips` bucket under the same ID.
    // `draft`: the QR could not be read and the Member has not chosen to send it anyway; a draft older
    // than 24 hours is deleted with its image. Of the Slip's contents only `qrKey` is kept.
    id: TABLES.slips,
    name: "Slips",
    columns: [
      { key: "tripId", type: "varchar", size: ID_SIZE, required: true },
      // Empty: sent with no Collection open (the bot, SUC-17). Confirmed, it only adds to the Balance.
      { key: "collectionId", type: "varchar", size: ID_SIZE, required: false },
      // The Member who sent it.
      { key: "memberId", type: "varchar", size: ID_SIZE, required: true },
      { key: "status", type: "enum", required: true, elements: ["draft", "waiting", "confirmed", "rejected"] },
      // ok: the QR was read and not used before. unreadable: reuse could not be checked.
      { key: "qrStatus", type: "enum", required: true, elements: ["ok", "unreadable"] },
      // SHA-256 (hex) of the sending bank code and transaction reference in the QR. Unique across every
      // Trip, so one bank transfer backs one Slip, ever. Empty when the QR was unreadable.
      { key: "qrKey", type: "varchar", size: 64, required: false },
      // The Money holder when it was sent, read on the server. It is confirmed only while still holder.
      { key: "holderMemberId", type: "varchar", size: ID_SIZE, required: true },
      // The Money holder changed after the Collection was made, so the Member may have paid an earlier
      // holder's QR. Confirming it needs the holder to say they found the transfer in their bank app.
      { key: "holderChanged", type: "boolean", required: true },
      { key: "sentAt", type: "datetime", required: false },
      // The waiting payment made when it was sent: confirmed with it, deleted when it is rejected.
      { key: "paymentId", type: "varchar", size: ID_SIZE, required: false },
      // Who confirmed or rejected it, when, and why (rejected: 1–200 characters, shown to the Member).
      { key: "decidedByMemberId", type: "varchar", size: ID_SIZE, required: false },
      // Their name then, so a Slip still names who decided it after they leave the Trip.
      { key: "decidedByName", type: "varchar", size: 80, required: false },
      { key: "decidedAt", type: "datetime", required: false },
      { key: "rejectReason", type: "varchar", size: 200, required: false },
    ],
    indexes: [
      { key: "qr", type: "unique", columns: ["qrKey"] },
      { key: "trip_status", type: "key", columns: ["tripId", "status"] },
      { key: "collection_member", type: "key", columns: ["collectionId", "memberId"] },
      { key: "status", type: "key", columns: ["status"] },
    ],
  },
  {
    // SUC-18: when the bot last told a LINE group that it isn't linked to a Trip, so it says so at most
    // once a day and is otherwise silent there. Bot bookkeeping, not a link: a group_links row needs a
    // Trip, and holding an unlinked group's ID there would block linking it. The unique index makes one
    // notice per group atomic.
    id: TABLES.unlinkedNotices,
    name: "Unlinked notices",
    columns: [
      // LINE group ID ("C" + 32 hex). Never logged, never sent to the browser.
      { key: "groupId", type: "varchar", size: ID_SIZE, required: true },
      { key: "sentAt", type: "datetime", required: true },
    ],
    indexes: [{ key: "group", type: "unique", columns: ["groupId"] }],
  },
  {
    // SUC-37: every Collection reminder the daily job has handled, written BEFORE the push. The unique
    // index makes a rerun on the same day find its marker and send nothing, even two runs at once.
    id: TABLES.remindersSent,
    name: "Reminders sent",
    columns: [
      { key: "tripId", type: "varchar", size: ID_SIZE, required: true },
      { key: "collectionId", type: "varchar", size: ID_SIZE, required: true },
      // Which of the two reminders: 3 days before the due date, or the day before.
      { key: "kind", type: "enum", required: true, elements: ["3-days", "1-day"] },
      // The Bangkok calendar day it was handled, YYYY-MM-DD.
      { key: "date", type: "varchar", size: 10, required: true },
      // Empty while the push is under way. quota: skipped, the month's push quota would be passed.
      { key: "result", type: "enum", required: false, elements: ["sent", "quota", "no-group", "failed", "type-off"] },
    ],
    indexes: [
      { key: "collection_kind_date", type: "unique", columns: ["collectionId", "kind", "date"] },
      { key: "trip", type: "key", columns: ["tripId"] },
    ],
  },
  {
    // SUC-84 (ADR 0009 sections 7 and 9): the daily Pool digest of a Trip, written BEFORE the push. The
    // unique index on Trip and Bangkok day makes a rerun, or two runs at once, find the row and send
    // nothing. Counts only: no name, no amount, no group ID.
    id: TABLES.digestsSent,
    name: "Digests sent",
    columns: [
      { key: "tripId", type: "varchar", size: ID_SIZE, required: true },
      // The Bangkok day whose 20:00 to 20:00 window it covers, YYYY-MM-DD.
      { key: "date", type: "varchar", size: 10, required: true },
      // Outflows in the window, by kind: Pool expenses paid from the Pool, pay-backs, take-backs.
      { key: "expenseCount", type: "integer", required: true, min: 0, max: 100000 },
      { key: "payBackCount", type: "integer", required: true, min: 0, max: 100000 },
      { key: "takeBackCount", type: "integer", required: true, min: 0, max: 100000 },
      // Empty while the push is under way. quota: skipped, the month had used its 200 for digests.
      { key: "result", type: "enum", required: false, elements: ["sent", "quota", "no-group", "failed", "type-off"] },
    ],
    indexes: [
      { key: "trip_date", type: "unique", columns: ["tripId", "date"] },
    ],
  },
  {
    // SUC-45: every celebration card, written BEFORE the push. The row ID is fixed ("<collectionId>-paid",
    // "<tripId>-all-paid"), so a second write is a 409: at most one card per Collection and one all-paid
    // card per Trip, even for two confirmations at once.
    id: TABLES.celebrationsSent,
    name: "Celebrations sent",
    columns: [
      { key: "tripId", type: "varchar", size: ID_SIZE, required: true },
      // Empty for the all-paid card.
      { key: "collectionId", type: "varchar", size: ID_SIZE, required: false },
      { key: "kind", type: "enum", required: true, elements: ["collection", "all"] },
      // The confirmed payment that earned it: its confirmation screen offers the share when the push didn't go.
      { key: "paymentId", type: "varchar", size: ID_SIZE, required: true },
      // Empty while the push is under way.
      { key: "result", type: "enum", required: false, elements: ["sent", "quota", "no-group", "failed", "type-off"] },
    ],
    indexes: [
      { key: "payment", type: "key", columns: ["paymentId"] },
      { key: "trip", type: "key", columns: ["tripId"] },
    ],
  },
  {
    // SUC-17: a Slip image sent to the bot while the sender owes more than one open Collection, kept
    // until they tap which one it pays. Not a Slip yet: the tap sends it through receiveSlip. Its
    // cleaned image is in the `slips` bucket under this row's ID, and the postback carries only that
    // ID. The unique memberId index allows one per Member (a Member row is one person in one Trip), so
    // a second image while one waits re-asks. Deleted with its image when tapped, or after 24 hours.
    id: TABLES.slipPicks,
    name: "Slip picks",
    columns: [
      { key: "tripId", type: "varchar", size: ID_SIZE, required: true },
      // The Member who sent the image: the only one whose tap counts.
      { key: "memberId", type: "varchar", size: ID_SIZE, required: true },
    ],
    indexes: [
      { key: "member", type: "unique", columns: ["memberId"] },
      { key: "trip", type: "key", columns: ["tripId"] },
    ],
  },
  {
    // A web sign-in attempt between /auth/line/start and /callback (sign-ins.ts). The row ID is a hash
    // of the OAuth state, never the state itself. One use, 10 minutes; the daily cron deletes old ones.
    id: TABLES.loginRequests,
    name: "Login requests",
    columns: [
      { key: "nonce", type: "varchar", size: 64, required: true },
      { key: "codeVerifier", type: "varchar", size: 128, required: true },
      { key: "returnTo", type: "varchar", size: 1024, required: true },
      // SUC-59: /start was asked for a fresh sign-in. Set by /start only, never read from the callback.
      { key: "forceLogin", type: "boolean", required: false },
      // SUC-62: which fresh try (one tap: no prompt=login; the password route: prompt=login), and the user
      // ID of the signed-in session that asked: the ID token's `sub` must equal it (ADR 0006).
      { key: "freshTry", type: "enum", required: false, elements: ["one-tap", "password-route"] },
      { key: "freshUserId", type: "varchar", size: ID_SIZE, required: false },
    ],
    indexes: [],
  },
  {
    // A verified LINE profile whose callback came back without the /start cookie, waiting for the
    // person to confirm "continue as <name>" (sign-ins.ts). One use, 5 minutes.
    id: TABLES.pendingSignIns,
    name: "Pending sign-ins",
    columns: [
      { key: "lineUserId", type: "varchar", size: 64, required: true },
      { key: "displayName", type: "varchar", size: 200, required: true },
      { key: "pictureUrl", type: "varchar", size: 1024, required: false },
      { key: "returnTo", type: "varchar", size: 1024, required: true },
      // SUC-59: the verified login was forced and strong (amr pwd, lineqr or mfa), so its session is fresh.
      { key: "freshLogin", type: "boolean", required: false },
    ],
    indexes: [],
  },
  {
    // SUC-59: a web session opened by a forced LINE login with a strong sign-in method (fresh-sign-in.ts).
    // The row ID is a hash of the Appwrite session ID, never the ID itself. 10 minutes; the daily cron
    // deletes old ones.
    id: TABLES.freshSessions,
    name: "Fresh sessions",
    columns: [{ key: "userId", type: "varchar", size: ID_SIZE, required: true }],
    indexes: [],
  },
  {
    // SUC-44 (ADR 0005): a LIFF ID token that already opened a session, so it can't open another. The
    // row ID is the first 32 hex characters of sha256(header.payload), never the token itself (the
    // signature is left out: it can be re-encoded and still verify). Kept until the
    // token's own expiry (`expiresAt`, its `exp`); the daily cron deletes it after that.
    id: TABLES.usedLiffTokens,
    name: "Used LIFF tokens",
    columns: [{ key: "expiresAt", type: "datetime", required: true }],
    indexes: [{ key: "expires", type: "key", columns: ["expiresAt"] }],
  },
  {
    // SUC-20: a cost paid from the Pool wallet. Who shares it is in pool_expense_shares, one row per
    // Member, computed on the server with splitEqually when it is saved. A deleted expense's row is
    // gone; the Change history keeps what it was.
    id: TABLES.poolExpenses,
    name: "Pool expenses",
    columns: [
      { key: "tripId", type: "varchar", size: ID_SIZE, required: true },
      { key: "title", type: "varchar", size: 80, required: true },
      { key: "amountSatang", type: "integer", required: true, min: 1, max: MAX_SATANG },
      // The Bangkok calendar day it was spent, YYYY-MM-DD.
      { key: "spentOn", type: "varchar", size: 10, required: true },
      // One of the six default keys (food, drinks, stay, transport, activities, other) or the ID of an
      // expense_categories row of the same Trip.
      { key: "categoryId", type: "varchar", size: ID_SIZE, required: true },
      { key: "note", type: "varchar", size: 200, required: false },
      // The Trip creator or Money holder who recorded it. Every Member of the Trip sees who.
      { key: "recordedByMemberId", type: "varchar", size: ID_SIZE, required: true },
      // ---- SUC-22 Advances (advances.ts). All empty on a Pool expense paid from the Pool wallet.
      // The Member who paid with their own money: set means the row is an Advance, never money out of
      // the Pool wallet. They also recorded it.
      { key: "paidByMemberId", type: "varchar", size: ID_SIZE, required: false },
      // Only an approved Advance counts. The Trip creator or Money holder (never the payer) decides.
      { key: "advanceStatus", type: "enum", required: false, elements: ["pending", "approved", "rejected"] },
      // Who approved or rejected it, their name then, when, and why (rejected: 1–200 characters).
      { key: "decidedByMemberId", type: "varchar", size: ID_SIZE, required: false },
      { key: "decidedByName", type: "varchar", size: 80, required: false },
      { key: "decidedAt", type: "datetime", required: false },
      { key: "rejectReason", type: "varchar", size: 200, required: false },
      // SUC-84 (ADR 0009 section 1): true on an own-money cost, an Advance the Money holder paid. It is
      // saved approved, with no decision values, and counts at once. Only recordOwnMoneyCost sets it.
      // Empty: not one.
      { key: "ownMoney", type: "boolean", required: false },
      // ---- end SUC-22
      // SUC-21 Receipts. The Receipt photo: a file in the private `receipts` bucket. Empty: none yet.
      { key: "receiptFileId", type: "varchar", size: ID_SIZE, required: false },
      // The Trip creator or Money holder who waived the Receipt, their name then (so it still names
      // them after they leave), and when. Empty: not waived. With neither a Receipt nor a waiver the
      // expense is incomplete.
      { key: "receiptWaivedByMemberId", type: "varchar", size: ID_SIZE, required: false },
      { key: "receiptWaivedByName", type: "varchar", size: 80, required: false },
      { key: "receiptWaivedAt", type: "datetime", required: false },
      // ---- SUC-89 origin (record-origin.ts). All empty: made in the app. Set once, when the row is
      // created through an AI app, and never changed: the app's host, the Member who added it, and the
      // add's retry key as a SHA-256 hash (unique, so a retried add stores one row).
      { key: "originHost", type: "varchar", size: 253, required: false },
      { key: "originMemberId", type: "varchar", size: ID_SIZE, required: false },
      { key: "originKey", type: "varchar", size: 64, required: false },
      // ---- end SUC-89
    ],
    indexes: [
      { key: "trip", type: "key", columns: ["tripId"] },
      { key: "origin_key", type: "unique", columns: ["originKey"] },
    ],
  },
  {
    // SUC-20: one Member's share of a Pool expense. "Everyone" means the Members when it is saved:
    // their IDs are stored, so a Member who joins later never owes for it.
    id: TABLES.poolExpenseShares,
    name: "Pool expense shares",
    columns: [
      { key: "tripId", type: "varchar", size: ID_SIZE, required: true },
      { key: "expenseId", type: "varchar", size: ID_SIZE, required: true },
      { key: "memberId", type: "varchar", size: ID_SIZE, required: true },
      // 0 when the total is smaller than the number of Members (1 satang across 3).
      { key: "amountSatang", type: "integer", required: true, min: 0, max: MAX_SATANG },
    ],
    indexes: [
      { key: "expense_member", type: "unique", columns: ["expenseId", "memberId"] },
      { key: "trip_member", type: "key", columns: ["tripId", "memberId"] },
    ],
  },
  {
    // SUC-20: a category the Trip creator added. The six defaults are not rows: their IDs are their keys
    // and their names come from strings. `nameKey` (NFC, trimmed, lower case) makes a name unique per Trip.
    id: TABLES.expenseCategories,
    name: "Expense categories",
    columns: [
      { key: "tripId", type: "varchar", size: ID_SIZE, required: true },
      { key: "name", type: "varchar", size: 40, required: true },
      { key: "nameKey", type: "varchar", size: 80, required: true },
    ],
    indexes: [{ key: "trip_name", type: "unique", columns: ["tripId", "nameKey"] }],
  },
  {
    // SUC-22: the Money holder paying an approved Advance back before the Settlement. Money out of the
    // Pool wallet, shown in the Pool log. Never more than the Advance still owed.
    id: TABLES.advanceRepayments,
    name: "Advance repayments",
    columns: [
      { key: "tripId", type: "varchar", size: ID_SIZE, required: true },
      // The Advance (a pool_expenses row) this pays back.
      { key: "expenseId", type: "varchar", size: ID_SIZE, required: true },
      // Who was paid back: the Advance's payer, kept so Balances read it without the Advance.
      { key: "memberId", type: "varchar", size: ID_SIZE, required: true },
      { key: "amountSatang", type: "integer", required: true, min: 1, max: MAX_SATANG },
      // The Bangkok calendar day the money went out, YYYY-MM-DD.
      { key: "paidOn", type: "varchar", size: 10, required: true },
      // The Money holder who recorded it.
      { key: "recordedByMemberId", type: "varchar", size: ID_SIZE, required: true },
      // Added after the table (additive, so optional live): how the money went out, and a note of up to
      // 200 characters. Every write sets `method`; rows from before it have neither.
      { key: "method", type: "enum", required: false, elements: ["transfer", "cash"] },
      { key: "note", type: "varchar", size: 200, required: false },
      // SUC-84 (additive, optional): set on the rows of one take-back by the Money holder (ADR 0009 section 4);
      // the rows of one take-back share it. Empty: an ordinary pay-back of another Member's Advance.
      { key: "takeBackId", type: "varchar", size: ID_SIZE, required: false },
    ],
    indexes: [
      { key: "trip", type: "key", columns: ["tripId"] },
      { key: "expense", type: "key", columns: ["expenseId"] },
    ],
  },
  {
    // SUC-23: a cost one Member paid for a subset of Members. It never touches the Pool wallet: it is
    // not in the Pool log and only moves the Balances of the Members involved. Who shares it is in
    // side_expense_shares, computed on the server with splitEqually. A deleted one's row is gone; the
    // Change history keeps what it was.
    id: TABLES.sideExpenses,
    name: "Side expenses",
    columns: [
      { key: "tripId", type: "varchar", size: ID_SIZE, required: true },
      { key: "amountSatang", type: "integer", required: true, min: 1, max: MAX_SATANG },
      // The Bangkok calendar day it was spent, YYYY-MM-DD.
      { key: "spentOn", type: "varchar", size: 10, required: true },
      // One of the six default keys or the ID of an expense_categories row of the same Trip.
      { key: "categoryId", type: "varchar", size: ID_SIZE, required: true },
      { key: "note", type: "varchar", size: 200, required: false },
      // The Member who recorded it, who is also who paid. Only they may edit or delete it.
      { key: "paidByMemberId", type: "varchar", size: ID_SIZE, required: true },
      // Added after the table (additive, so optional live); every write requires it, 1 to 80 characters.
      { key: "title", type: "varchar", size: 80, required: false },
      // ---- SUC-89 origin (record-origin.ts). All empty: made in the app. Set once, when the row is
      // created through an AI app, and never changed: the app's host, the Member who added it, and the
      // add's retry key as a SHA-256 hash (unique, so a retried add stores one row).
      { key: "originHost", type: "varchar", size: 253, required: false },
      { key: "originMemberId", type: "varchar", size: ID_SIZE, required: false },
      { key: "originKey", type: "varchar", size: 64, required: false },
      // ---- end SUC-89
      // SUC-113, on a no-pool Trip only. Empty: the others pay back, as before. treat: nobody does.
      // hidden_*: a bill for the payer alone that others see in part (side-expense-visibility.ts):
      // hidden_amount shows only the amount, hidden_item also whose it is. The server picks which.
      { key: "kind", type: "enum", required: false, elements: ["treat", "hidden_amount", "hidden_item"] },
    ],
    indexes: [
      { key: "trip", type: "key", columns: ["tripId"] },
      { key: "origin_key", type: "unique", columns: ["originKey"] },
    ],
  },
  {
    // SUC-23: one Member's share of a Side expense. "Everyone" means the Members when it is saved.
    id: TABLES.sideExpenseShares,
    name: "Side expense shares",
    columns: [
      { key: "tripId", type: "varchar", size: ID_SIZE, required: true },
      { key: "sideExpenseId", type: "varchar", size: ID_SIZE, required: true },
      { key: "memberId", type: "varchar", size: ID_SIZE, required: true },
      // 0 when the total is smaller than the number of Members (1 satang across 3).
      { key: "amountSatang", type: "integer", required: true, min: 0, max: MAX_SATANG },
    ],
    indexes: [
      { key: "trip", type: "key", columns: ["tripId"] },
      { key: "side_expense_member", type: "unique", columns: ["sideExpenseId", "memberId"] },
    ],
  },
  {
    // SUC-46: a deleted Trip's tombstone, so an old link shows "this Trip was deleted" instead of an
    // error. The row ID is the Trip's ID; nothing else of the Trip is kept (no name, Members or money).
    id: TABLES.deletedTrips,
    name: "Deleted trips",
    columns: [{ key: "deletedAt", type: "datetime", required: true }],
    indexes: [],
  },
  {
    // SUC-19: one item of a Trip's Itinerary. Only the Trip creator adds, edits, moves or deletes one;
    // every Member reads them. A deleted item's row is gone: the Itinerary has no Change history.
    id: TABLES.itineraryItems,
    name: "Itinerary items",
    columns: [
      { key: "tripId", type: "varchar", size: ID_SIZE, required: true },
      // A calendar day of the Trip, YYYY-MM-DD. It may fall outside the Trip after its dates change.
      { key: "date", type: "varchar", size: 10, required: true },
      // HH:MM, 24-hour. Empty: no time.
      { key: "time", type: "varchar", size: 5, required: false },
      { key: "title", type: "varchar", size: 80, required: true },
      { key: "note", type: "varchar", size: 300, required: false },
      // An http(s) link, checked on the server. Empty: no link.
      { key: "mapUrl", type: "varchar", size: 2000, required: false },
      // The saved order, across the whole Trip: a new item goes last; a move swaps two items' positions.
      { key: "position", type: "integer", required: true, min: 0, max: 1_000_000_000 },
    ],
    indexes: [{ key: "trip", type: "key", columns: ["tripId"] }],
  },
  {
    // SUC-38: a person's own PromptPay, for Settlement transfers to them. One per account (their LINE
    // user ID), reused across Trips, so it is not Trip data and the Trip delete job leaves it.
    // The person removes the number themselves: it is blanked (null) and the row kept with only userId
    // and changedAt, so a number added later counts as a change (SUC-48's notice); every read takes a
    // row without a number as none set. PDPA: an account delete (when it exists) must delete the row.
    // Only Members who owe this person in a Trip's Settling phase ever get it, inside a QR.
    id: TABLES.accountPromptPay,
    name: "Account PromptPay",
    columns: [
      { key: "userId", type: "varchar", size: ID_SIZE, required: true },
      // Normalized digits only, as pool_wallets.promptPayId: a Thai mobile number, a national ID, or a
      // 15-digit e-Wallet ID read from the person's own QR. No QR image, bank or account name.
      // Never queried, never logged, masked in the UI. Encrypted in the app as pool_wallets.promptPayId
      // (SUC-53), with this column's own name bound in. Null once removed (removeMyPersonalAccount).
      { key: "promptPayId", type: "varchar", size: 128, required: false },
      // SUC-48: when the person last changed the number (not a first save; a number added after a removed
      // one is a change), so whoever owes them sees it for 7 days. Read only through
      // getPayeeAccountChangedFor's gate.
      { key: "changedAt", type: "datetime", required: false },
      // ---- SUC-87 (ADR 0008): the Personal account's Receiving method. Additive; every column optional.
      // Which method is in use. Null on a row saved before SUC-87: PromptPay when promptPayId is set.
      { key: "receivingMethod", type: "enum", required: false, elements: ["promptpay", "bank"] },
      // The bank, by Bank of Thailand code (domain/bank-account.ts BANK_CODES): 3 digits, not secret, plain.
      { key: "bankCode", type: "varchar", size: 3, required: false },
      // The account number: 10 to 15 digits, encrypted as promptPayId is, with this column's own name
      // bound in. An encrypted 15-digit value is 62 characters; 128 as promptPayId, room for a later key.
      { key: "bankAccountNumber", type: "varchar", size: 128, required: false },
      // The account name: at most 100 characters of at most 3 bytes each, encrypted under this column's
      // own name. Encrypted, at most 442 characters (SEALED_TEXT_MAX_LENGTH); 512 leaves room.
      { key: "bankAccountName", type: "varchar", size: 512, required: false },
      // A replaced Receiving method waiting to take effect (the Personal account wait,
      // receiving-account-delay.ts). All null when nothing waits. Each encrypted value under its own
      // column name, so a waiting value never opens as the one payers are shown.
      { key: "pendingReceivingMethod", type: "enum", required: false, elements: ["promptpay", "bank"] },
      { key: "pendingPromptPayId", type: "varchar", size: 128, required: false },
      { key: "pendingBankCode", type: "varchar", size: 3, required: false },
      { key: "pendingBankAccountNumber", type: "varchar", size: 128, required: false },
      { key: "pendingBankAccountName", type: "varchar", size: 512, required: false },
      { key: "pendingEffectiveAt", type: "datetime", required: false },
      // ---- end SUC-87
    ],
    indexes: [{ key: "user", type: "unique", columns: ["userId"] }],
  },
  {
    // SUC-27: a Trip's Settlement, once the Trip creator or Money holder starts it in the Settling phase.
    // One per Trip: the row ID is the Trip's ID, so a second start can only collide (409).
    id: TABLES.settlements,
    name: "Settlements",
    columns: [
      { key: "tripId", type: "varchar", size: ID_SIZE, required: true },
      { key: "startedAt", type: "datetime", required: true },
      { key: "startedByMemberId", type: "varchar", size: ID_SIZE, required: true },
      // When the last transfer was marked received. A record changed afterwards can open new transfers;
      // the next last one writes it again.
      { key: "settledAt", type: "datetime", required: false },
    ],
    indexes: [{ key: "trip", type: "unique", columns: ["tripId"] }],
  },
  {
    // SUC-27: a Settlement transfer its receiver marked received. Only completed ones are stored: the
    // rest are always worked out again from the records (domain/settlement.ts). The row ID is fixed by
    // the Trip, the two Members and how many transfers between them were received before, so a double tap
    // collides, while a pair a later record change opens again can be received again.
    id: TABLES.settlementTransfers,
    name: "Settlement transfers",
    columns: [
      { key: "tripId", type: "varchar", size: ID_SIZE, required: true },
      { key: "fromMemberId", type: "varchar", size: ID_SIZE, required: true },
      { key: "toMemberId", type: "varchar", size: ID_SIZE, required: true },
      { key: "amountSatang", type: "integer", required: true, min: 1, max: MAX_SATANG },
      { key: "receivedAt", type: "datetime", required: true },
      // Always the receiver (toMemberId): only they may mark it.
      { key: "receivedByMemberId", type: "varchar", size: ID_SIZE, required: true },
    ],
    indexes: [{ key: "trip", type: "key", columns: ["tripId"] }],
  },
  {
    // SUC-27: the payer's "โอนแล้ว", a heads-up the receiver sees in the app. It completes nothing and
    // moves no money. Its row ID is the one the transfer gets when received, so a double tap collides;
    // it counts only while the transfer's amount is still `amountSatang` (a record change ends it).
    id: TABLES.settlementSent,
    name: "Settlement sent",
    columns: [
      { key: "tripId", type: "varchar", size: ID_SIZE, required: true },
      { key: "fromMemberId", type: "varchar", size: ID_SIZE, required: true },
      { key: "toMemberId", type: "varchar", size: ID_SIZE, required: true },
      { key: "amountSatang", type: "integer", required: true, min: 1, max: MAX_SATANG },
      { key: "sentAt", type: "datetime", required: true },
    ],
    indexes: [{ key: "trip", type: "key", columns: ["tripId"] }],
  },
  {
    // SUC-85 (ADR 0010): a Side payment, one transfer during the Trip from the sender (fromMemberId) to the
    // Member who paid the Side expenses it covers (toMemberId). The total is worked out on the server from
    // the sender's share rows and kept here, so the QR, the receiver's sheet and the Balances read one number.
    // Only `confirmed` moves a Balance. `step` is how many moves it has had: every move writes a Change
    // history row with a fixed ID from it, so two moves at once collide (409).
    id: TABLES.sideExpensePayments,
    name: "Side expense payments",
    columns: [
      { key: "tripId", type: "varchar", size: ID_SIZE, required: true },
      { key: "fromMemberId", type: "varchar", size: ID_SIZE, required: true },
      { key: "toMemberId", type: "varchar", size: ID_SIZE, required: true },
      { key: "amountSatang", type: "integer", required: true, min: 1, max: MAX_SATANG },
      { key: "itemCount", type: "integer", required: true, min: 1, max: 49 },
      { key: "status", type: "enum", required: true, elements: ["to_pay", "sent", "confirmed", "cancelled"] },
      { key: "step", type: "integer", required: true, min: 0, max: 1_000_000 },
      { key: "sentAt", type: "datetime", required: false },
      { key: "notReceivedAt", type: "datetime", required: false },
      { key: "confirmedAt", type: "datetime", required: false },
      // The receiver, or who confirmed for a Name-only receiver.
      { key: "confirmedByMemberId", type: "varchar", size: ID_SIZE, required: false },
    ],
    indexes: [{ key: "trip", type: "key", columns: ["tripId"] }],
  },
  {
    // SUC-85 (ADR 0010): one Side expense in a Side payment, with the sender's share of it. THE LOCK: the
    // row ID is a fixed hash of the Side expense and the sender, so a second Side payment for the same two
    // writes the same ID and gets a 409. A cancelled Side payment deletes its items.
    id: TABLES.sideExpensePaymentItems,
    name: "Side expense payment items",
    columns: [
      { key: "tripId", type: "varchar", size: ID_SIZE, required: true },
      { key: "paymentId", type: "varchar", size: ID_SIZE, required: true },
      { key: "sideExpenseId", type: "varchar", size: ID_SIZE, required: true },
      { key: "fromMemberId", type: "varchar", size: ID_SIZE, required: true },
      { key: "amountSatang", type: "integer", required: true, min: 1, max: MAX_SATANG },
    ],
    indexes: [
      { key: "trip", type: "key", columns: ["tripId"] },
      { key: "payment", type: "key", columns: ["paymentId"] },
      { key: "side_expense", type: "key", columns: ["sideExpenseId"] },
    ],
  },
  {
    // SUC-52: one fixed-window counter per person, scope and minute (src/server/limits). The row ID is a
    // hash of the three, so no LINE user ID is stored; the count goes up by Appwrite's atomic increment.
    // The daily cron deletes rows more than an hour old ($createdAt).
    id: TABLES.rateLimits,
    name: "Rate limits",
    columns: [
      { key: "scope", type: "varchar", size: 32, required: true },
      { key: "count", type: "integer", required: true, min: 0, max: 1_000_000 },
    ],
    indexes: [],
  },
  {
    // SUC-29: one Claude connection, made when the person presses Allow (src/server/oauth). It is live
    // once its code is exchanged (lastUsedAt set) and while its refresh token can still be used (30 days
    // after lastUsedAt). Disconnect, a reused code or a reused refresh token deletes the row, which ends
    // every token at once. PDPA: an account delete must delete the person's rows here and in oauth_tokens
    // (deleteClaudeGrantsOf).
    id: TABLES.claudeGrants,
    name: "Claude grants",
    columns: [
      { key: "userId", type: "varchar", size: ID_SIZE, required: true },
      // The client's Client ID Metadata Document URL: a known app's (KNOWN_CLIENTS).
      { key: "clientId", type: "varchar", size: 512, required: true },
      // The document's own client_name, on rows written before SUC-90. No longer written or shown:
      // a known app is named from KNOWN_CLIENTS.
      { key: "clientName", type: "varchar", size: 100, required: false },
      // Space-separated: "trips:read", then one name per write box ticked (src/server/oauth/scopes.ts). A row from before SUC-89 may hold "trips:write", which grants nothing.
      { key: "scope", type: "varchar", size: 64, required: true },
      // The MCP resource (audience) every token of this grant is for.
      { key: "resource", type: "varchar", size: 256, required: true },
      // Set when the code is exchanged and at every refresh. Null: Allowed but never connected.
      { key: "lastUsedAt", type: "datetime", required: false },
      // SUC-90: "unknown" when the connection was Allowed on the unverified-app consent page (read only,
      // short tokens, ends 30 days after $createdAt). Null: a known app's, or a row from before SUC-90;
      // isUnknownAppGrant (oauth-tokens.ts) is the one rule that reads it.
      { key: "tier", type: "enum", required: false, elements: ["unknown"] },
    ],
    indexes: [
      // The person's connections (the settings page and the per-person limits).
      { key: "user", type: "key", columns: ["userId"] },
      // The daily cleanup of connections that never connected or ran out.
      { key: "lastUsed", type: "key", columns: ["lastUsedAt"] },
      // SUC-90: the daily cleanup of unknown apps' connections past their 30 days.
      { key: "tier", type: "key", columns: ["tier"] },
    ],
  },
  {
    // SUC-29: authorization codes, access tokens and refresh tokens, by hash only: the row ID is the
    // first 36 hex characters of the secret's sha256 (oauth/tokens.ts). A `used` row marks a code or
    // refresh token spent; its fixed ID makes a second use collide (409), which deletes the grant.
    // No personal data. The daily cleanup deletes rows past expiresAt.
    id: TABLES.oauthTokens,
    name: "OAuth tokens",
    columns: [
      { key: "grantId", type: "varchar", size: ID_SIZE, required: true },
      { key: "kind", type: "enum", required: true, elements: ["code", "access", "refresh", "used"] },
      { key: "expiresAt", type: "datetime", required: true },
      // Codes only: what the code is bound to.
      { key: "redirectUri", type: "varchar", size: 512, required: false },
      { key: "codeChallenge", type: "varchar", size: 64, required: false },
      // SUC-60: access and refresh tokens from a refresh that asked for less, space-separated like the
      // grant's. Null (never narrowed, or issued before SUC-60): the grant's scope (tokenScopes).
      { key: "scope", type: "varchar", size: 64, required: false },
    ],
    indexes: [
      { key: "grant", type: "key", columns: ["grantId"] },
      { key: "expires", type: "key", columns: ["expiresAt"] },
    ],
  },
  {
    // SUC-90: an unverified app's authorization request, kept while the person signs in to LINE again
    // (oauth-requests.ts). The row ID is a hash of the person and the request. 15 minutes; the daily
    // cleanup deletes rows past expiresAt, and an account delete deletes the person's.
    id: TABLES.oauthRequests,
    name: "OAuth requests",
    columns: [
      { key: "userId", type: "varchar", size: ID_SIZE, required: true },
      // The request's own parameters (client_id, redirect_uri, state, PKCE challenge, scope, resource) as JSON.
      { key: "params", type: "varchar", size: 4096, required: true },
      { key: "expiresAt", type: "datetime", required: true },
    ],
    indexes: [
      { key: "user", type: "key", columns: ["userId"] },
      { key: "expires", type: "key", columns: ["expiresAt"] },
    ],
  },
];
