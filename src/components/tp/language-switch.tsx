import { Languages } from "lucide-react";
import { LOCALES, languageLabel, localeNames, type Locale } from "@/strings/locale";
import { cn } from "@/lib/utils";
import { Icon } from "./icon";

export type LanguageSwitchProps = {
  /** The language the screen is in now. */
  current: Locale;
  /**
   * Saves the choice and shows the screen again in it (dev: a server action that reads the form's
   * `locale`, stores it for the person, or in a cookie before sign-in, and refreshes the page).
   */
  action: (formData: FormData) => void | Promise<void>;
  /**
   * `onDark` for a cobalt or navy backdrop (Sign in): cream outline and text, the current one filled
   * cream with navy text, and a sun focus ring (the usual cobalt ring would vanish on cobalt). Cream on
   * cobalt is 5.2:1 (4.6:1 on the dark theme's cobalt), where ink on cobalt is only about 3.2:1.
   */
  tone?: "default" | "onDark";
  className?: string;
};

/**
 * Thai or English (SUC-30). A round outline pill with one segment per language, each name written in
 * its own language so a person who can't read the current one still finds theirs; the current one is
 * filled ink. A plain form with one submit per language, so it works before the page's script loads.
 * Lives at the foot of My Trips and under the tagline on Sign in (`tone="onDark"`).
 */
export function LanguageSwitch({ current, action, tone = "default", className }: LanguageSwitchProps) {
  const dark = tone === "onDark";
  return (
    <form
      action={action}
      role="group"
      aria-label={languageLabel}
      className={cn("inline-flex items-center gap-1.5", className)}
    >
      <Icon icon={Languages} size={18} className={dark ? "text-cream" : "text-ink-muted"} />
      <span className={cn("inline-flex gap-1 rounded-full border-2 p-0.5", dark ? "border-cream" : "border-ink")}>
        {LOCALES.map((code) => {
          const on = code === current;
          return (
            <button
              key={code}
              type="submit"
              name="locale"
              value={code}
              lang={code}
              aria-pressed={on}
              className={cn(
                "min-h-11 min-w-16 cursor-pointer rounded-full px-3.5 text-label font-bold transition-colors duration-160",
                dark && "focus-visible:outline-sun",
                on
                  ? dark
                    ? "bg-cream text-navy"
                    : "bg-ink text-surface"
                  : cn(dark ? "text-cream" : "text-ink", "hover:bg-[color-mix(in_srgb,currentColor_8%,transparent)]"),
              )}
            >
              {localeNames[code]}
            </button>
          );
        })}
      </span>
    </form>
  );
}

