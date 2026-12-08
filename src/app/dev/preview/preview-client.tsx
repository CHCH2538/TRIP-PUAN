"use client";

// Interactive demos for the design system preview (dev only).
import { useEffect, useState } from "react";
import { ChevronDown, Link2, Plus, RotateCcw } from "lucide-react";
import { Avatar } from "@/components/tp/avatar";
import { Button } from "@/components/tp/button";
import { Celebration } from "@/components/tp/celebration";
import { CheckChoices, RadioChoices } from "@/components/tp/choice";
import { DateRangeField } from "@/components/tp/date-range-field";
import { Field, TextAreaField } from "@/components/tp/field";
import { Glass } from "@/components/tp/glass";
import { OfflineState } from "@/components/tp/offline-state";
import { QuickPick, QuickPicks } from "@/components/tp/quick-pick";
import { Reason } from "@/components/tp/reason";
import { RowIcon } from "@/components/tp/list-row";
import { Sheet } from "@/components/tp/sheet";
import { Toast } from "@/components/tp/toast";
import { TONES, contrastRatio, mixKey, mixTheme, type Tone } from "@/domain/trip-theme";
import { tripStyle } from "@/components/tp/trip-style";
import { getStrings } from "@/strings";
import { MEMBERS, QUICK_PICKS } from "./fixtures";

type Scheme = "auto" | "light" | "dark";

/** Light / dark / follow the system, on <html data-theme>. */
export function ThemeToggle() {
  const [scheme, setScheme] = useState<Scheme>("auto");
  useEffect(() => {
    const root = document.documentElement;
    if (scheme === "auto") delete root.dataset.theme;
    else root.dataset.theme = scheme;
  }, [scheme]);
  const options: Array<[Scheme, string]> = [
    ["auto", "ตามเครื่อง"],
    ["light", "สว่าง"],
    ["dark", "มืด"],
  ];
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span id="scheme-label" className="text-label">
        ธีม
      </span>
      <QuickPicks labelledBy="scheme-label">
        {options.map(([value, label]) => (
          <QuickPick key={value} pressed={scheme === value} onClick={() => setScheme(value)}>
            {label}
          </QuickPick>
        ))}
      </QuickPicks>
    </div>
  );
}

export function ButtonDemo() {
  const [busy, setBusy] = useState(false);
  const run = () => {
    setBusy(true);
    setTimeout(() => setBusy(false), 2000);
  };
  return (
    <Button block busy={busy} busyLabel="กำลังสร้างทริป…" onClick={run}>
      สร้างทริป (กดดูสถานะรอ)
    </Button>
  );
}

/** SUC-88: the one field for a range of days. Opens the real sheet. `locked` (SUC-79): it can't change, and `help` says why. */
function DateRangeDemo({ start = "", end = "", error, locked, help }: { start?: string; end?: string; error?: string; locked?: boolean; help?: string }) {
  const [range, setRange] = useState({ start, end });
  return <DateRangeField label="วันที่เดินทาง" start={range.start} end={range.end} onChange={setRange} error={error} locked={locked} help={help} />;
}

export function FieldDemos() {
  return (
    <>
      <Field label="ชื่อทริป" placeholder="เช่น โตเกียว 5 วัน" defaultValue="โตเกียว 5 วัน" />
      <Field label="ต่อคน" prefix="฿" inputMode="numeric" defaultValue="10,000" help="ทุกคนจ่ายเท่ากัน" />
      <DateRangeDemo />
      <DateRangeDemo start="2026-12-28" end="2027-01-02" />
      <DateRangeDemo error="เลือกวันไปและวันกลับ" />
      <DateRangeDemo start="2026-12-28" end="2027-01-02" locked help="เริ่มเคลียร์เงินแล้ว แก้วันที่ไม่ได้" />
      <Field label="ลิงก์เชิญ" leadIcon={Link2} defaultValue="liff.line.me/…/j/K7Q2" readOnly />
      <Field label="คนถือเงิน" icon={ChevronDown} defaultValue="ต้น (ฉัน)" help="คนที่รับเงินกองกลางเข้าบัญชีตัวเอง" />
      <Field variant="code" label="ตัวย่อ 3 ตัว (code)" defaultValue="HND" help="ตามปลายทาง เปลี่ยนปลายทางแล้วตัวย่อเปลี่ยนตาม หรือพิมพ์เองได้" />
      <Field variant="code" label="ตัวย่อ 3 ตัว (code, error)" defaultValue="HN" error="ใส่ตัวอักษรอังกฤษ 3 ตัว" />
      <TextAreaField label="เหตุผล (ต้องใส่)" maxLength={200} help="แพรจะเห็นข้อความนี้ในแอปและในแชท LINE" placeholder="บอกนุ่นว่าไม่ผ่านเพราะอะไร ต้องทำอะไรต่อ" />
      <TextAreaField label="เหตุผล (ต้องใส่)" maxLength={200} error="ใส่เหตุผลก่อน นุ่นจะได้รู้ว่าต้องแก้อะไร" />
    </>
  );
}

