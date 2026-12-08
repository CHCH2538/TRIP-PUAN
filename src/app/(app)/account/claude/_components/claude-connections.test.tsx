// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { ActionResult } from "@/lib/action-result";
import { ViaAppLabel } from "@/components/tp/via-app-label";
import { format, getStrings } from "@/strings";
import { ClaudeConnections, type ClaudeConnectionItem } from "./claude-connections";

beforeAll(() => {
  window.matchMedia ??= ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
  if (!globalThis.CSS?.escape) vi.stubGlobal("CSS", { escape: (value: string) => value });
});
afterEach(cleanup);

const t = getStrings().claudeConnection.settings;
const CONNECTIONS: ClaudeConnectionItem[] = [
  { id: "a".repeat(32), name: "Claude", host: "claude.ai", connectedOn: "1 ธ.ค.", lastUsed: "4 ธ.ค.", boxes: [] },
  { id: "b".repeat(32), name: "ChatGPT", host: "chatgpt.com", connectedOn: "3 ธ.ค.", lastUsed: null, boxes: ["money", "members"] },
];

describe("ClaudeConnections: connected AI apps (SUC-29, SUC-90)", () => {
  it("lists each app by our name for it and its host, its dates, and its access in words", () => {
    render(<ClaudeConnections connections={CONNECTIONS} disconnectAction={vi.fn()} />);
    expect(screen.getByText("Claude · claude.ai")).toBeTruthy();
    expect(screen.getByText("ChatGPT · chatgpt.com")).toBeTruthy();
    expect(screen.getByText("เชื่อมเมื่อ 1 ธ.ค.")).toBeTruthy();
    expect(screen.getByText("ใช้ล่าสุด 4 ธ.ค.")).toBeTruthy();
    expect(screen.getByText(t.neverUsed)).toBeTruthy();
    // A pill per ticked box, after "ดู" (SUC-89). A connection with no box ticked is "ดูอย่างเดียว".
    const pillsOf = (title: string) => [...screen.getByRole("button", { name: `${t.disconnect} ${title}` }).parentElement!.firstElementChild!.children].map((pill) => pill.textContent);
    expect(pillsOf("Claude · claude.ai")).toEqual(["ดูอย่างเดียว"]);
    expect(pillsOf("ChatGPT · chatgpt.com")).toEqual(["ดู", "บันทึกเงิน", "จัดการสมาชิก"]);
    expect(screen.queryByText("เขียนกำหนดการ")).toBeNull();
    const buttons = screen.getAllByRole("button", { name: new RegExp(`^${t.disconnect}`) });
    expect(buttons.map((b) => b.getAttribute("aria-label"))).toEqual([`${t.disconnect} Claude · claude.ai`, `${t.disconnect} ChatGPT · chatgpt.com`]);
  });

  it("asks once in a sheet, and the danger confirm sends the row's grantId", async () => {
    const action = vi.fn(async (_s: ActionResult | null, formData: FormData): Promise<ActionResult> => {
      expect(formData.get("grantId")).toBe("a".repeat(32));
      return { ok: true, data: undefined };
    });
    render(<ClaudeConnections connections={CONNECTIONS} disconnectAction={action} />);
    fireEvent.click(screen.getAllByRole("button", { name: new RegExp(`^${t.disconnect}`) })[0]!);
    const dialog = await screen.findByRole("dialog");
    expect(dialog.textContent).toContain("ยกเลิกการเชื่อม Claude?");
    expect(dialog.textContent).toContain(format(t.confirm.body, { name: "Claude" }));
    const confirm = screen.getByRole("button", { name: t.confirm.submit });
    await act(async () => {
      fireEvent.click(confirm);
    });
    await waitFor(() => expect(action).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByText(t.disconnected)).toBeTruthy());
  });

  it("an unverified app's row is its host alone, the unverified pill before the access pill, and the day it ends (SUC-90)", async () => {
    const row: ClaudeConnectionItem = { id: "c".repeat(32), name: null, host: "tripbot.example", connectedOn: "1 ธ.ค.", lastUsed: "4 ธ.ค.", boxes: [], unverified: true, expires: "31 ธ.ค." };
    const { container } = render(<ClaudeConnections connections={[row, CONNECTIONS[0]!]} disconnectAction={vi.fn()} />);
    expect(screen.getByText("tripbot.example")).toBeTruthy();
    expect(container.textContent).toContain(format(t.expires, { date: "31 ธ.ค." }));
    // One unverified pill, on that row only, and it comes before the row's access pill.
    const pill = screen.getByText(t.unverified);
    const access = screen.getAllByText(t.readOnly)[0]!;
    expect(pill.compareDocumentPosition(access) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getAllByText(t.unverified)).toHaveLength(1);
    // A known app's row has no end date.
    expect(container.textContent!.match(/หมดอายุ/g)).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: `${t.disconnect} tripbot.example` }));
    const dialog = await screen.findByRole("dialog");
    expect(dialog.textContent).toContain("tripbot.example");
    expect(dialog.textContent).toContain(t.unverified);
  });

  it("shows the notice that old write access was closed only when the page says a connection lost it (SUC-89)", () => {
    render(<ClaudeConnections connections={CONNECTIONS} disconnectAction={vi.fn()} />);
    expect(screen.queryByText("สิทธิ์แก้ไขของแอปที่เชื่อมไว้ถูกปิดแล้ว")).toBeNull();
    cleanup();
    render(<ClaudeConnections connections={CONNECTIONS} disconnectAction={vi.fn()} lostWrite />);
    expect(screen.getByText("สิทธิ์แก้ไขของแอปที่เชื่อมไว้ถูกปิดแล้ว")).toBeTruthy();
    expect(screen.getByText("ตอนนี้สิทธิ์แก้ไขแยกเป็น 3 ข้อ แอปที่เคยแก้ไขได้จึงดูได้อย่างเดียว อยากให้แก้ได้อีก กดเชื่อมใหม่จากแอปนั้น แล้วติ๊กข้อที่ต้องการ")).toBeTruthy();
    // A notice, not an alarm: it interrupts nobody.
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("with no connection, says how to add one", () => {
    render(<ClaudeConnections connections={[]} disconnectAction={vi.fn()} />);
    expect(screen.getByText(t.empty.title)).toBeTruthy();
    expect(screen.getByText(t.empty.body)).toBeTruthy();
  });
});

describe("ViaAppLabel (SUC-29, SUC-90)", () => {
  it("names the app's host in words", () => {
    render(<ViaAppLabel host="chatgpt.com" />);
    expect(screen.getByText("ผ่าน chatgpt.com")).toBeTruthy();
  });
});
