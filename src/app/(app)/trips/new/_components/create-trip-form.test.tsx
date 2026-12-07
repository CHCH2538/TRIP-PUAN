// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { redirect as realRedirect } from "next/dist/client/components/redirect";
import type { ActionResult } from "@/lib/action-result";
import { getStrings } from "@/strings";

// The count never breaks from its unit: no-break spaces after the dot and before the unit (designer, PR #267).
const NBSP = "\u00A0";

const createTripAction = vi.fn<(input: unknown) => Promise<ActionResult<never>>>(async () => ({ ok: false, error: "failed" }));
vi.mock("../../actions", () => ({ createTripAction: (input: unknown) => createTripAction(input) }));

// Radix radio groups (the tone picker) measure themselves; jsdom has no ResizeObserver.
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

// The date range sheet (vaul) listens for media queries, and Radix Presence needs CSS.escape; jsdom has neither.
vi.stubGlobal(
  "matchMedia",
  (query: string) =>
    ({
      matches: false,
      media: query,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
    }) as unknown as MediaQueryList,
);
if (!globalThis.CSS?.escape) vi.stubGlobal("CSS", { escape: (value: string) => value });

const { CreateTripForm } = await import("./create-trip-form");
const t = getStrings().createTrip;
const back = getStrings().tp.back;

// The date range sheet shows the months around today: pin today, so April 2027 is always among them.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-06T05:00:00Z"));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const field = (label: string) => screen.getByLabelText(label) as HTMLInputElement;

const datesField = () => screen.getByRole("button", { name: new RegExp(`^${t.details.dates}`) });

/**
 * Picks 3–7 April 2027 in the date range sheet (SUC-88), then finishes vaul's slide-out, which jsdom
 * never runs, so the sheet is gone and the form can be reached again.
 */
async function pickDates() {
  fireEvent.click(datesField());
  const dialog = await screen.findByRole("dialog");
  fireEvent.click(within(dialog).getByRole("button", { name: "3 เมษายน 2570" }));
  fireEvent.click(within(dialog).getByRole("button", { name: "7 เมษายน 2570" }));
  fireEvent.click(within(dialog).getByRole("button", { name: `ใช้ 3–7 เม.ย. ·${NBSP}5${NBSP}วัน` }));
  await waitFor(() => expect(dialog.getAttribute("data-state")).toBe("closed"));
  // jsdom has no AnimationEvent, so fireEvent would drop animationName.
  const end = Object.assign(new Event("animationend", { bubbles: true }), { animationName: getComputedStyle(dialog).animationName });
  act(() => {
    dialog.dispatchEvent(end);
  });
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
}

async function fillDetails(destination = "Tokyo") {
  type(t.details.name, "โตเกียว 5 วัน");
  type(t.details.destination, destination);
  await pickDates();
}

/** History moves arrive as popstate events, a moment later: wait for them. */
async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
}

async function pressBack() {
  press(back);
  await settle();
}

async function systemBack() {
  window.history.back();
  await settle();
}

async function systemForward() {
  window.history.forward();
  await settle();
}

async function submit() {
  await act(async () => press(t.submit));
}