/** The reject sheet: quick picks fill an editable sentence; a preview shows what the Member sees. */
export function SheetDemo() {
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const [text, setText] = useState("");
  const pick = (id: string, sentence: string) => {
    setPicked(id);
    setText(sentence);
  };
  return (
    <Sheet
      open={open}
      onOpenChange={setOpen}
      trigger={<Button variant="secondary">เปิดชีตไม่อนุมัติสลิป</Button>}
      title="ไม่อนุมัติสลิป"
      footer={
        <Button block onClick={() => setOpen(false)}>
          ส่งเหตุผลให้นุ่น
        </Button>
      }
    >
      <p id="qp-label" className="mt-4 mb-2 text-label">
        เหตุผลที่ใช้บ่อย
      </p>
      <QuickPicks labelledBy="qp-label">
        {QUICK_PICKS.map((q) => (
          <QuickPick key={q.id} pressed={picked === q.id} onClick={() => pick(q.id, q.text)}>
            {q.label}
          </QuickPick>
        ))}
      </QuickPicks>
      <TextAreaField
        label="เหตุผล (ต้องใส่)"
        maxLength={200}
        value={text}
        onChange={(e) => setText(e.target.value)}
        help="นุ่นจะเห็นข้อความนี้ในแอปและในแชท LINE"
      />
      {text ? <Reason name="แพร" text={text} /> : null}
    </Sheet>
  );
}

export function ChoiceDemos() {
  const [pay, setPay] = useState("cash");
  const [who, setWho] = useState<string>("mint");
  const [split, setSplit] = useState<string[]>(["ต้น", "กาย", "นุ่น"]);
  const [tone, setTone] = useState("pastel");
  return (
    <>
      <p id="pay-label" className="mt-4 mb-2 text-label">
        จ่ายยังไง
      </p>
      <RadioChoices
        labelledBy="pay-label"
        value={pay}
        onValueChange={setPay}
        options={[
          { value: "transfer", label: "โอนเข้าบัญชีแพร" },
          { value: "cash", label: "เงินสด" },
        ]}
      />
      <p id="holder-label" className="mt-4 mb-2 text-label">
        เลือกคนถือเงิน (รายการแถวเดียว)
      </p>
      <RadioChoices
        labelledBy="holder-label"
        layout="list"
        value={who}
        onValueChange={setWho}
        options={[
          { value: "prae", label: "แพร", sub: "คนถือเงินตอนนี้", lead: <Avatar name="แพร" size="sm" /> },
          { value: "mint", label: "มิ้นท์", lead: <Avatar name="มิ้นท์" size="sm" /> },
          { value: "new", label: "ไม่ใช่ เข้าร่วมเป็นคนใหม่", sub: "ใช้ชื่อจาก LINE", lead: <RowIcon icon={Plus} direction="in" /> },
        ]}
      />
      <p id="tone-label" className="mt-4 mb-2 text-label">
        โทน (segmented)
      </p>
      <RadioChoices
        labelledBy="tone-label"
        layout="segmented"
        value={tone}
        onValueChange={setTone}
        options={[
          { value: "sod", label: "สด" },
          { value: "pastel", label: "พาสเทล" },
          { value: "khem", label: "เข้ม" },
        ]}
      />
      <p id="split-label" className="mt-4 mb-2 text-label">
        หารกับใคร
      </p>
      <CheckChoices
        labelledBy="split-label"
        value={split}
        onValueChange={setSplit}
        options={MEMBERS.map((m) => ({ value: m, label: m }))}
      />
    </>
  );
}

