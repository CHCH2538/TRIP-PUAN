import "server-only";
import type { Client } from "node-appwrite";

/** THROWAWAY (UI walk branch, never merge): this build can't reach Appwrite at all. Sample data only. */
function closed(): Client {
  throw Object.assign(new Error("Appwrite is off on the UI walk branch"), { code: 404 });
}
export function createAdminClient(): Client {
  return closed();
}
export function createSessionClient(_sessionSecret: string): Client {
  return closed();
}
