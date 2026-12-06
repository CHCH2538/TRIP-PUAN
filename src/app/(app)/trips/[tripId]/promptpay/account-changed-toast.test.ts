import { describe, expect, it, vi } from "vitest";
import { getStrings } from "@/strings";

const waiting = vi.fn(async (): Promise<{ effectiveAt: string } | null> => null);
vi.mock("@/server/data/pool-wallets", () => ({ getWaitingReceivingAccountFor: () => waiting() }));

const { accountChangedToast, whenOf } = await import("./account-changed-toast");
const ctx = { actor: null, db: {} as never };

describe("the toast after changing the receiving account (SUC-62)", () => {
  it("says it changed, or that it was saved and when the new account starts, with the day in Bangkok time", async () => {
    const th = getStrings("th");
    const en = getStrings("en");
    expect(await accountChangedToast(ctx, "t1", "1", th, "th")).toBe(th.receivingAccount.change.toast);
    waiting.mockResolvedValue({ effectiveAt: "2026-12-06T07:30:00.000Z" });
    expect(await accountChangedToast(ctx, "t1", "waiting", th, "th")).toBe("บันทึกแล้ว บัญชีใหม่เริ่มใช้ 6 ธ.ค. 14:30\u00a0น. แจ้งสมาชิกทุกคนแล้ว");
    expect(await accountChangedToast(ctx, "t1", "waiting", en, "en")).toBe("Saved. The new account starts 6 Dec, 14:30. Every Member has been told.");
  });

  it("says nothing for anything else, or when nothing waits any more", async () => {
    const th = getStrings("th");
    expect(await accountChangedToast(ctx, "t1", undefined, th, "th")).toBeNull();
    expect(await accountChangedToast(ctx, "t1", "2", th, "th")).toBeNull();
    waiting.mockResolvedValue(null);
    expect(await accountChangedToast(ctx, "t1", "waiting", th, "th")).toBeNull();
  });

  it("always writes the day, even today", () => {
    expect(whenOf(new Date().toISOString(), "en")).toMatch(/^\d{1,2} [A-Z][a-z]{2}, \d\d:\d\d$/);
  });
});
