"use client";

import { useId, useRef, useState, useTransition, type FormEvent } from "react";
import { flushSync } from "react-dom";
import { Link as LinkIcon, Plus, Users } from "lucide-react";
import { Banner } from "@/components/tp/banner";
import { Button } from "@/components/tp/button";
import { ChangedNotice, type ChangedNoticeProps } from "@/components/tp/changed-notice";
import { Field } from "@/components/tp/field";
import { Icon } from "@/components/tp/icon";
import { Sheet } from "@/components/tp/sheet";
import { Toast } from "@/components/tp/toast";
import { format } from "@/strings/format";
import { addNameOnlyMemberAction } from "../actions";
import { useText } from "@/strings/text";
import { members as thMembers } from "@/strings/th/members";

/** S16 "add": the Trip creator adds a name-only Member. */
export function AddMemberSheet({ tripId, isNoPool = false }: { tripId: string; /** SUC-113 */ isNoPool?: boolean }) {
  const t = useText("members", thMembers);
  const formId = useId();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  /** A wrong name shows under the field; a save that failed or isn't allowed shows at the top. */
  const [nameError, setNameError] = useState<string | null>(null);
  const [error, setError] = useState<string | ChangedNoticeProps | null>(null);
  const [toast, setToast] = useState("");
  const [pending, startTransition] = useTransition();
  const formRef = useRef<HTMLFormElement>(null);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    startTransition(async () => {
      const result = await addNameOnlyMemberAction({ tripId, name });
      if (result.ok) {
        setToast(format(t.list.added, { name: name.trim() }));
        setName("");
        setNameError(null);
        setError(null);
        setOpen(false);
        return;
      }
      if (result.error === "invalid") {
        // The submit button is in the sheet's footer: move focus to the field the error is under (C-22).
        flushSync(() => {
          setNameError(t.add.nameError);
          setError(null);
        });
        formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
      } else {
        setNameError(null);
        setError(result.error === "forbidden" ? t.errors.forbidden : t.errors.failed);
      }
    });
  };

  return (
    <>
      <Sheet
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) {
            setNameError(null);
            setError(null);
          }
        }}
        trigger={
          <Button variant="secondary" size="sm" icon={Plus}>
            {t.list.addName}
          </Button>
        }
        title={t.add.title}
        footer={
          <Button type="submit" form={formId} block icon={Plus} busy={pending}>
            {t.add.submit}
          </Button>
        }
      >
        {typeof error === "string" ? (
          <Banner live="alert" title={error} className="mt-3" />
        ) : error ? (
          <ChangedNotice {...error} className="mt-3" />
        ) : null}
        <form ref={formRef} id={formId} onSubmit={submit} noValidate>
          <Field
            label={t.add.name}
            help={t.add.nameHelp}
            error={nameError ?? undefined}
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={80}
            autoComplete="off"
            required
          />
          <p className="m-0 mt-4 flex gap-2 text-small text-ink-muted">
            <Icon icon={Users} size={18} className="mt-0.5 shrink-0" />
            {isNoPool ? t.add.noteNoPool : t.add.noteMoney}
          </p>
          <p className="m-0 mt-2 flex gap-2 text-small text-ink-muted">
            <Icon icon={LinkIcon} size={18} className="mt-0.5 shrink-0" />
            {t.add.noteClaim}
          </p>
        </form>
      </Sheet>
      <Toast message={toast} onDismiss={() => setToast("")} />
    </>
  );
}
