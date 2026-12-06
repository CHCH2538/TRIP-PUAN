import { describe, expect, it } from "vitest";
import { locales } from "@/strings";
import { decisionToastText as toastText } from "./decision-toast";

const decisionToastText = (decision: Parameters<typeof toastText>[0]) => toastText(decision, locales.th.approvals);

describe("decisionToastText for a rejected Slip", () => {
  it("names the Member who gets the reason", () => {
    expect(decisionToastText({ status: "rejected", memberName: "กาย" })).toBe("ส่งเหตุผลให้กายแล้ว");
  });

  it("says the Slip is not counted when the sender left the Trip, with no doubled word", () => {
    expect(decisionToastText({ status: "rejected", memberName: "" })).toBe("ไม่ผ่านแล้ว สลิปนี้ไม่ถูกนับ");
  });
});
