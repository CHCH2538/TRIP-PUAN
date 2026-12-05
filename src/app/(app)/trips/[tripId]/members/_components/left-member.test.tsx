// @vitest-environment jsdom
// SUC-26 Left member: the Member sheet's mark-as-left and bring-back, the Left member's own banner,
// and the new Collection's note.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { FormAction } from "../../collections/_components/types";
import { format, getStrings } from "@/strings";

const replace = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace, refresh: vi.fn() }) }));
vi.mock("../actions", () => ({
  cancelMoneyHolderRequestAction: vi.fn(),
  proposeMoneyHolderAction: vi.fn(),
  removeMemberAction: vi.fn(),
}));
const { MemberSheet } = await import("./member-sheet");
const { LeftMemberBanner } = await import("../../../_components/left-member-banner");
const { NewCollectionForm } = await import("../../collections/new/_components/new-collection-form");
type SheetMember = import("./member-sheet").SheetMember;

const t = getStrings().members;
const l = getStrings().leftMember;
const base = "/trips/t1/members";

const member = (overrides: Partial<SheetMember>): SheetMember => ({
  id: "m3",
  name: "บอม",
  isMe: false,
  isCreator: false,
  isMoneyHolder: false,
  isNameOnly: false,
  isPendingMoneyHolder: false,
  hasMoneyRecorded: true,
  ...overrides,
});

const ok = () => vi.fn<FormAction>(async () => ({ ok: true, data: undefined }));

function Screen({
  open,
  step = "actions",
  markLeftAction,
  bringBackAction,
}: {
  open: SheetMember | null;
  step?: "actions" | "leave";
  markLeftAction?: FormAction;
  bringBackAction?: FormAction;
}) {
  return (
    <main>
      <ul>
        {["m1", "m2", "m3"].map((id) => (
          <li key={id}>
            <a href={`${base}?member=${id}`}>{id}</a>
          </li>
        ))}
      </ul>
      <MemberSheet
        tripId="t1"
        basePath={base}
        member={open}
        step={step}
        holderName="แพร"
        isMoneyHolderLocked
        markLeftAction={markLeftAction}
        bringBackAction={bringBackAction}
      />
    </main>
  );
}

