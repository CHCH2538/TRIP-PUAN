// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { SlipToReview } from "@/server/data/slip-review";
import { SlipCard } from "./slip-card";

// SUC-56 S14: a Slip the server will refuse to confirm shows one Warning, hides the confirm button
// and keeps "ไม่ผ่าน". Display only: confirmSlip stays the one permission rule.

afterEach(cleanup);

const slip = (overrides: Partial<SlipToReview> = {}): SlipToReview => ({
  slipId: "s1",
  memberName: "นุ่น",
  collection: { id: "c1", number: 1, name: null },
  owedSatang: 1_000_000,
  sentAt: "2026-12-03T07:32:00.000Z",
  imageSrc: "/api/trips/t1/slips/s1/image",
  isUnchecked: false,
  holderChanged: false,
  needsBankCheck: false,
  isForEarlierHolder: false,
  isFromRemovedMember: false,
  settlingBlocked: false,
  ...overrides,
});

const show = (s: SlipToReview) => render(<SlipCard slip={s} today="2026-12-03" confirmHref="/c" rejectHref="/r" canDecide />);
const text = () => document.body.textContent ?? "";
const confirmButton = () => screen.queryByRole("link", { name: "ได้รับเงินแล้ว" });
const rejectButton = () => screen.queryByRole("link", { name: "ไม่ผ่าน" });

const REMOVED = "คนส่งไม่ได้อยู่ในทริปแล้ว";
const SETTLING = "เริ่มเคลียร์เงินแล้ว";
const EARLIER = "ส่งถึงคนถือเงินคนก่อน";

describe("SlipCard blocked Slips (SUC-56)", () => {
  it("a normal Slip keeps both buttons and shows none of the blocking Warnings", () => {
    show(slip());
    expect(confirmButton()).not.toBeNull();
    expect(rejectButton()).not.toBeNull();
    for (const w of [REMOVED, SETTLING, EARLIER]) expect(text()).not.toContain(w);
  });

  it("sender left the Trip: Warning with its help, no confirm, reject kept", () => {
    show(slip({ memberName: "", isFromRemovedMember: true }));
    expect(text()).toContain(REMOVED);
    expect(text()).toContain("ยืนยันสลิปนี้ไม่ได้ กด “ไม่ผ่าน” เพื่อเคลียร์สลิปนี้");
    expect(confirmButton()).toBeNull();
    expect(rejectButton()).not.toBeNull();
  });

  it("Settlement started: Warning with its help, no confirm, reject kept", () => {
    show(slip({ settlingBlocked: true }));
    expect(text()).toContain(SETTLING);
    expect(text()).toContain("ยืนยันสลิปนี้ไม่ได้แล้ว กด “ไม่ผ่าน” แล้วให้โอนตามรายการในหน้าเคลียร์เงินแทน");
    expect(confirmButton()).toBeNull();
    expect(rejectButton()).not.toBeNull();
  });

  it("earlier holder still wins over the other two, and only one blocking Warning shows", () => {
    show(slip({ isForEarlierHolder: true, isFromRemovedMember: true, settlingBlocked: true }));
    expect(text()).toContain(EARLIER);
    expect(text()).not.toContain(REMOVED);
    expect(text()).not.toContain(SETTLING);
    expect(confirmButton()).toBeNull();
    expect(rejectButton()).not.toBeNull();
  });

  it("removed sender comes before settling", () => {
    show(slip({ memberName: "", isFromRemovedMember: true, settlingBlocked: true }));
    expect(text()).toContain(REMOVED);
    expect(text()).not.toContain(SETTLING);
  });

  it("never renders an empty name: image alt, title and no-Collection help use the removed-sender words", () => {
    show(slip({ memberName: "", isFromRemovedMember: true, collection: null, owedSatang: 0 }));
    expect(screen.getByRole("img", { name: "สลิปของคนที่ไม่ได้อยู่ในทริปแล้ว" })).toBeTruthy();
    expect(text()).toContain("คนที่ไม่ได้อยู่ในทริปแล้ว · ไม่ได้ระบุรอบเก็บเงิน");
  });
});

// SUC-75 item 4: the Money holder opens the Slip full screen to check it. The full-size picture is the
// same access-checked image route as the thumbnail (who may load it: the route's own test), never another URL.
describe("SlipCard: the Slip opens full screen (SUC-75)", () => {
  it("opens the Slip from the access-checked image route, and closes it again", async () => {
    show(slip());
    fireEvent.click(screen.getByRole("button", { name: "ดูสลิปเต็มจอ" }));
    const dialog = await screen.findByRole("dialog", { name: "รูปสลิป" });
    const image = dialog.querySelector("img");
    expect(image?.getAttribute("src")).toBe("/api/trips/t1/slips/s1/image");
    expect(image?.getAttribute("alt")).toBe("สลิปของนุ่น");
    fireEvent.click(screen.getByRole("button", { name: "ปิดรูปสลิป" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("offers no full screen, and no image, for a src outside the app (a signed or other-host URL)", () => {
    for (const imageSrc of ["https://cloud.example/v1/storage/buckets/slips/files/s1/view", "//evil.example/s1", "javascript:alert(1)"]) {
      const { unmount } = show(slip({ imageSrc }));
      expect(screen.queryByRole("button", { name: "ดูสลิปเต็มจอ" })).toBeNull();
      expect(document.querySelector("img")).toBeNull();
      unmount();
    }
  });
});
