import "server-only";
import type { TablesDB } from "node-appwrite";
import { sampleDb } from "@/walk/sample-db";

/** THROWAWAY (UI walk branch, never merge): the in-memory sample database, never Appwrite. */
export function tablesDb(): TablesDB {
  return sampleDb();
}
