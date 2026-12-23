import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { ArrowDownLeft, ArrowUpRight, CalendarDays, Clock, Home, Link2, Lock, Settings, Trash2, Users, Utensils, Wallet } from "lucide-react";
import { AddTripTile, TripTile, TripTiles } from "@/components/tp/trip-tile";
import { Amount } from "@/components/tp/amount";
import { Avatar, AvatarStack } from "@/components/tp/avatar";
import { Banner } from "@/components/tp/banner";
import { Button } from "@/components/tp/button";
import { ChatCard, ChatKV } from "@/components/tp/chat-card";
import { Cover } from "@/components/tp/cover";
import { DueBlock } from "@/components/tp/due-block";
import { IconButton } from "@/components/tp/icon-button";
import { List, ListRow, RowIcon } from "@/components/tp/list-row";
import { Pill } from "@/components/tp/pill";
import { PoolHero } from "@/components/tp/pool-hero";
import { ProgressBar } from "@/components/tp/progress-bar";
import { PromptPayQR } from "@/components/tp/promptpay-qr";
import { Reason } from "@/components/tp/reason";
import { ResultState } from "@/components/tp/result-state";
import { Section } from "@/components/tp/section";
import { Sticker } from "@/components/tp/sticker";
import { TabBar } from "@/components/tp/tab-bar";
import { TopBar } from "@/components/tp/top-bar";
import { buttonVariants } from "@/components/tp/button-variants";
import { tripStyle } from "@/components/tp/trip-style";
import { STICKER_CATEGORIES } from "@/domain/stickers";
import { THEME_FAMILIES, TRIP_THEMES, contrastRatio } from "@/domain/trip-theme";
import { format, getStrings } from "@/strings";
import { InvitePanel } from "@/app/(app)/trips/[tripId]/invite/_components/invite-panel";
import { AdvancesDemos } from "./advances-demos";
import { ApprovalsDemos } from "./approvals-demos";
import { BalanceDemos } from "./balance-demos";
import { CollectionsDemos } from "./collections-demos";
import { CreateTripDemos } from "./create-trip-demos";
import { RoundLayoutDemos } from "./round-layout-demos";
import { ExpensesDemos } from "./expenses-demos";
import { SideExpensesDemos } from "./side-expenses-demos";
import { isPreviewEnabled } from "./enabled";
import { MEMBERS, TRIP, sampleQrSvg } from "./fixtures";
import { PaySheetDemo } from "./pay-sheet-demo";
import { SlipDemos } from "./slip-demos";
import { SpendingDemos } from "./spending-demos";
import { StatesDemos } from "./states-demos";
import { PoolLogDemos } from "./pool-log-demos";
import { TripHomeDemos } from "./trip-home-demos";
import { TripLifecycleDemos } from "./trip-lifecycle-demos";
import { LanguageDemos } from "./language-demos";
import { ChangedNoticeDemos } from "./changed-notice-demos";
import { ClaudeDemos } from "./claude-demos";
import { CloseTripDemos } from "./close-trip-demos";
import { LeftMemberDemos } from "./left-member-demos";
import { ItineraryDemos } from "./itinerary-demos";
import { MyPromptPayDemos, ReceivingAccountDemos } from "./receiving-account-demos";
import { FreshSignInDemos } from "./fresh-sign-in-demos";
import { SettlementDemos } from "./settlement-demos";
import { ReceiptsDemos } from "./receipts-demos";
import { MoneyHolderDemos } from "./money-holder-demos";
import { LinkTripPicker } from "@/app/(app)/link-trip/_components/link-trip-picker";
import { TripsCascadeDemo } from "./trips-cascade-demo";
import { AccountDemos } from "./account-demos";
import {
  ButtonDemo,
  CelebrationDemo,
  ChoiceDemos,
  FieldDemos,
  GlassDemo,
  MixerDemo,
  OfflineDemo,
  SheetDemo,
  ThemeToggle,
  ToastDemo,
} from "./preview-client";

export const metadata: Metadata = {
  title: "Design system preview",
  robots: { index: false, follow: false },
};

// Development only: 404 on the production deployment (rules and tests in ./enabled.ts).
const enabled = isPreviewEnabled({
  NODE_ENV: process.env.NODE_ENV,
  VERCEL_ENV: process.env.VERCEL_ENV,
  NEXT_PUBLIC_SHOW_PREVIEW: process.env.NEXT_PUBLIC_SHOW_PREVIEW,
});

