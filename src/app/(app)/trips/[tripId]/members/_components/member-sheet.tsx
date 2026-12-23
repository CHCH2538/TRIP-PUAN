"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Clock, Lock, LogOut, Send, Undo2, Wallet, X, type LucideIcon } from "lucide-react";
import { Avatar } from "@/components/tp/avatar";
import { Banner } from "@/components/tp/banner";
import { Button } from "@/components/tp/button";
import { ChangedNotice, type ChangedNoticeProps } from "@/components/tp/changed-notice";
import { Icon } from "@/components/tp/icon";
import { List, ListRow, RowIcon } from "@/components/tp/list-row";
import { Sheet } from "@/components/tp/sheet";
import { Toast } from "@/components/tp/toast";
import type { ActionResult } from "@/lib/action-result";
import type { MemberView } from "@/server/data/members";
import { format } from "@/strings/format";
import type { getStrings } from "@/strings";
import { LeftPill } from "../../../_components/left-pill";
import type { FormAction } from "../../collections/_components/types";
import { cancelMoneyHolderRequestAction, proposeMoneyHolderAction, removeMemberAction } from "../actions";
import { useText } from "@/strings/text";
import { leftMember as thLeftMember } from "@/strings/th/left-member";
import { members as thMembers } from "@/strings/th/members";

export type SheetStep = "actions" | "remove" | "holder" | "leave";

/** A Member as the sheet shows them. `isLeft`: a Left member (SUC-26). */
export type SheetMember = MemberView & { isLeft?: boolean };

/** One of the S16 actions this sheet calls itself, with a plain object. */
type MemberCall = (input: { tripId: string; memberId?: string }) => Promise<ActionResult>;

/** The Member rows' links on the Members screen, by Member id (not the sheet's own step links). */
function memberRowLinks(): Map<string, HTMLAnchorElement> {
  const rows = new Map<string, HTMLAnchorElement>();
  for (const link of document.querySelectorAll<HTMLAnchorElement>('main a[href*="?member="]')) {
    const query = new URL(link.href).searchParams;
    const id = query.get("member");
    if (id && !query.has("step")) rows.set(id, link);
  }
  return rows;
}

/** Runs `then` once no sheet is left on screen (vaul keeps it mounted while it slides away). */
function whenSheetGone(then: () => void): () => void {
  const started = Date.now();
  const timer = setInterval(() => {
    if (document.querySelector('[data-slot="drawer-content"]') && Date.now() - started < 1500) return;
    clearInterval(timer);
    then();
  }, 50);
  return () => clearInterval(timer);
}

type Props = {
  tripId: string;
  /** The Members page, without a query: closing the sheet goes back here. */
  basePath: string;
  /** The open Member, or null when no sheet is open. */
  member: SheetMember | null;
  step: SheetStep;
  holderName: string | null;
  isMoneyHolderLocked: boolean;
  /** SUC-113: no pool, so nobody is asked to hold its money and no line speaks of it. */
  isNoPool?: boolean;
  /**
   * SUC-26: record that a Member with money recorded left the Trip. FormData: `tripId`, `memberId`.
   * Errors: `forbidden` (not the Trip creator, or this Member can't leave), `failed`. Without it, such
   * a Member keeps the "ลบออกจากทริปไม่ได้" row, as before SUC-26.
   */
  markLeftAction?: FormAction;
  /** SUC-26: bring a Left member back. FormData: `tripId`, `memberId`. Errors as markLeftAction. */
  bringBackAction?: FormAction;
  /** Dev preview only: stand-ins for the S16 actions this sheet calls itself. */
  calls?: Partial<Record<"remove" | "proposeHolder" | "cancelHolderRequest", MemberCall>>;
};

/** Why a Member can't be removed, or null when they can. The server checks the same rules. */
function removeBlock(member: SheetMember, t: ReturnType<typeof getStrings>["members"]["sheet"]): string | null {
  if (member.isCreator) return t.cantRemoveCreator;
  if (member.isMoneyHolder) return t.cantRemoveHolder;
  if (member.hasMoneyRecorded || member.isLeft) return format(t.cantRemoveMoney, { name: member.name });
  return null;
}

/**
 * SUC-26, for a Member with money recorded (who can't be removed): "can" when the Trip creator may
 * record that they left, else why not. Null when it doesn't apply: no money (remove instead),
 * already Left (bring back instead), the Trip creator (always in the Trip), or no markLeftAction.
 * The Money holder holds the money until Settlement; a pending request is cancelled first.
 */
