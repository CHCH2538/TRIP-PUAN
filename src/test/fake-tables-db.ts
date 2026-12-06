import type { TablesDB } from "node-appwrite";

type Row = Record<string, unknown> & { $id: string };
/** A staged create (`row`), a staged update of row `row.$id` (`update`), or a staged delete of it (`deleted`). */
type Staged = { tableId: string; row: Row; update?: object; deleted?: true };

/** The unique indexes in schema.ts. Like the real ones, a row with an empty (null) column never collides. */
const UNIQUE: Record<string, string[][]> = {
  members: [["tripId", "userId"]],
  pool_wallets: [["tripId"]],
  invites: [["tripId"], ["token"]],
  collections: [["tripId", "number"], ["originKey"]],
  collection_amounts: [["collectionId", "memberId"]],
  group_links: [["tripId"], ["groupId"], ["code"]],
  claims: [["memberId"]],
  payments: [["slipId"]],
  slips: [["qrKey"]],
  unlinked_notices: [["groupId"]],
  reminders_sent: [["collectionId", "kind", "date"]],
  digests_sent: [["tripId", "date"]],
  slip_picks: [["memberId"]],
  pool_expenses: [["originKey"]],
  side_expenses: [["originKey"]],
  pool_expense_shares: [["expenseId", "memberId"]],
  expense_categories: [["tripId", "nameKey"]],
  side_expense_shares: [["sideExpenseId", "memberId"]],
  account_promptpay: [["userId"]],
};

/**
 * An in-memory stand-in for the TablesDB calls the data layer uses. It understands the Query
 * strings node-appwrite builds (equal, startsWith, lessThan, greaterThan, isNull and isNotNull filter; orderAsc and
 * orderDesc sort, by one column, as text; limit and cursorAfter page, by default in the order rows were
 * created; select is ignored), increments a column atomically, deletes rows by queries,
 * stages creates, updates and deletes in transactions (applied on commit, dropped on rollback), stamps
 * `$createdAt` from the clock, and refuses a row that breaks a
 * unique index (on create, on update, and again at a transaction's commit) like the real database.
 */
