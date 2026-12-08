import Link from "next/link";
import { Sticker } from "@/components/tp/sticker";
import { buttonVariants } from "@/components/tp/button-variants";
import { useStrings } from "@/strings/use-strings";

/**
 * No Collection yet, for the Trip creator and the Money holder: "เริ่มเก็บเงิน" and "ชวนเพื่อน". Everyone
 * else is told to wait, inside the pay box.
 */
export function CollectionsEmpty({ newCollectionHref, inviteHref }: { newCollectionHref: string; inviteHref: string }) {
  const e = useStrings().tripHome.collections.empty;
  return (
    <section aria-labelledby="dues-empty" className="mt-space-6 grid justify-items-center text-center">
      <Sticker id="money_with_wings" size={96} />
      <h2 id="dues-empty" className="m-0 mt-3 text-[19px] leading-[1.35] font-bold">
        {e.title}
      </h2>
      <p className="m-0 mt-1.5 max-w-[32ch] text-[15px] leading-[1.5] text-ink-muted">{e.body}</p>
      <div className="mt-5 grid w-full gap-space-4">
        <Link href={newCollectionHref} className={buttonVariants({ block: true })}>
          {e.start}
        </Link>
        <Link href={inviteHref} className={buttonVariants({ variant: "secondary", block: true })}>
          {e.invite}
        </Link>
      </div>
    </section>
  );
}
