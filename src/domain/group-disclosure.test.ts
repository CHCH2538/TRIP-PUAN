import { describe, expect, it } from "vitest";
import { OWING_MEMBERS_MIN_FOR_GROUP, groupCollectionName, groupLeaks, groupMayAnnounce } from "./group-disclosure";

describe("groupMayAnnounce", () => {
  it("is false with nobody or one Member owing: the news would be about that one Member", () => {
    expect(OWING_MEMBERS_MIN_FOR_GROUP).toBe(2);
    expect(groupMayAnnounce(0)).toBe(false);
    expect(groupMayAnnounce(1)).toBe(false);
  });

  it("is true from 2 Members owing", () => {
    expect(groupMayAnnounce(2)).toBe(true);
    expect(groupMayAnnounce(6)).toBe(true);
  });
});

describe("groupCollectionName (a Collection's typed name in a group, SUC-64)", () => {
  it("is the typed name when 2 or more Members owe", () => {
    expect(groupCollectionName("ค่าที่พัก", 2)).toBe("ค่าที่พัก");
    expect(groupCollectionName("ค่าที่พัก", 6)).toBe("ค่าที่พัก");
  });

  it("is null when one Member owes: a typed name could name them", () => {
    expect(groupCollectionName("ค่าห้องเดี่ยวของกาย", 1)).toBeNull();
    expect(groupCollectionName("ค่าห้องเดี่ยวของกาย", 0)).toBeNull();
  });

  it("is null when the Collection has no typed name", () => {
    expect(groupCollectionName(null, 3)).toBeNull();
  });
});

describe("groupLeaks (the strict rule, SUC-77)", () => {
  const card = (words: string) => ({ type: "flex", altText: words, contents: { type: "bubble", body: { contents: [{ type: "text", text: words }] } } });

  it("passes counts, dates and typed Trip and Collection names", () => {
    expect(groupLeaks(card("ทริปป่วน · ญี่ปุ่น · ค่าที่พัก · จ่ายแล้ว 4 จาก 6 คน · ภายใน 15 ม.ค. 2570"), ["กาย", "นุ่น"])).toEqual([]);
  });

  it("catches a ฿ sign, and a number with บาท, baht or THB, anywhere in the message", () => {
    expect(groupLeaks(card("กองกลางเหลือ ฿12,500"), [])).toHaveLength(2);
    expect(groupLeaks({ type: "text", text: "คนละ 1,000 บาท" }, [])).toHaveLength(1);
    expect(groupLeaks({ type: "text", text: "1000baht each" }, [])).toHaveLength(1);
    expect(groupLeaks({ type: "text", text: "total 250.50 THB" }, [])).toHaveLength(1);
    expect(groupLeaks({ action: { type: "uri", label: "จ่าย ฿500", uri: "https://example.test" } }, [])).toHaveLength(1);
  });

  it("catches a bare amount with thousands commas, with no ฿ or บาท beside it", () => {
    expect(groupLeaks({ type: "text", text: "เก็บ 10,000 ภายใน 15 ม.ค." }, [])).toEqual(["฿ figure in text: เก็บ 10,000 ภายใน 15 ม.ค."]);
    expect(groupLeaks({ type: "text", text: "รวม 1,250,000" }, [])).toHaveLength(1);
    // A count, a year and a date are not amounts.
    expect(groupLeaks({ type: "text", text: "จ่ายแล้ว 12 จาก 13 คน · 15 ม.ค. 2570" }, [])).toEqual([]);
  });

  it("catches a Member's name in the alt text, the body, a label or a quick reply", () => {
    expect(groupLeaks(card("ยังไม่จ่าย กาย"), ["กาย", "นุ่น"])).toHaveLength(2);
    expect(groupLeaks({ quickReply: { items: [{ action: { label: "รอนุ่นตรวจ" } }] } }, ["กาย", "นุ่น"])).toEqual([
      "Member name “นุ่น” in label: รอนุ่นตรวจ",
    ]);
  });

  it("catches a Member's name whose space became a no-break space, either way round (SUC-91)", () => {
    // The card code keeps a name on one line by swapping its spaces for U+00A0.
    expect(groupLeaks({ type: "text", text: "ส่งให้พี่\u00A0กายแล้ว" }, ["พี่ กาย"])).toEqual(["Member name “พี่ กาย” in text: ส่งให้พี่\u00A0กายแล้ว"]);
    expect(groupLeaks({ type: "text", text: "ส่งให้พี่ กายแล้ว" }, ["พี่\u00A0กาย"])).toHaveLength(1);
    expect(groupLeaks({ type: "text", text: "ทริป\u00A0ญี่ปุ่น · 4 จาก 6 คน" }, ["พี่ กาย"])).toEqual([]);
  });

  it("catches a Member's name cut short with “…”, as the card code clips a long label (SUC-91)", () => {
    expect(groupLeaks({ action: { label: "ส่งให้สมชาย ใจ…" } }, ["สมชาย ใจดีมาก"])).toEqual(["Member name “สมชาย ใจดีมาก” cut short in label: ส่งให้สมชาย ใจ…"]);
    // The cut drops a trailing space before the “…”, and may fall inside a no-break-space name.
    expect(groupLeaks({ type: "text", text: "รอสมชาย…ตรวจ" }, ["สมชาย ใจดีมาก"])).toHaveLength(1);
    expect(groupLeaks({ type: "text", text: "รอสมชาย\u00A0ใจ…" }, ["สมชาย ใจดีมาก"])).toHaveLength(1);
    expect(groupLeaks({ type: "text", text: "กา…" }, ["กาย"])).toHaveLength(1);
  });

  it("takes no “…” for a cut name without at least 2 characters of the name before it", () => {
    // One character is no name: "ก…" could end any word.
    expect(groupLeaks({ type: "text", text: "ยังไม่มาก…" }, ["กาย"])).toEqual([]);
    expect(groupLeaks({ type: "text", text: "กำลังส่ง… รอแป๊บ" }, ["กาย", "นุ่น"])).toEqual([]);
  });

  it("reads a list of messages, and never takes a link or button data for a name", () => {
    expect(groupLeaks([{ type: "text", text: "ok" }, { type: "text", text: "ของกาย" }], ["กาย"])).toHaveLength(1);
    expect(groupLeaks({ action: { type: "uri", label: "เปิดในแอป", uri: "https://liff.line.me/1-a/t/abc" } }, ["a", "abc"])).toEqual([]);
  });
});
