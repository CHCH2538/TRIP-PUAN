"use client";

import type { ReactNode } from "react";
import { useRouter } from "next/navigation";
import { HandCoins, Users, Wallet } from "lucide-react";
import { Icon } from "@/components/tp/icon";
import { List, ListRow } from "@/components/tp/list-row";
import { Sheet } from "@/components/tp/sheet";
import { cn } from "@/lib/utils";
import { format } from "@/strings/format";
import { useReturnFocus } from "../collections/_components/return-focus";
import type { AddExpenseOptions } from "./add-expense";
import { useText } from "@/strings/text";
import { tripHome as thTripHome } from "@/strings/th/trip-home";

export type AddExpenseSheetProps = {
  /** From addExpenseOptions on the server: an option is only here when its form would accept the viewer. */
  options: AddExpenseOptions;
  hrefs: { pool: string; advance: string; side: string };
  /** The Money holder's name, or the Trip creator's while there is no Trip account. For the line under the list. */
  holderName: string;
  /** No Trip account yet (SUC-86): holderName is the Trip creator, who has no Money holder role to name. */
  noTripAccount?: boolean;
  closeHref: string;
  /** The button's id, for focus to come back to on close. */
  openerId: string;
};

/** A lead tile: three shapes, so the options read apart without colour alone. */
function Lead({ shape, children }: { shape: string; children: ReactNode }) {
  return (
    <span aria-hidden="true" className={cn("grid size-11 shrink-0 place-items-center", shape)}>
      {children}
    </span>
  );
}

/** The sheet the Trip home's "เพิ่มรายจ่าย" opens (`?add=1`). Links only: each form keeps its own checks. */
export function AddExpenseSheet({ options, hrefs, holderName, noTripAccount = false, closeHref, openerId }: AddExpenseSheetProps) {
  const t = useText("tripHome", thTripHome).addExpense;
  const router = useRouter();
  useReturnFocus(openerId);
  return (
    <Sheet open onOpenChange={(next) => !next && router.replace(closeHref, { scroll: false })} title={t.title}>
      <List>
        {options.pool ? (
          <ListRow
            href={hrefs.pool}
            lead={<Lead shape="bg-tomato text-on-tomato"><Icon icon={Wallet} /></Lead>}
            title={t.pool.title}
            sub={t.pool.sub}
          />
        ) : null}
        {options.advance ? (
          <ListRow
            href={hrefs.advance}
            lead={<Lead shape="rounded-full bg-sun text-on-sun"><Icon icon={HandCoins} /></Lead>}
            title={t.advance.title}
            sub={t.advance.sub}
          />
        ) : null}
        {options.side ? (
          <ListRow
            href={hrefs.side}
            lead={<Lead shape="rounded-tr-full bg-cobalt text-on-cobalt"><Icon icon={Users} /></Lead>}
            title={t.side.title}
            sub={t.side.sub}
          />
        ) : null}
      </List>
      {options.pool ? null : <p className="m-0 mt-3 text-small text-ink-muted">{noTripAccount ? format(t.poolByCreator, { creator: holderName }) : format(t.poolByHolder, { holder: holderName })}</p>}
    </Sheet>
  );
}
