"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition, type FormEvent } from "react";
import { flushSync } from "react-dom";
import { Banner } from "@/components/tp/banner";
import { Button } from "@/components/tp/button";
import { Section } from "@/components/tp/section";
import { isTripCode } from "@/domain/trip-code";
import type { TripLook } from "@/server/data/trips";
import { LookPicker } from "../../../_components/look-picker";
import { lookDraftFrom, toTripLook } from "../../../_components/look-draft";
import { updateTripLookAction } from "../../../actions";
import { useText } from "@/strings/text";
import { createTrip as thCreateTrip } from "@/strings/th/create-trip";
import { trip as thTrip } from "@/strings/th/trip";

type Props = {
  tripId: string;
  look: TripLook;
  destination: string;
  preview: { name: string; meta: string };
};

/** S17: the Trip creator changes the code, colour or sticker with the same picker as Create trip. */
export function LookEditor({ tripId, look, destination, preview }: Props) {
  const strings = { trip: useText("trip", thTrip), createTrip: useText("createTrip", thCreateTrip) };
  const t = strings.trip.settings;
  const router = useRouter();
  const [draft, setDraft] = useState(() => lookDraftFrom(look, destination));
  const [codeError, setCodeError] = useState(false);
  const [failed, setFailed] = useState(false);
  const [saving, startSaving] = useTransition();
  const formRef = useRef<HTMLFormElement>(null);

  /** Shows the code's error and moves focus to the code field, so the error is heard where it is (C-22). */
  const showCodeError = () => {
    flushSync(() => setCodeError(true));
    formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  };

  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;
    setFailed(false);
    if (!isTripCode(draft.code)) return showCodeError();
    startSaving(async () => {
      const result = await updateTripLookAction({ tripId, look: toTripLook(draft) });
      if (result.ok) return router.push(`/trips/${tripId}`);
      if (result.error === "invalid" && result.issues.some((i) => i.path === "look.code")) return showCodeError();
      setFailed(true);
    });
  };

  return (
    <form ref={formRef} method="post" noValidate onSubmit={save} className="pb-8">
      {failed ? <Banner live="alert" className="mt-4" title={t.failed} body={t.failedBody} /> : null}
      <Section title={t.look}>
        <LookPicker
          value={draft}
          onChange={(next) => {
            setDraft(next);
            setCodeError(false);
          }}
          destination={destination}
          preview={preview}
          codeError={codeError ? strings.createTrip.errors.code : undefined}
        />
      </Section>
      <Button type="submit" block className="mt-8" busy={saving} busyLabel={t.saving}>
        {t.save}
      </Button>
    </form>
  );
}
