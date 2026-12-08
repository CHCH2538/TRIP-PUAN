import type { CSSProperties, ReactNode } from "react";
import Image from "next/image";
import { Plane } from "lucide-react";
import { Banner } from "@/components/tp/banner";
import { LineSignInLink } from "@/components/tp/line-sign-in-link";
import { cn } from "@/lib/utils";
import { useStrings } from "@/strings/use-strings";
import styles from "./sign-in-scene.module.css";

export type SignInError = "cancelled" | "failed";

type Props = {
  error: SignInError | null;
  /** The start route (sets the login cookie, then goes to LINE). */
  startUrl: string;
  /**
   * SUC-30: the language switch, `<LanguageSwitch tone="onDark" … />`, placed under the tagline on
   * cobalt, left-aligned with the wordmark, clear of the sun corner. Dev passes it with the action that
   * stores the choice in the locale cookie before sign-in.
   */
  languageSwitch?: ReactNode;
};

type Paint = "cobalt" | "sun" | "tomato" | "navy" | "cream";

const SHAPES = [
  "56% 44% 52% 48% / 48% 56% 44% 52%",
  "46% 54% 44% 56% / 56% 46% 54% 44%",
  "52% 48% 58% 42% / 44% 52% 48% 56%",
  "48% 52% 46% 54% / 54% 44% 56% 46%",
];

/**
 * A decorative blob friend: a round blob in the Trip palette with two blinking eyes. Pure CSS (no
 * blobatar script) so the sign-in screen loads fast inside LINE. The blink is the brand's: a lid in
 * the face colour slides down over each eye (docs/brand/README.md, Motion).
 */
function Blob({
  paint,
  size,
  shape = 0,
  delay,
  motion,
  className,
  style,
}: {
  paint: Paint;
  size: number;
  shape?: number;
  delay: number;
  motion: "bob" | "peek";
  className?: string;
  style?: CSSProperties;
}) {
  const eye = { "--d": `${(delay * 3) % 4}s` } as CSSProperties;
  return (
    <span
      className={cn(styles.blob, styles[motion], className)}
      style={
        {
          width: size,
          height: size,
          background: `var(--${paint})`,
          // The lid takes the face colour; the shut eye's line is navy, cream on a navy face.
          "--face": `var(--${paint})`,
          "--lash": paint === "navy" ? "var(--cream)" : "var(--navy)",
          borderRadius: SHAPES[shape % SHAPES.length],
          "--d": `${delay}s`,
          ...style,
        } as CSSProperties
      }
    >
      <i className={styles.eye} style={eye} />
      <i className={styles.eye} style={eye} />
    </span>
  );
}

/** Seat marks on the pass, two rows with an aisle: filled seats in the palette, empty ones outlined. */
const SEATS: (Paint | "empty")[][] = [
  ["tomato", "sun", "empty", "cobalt", "tomato", "empty"],
  ["empty", "navy", "sun", "empty", "empty", "cobalt"],
];

const BARCODE = [3, 1, 4, 1, 2, 4, 1, 3, 2];

