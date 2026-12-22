import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { tripStyle } from "@/components/tp/trip-style";
import { isPreviewEnabled } from "../enabled";
import { SCREENS } from "./screens";
import { NoPoolSheet, NoPoolSheetLinks } from "./sheets";

export const metadata: Metadata = { title: "Trips without a pool preview", robots: { index: false, follow: false } };

const enabled = isPreviewEnabled({
  NODE_ENV: process.env.NODE_ENV,
  VERCEL_ENV: process.env.VERCEL_ENV,
  NEXT_PUBLIC_SHOW_PREVIEW: process.env.NEXT_PUBLIC_SHOW_PREVIEW,
});

/** SUC-113: every screen of a no-pool Trip on sample data, one at a time and at its real width. Dev only. */
export default async function NoPoolPreview({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (!enabled) notFound();
  const { screen } = await searchParams;
  const id = typeof screen === "string" ? screen : "";
  const shown = Object.hasOwn(SCREENS, id) ? SCREENS[id] : undefined;
  return (
    <main className="flex flex-1 flex-col pb-28" style={tripStyle("tomato")}>
      {shown ? shown.render() : id ? <NoPoolSheet key={id} id={id} /> : <NoPoolSheetLinks screens={Object.entries(SCREENS).map(([key, { label }]) => ({ id: key, label }))} />}
    </main>
  );
}
