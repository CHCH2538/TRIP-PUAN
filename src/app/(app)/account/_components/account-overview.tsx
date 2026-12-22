import Link from "next/link";
import type { ReactNode } from "react";
import { Plug, Trash2 } from "lucide-react";
import { Avatar, type AvatarHead } from "@/components/tp/avatar";
import { Icon } from "@/components/tp/icon";
import { List, ListRow, RowIcon } from "@/components/tp/list-row";
import { Section } from "@/components/tp/section";
import { buttonVariants } from "@/components/tp/button-variants";
import type { MaskedReceivingMethod } from "@/domain/receiving-method";
import { useStrings } from "@/strings/use-strings";
import { MyPromptPayRow } from "../../trips/_components/my-promptpay-row";
import { DownloadMyData } from "./download-my-data";

/** IDs of the links that open a sheet, so focus goes back to them when it closes (useReturnFocus). */
export const accountOpenerIds = { delete: "account-delete-opener" } as const;

export type AccountOverviewProps = {
  /** The signed-in person: their LINE display name, and the head colour they show with elsewhere. */
  me: { name: string; head?: AvatarHead };
  /** The language control, placed by dev: `<LanguageSwitch current={locale} action={setLocaleAction} />`. */
  language: ReactNode;
  /** My personal account (`/account/promptpay`). */
  promptPayHref: string;
  /** The person's own Personal account, masked. null: none on file yet. */
  personalAccount: MaskedReceivingMethod | null;
  /** SUC-95: a replaced account still waiting (getMyPersonalAccountFor), masked. null: none. */
  personalAccountWaiting?: { method: MaskedReceivingMethod; effectiveAt: string } | null;
  /** Claude connections (`/account/claude`, SUC-29). */
  claudeHref: string;
  /**
   * The export route: a GET that answers with one JSON file (profile, the Trips they're in, the records
   * they made) and `Content-Disposition: attachment`. A plain link with `download`, not a Next.js Link,
   * so the browser saves the file instead of routing to it. Inside LINE, DownloadMyData hands the file
   * to the share sheet instead (SUC-81).
   */
  exportHref: string;
  /** Opens the delete sheet (`?delete=1`). */
  deleteHref: string;
};

/**
 * The body of /account (S18, SUC-54), under the TopBar dev places ("บัญชี"). Profile from LINE, the
 * language, My PromptPay, Claude connections, a download of the person's own data, and at the foot, set apart and quiet,
 * the way to delete the account: its danger style waits for the confirm sheet.
 */
export function AccountOverview({ me, language, promptPayHref, personalAccount, personalAccountWaiting, claudeHref, exportHref, deleteHref }: AccountOverviewProps) {
  const strings = useStrings();
  const t = strings.account;
  return (
    <div className="flex flex-1 flex-col pb-8">
      <div className="flex items-center gap-4 pt-4">
        <Avatar name={me.name} head={me.head} size="lg" />
        <div className="min-w-0">
          <p className="m-0 text-[20px] leading-[1.3] font-bold [overflow-wrap:anywhere]">{me.name}</p>
          <p className="m-0 text-small text-ink-muted">{t.profile.sub}</p>
          <p className="m-0 text-small text-ink-muted">{t.profile.note}</p>
        </div>
      </div>

      <Section title={t.language}>
        <div className="mt-3">{language}</div>
      </Section>

      <Section title={t.settlement}>
        {/* SUC-86 (designer 12326): the same row and sub-line as on Members. */}
        <MyPromptPayRow current={personalAccount} name={me.name} href={promptPayHref} waiting={personalAccountWaiting} className="mt-1" />
      </Section>

      {/* SUC-63: designer to review (section, icon and its RowIcon style). Shown in LINE and on the website. */}
      <Section title={t.claude.title}>
        <List className="mt-1">
          <ListRow
            href={claudeHref}
            lead={<RowIcon icon={Plug} />}
            title={strings.claudeConnection.settings.title}
            sub={t.claude.sub}
            chevron
          />
        </List>
      </Section>

      <Section title={t.data.title}>
        <p className="m-0 mt-2 max-w-[40ch] text-body text-pretty">{t.data.lead}</p>
        <div className="mt-3">
          <DownloadMyData href={exportHref} />
        </div>
      </Section>

      {/* Set apart at the foot: a hairline, room above, and a ghost link, not a red button. */}
      <div className="mt-auto pt-space-7">
        <div className="grid justify-items-start gap-1 border-t border-line pt-space-4">
          <Link id={accountOpenerIds.delete} href={deleteHref} scroll={false} className={buttonVariants({ variant: "ghost", size: "sm", className: "-ml-1.5" })}>
            <Icon icon={Trash2} size={18} />
            {t.deleteLink}
          </Link>
          <p className="m-0 max-w-[36ch] text-small text-pretty text-ink-muted">{t.deleteHelp}</p>
        </div>
      </div>
    </div>
  );
}
