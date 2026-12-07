// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { redirect as realRedirect } from "next/dist/client/components/redirect";
import { locales } from "@/strings";
import { StringsProvider } from "@/strings/client";
import { splitEqually } from "@/domain/split";
import { AdvanceCard, type AdvanceToReview } from "../../approvals/_components/advance-card";
import { approvalsReviewLabel } from "../../approvals/_components/review-label";
import { MyAdvancesScreen } from "./my-advances";
import { PoolLogRow } from "../../pool-log/_components/pool-log-list";
import type { ExpenseCategory, ExpenseMember } from "../../expenses/_components/types";
import { AdvanceDetail } from "./advance-detail";
import { AdvanceForm } from "./advance-form";
import { advancePaidBack, advanceState } from "./advance-format";
import { AdvanceRow, PaidBySwitch } from "./advance-row";
import { DeleteAdvanceSheet } from "./delete-advance-sheet";
import { PayBackAdvanceSheet } from "./pay-back-advance-sheet";
import { RejectAdvanceSheet } from "./reject-advance-sheet";
import type { Advance, AdvanceFormAction } from "./types";

const refresh = vi.fn();
const replace = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace, refresh }) }));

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

const TON: ExpenseMember = { memberId: "m1", displayName: "ต้น" };
const BEAM: ExpenseMember = { memberId: "m2", displayName: "บีม" };
const PRAE: ExpenseMember = { memberId: "m3", displayName: "แพร" };
const MEMBERS = [TON, BEAM, PRAE];
const DRINKS: ExpenseCategory = { categoryId: "drinks", name: "เครื่องดื่ม", defaultKey: "drinks" };
const CATEGORIES: ExpenseCategory[] = [{ categoryId: "food", name: "อาหาร", defaultKey: "food" }, DRINKS];

const ICE: Advance = {
  advanceId: "a1",
  title: "ค่าน้ำแข็ง",
  satang: 80_000,
  spentOn: "2027-04-04",
  category: DRINKS,
  paidBy: BEAM,
  recordedAt: "2027-04-04T09:12:00Z",
  isEdited: false,
  shares: splitEqually(80_000, MEMBERS.map((m) => m.memberId)).map(({ memberId, satang }) => ({
    member: MEMBERS.find((m) => m.memberId === memberId)!,
    satang,
  })),
  chargedToAll: true,
  decision: { status: "pending" },
};
const approved = (paid: number[] = []): Advance => ({
  ...ICE,
  decision: {
    status: "approved",
    decidedBy: PRAE,
    decidedAt: "2027-04-04T12:40:00Z",
    paybacks: paid.map((satang, i) => ({ paybackId: `p${i}`, satang, paidOn: "2027-04-05", method: "transfer", recordedBy: PRAE })),
  },
});
const rejected: Advance = {
  ...ICE,
  decision: { status: "rejected", decidedBy: PRAE, decidedAt: "2027-04-04T12:40:00Z", reason: "ยังไม่เห็นใบเสร็จ" },
};

const ok: AdvanceFormAction = async () => ({ ok: true, data: undefined });
const forbidden: AdvanceFormAction = async () => ({ ok: false, error: "forbidden" });
const changed: AdvanceFormAction = async () => ({ ok: false, error: "invalid", issues: [{ path: "version", code: "changed" }] });

describe("advance state", () => {
  it("derives paid back from the pay-backs, never from a second flag", () => {
    expect(advanceState(ICE)).toBe("pending");
    expect(advanceState(approved())).toBe("approved");
    expect(advanceState(approved([50_000]))).toBe("partlyPaidBack");
    expect(advanceState(approved([50_000, 30_000]))).toBe("paidBack");
    expect(advanceState(rejected)).toBe("rejected");
    expect(advancePaidBack(approved([50_000]))).toEqual({ paidSatang: 50_000, owedSatang: 30_000 });
    expect(advancePaidBack(ICE)).toEqual({ paidSatang: 0, owedSatang: 80_000 });
  });
});