export function fakeTablesDb(options: { failOnCreate?: (tableId: string) => boolean } = {}) {
  const tables = new Map<string, Row[]>();
  const transactions = new Map<string, Staged[]>();
  let nextTx = 1;
  let nextSequence = 1;
  const table = (id: string) => tables.get(id) ?? tables.set(id, []).get(id)!;

  const matches = (row: Row, queries: string[] = []) =>
    queries
      .map((q) => JSON.parse(q) as { method: string; attribute?: string; values?: unknown[] })
      .every((q) => {
        if (q.method === "equal") return (q.values ?? []).includes(row[q.attribute!]);
        if (q.method === "lessThan") return (row[q.attribute!] as string | number) < (q.values![0] as string | number);
        if (q.method === "greaterThan") return (row[q.attribute!] as string | number) > (q.values![0] as string | number);
        if (q.method === "startsWith") return String(row[q.attribute!] ?? "").startsWith(String(q.values![0]));
        if (q.method === "isNull") return row[q.attribute!] === null || row[q.attribute!] === undefined;
        if (q.method === "isNotNull") return row[q.attribute!] !== null && row[q.attribute!] !== undefined;
        return true;
      });

  const assertUnique = (tableId: string, row: Row, rows: readonly Row[] = table(tableId)) => {
    for (const columns of UNIQUE[tableId] ?? []) {
      if (columns.some((c) => row[c] === null || row[c] === undefined)) continue;
      if (rows.some((r) => r.$id !== row.$id && columns.every((c) => r[c] === row[c]))) {
        throw Object.assign(new Error("duplicate"), { code: 409 });
      }
    }
  };

  /**
   * Like Appwrite at commit: the staged writes, in order, against the rows as they are now. A unique
   * index broken by a row written since staging throws 409, before anything is applied.
   */
  const assertCommittable = (staged: readonly Staged[]) => {
    const after = new Map<string, Row[]>();
    const rowsOf = (id: string) => after.get(id) ?? after.set(id, [...table(id)]).get(id)!;
    for (const s of staged) {
      const rows = rowsOf(s.tableId);
      if (s.deleted) {
        after.set(s.tableId, rows.filter((r) => r.$id !== s.row.$id));
      } else if (s.update) {
        const index = rows.findIndex((r) => r.$id === s.row.$id);
        if (index === -1) continue;
        const merged = { ...rows[index]!, ...s.update };
        assertUnique(s.tableId, merged, rows);
        rows[index] = merged;
      } else {
        assertUnique(s.tableId, s.row, rows);
        rows.push(s.row);
      }
    }
  };

  const db = {
    async createTransaction() {
      const $id = `tx${nextTx++}`;
      transactions.set($id, []);
      return { $id };
    },
    async updateTransaction({ transactionId, commit }: { transactionId: string; commit?: boolean }) {
      const staged = transactions.get(transactionId) ?? [];
      transactions.delete(transactionId);
      if (commit) {
        assertCommittable(staged);
        for (const s of staged) {
          if (s.deleted) tables.set(s.tableId, table(s.tableId).filter((r) => r.$id !== s.row.$id));
          else if (s.update) Object.assign(table(s.tableId).find((r) => r.$id === s.row.$id) ?? {}, s.update);
          else table(s.tableId).push(s.row);
        }
      }
      return { $id: transactionId };
    },
    async createRow({ tableId, rowId, data, transactionId }: { tableId: string; rowId: string; data: object; transactionId?: string }) {
      if (options.failOnCreate?.(tableId)) throw Object.assign(new Error("boom"), { code: 500 });
      // Like Appwrite: when it was created, and an ever-growing sequence number.
      const row = { $createdAt: new Date().toISOString(), $sequence: String(nextSequence++), ...data, $id: rowId } as Row;
      // Like Appwrite: a row ID already taken, committed or staged, is a 409.
      const staged = [...transactions.values()].flat().filter((s) => s.tableId === tableId && !s.update && !s.deleted).map((s) => s.row);
      if ([...table(tableId), ...staged].some((r) => r.$id === rowId)) throw Object.assign(new Error("duplicate"), { code: 409 });
      assertUnique(tableId, row);
      if (transactionId) transactions.get(transactionId)!.push({ tableId, row });
      else table(tableId).push(row);
      return row;
    },
    async listRows({ tableId, queries = [] }: { tableId: string; queries?: string[] }) {
      const paging = queries.map((q) => JSON.parse(q) as { method: string; attribute?: string; values?: unknown[] });
      const order = paging.find((q) => q.method === "orderAsc" || q.method === "orderDesc");
      const sign = order?.method === "orderDesc" ? -1 : 1;
      const key = (r: Row) => String(r[order?.attribute ?? ""] ?? "");
      const filtered = table(tableId).filter((r) => matches(r, queries));
      const matching = order ? filtered.toSorted((a, b) => sign * key(a).localeCompare(key(b))) : filtered;
      const after = paging.find((q) => q.method === "cursorAfter")?.values?.[0];
      const limit = paging.find((q) => q.method === "limit")?.values?.[0] as number | undefined;
      const start = after === undefined ? 0 : matching.findIndex((r) => r.$id === after) + 1;
      // Copies, as the real database sends: a test that changes the stored row later must not change what was read.
      return { total: matching.length, rows: matching.slice(start, limit === undefined ? undefined : start + limit).map((r) => structuredClone(r)) };
    },
    async getRow({ tableId, rowId }: { tableId: string; rowId: string }) {
      const row = table(tableId).find((r) => r.$id === rowId);
      if (!row) throw Object.assign(new Error("not found"), { code: 404 });
      return structuredClone(row);
    },
    async updateRow({ tableId, rowId, data, transactionId }: { tableId: string; rowId: string; data: object; transactionId?: string }) {
      const row = table(tableId).find((r) => r.$id === rowId);
      if (!row) throw Object.assign(new Error("not found"), { code: 404 });
      assertUnique(tableId, { ...row, ...data });
      // Like Appwrite: in a transaction the update waits for the commit, and others still read the row as it was.
      if (transactionId) {
        transactions.get(transactionId)!.push({ tableId, row: { $id: rowId }, update: data });
        return { ...structuredClone(row), ...data };
      }
      Object.assign(row, data);
      return row;
    },
    // Like Appwrite's atomic increment: no gap between read and write, the row back, 404 for a missing row.
    async incrementRowColumn({ tableId, rowId, column, value = 1 }: { tableId: string; rowId: string; column: string; value?: number }) {
      const row = table(tableId).find((r) => r.$id === rowId);
      if (!row) throw Object.assign(new Error("not found"), { code: 404 });
      row[column] = ((row[column] as number | undefined) ?? 0) + value;
      return structuredClone(row);
    },
    /** Bulk delete, like Appwrite: every row the queries match. */
    async deleteRows({ tableId, queries = [] }: { tableId: string; queries?: string[] }) {
      const deleted = table(tableId).filter((r) => matches(r, queries));
      tables.set(tableId, table(tableId).filter((r) => !deleted.includes(r)));
      return { total: deleted.length, rows: deleted };
    },
    async deleteRow({ tableId, rowId, transactionId }: { tableId: string; rowId: string; transactionId?: string }) {
      const rows = table(tableId);
      const index = rows.findIndex((r) => r.$id === rowId);
      if (index === -1) throw Object.assign(new Error("not found"), { code: 404 });
      // In a transaction the row stays until the commit; a rollback keeps it.
      if (transactionId) transactions.get(transactionId)!.push({ tableId, row: rows[index]!, deleted: true });
      else rows.splice(index, 1);
      return {};
    },
  };

  return { db: db as unknown as TablesDB, tables: (id: string) => table(id), openTransactions: () => transactions.size };
}