function leaveCheck(
  member: SheetMember,
  canMark: boolean,
  t: ReturnType<typeof getStrings>["leftMember"]["sheet"],
): "can" | { block: string } | null {
  if (!canMark || member.isLeft || !member.hasMoneyRecorded || member.isCreator) return null;
  if (member.isMoneyHolder) return { block: format(t.cantLeaveHolder, { name: member.name }) };
  if (member.isPendingMoneyHolder) return { block: format(t.cantLeavePending, { name: member.name }) };
  return "can";
}

/** A short list under a heading, one icon per line: the leave step's "ต่อจากนี้" and "ยังอยู่เหมือนเดิม". */
function PointList({ heading, points, icon }: { heading: string; points: string[]; icon: LucideIcon }) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="mt-3">
      <h3 id={headingId} className="m-0 text-label">
        {heading}
      </h3>
      <ul className="m-0 mt-1.5 grid list-none gap-2 p-0 text-body">
        {points.map((point) => (
          <li key={point} className="flex items-start gap-2.5">
            <Icon icon={icon} size={18} className="mt-1 shrink-0" />
            <span className="text-pretty">{point}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * S16 Member sheet for the Trip creator: ask them to be Money holder (until the first confirmed
 * payment; they accept with their own PromptPay ID) and remove (only with nothing recorded). Steps
 * live in the URL, so rows are plain links and Back works.
 */
export function MemberSheet({
  tripId,
  basePath,
  member,
  step,
  holderName,
  isMoneyHolderLocked,
  isNoPool = false,
  markLeftAction,
  bringBackAction,
  calls,
}: Props) {
  const t = useText("members", thMembers);
  const l = useText("leftMember", thLeftMember);
  const leaveFormId = useId();
  const backFormId = useId();
  const router = useRouter();
  const [error, setError] = useState<string | ChangedNoticeProps | null>(null);
  const [toast, setToast] = useState("");
  const [pending, startTransition] = useTransition();
  /** The open Member and the rows around theirs, so focus has somewhere to go if theirs is removed. */
  const opened = useRef<{ id: string; next?: string; previous?: string } | null>(null);
  /** A confirmation waiting for the sheet to go: under it, the toast is hidden and never read out. */
  const doneMessage = useRef("");
  const memberId = member?.id ?? null;

  // The sheet opens from the URL, so there is no trigger for it to give focus back to. On close,
  // focus the Member's row (or the next one, if they were removed), then show the confirmation.
  useEffect(() => {
    if (memberId) {
      const ids = [...memberRowLinks().keys()];
      const at = ids.indexOf(memberId);
      opened.current = { id: memberId, next: ids[at + 1], previous: at > 0 ? ids[at - 1] : undefined };
      return;
    }
    const was = opened.current;
    if (!was) return;
    opened.current = null;
    return whenSheetGone(() => {
      const rows = memberRowLinks();
      const fallback = [was.id, was.next, was.previous].find((id) => id !== undefined && rows.has(id));
      if (fallback) rows.get(fallback)?.focus();
      if (doneMessage.current) {
        setToast(doneMessage.current);
        doneMessage.current = "";
      }
    });
  }, [memberId]);

  const close = () => {
    setError(null);
    router.replace(basePath, { scroll: false });
  };
  const stepHref = (next: SheetStep) =>
    `${basePath}?member=${encodeURIComponent(member?.id ?? "")}${next === "actions" ? "" : `&step=${next}`}`;

  const canAsk =
    !isNoPool && member !== null && !member.isLeft && !member.isMoneyHolder && !member.isPendingMoneyHolder && !member.isNameOnly && !isMoneyHolderLocked;
  const blocked = member ? removeBlock(member, t.sheet) : null;
  const leave = member ? leaveCheck(member, markLeftAction !== undefined, l.sheet) : null;
  const current: SheetStep =
    step === "holder" && canAsk
      ? "holder"
      : step === "remove" && !blocked
        ? "remove"
        : step === "leave" && leave === "can"
          ? "leave"
          : "actions";

  // Opening the sheet puts focus in it (Sheet's autoFocus, #70). A step change inside the open sheet
  // swaps out the row that was pressed, so give focus to the new step: Cancel on remove (the safe
  // choice; on leave too), the request button on holder, and back on the list, the row for the step just left.
  const cancelRemoveRef = useRef<HTMLButtonElement>(null);
  const holderSubmitRef = useRef<HTMLButtonElement>(null);
  const shownStep = useRef<{ id: string; step: SheetStep } | null>(null);
  useEffect(() => {
    const was = shownStep.current;
    shownStep.current = memberId ? { id: memberId, step: current } : null;
    if (!memberId || !was || was.id !== memberId || was.step === current) return;
    if (current === "remove" || current === "leave") cancelRemoveRef.current?.focus();
    else if (current === "holder") holderSubmitRef.current?.focus();
    else {
      const href = `${basePath}?member=${encodeURIComponent(memberId)}&step=${was.step}`;
      [...document.querySelectorAll<HTMLAnchorElement>('[data-slot="drawer-content"] a')]
        .find((link) => link.getAttribute("href") === href)
        ?.focus();
    }
  }, [memberId, current, basePath]);

  // Every action ends by closing the sheet; its confirmation shows once the sheet has gone.
  const run = (action: () => Promise<ActionResult>, done: string) => {
    startTransition(async () => {
      const result = await action();
      if (result.ok) {
        setError(null);
        doneMessage.current = done;
        close();
        return;
      }
      const deletedAccount = result.error === "invalid" && result.issues.some((issue) => issue.code === "account_deleted");
      setError(result.error === "forbidden" ? t.errors.forbidden : deletedAccount ? l.sheet.cantBringBackDeleted : t.errors.failed);
    });
  };
  // The SUC-26 forms post FormData (hidden tripId and memberId), then end like every action.
  const markLeft = (formData: FormData) => {
    if (markLeftAction) run(() => markLeftAction(null, formData), format(l.toast.marked, { name: member?.name ?? "" }));
  };
  const bringBack = (formData: FormData) => {
    if (bringBackAction) run(() => bringBackAction(null, formData), format(l.toast.broughtBack, { name: member?.name ?? "" }));
  };

  const name = member?.name ?? "";
  const title =
    current === "remove"
      ? format(t.remove.title, { name })
      : current === "holder"
        ? format(t.holder.title, { name })
        : current === "leave"
          ? format(l.confirm.title, { name })
          : name;
  const ids = member ? (
    <>
      <input type="hidden" name="tripId" value={tripId} />
      <input type="hidden" name="memberId" value={member.id} />
    </>
  ) : null;

  return (
    <>
      <Sheet
        open={member !== null}
        onOpenChange={(open) => {
          if (!open) close();
        }}
        title={title}
        footer={
          current === "remove" && member ? (
            <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
              <Button ref={cancelRemoveRef} variant="secondary" className="px-4" onClick={() => router.replace(stepHref("actions"), { scroll: false })}>
                {t.remove.cancel}
              </Button>
              <Button
                variant="danger"
                icon={X}
                busy={pending}
                className="px-4"
                onClick={() => run(() => (calls?.remove ?? removeMemberAction)({ tripId, memberId: member.id }), format(t.list.removed, { name }))}
              >
                {format(t.remove.confirm, { name })}
              </Button>
            </div>
          ) : current === "holder" && member ? (
            <Button
              ref={holderSubmitRef}
              block
              icon={Send}
              busy={pending}
              onClick={() =>
                run(() => (calls?.proposeHolder ?? proposeMoneyHolderAction)({ tripId, memberId: member.id }), format(t.list.requestSent, { name }))
              }
            >
              {format(t.holder.submit, { name })}
            </Button>
          ) : current === "leave" && member ? (
            <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
              <Button ref={cancelRemoveRef} variant="secondary" className="px-4" onClick={() => router.replace(stepHref("actions"), { scroll: false })}>
                {l.confirm.cancel}
              </Button>
              <Button type="submit" form={leaveFormId} icon={LogOut} busy={pending} busyLabel={l.confirm.pending} className="px-4">
                {l.confirm.submit}
              </Button>
            </div>
          ) : current === "actions" && member?.isLeft && !member.isDeletedAccount && bringBackAction ? (
            <Button type="submit" form={backFormId} variant="secondary" block icon={Undo2} busy={pending} busyLabel={l.sheet.bringBackPending}>
              {format(l.sheet.bringBack, { name })}
            </Button>
          ) : undefined
        }
      >
        {typeof error === "string" ? (
          <Banner live="alert" title={error} className="mt-3" />
        ) : error ? (
          <ChangedNotice {...error} className="mt-3" />
        ) : null}
        {member && current === "actions" ? (
          <>
            <div className="mt-2 flex items-center gap-3">
              <Avatar name={member.name} size="lg" still />
              <div>
                <p className="m-0 font-bold">{member.name}</p>
                {member.isLeft ? (
                  <LeftPill className="mt-1" />
                ) : member.hasMoneyRecorded ? null : (
                  <p className="m-0 text-small text-ink-muted">{t.sheet.nothingRecorded}</p>
                )}
              </div>
            </div>
            {member.isLeft ? (
              <form id={backFormId} action={bringBack}>
                {ids}
                <p className="m-0 mt-3 text-pretty">{format(l.sheet.leftNote, { name })}</p>
                {member.isDeletedAccount ? (
                  <p className="m-0 mt-1 text-small text-pretty text-ink-muted">{l.sheet.cantBringBackDeleted}</p>
                ) : bringBackAction ? (
                  <p className="m-0 mt-1 text-small text-pretty text-ink-muted">{format(l.sheet.bringBackSub, { name })}</p>
                ) : null}
              </form>
            ) : null}
            <List className="mt-3">
              {isNoPool || member.isMoneyHolder || member.isLeft ? null : member.isPendingMoneyHolder ? (
                <ListRow
                  lead={<RowIcon icon={Clock} />}
                  title={format(t.sheet.pendingHolder, { name: member.name })}
                  sub={format(t.sheet.pendingHolderSub, { name: member.name })}
                />
              ) : isMoneyHolderLocked ? (
                <ListRow lead={<RowIcon icon={Lock} />} title={t.sheet.holderLockedReason} />
              ) : member.isNameOnly ? (
                <ListRow lead={<RowIcon icon={Lock} />} title={t.sheet.askHolder} sub={t.sheet.holderNeedsLine} />
              ) : (
                <ListRow
                  lead={<RowIcon icon={Wallet} />}
                  title={t.sheet.askHolder}
                  sub={holderName ? format(t.sheet.currentHolder, { name: holderName }) : undefined}
                  href={stepHref("holder")}
                  chevron
                />
              )}
              {member.isLeft ? null : leave === "can" ? (
                <ListRow
                  lead={<RowIcon icon={LogOut} />}
                  title={format(l.sheet.markLeft, { name: member.name })}
                  sub={format(l.sheet.markLeftSub, { name: member.name })}
                  href={stepHref("leave")}
                  chevron
                />
              ) : leave ? (
                <ListRow lead={<RowIcon icon={Lock} />} title={l.sheet.cantLeave} sub={leave.block} />
              ) : blocked ? (
                <ListRow lead={<RowIcon icon={Lock} />} title={t.sheet.cantRemove} sub={blocked} />
              ) : (
                <ListRow
                  lead={<RowIcon icon={X} />}
                  title={format(t.sheet.remove, { name: member.name })}
                  sub={t.sheet.removeOk}
                  href={stepHref("remove")}
                  chevron
                />
              )}
            </List>
            {member.isPendingMoneyHolder ? (
              <Button
                variant="ghost"
                size="sm"
                busy={pending}
                className="mt-2 -ml-1.5"
                onClick={() => run(() => (calls?.cancelHolderRequest ?? cancelMoneyHolderRequestAction)({ tripId }), t.list.requestCancelled)}
              >
                {t.sheet.cancelRequest}
              </Button>
            ) : null}
          </>
        ) : null}
        {member && current === "remove" ? (
          <>
            <p className="m-0 mt-1">{format(t.remove.body, { name })}</p>
            <p className="m-0 mt-2 text-small text-ink-muted">{format(t.remove.undo, { name })}</p>
          </>
        ) : null}
        {member && current === "leave" ? (
          <form id={leaveFormId} action={markLeft}>
            {ids}
            <PointList heading={l.confirm.changesHeading} icon={LogOut} points={l.confirm.changes.map((p) => format(p, { name }))} />
            <PointList heading={l.confirm.staysHeading} icon={Check} points={l.confirm.stays.map((p) => format(p, { name }))} />
            <p className="m-0 mt-3 text-small text-ink-muted">{format(l.confirm.undo, { name })}</p>
          </form>
        ) : null}
        {member && current === "holder" ? (
          <>
            <p className="m-0 mt-1">{format(t.holder.help, { name })}</p>
            <p className="m-0 mt-2 text-small text-ink-muted">{t.holder.lockNote}</p>
          </>
        ) : null}
      </Sheet>
      <Toast message={toast} onDismiss={() => setToast("")} />
    </>
  );
}