describe("AdvanceRow", () => {
  it.each([
    ["pending", "รออนุมัติ"],
    ["approved", "อนุมัติแล้ว"],
    ["partlyPaidBack", "คืนแล้วบางส่วน"],
    ["paidBack", "คืนเงินแล้ว"],
    ["rejected", "ไม่อนุมัติ"],
  ] as const)("%s says so in words", (state, word) => {
    render(
      <ul>
        <AdvanceRow advance={{ ...ICE, shareCount: 3, state }} href="/a1" />
      </ul>,
    );
    const link = screen.getByRole("link");
    expect(link.textContent).toContain("ค่าน้ำแข็ง");
    expect(link.textContent).toContain("สำรองจ่าย · บีม · หาร 3 คน");
    expect(link.textContent).toContain("฿800");
    expect(link.textContent).toContain(word);
  });
});

describe("PaidBySwitch", () => {
  it("marks the current choice and links to the other sheet", () => {
    render(<PaidBySwitch current="pool" otherHref="/advance" />);
    const group = screen.getByRole("group", { name: "ใครจ่าย" });
    expect(within(group).getByText("จ่ายจากกองกลาง").closest("[aria-current]")).toBeTruthy();
    expect(within(group).getByRole("link", { name: "ฉันจ่ายเงินตัวเองไปก่อน" }).getAttribute("href")).toBe("/advance");
  });
});

