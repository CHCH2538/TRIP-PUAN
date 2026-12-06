import { oauthDeps } from "@/server/data/oauth-tokens";
import { handleMcp, methodNotAllowed } from "@/server/mcp/protocol";

export const dynamic = "force-dynamic";

/** SUC-29 MCP endpoint for the Claude connection: Streamable HTTP, stateless, Bearer token only. */
export function POST(request: Request) {
  return handleMcp(request, oauthDeps());
}

/** No SSE stream and no sessions: GET and DELETE are 405. */
export const GET = methodNotAllowed;
export const DELETE = methodNotAllowed;
