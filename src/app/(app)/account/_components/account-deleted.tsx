import Link from "next/link";
import { UserRoundX } from "lucide-react";
import { ResultState } from "@/components/tp/result-state";
import { buttonVariants } from "@/components/tp/button-variants";
import { useStrings } from "@/strings/use-strings";

export type AccountDeletedProps = {
  /** The sign-in page: the person is signed out by now. */
  signInHref: string;
};

/**
 * After deleting the account (SUC-54): the whole screen, calm, signed out. Says the Trips keep their
 * records for the others, and offers the one way on, to sign in again (a new, empty account).
 */
export function AccountDeleted({ signInHref }: AccountDeletedProps) {
  const t = useStrings().account.deleted;
  return (
    <main className="flex flex-1 flex-col pb-8">
      <ResultState
        as="h1"
        icon={UserRoundX}
        glyph="solid"
        title={t.title}
        body={t.body}
        className="flex-1"
        action={
          <Link href={signInHref} className={buttonVariants({ variant: "secondary", block: true })}>
            {t.action}
          </Link>
        }
      />
    </main>
  );
}