/** One component block: an English name for developers, then its states. */
function Block({ id, name, children }: { id: string; name: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="mt-space-7 scroll-mt-4 border-t-2 border-ink pt-3">
      <h2 id={`${id}-h`} className="m-0 font-display text-[15px] font-extrabold tracking-[-0.01em]">
        {name}
      </h2>
      {children}
    </section>
  );
}

function State({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="mt-5">
      <p className="m-0 mb-2 text-small text-ink-muted" lang="en">
        {label}
      </p>
      {children}
    </div>
  );
}

const BLOCKS = [
  ["amount", "Amount"],
  ["button", "Button"],
  ["field", "Field"],
  ["sheet", "Sheet"],
  ["topbar", "TopBar"],
  ["tabbar", "TabBar"],
  ["listrow", "ListRow"],
  ["pill", "Pill"],
  ["progress", "ProgressBar"],
  ["poolhero", "PoolHero"],
  ["due", "DueBlock"],
  ["tile", "TripTile"],
  ["cascade", "My Trips cascade (SUC-15)"],
  ["cover", "Cover"],
  ["sticker", "Sticker"],
  ["avatar", "Avatar"],
  ["glass", "Glass"],
  ["toast", "Toast"],
  ["banner", "Banner"],
  ["changed", "ChangedNotice (SUC-76)"],
  ["section", "Section"],
  ["choice", "Choice"],
  ["reason", "QuickPick + Reason"],
  ["celebration", "Celebration"],
  ["chat", "ChatCard"],
  ["qr", "PromptPayQR"],
  ["paysheet", "PaySheet (S09)"],
  ["result", "ResultState"],
  ["offline", "OfflineState"],
  ["states", "Not found, error and loading (S19, S20)"],
  ["collections", "Collections (SUC-10)"],
  ["slip", "Slip (SUC-12)"],
  ["approvals", "Approvals (SUC-13, S14)"],
  ["poollog", "Pool log + change history (SUC-14)"],
  ["expenses", "Pool expenses (SUC-20)"],
  ["advances", "Advances (SUC-22)"],
  ["receipts", "Receipts (SUC-21)"],
  ["side-expenses", "Side expenses (SUC-23)"],
  ["triphome", "Trip home (SUC-15)"],
  ["left-member", "Left member (SUC-26)"],
  ["settlement", "Settlement (SUC-27)"],
  ["close", "Close a Trip (SUC-28)"],
  ["itinerary", "Itinerary (SUC-19)"],
  ["spending", "Spending charts (SUC-25)"],
  ["no-pool", "Trips without a pool (SUC-113)"],
  ["create-trip", "Create trip (SUC-8)"],
  ["themes", "Trip themes"],
] as const;

