import { Landmark, RefreshCw } from "lucide-react";
import { Avatar } from "@/components/tp/avatar";
import { Banner } from "@/components/tp/banner";
import { Icon } from "@/components/tp/icon";
import { Pill } from "@/components/tp/pill";
import { formatDate } from "@/domain/dates";
import { cn } from "@/lib/utils";
import { format } from "@/strings/format";
import type { getStrings } from "@/strings";
import type { SettlementParty, SettlementStatus } from "./types";
import { useLocale, useText } from "@/strings/text";
import { settlement as thSettlement } from "@/strings/th/settlement";

type Strings = ReturnType<typeof getStrings>["settlement"];

/** A party's plain name: the Member's, or กองกลาง. */
export const partyName = (p: SettlementParty, t: Strings) => (p.kind === "member" ? p.displayName : t.pool);

/** In the full list: "นุ่น (ฉัน)", or "กองกลาง (แพรโอน)" so the Money holder's part is never hidden. */
export function partyLabel(p: SettlementParty, side: "from" | "to", t: Strings) {
  if (p.kind === "member") return p.isMe ? format(t.me, { name: p.displayName }) : p.displayName;
  return format(side === "from" ? t.poolBy : t.poolTo, { name: p.holderName });
}

/** Who acts for a party: the Member, or the Money holder for the Pool wallet. */
export const actorName = (p: SettlementParty) => (p.kind === "member" ? p.displayName : p.holderName);

/** A Member's blobatar; the Pool wallet is a round ink tile with a bank, never a face. */
export function PartyFace({ party, size = "md", className }: { party: SettlementParty; size?: "sm" | "md" | "lg"; className?: string }) {
  if (party.kind === "member") return <Avatar name={party.displayName} size={size} still className={className} />;
  const box = { sm: "size-8", md: "size-11", lg: "size-[72px]" }[size];
  return (
    <span aria-hidden="true" className={cn("tp-av grid shrink-0 place-items-center rounded-full bg-ink text-surface", box, className)}>
      <Icon icon={Landmark} size={size === "lg" ? 32 : size === "md" ? 20 : 16} />
    </span>
  );
}

/** The status as a word and an icon: dashed for not yet, clock for told, ink tick for received. */
export function TransferStatus({ status }: { status: SettlementStatus }) {
  const t = useText("settlement", thSettlement).status;
  if (status === "received") return <Pill variant="paid">{t.received}</Pill>;
  if (status === "sent") return <Pill variant="wait">{t.sent}</Pill>;
  return <Pill variant="unpaid">{t.todo}</Pill>;
}

/** A record changed after the Settlement was made. Sun, like any wait: nothing is wrong, nothing was lost. */
export function RecalculatedNotice({ on, className }: { on: string; className?: string }) {
  const locale = useLocale();
  const t = useText("settlement", thSettlement).recalculated;
  return <Banner variant="info" icon={RefreshCw} title={format(t.title, { date: formatDate(on, locale) })} body={t.body} className={className} />;
}