describe("CreateTripForm", () => {
  it("won't leave the details step until every field is right", async () => {
    render(<CreateTripForm creatorName="ต้น" maxOpenTrips={20} />);
    press(t.next);
    // The dates are one field (SUC-88).
    expect(screen.getByRole("alert").textContent).toContain("แก้ 3 ช่องก่อนสร้างทริป");
    expect(screen.getByText(t.errors.name)).toBeTruthy();
    expect(document.getElementById(datesField().getAttribute("aria-describedby")!)!.textContent).toBe(t.errors.dates);

    type(t.details.name, "โตเกียว 5 วัน");
    type(t.details.destination, "Tokyo");
    press(t.next);
    expect(screen.getByRole("alert").textContent).toContain("แก้ 1 ช่องก่อนสร้างทริป");
    expect(screen.queryByLabelText(t.look.code)).toBeNull();
    // The dates field is the first one to fix now, so focus goes to it.
    expect(document.activeElement).toBe(datesField());

    await pickDates();
    press(t.next);
    expect(screen.getByLabelText(t.look.code)).toBeTruthy();
  });

  it("suggests the code from the destination until the creator types one, then offers it back", async () => {
    render(<CreateTripForm creatorName="ต้น" maxOpenTrips={20} />);
    await fillDetails("มุมไบ");
    press(t.next);
    expect(field(t.look.code).value).toBe("BOM");

    type(t.look.code, "pua!");
    expect(field(t.look.code).value).toBe("PUA");
    await pressBack();
    type(t.details.destination, "Tokyo");
    press(t.next);
    expect(field(t.look.code).value).toBe("PUA");

    press("ใช้ HND ตามปลายทาง");
    expect(field(t.look.code).value).toBe("HND");
  });

  it("says which airport the suggested code comes from (A-25)", async () => {
    render(<CreateTripForm creatorName="ต้น" maxOpenTrips={20} />);
    await fillDetails("Tokyo");
    press(t.next);
    expect(screen.getByText(/ตามปลายทาง \(สนามบินฮาเนดะ โตเกียว\)/)).toBeTruthy();

    await pressBack();
    type(t.details.destination, "เชียงใหม่");
    press(t.next);
    // An airport called by its city's name is named once.
    expect(screen.getByText(/ตามปลายทาง \(สนามบินเชียงใหม่\)/)).toBeTruthy();

    await pressBack();
    type(t.details.destination, "Zermatt");
    press(t.next);
    // Not an airport's code: the plain hint.
    expect(screen.getByText(t.look.codeFollows)).toBeTruthy();
  });

  it("steps back with the top bar's back button; the first step's back leaves for My Trips", async () => {
    render(<CreateTripForm creatorName="ต้น" maxOpenTrips={20} />);
    expect(screen.getByRole("link", { name: back }).getAttribute("href")).toBe("/");
    await fillDetails();
    press(t.next);
    press(t.next);
    expect(screen.getByLabelText(t.money.promptPay)).toBeTruthy();
    // One back, in the top bar: no second back button under the form.
    expect(screen.getAllByRole("button", { name: back })).toHaveLength(1);
    await pressBack();
    expect(field(t.look.code).value).toBe("HND");
    await pressBack();
    expect(field(t.details.name).value).toBe("โตเกียว 5 วัน");
    expect(screen.getByRole("link", { name: back })).toBeTruthy();
  });

  it("goes back one step with the phone's or browser's back, keeping what was typed", async () => {
    render(<CreateTripForm creatorName="ต้น" maxOpenTrips={20} />);
    await fillDetails();
    press(t.next);
    type(t.look.code, "kix");
    press(t.next);
    type(t.money.promptPay, "0812345678");

    await systemBack();
    expect(field(t.look.code).value).toBe("KIX");
    await systemBack();
    expect(field(t.details.name).value).toBe("โตเกียว 5 วัน");
    expect(datesField().textContent).toContain(`3–7 เม.ย. ·${NBSP}5${NBSP}วัน`);

    // Forward again lands on the step it left, still filled in.
    await systemForward();
    expect(field(t.look.code).value).toBe("KIX");
    await systemForward();
    expect(field(t.money.promptPay).value).toBe("xxx-xxx-5678");
  });

  it("won't let browser forward skip a step that is no longer right", async () => {
    render(<CreateTripForm creatorName="ต้น" maxOpenTrips={20} />);
    await fillDetails();
    press(t.next);
    press(t.next);
    await systemBack();
    await systemBack();
    type(t.details.name, "");

    window.history.go(2);
    await settle();
    await settle();
    await settle();
    expect(field(t.details.name)).toBeTruthy();
    expect(screen.getByText(t.errors.name)).toBeTruthy();
  });

  it("picks a colour and a sticker, and shuffles to something new", async () => {
    render(<CreateTripForm creatorName="ต้น" maxOpenTrips={20} />);
    await fillDetails();
    press(t.next);
    fireEvent.click(screen.getByRole("radio", { name: "มินต์" }));
    expect(screen.getByRole("radio", { name: "มินต์" }).getAttribute("aria-checked")).toBe("true");
    fireEvent.click(screen.getByRole("tab", { name: /ของกิน/ }));
    fireEvent.click(screen.getByRole("radio", { name: "ซูชิ" }));
    expect(screen.getByRole("radio", { name: "ซูชิ" }).getAttribute("aria-checked")).toBe("true");

    vi.spyOn(Math, "random").mockReturnValue(0.9999);
    press(t.look.shuffle);
    expect(screen.getByRole("radio", { name: "ครีม" }).getAttribute("aria-checked")).toBe("true");
    expect(screen.getByRole("tab", { name: /ปาร์ตี้/ }).getAttribute("aria-selected")).toBe("true");
    expect(screen.getByRole("radio", { name: "เงินบิน" }).getAttribute("aria-checked")).toBe("true");
  });

  it("asks who holds the Pool money; with no Personal account saved only a separate account is offered, masked once entered", async () => {
    render(<CreateTripForm creatorName="ต้น" maxOpenTrips={20} />);
    await fillDetails();
    press(t.next);
    press(t.next);
    const holder = screen.getByRole("radiogroup", { name: t.money.holder.question });
    expect(within(holder).getByRole("radio", { name: new RegExp(`^${t.money.holder.me}`) }).getAttribute("aria-checked")).toBe("true");
    expect(within(holder).getByRole("radio", { name: new RegExp(`^${t.money.holder.later}`) }).getAttribute("aria-checked")).toBe("false");
    const account = screen.getByRole("radiogroup", { name: t.money.account.label });
    expect(within(account).getAllByRole("radio")).toHaveLength(1);
    expect(within(account).getByRole("radio", { name: new RegExp(`^${t.money.account.separate}`) }).getAttribute("aria-checked")).toBe("true");
    expect(screen.queryByText(t.money.account.personal)).toBeNull();
    expect(screen.getByText(t.money.account.help)).toBeTruthy();

    const promptPay = field(t.money.promptPay);
    fireEvent.focus(promptPay);
    type(t.money.promptPay, "081-234-5678");
    fireEvent.blur(promptPay);
    expect(promptPay.value).toBe("xxx-xxx-5678");
    fireEvent.focus(promptPay);
    expect(promptPay.value).toBe("081-234-5678");
  });

  it("sends the whole Trip once, and shows the server's field errors on their step", async () => {
    render(<CreateTripForm creatorName="ต้น" maxOpenTrips={20} />);
    await fillDetails();
    press(t.next);
    press(t.next);
    press(t.submit);
    expect(screen.getByText(t.errors.promptPayRequired)).toBeTruthy();
    expect(createTripAction).not.toHaveBeenCalled();

    type(t.money.promptPay, "0812345678");
    createTripAction.mockResolvedValueOnce({ ok: false, error: "invalid", issues: [{ path: "details.name", code: "too_big" }] });
    await submit();
    expect(createTripAction).toHaveBeenCalledWith({
      details: { name: "โตเกียว 5 วัน", destination: "Tokyo", startDate: "2027-04-03", endDate: "2027-04-07" },
      look: { code: "HND", theme: { kind: "preset", id: "tomato" }, sticker: "airplane" },
      tripAccount: "separate",
      promptPayId: "0812345678",
      collections: [],
    });
    await settle();
    expect(field(t.details.name)).toBeTruthy();
    expect(screen.getByText(t.errors.name)).toBeTruthy();
  });

  it("plans Collections with a running per-person total, and sends them as typed", async () => {
    render(<CreateTripForm creatorName="ต้น" maxOpenTrips={20} />);
    await fillDetails();
    press(t.next);
    press(t.next);
    type(t.money.promptPay, "0812345678");

    press(t.money.addCollection);
    press(t.money.addCollection);
    press(t.money.addCollection);
    const amounts = screen.getAllByLabelText(t.money.collectionAmount);
    const dues = screen.getAllByLabelText(t.money.collectionDue);
    fireEvent.change(amounts[0]!, { target: { value: "10,000" } });
    fireEvent.change(dues[0]!, { target: { value: "2027-01-15" } });
    fireEvent.change(amounts[1]!, { target: { value: "5,000" } });
    fireEvent.change(dues[1]!, { target: { value: "2027-03-01" } });
    // A Collection still blank doesn't hide the total; one that isn't a number does. Letters never get
    // in (SUC-63), but commas in the wrong place can.
    expect(screen.getByText(t.money.total).parentElement!.textContent).toContain("15,000");
    fireEvent.change(amounts[2]!, { target: { value: "ห้าพัน" } });
    expect((amounts[2] as HTMLInputElement).value).toBe("");
    expect(screen.getByText(t.money.total).parentElement!.textContent).toContain("15,000");
    fireEvent.change(amounts[2]!, { target: { value: "50,00" } });
    expect(screen.queryByText(t.money.total)).toBeNull();
    fireEvent.change(amounts[2]!, { target: { value: "1" } });
    expect(screen.getByText(t.money.total).parentElement!.textContent).toContain("15,001");

    // An empty due date stops the submit and is named under its field.
    press(t.submit);
    expect(screen.getByText(t.errors.collectionDue.required)).toBeTruthy();
    expect(createTripAction).not.toHaveBeenCalled();

    press("ลบเก็บเงินรอบที่\u00a03");
    expect(screen.queryByText(t.errors.collectionDue.required)).toBeNull();
    createTripAction.mockResolvedValueOnce({ ok: false, error: "invalid", issues: [{ path: "collections.1.dueDate", code: "past" }] });
    await submit();
    expect(createTripAction).toHaveBeenCalledWith(
      expect.objectContaining({
        collections: [
          { amount: "10,000", dueDate: "2027-01-15" },
          { amount: "5,000", dueDate: "2027-03-01" },
        ],
      }),
    );
    expect(screen.getByText(t.errors.collectionDue.past)).toBeTruthy();
  });

  it("explains the hourly limit on new Trips (SUC-40), keeping what was typed", async () => {
    render(<CreateTripForm creatorName="ต้น" maxOpenTrips={20} />);
    await fillDetails();
    press(t.next);
    press(t.next);
    type(t.money.promptPay, "0812345678");

    createTripAction.mockResolvedValueOnce({ ok: false, error: "invalid", issues: [{ path: "trip", code: "rate_limited" }] });
    await submit();
    const alert = screen.getByRole("alert").textContent;
    expect(alert).toContain("สร้างทริปถี่ไปหน่อย");
    expect(alert).toContain("รอไม่เกิน 1 ชั่วโมงแล้วลองอีกครั้ง");
    expect(field(t.money.promptPay).value).toContain("5678"); // kept, shown masked
  });

  it("explains the open-Trip cap, and a generic failure", async () => {
    render(<CreateTripForm creatorName="ต้น" maxOpenTrips={20} />);
    await fillDetails();
    press(t.next);
    press(t.next);
    type(t.money.promptPay, "0812345678");

    createTripAction.mockResolvedValueOnce({ ok: false, error: "invalid", issues: [{ path: "trip", code: "too_many_trips" }] });
    await submit();
    expect(screen.getByRole("alert").textContent).toContain("มีทริปที่ยังไม่ปิดครบ 20 ทริปแล้ว");

    createTripAction.mockResolvedValueOnce({ ok: false, error: "failed" });
    await submit();
    expect(screen.getByRole("alert").textContent).toContain(t.failed);
  });

  it("moves focus to the new step's heading, which names the step", async () => {
    render(<CreateTripForm creatorName="ต้น" maxOpenTrips={20} />);
    await fillDetails();
    press(t.next);
    const focused = document.activeElement as HTMLElement;
    expect(focused.tagName).toBe("H2");
    expect(focused.textContent).toBe(`ขั้นที่ 2 จาก 3 · ${t.steps.look}`);
  });

  it("focuses the first field to fix, and counts down the Banner as fields are fixed", async () => {
    render(<CreateTripForm creatorName="ต้น" maxOpenTrips={20} />);
    press(t.next);
    expect(document.activeElement).toBe(field(t.details.name));
    expect(screen.getByRole("alert").textContent).toContain("แก้ 3 ช่องก่อนสร้างทริป");
    type(t.details.name, "โตเกียว 5 วัน");
    type(t.details.destination, "Tokyo");
    expect(screen.getByRole("alert").textContent).toContain("แก้ 1 ช่องก่อนสร้างทริป");
    await pickDates();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("picks both dates in one field and writes the range in words (SUC-88)", async () => {
    render(<CreateTripForm creatorName="ต้น" maxOpenTrips={20} />);
    expect(datesField().textContent).toContain(getStrings().tp.dateRange.placeholder);
    expect(document.querySelector('input[type="date"]')).toBeNull();
    await pickDates();
    expect(datesField().textContent).toContain(`3–7 เม.ย. ·${NBSP}5${NBSP}วัน`);
  });

  it("focuses a new Collection's amount, and after a remove the X before it, else Add", async () => {
    render(<CreateTripForm creatorName="ต้น" maxOpenTrips={20} />);
    await fillDetails();
    press(t.next);
    press(t.next);
    press(t.money.addCollection);
    press(t.money.addCollection);
    expect(document.activeElement).toBe(screen.getAllByLabelText(t.money.collectionAmount)[1]);

    press("ลบเก็บเงินรอบที่\u00a02");
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "ลบเก็บเงินรอบที่\u00a01" }));
    press("ลบเก็บเงินรอบที่\u00a01");
    expect(document.activeElement).toBe(screen.getByRole("button", { name: t.money.addCollection }));
  });

  it("reads out the per-person total as it changes", async () => {
    render(<CreateTripForm creatorName="ต้น" maxOpenTrips={20} />);
    await fillDetails();
    press(t.next);
    press(t.next);
    press(t.money.addCollection);
    fireEvent.change(screen.getByLabelText(t.money.collectionAmount), { target: { value: "1,500" } });
    const live = screen.getByText(t.money.total).closest("[aria-live]");
    expect(live?.getAttribute("aria-live")).toBe("polite");
    expect(live?.textContent).toContain("1,500");
  });

  it("takes the Money holder's own bank QR instead of the typed number, and sends only its text", async () => {
    const r = getStrings().receivingAccount;
    const readQr = vi.fn(async () => ({ ok: true as const, payload: "example-qr-text", id: { kind: "phone" as const, value: "0812345678" }, hadAmount: false }));
    render(<CreateTripForm creatorName="ต้น" maxOpenTrips={20} readQr={readQr} />);
    await fillDetails();
    press(t.next);
    press(t.next);

    const file = document.querySelector<HTMLInputElement>('input[type="file"]')!;
    await act(async () => {
      fireEvent.change(file, { target: { files: [new File(["x"], "qr.png", { type: "image/png" })] } });
    });
    press(r.confirm.use);
    expect(screen.queryByLabelText(t.money.promptPay)).toBeNull();
    expect(document.body.textContent).toContain("xxx-xxx-5678");

    createTripAction.mockResolvedValueOnce({ ok: false, error: "invalid", issues: [{ path: "promptPayId", code: "qr-damaged" }] });
    await submit();
    expect(createTripAction).toHaveBeenLastCalledWith({
      details: { name: "โตเกียว 5 วัน", destination: "Tokyo", startDate: "2027-04-03", endDate: "2027-04-07" },
      look: { code: "HND", theme: { kind: "preset", id: "tomato" }, sticker: "airplane" },
      tripAccount: "separate",
      promptPayQr: "example-qr-text",
      collections: [],
    });
    // The server would not read it: the typed field comes back, saying to type instead.
    await settle();
    expect(field(t.money.promptPay).value).toBe("");
    expect(screen.getByText(t.errors.promptPayQr)).toBeTruthy();
  });
});

