// Loading screens (loading.tsx) for the signed-in app: each keeps the rough shape of the screen that
// is on its way, so nothing jumps when it arrives. Built from the tp Skeleton; a loading.tsx gets no
// route params and no data, so Trip colours and names show as plain bones. Titles that don't depend on
// data are real text, outside the status.
import type { ReactNode } from "react";
import { Skeleton, SkeletonStatus, SkeletonTopBar } from "@/components/tp/skeleton";
import { cn } from "@/lib/utils";
import { useStrings } from "@/strings/use-strings";

/** ListRow shape: a lead (avatar or icon square), two lines, an amount at the end. */
function Rows({ count, lead = "round", end = true }: { count: number; lead?: "round" | "square"; end?: boolean }) {
  return (
    <ul className="m-0 list-none p-0">
      {Array.from({ length: count }, (_, i) => (
        <li key={i} className="flex min-h-[60px] items-center gap-3 border-b border-line py-2">
          <Skeleton shape={lead === "round" ? "round" : "block"} className="size-11 shrink-0" />
          <span className="min-w-0 flex-1">
            <Skeleton className={cn("h-3.5", i % 2 ? "w-[45%]" : "w-[60%]")} />
            <Skeleton className="mt-2 h-3 w-[35%]" />
          </span>
          {end ? <Skeleton className="h-4 w-14 shrink-0" /> : null}
        </li>
      ))}
    </ul>
  );
}

/** Section shape: the rule on top, a title bone, then its content. */
function SectionBone({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("mt-space-5 border-t-2 border-line pt-3", className)}>
      <Skeleton className="h-4 w-28" />
      {children}
    </div>
  );
}

/** The pay box (PayBox): its title, the amount, one row and the pay button. */
function PayBoxBone() {
  return (
    <div className="mt-space-5 border-y-2 border-line px-4 py-4">
      <Skeleton className="h-4 w-20" />
      <Skeleton className="mt-3 h-9 w-44" />
      <div className="mt-3">
        <Rows count={1} lead="square" />
      </div>
      <Skeleton className="mt-space-4 h-[52px]" />
    </div>
  );
}

/** Field shape: the label, then the input. */
function FieldBone({ className }: { className?: string }) {
  return (
    <div className={cn("mt-5", className)}>
      <Skeleton className="h-3.5 w-24" />
      <Skeleton className="mt-2 h-12" />
    </div>
  );
}

/** The screen's main button. */
function ButtonBone({ className }: { className?: string }) {
  return <Skeleton className={cn("mt-8 h-12", className)} />;
}

/** S06 Trip home (ของฉัน): the hero (Trip colour unknown yet), the pay box, then the viewer's Balance row. */
export function TripHomeSkeleton() {
  return (
    <SkeletonStatus className="pb-28">
      {/* The hero: 272px with "เพิ่มรายจ่าย", since the Pool wallet's figures moved to their own tab (SUC-102). */}
      <Skeleton className="-mx-4 h-[272px]" />
      <PayBoxBone />
      <div className="mt-space-4">
        <Rows count={1} />
      </div>
    </SkeletonStatus>
  );
}

/** S12 กองกลาง: the Pool wallet's hero, the Collections, what was spent, then the three totals. */
export function PoolLogSkeleton() {
  return (
    <>
      <SkeletonTopBar title={useStrings().tripHome.tabs.pool} />
      <SkeletonStatus>
        <Skeleton className="-mx-4 mt-space-2 h-[222px]" />
        <SectionBone>
          <Rows count={2} end={false} />
        </SectionBone>
        <SectionBone>
          <Skeleton shape="round" className="mt-3.5 h-[52px] w-52" />
          <Skeleton className="mt-4 h-3 w-[70%]" />
        </SectionBone>
        <div className="mt-space-5 grid grid-cols-3 gap-2">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-[67px]" />
          ))}
        </div>
      </SkeletonStatus>
    </>
  );
}

/** S12 Change history: a list of who changed what. */
export function ChangeHistorySkeleton() {
  return (
    <>
      <SkeletonTopBar title={useStrings().poolLog.history.title} />
      <SkeletonStatus>
        <Skeleton className="mt-3 h-3 w-24" />
        <Rows count={5} end={false} />
      </SkeletonStatus>
    </>
  );
}

/** S08 Collection: its name (a bone), the Pool-coloured hero, then who has and hasn't paid. */
export function CollectionSkeleton() {
  return (
    <>
      <SkeletonTopBar />
      <SkeletonStatus>
        <Skeleton className="mt-2 h-[166px]" />
        <SectionBone>
          <Rows count={4} />
        </SectionBone>
      </SkeletonStatus>
    </>
  );
}

/** S09 Pay: the amount, the PromptPay QR, then the main button. */
export function PaySkeleton() {
  return (
    <>
      <SkeletonTopBar title={useStrings().pay.title} />
      <SkeletonStatus>
        <Skeleton className="mt-3 h-3 w-32" />
        <Skeleton className="mt-2 h-9 w-40" />
        <Skeleton className="mx-auto mt-6 size-[220px]" />
        <ButtonBone />
      </SkeletonStatus>
    </>
  );
}

/**
 * S10 Send a Slip (SUC-63): the Collection's name (a bone, it is data), "ส่งสลิปที่โอนแล้ว" with who
 * it goes to and the amount, then the help line, the gallery button (square), the camera button
 * (round outline), the privacy line and the "not paid yet" link.
 */
