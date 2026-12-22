"use client";

import { useId, useRef, useState, useSyncExternalStore, type MouseEvent } from "react";
import { Download, TriangleAlert } from "lucide-react";
import { Icon } from "@/components/tp/icon";
import { buttonVariants } from "@/components/tp/button-variants";
import { isInsideLine } from "@/lib/inside-line";
import { openInPhoneBrowser } from "@/lib/liff";
import { cn } from "@/lib/utils";
import { useText } from "@/strings/text";
import { account as thAccount } from "@/strings/th/account";

type Step = "idle" | "preparing" | "ready" | "failed" | "cantSave";

/**
 * The export as a file in memory: the same route, with the session cookie the browser already holds.
 * No token and no data in any address. The name is the one the server gives (Content-Disposition).
 */
async function fetchMyData(href: string): Promise<File> {
  const response = await fetch(href, { credentials: "same-origin", cache: "no-store" });
  if (!response.ok) throw new Error("export_failed");
  const name = /filename="([^"/\\]+)"/.exec(response.headers.get("Content-Disposition") ?? "")?.[1];
  return new File([await response.text()], name ?? "trip-puan-my-data.json", { type: "application/json" });
}

const nameOf = (error: unknown): unknown => (error as { name?: unknown } | null)?.name;

/** The user agent never changes while the page is open. */
const neverChanges = () => () => {};
const insideLineNow = () => isInsideLine(window.navigator.userAgent);
const notOnTheServer = () => false;

/**
 * "ดาวน์โหลดข้อมูลของฉัน" (SUC-54). A plain download link, which every browser but LINE's follows by
 * itself. Inside LINE the link shows the JSON as text and saves nothing (SUC-81), so there the press
 * fetches the file and hands it to the phone's share sheet ("Save to Files"), as save-qr.ts does for
 * the QR. The sheet opens only on a press: when the fetch outlasts it, the file is kept and the next
 * press opens the sheet at once. A phone that can't share a file from LINE is told why, with a way to
 * open this page in its own browser, where the person signs in and the plain link works.
 *
 * SUC-94: the file holds the person's LINE user ID and their receiving account numbers in full (a
 * PromptPay ID, a bank account, one still waiting: SUC-87), and the share sheet is one tap
 * from a chat. So inside LINE one line above the button says what the file holds, from the start and
 * through every step: read before the press, with no extra tap. It is decided by the same read of the
 * user agent as the press, so wherever the share sheet can open, the line is there. Outside LINE the
 * browser saves the file and no sheet opens, so there is no line.
 */
export function DownloadMyData({ href }: { href: string }) {
  const t = useText("account", thAccount).data;
  const [step, setStep] = useState<Step>("idle");
  const kept = useRef<File | null>(null);
  const insideLine = useSyncExternalStore(neverChanges, insideLineNow, notOnTheServer);
  const warningId = useId();

  const download = async (event: MouseEvent<HTMLAnchorElement>) => {
    if (!insideLineNow()) return;
    event.preventDefault();
    if (step === "preparing") return;

    let file = kept.current;
    const isFetchedNow = !file;
    if (!file) {
      setStep("preparing");
      try {
        file = await fetchMyData(href);
      } catch {
        return setStep("failed");
      }
      kept.current = file;
    }

    if (typeof navigator.canShare !== "function" || !navigator.canShare({ files: [file] })) return setStep("cantSave");
    try {
      await navigator.share({ files: [file] });
      kept.current = null;
      setStep("idle");
    } catch (error) {
      // Closed without saving, or (after the fetch) the press was too long ago for the sheet to open.
      const canRetry = nameOf(error) === "AbortError" || (isFetchedNow && nameOf(error) === "NotAllowedError");
      setStep(canRetry ? "ready" : "cantSave");
    }
  };

  const openInBrowser = (event: MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault();
    void openInPhoneBrowser(event.currentTarget.href);
  };

  const message = { idle: "", preparing: t.preparing, ready: t.ready, failed: t.failed, cantSave: t.lineCantSave }[step];
  // A problem is not small print: the two failures read in ink, the two progress lines stay muted.
  const tone = step === "failed" || step === "cantSave" ? "font-semibold text-ink" : "text-ink-muted";

  return (
    <>
      {insideLine ? (
        <p id={warningId} className="m-0 mb-2 flex max-w-[40ch] items-start gap-1.5 text-small font-semibold text-pretty text-ink">
          <Icon icon={TriangleAlert} size={16} className="mt-px shrink-0" />
          {t.shareWarning}
        </p>
      ) : null}
      <a
        href={href}
        download
        onClick={download}
        aria-busy={step === "preparing" || undefined}
        aria-describedby={insideLine ? warningId : undefined}
        className={buttonVariants({ variant: "secondary" })}
      >
        <Icon icon={Download} />
        {t.download}
      </a>
      <p role="status" className={message ? cn("m-0 mt-2 max-w-[40ch] text-small text-pretty", tone) : "sr-only"}>
        {message}
      </p>
      {step === "cantSave" ? (
        // This page again, with LINE's own mark for "open in the phone's browser". Nothing else is in it.
        <a href="?openExternalBrowser=1" onClick={openInBrowser} className={buttonVariants({ variant: "ghost", size: "sm", className: "-ml-1.5" })}>
          {t.openInBrowser}
        </a>
      ) : null}
    </>
  );
}