describe("CreateTripForm money step (SUC-86)", () => {
  const m = t.money;
  const none = getStrings().noTripAccount.create;
  const radio = (label: string) => screen.getByRole("radio", { name: new RegExp(`^${label}`) });
  const toMoney = async () => {
    await fillDetails();
    press(t.next);
    press(t.next);
  };
  const TRIP = {
    details: { name: "โตเกียว 5 วัน", destination: "Tokyo", startDate: "2027-04-03", endDate: "2027-04-07" },
    look: { code: "HND", theme: { kind: "preset", id: "tomato" }, sticker: "airplane" },
  };

  it("offers 'use my Personal account' when one is saved, chosen first, and sends the choice with no number", async () => {
    render(<CreateTripForm creatorName="ต้น" maxOpenTrips={20} personalAccount="พร้อมเพย์ ···· 5678" />);
    await toMoney();
    expect(radio(m.account.personal).getAttribute("aria-checked")).toBe("true");
    // Its second line is the masked account the page was given: the form has no number to show or send.
    expect(radio(m.account.personal).textContent).toContain("พร้อมเพย์ ···· 5678");
    expect(screen.queryByLabelText(m.promptPay)).toBeNull();

    await submit();
    expect(createTripAction).toHaveBeenLastCalledWith({ ...TRIP, tripAccount: "personal", collections: [] });
  });

  it("a separate account opens the PromptPay field; going back to the Personal account sends no number typed meanwhile", async () => {
    render(<CreateTripForm creatorName="ต้น" maxOpenTrips={20} personalAccount="พร้อมเพย์ ···· 5678" />);
    await toMoney();
    fireEvent.click(radio(m.account.separate));
    press(t.submit);
    expect(screen.getByText(t.errors.promptPayRequired)).toBeTruthy();
    expect(createTripAction).not.toHaveBeenCalled();
    type(m.promptPay, "0898765432");

    fireEvent.click(radio(m.account.personal));
    await submit();
    expect(createTripAction).toHaveBeenLastCalledWith({ ...TRIP, tripAccount: "personal", collections: [] });
    expect(JSON.stringify(createTripAction.mock.calls.at(-1))).not.toContain("0898765432");
  });

  it("'someone else' hides the account and the Collections, says what it means, and sends 'later' with no Collection", async () => {
    render(<CreateTripForm creatorName="ต้น" maxOpenTrips={20} personalAccount="พร้อมเพย์ ···· 5678" />);
    await toMoney();
    // A Collection planned before the choice is not sent: no Collection can start without a Trip account.
    press(m.addCollection);
    fireEvent.change(screen.getByLabelText(m.collectionAmount), { target: { value: "500" } });
    fireEvent.change(screen.getByLabelText(m.collectionDue), { target: { value: "2027-01-15" } });

    fireEvent.click(radio(m.holder.later));
    expect(screen.queryByRole("radiogroup", { name: m.account.label })).toBeNull();
    expect(screen.queryByLabelText(m.promptPay)).toBeNull();
    expect(screen.queryByRole("button", { name: m.addCollection })).toBeNull();
    expect(screen.queryByText(m.collections)).toBeNull();
    expect(screen.getByRole("heading", { name: none.title })).toBeTruthy();
    expect(screen.getByText(none.body)).toBeTruthy();

    await submit();
    expect(createTripAction).toHaveBeenLastCalledWith({ ...TRIP, tripAccount: "later", collections: [] });

    // Changing their mind brings everything back as it was.
    fireEvent.click(radio(m.holder.me));
    expect(radio(m.account.personal).getAttribute("aria-checked")).toBe("true");
    expect((screen.getByLabelText(m.collectionAmount) as HTMLInputElement).value).toBe("500");
    expect(screen.queryByText(none.title)).toBeNull();
  });

  it("the Personal account is gone on the server: the option goes, and the separate account's field asks for a number", async () => {
    render(<CreateTripForm creatorName="ต้น" maxOpenTrips={20} personalAccount="พร้อมเพย์ ···· 5678" />);
    await toMoney();
    createTripAction.mockResolvedValueOnce({ ok: false, error: "invalid", issues: [{ path: "tripAccount", code: "no_personal" }] });
    await submit();
    await settle();
    expect(screen.queryByText(m.account.personal)).toBeNull();
    expect(radio(m.account.separate).getAttribute("aria-checked")).toBe("true");
    expect(field(m.promptPay).value).toBe("");
    expect(screen.getByText(t.errors.promptPayRequired)).toBeTruthy();
  });
});

