import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { linkPreviewMetadata } from "./link-preview";

const ORIGIN = "https://trippuan.example";
const IMAGE = `${ORIGIN}/cards/og-v1.png`;
const TAGLINE = "เก็บเงินก่อนเที่ยว จดรายจ่ายระหว่างทาง เคลียร์เงินตอนจบ";
/** A well-formed (fake) Invite token and Trip ID: neither may ever reach a tag. */
const TOKEN = "K7Q2abcdefghijklmnopqrstuvwxyz_-";
const TRIP = "trip9f3a";

beforeEach(() => vi.stubEnv("APP_ORIGIN", ORIGIN));
afterEach(() => vi.unstubAllEnvs());

describe("link preview tags on the sign-in page (SUC-80)", () => {
  it.each([
    ["an Invite link", `/join/${TOKEN}`, "มีคนชวนคุณเข้าทริป", "เปิดด้วย LINE เพื่อดูทริปและกดเข้าร่วม"],
    ["a Collection", `/trips/${TRIP}/collections/c1`, "เก็บเงินทริป", "เปิดในทริปป่วนเพื่อดูว่าต้องจ่ายเท่าไร"],
    ["Pay", `/trips/${TRIP}/collections/c1/pay`, "เก็บเงินทริป", "เปิดในทริปป่วนเพื่อดูว่าต้องจ่ายเท่าไร"],
    ["Settlement", `/trips/${TRIP}/settlement`, "เคลียร์เงินทริป", "เปิดในทริปป่วนเพื่อดูว่าต้องโอนให้ใคร"],
    ["a Settlement transfer", `/trips/${TRIP}/settlement?transfer=x1`, "เคลียร์เงินทริป", "เปิดในทริปป่วนเพื่อดูว่าต้องโอนให้ใคร"],
    ["Trip home", `/trips/${TRIP}`, "เปิดทริปในทริปป่วน", TAGLINE],
    ["any other Trip page", `/trips/${TRIP}/pool-log`, "เปิดทริปในทริปป่วน", TAGLINE],
    ["My Trips", "/", "ทริปป่วน", TAGLINE],
    ["Create trip (no Trip yet)", "/trips/new", "ทริปป่วน", TAGLINE],
    ["an unknown page", "/account/promptpay", "ทริปป่วน", TAGLINE],
    ["a path that only looks like an Invite link", `/join/${TOKEN}/more`, "ทริปป่วน", TAGLINE],
    ["a path that only starts like a Trip page", `/tripsters/${TRIP}/settlement`, "ทริปป่วน", TAGLINE],
  ])("%s", (_case, returnTo, title, description) => {
    const { openGraph, twitter } = linkPreviewMetadata("th", returnTo);
    expect(openGraph).toMatchObject({ title, description });
    expect(twitter).toMatchObject({ card: "summary_large_image", title, description, images: [IMAGE] });
  });

  it("the same picture, site name and address for every link: the origin only, never the path", () => {
    expect(linkPreviewMetadata("th", `/join/${TOKEN}`).openGraph).toEqual({
      title: "มีคนชวนคุณเข้าทริป",
      description: "เปิดด้วย LINE เพื่อดูทริปและกดเข้าร่วม",
      url: `${ORIGIN}/`,
      siteName: "ทริปป่วน",
      type: "website",
      locale: "th_TH",
      images: [{ url: IMAGE, width: 2400, height: 1260, alt: "ทริปป่วน เรื่องเงินในทริป เราช่วยจดให้" }],
    });
  });

  it.each([`/join/${TOKEN}`, `/trips/${TRIP}/collections/c1/pay?x=${TOKEN}`, `/trips/${TRIP}/settlement#${TOKEN}`, `/${TOKEN}/${TRIP}`])(
    "no part of returnTo reaches a tag: %s",
    (returnTo) => {
      const tags = JSON.stringify(linkPreviewMetadata("th", returnTo));
      expect(tags).not.toContain(TOKEN);
      expect(tags).not.toContain(TRIP);
      expect(tags).not.toContain("c1");
    },
  );

  it("English for a reader who picked it (SUC-30)", () => {
    expect(linkPreviewMetadata("en", `/join/${TOKEN}`).openGraph).toMatchObject({
      title: "You're invited to a trip",
      description: "Open with LINE to see the trip and join",
      siteName: "Trip Puan",
      locale: "en_US",
    });
    expect(linkPreviewMetadata("en", `/trips/${TRIP}/collections/c1`).openGraph).toMatchObject({
      title: "Trip collection",
      description: "Open in Trip Puan to see what you owe",
    });
    expect(linkPreviewMetadata("en", `/trips/${TRIP}/settlement`).openGraph).toMatchObject({
      title: "Trip settle-up",
      description: "Open in Trip Puan to see who to pay",
    });
    expect(linkPreviewMetadata("en", `/trips/${TRIP}`).openGraph).toMatchObject({ title: "Open the trip in Trip Puan" });
  });
});