export function SlipSkeleton() {
  return (
    <>
      <SkeletonTopBar />
      {/* The real screen pins its buttons to the bottom (mt-auto), so the skeleton does too: no jump on load. */}
      <SkeletonStatus className="flex flex-1 flex-col [&>div]:flex [&>div]:flex-1 [&>div]:flex-col">
        <Skeleton className="mt-4 h-6 w-[55%]" />
        <Skeleton className="mt-3 h-3.5 w-40" />
        <Skeleton className="mt-2 h-9 w-36" />
        <div className="mt-auto grid gap-3 pt-space-6">
          <Skeleton className="h-3 w-[70%]" />
          <Skeleton className="h-12" />
          <Skeleton shape="round" className="h-12" />
          <Skeleton className="mt-1 h-3.5 w-[80%]" />
          <Skeleton shape="round" className="h-8 w-36 justify-self-center" />
        </div>
      </SkeletonStatus>
    </>
  );
}

/** S07 New Collection: its fields, then the main button. */
export function NewCollectionSkeleton() {
  return (
    <>
      <SkeletonTopBar title={useStrings().collections.new.title} />
      <SkeletonStatus>
        <FieldBone />
        <FieldBone />
        <FieldBone />
        <ButtonBone />
      </SkeletonStatus>
    </>
  );
}

/** S16 Members: the count is data, so the title is a bone; then the help line and Member rows. */
export function MembersSkeleton() {
  return (
    <>
      <SkeletonTopBar />
      <SkeletonStatus>
        <Skeleton className="mb-1.5 h-3 w-[80%]" />
        <Rows count={5} end={false} />
      </SkeletonStatus>
    </>
  );
}

/** S04 Invite: the Trip's cover and name, the Invite link field, then the share buttons. */
export function InviteSkeleton() {
  return (
    <>
      <SkeletonTopBar title={useStrings().members.invite.title} />
      {/* The real screen pins its buttons to the bottom (mt-auto), so the skeleton does too. */}
      <SkeletonStatus className="flex flex-1 flex-col [&>div]:flex [&>div]:flex-1 [&>div]:flex-col">
        <Skeleton className="mt-2 h-[112px]" />
        <Skeleton className="mt-3 h-6 w-[55%]" />
        <Skeleton className="mt-2 h-3 w-[45%]" />
        <FieldBone />
        <div className="mt-auto grid gap-3 pt-6">
          <Skeleton shape="round" className="h-[52px]" />
          <Skeleton shape="round" className="h-[52px]" />
        </div>
      </SkeletonStatus>
    </>
  );
}

/** S05 Join: the full-bleed cover, who invited, the Trip name, who is in it, then the join button. */
export function JoinSkeleton() {
  return (
    <SkeletonStatus>
      <Skeleton className="-mx-4 h-[176px]" />
      <Skeleton className="mt-4 h-3 w-40" />
      <Skeleton className="mt-2 h-7 w-[60%]" />
      <Skeleton className="mt-2 h-3 w-[50%]" />
      <SectionBone>
        <div className="mt-3 flex gap-3">
          {[0, 1, 2, 3].map((i) => (
            <span key={i} className="flex w-14 flex-col items-center gap-1">
              <Skeleton shape="round" className="size-11" />
              <Skeleton className="h-3 w-10" />
            </span>
          ))}
        </div>
      </SectionBone>
      <ButtonBone />
    </SkeletonStatus>
  );
}

/** S03 Create trip, step 1: the title and step bar, the detail fields, then ต่อไป. */
export function NewTripSkeleton() {
  return (
    <div className="pb-2">
      <SkeletonTopBar title={useStrings().createTrip.title} />
      <SkeletonStatus>
        <div className="flex gap-1.5">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-1.5 flex-1" />
          ))}
        </div>
        <Skeleton className="mt-2 h-3 w-32" />
        <FieldBone />
        <FieldBone />
        <FieldBone />
        <ButtonBone />
      </SkeletonStatus>
    </div>
  );
}

/** S06c Trip settings: the look preview, then its rows. */
export function SettingsSkeleton() {
  return (
    <>
      <SkeletonTopBar title={useStrings().trip.settings.title} />
      <SkeletonStatus>
        <Skeleton className="mt-2 h-[112px]" />
        <div className="mt-4 flex gap-2">
          {[0, 1, 2, 3, 4].map((i) => (
            <Skeleton key={i} shape="round" className="size-11" />
          ))}
        </div>
        <SectionBone>
          <Rows count={1} lead="square" end={false} />
        </SectionBone>
      </SkeletonStatus>
    </>
  );
}

/**
 * Any Trip screen without a skeleton of its own (SUC-63): the title (a bone when it is data), a short
 * text block, then rows. Plain on purpose: designer to review, and give a screen its own shape later.
 */
export function ScreenSkeleton({ title }: { title?: string }) {
  return (
    <>
      <SkeletonTopBar title={title} />
      <SkeletonStatus>
        <Skeleton className="mt-3 h-3.5 w-[85%]" />
        <Skeleton className="mt-2 h-3.5 w-[60%]" />
        <SectionBone>
          <Rows count={3} end={false} />
        </SectionBone>
      </SkeletonStatus>
    </>
  );
}

/** LINE group link: the explanation, then the main button. */
export function LineGroupSkeleton() {
  return (
    <>
      <SkeletonTopBar title={useStrings().lineGroup.title} />
      <SkeletonStatus>
        <Skeleton className="mt-3 h-3.5 w-[85%]" />
        <Skeleton className="mt-2 h-3.5 w-[60%]" />
        <Skeleton className="mt-5 h-[120px]" />
        <ButtonBone />
      </SkeletonStatus>
    </>
  );
}