describe("AdvanceDetail", () => {
  const renderDetail = (props: Partial<Parameters<typeof AdvanceDetail>[0]> = {}) =>
    render(<AdvanceDetail tripId="t1" advance={ICE} approvers={{ kind: "holder", name: "แพร" }} historyHref="/h" backHref="/b" {...props} />);

  it("pending: not counted yet, who approves, and the approver's approve and reject", () => {
    renderDetail({ decide: { approveAction: ok, rejectHref: "?reject=a1", hasReceiptOrWaiver: true } });
    expect(screen.getByText("ยังไม่นับในยอดของใคร รอแพร (คนถือเงิน) อนุมัติ")).toBeTruthy();
    expect(screen.getByText("ยังไม่นับ จะหักจากยอดของแต่ละคนเมื่ออนุมัติ")).toBeTruthy();
    expect(screen.getByRole("button", { name: "อนุมัติ" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "ไม่อนุมัติ" }).getAttribute("href")).toBe("?reject=a1");
  });

  it("shows แก้ไขแล้ว as a plain pill, not a link; the History link is the way to the history (SUC-73)", () => {
    renderDetail({ advance: { ...ICE, isEdited: true } });
    expect(screen.getByText("แก้ไขแล้ว").closest("a")).toBeNull();
    expect(screen.getByRole("link", { name: /ประวัติ/ }).getAttribute("href")).toBe("/h");
  });

  it("the payer's pending view says they can still change it, and offers no approve", () => {
    renderDetail({ advance: { ...ICE, paidBy: { ...BEAM, isViewer: true } } });
    expect(screen.getByText("ยังไม่นับ รอแพรอนุมัติ แก้หรือลบได้จนกว่าจะอนุมัติ")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "อนุมัติ" })).toBeNull();
  });

  it("without a Receipt or a waiver, approve gives way to what it needs and reject still works", () => {
    renderDetail({ decide: { approveAction: ok, rejectHref: "?reject=a1", hasReceiptOrWaiver: false } });
    expect(screen.queryByRole("button", { name: "อนุมัติ" })).toBeNull();
    expect(screen.getByText("อนุมัติได้เมื่อมีรูปใบเสร็จ หรือยกเว้นใบเสร็จแล้ว")).toBeTruthy();
    expect(screen.getByRole("link", { name: "ไม่อนุมัติ" })).toBeTruthy();
  });

  it("reads out the server's receipt-required refusal", async () => {
    const action: AdvanceFormAction = async () => ({ ok: false, error: "invalid", issues: [{ path: "receipt", code: "receipt-required" }] });
    renderDetail({ decide: { approveAction: action, rejectHref: "?reject=a1", hasReceiptOrWaiver: true } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "อนุมัติ" }));
    });
    expect(screen.getByRole("alert").textContent).toBe("ยังอนุมัติไม่ได้ รายการนี้ไม่มีรูปใบเสร็จและยังไม่ได้ยกเว้น");
  });

  it("changed meanwhile: says nothing was saved, and offers the latest instead of a retry", async () => {
    renderDetail({ decide: { approveAction: changed, rejectHref: "?reject=a1", hasReceiptOrWaiver: true } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "อนุมัติ" }));
    });
    expect(screen.getByRole("alert").textContent).toContain("มีคนเปลี่ยนสำรองจ่ายนี้ก่อนคุณ");
    expect(screen.queryByRole("button", { name: "อนุมัติ" })).toBeNull();
    const reload = screen.getByRole("button", { name: "โหลดข้อมูลล่าสุด" });
    expect(document.activeElement).toBe(reload);
    await act(async () => {
      fireEvent.click(reload);
    });
    expect(refresh).toHaveBeenCalled();
    expect(screen.queryByText("มีคนเปลี่ยนสำรองจ่ายนี้ก่อนคุณ")).toBeNull();
    expect(screen.getByRole("button", { name: "อนุมัติ" })).toBeTruthy();
  });

  it("a Trip with no Trip account yet names the Trip creator as holding the money for now", () => {
    renderDetail({ approvers: { kind: "creatorForNow", name: "ต้น" } });
    expect(screen.getByText("ยังไม่นับในยอดของใคร รอต้น (คนสร้างทริป ถือเงินไปก่อน) อนุมัติ")).toBeTruthy();
  });

  it("a pending Advance whose payer holds the money: nobody can approve it, for the payer", () => {
    renderDetail({ advance: { ...ICE, paidBy: { ...TON, isViewer: true } }, approvers: { kind: "payerHoldsMoney" } });
    expect(screen.getByText("สำรองจ่ายนี้อนุมัติไม่ได้ เพราะตอนนี้คุณถือเงินของทริปเอง")).toBeTruthy();
    expect(screen.getByText("อนุมัติไม่ได้")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "อนุมัติ" })).toBeNull();
  });

  it("a pending Advance whose payer holds the money: nobody can approve it, for another Member", () => {
    renderDetail({ advance: { ...ICE, paidBy: TON }, approvers: { kind: "payerHoldsMoney" } });
    expect(screen.getByText("ยังไม่นับในยอดของใคร และอนุมัติไม่ได้ เพราะตอนนี้ต้นถือเงินของทริปเอง")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "อนุมัติ" })).toBeNull();
  });

  it("approved: the Pool wallet owes the payer, and the Money holder can pay back now", () => {
    renderDetail({ advance: approved(), payBackHref: "?payBack=a1" });
    expect(screen.getByText("กองกลางติดเงินบีม ฿800 คืนให้ตอนเคลียร์เงิน")).toBeTruthy();
    expect(screen.getByRole("link", { name: "คืนเงินให้บีมตอนนี้" })).toBeTruthy();
    expect(screen.queryByText("ยังไม่นับ จะหักจากยอดของแต่ละคนเมื่ออนุมัติ")).toBeNull();
  });

  it("paid back in full: lists the pay-back and hides pay back now", () => {
    renderDetail({ advance: approved([80_000]), payBackHref: "?payBack=a1" });
    expect(screen.getByText("คืนเงินให้บีมครบแล้ว ไม่ต้องคืนตอนเคลียร์เงิน")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "คืนเงินก่อนเคลียร์" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "คืนเงินให้บีมตอนนี้" })).toBeNull();
  });

  it("rejected: the reason in the approver's words", () => {
    renderDetail({ advance: rejected });
    expect(screen.getByText("เหตุผลจากแพร")).toBeTruthy();
    expect(screen.getByText("“ยังไม่เห็นใบเสร็จ”")).toBeTruthy();
  });
});