export function CelebrationDemo() {
  const [run, setRun] = useState(0);
  return (
    <div className="grid justify-items-center gap-3">
      <Celebration key={run} stamp="จ่ายแล้ว" />
      <Button variant="ghost" size="sm" icon={RotateCcw} onClick={() => setRun((n) => n + 1)}>
        เล่นอีกครั้ง
      </Button>
    </div>
  );
}

export function ToastDemo() {
  const [message, setMessage] = useState("");
  return (
    <div className="grid gap-3">
      <Button variant="secondary" onClick={() => setMessage("คัดลอกลิงก์แล้ว")}>
        แสดง toast
      </Button>
      <div className="relative isolate overflow-hidden bg-cobalt py-6 text-on-cobalt">
        <span aria-hidden="true" className="absolute -top-6 right-6 -z-10 size-24 rounded-full bg-sun" />
        <span aria-hidden="true" className="absolute bottom-0 left-2 -z-10 font-display text-[64px] leading-[0.86] font-extrabold text-sun">
          HND
        </span>
        <Toast message={message} onDismiss={() => setMessage("")} atBottom={false} />
        {!message ? <p className="m-0 text-center text-small">toast จะลอยอยู่ตรงนี้ 3 วินาที</p> : null}
      </div>
    </div>
  );
}

export function GlassDemo() {
  return (
    <div className="relative isolate h-36 overflow-hidden bg-tomato text-on-tomato">
      <span aria-hidden="true" className="absolute -top-8 -right-8 -z-10 size-32 rounded-full bg-sun" />
      <span aria-hidden="true" className="absolute bottom-[-0.15em] left-2 -z-10 font-display text-[96px] leading-[0.86] font-extrabold text-navy">
        HND
      </span>
      <Glass className="absolute top-4 left-4 inline-flex min-h-11 items-center gap-1.5 px-4 text-[17px] font-bold">
        โตเกียว 5 วัน
      </Glass>
      <Glass aria-hidden="true" className="absolute right-8 bottom-4 size-16" />
    </div>
  );
}

export function OfflineDemo() {
  const [retrying, setRetrying] = useState(false);
  return (
    <OfflineState
      retrying={retrying}
      onRetry={() => {
        setRetrying(true);
        setTimeout(() => setRetrying(false), 1500);
      }}
    />
  );
}

/** The mixer: hue slider × สด/พาสเทล/เข้ม, with the contrast it lands on. */
export function MixerDemo() {
  const [hue, setHue] = useState(200);
  const [tone, setTone] = useState<Tone>("sod");
  const c = mixTheme(hue, tone);
  return (
    <div className="mt-3 grid gap-3">
      <div className="flex items-center gap-3">
        <span
          aria-hidden="true"
          className="relative block size-16 shrink-0 overflow-hidden border-2 border-ink bg-trip"
          style={tripStyle(mixKey(hue, tone))}
        >
          <span className="absolute -top-3 -right-3 size-[30px] rounded-full bg-trip-accent" />
          <b className="absolute -bottom-0.5 left-1 font-display text-[19px] tracking-[-0.04em] text-trip-code">Aa</b>
        </span>
        <p className="m-0 text-small">
          <code>{mixKey(hue, tone)}</code> · {c.bg}
          <br />
          ตัวหนังสือ {contrastRatio(c.bg, c.fg).toFixed(1)}:1 · ตัวย่อ {contrastRatio(c.bg, c.mg).toFixed(1)}:1
        </p>
      </div>
      <label className="grid gap-1.5 text-label">
        เฉดสี {hue}
        <input type="range" min={0} max={359} value={hue} onChange={(e) => setHue(Number(e.target.value))} className="h-11 accent-[var(--ink)]" />
      </label>
      <QuickPicks labelledBy="tone-label">
        <span id="tone-label" className="sr-only">
          โทน
        </span>
        {(Object.keys(TONES) as Tone[]).map((t) => (
          <QuickPick key={t} pressed={tone === t} onClick={() => setTone(t)}>
            {getStrings().tripThemes.tones[t]}
          </QuickPick>
        ))}
      </QuickPicks>
    </div>
  );
}
