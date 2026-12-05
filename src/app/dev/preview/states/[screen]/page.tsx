import type { ComponentType } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import NotFound from "@/app/not-found";
import TripNotFound from "@/app/(app)/trips/[tripId]/not-found";
import MyTripsLoading from "@/app/(app)/(my-trips)/loading";
import TripHomeLoading from "@/app/(app)/trips/[tripId]/loading";
import PoolLogLoading from "@/app/(app)/trips/[tripId]/pool-log/loading";
import ChangeHistoryLoading from "@/app/(app)/trips/[tripId]/pool-log/history/loading";
import CollectionLoading from "@/app/(app)/trips/[tripId]/collections/[collectionId]/loading";
import PayLoading from "@/app/(app)/trips/[tripId]/collections/[collectionId]/pay/loading";
import SlipLoading from "@/app/(app)/trips/[tripId]/collections/[collectionId]/slip/loading";
import NewCollectionLoading from "@/app/(app)/trips/[tripId]/collections/new/loading";
import MembersLoading from "@/app/(app)/trips/[tripId]/members/loading";
import InviteLoading from "@/app/(app)/trips/[tripId]/invite/loading";
import SettingsLoading from "@/app/(app)/trips/[tripId]/settings/loading";
import LineGroupLoading from "@/app/(app)/trips/[tripId]/line-group/loading";
import JoinLoading from "@/app/(app)/join/[token]/loading";
import NewTripLoading from "@/app/(app)/trips/new/loading";
import { isPreviewEnabled } from "../../enabled";
import type { StateScreenSlug } from "../screens";
import { ErrorDemo } from "../../error-demo";

export const metadata: Metadata = { title: "State screen preview", robots: { index: false, follow: false } };

const enabled = isPreviewEnabled({
  NODE_ENV: process.env.NODE_ENV,
  VERCEL_ENV: process.env.VERCEL_ENV,
  NEXT_PUBLIC_SHOW_PREVIEW: process.env.NEXT_PUBLIC_SHOW_PREVIEW,
});

function Throw(): never {
  throw new Error("Preview: a failed load, caught by error.tsx");
}

const SCREENS: Record<StateScreenSlug, ComponentType> = {
  "not-found": NotFound,
  "trip-not-found": TripNotFound,
  error: ErrorDemo,
  throw: Throw,
  "trip-home": TripHomeLoading,
  "pool-log": PoolLogLoading,
  "change-history": ChangeHistoryLoading,
  collection: CollectionLoading,
  pay: PayLoading,
  slip: SlipLoading,
  "new-collection": NewCollectionLoading,
  members: MembersLoading,
  invite: InviteLoading,
  settings: SettingsLoading,
  "line-group": LineGroupLoading,
  join: JoinLoading,
  "new-trip": NewTripLoading,
  "my-trips": MyTripsLoading,
};

/** One state screen at full size, exactly as the route renders it (the real files, no data). Dev only. */
export default async function StateScreenPreview({ params }: { params: Promise<{ screen: string }> }) {
  if (!enabled) notFound();
  const { screen } = await params;
  const Screen = Object.hasOwn(SCREENS, screen) ? SCREENS[screen as StateScreenSlug] : null;
  if (!Screen) notFound();
  return <Screen />;
}
