// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { FormAction } from "../../trips/[tripId]/collections/_components/types";
import { AccountDeleted } from "./account-deleted";
import { AccountOverview, accountOpenerIds } from "./account-overview";
import { DeleteAccountSheet, type DeleteAccountSheetProps } from "./delete-account-sheet";
import type { MaskedReceivingMethod } from "@/domain/receiving-method";
import { locales } from "@/strings";
import { StringsProvider } from "@/strings/client";
import { matchesDeletePhrase } from "./delete-phrase";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh }) }));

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
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

afterEach(cleanup);

describe("AccountOverview", () => {
  const renderIt = () =>
    render(
      <AccountOverview
        me={{ name: "นุ่น" }}
        language={<div data-testid="language">switch</div>}
        promptPayHref="/account/promptpay"
        personalAccount={null}
        claudeHref="/account/claude"
        exportHref="/account/export"
        deleteHref="/account?delete=1"
      />,
    );

  // SUC-63: the Claude connections page (SUC-29) had no way in. Shown in LINE and on the website alike.
  it("links to the connected AI apps page (SUC-90: no longer named for Claude alone)", () => {
    renderIt();
    expect(screen.getByRole("heading", { name: "แอป AI" })).toBeTruthy();
    const row = screen.getByRole("link", { name: /แอป AI ที่เชื่อมไว้/ });
    expect(row.getAttribute("href")).toBe("/account/claude");
    expect(row.textContent).toContain("ดูหรือยกเลิกแอป AI ที่เชื่อมไว้");
  });

  it("shows the LINE profile, the language slot and My PromptPay", () => {
    renderIt();
    expect(screen.getByText("นุ่น")).toBeTruthy();
    expect(screen.getByText("เข้าสู่ระบบด้วย LINE")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "ภาษา" })).toBeTruthy();
    expect(screen.getByTestId("language")).toBeTruthy();
    const row = screen.getByRole("link", { name: /บัญชีส่วนตัวของฉัน/ });
    expect(row.getAttribute("href")).toBe("/account/promptpay");
    // SUC-86 (designer 12326): nothing on file, the same sub-line as on Members.
    expect(row.textContent).toContain("ยังไม่ได้ใส่ · ใส่ไว้ เพื่อนที่โอนคืนให้คุณจะสแกนจ่ายได้");
  });

  it("downloads the data with a plain download link, and says what's in it", () => {
    renderIt();
    expect(screen.getByRole("heading", { name: "ข้อมูลของฉัน" })).toBeTruthy();
    expect(screen.getByText(/ไฟล์ JSON ไฟล์เดียว/)).toBeTruthy();
    const download = screen.getByRole("link", { name: "ดาวน์โหลดข้อมูลของฉัน" });
    expect(download.getAttribute("href")).toBe("/account/export");
    expect(download.hasAttribute("download")).toBe(true);
  });

  it("keeps delete quiet: a ghost link, not a danger button", () => {
    renderIt();
    const remove = screen.getByRole("link", { name: "ลบบัญชี" });
    expect(remove.getAttribute("href")).toBe("/account?delete=1");
    expect(remove.id).toBe(accountOpenerIds.delete);
    expect(remove.className).not.toContain("bg-tomato");
    expect(screen.queryByRole("button")).toBeNull();
  });
});

