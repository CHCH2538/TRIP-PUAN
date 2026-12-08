"use client";

import { useActionState } from "react";
import { Handshake } from "lucide-react";
import { Banner } from "@/components/tp/banner";
import { Button } from "@/components/tp/button";
import type { FormAction } from "../../collections/_components/types";
import { useText } from "@/strings/text";
import { settlement as thSettlement } from "@/strings/th/settlement";

/** "เริ่มเคลียร์เงิน": one button, no sheet. Starting loses nothing: records can still change, and the rest is worked out again. */
export function StartSettlement({ action }: { action: FormAction }) {
  const t = useText("settlement", thSettlement).start;
  const [state, formAction, pending] = useActionState(action, null);
  const failed = state?.ok === false;
  return (
    <form action={formAction} className="mt-4">
      {failed ? <Banner live="alert" title={t.failed} className="mb-3" /> : null}
      <Button type="submit" block icon={Handshake} busy={pending} busyLabel={t.pending}>
        {t.button}
      </Button>
    </form>
  );
}
