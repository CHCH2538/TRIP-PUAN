import { isValidElement, type ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { promptPayPayload } from "@/domain/promptpay-qr";
import { parsePromptPayId } from "@/domain/promptpay-id";
import { guy, moveOf, newTrip, payOf, paymentRow, prae, resetWorld, sideExpenseOf, ton, tables, world } from "@/test/side-payment-trip";
import { setMyPersonalAccount } from "@/server/data/account-promptpay";
import { markSideExpensePaymentSent } from "@/server/data/side-payments";
import type { MutationContext } from "@/server/data/mutation";

class NotFound extends Error {}
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new NotFound();
  },
  redirect: (url: string) => {
    throw new Error(`redirect ${url}`);
  },
}));
const viewer = vi.hoisted(() => ({ current: null as MutationContext | null }));
vi.mock("@/server/auth/session", () => ({ requireActor: async () => viewer.current!.actor }));
vi.mock("@/server/data", () => ({ getDataContext: async () => viewer.current }));
vi.mock("@/server/qr-svg", () => ({ qrSvg: (payload: string) => payload }));
vi.mock("../actions", () => {
  const action = async () => ({ ok: true, data: undefined });
  return { markSentAction: action, undoSentAction: action, notReceivedAction: action, confirmSidePaymentAction: action, cancelSidePaymentAction: action, createSidePaymentAction: action };
});
vi.mock("../../settlement/actions", () => ({ revealPayeeAccountAction: async () => ({ ok: false, error: "forbidden" }) }));

const { default: SidePaymentPage } = await import("./page");

beforeEach(resetWorld);

const PRAE_NUMBER = "0898765432";
type Shown = { data: Record<string, unknown>; details?: { qr?: { svg: string } }; actions: Record<string, unknown> };

/** The page's PaymentView props: the page returns <main><TopBar/><PaymentView/></main>. */
async function shown(tripId: string, paymentId: string, searchParams: Record<string, string> = {}): Promise<Shown> {
  const page = (await SidePaymentPage({ params: Promise.resolve({ tripId, paymentId }), searchParams: Promise.resolve(searchParams) } as never)) as ReactElement<{ children: unknown[] }>;
  const view = page.props.children.find((c) => isValidElement(c) && (c.props as Record<string, unknown>).data) as ReactElement<Shown>;
  return view.props;
}

async function senderPays() {
  const w = await newTrip();
  const a = await sideExpenseOf(prae(), w.tripId, "100", [w.ids.prae, w.ids.guy], "ค่านวด");
  await setMyPersonalAccount.execute(prae(), { promptPayId: PRAE_NUMBER });
  const paymentId = await payOf(guy(), w.tripId, [a]);
  return { ...w, paymentId };
}

describe("a Side payment's screen", () => {
  it("puts the stored total in the QR and the page, whatever the URL says", async () => {
    const { tripId, paymentId } = await senderPays();
    viewer.current = guy();
    const stored = paymentRow(paymentId).amountSatang as number;
    expect(stored).toBe(5_000);
    const id = parsePromptPayId(PRAE_NUMBER)!;
    for (const searchParams of [{}, { amount: "1", satang: "1", total: "1" }] as Array<Record<string, string>>) {
      const props = await shown(tripId, paymentId, searchParams);
      expect(props.data.amountSatang).toBe(5_000);
      expect(props.details?.qr?.svg).toBe(promptPayPayload(id, 5_000));
      expect(props.details?.qr?.svg).not.toBe(promptPayPayload(id, 100));
    }
  });

  it("reads the amount again from the database each time: a stored change shows at once", async () => {
    const { tripId, paymentId } = await senderPays();
    viewer.current = guy();
    paymentRow(paymentId).amountSatang = 7_000;
    const props = await shown(tripId, paymentId);
    expect(props.data.amountSatang).toBe(7_000);
    expect(props.details?.qr?.svg).toBe(promptPayPayload(parsePromptPayId(PRAE_NUMBER)!, 7_000));
  });

  it("gives the sender the details and the 'sent' move, and no confirm; the receiver the reverse, and no details", async () => {
    const { tripId, paymentId } = await senderPays();
    viewer.current = guy();
    const sender = await shown(tripId, paymentId);
    expect(Object.keys(sender.actions).sort()).toEqual(["cancel", "markSent"]);
    expect(sender.details).toBeDefined();
    await markSideExpensePaymentSent.execute(guy(), moveOf(tripId, paymentId));
    expect(Object.keys((await shown(tripId, paymentId)).actions).sort()).toEqual(["undoSent"]);

    viewer.current = prae();
    const receiver = await shown(tripId, paymentId);
    expect(receiver.details).toBeUndefined();
    expect(Object.keys(receiver.actions).sort()).toEqual(["confirm", "notReceived"]);
  });

  it("is 'not found' for a Member who is on neither side, and a person who is not a Member", async () => {
    const { tripId, paymentId } = await senderPays();
    viewer.current = ton();
    await expect(shown(tripId, paymentId)).rejects.toBeInstanceOf(NotFound);
    viewer.current = { actor: { userId: "U22222222222222222222222222222222", name: "คนอื่น", signedInAt: new Date().toISOString() }, db: world.fake.db };
    await expect(shown(tripId, paymentId)).rejects.toBeInstanceOf(NotFound);
    expect(tables("side_expense_payments")).toHaveLength(1);
  });
});
