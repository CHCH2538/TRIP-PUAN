import { Archive } from "lucide-react";
import { Icon } from "@/components/tp/icon";
import { cn } from "@/lib/utils";
import type { FormAction } from "../[tripId]/collections/_components/types";
import { UnarchiveButton } from "./unarchive-button";
import { useStrings } from "@/strings/use-strings";

export type ArchivedBannerProps = {
  tripId: string;
  /** The Trip creator gets "เอาทริปกลับมา" in the banner. */
  isCreator: boolean;
  /** Needed when isCreator. */
  unarchiveAction?: FormAction;
  className?: string;
};

/**
 * The top of every screen of an Archived Trip: it is read-only, and why. Sun, like a wait: nothing is
 * wrong, nothing is lost. Not a live region: it is the screen's state on arrival, not news.
 */
export function ArchivedBanner({ tripId, isCreator, unarchiveAction, className }: ArchivedBannerProps) {
  const t = useStrings().tripLifecycle.archived;
  const withAction = isCreator && unarchiveAction;
  return (
    <div className={cn("flex items-start gap-3 bg-sun px-4 py-3.5 text-on-sun", className)}>
      <Icon icon={Archive} className="mt-0.5 shrink-0" />
      <div className="min-w-0 flex-1">
        <p className="m-0 text-[15px] leading-[1.35] font-bold">{t.title}</p>
        <p className="m-0 text-[14px] leading-[1.45] font-medium">{isCreator ? t.bodyCreator : t.bodyMember}</p>
        {withAction ? <UnarchiveButton tripId={tripId} action={unarchiveAction} className="mt-2.5" /> : null}
      </div>
    </div>
  );
}
