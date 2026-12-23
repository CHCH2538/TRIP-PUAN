import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { buttonVariants } from "@/components/tp/button-variants";
import { LanguageSwitch } from "@/components/tp/language-switch";
import { lineAddFriendUrl } from "@/server/line-add-friend";
import { getLocale, stringsFor } from "@/server/locale";
import { qrSvg } from "@/server/qr-svg";
import { setLocaleAction } from "../../locale-action";

// The landing page (launch plan, Dec 2026): where a signed-out visitor outside LINE lands from a post, a
// search result or the closed-Trip card. Public and the same for everyone: it reads no session and shows
// no Trip data. The add-friend button and its QR show only when LINE_ADD_FRIEND_URL is set.
export async function generateMetadata(): Promise<Metadata> {
  const t = stringsFor(await getLocale()).welcome;
  return { title: t.pageTitle, description: t.description };
}

export default async function WelcomePage() {
  const locale = await getLocale();
  const strings = stringsFor(locale);
  const t = strings.welcome;
  const addFriendUrl = lineAddFriendUrl();
  // A QR for someone reading on a computer: shown only where there is a mouse, since on a phone the
  // button already opens LINE. Through an <img>, so nothing in the SVG runs.
  const qr = addFriendUrl ? `data:image/svg+xml;utf8,${encodeURIComponent(qrSvg(addFriendUrl))}` : null;
  const steps = [addFriendUrl ? t.stepAddFriend : t.stepSignIn, ...t.steps];

  return (
    <main className="-mx-4 -mt-[env(safe-area-inset-top)] flex flex-1 flex-col text-pretty">
      <section className="relative overflow-clip bg-cobalt px-6 pt-[calc(env(safe-area-inset-top)+32px)] pb-8 text-cream">
        <span aria-hidden="true" className="absolute -top-[30px] -right-[26px] size-[120px] rounded-full bg-sun" />
        <span aria-hidden="true" className="absolute top-[58px] right-[58px] size-11 rotate-[18deg] border-[3px] border-tomato" />
        <Image
          src="/brand/trip-puan-wordmark-on-dark.svg"
          alt={strings.app.name}
          width={176}
          height={71}
          preload
          className="relative block h-auto w-[176px]"
        />
        <h1 className="relative mt-6 pr-10 text-[26px] leading-[1.3] font-bold">{t.heading}</h1>
        <p className="relative mt-3 text-[18px] leading-[1.4]">{t.lead}</p>
        <div className="relative mt-4">
          <LanguageSwitch current={locale} action={setLocaleAction} tone="onDark" />
        </div>
        <div className="relative mt-7 flex flex-col gap-3">
          {addFriendUrl ? (
            <a href={addFriendUrl} rel="noopener" className={buttonVariants({ variant: "line", block: true })}>
              {t.addFriend}
            </a>
          ) : null}
          <Link
            href="/sign-in"
            className={buttonVariants({ variant: addFriendUrl ? "secondary" : "accent", block: true })}
          >
            {addFriendUrl ? t.haveTrip : t.signIn}
          </Link>
        </div>
        {qr ? (
          <div className="relative mt-6 hidden items-center gap-4 [@media(hover:hover)_and_(pointer:fine)]:flex">
            {/* eslint-disable-next-line @next/next/no-img-element -- a data: SVG, made on the server */}
            <img src={qr} alt={t.qrAlt} width={112} height={112} className="size-28 shrink-0 bg-white p-1.5" />
            <p className="text-small">{t.qrLabel}</p>
          </div>
        ) : null}
      </section>

      <div className="flex flex-col gap-8 px-4 pt-8 pb-10">
        <section aria-labelledby="welcome-points" className="border-t-2 border-ink pt-4">
          <h2 id="welcome-points" className="text-[20px] leading-[1.3] font-bold">
            {t.pointsTitle}
          </h2>
          <ul className="mt-4 flex flex-col gap-4">
            {t.points.map((point) => (
              <li key={point.title}>
                <p className="font-bold">{point.title}</p>
                <p className="mt-1 text-ink-muted">{point.body}</p>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="welcome-steps" className="border-t-2 border-ink pt-4">
          <h2 id="welcome-steps" className="text-[20px] leading-[1.3] font-bold">
            {t.stepsTitle}
          </h2>
          <ol className="mt-4 flex flex-col gap-3">
            {steps.map((step, i) => (
              <li key={step} className="flex items-start gap-3">
                <span
                  aria-hidden="true"
                  className="flex size-8 shrink-0 items-center justify-center rounded-full bg-sun font-bold text-navy"
                >
                  {i + 1}
                </span>
                <span className="pt-1">{step}</span>
              </li>
            ))}
          </ol>
        </section>

        <footer className="flex flex-col gap-2 border-t-2 border-ink pt-4 text-small">
          <p>{t.moneyNote}</p>
          <Link href="/privacy" className="font-bold underline decoration-2 underline-offset-4">
            {t.privacyLink}
          </Link>
        </footer>
      </div>
    </main>
  );
}
