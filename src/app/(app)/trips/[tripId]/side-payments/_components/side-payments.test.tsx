// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { format, getStrings } from "@/strings";
import { StringsProvider } from "@/strings/client";
import { ChooseBills, type ChooseGroup } from "./choose-bills";
import { PaymentView, type PaymentData } from "./payment-view";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }) }));
// SUC-99: StringsProvider joins glossary terms with U+2060; match the plain catalogue text, as the other language tests do.
vi.mock("@/strings/keep-together", async (original) => ({ ...(await original<typeof import("@/strings/keep-together")>()), keepCatalogueTogether: <T,>(catalogue: T) => catalogue }));

beforeAll(() => {
  // Radix reads sizes with ResizeObserver, which jsdom lacks.
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});
afterEach(cleanup);
const t = getStrings().sidePayments;

const bill = (n: number, inPayment = false) => ({ sideExpenseId: `s${n}`, title: `บิล ${n}`, spentOn: "2027-01-01", shareCount: 2, satang: 5_000, inPayment });
const group = (bills = [bill(1), bill(2), bill(3, true)], alsoOwesMeSatang = 0): ChooseGroup => ({ payeeId: "m2", payeeName: "แพร", bills, alsoOwesMeSatang });

describe("ChooseBills", () => {
  it("starts with nothing ticked: the button is disabled and says to tick first", () => {
    render(<ChooseBills groups={[group()]} canPay settlementStarted={false} createAction={vi.fn()} />);
    expect(screen.getByRole("group", { name: format(t.choose.groupName, { name: "แพร" }) })).toBeTruthy();
    const button = screen.getByRole("button", { name: t.choose.payEmpty }) as HTMLButtonElement;
    expect(button.getAttribute("aria-disabled")).toBe("true");
    expect(screen.getByText(format(t.choose.selected, { k: 0, n: 3 }))).toBeTruthy();
  });

  it("starts the preselected payee's free bills ticked, lists them first, and leaves the others empty", () => {
    const other: ChooseGroup = { ...group(), payeeId: "m5", payeeName: "ต้น" };
    const { container } = render(<ChooseBills groups={[other, group()]} preselectPayeeId="m2" canPay settlementStarted={false} createAction={vi.fn()} />);
    const names = [...container.querySelectorAll("h2")].map((h) => h.textContent);
    expect(names).toEqual([format(t.choose.groupName, { name: "แพร" }), format(t.choose.groupName, { name: "ต้น" })]);
    expect(screen.getAllByText(format(t.choose.selected, { k: 2, n: 3 })).length).toBe(1);
    expect(screen.getAllByText(format(t.choose.selected, { k: 0, n: 3 })).length).toBe(1);
    const sent = [...container.querySelectorAll<HTMLInputElement>('input[type="hidden"][name]')].map((i) => i.value);
    expect(sent).toEqual(["s1", "s2"]);
  });

  it("totals the ticked bills on the button and sends only their IDs", async () => {
    const action = vi.fn(async () => ({ ok: true as const, data: undefined }));
    const { container } = render(<ChooseBills groups={[group()]} canPay settlementStarted={false} createAction={action} />);
    fireEvent.click(screen.getByRole("checkbox", { name: /บิล 1/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: /บิล 2/ }));
    const pay = screen.getByRole("button", { name: format(t.choose.pay, { name: "แพร", amount: "฿100" }) }) as HTMLButtonElement;
    expect(pay.getAttribute("aria-disabled")).toBeNull();
    const sent = [...container.querySelectorAll<HTMLInputElement>('input[type="hidden"][name]')].map((i) => [i.name, i.value]);
    expect(sent).toEqual([["sideExpenseId", "s1"], ["sideExpenseId", "s2"]]);
    fireEvent.click(pay);
    await waitFor(() => expect(action).toHaveBeenCalled());
  });

  it("'select all' ticks every free bill and becomes 'clear'; a bill already in a payment has no tick", () => {
    render(<ChooseBills groups={[group()]} canPay settlementStarted={false} createAction={vi.fn()} />);
    expect((screen.getByRole("checkbox", { name: /บิล 3/ }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(t.choose.inPayment)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: t.choose.selectAll }));
    expect(screen.getByText(format(t.choose.selected, { k: 2, n: 3 }))).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: t.choose.clearSelected }));
    expect(screen.getByText(format(t.choose.selected, { k: 0, n: 3 }))).toBeTruthy();
  });

  it("says where the payer also owes the viewer, without netting", () => {
    render(<ChooseBills groups={[group(undefined, 4_000)]} canPay settlementStarted={false} createAction={vi.fn()} />);
    expect(screen.getByText(format(t.choose.alsoOwesMe, { name: "แพร", amount: "฿40" }))).toBeTruthy();
  });

  it("with more than 49 bills ticked: the 49 line and a disabled button", () => {
    const many = Array.from({ length: 50 }, (_, i) => bill(i + 1));
    render(<ChooseBills groups={[group(many)]} canPay settlementStarted={false} createAction={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: t.choose.selectAll }));
    expect(screen.getByText(t.choose.tooMany)).toBeTruthy();
    expect(screen.getByRole("button", { name: /จ่ายแพร/ }).getAttribute("aria-disabled")).toBe("true");
  });

  it("shows a too_big or settlement_started refusal in its own words", async () => {
    for (const [error, line] of [["too_big", t.choose.tooBig], ["settlement_started", t.choose.settlementStarted]] as const) {
      const { unmount } = render(<ChooseBills groups={[group()]} canPay settlementStarted={false} createAction={async () => ({ ok: false, error })} />);
      fireEvent.click(screen.getByRole("checkbox", { name: /บิล 1/ }));
      fireEvent.click(screen.getByRole("button", { name: /จ่ายแพร/ }));
      expect(await screen.findByText(line)).toBeTruthy();
      unmount();
    }
  });

  it("once the Settlement has started: the line, and no box", () => {
    render(<ChooseBills groups={[group()]} canPay={false} settlementStarted createAction={vi.fn()} />);
    expect(screen.getByText(t.choose.settlementStarted)).toBeTruthy();
    expect(screen.queryByRole("checkbox")).toBeNull();
  });
});