// SUC-95 (designer 7455160405): a waiting Personal account change shows on the row, so the person sees it
// even when the LINE notice never came. Security: last 4 only, no account name, the masked view as is.
describe("AccountOverview: a Personal account change that waits (SUC-95)", () => {
  const IN_USE = { kind: "promptpay", idKind: "phone", masked: "xxx-xxx-5432", last4: "5432" } as unknown as MaskedReceivingMethod;
  // Example values only. A bank account carries a short account name in its masked form.
  const NEW_BANK = { kind: "bank", account: { bankCode: "004", last4: "7890", shortName: "บุญมา ส." } } as MaskedReceivingMethod;
  const EFFECTIVE_AT = "2027-01-02T01:15:00.000Z"; // 08:15 in Bangkok
  const renderIt = (waiting: { method: MaskedReceivingMethod; effectiveAt: string } | null, locale: "th" | "en" = "th") =>
    render(
      <StringsProvider locale={locale} strings={locales[locale]}>
        <AccountOverview
          me={{ name: "นุ่น" }}
          language={<div>switch</div>}
          promptPayHref="/account/promptpay"
          personalAccount={IN_USE}
          personalAccountWaiting={waiting}
          claudeHref="/account/claude"
          exportHref="/account/export"
          deleteHref="/account?delete=1"
        />
      </StringsProvider>,
    );

  it("says the new account and when it starts, with a wait pill under it, and still opens the screen that cancels", () => {
    renderIt({ method: NEW_BANK, effectiveAt: EFFECTIVE_AT });
    const row = screen.getByRole("link", { name: /บัญชีส่วนตัวของฉัน/ });
    expect(row.getAttribute("href")).toBe("/account/promptpay");
    expect(row.textContent).toContain("บัญชีใหม่ กสิกรไทย ···· 7890 จะเริ่มใช้ 2 ม.ค. 08:15\u00a0น. · กดเพื่อดูหรือยกเลิก");
    expect(row.textContent).toContain("รอเปลี่ยนบัญชี");
    // The old sub line is replaced, not kept beside it.
    expect(row.textContent).not.toContain("เพื่อนโอนคืนให้คุณเข้าบัญชีนี้");
  });

  it("security: last 4 only and no account name, in Thai and in English", () => {
    for (const locale of ["th", "en"] as const) {
      renderIt({ method: NEW_BANK, effectiveAt: EFFECTIVE_AT }, locale);
      const text = screen.getByRole("link", { name: new RegExp(locales[locale].myPromptPay.row.title) }).textContent!;
      expect(text).toContain("7890");
      expect(text).not.toContain("บุญมา");
      expect(text).not.toContain("5432");
      cleanup();
    }
  });

  it("a waiting PromptPay shows its last 4 only", () => {
    renderIt({ method: { kind: "promptpay", idKind: "phone", masked: "xxx-xxx-1111", last4: "1111" } as unknown as MaskedReceivingMethod, effectiveAt: EFFECTIVE_AT });
    const text = screen.getByRole("link", { name: /บัญชีส่วนตัวของฉัน/ }).textContent!;
    expect(text).toContain("···· 1111");
    expect(text).not.toContain("xxx-xxx");
  });

  it("English: the words from the design", () => {
    renderIt({ method: NEW_BANK, effectiveAt: EFFECTIVE_AT }, "en");
    const text = screen.getByRole("link", { name: /My personal account/ }).textContent!;
    expect(text).toContain("Change waiting");
    expect(text).toContain("Tap to see or cancel");
  });

  it("with nothing waiting: the usual sub line and no pill", () => {
    renderIt(null);
    const row = screen.getByRole("link", { name: /บัญชีส่วนตัวของฉัน/ });
    expect(row.textContent).toContain("เพื่อนโอนคืนให้คุณเข้าบัญชีนี้");
    expect(row.textContent).not.toContain("รอเปลี่ยนบัญชี");
  });
});

const noop = vi.fn<FormAction>(async () => ({ ok: true, data: undefined }));
const base: DeleteAccountSheetProps = { blockers: [], action: noop, closeHref: "/account" };
const field = () => screen.getByRole("textbox", { name: "พิมพ์ “ลบบัญชี” เพื่อยืนยัน" });
const type = (value: string) => fireEvent.change(field(), { target: { value } });

describe("DeleteAccountSheet: blocked", () => {
  const blockers: DeleteAccountSheetProps["blockers"] = [
    { tripId: "a", tripName: "เชียงใหม่ ปีใหม่", role: "creator", todo: "unarchive", href: "/trips/a" },
    { tripId: "b", tripName: "ทริปทะเล", role: "holder", todo: "handOver", href: "/trips/b" },
    { tripId: "c", tripName: "ญี่ปุ่น 2570", role: "both", todo: "close", href: "/trips/c" },
  ];

  it("lists each Trip with exactly what to do first, and holds no form", () => {
    render(<DeleteAccountSheet {...base} blockers={blockers} />);
    expect(screen.getByRole("heading", { name: "ยังลบบัญชีไม่ได้" })).toBeTruthy();
    expect(screen.getByRole("link", { name: /เชียงใหม่ ปีใหม่/ }).getAttribute("href")).toBe("/trips/a");
    expect(screen.getByText("คุณเป็นคนสร้างทริป · เอาทริปกลับมาแล้วปิดทริป หรือลบทริปทิ้ง")).toBeTruthy();
    expect(screen.getByText("คุณเป็นคนถือเงิน · ให้คนสร้างทริปเปลี่ยนคนถือเงิน หรือปิดหรือลบทริป")).toBeTruthy();
    expect(screen.getByText("คุณเป็นคนสร้างทริปและคนถือเงิน · ปิดทริป หรือลบทริปทิ้ง")).toBeTruthy();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByRole("button", { name: "ลบบัญชีถาวร" })).toBeNull();
    expect(document.querySelector("form")).toBeNull();
    expect(screen.getByRole("link", { name: "ตกลง" }).getAttribute("href")).toBe("/account");
  });

  it("wins over the fresh sign-in: a blocked person signs in for nothing", () => {
    render(<DeleteAccountSheet {...base} blockers={blockers} freshSignInSlot={<p>sign in again</p>} />);
    expect(screen.queryByText("sign in again")).toBeNull();
  });

  it("names a way out for every case, in Thai and English: deleting the Trip, or asking its Trip creator to", () => {
    for (const [locale, wayOut] of [["th", /ลบทริป/], ["en", /delete/]] as const) {
      const todo = locales[locale].account.blocked.todo;
      expect(Object.keys(todo).sort()).toEqual(["askCreator", "close", "closeLater", "handOver", "unarchive"]);
      for (const text of Object.values(todo)) expect(text).toMatch(wayOut);
    }
  });
});

