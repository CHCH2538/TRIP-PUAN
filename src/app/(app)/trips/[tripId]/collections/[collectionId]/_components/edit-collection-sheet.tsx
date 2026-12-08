"use client";

import { useActionState, useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { History, Lock } from "lucide-react";
import { Banner } from "@/components/tp/banner";
import { Button } from "@/components/tp/button";
import { Field } from "@/components/tp/field";
import { Icon } from "@/components/tp/icon";
import { Sheet } from "@/components/tp/sheet";
import { format } from "@/strings/format";
import { DueHelp } from "../../_components/due-help";
import { formErrors } from "../../_components/issues";
import { useReturnFocus } from "../../_components/return-focus";
import type { FormAction } from "../../_components/types";
import { useText } from "@/strings/text";
import { collections as thCollections } from "@/strings/th/collections";
import { limits as thLimits } from "@/strings/th/limits";

export type EditCollectionSheetProps = {
  collection: {
    collectionId: string;
    collectionNumber: number;
    /** The custom name, or null for the default "เก็บเงินรอบที่ {n}". */
    name: string | null;
    /** "YYYY-MM-DD". */
    dueDate: string;
  };
  /** "YYYY-MM-DD" from the server: the earliest due date allowed. */
  today: string;
  /** The Server Action. FormData: `name` (empty means the default name) and `dueDate` ("YYYY-MM-DD"). */
  action: FormAction;
  /** Where closing the sheet goes (the Collection). */
  closeHref: string;
  /** The ID of the link that opens this sheet: focus goes back to it after closing. */
  openerId?: string;
  /**
   * SUC-106: why the amounts are not here. The Settlement started (for anyone); the Trip creator, who can
   * lower them from the Collection's page; or the Money holder who is not the creator, who can't.
   */
  amountsLock: "settling" | "creator" | "holder";
};

/** S08 edit: the Trip creator or Money holder changes the name or the due date. Amounts are lowered elsewhere (SUC-106). */
export function EditCollectionSheet({ collection, today, action, closeHref, openerId, amountsLock }: EditCollectionSheetProps) {
  const strings = { collections: useText("collections", thCollections), limits: useText("limits", thLimits) };
  const t = strings.collections;
  const tryLater = strings.limits.tryLater;
  const router = useRouter();
  useReturnFocus(openerId);
  const [state, formAction, isPending] = useActionState(action, null);
  // Controlled: React resets uncontrolled fields after every submit, and an error must keep them.
  const [name, setName] = useState(collection.name ?? "");
  const [dueDate, setDueDate] = useState(collection.dueDate);

  const errors = formErrors(state, t.edit.issues, t.failed, undefined, tryLater);
  const formRef = useRef<HTMLFormElement>(null);
  const touched = useRef(false);
  useEffect(() => {
    if (!state || state.ok || !touched.current) return;
    formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [state]);

  const formId = useId();
  const defaultName = format(t.defaultName, { number: collection.collectionNumber });

  return (
    <Sheet
      open
      onOpenChange={(open) => {
        // Replace, so Back does not reopen the sheet; keep the scroll, so the opener is still in view.
        if (!open) router.replace(closeHref, { scroll: false });
      }}
      title={format(t.edit.title, { number: collection.collectionNumber })}
      footer={
        <>
          <Button type="submit" form={formId} block busy={isPending} busyLabel={t.edit.saving}>
            {t.edit.submit}
          </Button>
          <p className="m-0 flex items-start gap-2 text-small text-ink-muted">
            <Icon icon={History} size={16} className="mt-0.5" />
            {t.edit.history}
          </p>
        </>
      }
    >
      <form
        id={formId}
        ref={formRef}
        action={formAction}
        noValidate
        onPointerDown={() => (touched.current = true)}
        onKeyDown={() => (touched.current = true)}
      >
        {errors.fields.size > 0 ? (
          <Banner live="alert" title={format(t.edit.errorSummary, { count: errors.fields.size })} className="mt-2" />
        ) : errors.form ? (
          <Banner live="alert" title={errors.form} className="mt-2" />
        ) : null}

        <Field
          label={t.edit.nameLabel}
          name="name"
          autoComplete="off"
          placeholder={defaultName}
          value={name}
          onChange={(event) => setName(event.target.value)}
          error={errors.fields.get("name")}
          help={format(t.edit.nameHelp, { name: defaultName })}
        />

        <Field
          label={t.edit.dueLabel}
          name="dueDate"
          type="date"
          min={today}
          value={dueDate}
          onChange={(event) => setDueDate(event.target.value)}
          error={errors.fields.get("dueDate")}
          help={<DueHelp date={dueDate} help={t.edit.dueHelp} />}
        />

        <p className="m-0 mt-5 flex items-start gap-2 border-t border-line pt-3 text-[14px] leading-normal font-medium">
          <Icon icon={Lock} className="mt-0.5" />
          {t.edit.amountsFixed[amountsLock]}
        </p>
      </form>
    </Sheet>
  );
}
