"use client";

import { useState } from "react";
import type { Strings } from "@/strings";
import { Button } from "./button";
import { LineSignInLink } from "./line-sign-in-link";
import { Sheet } from "./sheet";

export type FreshSignInNoPasswordProps = {
  /** The password route (dev's `/auth/line/start?…&fresh=password`, built on the server). */
  passwordUrl: string;
  t: Strings["reauth"];
};

/**
 * SUC-62 fallback panel: the "I don't have a LINE password" text link and its hint, opening a sheet with
 * the steps to set one in the LINE app, the computer/QR alternative and the safety line. The sheet's
 * primary is the password route; "Later" just closes it.
 */
export function FreshSignInNoPassword({ passwordUrl, t }: FreshSignInNoPasswordProps) {
  const f = t.fallback;
  const [open, setOpen] = useState(false);
  return (
    <div className="grid justify-items-center gap-0.5 text-center">
      <Sheet
        open={open}
        onOpenChange={setOpen}
        trigger={
          <Button variant="ghost" size="sm">
            {f.noPassword}
          </Button>
        }
        title={f.sheet.title}
        footer={
          <>
            <LineSignInLink href={passwordUrl} label={f.button} busyLabel={t.busy} />
            <Button variant="secondary" block onClick={() => setOpen(false)}>
              {f.sheet.later}
            </Button>
          </>
        }
      >
        <ol className="m-0 grid list-decimal gap-2 pl-5">
          {f.sheet.steps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
        <p className="m-0 mt-4 text-small">{f.sheet.computer}</p>
        <p className="m-0 mt-2 text-small text-ink-muted">{t.safety}</p>
      </Sheet>
      <p className="m-0 text-small text-ink-muted">{f.noPasswordHint}</p>
    </div>
  );
}
