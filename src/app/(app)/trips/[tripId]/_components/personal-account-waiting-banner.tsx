import { Clock } from "lucide-react";
import { Banner } from "@/components/tp/banner";
import { formatDayTime } from "@/domain/dates";
import { format } from "@/strings/format";
import { useLocale, useStrings } from "@/strings/use-strings";

/**
 * SUC-95 (designer 7455160405): on the Trip home, to the person whose own Personal account change waits,
 * and nobody else (the page reads it for the signed-in person only, on every request). LINE notices can
 * be skipped, so this is the sure way to see it. Takes only the day and time it starts: no account, bank
 * or name reaches it, so none can show on a screen that gets screenshotted into the group. The whole
 * Banner opens /account/promptpay, where the account is shown masked and cancel is behind its confirm.
 */
export function PersonalAccountWaitingBanner({ effectiveAt, className }: { effectiveAt: string; className?: string }) {
  const t = useStrings().myPromptPay.homeWaiting;
  const locale = useLocale();
  return (
    <Banner
      variant="info"
      icon={Clock}
      href="/account/promptpay"
      title={t.title}
      body={
        <>
          <span className="block">{format(t.body, { when: formatDayTime(effectiveAt, locale) })}</span>
          <span className="mt-1 block">{t.action}</span>
        </>
      }
      className={className}
    />
  );
}