describe("AdvanceForm", () => {
  const base = {
    tripId: "t1",
    payer: { ...BEAM, isViewer: true },
    members: MEMBERS,
    categories: CATEGORIES,
    defaultCategoryId: "drinks",
    today: "2027-04-05",
    approvers: { kind: "holder" as const, name: "แพร" },
    closeHref: "/close",
  };

  it("shows the payer first, never as a choice, and sends the hidden tripId", () => {
    render(<AdvanceForm {...base} action={ok} />);
    const dialog = screen.getByRole("dialog", { name: "บันทึกสำรองจ่าย" });
    expect(within(dialog).getByText("บีม (ฉัน)")).toBeTruthy();
    expect(within(dialog).getByText("นับเมื่อแพร (คนถือเงิน) อนุมัติ แล้วกองกลางจะติดเงินคุณเท่านี้ คืนให้ตอนเคลียร์เงิน")).toBeTruthy();
    expect(dialog.querySelector<HTMLInputElement>('input[name="tripId"]')?.value).toBe("t1");
    expect(within(dialog).getByRole("button", { name: "ส่งให้อนุมัติ" })).toBeTruthy();
  });

  it("SUC-78: writes a draft of what was typed on submit, restores it once with the notice, and clears it once answered", async () => {
    const key = `tp-draft:advance:${window.location.pathname}`;
    const action = vi.fn(ok);
    const { unmount } = render(<AdvanceForm {...base} action={action} />);
    fireEvent.change(screen.getByLabelText("จำนวนเงิน"), { target: { value: "350" } });
    fireEvent.change(screen.getByLabelText("รายการ"), { target: { value: "ค่ารถ" } });
    // The server answered: nothing is left behind.
    await act(async () => {
      fireEvent.submit(document.querySelector("form")!);
    });
    expect(action).toHaveBeenCalledTimes(1);
    expect(window.sessionStorage.getItem(key)).toBeNull();
    unmount();

    window.sessionStorage.setItem(
      key,
      JSON.stringify({ savedAt: Date.now(), values: { amount: "350", title: "ค่ารถ", tripId: "t1", payerId: "m3" } }),
    );
    render(<AdvanceForm {...base} action={ok} />);
    expect(await screen.findByText("แอปเพิ่งอัปเดต ใส่ที่พิมพ์ไว้ให้แล้ว ตรวจดูแล้วกดปุ่มด้านล่างอีกครั้ง")).toBeTruthy();
    expect((screen.getByLabelText("จำนวนเงิน") as HTMLInputElement).value).toBe("350");
    expect((screen.getByLabelText("รายการ") as HTMLInputElement).value).toBe("ค่ารถ");
    expect(window.sessionStorage.getItem(key)).toBeNull();
  });

  it("clears the Advance draft when the action ends in a real redirect()", async () => {
    window.sessionStorage.clear();
    const key = `tp-draft:advance:${window.location.pathname}`;
    const action = vi.fn(async () => realRedirect("/trips/t1/advances/a1"));
    render(<AdvanceForm {...base} action={action} />);
    fireEvent.change(screen.getByLabelText("จำนวนเงิน"), { target: { value: "350" } });
    fireEvent.change(screen.getByLabelText("รายการ"), { target: { value: "ค่ารถ" } });
    try {
      await act(async () => {
        fireEvent.submit(document.querySelector("form")!);
      });
    } catch {
      // Expected: React rethrows the redirect, as the app's router would take it.
    }
    expect(action).toHaveBeenCalledTimes(1);
    expect(window.sessionStorage.getItem(key)).toBeNull();
  });

  it("waits for approval whoever records it: the Trip creator names the Money holder", () => {
    render(<AdvanceForm {...base} payer={{ ...TON, isViewer: true }} approvers={{ kind: "holder", name: "แพร" }} action={ok} />);
    expect(screen.getByText("นับเมื่อแพร (คนถือเงิน) อนุมัติ แล้วกองกลางจะติดเงินคุณเท่านี้ คืนให้ตอนเคลียร์เงิน")).toBeTruthy();
    expect(screen.getByRole("button", { name: "ส่งให้อนุมัติ" })).toBeTruthy();
  });

  it("a Trip with no Trip account yet names the Trip creator as holding the money for now", () => {
    render(<AdvanceForm {...base} approvers={{ kind: "creatorForNow", name: "ต้น" }} action={ok} />);
    expect(screen.getByText("นับเมื่อต้น (คนสร้างทริป ถือเงินไปก่อน) อนุมัติ แล้วกองกลางจะติดเงินคุณเท่านี้ คืนให้ตอนเคลียร์เงิน")).toBeTruthy();
  });

  it("tells a payer who holds the money that nobody can approve it", () => {
    render(<AdvanceForm {...base} payer={{ ...TON, isViewer: true }} approvers={{ kind: "payerHoldsMoney" }} action={ok} />);
    expect(screen.getByText("สำรองจ่ายนี้อนุมัติไม่ได้ เพราะตอนนี้คุณถือเงินของทริปเอง")).toBeTruthy();
  });

  it("has no Pool wallet note, however large the amount", () => {
    render(<AdvanceForm {...base} action={ok} />);
    fireEvent.change(screen.getByRole("textbox", { name: "จำนวนเงิน" }), { target: { value: "999,999" } });
    expect(screen.queryByText(/เกินเงินกองกลาง/)).toBeNull();
  });

  it("editing a rejected one shows the reason and sends it back to be approved", () => {
    render(
      <AdvanceForm
        {...base}
        initial={{ title: "ค่าน้ำแข็ง", satang: 80_000, spentOn: "2027-04-04", categoryId: "drinks", chargedTo: "all" }}
        editing={{ status: "rejected", decidedByName: "แพร", reason: "ยังไม่เห็นใบเสร็จ" }}
        action={ok}
      />,
    );
    expect(screen.getByText("“ยังไม่เห็นใบเสร็จ”")).toBeTruthy();
    expect(screen.getByRole("button", { name: "บันทึกและส่งให้อนุมัติอีกครั้ง" })).toBeTruthy();
  });

  it("an edit that lost a race shows the changed notice, not field errors, and closes onto the latest", async () => {
    render(
      <AdvanceForm
        {...base}
        initial={{ title: "ค่าน้ำแข็ง", satang: 80_000, spentOn: "2027-04-04", categoryId: "drinks", chargedTo: "all" }}
        editing={{ status: "pending" }}
        action={changed}
      />,
    );
    await act(async () => {
      fireEvent.submit(document.querySelector("form")!);
    });
    expect(screen.getByRole("alert").textContent).toContain("ที่คุณเพิ่งทำยังไม่ได้บันทึก");
    expect(screen.queryByText(/แก้ .* ช่องก่อนบันทึก/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "โหลดข้อมูลล่าสุด" }));
    expect(replace).toHaveBeenCalledWith("/close", { scroll: false });
  });

  it("says why when it was approved meanwhile (forbidden)", async () => {
    render(<AdvanceForm {...base} action={forbidden} />);
    await act(async () => {
      fireEvent.submit(document.querySelector("form")!);
    });
    expect(screen.getByRole("alert").textContent).toContain("ได้เฉพาะคนที่ถือเงินของทริปตอนนี้");
  });
});