describe("CreateTripForm destination search (SUC-68)", () => {
  /** Focus loads the airport list; typing then searches it. */
  async function search(text: string) {
    const input = screen.getByRole("combobox", { name: t.details.destination }) as HTMLInputElement;
    await act(async () => {
      fireEvent.focus(input);
    });
    fireEvent.change(input, { target: { value: text } });
    return input;
  }

  async function fillTheRest() {
    type(t.details.name, "ญี่ปุ่นปีใหม่");
    await pickDates();
  }

  it("shows up to 5 airports for Thai text, and a picked one fills the field and the Trip code", async () => {
    render(<CreateTripForm creatorName="ต้น" maxOpenTrips={20} />);
    const input = await search("โอซาก้า");
    const options = await screen.findAllByRole("option");
    expect(options.length).toBeLessThanOrEqual(5);
    expect(input.getAttribute("aria-expanded")).toBe("true");
    expect(options[0]!.textContent).toContain("โอซาก้า, ญี่ปุ่น");
    expect(options[0]!.textContent).toContain("สนามบินคันไซ");
    expect(options[0]!.textContent).toContain("KIX");
    expect(screen.getByText(`พบ ${options.length} ที่`)).toBeTruthy();

    // Osaka's second airport: the field reads the same, the code is ITM.
    fireEvent.click(options[1]!);
    expect(input.value).toBe("โอซาก้า, ญี่ปุ่น");
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(input.getAttribute("aria-expanded")).toBe("false");
    expect(screen.getByText("ตัวย่อทริป ITM (สนามบินอิตามิ) · แก้ได้ในขั้นต่อไป")).toBeTruthy();

    await fillTheRest();
    press(t.next);
    expect(field(t.look.code).value).toBe("ITM");
    expect(screen.getByText(/ตามปลายทาง \(สนามบินอิตามิ\)/)).toBeTruthy();
  });

  it("finds an airport by its code, and the keyboard picks it without submitting", async () => {
    render(<CreateTripForm creatorName="ต้น" maxOpenTrips={20} />);
    const input = await search("kix");
    const [kansai] = await screen.findAllByRole("option");
    expect(kansai!.textContent).toContain("Osaka, Japan");
    expect(kansai!.textContent).toContain("Kansai International Airport");

    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(kansai!.getAttribute("aria-selected")).toBe("true");
    expect(input.getAttribute("aria-activedescendant")).toBe(kansai!.id);
    fireEvent.keyDown(input, { key: "Enter" });
    expect(input.value).toBe("Osaka, Japan");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByText("ตัวย่อทริป KIX (Kansai International Airport) · แก้ได้ในขั้นต่อไป")).toBeTruthy();
  });

  it("Esc closes the list and keeps the text", async () => {
    render(<CreateTripForm creatorName="ต้น" maxOpenTrips={20} />);
    const input = await search("osaka");
    await screen.findAllByRole("option");
    fireEvent.keyDown(input, { key: "Escape" });
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(input.value).toBe("osaka");
  });

  it("a place not on the list says so, and Next still works with the typed name", async () => {
    render(<CreateTripForm creatorName="ต้น" maxOpenTrips={20} />);
    const input = await search("บ้านยายที่ชัยภูมิ");
    expect(await screen.findByText("ไม่เจอ “บ้านยายที่ชัยภูมิ” ในรายการสนามบิน")).toBeTruthy();
    expect(screen.getByText(t.details.placeNotFoundBody)).toBeTruthy();
    expect(screen.queryByRole("option")).toBeNull();
    expect(input.getAttribute("aria-invalid")).toBeNull();

    await fillTheRest();
    press(t.next);
    expect(field(t.look.code).value).toBe("");
    expect(screen.getByText(t.look.codeNoSuggestion)).toBeTruthy();
  });

  it("doesn't search while a Thai keyboard is still composing", async () => {
    render(<CreateTripForm creatorName="ต้น" maxOpenTrips={20} />);
    const input = await search("");
    fireEvent.compositionStart(input);
    fireEvent.change(input, { target: { value: "โอ" } });
    expect(input.value).toBe("โอ");
    expect(screen.queryByRole("listbox")).toBeNull();
    fireEvent.compositionEnd(input);
    expect(await screen.findAllByRole("option")).toHaveLength(5);
  });

  it("typing after a pick lets the code follow the text again", async () => {
    render(<CreateTripForm creatorName="ต้น" maxOpenTrips={20} />);
    const input = await search("osaka");
    fireEvent.click((await screen.findAllByRole("option"))[1]!);
    fireEvent.change(input, { target: { value: "Tokyo" } });
    expect(screen.queryByText(/ตัวย่อทริป ITM/)).toBeNull();
    fireEvent.keyDown(input, { key: "Escape" });
    await fillTheRest();
    press(t.next);
    expect(field(t.look.code).value).toBe("HND");
  });
});

