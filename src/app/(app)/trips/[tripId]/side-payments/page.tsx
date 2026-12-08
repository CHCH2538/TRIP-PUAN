import { notFound, redirect } from "next/navigation";
import { TopBar } from "@/components/tp/top-bar";
import { requireActor } from "@/server/auth/session";
import { getDataContext } from "@/server/data";
import { getSidePaymentChoicesFor } from "@/server/data/side-payment-views";
import { getLocale, getRequestStrings } from "@/server/locale";
import { backFromPay } from "../_components/pay-items";
import { createSidePaymentAction } from "./actions";
import { ChooseBills, type ChooseGroup } from "./_components/choose-bills";
import { sidePaymentsPath } from "./paths";

// SUC-85 "จ่ายแยกที่ฉันต้องคืน": the Side expenses I owe, by payer, ticked and paid now. For Members only (anyone
// else gets "not found"). With nothing to pay, and the Settlement not started, it goes back to the Trip home.
export default async function SidePaymentsPage({ params, searchParams }: PageProps<"/trips/[tripId]/side-payments">) {
  await getLocale();
  const { tripId } = await params;
  const { from, payee } = await searchParams;
  const tripPath = `/trips/${encodeURIComponent(tripId)}`;
  await requireActor(sidePaymentsPath(tripId));
  const ctx = await getDataContext();
  const choices = await getSidePaymentChoicesFor(ctx, tripId);
  if (!choices) notFound();
  if (choices.groups.length === 0 && !choices.settlementStarted) redirect(tripPath);

  const groups: ChooseGroup[] = choices.groups.map((g) => ({
    payeeId: g.payee.memberId,
    payeeName: g.payee.displayName,
    alsoOwesMeSatang: g.alsoOwesMeSatang,
    bills: g.bills.map((b) => ({ sideExpenseId: b.sideExpenseId, title: b.title, spentOn: b.spentOn, shareCount: b.shareCount, satang: b.satang, inPayment: b.paymentId !== null })),
  }));

  // The payee comes from the URL: only a plain string that is one of this Member's payees counts.
  const preselectPayeeId = typeof payee === "string" && groups.some((g) => g.payeeId === payee) ? payee : undefined;

  return (
    <main className="flex flex-1 flex-col pb-8">
      <TopBar title={getRequestStrings().sidePayments.title} backHref={backFromPay(from, tripId, tripPath)} />
      <ChooseBills groups={groups} preselectPayeeId={preselectPayeeId} canPay={choices.canPay} settlementStarted={choices.settlementStarted} createAction={createSidePaymentAction.bind(null, tripId)} />
    </main>
  );
}
