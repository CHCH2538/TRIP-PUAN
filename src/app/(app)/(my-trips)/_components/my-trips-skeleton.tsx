import { Skeleton, SkeletonStatus } from "@/components/tp/skeleton";
import { TopBar } from "@/components/tp/top-bar";
import { cn } from "@/lib/utils";
import { useStrings } from "@/strings/use-strings";

/**
 * S02 loading: the screen's real title, then a group label and three tile shapes (a wide one for the
 * Trip in progress, two half tiles), so nothing jumps when the Trips arrive. No spinner over the screen.
 */
export function MyTripsSkeleton() {
  const t = useStrings().home;
  return (
    <>
      {/* No avatar in the corner: Account sits at the foot of My Trips (SUC-73). */}
      <TopBar title={t.heading} />
      <SkeletonStatus label={t.loading}>
        <Skeleton className="mt-6 mb-2.5 h-3 w-[70px]" />
        <ul className="m-0 grid list-none grid-cols-2 gap-3 p-0">
          {[true, false, false].map((wide, i) => (
            <li key={i} className={cn(wide && "col-span-2")}>
              <div className="border-2 border-line pb-3">
                <Skeleton className={wide ? "h-[136px]" : "h-[92px]"} />
                <Skeleton className="mx-3 mt-2.5 h-3 w-[70%]" />
                <Skeleton className="mx-3 mt-2.5 h-3 w-[45%]" />
              </div>
            </li>
          ))}
        </ul>
      </SkeletonStatus>
    </>
  );
}
