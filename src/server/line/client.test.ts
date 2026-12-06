import { describe, expect, it } from "vitest";
import { createLineClient, keepCardTermsTogether, LineApiError } from "./client";

const TOKEN = "fake-access-token";

/** A body LINE streams in chunks, with no Content-Length, as a large download may come. */
const streamed = (chunks: number[]) =>
  new Response(
    new ReadableStream({
      start(controller) {
        for (const size of chunks) controller.enqueue(new Uint8Array(size).fill(7));
        controller.close();
      },
    }),
  );

describe("content: a user's image, from LINE's data host (SUC-17)", () => {
  it("gets the message's bytes with the channel token", async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const line = createLineClient({
      channelAccessToken: TOKEN,
      fetch: async (url, init) => {
        calls.push({ url, init });
        return new Response(new Uint8Array([1, 2, 3]));
      },
    });
    expect(await line.content("100001", 10)).toEqual(new Uint8Array([1, 2, 3]));
    expect(calls[0]!.url).toBe("https://api-data.line.me/v2/bot/message/100001/content");
    expect(calls[0]!.init).toMatchObject({ method: "GET", headers: { Authorization: `Bearer ${TOKEN}` } });
  });

  it("stops reading past the cap, whether or not LINE says the size first", async () => {
    const declared = createLineClient({
      channelAccessToken: TOKEN,
      fetch: async () => new Response(new Uint8Array(11), { headers: { "content-length": "11" } }),
    });
    expect(await declared.content("100001", 10)).toBe("too_big");
    const undeclared = createLineClient({ channelAccessToken: TOKEN, fetch: async () => streamed([6, 6]) });
    expect(await undeclared.content("100001", 10)).toBe("too_big");
    const fits = createLineClient({ channelAccessToken: TOKEN, fetch: async () => streamed([5, 5]) });
    expect((await fits.content("100001", 10)) as Uint8Array).toHaveLength(10);
  });

  it("throws LINE's status only when it refuses (e.g. content already deleted)", async () => {
    const line = createLineClient({ channelAccessToken: TOKEN, fetch: async () => new Response("gone", { status: 404 }) });
    const error = await line.content("100001", 10).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(LineApiError);
    expect((error as LineApiError).message).not.toContain("gone");
  });
});

describe("Flex cards keep glossary terms whole across a line wrap (SUC-99)", () => {
  const pool = "กอง\u2060กลาง";
  const card = {
    type: "flex",
    altText: "เงินออกจากกองกลาง",
    contents: {
      type: "bubble",
      header: { type: "box", layout: "vertical", contents: [{ type: "text", text: "เงินออกจากกองกลาง", wrap: true }] },
      body: {
        type: "box",
        layout: "vertical",
        contents: [{ type: "text", text: "", contents: [{ type: "span", text: "จ่ายจากกองกลาง" }] }],
      },
      footer: {
        type: "box",
        layout: "vertical",
        contents: [{ type: "button", action: { type: "message", label: "กองกลาง", text: "กองกลาง" } }],
      },
    },
  };

  it("joins the words of every text and span on the card, and nothing else", () => {
    const sent = keepCardTermsTogether(card) as typeof card;
    expect(sent.contents.header.contents[0]!.text).toBe(`เงินออกจาก${pool}`);
    expect(JSON.stringify(sent.contents.body)).toContain(`จ่ายจาก${pool}`);
    expect(sent.altText).toBe("เงินออกจากกองกลาง");
    expect(sent.contents.footer).toEqual(card.contents.footer);
  });

  it("SUC-99: leaves a no-break space alone, in card text and in everything else", () => {
    const sent = keepCardTermsTogether({
      type: "flex",
      altText: "รอบที่\u00a02",
      contents: { type: "bubble", body: { type: "box", layout: "vertical", contents: [{ type: "text", text: "14:32\u00a0น." }] } },
    } as never) as unknown as { altText: string; contents: { body: { contents: { text: string }[] } } };
    expect(sent.altText).toBe("รอบที่\u00a02");
    expect(sent.contents.body.contents[0]!.text).toBe("14:32\u00a0น.");
  });

  it("does not change the card it was given, nor a plain text message", () => {
    const before = JSON.stringify(card);
    keepCardTermsTogether(card);
    expect(JSON.stringify(card)).toBe(before);
    const text = { type: "text", text: "กองกลาง" };
    expect(keepCardTermsTogether(text)).toEqual(text);
  });

  it("takes any word joiner out of everything that is not card text: altText, plain text, quick replies, labels, actions", () => {
    const stray = (word: string) => word.replace("กอง", "กอง\u2060");
    const flex = keepCardTermsTogether({
      ...card,
      altText: stray("เงินกองกลาง"),
      contents: { ...card.contents, footer: { type: "box", layout: "vertical", contents: [{ type: "button", action: { type: "message", label: stray("กองกลาง"), text: stray("กองกลาง") } }] } },
    }) as typeof card;
    expect(flex.altText).toBe("เงินกองกลาง");
    expect(JSON.stringify(flex.contents.footer)).not.toContain("\u2060");
    const plain = keepCardTermsTogether({ type: "text", text: stray("กองกลาง"), quickReply: { items: [{ type: "action", action: { type: "message", label: stray("กองกลาง"), text: stray("กองกลาง") } }] } });
    expect(JSON.stringify(plain)).not.toContain("\u2060");
    expect(plain.text).toBe("กองกลาง");
  });

  it("reply and push send the joined card", async () => {
    const bodies: Array<{ messages: Array<typeof card> }> = [];
    const line = createLineClient({
      channelAccessToken: TOKEN,
      fetch: async (_url, init) => {
        bodies.push(JSON.parse(init.body as string));
        return new Response("{}");
      },
    });
    await line.reply("token", [card]);
    await line.push("U1", [card]);
    expect(bodies).toHaveLength(2);
    for (const body of bodies) expect(body.messages[0]!.contents.header.contents[0]!.text).toBe(`เงินออกจาก${pool}`);
  });
});
