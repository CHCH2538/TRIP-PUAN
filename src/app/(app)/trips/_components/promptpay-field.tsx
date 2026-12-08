"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import { Check, QrCode, ShieldCheck, Upload } from "lucide-react";
import { Banner } from "@/components/tp/banner";
import { Button } from "@/components/tp/button";
import { Field } from "@/components/tp/field";
import { Icon } from "@/components/tp/icon";
import { maskPromptPayId, parsePromptPayId, type PromptPayId } from "@/domain/promptpay-id";
import { cn } from "@/lib/utils";
import { format } from "@/strings/format";
import type { PromptPayEntry, QrReadResult, QrRefusal, ReadQr } from "./promptpay-entry";
import { useText } from "@/strings/text";
import { receivingAccount as thReceivingAccount } from "@/strings/th/receiving-account";

export type PromptPayFieldProps = {
  value: PromptPayEntry;
  onChange: (value: PromptPayEntry) => void;
  /** Decodes and checks a picked picture, in the browser. */
  readQr: ReadQr;
  label: ReactNode;
  /** Help under the typed field. */
  help?: ReactNode;
  /** Shown in the empty typed field. */
  placeholder?: string;
  /** The server's message for the typed field. */
  error?: ReactNode;
  /**
   * Form field names, for a form that posts FormData: the typed text goes as `typed`, the QR's text as
   * `qr`. Leave out when the form sends its own state.
   */
  names?: { typed: string; qr: string };
  /** When the QR had an amount in it: what the amount will be instead. Defaults to the Collection wording. */
  hadAmountText?: string;
  className?: string;
};

type Read = { state: "idle" } | { state: "reading" } | { state: "refused"; reason: QrRefusal } | { state: "confirm"; result: Extract<QrReadResult, { ok: true }> };

/** "โอนเข้า พร้อมเพย์ xxx-xxx-5678": masked on screen, said as kind plus last digits to screen readers. */
export function PromptPayTo({ id, template = "to" }: { id: PromptPayId; template?: "to" }) {
  const t = useText("receivingAccount", thReceivingAccount);
  const masked = maskPromptPayId(id);
  // The masked ID never breaks across lines.
  const [before, after = ""] = t.confirm[template].split("{masked}");
  return (
    <>
      <span aria-hidden="true">
        {before}
        <span className="whitespace-nowrap">{masked}</span>
        {after}
      </span>
      <span className="sr-only">{format(t.confirm.toSr, { kind: t.kind[id.kind], digits: id.value.slice(-4) })}</span>
    </>
  );
}

/**
 * The Money holder's PromptPay (SUC-48): type the number as before, or upload their own bank QR. A
 * picture is read in the browser and confirmed before it counts: the kind of ID and its masked value.
 * Each refusal says why, and that typing still works.
 */
