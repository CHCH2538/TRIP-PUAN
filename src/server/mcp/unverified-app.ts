import "server-only";

/**
 * What an unverified app (ADR 0007: an "unknown" client, one not in KNOWN_CLIENTS) gets from /api/mcp.
 * The list is the table in ADR 0007 section 3, name by name. Anything not on it is not a tool for an
 * unverified app, whatever its scope: no `get_change_history`, no `list_slips_to_review`, no write, and
 * no tool added later unless the ADR is amended and its name is added here.
 */
export const UNVERIFIED_APP_TOOLS: ReadonlySet<string> = new Set([
  "list_trips",
  "get_trip",
  "list_members",
  "list_collections",
  "get_collection",
  "get_balance",
  "get_pool_log",
  "list_side_expenses",
  "get_pool_expense",
  "get_settlement",
]);

type Data = Record<string, unknown>;

const pick = (from: Data, keys: readonly string[]): Data => Object.fromEntries(keys.filter((key) => key in from).map((key) => [key, from[key]]));

const SETTLEMENT_KEYS = ["tripName", "started", "startedAt", "settled", "settledAt", "recalculatedOn", "canStart", "starterNames"] as const;
const TRANSFER_KEYS = ["transferId", "satang", "status", "sentAt", "receivedAt"] as const;
const PARTY_KEYS = ["kind", "memberId", "displayName", "isMe", "holderName", "holderIsMe"] as const;

/**
 * `get_settlement` for an unverified app: who pays whom how much, and what is sent or received, with
 * no account at all. An allow-list of fields, so the masked PromptPay, the QR, whether an account is
 * on file, and any field the Settlement gains later (a bank account, say) stay out until named here.
 */
export function settlementWithoutAccounts(view: Data): Data {
  const transfers = Array.isArray(view.transfers) ? (view.transfers as Data[]) : [];
  return {
    ...pick(view, SETTLEMENT_KEYS),
    transfers: transfers.map((transfer) => ({
      ...pick(transfer, TRANSFER_KEYS),
      from: pick((transfer.from ?? {}) as Data, PARTY_KEYS),
      to: pick((transfer.to ?? {}) as Data, PARTY_KEYS),
    })),
  };
}
