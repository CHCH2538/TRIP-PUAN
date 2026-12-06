import "server-only";
import { keepTogether, stripJoiners } from "@/strings/keep-together";

/**
 * The Messaging API calls the bot makes, with fetch and the channel access token.
 * https://developers.line.biz/en/reference/messaging-api/#send-reply-message
 */

const API = "https://api.line.me/v2/bot/message";
/** Message content (a user's image) comes from the data host. */
const DATA_API = "https://api-data.line.me/v2/bot/message";

/** A Messaging API message object (text or flex), as plain JSON. */
export type LineMessage = { type: string } & Record<string, unknown>;

/**
 * SUC-99: every message is cleaned once, here, on its way out. The words a person reads on a Flex card (`text`
 * and `span` text) have their glossary terms kept whole across a line wrap, with U+2060 WORD JOINER. Every
 * other string (altText, plain text messages, quick replies, button labels, links, the text a message action
 * sends) has any word joiner taken out, so none reaches LINE where it would be copied, matched or read aloud.
 */
export function keepCardTermsTogether(message: LineMessage): LineMessage {
  const walk = (node: unknown, card: boolean): unknown => {
    if (Array.isArray(node)) return node.map((item) => walk(item, card));
    if (typeof node === "string") return stripJoiners(node);
    if (node === null || typeof node !== "object") return node;
    const o = node as Record<string, unknown>;
    const readable = card && (o.type === "text" || o.type === "span");
    return Object.fromEntries(
      Object.entries(o).map(([key, value]) => [key, readable && key === "text" && typeof value === "string" ? keepTogether(stripJoiners(value)) : walk(value, card)]),
    );
  };
  const { contents, ...rest } = message;
  return message.type === "flex"
    ? ({ ...(walk(rest, false) as LineMessage), contents: walk(contents, true) } as LineMessage)
    : (walk(message, false) as LineMessage);
}

type Fetch = (input: string, init: RequestInit) => Promise<Response>;

/** LINE refused the call. Carries the HTTP status only, never LINE's response text or the token. */
export class LineApiError extends Error {
  constructor(readonly status: number) {
    super(`LINE API refused the call: ${status}`);
    this.name = "LineApiError";
  }
}

export type LineClient = {
  /** Answers an event with its reply token. Free: replies never count toward the push quota. */
  reply(replyToken: string, messages: LineMessage[]): Promise<void>;
  /** Sends to a user or group. Counts toward the monthly quota: only sendPush calls this. */
  push(to: string, messages: LineMessage[]): Promise<void>;
  /**
   * The bytes of a message a user sent (an image), or "too_big" past `maxBytes`, which stops reading.
   * LINE deletes content after a while, so the webhook fetches it at once. Free.
   * https://developers.line.biz/en/reference/messaging-api/#get-content
   */
  content(messageId: string, maxBytes: number): Promise<Uint8Array | "too_big">;
};

/** Reads at most `maxBytes`: a longer body is cancelled, not buffered. */
async function readCapped(response: Response, maxBytes: number): Promise<Uint8Array | "too_big"> {
  const declared = Number(response.headers.get("content-length"));
  if (declared > maxBytes) {
    await response.body?.cancel();
    return "too_big";
  }
  if (!response.body) return new Uint8Array(await response.arrayBuffer());
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = response.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      return "too_big";
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

export function createLineClient(options: { channelAccessToken: string; fetch?: Fetch }): LineClient {
  const authorization = `Bearer ${options.channelAccessToken}`;
  const call = async (path: string, body: object) => {
    const response = await (options.fetch ?? fetch)(`${API}/${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: authorization },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new LineApiError(response.status);
  };
  return {
    reply: (replyToken, messages) => call("reply", { replyToken, messages: messages.map(keepCardTermsTogether) }),
    push: (to, messages) => call("push", { to, messages: messages.map(keepCardTermsTogether) }),
    async content(messageId, maxBytes) {
      const response = await (options.fetch ?? fetch)(`${DATA_API}/${encodeURIComponent(messageId)}/content`, {
        method: "GET",
        headers: { Authorization: authorization },
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) throw new LineApiError(response.status);
      return readCapped(response, maxBytes);
    },
  };
}