const data = (over: Partial<PaymentData> = {}): PaymentData => ({
  paymentId: "p1",
  step: 3,
  status: "to_pay",
  role: "sender",
  mayConfirm: false,
  senderName: "กาย",
  receiverName: "แพร",
  amountSatang: 6_500,
  items: [{ sideExpenseId: "s1", title: "ค่านวด", satang: 5_000 }, { sideExpenseId: "s2", title: "ค่ากาแฟ", satang: 1_500 }],
  notReceived: false,
  canAct: true,
  solo: false,
  confirmedSole: false,
  confirmedWhen: null,
  cancelledBySettlement: false,
  ...over,
});
const act = () => vi.fn(async () => ({ ok: true as const, data: undefined }));
const none = { account: null };

describe("PaymentView, the sender", () => {
  it("before sending: the not-sent pill, the bills, 'I paid', and cancel with its line", () => {
    render(<PaymentView data={data()} details={none} actions={{ markSent: act(), cancel: act() }} chooseHref="/c" homeHref="/h" />);
    expect(screen.getByText(t.pay.notSent)).toBeTruthy();
    expect(screen.getByText("ค่านวด")).toBeTruthy();
    expect(screen.getByRole("button", { name: format(t.pay.sent, { name: "แพร" }) })).toBeTruthy();
    expect(screen.getByText(format(t.cancel.help, { n: 2 }))).toBeTruthy();
    expect(screen.getByRole("button", { name: t.cancel.button })).toBeTruthy();
    // SUC-87's own line for a receiver with no account: not a new string.
    expect(screen.getByText(format(getStrings().receiverDetails.none.title, { name: "แพร" }))).toBeTruthy();
  });

  it("each move form carries the payment and the step the screen showed, and nothing about money", () => {
    const { container } = render(<PaymentView data={data()} details={none} actions={{ markSent: act(), cancel: act() }} chooseHref="/c" homeHref="/h" />);
    for (const form of container.querySelectorAll("form")) {
      const fields = [...form.querySelectorAll<HTMLInputElement>("input[name]")].map((i) => [i.name, i.value]);
      expect(fields).toEqual([["paymentId", "p1"], ["step", "3"]]);
    }
  });

  it("after sending: the wait line, the locked-bills line and 'undo', and no cancel", () => {
    render(<PaymentView data={data({ status: "sent" })} details={none} actions={{ undoSent: act() }} chooseHref="/c" homeHref="/h" />);
    expect(screen.getByText(t.pay.sentPill)).toBeTruthy();
    expect(screen.getByText(format(t.pay.waiting, { name: "แพร" }))).toBeTruthy();
    expect(screen.getByText(format(t.pay.itemsLineWaiting, { n: 2 }))).toBeTruthy();
    expect(screen.getByRole("button", { name: t.pay.undo })).toBeTruthy();
    expect(screen.queryByRole("button", { name: t.cancel.button })).toBeNull();
  });

  it("tells the sender the money has not come in", () => {
    render(<PaymentView data={data({ notReceived: true })} details={none} actions={{ markSent: act() }} chooseHref="/c" homeHref="/h" />);
    expect(screen.getByText(format(t.pay.notReceived, { name: "แพร" }))).toBeTruthy();
  });

  it("after the Settlement started (canAct false): no move and no details", () => {
    render(<PaymentView data={data({ status: "cancelled", canAct: false })} actions={{}} chooseHref="/c" homeHref="/h" />);
    expect(screen.queryByRole("button")).toBeNull();
  });
});

