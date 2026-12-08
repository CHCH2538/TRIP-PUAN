"use client";

// The way in to the Personal account, apart from the form and its sheets so a page showing only this row stays light (SUC-107).

import { Wallet } from "lucide-react";
import { Avatar } from "@/components/tp/avatar";
import { Icon } from "@/components/tp/icon";
import { List, ListRow } from "@/components/tp/list-row";
import { Pill } from "@/components/tp/pill";
import { formatDayTime } from "@/domain/dates";
import type { MaskedReceivingMethod } from "@/domain/receiving-method";
import { cn } from "@/lib/utils";
import { format } from "@/strings/format";
import { accountRowText, receivingMethodText } from "./receiving-method-text";
import { useLocale, useText } from "@/strings/text";
import { myPromptPay as thMyPromptPay } from "@/strings/th/my-promptpay";
import { banks as thBanks } from "@/strings/th/banks";
import { createTrip as thCreateTrip } from "@/strings/th/create-trip";

export type MyPromptPayRowProps = {
  /** The Receiving method on file, masked. null: nothing on file yet. */
  current: MaskedReceivingMethod | null;
  /** The Personal account's screen. */
  href: string;
  /** The person's own name: with an account on file, their avatar leads the row (designer 12326). */
  name?: string;
  /**
   * SUC-95: a replaced account still waiting (getMyPersonalAccountFor), masked. The sub line names it and
   * when it starts, with a wait pill under it. Only the person's own screen passes it.
   */
  waiting?: { method: MaskedReceivingMethod; effectiveAt: string } | null;
  className?: string;
};

/**
 * The way in to the Member's own Personal account (SUC-38): on Members (S16), on the Settlement for
 * someone who is owed money, and on the website Account (S18). Says what is on file, or why to add one.
 */
export function MyPromptPayRow({ current, href, name, waiting, className }: MyPromptPayRowProps) {
  const t = { myPromptPay: useText("myPromptPay", thMyPromptPay), banks: useText("banks", thBanks), createTrip: useText("createTrip", thCreateTrip) };
  const locale = useLocale();
  const r = t.myPromptPay.row;
  const line = current ? format(r.set, { account: accountRowText(current, t) }) : r.none;
  const sub = waiting ? (
    <>
      {format(r.waiting, { newMasked: receivingMethodText(waiting.method, t), when: formatDayTime(waiting.effectiveAt, locale) })}
      <Pill variant="wait" className="mt-1.5 flex w-fit">
        {r.waitingPill}
      </Pill>
    </>
  ) : (
    line
  );
  return (
    <List className={className}>
      <ListRow
        href={href}
        lead={
          current && name ? (
            <Avatar name={name} still className="size-10" />
          ) : (
            <span
              aria-hidden="true"
              className={cn(
                "grid size-10 shrink-0 place-items-center rounded-full border-2 border-ink",
                // Nothing on file: the outline goes dashed, like anything still missing.
                !current && "border-dashed",
              )}
            >
              <Icon icon={Wallet} size={20} />
            </span>
          )
        }
        title={r.title}
        sub={sub}
        chevron
      />
    </List>
  );
}
