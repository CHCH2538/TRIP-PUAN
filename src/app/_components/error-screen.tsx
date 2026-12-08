"use client";

import { useState, useSyncExternalStore, useTransition } from "react";
import Link from "next/link";
import { unstable_isUnrecognizedActionError } from "next/navigation";
import { RotateCw, TriangleAlert } from "lucide-react";
import { Button } from "@/components/tp/button";
import { OfflineState } from "@/components/tp/offline-state";
import { ResultState } from "@/components/tp/result-state";
import { buttonVariants } from "@/components/tp/button-variants";
import { hasDraftForPage } from "@/lib/skew-draft";
import { useText } from "@/strings/text";
import { errors as thErrors } from "@/strings/th/errors";
import { tp as thTp } from "@/strings/th/tp";

function subscribe(onChange: () => void) {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}

/** The browser's own online flag. The server render assumes online, so hydration matches. */
function useOnline() {
  return useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true,
  );
}

export type ErrorScreenProps = {
  /** Next's retry(): fetches the segment again and re-renders it. */
  retry: () => void;
  /** What the boundary caught. A Server Action the server no longer has gets its own notice. */
  error?: unknown;
};

/**
 * S20 Offline or error, as a whole screen.
 * - Offline: the tp OfflineState (เชื่อมต่อไม่ได้), whose one action is retry. A way out wouldn't load either.
 * - Online: the server failed, so the copy doesn't blame the connection. Retry first, then a quiet way
 *   back to ทริปของฉัน in case this page keeps failing. Leaving the page clears the error.
 * Retry stays busy until the segment has been fetched again.
 * - A new version went live while the page was open (SUC-78): the page's Server Actions are gone, and
 *   retry() would keep the old JavaScript and fail again. The screen says so in the sun tone (nothing is
 *   broken, the app is just newer), and its one button loads the page in full, which brings the new
 *   version. No link to ทริปของฉัน here: it would keep the old JavaScript too.
 */
export function ErrorScreen({ retry, error }: ErrorScreenProps) {
  const strings = { errors: useText("errors", thErrors), tp: useText("tp", thTp) };
  const t = strings.errors;
  const offline = strings.tp.offline;
  const online = useOnline();
  const [retrying, startTransition] = useTransition();
  const onRetry = () => startTransition(() => retry());
  // Stays busy until the browser has loaded the page again.
  const [reloading, setReloading] = useState(false);
  // SUC-78: a form here kept what was typed, so the screen says it comes back. Read once, in the browser.
  const [kept] = useState(() => typeof window !== "undefined" && hasDraftForPage());

  if (unstable_isUnrecognizedActionError(error)) {
    const reload = () => {
      setReloading(true);
      window.location.reload();
    };
    return (
      <main className="flex flex-1 flex-col pb-8">
        <ResultState
          icon={RotateCw}
          title={t.updated.title}
          body={kept ? t.updated.bodyKept : t.updated.body}
          as="h1"
          className="flex-1"
          action={
            <Button block busy={reloading} busyLabel={t.updated.reloading} onClick={reload}>
              {t.updated.action}
            </Button>
          }
        />
      </main>
    );
  }

  return (
    <main className="flex flex-1 flex-col pb-8">
      {online ? (
        <ResultState
          icon={TriangleAlert}
          tone="error"
          title={t.failed.title}
          body={t.failed.body}
          as="h1"
          className="flex-1"
          action={
            <div className="grid gap-3">
              <Button block busy={retrying} busyLabel={offline.retrying} onClick={onRetry}>
                {offline.retry}
              </Button>
              <Link href="/" className={buttonVariants({ variant: "ghost", block: true })}>
                {t.toMyTrips}
              </Link>
            </div>
          }
        />
      ) : (
        <OfflineState as="h1" retrying={retrying} onRetry={onRetry} className="flex-1" />
      )}
    </main>
  );
}
