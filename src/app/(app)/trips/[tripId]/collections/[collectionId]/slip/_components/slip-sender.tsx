"use client";

// S09 upload (as a screen) and S10 sending, sent, unreadable and used (SUC-12). Presentational: the
// page binds the Server Action; this picks the image, prepares it and hands it over.
import { startTransition, useActionState, useEffect, useId, useRef, useState, type ChangeEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Camera, ImageIcon, Lock, TriangleAlert, X } from "lucide-react";
import { Amount } from "@/components/tp/amount";
import { Banner } from "@/components/tp/banner";
import { Button } from "@/components/tp/button";
import { Icon } from "@/components/tp/icon";
import { Reason } from "@/components/tp/reason";
import { buttonVariants } from "@/components/tp/button-variants";
import { formatDate } from "@/domain/dates";
import type { ActionResult } from "@/lib/action-result";
import { cn } from "@/lib/utils";
import { format } from "@/strings/format";
import { formErrors } from "../../../_components/issues";
import { PICKED_IMAGE_MAX_BYTES, prepareSlipImage } from "@/lib/slip-image";
import { SlipGlyph, SlipResult, SlipThumb } from "./slip-result";
import { SlipStatus } from "./slip-status";
import type { SlipAction, SlipContext, SlipOutcome, SlipView } from "./types";
import { useLocale, useText } from "@/strings/text";
import { limits as thLimits } from "@/strings/th/limits";
import { slip as thSlip } from "@/strings/th/slip";

export type SlipSenderProps = SlipContext & {
  /** Bound by the page to this Trip and Collection. The form sends no IDs. */
  action: SlipAction;
  /** After "ส่งสลิปใหม่": the last rejection's reason, shown small above the picker. */
  previousRejection?: { reason: string };
};

type Attempt = { intent: "send"; file: File } | { intent: "send_unreadable"; slipId: string };
type Result = ActionResult<SlipOutcome>;

const invalid = (path: string, code: string): Result => ({ ok: false, error: "invalid", issues: [{ path, code }] });

const objectUrl = (file: File) => (typeof URL.createObjectURL === "function" ? URL.createObjectURL(file) : null);

