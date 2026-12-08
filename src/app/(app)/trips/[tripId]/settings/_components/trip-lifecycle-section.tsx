import Link from "next/link";
import type { ReactNode } from "react";
import { Archive, Trash2 } from "lucide-react";
import { Icon } from "@/components/tp/icon";
import { Section } from "@/components/tp/section";
import { buttonVariants } from "@/components/tp/button-variants";
import { UnarchiveButton } from "../../../_components/unarchive-button";
import type { FormAction } from "../../collections/_components/types";
import { useStrings } from "@/strings/use-strings";

export type TripLifecycleSectionProps = {
  tripId: string;
  archived: boolean;
  /** Opens the archive sheet (`?archive=1`). */
  archiveHref: string;
  /** Opens the delete sheet (`?delete=1`). */
  deleteHref: string;
  /** Shown instead of "เก็บทริป" while the Trip is archived. */
  unarchiveAction: FormAction;
};

/** IDs of the links that open the sheets, so focus goes back to them (useReturnFocus). */
export const lifecycleOpenerIds = { archive: "trip-archive-opener", delete: "trip-delete-opener" } as const;

function Row({ action, help }: { action: ReactNode; help: string }) {
  return (
    <li className="grid justify-items-start gap-1.5">
      {action}
      <p className="m-0 max-w-[36ch] text-small text-pretty text-ink-muted">{help}</p>
    </li>
  );
}

/**
 * Trip settings, last section, Trip creator only: put the Trip away (or bring it back), or delete it.
 * Both open a confirm sheet; bringing it back is one press. Delete sits last, an outline like the
 * rest: its destructive style waits for the confirm sheet.
 */
export function TripLifecycleSection({ tripId, archived, archiveHref, deleteHref, unarchiveAction }: TripLifecycleSectionProps) {
  const t = useStrings().tripLifecycle.settings;
  return (
    <Section title={t.title} className="mb-8">
      <ul className="m-0 mt-3 grid list-none gap-space-5 p-0">
        {archived ? (
          <Row action={<UnarchiveButton tripId={tripId} action={unarchiveAction} />} help={t.unarchiveHelp} />
        ) : (
          <Row
            action={
              <Link
                id={lifecycleOpenerIds.archive}
                href={archiveHref}
                scroll={false}
                className={buttonVariants({ variant: "secondary", size: "sm" })}
              >
                <Icon icon={Archive} />
                {t.archive}
              </Link>
            }
            help={t.archiveHelp}
          />
        )}
        <Row
          action={
            <Link
              id={lifecycleOpenerIds.delete}
              href={deleteHref}
              scroll={false}
              className={buttonVariants({ variant: "secondary", size: "sm" })}
            >
              <Icon icon={Trash2} />
              {t.delete}
            </Link>
          }
          help={t.deleteHelp}
        />
      </ul>
    </Section>
  );
}
