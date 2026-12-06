import { TopBar } from "@/components/tp";
import { bangkokDay, formatThaiDate } from "@/domain/thai-date";
import { requireActor } from "@/server/auth/session";
import { getDataContext } from "@/server/data";
import { listClaudeConnectionsFor } from "@/server/data/claude-grants";
import { getStrings } from "@/strings";
import { disconnectClaudeAction } from "./actions";
import { ClaudeConnections } from "./_components/claude-connections";

const dateOf = (iso: string) => formatThaiDate(bangkokDay(iso));

// SUC-29, SUC-90: the signed-in person's connected AI apps (our name for the app and its host, read or
// read-and-write, when connected, when last used), each with Disconnect. An unverified app shows by its
// host alone, marked "unverified", with the day its connection ends. Only their own; nobody else's is
// ever listed. The path keeps its first name, so old links still open it.
export default async function ClaudeConnectionsPage() {
  await requireActor("/account/claude");
  const connections = await listClaudeConnectionsFor(await getDataContext());
  const t = getStrings().claudeConnection.settings;
  return (
    <main className="flex flex-1 flex-col pb-8">
      <TopBar title={t.title} backHref="/account" />
      <ClaudeConnections
        connections={connections.map((c) => ({
          id: c.id,
          name: c.name,
          host: c.host,
          connectedOn: dateOf(c.connectedAt),
          lastUsed: c.lastUsedAt ? dateOf(c.lastUsedAt) : null,
          scope: c.canWrite ? "readWrite" : "read",
          unverified: c.unverified,
          expires: c.endsAt ? dateOf(c.endsAt) : null,
        }))}
        disconnectAction={disconnectClaudeAction}
      />
    </main>
  );
}