export function SlipSender({ action, previousRejection, ...context }: SlipSenderProps) {
  const locale = useLocale();
  const strings = { slip: useText("slip", thSlip), limits: useText("limits", thLimits) };
  const t = strings.slip;
  const tryLater = strings.limits.tryLater;
  const router = useRouter();
  const holder = context.holder.displayName;
  const rootRef = useRef<HTMLDivElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const errorId = useId();
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  // "เลือกรูปใหม่" / "เลือกสลิปอื่น": back to the picker, which offers the camera as well as the gallery.
  const [repick, setRepick] = useState(false);

  // Prepare the image here, and never let a throw reach the error boundary: a dropped connection in
  // LINE's browser should offer a retry, not a crash.
  const [state, dispatch, isPending] = useActionState<Result | null, FormData>(async (previous, formData) => {
    try {
      if (formData.get("intent") === "send") {
        const original = formData.get("slip");
        if (!(original instanceof File) || original.size === 0) return invalid("slip", "required");
        if (original.size > PICKED_IMAGE_MAX_BYTES) return invalid("slip", "too_big");
        let prepared: File;
        try {
          prepared = await prepareSlipImage(original);
        } catch {
          return invalid("slip", "not_image");
        }
        formData.set("slip", prepared);
      }
      return await action(previous, formData);
    } catch {
      return { ok: false, error: "failed" };
    }
  }, null);

  // Revoke the old preview when a new one replaces it, and on leaving.
  useEffect(() => {
    if (!preview) return;
    return () => URL.revokeObjectURL(preview);
  }, [preview]);

  const send = (next: Attempt) => {
    setRepick(false);
    setAttempt(next);
    const formData = new FormData();
    formData.set("intent", next.intent);
    if (next.intent === "send") formData.set("slip", next.file);
    else formData.set("slipId", next.slipId);
    startTransition(() => dispatch(formData));
  };

  const onPick = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = ""; // so picking the same file again still fires
    if (!file) return;
    setPreview(objectUrl(file));
    send({ intent: "send", file });
  };
  const openGallery = () => galleryRef.current?.click();
  const pickAgain = () => {
    setRepick(true);
    setPreview(null);
  };
  const openCamera = () => cameraRef.current?.click();

  const failure = state && !state.ok ? state : null;
  const errors = formErrors(failure, t.issues, t.failed, undefined, tryLater);
  const fieldError = errors.fields.get("slip") ?? errors.fields.get("slipId");
  const isAlreadyWaiting =
    failure?.error === "invalid" && failure.issues.some((i) => i.path === "slip" && i.code === "already_waiting");

  let view: SlipView = "pick";
  if (isPending) view = "sending";
  else if (repick) view = "pick";
  else if (state?.ok) view = state.data.outcome === "sent" ? "waiting" : state.data.outcome;

  // Sent: drop `?new=1`, so coming back to this page later shows the Slip's state, not the picker.
  // replaceState keeps this screen as it is (the App Router syncs it without a server render).
  const sent = state?.ok && state.data.outcome === "sent";
  useEffect(() => {
    if (!sent) return;
    const url = new URL(window.location.href);
    if (!url.searchParams.has("new")) return;
    url.searchParams.delete("new");
    window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
  }, [sent]);

  // A Slip is already waiting (another tab): the refreshed page shows SlipStatus waiting.
  useEffect(() => {
    if (isAlreadyWaiting) router.refresh();
  }, [isAlreadyWaiting, router]);

  // Each new outcome moves focus to its heading, so screen readers hear what happened.
  useEffect(() => {
    if (view === "pick" && !state) return;
    rootRef.current?.querySelector<HTMLElement>("h2")?.focus();
  }, [view, state]);

  const inputs = (
    <>
      <input ref={galleryRef} type="file" accept="image/*" onChange={onPick} tabIndex={-1} aria-hidden="true" className="sr-only" />
      <input
        ref={cameraRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={onPick}
        tabIndex={-1}
        aria-hidden="true"
        className="sr-only"
      />
    </>
  );

  const backToTrip = (
    <Link href={context.tripHref} className={buttonVariants({ variant: "secondary", block: true })}>
      {t.backToTrip}
    </Link>
  );
  const thumb = preview ? (
    <div className="mt-4 flex justify-center">
      <SlipThumb src={preview} alt={t.pickedAlt} />
    </div>
  ) : null;

  let screen;
  if (view === "sending") {
    screen = (
      <SlipResult role="status" visual={<SlipGlyph spin />} title={t.sendingTitle} body={t.sendingBody}>
        {thumb}
      </SlipResult>
    );
  } else if (view === "waiting" && state?.ok && state.data.outcome === "sent") {
    screen = (
      <SlipStatus
        {...context}
        slip={{ status: "waiting", sentAt: state.data.sentAt, isUnchecked: attempt?.intent === "send_unreadable" }}
        newSlipHref={context.payHref}
        localPreviewSrc={preview ?? undefined}
      />
    );
  } else if (view === "unreadable" && state?.ok && state.data.outcome === "unreadable") {
    const { slipId } = state.data;
    screen = (
      <SlipResult
        visual={<SlipGlyph tone="err" icon={TriangleAlert} />}
        title={t.unreadableTitle}
        body={format(t.unreadableBody, { name: holder })}
        actions={
          <>
            <Button block icon={ImageIcon} onClick={pickAgain}>
              {t.pickAgain}
            </Button>
            <Button variant="secondary" block onClick={() => send({ intent: "send_unreadable", slipId })}>
              {format(t.sendAnyway, { name: holder })}
            </Button>
          </>
        }
      >
        {thumb}
      </SlipResult>
    );
  } else if (view === "used" && state?.ok && state.data.outcome === "used") {
    const { usedOn } = state.data;
    screen = (
      <SlipResult
        visual={<SlipGlyph tone="err" icon={X} />}
        title={t.usedTitle}
        body={usedOn ? format(t.usedHere, { date: formatDate(usedOn, locale) }) : t.usedElsewhere}
        actions={
          <>
            <Button block icon={ImageIcon} onClick={pickAgain}>
              {t.pickOther}
            </Button>
            {backToTrip}
          </>
        }
      >
        {thumb}
      </SlipResult>
    );
  } else {
    screen = (
      <div className="flex flex-1 flex-col">
        {errors.form ? (
          <div className="mt-2 grid gap-3">
            <Banner live="alert" title={errors.form} body={failure?.error === "failed" ? t.failedBody : undefined} />
            {failure?.error === "failed" && attempt ? (
              <Button variant="secondary" size="sm" onClick={() => send(attempt)} className="justify-self-start">
                {t.retry}
              </Button>
            ) : null}
          </div>
        ) : null}

        <div className="pt-4">
          <h2 tabIndex={-1} className="m-0 text-heading outline-none">
            {t.pickTitle}
          </h2>
          <p className="m-0 mt-3 text-label text-ink-muted">{format(t.payTo, { name: holder })}</p>
          <Amount satang={context.satang} size="md" className="mt-1 block" />
          {previousRejection ? (
            <Reason
              name={holder}
              text={previousRejection.reason}
              heading={format(t.lastRejected, { name: holder })}
              className="mt-4"
            />
          ) : null}
        </div>

        <div className="mt-auto grid gap-3 pt-space-6">
          {fieldError ? (
            <p
              id={errorId}
              role="alert"
              className="m-0 flex items-start gap-1.5 bg-tomato px-2.5 py-1.5 text-[13px] leading-[1.4] font-semibold text-on-tomato"
            >
              <Icon icon={TriangleAlert} size={16} className="mt-px" />
              {fieldError}
            </p>
          ) : null}
          <p className="m-0 text-small text-ink-muted">{t.pickHelp}</p>
          <Button block icon={ImageIcon} onClick={openGallery} aria-describedby={fieldError ? errorId : undefined}>
            {t.fromGallery}
          </Button>
          <Button variant="secondary" block icon={Camera} onClick={openCamera} aria-describedby={fieldError ? errorId : undefined}>
            {t.fromCamera}
          </Button>
          <p className="m-0 mt-1 flex items-start gap-2 text-[14px] leading-normal font-medium">
            <Icon icon={Lock} size={18} className="mt-0.5" />
            {t.privacy}
          </p>
          <Link href={context.payHref} className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "justify-self-center")}>
            {t.notPaidYet}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div ref={rootRef} className="flex flex-1 flex-col">
      {inputs}
      {screen}
    </div>
  );
}