beforeAll(() => {
  // The sheet (vaul) asks for these; jsdom has neither.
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

afterEach(() => {
  cleanup();
  replace.mockClear();
});

describe("MemberSheet: mark as left (SUC-26)", () => {
  it("offers it instead of remove when the Member has money recorded", () => {
    render(<Screen open={member({})} markLeftAction={ok()} />);
    const row = screen.getByRole("link", { name: /บันทึกว่าบอมออกจากทริป/ });
    expect(row.getAttribute("href")).toBe(`${base}?member=m3&step=leave`);
    expect(row.textContent).toContain("ลบไม่ได้ เพราะมีรายการเงินแล้ว เงินและยอดของบอมจะอยู่ครบ");
    expect(screen.queryByText(t.sheet.cantRemove)).toBeNull();
  });

  it("keeps remove as it is when nothing is recorded", () => {
    render(<Screen open={member({ hasMoneyRecorded: false })} markLeftAction={ok()} />);
    expect(screen.getByRole("link", { name: /ลบบอมออกจากทริป/ }).getAttribute("href")).toBe(`${base}?member=m3&step=remove`);
    expect(screen.queryByText(/บันทึกว่าบอมออกจากทริป/)).toBeNull();
  });

  it("keeps the old locked row until the page passes the action", () => {
    render(<Screen open={member({})} />);
    expect(screen.getByText(t.sheet.cantRemove)).toBeTruthy();
    expect(screen.queryByText(/บันทึกว่า/)).toBeNull();
  });

  it("says why the Money holder and a pending Money holder can't leave", () => {
    const { rerender } = render(<Screen open={member({ isMoneyHolder: true })} markLeftAction={ok()} />);
    expect(screen.getByText(l.sheet.cantLeave)).toBeTruthy();
    expect(screen.getByText("บอมเป็นคนถือเงิน ต้องอยู่จนเคลียร์เงินเสร็จ")).toBeTruthy();
    rerender(<Screen open={member({ isPendingMoneyHolder: true })} markLeftAction={ok()} />);
    expect(screen.getByText("ยกเลิกคำขอให้บอมเป็นคนถือเงินก่อน")).toBeTruthy();
    // The Trip creator stays, as before.
    rerender(<Screen open={member({ isCreator: true })} markLeftAction={ok()} />);
    expect(screen.getByText(t.sheet.cantRemoveCreator)).toBeTruthy();
  });

  it("confirms with what changes and what stays, not in the danger style, and Cancel takes focus", async () => {
    const { rerender } = render(<Screen open={member({})} markLeftAction={ok()} />);
    await waitFor(() => expect(document.activeElement?.closest("[role=dialog]")).toBeTruthy());
    rerender(<Screen open={member({})} step="leave" markLeftAction={ok()} />);
    expect(screen.getByRole("heading", { name: "บอมออกจากทริปแล้วใช่ไหม" })).toBeTruthy();
    const changes = screen.getByRole("region", { name: l.confirm.changesHeading });
    expect(within(changes).getByText("รายจ่ายใหม่ที่หาร “ทุกคน” จะไม่รวมบอม ถ้าจำเป็นยังติ๊กเลือกเองได้")).toBeTruthy();
    expect(within(changes).getByText("รอบเก็บเงินใหม่จะไม่เก็บจากบอม")).toBeTruthy();
    const stays = screen.getByRole("region", { name: l.confirm.staysHeading });
    expect(within(stays).getByText("เงินที่บอมจ่ายเข้ากองกลาง ยังอยู่ในบันทึกกองกลาง")).toBeTruthy();
    expect(within(stays).getByText("ยอดของบอมยังนับตอนเคลียร์เงิน")).toBeTruthy();
    expect(screen.getByText("ถ้าบันทึกผิด เอาบอมกลับเข้าทริปได้ทุกเมื่อ")).toBeTruthy();
    expect(screen.getByRole("button", { name: l.confirm.submit }).className).not.toContain("bg-tomato");
    expect(document.activeElement).toBe(screen.getByRole("button", { name: l.confirm.cancel }));
  });

  it("posts tripId and memberId, closes, then confirms in a toast", async () => {
    const action = ok();
    const { rerender } = render(<Screen open={member({})} step="leave" markLeftAction={action} />);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: l.confirm.submit })));
    const data = action.mock.calls[0]![1];
    expect(data.get("tripId")).toBe("t1");
    expect(data.get("memberId")).toBe("m3");
    expect(replace).toHaveBeenCalledWith(base, { scroll: false });
    rerender(<Screen open={null} markLeftAction={action} />);
    await waitFor(() => expect(screen.getByText("บันทึกว่าบอมออกจากทริปแล้ว")).toBeTruthy(), { timeout: 3000 });
    expect(document.activeElement?.textContent).toBe("m3");
  });

  it("stays open with the reason when it fails or isn't allowed", async () => {
    const failed: FormAction = async () => ({ ok: false, error: "failed" });
    const { rerender } = render(<Screen open={member({})} step="leave" markLeftAction={failed} />);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: l.confirm.submit })));
    expect(screen.getByRole("alert").textContent).toBe(t.errors.failed);
    expect(replace).not.toHaveBeenCalled();
    const forbidden: FormAction = async () => ({ ok: false, error: "forbidden" });
    rerender(<Screen open={member({})} step="leave" markLeftAction={forbidden} />);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: l.confirm.submit })));
    expect(screen.getByRole("alert").textContent).toBe(t.errors.forbidden.title + t.errors.forbidden.body);
    expect(screen.getByRole("button", { name: t.errors.forbidden.action })).toBeTruthy();
  });
});

