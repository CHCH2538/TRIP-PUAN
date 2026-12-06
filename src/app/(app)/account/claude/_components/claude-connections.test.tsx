// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { ActionResult } from "@/lib/action-result";
import { ViaAppLabel } from "@/components/tp";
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
  { id: "a".repeat(32), name: "Claude", host: "claude.ai", connectedOn: "1 ธ.ค.", lastUsed: "4 ธ.ค.", scope: "read" },
  { id: "b".repeat(32), name: "ChatGPT", host: "chatgpt.com", connectedOn: "3 ธ.ค.", lastUsed: null, scope: "readWrite" },
];

describe("ClaudeConnections: connected AI apps (SUC-29, SUC-90)", () => {
  it("lists each app by our name for it and its host, its dates, and its access in words", () => {
    render(<ClaudeConnections connections={CONNECTIONS} disconnectAction={vi.fn()} />);
    expect(screen.getByText("Claude · claude.ai")).toBeTruthy();
    expect(screen.getByText("ChatGPT · chatgpt.com")).toBeTruthy();
    expect(screen.getByText("เชื่อมเมื่อ 1 ธ.ค.")).toBeTruthy();
    expect(screen.getByText("ใช้ล่าสุด 4 ธ.ค.")).toBeTruthy();
    expect(screen.getByText(t.neverUsed)).toBeTruthy();
    expect(screen.getByText(t.readOnly)).toBeTruthy();
    expect(screen.getByText(t.readWrite)).toBeTruthy();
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
