import { Plug } from "lucide-react";
import { cn } from "@/lib/utils";
import { format } from "@/strings/format";
import { getStrings } from "@/strings/thai";
import { Pill } from "./pill";

export type ViaAppLabelProps = {
  /** The host of the connected AI app's client ID (claude.ai, chatgpt.com), as the server stored it. */
  host: string;
  className?: string;
};

/**
 * "ผ่าน claude.ai" on a Change history row (S08) whose change came through a connected AI app
 * (SUC-29, SUC-90): the app's host, never a name it gave itself. A round outline pill in ink on
 * surface, with the plug of the consent screen: a fact about how the change was made, not a warning,
 * so it carries no colour meaning. The Member who connected the app is still the row's actor.
 *
 * Dev's contract: render it after the row's time when the entry has a `via` host, nothing otherwise.
 */
export function ViaAppLabel({ host, className }: ViaAppLabelProps) {
  return (
    <Pill variant="line" icon={Plug} className={cn("h-6 border-ink bg-surface px-2 text-ink", className)}>
      {format(getStrings().claudeConnection.viaApp, { host })}
    </Pill>
  );
}
