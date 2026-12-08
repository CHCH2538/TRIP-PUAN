import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { LanguageSwitch } from "@/components/tp/language-switch";
import { isInsideLine } from "@/lib/inside-line";
import { isLiffSignInOn } from "@/server/auth/liff-sign-in";
import { getActor } from "@/server/auth/session";
import { safeReturnTo } from "@/server/auth/return-to";
import { linkPreviewMetadata } from "@/server/link-preview";
import { getLocale, stringsFor } from "@/server/locale";
import { setLocaleAction } from "../../locale-action";
import { LiffSignInStep } from "./_components/liff-sign-in-step";
import { SignInScene } from "./_components/sign-in-scene";

// SUC-80: LINE's crawler is signed out, so every shared link's preview is read here. The tab title
// stays; the og: tags come from the shape of returnTo (link-preview.ts), never from its text.
// SUC-94: a sign-in page with a return address is never listed by a search engine (noindex, nofollow):
// its URL can carry an Invite link's token, and an Invite link posted in public would otherwise put
// the token in search results. Plain /sign-in, and anything safeReturnTo turns into "/", stays listable.
export async function generateMetadata({ searchParams }: PageProps<"/sign-in">): Promise<Metadata> {
  const locale = await getLocale();
  const returnTo = safeReturnTo((await searchParams).returnTo);
  return {
    title: stringsFor(locale).signIn.heading,
    ...linkPreviewMetadata(locale, returnTo),
    ...(returnTo === "/" ? {} : { robots: { index: false, follow: false } }),
  };
}

export default async function SignInPage({ searchParams }: PageProps<"/sign-in">) {
  const locale = await getLocale(); // SUC-30: the scene reads this request's language (tp_locale), Thai by default.
  const params = await searchParams;
  const returnTo = safeReturnTo(params.returnTo);
  const error = params.error === "cancelled" || params.error === "failed" ? params.error : null;
  const startUrl = `/auth/line/start?${new URLSearchParams({ returnTo })}`;
  // Picked here, before sign-in: kept in the cookie, and saved to their prefs when they sign in.
  const languageSwitch = <LanguageSwitch current={locale} action={setLocaleAction} tone="onDark" />;

  if (await getActor()) redirect(returnTo);
  // Inside LINE, skip this screen. After a failed or cancelled attempt, show it instead of looping.
  if (!error && isInsideLine((await headers()).get("user-agent"))) {
    // LIFF_SIGN_IN on (SUC-44, ADR 0005): the screen, its button on the redirect sign-in, and the LIFF
    // step on top, which signs in with no hop or falls back to that redirect.
    if (!isLiffSignInOn()) redirect(startUrl);
    return (
      <>
        <SignInScene error={null} startUrl={startUrl} languageSwitch={languageSwitch} />
        <LiffSignInStep startUrl={startUrl} returnTo={returnTo} />
      </>
    );
  }

  return <SignInScene error={error} startUrl={startUrl} languageSwitch={languageSwitch} />;
}