describe("PaymentView, the receiver", () => {
  const asReceiver = (over: Partial<PaymentData> = {}) => data({ role: "receiver", mayConfirm: true, ...over });

  it("not sent yet: the line and the cancel button, in the receiver's words", () => {
    render(<PaymentView data={asReceiver()} actions={{ cancel: act() }} chooseHref="/c" homeHref="/h" />);
    expect(screen.getByText(format(t.cancel.receiverLine, { name: "กาย" }))).toBeTruthy();
    expect(screen.getByRole("button", { name: format(t.cancel.receiverButton, { name: "กาย" }) })).toBeTruthy();
  });

  it("sent: the confirm sheet, with 'it came in' and 'not received'", () => {
    render(<PaymentView data={asReceiver({ status: "sent" })} actions={{ confirm: act(), notReceived: act() }} chooseHref="/c" homeHref="/h" />);
    expect(screen.getByText(format(t.confirm.title, { name: "กาย" }))).toBeTruthy();
    expect(screen.getByText(format(t.confirm.description, { n: 2, name: "กาย" }))).toBeTruthy();
    expect(screen.getByRole("button", { name: t.confirm.yes })).toBeTruthy();
    expect(screen.getByRole("button", { name: t.confirm.no })).toBeTruthy();
  });

  it("confirming for a Name-only receiver asks once more first", () => {
    render(<PaymentView data={asReceiver({ status: "sent", role: "on_behalf" })} actions={{ confirm: act(), notReceived: act() }} chooseHref="/c" homeHref="/h" />);
    fireEvent.click(screen.getByRole("button", { name: getStrings().settlement.onBehalf.button }));
    expect(screen.getByRole("button", { name: getStrings().settlement.onBehalf.confirm })).toBeTruthy();
  });

  it("shows the receiver's refusal line when the sender had already marked it sent", async () => {
    const cancel = vi.fn(async () => ({ ok: false as const, error: "sent" as const }));
    render(<PaymentView data={asReceiver()} actions={{ cancel }} chooseHref="/c" homeHref="/h" />);
    fireEvent.click(screen.getByRole("button", { name: format(t.cancel.receiverButton, { name: "กาย" }) }));
    expect(await screen.findByText(format(t.cancel.refusedSent, { name: "กาย" }))).toBeTruthy();
  });

  it("shows the toasts the moves redirect with", async () => {
    render(<PaymentView data={asReceiver({ status: "confirmed" })} actions={{}} toast="confirmed" chooseHref="/c" homeHref="/h" />);
    expect(await screen.findByText(format(t.confirm.toast, { n: 2, name: "กาย" }))).toBeTruthy();
    cleanup();
    render(<PaymentView data={asReceiver({ status: "cancelled" })} actions={{}} toast="cancelled" chooseHref="/c" homeHref="/h" />);
    expect(await screen.findByText(t.cancel.toastReceiver)).toBeTruthy();
  });
});

