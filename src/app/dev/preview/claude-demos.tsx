"use client";

// SUC-29 Claude connection: consent, its error pages, the settings list and the "via Claude" label,
// for the design system preview (dev only). Example data only.
import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Avatar } from "@/components/tp/avatar";
import { TopBar } from "@/components/tp/top-bar";
import { ViaAppLabel } from "@/components/tp/via-app-label";
import { buttonVariants } from "@/components/tp/button-variants";
import type { FormAction } from "@/app/(app)/trips/[tripId]/collections/_components/types";
import { ClaudeConsent, type ClaudeConsentProps } from "@/app/oauth/authorize/_components/claude-consent";
import { ClaudeConsentError } from "@/app/oauth/authorize/_components/claude-consent-error";
import { ClaudeConnections, type ClaudeConnectionItem } from "@/app/(app)/account/claude/_components/claude-connections";
import { getStrings } from "@/strings";

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Holds the button busy, then gives up quietly: a real Allow or Don't allow redirects away. */
const pendingAction: FormAction = async () => {
  await wait(1500);
  return { ok: false, error: "invalid", issues: [{ path: "request", code: "invalid_request" }] };
};
const okAction: FormAction = async () => {
  await wait(1200);
  return { ok: true, data: undefined };
};

function State({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="mt-6">
      <p className="m-0 mb-2 text-small text-ink-muted" lang="en">
        {label}
      </p>
      {children}
    </div>
  );
}

/** A phone-width frame for one whole screen. */
function Screen({ children }: { children: ReactNode }) {
  return <div className="flex min-h-[720px] max-w-[430px] flex-col border-2 border-dashed border-line px-4 pb-6">{children}</div>;
}

const CONSENT: ClaudeConsentProps = {
  client: { name: "Claude", host: "claude.ai" },
  signedInAs: "นุ่น",
  loopback: false,
  returnsToHost: "claude.ai",
  asks: ["itinerary", "money", "members"],
  allowAction: pendingAction,
  denyAction: pendingAction,
};

function ConsentScreen(props: Partial<ClaudeConsentProps>) {
  return (
    <Screen>
      <TopBar title={getStrings().claudeConnection.consent.pageTitle} />
      <ClaudeConsent {...CONSENT} {...props} />
    </Screen>
  );
}

const CONNECTIONS: ClaudeConnectionItem[] = [
  { id: "grant-a", name: "Claude", host: "claude.ai", connectedOn: "1 ธ.ค.", lastUsed: "4 ธ.ค.", boxes: [] },
  { id: "grant-b", name: "ChatGPT", host: "chatgpt.com", connectedOn: "3 ธ.ค.", lastUsed: null, boxes: ["itinerary", "money"] },
];

const HERE = "/dev/preview#claude";
const sheetHref = `/dev/preview?claude=grant-b#claude`;

function SettingsScreen({ connections = CONNECTIONS, ...props }: { connections?: ClaudeConnectionItem[]; justDisconnected?: boolean; confirmId?: string }) {
  return (
    <Screen>
      <TopBar title={getStrings().claudeConnection.settings.title} backHref={HERE} />
      <ClaudeConnections connections={connections} disconnectAction={okAction} {...props} />
    </Screen>
  );
}

/** `?claude=<id>`: the settings list with that row's Disconnect sheet open. */
function SettingsWithSheet() {
  const confirmId = useSearchParams().get("claude") ?? undefined;
  return <SettingsScreen key={confirmId} confirmId={confirmId} />;
}

/** A Change history row (S08) as ChangeRow draws it, with the label after the time. */
function SampleChangeRow({ via }: { via: boolean }) {
  return (
    <li className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 border-b border-line py-3">
      <Avatar name="นุ่น" size="md" />
      <div className="min-w-0">
        <p className="m-0 text-[16px] leading-[1.35] font-semibold">นุ่น เพิ่มรายจ่าย ข้าวเย็นวันแรก</p>
        <p className="m-0 flex flex-wrap items-center gap-x-2 gap-y-1 text-small text-ink-muted">
          <span>19:42</span>
          {via ? <ViaAppLabel host="claude.ai" /> : null}
        </p>
        <ul className="m-0 mt-2 grid list-none gap-1 p-0 text-[14px] leading-[1.45]">
          <li className="flex flex-wrap gap-x-2">
            <span className="text-ink-muted">จำนวนเงิน</span>
            <span className="font-semibold">฿1,840</span>
          </li>
        </ul>
      </div>
    </li>
  );
}

export function ClaudeDemos() {
  return (
    <>
      <State label="consent: the three write boxes asked for (each unticked by default) · Allow and Don't allow hold busy for 1.5s">
        <ConsentScreen />
      </State>
      <State label="consent: ChatGPT, read only (no write box)">
        <ConsentScreen asks={[]} client={{ name: "ChatGPT", host: "chatgpt.com" }} returnsToHost="chatgpt.com" />
      </State>
      <State label="consent: Claude Code, redirect to this computer (loopback)">
        <ConsentScreen loopback returnsToHost="localhost:3118" asks={[]} />
      </State>
      <State label="consent: Allow refused (tooMany, rateLimited, failed)">
        <div className="grid gap-6">
          <ConsentScreen error="tooMany" />
          <ConsentScreen error="rateLimited" asks={[]} />
          <ConsentScreen error="failed" asks={[]} />
        </div>
      </State>
      <State label="error page: a client we refuse (never redirects, names no host)">
        <Screen>
          <ClaudeConsentError kind="refused" />
        </Screen>
      </State>
      <State label="error page: broken, changed or expired link">
        <Screen>
          <ClaudeConsentError kind="invalid" />
        </Screen>
      </State>
      <State label="settings: two connections (read, used / read+write, never used) · Disconnect opens the sheet">
        <SettingsScreen />
      </State>
      <State label="settings: Disconnect sheet open from the URL (?claude=grant-b)">
        <Link href={sheetHref} scroll={false} className={buttonVariants({ variant: "secondary", size: "sm" })}>
          Open the sheet for ChatGPT
        </Link>
        <Suspense>
          <SettingsWithSheetWhenAsked />
        </Suspense>
      </State>
      <State label="settings: just disconnected (toast at the bottom; the row is gone)">
        <SettingsScreen connections={CONNECTIONS.slice(0, 1)} justDisconnected />
      </State>
      <State label="settings: no connection">
        <SettingsScreen connections={[]} />
      </State>
      <State label="ViaAppLabel on a Change history row (S08), next to a row made in the app">
        <ul className="m-0 max-w-[430px] list-none p-0">
          <SampleChangeRow via />
          <SampleChangeRow via={false} />
        </ul>
        <p className="mt-3 flex gap-2">
          <ViaAppLabel host="chatgpt.com" />
        </p>
      </State>
    </>
  );
}

/** Only mounts the list with an open sheet while `?claude=` is set, so the page doesn't open on it. */
function SettingsWithSheetWhenAsked() {
  const asked = useSearchParams().has("claude");
  return asked ? (
    <div className="mt-3">
      <SettingsWithSheet />
    </div>
  ) : null;
}