function BoardingPass() {
  const s = useStrings().signIn;
  return (
    <div
      className={cn(
        styles.pass,
        "bg-cream text-navy shadow-[6px_6px_0_var(--navy)]",
      )}
    >
      <div className="px-[18px] pt-4 pb-3.5">
        <div className="flex items-center justify-between">
          <span className="text-[12px] leading-none font-bold tracking-[0.06em]">
            {s.passLabel}
          </span>
          <Plane className="size-5" strokeWidth={2} />
        </div>
        <div className="mt-3 flex items-end justify-between gap-3">
          <div className="min-w-0">
            <span className="block text-[11px] font-semibold opacity-75">
              {s.passengerLabel}
            </span>
            <span className="block text-[26px] leading-[1.2] font-bold">
              {s.passengerValue}
            </span>
          </div>
          <div className="flex shrink-0 flex-col gap-1">
            {SEATS.map((row, r) => (
              <div key={r} className="flex gap-1">
                {row.map((seat, i) => (
                  <span
                    key={i}
                    className={cn(
                      "size-4 rounded-t-[5px] rounded-b-[2px]",
                      i === 3 && "ml-2",
                      seat === "empty" && "border-2 border-navy",
                    )}
                    style={
                      seat === "empty"
                        ? undefined
                        : { background: `var(--${seat})` }
                    }
                  />
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="relative mx-3.5 border-t-2 border-dashed border-navy">
        <span className="absolute -top-3 -left-[26px] size-[22px] rounded-full bg-cobalt" />
        <span className="absolute -top-3 -right-[26px] size-[22px] rounded-full bg-cobalt" />
      </div>
      <div className="flex items-end justify-between px-[18px] pt-4 pb-[18px]">
        <div className="flex">
          {(["tomato", "sun", "cobalt", "tomato", "navy"] as const).map(
            (paint, i) => (
              <Blob
                key={i}
                paint={paint}
                size={44}
                shape={i}
                delay={i * 0.15}
                motion="bob"
                className={i > 0 ? "-ml-2" : undefined}
              />
            ),
          )}
        </div>
        <div className="flex h-[38px] gap-0.5">
          {BARCODE.map((width, i) => (
            <span key={i} className="bg-navy" style={{ width }} />
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * S01, direction C: the boarding pass swings on cobalt and blob friends peek over a rising sun.
 * Everything but the heading, banners, button and privacy line is decorative (aria-hidden).
 */
export function SignInScene({ error, startUrl, languageSwitch }: Props) {
  const strings = useStrings();
  const s = strings.signIn;
  return (
    <main className="relative -mx-4 -mt-[env(safe-area-inset-top)] -mb-[env(safe-area-inset-bottom)] flex flex-1 flex-col overflow-clip bg-cobalt pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] text-cream">
      <span
        aria-hidden="true"
        className="absolute -top-[30px] -right-[26px] size-[120px] rounded-full bg-sun"
      />
      <span
        aria-hidden="true"
        className="absolute top-[58px] right-[58px] size-11 rotate-[18deg] border-[3px] border-tomato"
      />

      {/* Short screens (an iPhone SE, or any phone inside LINE's browser): the decoration gives up some air
          so the LINE button stays on screen with the language switch above it. */}
      <header className="relative px-6 pt-8 pr-[104px] [@media(max-height:700px)]:pt-5">
        {/* The brand's wordmark file, never retyped (docs/brand/README.md). Paper on cobalt: the -on-dark file. */}
        <h1>
          <Image
            src="/brand/trip-puan-wordmark-on-dark.svg"
            alt={strings.app.name}
            width={176}
            height={71}
            preload
            className="block h-auto w-[176px]"
          />
          <span className="sr-only"> · {s.heading}</span>
        </h1>
        <p className="mt-3 text-[18px] leading-[1.4]">{s.tagline}</p>
        {languageSwitch ? <div className="mt-4">{languageSwitch}</div> : null}
      </header>

      {/* Decoration only: under 600px tall (a small phone inside LINE) the pass steps aside for the button. */}
      <div
        aria-hidden="true"
        className="relative px-[30px] pt-7 pb-16 [@media(max-height:700px)]:pt-4 [@media(max-height:700px)]:pb-8 [@media(max-height:600px)]:hidden"
      >
        <BoardingPass />
      </div>

      <div className="relative flex flex-1 flex-col justify-end px-5 pt-[118px] pb-7">
        {/* The friends ride up with the sun, tucked behind its edge, so they are never seen before they
            move; once it has landed they peek over it. The row is centred on the sun's centre line. */}
        <div aria-hidden="true" className={cn(styles.sun, "absolute inset-0")}>
          <div className="absolute inset-x-0 top-0 flex h-16 items-start justify-center gap-[52px]">
            <Blob paint="cream" size={52} delay={0.1} motion="peek" className="mt-3" />
            <Blob paint="tomato" size={60} shape={1} delay={0.5} motion="peek" className="mt-0.5" />
            <Blob paint="navy" size={50} shape={3} delay={0.9} motion="peek" className="mt-3.5" />
          </div>
          <span className="absolute top-[30px] left-1/2 -ml-[310px] size-[620px] rounded-full bg-sun" />
        </div>

        <div className="relative flex flex-col gap-3 text-navy">
          {/* Cancelling was the person's own choice, so it is information, not an error. Both banners sit
              on the sun, so they take a navy edge (and the info one cream) to stand apart from it. */}
          {error === "cancelled" ? (
            <Banner
              variant="info"
              live="status"
              title={s.cancelled}
              body={s.cancelledHelp}
              className="border-2 border-navy bg-cream text-navy"
            />
          ) : null}
          {error === "failed" ? (
            <Banner
              live="alert"
              title={s.failed}
              body={s.failedHelp}
              className="border-2 border-navy"
            />
          ) : null}
          <LineSignInLink
            href={startUrl}
            label={error ? s.retryButton : s.lineButton}
            busyLabel={s.signingIn}
          />
          <p className="text-center text-small">{s.privacy}</p>
        </div>
      </div>
    </main>
  );
}
