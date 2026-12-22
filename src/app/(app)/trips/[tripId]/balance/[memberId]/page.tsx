import { notFound } from "next/navigation";
import { requireActor } from "@/server/auth/session";
import { getDataContext } from "@/server/data";
import { getBalanceFor } from "@/server/data/balance";
import { BalanceBreakdown, type BalanceItem } from "./_components/balance-breakdown";
import { getLocale } from "@/server/locale";

// S16 Balance breakdown: one Member's Balance and every record behind it. Every Member of the Trip may
// open any Member's; anyone else, or a memberId that isn't one of this Trip's, gets "not found".
export default async function BalancePage({ params, searchParams }: PageProps<"/trips/[tripId]/balance/[memberId]">) {
  await getLocale();
  const { tripId, memberId } = await params;
  // Back goes where the person came from: the Members list (S16) or the Trip home.
  const fromMembers = (await searchParams).from === "members";
  const tripPath = `/trips/${encodeURIComponent(tripId)}`;
  await requireActor(`${tripPath}/balance/${encodeURIComponent(memberId)}`);
  const view = await getBalanceFor(await getDataContext(), tripId, memberId);
  if (!view) notFound();

  const items = view.items.map((item): BalanceItem => {
    switch (item.kind) {
      case "collectionPayment":
        return { ...item, href: `${tripPath}/collections/${encodeURIComponent(item.collection.collectionId)}` };
      case "poolPayment": {
        const { slipId, ...rest } = item;
        return slipId ? { ...rest, href: `/api/trips/${encodeURIComponent(tripId)}/slips/${encodeURIComponent(slipId)}/image` } : rest;
      }
      case "poolExpenseShare":
        return {
          ...item,
          href: `${tripPath}/expenses/${encodeURIComponent(item.expense.expenseId)}?${new URLSearchParams({ from: "balance", member: view.member.memberId })}`,
        };
      // An Advance, a share of one and an early pay-back all open the Advance, where its pay-backs are listed.
      case "advance":
      case "advanceShare":
      case "payback":
        return { ...item, href: `${tripPath}/advances/${encodeURIComponent(item.advance.expenseId)}` };
      case "takeBack":
        return { ...item, href: `${tripPath}/pool-log` };
      case "sideExpensePaid":
      case "sideExpenseShare":
        return { ...item, href: `${tripPath}/side-expenses/${encodeURIComponent(item.sideExpense.sideExpenseId)}` };
      // A Side payment has no screen yet (SUC-85 PR 2), so its row has no link. One kind per direction:
      // the sign of a Balance row is fixed per kind.
      case "sidePayment": {
        const { sidePayment, ...rest } = item;
        return { ...rest, kind: sidePayment.direction === "sent" ? "sidePaymentSent" : "sidePaymentReceived", otherName: sidePayment.otherName, itemCount: sidePayment.itemCount };
      }
    }
  });

  return (
    <main className="flex flex-1 flex-col pb-8">
      <BalanceBreakdown
        member={view.member}
        isViewer={view.isViewer}
        balanceSatang={view.balanceSatang}
        totals={view.totals}
        items={items}
        pendingSatang={view.pendingSatang}
        phase={view.phase}
        archived={view.archived}
        moneyHolderName={view.moneyHolderName}
        isNoPool={view.isNoPool}
        hrefs={{ back: fromMembers ? `${tripPath}/members` : tripPath, poolLog: `${tripPath}/${view.isNoPool ? "side-expenses" : "pool-log"}` }}
      />
    </main>
  );
}