// Designer, on #299: the heading and the "from the bills you ticked" line follow the viewer's role.
describe.each([["th" as const], ["en" as const]])("PaymentView by role (%s)", (locale) => {
  const s = getStrings(locale);
  const p = s.sidePayments;
  const show = (over: Partial<PaymentData>) =>
    render(
      <StringsProvider locale={locale} strings={s}>
        <PaymentView data={data(over)} actions={{ cancel: act(), markSent: act(), confirm: act(), notReceived: act() }} chooseHref="/c" homeHref="/h" />
      </StringsProvider>,
    );
  const heading = {
    sender: format(p.pay.to, { name: "แพร" }),
    receiver: format(s.settlement.receive.from, { name: "กาย" }),
    on_behalf: format(s.settlement.list.from, { from: "กาย", to: "แพร" }),
  };
  const itemsLine = p.pay.itemsLine;
  const waiting = format(p.pay.itemsLineWaiting, { n: 2 });

  it.each([["sender"], ["receiver"], ["on_behalf"]] as const)("%s: the heading is theirs, and only theirs", (role) => {
    show({ role, mayConfirm: role !== "sender" });
    expect(screen.getByText(heading[role])).toBeTruthy();
    for (const other of Object.keys(heading) as Array<keyof typeof heading>) {
      if (other !== role) expect(screen.queryByText(heading[other])).toBeNull();
    }
  });

  it("the sender sees 'from the bills you ticked' while it is not sent, and the waiting line once it is", () => {
    show({ role: "sender" });
    expect(screen.getByText(itemsLine)).toBeTruthy();
    cleanup();
    show({ role: "sender", status: "sent" });
    expect(screen.getByText(waiting)).toBeTruthy();
    expect(screen.queryByText(itemsLine)).toBeNull();
  });

  it.each([["receiver"], ["on_behalf"]] as const)("%s: never the sender's line; the waiting line only while sent", (role) => {
    show({ role, mayConfirm: true });
    expect(screen.queryByText(itemsLine)).toBeNull();
    expect(screen.queryByText(waiting)).toBeNull();
    cleanup();
    show({ role, mayConfirm: true, status: "sent" });
    expect(screen.getByText(waiting)).toBeTruthy();
    expect(screen.queryByText(itemsLine)).toBeNull();
  });

  it("a cancelled payment shows no 'from the bills you ticked' line to anyone", () => {
    for (const role of ["sender", "receiver", "on_behalf"] as const) {
      show({ role, mayConfirm: role !== "sender", status: "cancelled" });
      expect(screen.queryByText(itemsLine)).toBeNull();
      cleanup();
    }
  });

  it("on_behalf: the first confirm step uses the Settlement's on-behalf words, not the receiver's", () => {
    show({ role: "on_behalf", mayConfirm: true, status: "sent" });
    expect(screen.getByText(format(s.settlement.onBehalf.title, { name: "แพร" }))).toBeTruthy();
    expect(screen.getByText(format(s.settlement.onBehalf.body, { name: "แพร" }))).toBeTruthy();
    expect(screen.getByRole("button", { name: s.settlement.onBehalf.button })).toBeTruthy();
    expect(screen.queryByText(format(p.confirm.description, { n: 2, name: "กาย" }))).toBeNull();
    expect(screen.queryByText(format(p.confirm.title, { name: "กาย" }))).toBeNull();
    expect(screen.queryByRole("button", { name: p.confirm.yes })).toBeNull();
  });

  it("the receiver's own sheet keeps the receiver's words", () => {
    show({ role: "receiver", mayConfirm: true, status: "sent" });
    expect(screen.getByText(format(p.confirm.description, { n: 2, name: "กาย" }))).toBeTruthy();
    expect(screen.getByRole("button", { name: p.confirm.yes })).toBeTruthy();
  });

  it("bill amounts are inline amounts, not the mono font", () => {
    const { container } = render(
      <StringsProvider locale={locale} strings={s}>
        <PaymentView data={data()} actions={{}} chooseHref="/c" homeHref="/h" />
      </StringsProvider>,
    );
    expect(container.querySelector(".font-mono")).toBeNull();
  });
});
