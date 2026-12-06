// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ClaudeConnection } from "@/server/data/claude-grants";
import { getStrings } from "@/strings";

const requireActor = vi.fn<(returnTo: string) => Promise<{ userId: string; name: string }>>(async () => ({ userId: "U1", name: "แพร" }));
vi.mock("@/server/auth/session", () => ({ requireActor: (returnTo: string) => requireActor(returnTo) }));
vi.mock("@/server/data", () => ({ getDataContext: async () => ({}) }));
const list = vi.fn(async (): Promise<ClaudeConnection[]> => []);
vi.mock("@/server/data/claude-grants", () => ({ listClaudeConnectionsFor: () => list() }));
vi.mock("./actions", () => ({ disconnectClaudeAction: vi.fn() }));

const { default: ClaudeConnectionsPage } = await import("./page");
const t = getStrings().claudeConnection.settings;

afterEach(cleanup);

describe("/account/claude (SUC-29)", () => {
  it("needs a session; with no connection it says how to add one", async () => {
    render(await ClaudeConnectionsPage());
    expect(requireActor).toHaveBeenCalledWith("/account/claude");
    expect(screen.getByText(t.empty.title)).toBeTruthy();
  });

  it("goes back to Account, where it was opened from (SUC-65)", async () => {
    render(await ClaudeConnectionsPage());
    expect(screen.getByRole("link", { name: getStrings().tp.back }).getAttribute("href")).toBe("/account");
  });

  it("lists each connection by name and host, its access, and a Disconnect for it", async () => {
    list.mockResolvedValueOnce([
      { id: "a".repeat(32), name: "Claude", host: "claude.ai", boxes: [], lostWrite: false, connectedAt: "2026-12-01T03:00:00.000Z", lastUsedAt: "2026-12-04T03:00:00.000Z", unverified: false, endsAt: null },
      { id: "b".repeat(32), name: "ChatGPT", host: "chatgpt.com", boxes: ["itinerary", "money"], lostWrite: false, connectedAt: "2026-12-02T03:00:00.000Z", lastUsedAt: "2026-12-02T03:00:00.000Z", unverified: false, endsAt: null },
    ]);
    render(await ClaudeConnectionsPage());
    expect(screen.getByText("Claude · claude.ai")).toBeTruthy();
    expect(screen.getByText("ChatGPT · chatgpt.com")).toBeTruthy();
    expect(screen.getByText(/ดูอย่างเดียว/)).toBeTruthy();
    expect(screen.getByText(t.boxes.itinerary)).toBeTruthy();
    expect(screen.getByText(t.boxes.money)).toBeTruthy();
    expect(screen.queryByText(t.boxes.members)).toBeNull();
    expect(screen.queryByText(t.lostWrite.title)).toBeNull();
    expect(screen.getAllByRole("button", { name: new RegExp(t.disconnect) })).toHaveLength(2);
    const ids = [...document.querySelectorAll<HTMLInputElement>('input[name="grantId"]')].map((i) => i.value);
    expect(ids).toEqual(["a".repeat(32), "b".repeat(32)]);
    expect(screen.queryByText(t.unverified)).toBeNull();
  });

  it("an unverified app shows by its host alone, marked unverified, read only, with the day it ends (SUC-90)", async () => {
    list.mockResolvedValueOnce([
      { id: "c".repeat(32), name: null, host: "tripbot.example", boxes: [], lostWrite: false, connectedAt: "2026-12-01T03:00:00.000Z", lastUsedAt: "2026-12-04T03:00:00.000Z", unverified: true, endsAt: "2026-12-31T03:00:00.000Z" },
    ]);
    const { container } = render(await ClaudeConnectionsPage());
    expect(screen.getByText("tripbot.example")).toBeTruthy();
    expect(screen.getByText(t.unverified)).toBeTruthy();
    expect(screen.getByText(/ดูอย่างเดียว/)).toBeTruthy();
    expect(container.textContent).toContain("หมดอายุ 31 ธ.ค.");
    expect(screen.getByRole("button", { name: `${t.disconnect} tripbot.example` })).toBeTruthy();
  });

  it("a connection that ticked the single write box of before SUC-89 shows as view only, under the notice that says why", async () => {
    list.mockResolvedValueOnce([
      { id: "a".repeat(32), name: "Claude", host: "claude.ai", boxes: [], lostWrite: true, connectedAt: "2026-12-01T03:00:00.000Z", lastUsedAt: "2026-12-04T03:00:00.000Z", unverified: false, endsAt: null },
      { id: "b".repeat(32), name: "ChatGPT", host: "chatgpt.com", boxes: ["money"], lostWrite: false, connectedAt: "2026-12-02T03:00:00.000Z", lastUsedAt: "2026-12-02T03:00:00.000Z", unverified: false, endsAt: null },
    ]);
    render(await ClaudeConnectionsPage());
    expect(screen.getByText(t.lostWrite.title)).toBeTruthy();
    expect(screen.getByText(t.lostWrite.body)).toBeTruthy();
    expect(screen.getAllByText(t.readOnly)).toHaveLength(1);
  });
});
