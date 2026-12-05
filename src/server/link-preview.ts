import "server-only";
import type { Metadata } from "next";
import { getStrings, type Locale } from "@/strings";
import { appUrl } from "./app-url";

/**
 * The link preview (Open Graph) LINE shows for a link to the app (SUC-80). LINE's crawler is signed
 * out, so every link lands on the sign-in page with the link's path in `returnTo`; the sign-in page
 * sets these tags. Only the SHAPE of the path picks the words, from the fixed list below: no part of
 * `returnTo` is ever copied into a tag, and nothing is read about the Trip, so the preview can't show a
 * Trip name, a Member name, an amount, an Invite token or an ID. Anything unknown gets the home words.
 */
type Kind = "invite" | "collection" | "settlement" | "trip" | "home";

/** First match wins. `/trips/new` is Create trip, not a Trip. */
const SHAPES: ReadonlyArray<[RegExp, Kind]> = [
  [/^\/join\/[^/]+$/, "invite"],
  [/^\/trips\/new(\/|$)/, "home"],
  [/^\/trips\/[^/]+\/collections(\/|$)/, "collection"],
  [/^\/trips\/[^/]+\/settlement(\/|$)/, "settlement"],
  [/^\/trips\/[^/]+(\/|$)/, "trip"],
];

const OG_LOCALE: Record<Locale, string> = { th: "th_TH", en: "en_US" };

/** public/cards/og-v1.png: the same picture for every link (the lockup and one line, no Trip data). */
const IMAGE = { path: "/cards/og-v1.png", width: 2400, height: 1260 };

function kindOf(returnTo: string): Kind {
  const path = returnTo.replace(/[?#].*$/s, "");
  return SHAPES.find(([shape]) => shape.test(path))?.[1] ?? "home";
}

/** `returnTo`: where sign-in goes on to, already made safe (safeReturnTo). */
export function linkPreviewMetadata(locale: Locale, returnTo: string): Pick<Metadata, "openGraph" | "twitter"> {
  const { app, linkPreview } = getStrings(locale);
  const kind = kindOf(returnTo);
  const { title, description } =
    kind === "home"
      ? { title: app.name, description: app.tagline }
      : kind === "trip"
        ? { title: linkPreview.tripTitle, description: app.tagline }
        : linkPreview[kind];
  const image = appUrl(IMAGE.path);
  return {
    openGraph: {
      title,
      description,
      // The origin only: a preview never repeats an Invite token or a Trip ID.
      url: appUrl("/"),
      siteName: app.name,
      type: "website",
      locale: OG_LOCALE[locale],
      images: [{ url: image, width: IMAGE.width, height: IMAGE.height, alt: linkPreview.imageAlt }],
    },
    twitter: { card: "summary_large_image", title, description, images: [image] },
  };
}
