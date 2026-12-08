// S19, S20 and the loading screens for the design system preview (dev only). Each one is the real route
// file, framed at phone size from /dev/preview/states/<slug>; open the link to see it full screen.
import Link from "next/link";
import { Skeleton, SkeletonStatus } from "@/components/tp/skeleton";
import { STATE_SCREENS } from "./states/screens";

export function StatesDemos() {
  return (
    <>
      <div className="mt-5">
        <p className="m-0 mb-2 text-small text-ink-muted" lang="en">
          Skeleton (tp): block and round bones in one status; screen readers hear กำลังโหลด… once; no pulse under
          reduced motion
        </p>
        <SkeletonStatus className="flex items-center gap-3">
          <Skeleton shape="round" className="size-11 shrink-0" />
          <span className="flex-1">
            <Skeleton className="h-3.5 w-[60%]" />
            <Skeleton className="mt-2 h-3 w-[35%]" />
          </span>
          <Skeleton className="h-4 w-14" />
        </SkeletonStatus>
      </div>
      <p className="m-0 mt-5 text-small text-ink-muted" lang="en">
        A real 404: <Link href="/this-page-does-not-exist">/this-page-does-not-exist</Link>. A real error: any
        /trips/&lt;id&gt; without Appwrite set up.
      </p>
      {STATE_SCREENS.map(({ slug, label }) => (
        <div key={slug} className="mt-5">
          <p className="m-0 mb-2 text-small text-ink-muted" lang="en">
            <Link href={`/dev/preview/states/${slug}`}>{label}</Link>
          </p>
          <iframe
            src={`/dev/preview/states/${slug}`}
            title={label}
            loading="lazy"
            className="block h-[600px] w-full border-2 border-dashed border-line"
          />
        </div>
      ))}
    </>
  );
}
