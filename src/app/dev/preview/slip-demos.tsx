"use client";

// SUC-12 Send a Slip in the preview (dev only): every S09 upload and S10 state, on the page's TopBar.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { RotateCcw } from "lucide-react";
import { Button } from "@/components/tp/button";
import { TopBar } from "@/components/tp/top-bar";
import { tripStyle } from "@/components/tp/trip-style";
import { resetCelebrateOnce } from "@/app/(app)/trips/[tripId]/collections/[collectionId]/slip/_components/celebrate-once";
import { SlipSender } from "@/app/(app)/trips/[tripId]/collections/[collectionId]/slip/_components/slip-sender";
import { SlipStatus } from "@/app/(app)/trips/[tripId]/collections/[collectionId]/slip/_components/slip-status";
import type {
  SlipAction,
  SlipContext,
  SlipState,
} from "@/app/(app)/trips/[tripId]/collections/[collectionId]/slip/_components/types";
import demoSlip from "./demo-slip.jpg";

const HERE = "/dev/preview#slip";
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const now = () => new Date().toISOString();

const CONTEXT: SlipContext = {
  collectionNumber: 1,
  satang: 1_000_000,
  holder: { displayName: "แพร" },
  today: "2027-01-15",
  tripHref: HERE,
  payHref: HERE,
};

/**
 * A clearly fake bank Slip ("DEMO SLIP", no bank, no names, a made-up QR) as a JPEG, so
 * prepareSlipImage can decode it like a real one (demo-slip.test.ts checks it).
 */
async function fakeSlipFile() {
  const blob = await (await fetch(demoSlip.src)).blob();
  return new File([blob], "slip.jpg", { type: "image/jpeg" });
}

/** One screen: the page's TopBar over the component, tall enough that the actions sit at the bottom. */
function Screen({ label, onReplay, children }: { label: string; onReplay?: () => void; children: ReactNode }) {
  return (
    <div className="mt-6">
      <div className="mb-2 flex items-center justify-between gap-2" lang="en">
        <p className="m-0 text-small text-ink-muted">{label}</p>
        {onReplay ? (
          <Button variant="ghost" size="sm" icon={RotateCcw} onClick={onReplay}>
            Run again
          </Button>
        ) : null}
      </div>
      <div className="flex min-h-[680px] flex-col border-2 border-dashed border-line px-3 pb-4" style={tripStyle("tomato")}>
        <TopBar as="h2" title="เก็บเงินรอบที่ 1" backHref={HERE} />
        {children}
      </div>
    </div>
  );
}

/** Picks a fake Slip into the first file input, the way the OS picker would. */
function AutoPick({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let live = true;
    void fakeSlipFile().then((file) => {
      const input = ref.current?.querySelector<HTMLInputElement>('input[type="file"]');
      if (!live || !input) return;
      const files = new DataTransfer();
      files.items.add(file);
      input.files = files.files;
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });
    return () => {
      live = false;
    };
  }, []);
  return (
    <div ref={ref} className="flex flex-1 flex-col">
      {children}
    </div>
  );
}

type SenderDemo = { id: string; label: string; action: SlipAction; auto: boolean; rejected?: boolean };

const sentAfter =
  (ms: number): SlipAction =>
  async () => {
    await wait(ms);
    return { ok: true, data: { outcome: "sent", sentAt: now() } };
  };

// Each picked file fails once; ลองอีกครั้ง sends the same File again, which then goes through.
const failedFiles = new WeakSet<File>();
const SENDER_DEMOS: SenderDemo[] = [
  { id: "pick", label: "pick: pick any image; it is sent after 1.5 s", action: sentAfter(1500), auto: false },
  { id: "pick-rejected", label: "pick after ส่งสลิปใหม่: the last reason above", action: sentAfter(1500), auto: false, rejected: true },
  { id: "sending", label: "sending: thumbnail and spinner (4 s), then sent", action: sentAfter(4000), auto: true },
  { id: "sent", label: "sent → S10 sent (waiting), with the picked Slip", action: sentAfter(600), auto: true },
  {
    id: "unreadable",
    label: "unreadable: เลือกรูปใหม่ or ส่งให้แพรดูเอง (then sent, flagged)",
    action: async (_state, formData) => {
      await wait(600);
      return formData.get("intent") === "send_unreadable"
        ? { ok: true, data: { outcome: "sent", sentAt: now() } }
        : { ok: true, data: { outcome: "unreadable", slipId: "demo-s9" } };
    },
    auto: true,
  },
  {
    id: "used-here",
    label: "used, in this Trip: says when",
    action: async () => ({ ok: true, data: { outcome: "used", usedOn: "2027-01-03" } }),
    auto: true,
  },
  {
    id: "used-elsewhere",
    label: "used, in another Trip: names nothing",
    action: async () => ({ ok: true, data: { outcome: "used" } }),
    auto: true,
  },
  {
    id: "too-big",
    label: "error: slip too_big, under the title, picker still there",
    action: async () => ({ ok: false, error: "invalid", issues: [{ path: "slip", code: "too_big" }] }),
    auto: true,
  },
  {
    id: "already-waiting",
    label: "error: slip already_waiting (the real page refreshes into waiting)",
    action: async () => ({ ok: false, error: "invalid", issues: [{ path: "slip", code: "already_waiting" }] }),
    auto: true,
  },
  {
    id: "failed",
    label: "failed (network): one line and ลองอีกครั้ง, which sends the same file",
    action: async (_state, formData) => {
      await wait(400);
      const file = formData.get("slip");
      if (file instanceof File && !failedFiles.has(file)) {
        failedFiles.add(file);
        throw new Error("network");
      }
      return { ok: true, data: { outcome: "sent", sentAt: now() } };
    },
    auto: true,
  },
];