describe("MemberSheet: a Left member (SUC-26)", () => {
  const bom = member({ isLeft: true });

  it("says they left in words, offers bring back, and nothing else", () => {
    render(<Screen open={bom} markLeftAction={ok()} bringBackAction={ok()} />);
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText(l.pill)).toBeTruthy();
    expect(within(dialog).getByText("เงินและยอดของบอมยังอยู่ในทริป")).toBeTruthy();
    expect(within(dialog).queryByText(t.sheet.askHolder)).toBeNull();
    expect(within(dialog).queryByText(/ลบ/)).toBeNull();
    expect(within(dialog).getByRole("button", { name: "เอาบอมกลับเข้าทริป" })).toBeTruthy();
  });

  it("brings them back in one press, then confirms", async () => {
    const action = ok();
    const { rerender } = render(<Screen open={bom} bringBackAction={action} />);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "เอาบอมกลับเข้าทริป" })));
    expect(action.mock.calls[0]![1].get("memberId")).toBe("m3");
    expect(replace).toHaveBeenCalledWith(base, { scroll: false });
    rerender(<Screen open={null} bringBackAction={action} />);
    await waitFor(() => expect(screen.getByText("บอมกลับเข้าทริปแล้ว")).toBeTruthy(), { timeout: 3000 });
  });

  it("offers no bring back for someone who deleted their account, and says why (SUC-54)", () => {
    render(<Screen open={member({ isLeft: true, isDeletedAccount: true })} bringBackAction={ok()} />);
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).queryByRole("button", { name: "เอาบอมกลับเข้าทริป" })).toBeNull();
    expect(within(dialog).getByText(l.sheet.cantBringBackDeleted)).toBeTruthy();
  });

  it("explains a refusal because the account was deleted since the screen opened (SUC-54)", async () => {
    const refused: FormAction = async () => ({ ok: false, error: "invalid", issues: [{ path: "memberId", code: "account_deleted" }] });
    render(<Screen open={bom} bringBackAction={refused} />);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "เอาบอมกลับเข้าทริป" })));
    expect(screen.getByRole("alert").textContent).toBe(l.sheet.cantBringBackDeleted);
    expect(replace).not.toHaveBeenCalled();
  });

  it("never opens the leave step for someone already Left", () => {
    render(<Screen open={bom} step="leave" markLeftAction={ok()} bringBackAction={ok()} />);
    expect(screen.queryByRole("heading", { name: /ใช่ไหม/ })).toBeNull();
    expect(screen.getByRole("heading", { name: "บอม" })).toBeTruthy();
  });
});

describe("LeftMemberBanner", () => {
  it("says the Trip is view-only for them and links to their Balance, with its word", () => {
    render(<LeftMemberBanner balanceSatang={-45_000} balanceHref="/trips/t1/balance/m3" />);
    expect(screen.getByText(l.banner.title)).toBeTruthy();
    expect(screen.getByText(l.banner.body)).toBeTruthy();
    const link = screen.getByRole("link");
    expect(link.getAttribute("href")).toBe("/trips/t1/balance/m3");
    expect(link.textContent).toBe("ยอดของฉัน−฿450ต้องจ่าย");
  });

  it("shows money paid in with no sign before anything is shared, and nothing recorded in words", () => {
    const { rerender } = render(<LeftMemberBanner balanceSatang={120_000} hasShares={false} balanceHref="/b" />);
    expect(screen.getByRole("link").textContent).toBe("ยอดของฉัน฿1,200");
    rerender(<LeftMemberBanner balanceSatang={null} balanceHref="/b" />);
    expect(screen.getByRole("link").textContent).toBe("ยอดของฉันยังไม่มีรายการเงิน");
  });

  it("has no Balance row on the Balance screen itself", () => {
    render(<LeftMemberBanner balanceSatang={120_000} />);
    expect(screen.queryByRole("link")).toBeNull();
  });
});

describe("NewCollectionForm with Left members", () => {
  it("names who this Collection leaves out", () => {
    render(
      <NewCollectionForm
        members={[{ memberId: "m1", displayName: "ต้น" }]}
        leftMembers={[
          { memberId: "m3", displayName: "บอม" },
          { memberId: "m5", displayName: "นุ่น" },
        ]}
        collectionNumber={2}
        action={async () => ({ ok: true, data: undefined })}
      />,
    );
    expect(screen.getByText(format(l.newCollectionNote, { names: "บอม, นุ่น" }))).toBeTruthy();
  });
});