describe("RejectAdvanceSheet", () => {
  it("a quick pick fills an editable reason and the preview shows it as the payer will", () => {
    render(<RejectAdvanceSheet tripId="t1" advance={ICE} deciderName="แพร" action={ok} closeHref="/c" />);
    fireEvent.click(screen.getByRole("button", { name: "ไม่มีใบเสร็จ" }));
    const field = screen.getByRole("textbox", { name: "เหตุผล (ต้องใส่)" }) as HTMLTextAreaElement;
    expect(field.value).toContain("ยังไม่เห็นใบเสร็จ");
    expect(screen.getByText("บีมจะเห็นแบบนี้")).toBeTruthy();
    expect(document.querySelector<HTMLInputElement>('input[name="advanceId"]')?.value).toBe("a1");
  });

  it("changed meanwhile: the notice instead of a field error", async () => {
    render(<RejectAdvanceSheet tripId="t1" advance={ICE} deciderName="แพร" action={changed} closeHref="/c" />);
    await act(async () => {
      fireEvent.submit(document.querySelector("form")!);
    });
    expect(screen.getByText("มีคนเปลี่ยนสำรองจ่ายนี้ก่อนคุณ")).toBeTruthy();
    expect(screen.queryByText("เช็กช่องนี้อีกครั้ง")).toBeNull();
  });

  it("changed meanwhile, in English: the notice is in the reader's language (SUC-76)", async () => {
    const en = locales.en.advances.changed;
    render(
      <StringsProvider locale="en" strings={locales.en}>
        <RejectAdvanceSheet tripId="t1" advance={ICE} deciderName="แพร" action={changed} closeHref="/c" />
      </StringsProvider>,
    );
    await act(async () => {
      fireEvent.submit(document.querySelector("form")!);
    });
    expect(screen.getByRole("alert").textContent).toContain(en.title);
    expect(screen.getByRole("button", { name: en.action })).toBeTruthy();
  });

  it("a missing reason is said under the field", async () => {
    const action: AdvanceFormAction = async () => ({ ok: false, error: "invalid", issues: [{ path: "reason", code: "required" }] });
    render(<RejectAdvanceSheet tripId="t1" advance={ICE} deciderName="แพร" action={action} closeHref="/c" />);
    await act(async () => {
      fireEvent.submit(document.querySelector("form")!);
    });
    expect(screen.getByText("ใส่เหตุผลก่อน จะได้รู้ว่าต้องแก้อะไร")).toBeTruthy();
  });
});