describe("CreateTripForm keeps what was typed across a deploy (SUC-78)", () => {
  const key = () => `tp-draft:create-trip:${window.location.pathname}`;
  const notice = getStrings().errors.draftRestored;
  afterEach(() => window.sessionStorage.clear());

  it("writes the details, and never the receiving account, before the call, even when the call throws", async () => {
    render(<CreateTripForm creatorName="ต้น" maxOpenTrips={20} />);
    await fillDetails();
    press(t.next);
    press(t.next);
    type(t.money.promptPay, "0812345678");
    createTripAction.mockRejectedValueOnce(new Error("Failed to find Server Action"));
    try {
      await submit();
    } catch {
      // Expected: React rethrows what the action threw.
    }
    expect(createTripAction).toHaveBeenCalledTimes(1);
    const raw = window.sessionStorage.getItem(key())!;
    expect(JSON.parse(raw).values).toEqual({ name: "โตเกียว 5 วัน", destination: "Tokyo", startDate: "2027-04-03", endDate: "2027-04-07" });
    expect(raw).not.toContain("0812345678");
  });

  it("clears the draft when createTripAction ends in a real redirect()", async () => {
    render(<CreateTripForm creatorName="ต้น" maxOpenTrips={20} />);
    await fillDetails();
    press(t.next);
    press(t.next);
    type(t.money.promptPay, "0812345678");
    createTripAction.mockImplementationOnce(async () => realRedirect("/trips/t1"));
    try {
      await submit();
    } catch {
      // Expected: React rethrows the redirect, as the app's router would take it.
    }
    expect(createTripAction).toHaveBeenCalledTimes(1);
    expect(window.sessionStorage.getItem(key())).toBeNull();
  });

  it("clears the draft once the server has answered", async () => {
    render(<CreateTripForm creatorName="ต้น" maxOpenTrips={20} />);
    await fillDetails();
    press(t.next);
    press(t.next);
    type(t.money.promptPay, "0812345678");
    await submit();
    expect(createTripAction).toHaveBeenCalledTimes(1);
    expect(window.sessionStorage.getItem(key())).toBeNull();
  });

  it("restores a fresh draft once, with the notice, and asks for the account again", async () => {
    window.sessionStorage.setItem(
      key(),
      JSON.stringify({
        savedAt: Date.now(),
        values: { name: "โตเกียว 5 วัน", destination: "Tokyo", startDate: "2027-04-03", endDate: "2027-04-07", promptPayId: "0812345678" },
      }),
    );
    render(<CreateTripForm creatorName="ต้น" maxOpenTrips={20} />);
    expect(await screen.findByText(notice)).toBeTruthy();
    expect(field(t.details.name).value).toBe("โตเกียว 5 วัน");
    expect(field(t.details.destination).value).toBe("Tokyo");
    expect(datesField().textContent).toContain(`3–7 เม.ย. ·${NBSP}5${NBSP}วัน`);
    expect(window.sessionStorage.getItem(key())).toBeNull();
    press(t.next);
    press(t.next);
    expect(field(t.money.promptPay).value).toBe("");
  });

  it("does not restore a draft older than 10 minutes", () => {
    window.sessionStorage.setItem(key(), JSON.stringify({ savedAt: Date.now() - 10 * 60 * 1000, values: { name: "โตเกียว 5 วัน" } }));
    render(<CreateTripForm creatorName="ต้น" maxOpenTrips={20} />);
    expect(screen.queryByText(notice)).toBeNull();
    expect(field(t.details.name).value).toBe("");
  });
});