describe("DeleteAccountSheet: fresh sign-in", () => {
  it("shows the slot instead of the confirm, with Cancel only", () => {
    render(<DeleteAccountSheet {...base} freshSignInSlot={<p>sign in again</p>} />);
    expect(screen.getByText("sign in again")).toBeTruthy();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByRole("button", { name: "ลบบัญชีถาวร" })).toBeNull();
    expect(screen.getByRole("link", { name: "ยกเลิก" }).getAttribute("href")).toBe("/account");
  });
});

describe("DeleteAccountSheet: confirm", () => {
  it("says money stays, the neutral name, what's removed, and sign-out", () => {
    render(<DeleteAccountSheet {...base} />);
    expect(screen.getByRole("heading", { name: "ลบบัญชีถาวร?" })).toBeTruthy();
    expect(screen.getByText(/ยอดของสมาชิกคนอื่นไม่เปลี่ยน/)).toBeTruthy();
    expect(screen.getByText(/ชื่อของคุณจะแสดงเป็น “อดีตสมาชิก”/)).toBeTruthy();
    expect(screen.getByText("ไอดี LINE รูปโปรไฟล์ และพร้อมเพย์ของคุณจะถูกลบ")).toBeTruthy();
    expect(screen.getByText("คุณจะออกจากระบบทันที")).toBeTruthy();
  });

  it("wakes the danger button only once the phrase is typed", () => {
    render(<DeleteAccountSheet {...base} />);
    const remove = screen.getByRole("button", { name: "ลบบัญชีถาวร" });
    expect(remove.className).toContain("bg-tomato");
    expect(remove.getAttribute("aria-disabled")).toBe("true");
    type("ลบ");
    expect(remove.getAttribute("aria-disabled")).toBe("true");
    type("  ลบบัญชี ");
    expect(remove.getAttribute("aria-disabled")).toBeNull();
  });

  it("does not submit before the phrase matches, even with Enter", async () => {
    const action = vi.fn<FormAction>(async () => ({ ok: true, data: undefined }));
    render(<DeleteAccountSheet {...base} action={action} />);
    type("ลบเลย");
    await act(async () => {
      fireEvent.submit(field().closest("form")!);
    });
    expect(action).not.toHaveBeenCalled();
  });

  it("sends the typed text as `confirm`", async () => {
    const action = vi.fn<FormAction>(async () => ({ ok: true, data: undefined }));
    render(<DeleteAccountSheet {...base} action={action} />);
    type("ลบบัญชี");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "ลบบัญชีถาวร" }));
    });
    expect(action).toHaveBeenCalledOnce();
    expect((action.mock.calls[0]?.[1] as FormData).get("confirm")).toBe("ลบบัญชี");
  });

  it("drops the form when a blocking Trip turns up late, and a button loads the list in place (SUC-76)", async () => {
    render(<DeleteAccountSheet {...base} action={async () => ({ ok: false, error: "forbidden" })} />);
    type("ลบบัญชี");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "ลบบัญชีถาวร" }));
    });
    expect(screen.getByRole("alert").textContent).toContain("บัญชีของคุณยังไม่ถูกลบ");
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByRole("button", { name: "ลบบัญชีถาวร" })).toBeNull();
    const reload = screen.getByRole("button", { name: "โหลดข้อมูลล่าสุด" });
    expect(document.activeElement).toBe(reload);
    fireEvent.click(reload);
    expect(refresh).toHaveBeenCalled();
  });

  it("says the delete failed and keeps the confirm", async () => {
    render(<DeleteAccountSheet {...base} action={async () => ({ ok: false, error: "failed" })} />);
    type("ลบบัญชี");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "ลบบัญชีถาวร" }));
    });
    expect(screen.getByRole("alert").textContent).toContain("ลบบัญชีไม่สำเร็จ ลองอีกครั้ง");
    expect(screen.getByRole("button", { name: "ลบบัญชีถาวร" })).toBeTruthy();
  });
});

describe("matchesDeletePhrase", () => {
  it("takes either language's phrase: trimmed, NFC, English in any case", () => {
    expect(matchesDeletePhrase("ลบบัญชี")).toBe(true);
    expect(matchesDeletePhrase("  ลบบัญชี  ")).toBe(true);
    expect(matchesDeletePhrase("delete my account")).toBe(true);
    expect(matchesDeletePhrase(" Delete  My ACCOUNT ")).toBe(true);
    expect(matchesDeletePhrase("ลบบัญชีเลย")).toBe(false);
    expect(matchesDeletePhrase("delete account")).toBe(false);
    expect(matchesDeletePhrase("")).toBe(false);
  });
});

describe("AccountDeleted", () => {
  it("says it's done, that Trips keep the records, and leads to sign-in", () => {
    render(<AccountDeleted signInHref="/sign-in" />);
    expect(screen.getByRole("heading", { level: 1, name: "ลบบัญชีแล้ว" })).toBeTruthy();
    expect(screen.getByText(/เก็บรายการเงินไว้ให้สมาชิกคนอื่น/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "ไปหน้าเข้าสู่ระบบ" }).getAttribute("href")).toBe("/sign-in");
  });
});