export function PromptPayField({ value, onChange, readQr, label, help, placeholder, error, names, hadAmountText, className }: PromptPayFieldProps) {
  const t = useText("receivingAccount", thReceivingAccount);
  const [editing, setEditing] = useState(false);
  const [read, setRead] = useState<Read>({ state: "idle" });
  const fileRef = useRef<HTMLInputElement>(null);
  const uploadRef = useRef<HTMLButtonElement>(null);
  const confirmRef = useRef<HTMLHeadingElement>(null);
  const changeRef = useRef<HTMLButtonElement>(null);
  const ids = { upload: useId(), confirm: useId() };

  const pick = () => fileRef.current?.click();
  const onFile = async (file: File | undefined) => {
    if (fileRef.current) fileRef.current.value = "";
    if (!file) return;
    setRead({ state: "reading" });
    const result = await readQr(file);
    if (!result.ok) {
      setRead({ state: "refused", reason: result.reason });
      return;
    }
    setRead({ state: "confirm", result });
    requestAnimationFrame(() => confirmRef.current?.focus());
  };
  const use = (result: Extract<QrReadResult, { ok: true }>) => {
    onChange({ kind: "qr", payload: result.payload, id: result.id, hadAmount: result.hadAmount });
    setRead({ state: "idle" });
    // The confirm box goes away: focus moves to the account now set, on its เปลี่ยน button.
    requestAnimationFrame(() => changeRef.current?.focus());
  };
  const clear = () => {
    onChange({ kind: "typed", text: "" });
    requestAnimationFrame(() => uploadRef.current?.focus());
  };

  if (value.kind === "qr") {
    return (
      <div className={cn("mt-4 grid gap-1.5", className)}>
        <span className="text-label">{label}</span>
        <div className="flex min-h-[52px] items-center gap-3 border-2 border-ink bg-surface-raised px-3.5 py-2">
          <Icon icon={QrCode} className="shrink-0" />
          <span className="min-w-0 flex-1">
            <span className="block text-body font-semibold">
              <PromptPayTo id={value.id} />
            </span>
            <span className="block text-small text-ink-muted">
              {t.kind[value.id.kind]} · {t.fromQr}
            </span>
          </span>
          <Button ref={changeRef} variant="ghost" size="sm" onClick={clear}>
            {t.clear}
          </Button>
        </div>
        {names ? <input type="hidden" name={names.qr} value={value.payload} /> : null}
      </div>
    );
  }

  const parsed = parsePromptPayId(value.text);
  const shown = editing || !parsed ? value.text : maskPromptPayId(parsed);

  return (
    <div className={className}>
      <Field
        label={label}
        value={shown}
        onChange={(e) => onChange({ kind: "typed", text: e.target.value })}
        onFocus={() => setEditing(true)}
        onBlur={() => setEditing(false)}
        inputMode="numeric"
        autoComplete="off"
        placeholder={placeholder}
        help={help}
        error={error}
      />
      {/* The masked value is what shows; the form gets the digits. */}
      {names ? <input type="hidden" name={names.typed} value={value.text} /> : null}

      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className="text-small text-ink-muted">{t.upload.or}</span>
        <Button
          ref={uploadRef}
          variant="secondary"
          size="sm"
          icon={Upload}
          busy={read.state === "reading"}
          busyLabel={t.upload.reading}
          onClick={pick}
          aria-describedby={ids.upload}
        >
          {t.upload.button}
        </Button>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          tabIndex={-1}
          aria-hidden="true"
          className="sr-only"
          onChange={(e) => void onFile(e.target.files?.[0])}
        />
      </div>
      <p id={ids.upload} className="m-0 mt-1.5 text-small text-ink-muted">
        {t.upload.help}
      </p>

      {read.state === "refused" ? (
        <Banner
          live="alert"
          title={t.refused[read.reason].title}
          body={`${t.refused[read.reason].body} ${t.upload.typeInstead}`}
          className="mt-3"
        />
      ) : null}

      {read.state === "confirm" ? (
        <section aria-labelledby={ids.confirm} className="mt-3 border-2 border-ink bg-surface-raised px-4 py-3.5">
          <h3 id={ids.confirm} ref={confirmRef} tabIndex={-1} className="m-0 text-[15px] leading-[1.35] font-bold outline-none">
            {t.confirm.title}
          </h3>
          <p className="m-0 mt-1.5 font-display text-[19px] leading-[1.3] font-bold tracking-[-0.01em]">
            <PromptPayTo id={read.result.id} />
          </p>
          <p className="m-0 text-small text-ink-muted">{t.kind[read.result.id.kind]}</p>
          {read.result.hadAmount ? <p className="m-0 mt-2 text-small">{hadAmountText ?? t.confirm.hadAmount}</p> : null}
          <p className="m-0 mt-2 flex items-start gap-1.5 text-small text-ink-muted">
            <Icon icon={ShieldCheck} size={16} className="mt-0.5 shrink-0" />
            <span>{t.confirm.privacy}</span>
          </p>
          <div className="mt-3.5 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
            <Button variant="secondary" size="sm" onClick={pick}>
              {t.confirm.another}
            </Button>
            <Button size="sm" icon={Check} onClick={() => use(read.result)}>
              {t.confirm.use}
            </Button>
          </div>
        </section>
      ) : null}
    </div>
  );
}