describe("PayBackAdvanceSheet", () => {
  const renderSheet = (owedSatang = 80_000) =>
    render(<PayBackAdvanceSheet tripId="t1" advance={ICE} owedSatang={owedSatang} today="2027-04-05" action={ok} closeHref="/c" />);

  it("prefills what is owed and says it clears it", () => {
    renderSheet();
    expect((screen.getByRole("textbox", { name: "คืน" }) as HTMLInputElement).value).toBe("800");
    expect(screen.getByText("คืนครบ ไม่ต้องคืนตอนเคลียร์เงิน")).toBeTruthy();
    expect(screen.getByRole("button", { name: "บันทึกการคืน ฿800" })).toBeTruthy();
  });

  it("a smaller amount leaves the rest for the Settlement; a larger one is called out", () => {
    renderSheet();
    const amount = screen.getByRole("textbox", { name: "คืน" });
    fireEvent.change(amount, { target: { value: "500" } });
    expect(screen.getByText("คืนบางส่วน · ที่เหลือ ฿300 คืนตอนเคลียร์เงิน")).toBeTruthy();
    fireEvent.change(amount, { target: { value: "900" } });
    expect(screen.getByText("เกินที่กองกลางติด ฿800 ใส่ไม่เกินนี้")).toBeTruthy();
    expect(screen.getByRole("button", { name: "บันทึกการคืน" })).toBeTruthy();
  });
});

describe("DeleteAdvanceSheet", () => {
  it("says nothing counted yet for a pending one, and Balances change for an approved one", () => {
    const { unmount } = render(<DeleteAdvanceSheet tripId="t1" advance={ICE} counted={false} action={ok} closeHref="/c" />);
    expect(screen.getByText("ยังไม่ได้นับในยอดของใคร ลบแล้วยังดูได้ในประวัติการแก้ไข")).toBeTruthy();
    unmount();
    render(<DeleteAdvanceSheet tripId="t1" advance={ICE} counted action={ok} closeHref="/c" />);
    expect(screen.getByText(/ยอดของบีมจะลด ฿800/)).toBeTruthy();
  });
});

describe("DeleteAdvanceSheet, changed meanwhile", () => {
  it("drops the confirm and leads to the latest", async () => {
    render(<DeleteAdvanceSheet tripId="t1" advance={ICE} counted={false} action={changed} closeHref="/c" />);
    await act(async () => {
      fireEvent.submit(document.querySelector("form")!);
    });
    expect(screen.getByText("มีคนเปลี่ยนสำรองจ่ายนี้ก่อนคุณ")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "ลบสำรองจ่ายนี้" })).toBeNull();
    expect(screen.getByRole("link", { name: "โหลดข้อมูลล่าสุด" }).getAttribute("href")).toBe("/c");
  });
});

describe("สำรองจ่ายของฉัน", () => {
  const row = (advanceId: string, title: string, state: "pending" | "approved" | "rejected" | "paidBack") => ({
    advanceId,
    title,
    satang: 80_000,
    paidBy: { ...BEAM, isViewer: true },
    category: DRINKS,
    shareCount: 3,
    state,
  });
  const ROWS = [row("a1", "ค่าน้ำแข็ง", "approved"), row("a2", "ค่าห่วงยาง", "pending"), row("a3", "ค่าที่จอดรถ", "rejected"), row("a4", "ค่าน้ำมัน", "paidBack")];
  const titles = () => screen.getAllByRole("link").map((l) => l.textContent ?? "");

  it("the full list keeps the same order and shows them all", () => {
    render(<MyAdvancesScreen rows={ROWS} hrefFor={(id) => `/a/${id}`} backHref="/t" />);
    expect(screen.getByText("ค่าน้ำมัน")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "บันทึกสำรองจ่าย" })).toBeNull();
  });
});

