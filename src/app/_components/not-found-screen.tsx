import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { ResultState, type ResultStateProps } from "@/components/tp/result-state";
import { buttonVariants } from "@/components/tp/button-variants";
import { useStrings } from "@/strings/use-strings";

export type NotFoundScreenProps = {
  icon: LucideIcon;
  tone?: ResultStateProps["tone"];
  title: string;
  body: string;
};

/**
 * S19 Not found or no access, as a whole screen: what happened, and one way out, to ทริปของฉัน.
 * Never names the Trip, so a non-Member learns nothing about it. A server component with a plain Link,
 * because Next sends a not-found file with every route under it.
 */
export function NotFoundScreen({ icon, tone, title, body }: NotFoundScreenProps) {
  return (
    <main className="flex flex-1 flex-col pb-8">
      <ResultState
        icon={icon}
        tone={tone}
        title={title}
        body={body}
        as="h1"
        className="flex-1"
        action={
          <Link href="/" className={buttonVariants({ block: true })}>
            {useStrings().errors.toMyTrips}
          </Link>
        }
      />
    </main>
  );
}