function SenderScreen({ demo }: { demo: SenderDemo }) {
  const [run, setRun] = useState(0);
  const sender = (
    <SlipSender
      {...CONTEXT}
      action={demo.action}
      previousRejection={demo.rejected ? { reason: "ชื่อบัญชีคนรับในสลิปไม่ใช่แพร เช็กว่าโอนถูกบัญชีแล้วส่งสลิปใหม่ได้เลย" } : undefined}
    />
  );
  return (
    <Screen label={demo.label} onReplay={() => setRun((n) => n + 1)}>
      {demo.auto ? (
        <AutoPick key={run}>
          {sender}
        </AutoPick>
      ) : (
        <div key={run} className="flex flex-1 flex-col">
          {sender}
        </div>
      )}
    </Screen>
  );
}

const STATUS_DEMOS: Array<{ label: string; slip: Exclude<SlipState, { status: "none" }> }> = [
  { label: "waiting (S10 sent, from the page)", slip: { status: "waiting", sentAt: "2027-01-15T07:32:00Z", isUnchecked: false } },
  {
    label: "confirmed, part: no celebration, จ่ายส่วนที่เหลือ",
    slip: { status: "confirmed", slipId: "demo-part", confirmedAt: "2027-01-15T07:32:00Z", satang: 600_000, remainingSatang: 400_000 },
  },
  {
    label: "rejected: the Money holder's reason, ส่งสลิปใหม่",
    slip: {
      status: "rejected",
      rejectedAt: "2027-01-15T08:10:00Z",
      reason: "ชื่อบัญชีคนรับในสลิปไม่ใช่แพร เช็กว่าโอนถูกบัญชีแล้วส่งสลิปใหม่ได้เลย",
    },
  },
  {
    label: "rejected by an earlier Money holder (ต้น), after the holder changed: names ต้น, not แพร",
    slip: { status: "rejected", rejectedAt: "2027-01-15T08:10:00Z", reason: "ยังไม่เห็นเงินเข้าบัญชี", byName: "ต้น" },
  },
];

/** Confirmed plays once per phone; Run again forgets it so it plays again. */
function ConfirmedScreen() {
  const [run, setRun] = useState(0);
  return (
    <Screen
      label="confirmed (S10 verified): celebration once per phone, then the end frame"
      onReplay={() => {
        window.localStorage.removeItem("tp:slip-celebrated:demo-paid");
        resetCelebrateOnce();
        setRun((n) => n + 1);
      }}
    >
      <SlipStatus
        key={run}
        {...CONTEXT}
        newSlipHref={HERE}
        slip={{ status: "confirmed", slipId: "demo-paid", confirmedAt: "2027-01-15T07:32:00Z", satang: 1_000_000, remainingSatang: 0 }}
      />
    </Screen>
  );
}

/** Stands in for the private image route with the demo Slip's same-origin path (SlipThumb allows only blob: and same-origin paths). */
function UncheckedWithImageScreen() {
  return (
    <Screen label="waiting: sent anyway (unchecked), with the Slip image">
      <SlipStatus
        {...CONTEXT}
        newSlipHref={HERE}
        slip={{ status: "waiting", sentAt: "2027-01-14T13:05:00Z", isUnchecked: true, imageSrc: demoSlip.src }}
      />
    </Screen>
  );
}

export function SlipDemos() {
  return (
    <>
      {SENDER_DEMOS.map((demo) => (
        <SenderScreen key={demo.id} demo={demo} />
      ))}
      <ConfirmedScreen />
      <UncheckedWithImageScreen />
      {STATUS_DEMOS.map((demo) => (
        <Screen key={demo.label} label={demo.label}>
          <SlipStatus {...CONTEXT} newSlipHref={HERE} slip={demo.slip} />
        </Screen>
      ))}
    </>
  );
}