export default function PreviewPage() {
  if (!enabled) notFound();
  const t = getStrings();

  return (
    <main className="pt-4 pb-24">
      <h1 className="m-0 font-display text-[22px] leading-tight font-extrabold tracking-[-0.02em]" lang="en">
        Trip Puan design system
      </h1>
      <p className="m-0 mt-1 text-small text-ink-muted" lang="en">
        SUC-34 · every component in src/components/tp, every state. Dev only.
      </p>
      <div className="mt-4">
        <ThemeToggle />
      </div>
      <nav aria-label="Components" className="mt-4" lang="en">
        <ul className="m-0 flex list-none flex-wrap gap-x-3 gap-y-1 p-0 text-small">
          {BLOCKS.map(([id, name]) => (
            <li key={id}>
              <a href={`#${id}`} className="inline-flex min-h-6 items-center underline underline-offset-2">
                {name}
              </a>
            </li>
          ))}
        </ul>
      </nav>

      <Block id="amount" name="Amount">
        <State label="lg · md · sm · inline (integer satang)">
          <div className="grid gap-2">
            <Amount satang={1842000} size="lg" />
            <Amount satang={1000050} size="md" />
            <Amount satang={-77000} size="sm" />
            <p className="m-0 text-body">
              ต้องจ่าย <Amount satang={1000000} size="inline" /> ภายใน 15 ม.ค. · ได้คืน <Amount satang={120000} size="inline" plus />
            </p>
          </div>
        </State>
      </Block>

      <Block id="button" name="Button">
        <State label="primary (square, sun offset) · secondary (round outline) — one footer mixes both">
          <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
            <Button variant="secondary">คัดลอกลิงก์</Button>
            <Button block>ชวนเพื่อนใน LINE</Button>
          </div>
        </State>
        <State label="danger: a confirm that can't be taken back (square tomato, ink block) · secondary to back out">
          <div className="grid grid-cols-2 gap-3">
            <Button variant="secondary">ยกเลิก</Button>
            <Button variant="danger" icon={Trash2}>
              ลบรอบเก็บเงินนี้
            </Button>
          </div>
        </State>
        <State label="accent · line · ghost">
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="accent">
              จ่าย <Amount satang={1000000} size="inline" />
            </Button>
            <Button variant="line">เข้าสู่ระบบด้วย LINE</Button>
            <Button variant="ghost">ข้ามไปก่อน</Button>
          </div>
        </State>
        <State label="sm · icon · disabled · link styled as a button">
          <div className="flex flex-wrap items-center gap-3">
            <Button size="sm" icon={ArrowUpRight}>
              ส่งสลิป
            </Button>
            <Button size="sm" variant="secondary">
              บันทึก
            </Button>
            <Button disabled>ยังกดไม่ได้</Button>
            <Link href="#button" className={buttonVariants({ variant: "secondary", size: "sm" })}>
              ลิงก์
            </Link>
            <IconButton icon={Settings} label="ตั้งค่าทริป" />
          </div>
        </State>
        <State label="busy (press it): keeps focus, ignores presses, announces">
          <ButtonDemo />
        </State>
        <State label="on a Trip colour: the offset block takes the Trip's accent">
          <div className="bg-surface p-4" style={tripStyle("forest")}>
            <Button block>สร้างทริป</Button>
          </div>
        </State>
      </Block>

      <Block id="field" name="Field">
        <FieldDemos />
      </Block>

      <Block id="sheet" name="Sheet">
        <State label="opens over the screen; focus is trapped; Esc, ×, scrim or drag down closes">
          <SheetDemo />
        </State>
      </Block>

      <Block id="topbar" name="TopBar">
        <State label="back + title + trailing">
          <TopBar as="h2" title="รายจ่าย" backHref="#topbar" trailing={<IconButton icon={Settings} label="ตั้งค่า" />} />
        </State>
        <State label="multi-step">
          <TopBar as="h2" title="สร้างทริป" backHref="#topbar" steps={{ current: 2, total: 3, label: "หน้าตาทริป" }} />
        </State>
      </Block>

      <Block id="tabbar" name="TabBar">
        <State label="glass over the Trip colour, with a count">
          <div className="relative isolate overflow-hidden bg-trip p-3 pt-14 text-on-trip" style={tripStyle("tomato")}>
            <span aria-hidden="true" className="absolute -top-2 left-2 -z-10 font-display text-[72px] leading-[0.86] font-extrabold text-trip-code">
              HND
            </span>
            <div className="text-ink">
              <TabBar
                label="เมนูทริป (ตัวอย่าง)"
                items={[
                  { href: "#tabbar", label: "ของฉัน", icon: Home, current: true, count: 2 },
                  { href: "#listrow", label: "กองกลาง", icon: Wallet },
                  { href: "#itinerary", label: "แผน", icon: CalendarDays },
                  { href: "#avatar", label: "สมาชิก", icon: Users },
                ]}
              />
            </div>
          </div>
        </State>
      </Block>

      <Block id="listrow" name="ListRow">
        <List className="mt-3">
          <ListRow
            href="#listrow"
            lead={<RowIcon icon={Utensils} />}
            title="ราเมนอิจิรัน"
            sub="หาร 6 คน · จ่ายจากกองกลาง · มิ้นท์"
            end={<Amount satang={-594000} size="sm" />}
            chevron
          />
          <ListRow
            lead={<RowIcon icon={ArrowDownLeft} direction="in" />}
            title="นุ่นจ่ายรอบที่ 1"
            sub="15 ม.ค."
            end={<Amount satang={1000000} size="sm" plus />}
          />
          <ListRow
            href="#listrow"
            lead={<Avatar name="กาย" status="unpaid" size="md" />}
            title="กาย"
            sub="รอบที่ 1"
            end={<Pill variant="unpaid">ต้องจ่าย ฿10,000</Pill>}
          />
          <ListRow
            lead={<Avatar name="มิ้นท์" status="paid" size="md" />}
            title="มิ้นท์"
            sub="รอบที่ 1"
            end={<Pill variant="paid">จ่ายแล้ว</Pill>}
          />
        </List>
      </Block>

      <Block id="pill" name="Pill">
        <div className="mt-3 flex flex-wrap gap-2">
          <Pill variant="paid">จ่ายแล้ว</Pill>
          <Pill variant="unpaid">ต้องจ่าย ฿10,000</Pill>
          <Pill variant="wait">รอคนถือเงินตรวจ</Pill>
          <Pill variant="sun">ระหว่างทริป · วันที่ 2 จาก 5</Pill>
          <Pill variant="alert">เลยกำหนด 3 วัน</Pill>
          <Pill variant="line" icon={Lock}>
            ปิดแล้ว
          </Pill>
        </div>
      </Block>

      <Block id="progress" name="ProgressBar">
        <State label="always paired with the count in words">
          <ProgressBar value={67} label="เก็บแล้ว 4 จาก 6 คน" />
          <p className="m-0 mt-1.5 text-small">เก็บแล้ว 4 จาก 6 คน</p>
        </State>
      </Block>

      <Block id="poolhero" name="PoolHero">
        <State label="tomato">
          <PoolHero
            theme="tomato"
            label="เงินกองกลาง"
            satang={4000000}
            progress={{ value: 67, label: "เก็บรอบที่ 1 แล้ว 4 จาก 6 คน" }}
            sub="เก็บรอบที่ 1 แล้ว 4 จาก 6 คน"
          />
        </State>
        <State label="navy · mixer key mix-280-khem">
          <div className="grid gap-3">
            <PoolHero theme="navy" label="เงินกองกลาง" satang={1842000} sub="ใช้ไปแล้ว ฿21,580" />
            <PoolHero theme="mix-280-khem" label="เงินกองกลาง" satang={0} sub="ยังไม่มีเงินเข้า" />
          </div>
        </State>
      </Block>

      <Block id="due" name="DueBlock">
        <DueBlock collection="เก็บเงินรอบที่ 1" due="ภายใน 15 ม.ค." satang={1000000} status={<Pill variant="unpaid">ยังไม่จ่าย</Pill>} />
        <DueBlock collection="เก็บเงินรอบที่ 2" due="ภายใน 1 มี.ค." satang={500000} status={<Pill variant="wait">รอคนถือเงินตรวจ</Pill>} />
        <DueBlock
          collection="เก็บเงินรอบที่ 3"
          due="ภายใน 20 มี.ค."
          satang={500000}
          note="จ่ายไปแล้ว ฿2,000"
          status={<Pill variant="alert">เลยกำหนด</Pill>}
        />
        <DueBlock collection="เก็บเงินมัดจำ" satang={200000} status={<Pill variant="paid">จ่ายแล้ว</Pill>} />
      </Block>

      <Block id="tile" name="TripTile">
        <TripTiles className="mt-3">
          <TripTile
            wide
            href="#tile"
            theme="tomato"
            code="HND"
            sticker="tokyo_tower"
            name={TRIP.name}
            meta={`${TRIP.dates} · ${TRIP.members} คน`}
            status={{ text: "ต้องจ่าย ฿10,000", variant: "unpaid" }}
          />
          <TripTile
            href="#tile"
            theme="navy"
            code="TDX"
            sticker="desert_island"
            name="เกาะกูด 4 วัน 3 คืน"
            meta="14–17 ก.พ. · 8 คน"
            status={{ text: "จ่ายแล้ว", variant: "paid" }}
          />
          <AddTripTile href="#tile" />
          <TripTile
            closed
            href="#tile"
            theme="cobalt"
            code="CNX"
            sticker="luggage"
            name="เชียงใหม่ 3 วัน"
            meta="ต.ค. · 5 คน"
            status={{ text: "ปิดแล้ว", variant: "line" }}
          />
          <TripTile href="#tile" theme="sun" code="NNT" sticker="snow-capped_mountain" name="น่าน" meta="ธ.ค. · 4 คน" />
        </TripTiles>
      </Block>

      <Block id="cascade" name="My Trips cascade (SUC-15)">
        <p className="m-0 mt-1 text-small text-ink-muted" lang="en">
          Tapping the Trip switcher (top left of Trip home) flips its chevron and opens My Trips, where the cards deal
          in 40ms apart; from the sixth card on they arrive together. Nothing moves under reduced motion.
        </p>
        <TripsCascadeDemo />
      </Block>

      <Block id="cover" name="Cover">
        <div className="mt-3">
          <Cover theme="tomato" code="HND" sticker="tokyo_tower" height={112} codeSize={84} />
        </div>
      </Block>

      <Block id="sticker" name="Sticker">
        <State label={`${STICKER_CATEGORIES.reduce((n, c) => n + c.stickers.length, 0)} stickers in 6 tabs: first of each`}>
          <ul className="m-0 grid list-none grid-cols-3 gap-3 p-0">
            {STICKER_CATEGORIES.map((c) => (
              <li key={c.id} className="grid justify-items-center gap-1 text-small">
                <Sticker id={c.stickers[0]} size={56} />
                {t.stickers.categories[c.id]} · {c.stickers.length}
              </li>
            ))}
          </ul>
        </State>
      </Block>

      <Block id="avatar" name="Avatar">
        <State label="sm · md · lg — paid (filled, happy, tick) · unpaid (outline) · neither">
          <ul className="m-0 grid list-none grid-cols-3 gap-y-4 p-0 text-center text-small">
            {MEMBERS.map((name, i) => {
              const status = i % 3 === 0 ? "paid" : i % 3 === 1 ? "unpaid" : undefined;
              const word = status === "paid" ? "จ่ายแล้ว" : status === "unpaid" ? "ยังไม่จ่าย" : "";
              return (
                <li key={name} className="grid justify-items-center gap-1.5">
                  <Avatar name={name} status={status} size={i < 2 ? "lg" : i < 4 ? "md" : "sm"} />
                  <span>
                    {name}
                    {word ? <span className="block text-ink-muted">{word}</span> : null}
                  </span>
                </li>
              );
            })}
          </ul>
        </State>
        <State label="stack · still · labelled (role img)">
          <div className="flex items-center gap-4">
            <AvatarStack>
              {MEMBERS.map((name) => (
                <Avatar key={name} name={name} size="sm" />
              ))}
            </AvatarStack>
            <Avatar name="บอม" still label="บอม ยังไม่จ่าย" status="unpaid" />
          </div>
        </State>
      </Block>

      <Block id="glass" name="Glass">
        <State label="always round, only over bold colour or type">
          <GlassDemo />
        </State>
      </Block>

      <Block id="toast" name="Toast">
        <ToastDemo />
      </Block>

      <Block id="banner" name="Banner">
        <div className="mt-3 grid gap-3">
          <Banner title="เงินกองกลางขาด ฿1,580" body="แพรสำรองจ่ายไปก่อน เก็บเพิ่มได้ในหน้ากองกลาง" />
          <Banner variant="info" title="รอแพรตรวจสลิป" body="ส่งไปแล้ว 4 เม.ย. 13:05" />
          <Banner live="alert" title="กรอกให้ครบ 2 ช่อง" body="ดูข้อความใต้ช่องที่มีปัญหา" />
        </div>
      </Block>

      <Block id="changed" name="ChangedNotice (SUC-76)">
        <ChangedNoticeDemos />
      </Block>

      <Block id="section" name="Section">
        <Section title="รายจ่ายล่าสุด" link={{ href: "#section", label: "ดูทั้งหมด" }}>
          <p className="m-0 mt-2 text-body text-ink-muted">เนื้อหาใต้เส้น 2px สีหมึก ไม่ใช่กล่อง</p>
        </Section>
      </Block>

      <Block id="choice" name="Choice">
        <ChoiceDemos />
      </Block>

      <Block id="reason" name="QuickPick + Reason">
        <State label="the reject sheet: quick picks fill an editable sentence (open it in Sheet)">
          <Reason name="แพร" text="ชื่อบัญชีคนรับในสลิปไม่ใช่แพร เช็กว่าโอนถูกบัญชีแล้วส่งสลิปใหม่ได้เลย" />
        </State>
      </Block>

      <Block id="celebration" name="Celebration">
        <State label="plays once on mount; reduced motion shows the end frame">
          <CelebrationDemo />
        </State>
      </Block>

      <Block id="chat" name="ChatCard">
        <State label="fixed light colours in both themes (LINE draws cards on white)">
          <div className="bg-[#8CABD9] p-3">
            <ChatCard theme="tomato" tripName={TRIP.name} title="เก็บเงินรอบที่ 1" action="จ่ายเลย">
              <ChatKV k="ต่อคน">฿10,000</ChatKV>
              <ChatKV k="ภายใน">15 ม.ค.</ChatKV>
              <ChatKV k="จ่ายแล้ว">4 จาก 6 คน</ChatKV>
            </ChatCard>
          </div>
        </State>
      </Block>

      <Block id="qr" name="PromptPayQR">
        <State label="fixed light frame; the QR svg comes from the server (sample pattern here)">
          <div className="flex justify-center">
            <PromptPayQR svg={sampleQrSvg()} label="QR พร้อมเพย์ ฿10,000 ให้แพร (ตัวอย่าง)" satang={1000000} to="แพร · xxx-xxx-4821" />
          </div>
        </State>
      </Block>

      <Block id="paysheet" name="PaySheet (S09)">
        <State label="SUC-11 screen: open a state (sample QR pattern, not a real PromptPay code)">
          <PaySheetDemo />
        </State>
      </Block>

      <Block id="result" name="ResultState">
        <State label="S05 invite invalid: tomato disc, one action at the bottom">
          <div className="flex h-[480px] flex-col border-2 border-dashed border-line px-3 pb-3">
            <ResultState
              icon={Link2}
              tone="error"
              className="flex-1"
              title={t.members.join.invalidTitle}
              body={t.members.join.invalidBody}
              action={
                <Link href="#result" className={buttonVariants({ block: true })}>
                  {t.members.join.toMyTrips}
                </Link>
              }
            />
          </div>
        </State>
        <State label="S05 Trip closed: sun disc">
          <div className="flex h-[480px] flex-col border-2 border-dashed border-line px-3 pb-3">
            <ResultState
              icon={Lock}
              className="flex-1"
              title={t.members.join.closedTitle}
              body={format(t.members.join.closedBody, { name: TRIP.name })}
              action={
                <Link href="#result" className={buttonVariants({ block: true })}>
                  {t.members.join.toMyTrips}
                </Link>
              }
            />
          </div>
        </State>
        <State label="S04 just created: solid square, then the invite buttons (InvitePanel with sample link)">
          <div className="flex flex-col border-2 border-dashed border-line px-3 pb-3">
            <InvitePanel
              tripId="preview"
              state="on"
              link={{ url: "https://trippuan.app/join/K7Q2", shareHref: "#result", messages: [] }}
              created={{ tripName: TRIP.name, tripHref: "#result" }}
            />
          </div>
        </State>
        <State label="S05 claim pending: dash glyph, waiting on the Trip creator">
          <ResultState
            icon={Clock}
            glyph="dash"
            title={t.members.join.pendingTitle}
            body={format(t.members.join.pendingBody, { name: "จูน", trip: TRIP.name })}
          />
        </State>
      </Block>

      <Block id="offline" name="OfflineState">
        <OfflineDemo />
      </Block>

      <Block id="states" name="Not found, error and loading (S19, S20)">
        <StatesDemos />
      </Block>

      <Block id="collections" name="Collections (SUC-10)">
        <CollectionsDemos />
      </Block>

      <Block id="slip" name="Slip (SUC-12)">
        <SlipDemos />
      </Block>

      <Block id="approvals" name="Approvals (SUC-13, S14)">
        <ApprovalsDemos />
      </Block>

      <Block id="poollog" name="Pool log + change history (SUC-14)">
        <PoolLogDemos />
      </Block>

      <Block id="expenses" name="Pool expenses (SUC-20)">
        <ExpensesDemos />
      </Block>

      <Block id="advances" name="Advances (SUC-22)">
        <AdvancesDemos />
      </Block>

      <Block id="receipts" name="Receipts (SUC-21)">
        <ReceiptsDemos />
      </Block>

      <Block id="side-expenses" name="Side expenses (SUC-23)">
        <SideExpensesDemos />
      </Block>

      <Block id="money-holder" name="Trip settings: Money holder (SUC-43)">
        <MoneyHolderDemos />
      </Block>

      <Block id="triphome" name="Trip home (SUC-15)">
        <TripHomeDemos />
      </Block>

      <Block id="left-member" name="Left member (SUC-26)">
        <LeftMemberDemos />
      </Block>

      <Block id="settlement" name="Settlement (SUC-27)">
        <SettlementDemos />
      </Block>

      <Block id="language" name="Language switch (SUC-30)">
        <LanguageDemos />
      </Block>

      <Block id="claude" name="Claude connection (SUC-29)">
        <ClaudeDemos />
      </Block>

      <Block id="close" name="Close a Trip (SUC-28)">
        <CloseTripDemos />
      </Block>

      <Block id="itinerary" name="Itinerary (SUC-19)">
        <ItineraryDemos />
      </Block>

      <Block id="lifecycle" name="Archive and delete a Trip (SUC-46)">
        <TripLifecycleDemos />
      </Block>

      <Block id="receiving-account" name="Receiving account: upload own QR, change it (SUC-48)">
        <ReceivingAccountDemos />
      </Block>

      <Block id="fresh-sign-in" name="Fresh LINE sign-in (SUC-48)">
        <FreshSignInDemos />
      </Block>

      <Block id="my-promptpay" name="My PromptPay for the Settlement (SUC-38)">
        <MyPromptPayDemos />
      </Block>

      <Block id="link-trip" name="ผูกทริป: pick the Trip to link (SUC-47)">
        <State label="two or more open Trips I created; a linked one is marked">
          <LinkTripPicker
            newTripHref="#link-trip"
            trips={[
              { id: "a", name: "ทริปเพื่อนสนิท", meta: "10–12 ม.ค. · 6 คน", theme: "mint", code: "BFF", linked: false },
              { id: "b", name: "ทริปทำงานปลายปี", meta: "20–22 ธ.ค. · 12 คน", theme: "tomato", code: "OFF", linked: true },
            ]}
          />
        </State>
        <State label="none: the way on is to create one">
          <div className="flex min-h-[480px] flex-col">
            <LinkTripPicker newTripHref="#link-trip" trips={[]} />
          </div>
        </State>
      </Block>

      <Block id="spending" name="Spending charts (SUC-25)">
        <SpendingDemos />
      </Block>

      <Block id="balance" name="Balance (SUC-24)">
        <BalanceDemos />
      </Block>

      <Block id="account" name="Account: my data, delete account (SUC-54)">
        <AccountDemos />
      </Block>

      <Block id="no-pool" name="Trips without a pool (SUC-113)">
        <State label="every screen and sheet, one at a time at its real width">
          <a href="/dev/preview/no-pool" className="underline underline-offset-2">
            /dev/preview/no-pool
          </a>
        </State>
      </Block>

      <Block id="create-trip" name="Create trip (SUC-8)">
        <CreateTripDemos />
      </Block>

      <Block id="round-layout" name="Round fields at phone widths (SUC-112)">
        <RoundLayoutDemos />
      </Block>

      <Block id="themes" name="Trip themes">
        <p className="m-0 mt-2 text-small text-ink-muted">
          36 ธีม · ตัวเลข: ตัวหนังสือบนสี / ตัวย่อบนสี (ต้องได้ 4.5:1 / 3:1)
        </p>
        {THEME_FAMILIES.map((family) => (
          <div key={family} className="mt-4">
            <h3 className="m-0 text-label">{t.tripThemes.families[family]}</h3>
            <ul className="m-0 mt-2 grid list-none grid-cols-3 gap-2 p-0">
              {TRIP_THEMES.filter((theme) => theme.family === family).map((theme) => {
                const text = contrastRatio(theme.colors.bg, theme.colors.fg);
                const code = contrastRatio(theme.colors.bg, theme.colors.mg);
                return (
                  <li key={theme.id} className="min-w-0">
                    <div
                      className="relative h-20 overflow-hidden border-2 border-ink bg-trip p-1.5 text-on-trip"
                      style={tripStyle(theme.id)}
                    >
                      <span aria-hidden="true" className="absolute -top-4 -right-4 size-10 rounded-full bg-trip-accent" />
                      <span className="relative text-small font-semibold">{t.tripThemes.themes[theme.id]}</span>
                      <b aria-hidden="true" className="absolute -bottom-1 left-1.5 font-display text-[28px] leading-none tracking-[-0.04em] text-trip-code">
                        Aa
                      </b>
                    </div>
                    <p className="m-0 mt-1 text-[13px] leading-snug tabular-nums">
                      <code>{theme.id}</code>
                      <br />
                      {text.toFixed(1)} / {code.toFixed(1)}
                    </p>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
        <h3 className="m-0 mt-6 text-label">ผสมสีเอง</h3>
        <MixerDemo />
      </Block>
    </main>
  );
}