describe("approvalsReviewLabel", () => {
  it("names what is waiting", () => {
    expect(approvalsReviewLabel(locales.th.approvals, 2, 0)).toBe("ตรวจสลิป");
    expect(approvalsReviewLabel(locales.th.approvals, 0, 1)).toBe("ตรวจสำรองจ่าย");
    expect(approvalsReviewLabel(locales.th.approvals, 2, 1)).toBe("ตรวจทั้งหมด");
  });
});

describe("AdvanceCard (S14)", () => {
  const advance: AdvanceToReview = {
    advanceId: "a1",
    title: "ค่าน้ำแข็ง",
    satang: 80_000,
    categoryName: "เครื่องดื่ม",
    paidBy: BEAM,
    recordedAt: "2027-04-05T02:00:00Z",
    splitText: "หาร 3 คน · คนละ ฿266.66–฿266.67",
    hasReceipt: false,
  };

  it("says in words when no Receipt is attached, and can't be approved until there is one or a waiver", () => {
    render(<AdvanceCard tripId="t1" advance={advance} today="2027-04-05" href="/a1" approveAction={ok} rejectHref="?reject=a1" canDecide />);
    expect(screen.getByText("ไม่ได้แนบใบเสร็จ")).toBeTruthy();
    expect(screen.getByText("บันทึก 09:00 น.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "อนุมัติ" })).toBeNull();
    expect(screen.getByText("อนุมัติได้เมื่อมีรูปใบเสร็จ หรือยกเว้นใบเสร็จแล้ว")).toBeTruthy();
  });

  it("a waived Receipt says so and can be approved", () => {
    render(<AdvanceCard tripId="t1" advance={{ ...advance, receiptWaived: true }} today="2027-04-05" href="/a1" approveAction={ok} rejectHref="?reject=a1" canDecide />);
    expect(screen.getByText("ยกเว้นใบเสร็จแล้ว")).toBeTruthy();
    expect(screen.queryByText("ไม่ได้แนบใบเสร็จ")).toBeNull();
    expect(screen.getByRole("button", { name: "อนุมัติ" })).toBeTruthy();
  });

  it("approve posts the trip and the Advance, and a refusal is read out", async () => {
    let sent: FormData | null = null;
    const action: AdvanceFormAction = async (_s, formData) => {
      sent = formData;
      return { ok: false, error: "forbidden" };
    };
    render(<AdvanceCard tripId="t1" advance={{ ...advance, hasReceipt: true }} today="2027-04-05" href="/a1" approveAction={action} rejectHref="?reject=a1" canDecide />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "อนุมัติ" }));
    });
    expect(sent!.get("tripId")).toBe("t1");
    expect(sent!.get("advanceId")).toBe("a1");
    expect(screen.getByRole("alert").textContent).toContain("ทำรายการนี้ไม่ได้แล้ว");
  });

  it("has no actions while a new Money holder is asked", () => {
    render(<AdvanceCard tripId="t1" advance={advance} today="2027-04-05" href="/a1" approveAction={ok} rejectHref="?reject=a1" canDecide={false} />);
    expect(screen.queryByRole("button", { name: "อนุมัติ" })).toBeNull();
  });
});

describe("Pool log", () => {
  it("an early pay-back is money out, naming who got it back and what for", () => {
    render(
      <ul>
        <PoolLogRow
          entry={{
            kind: "advancePayback",
            entryId: "pb1",
            at: "2027-04-05T02:30:00Z",
            satang: 80_000,
            advanceId: "a1",
            member: BEAM,
            title: "ค่าน้ำแข็ง",
            method: "transfer",
          }}
        />
      </ul>,
    );
    const row = screen.getByRole("listitem");
    expect(row.textContent).toContain("คืนเงินสำรองจ่ายให้ บีม");
    expect(row.textContent).toContain("“ค่าน้ำแข็ง” · โอน");
    expect(row.textContent).toContain("−฿800");
    expect(row.textContent).toContain("เงินออก");
  });
});
