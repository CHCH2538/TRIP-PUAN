// @vitest-environment jsdom
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { getStrings } from ".";
import { StringsProvider, useText } from "./client";
import { poolLog as thPoolLog } from "./th/pool-log";
import { KEEP_TOGETHER_TERMS, keepCatalogueTogether, keepTogether } from "./keep-together";
import { en } from "./en";
import { th } from "./th";

/**
 * SUC-99: a Thai term such as กองกลาง (the Pool wallet) must never wrap as "กอง / กลาง", which reads as two
 * words. One list of terms, one function that puts U+2060 WORD JOINER at the spots the line breaker would
 * split them, and two places that apply it: what screens read (StringsProvider, setRequestLocale) and the LINE
 * client, which every card goes through (keepCardTermsTogether, tested in src/server/line/client.test.ts).
 * The catalogues stay as written.
 */

const WORD_JOINER = "\u2060";
const strip = (text: string) => text.replaceAll(WORD_JOINER, "");

afterEach(cleanup);

describe("keepTogether", () => {
  it("joins กองกลาง and changes nothing else", () => {
    const joined = keepTogether("จ่ายจากกองกลางแล้ว");
    expect(joined).toBe(`จ่ายจากกอง${WORD_JOINER}กลางแล้ว`);
    expect(strip(joined)).toBe("จ่ายจากกองกลางแล้ว");
  });

  it("joins every occurrence, and inside a longer term", () => {
    expect(keepTogether("กองกลาง · เงินกองกลางขาด")).toBe(`กอง${WORD_JOINER}กลาง · เงินกอง${WORD_JOINER}กลางขาด`);
  });

  it("is idempotent", () => {
    const once = keepTogether("บันทึกกองกลาง คนถือเงิน สำรองจ่าย");
    expect(keepTogether(once)).toBe(once);
  });

  it("leaves text without a term, and English, as it was", () => {
    expect(keepTogether("ยอดของฉัน")).toBe("ยอดของฉัน");
    expect(keepTogether("Pool wallet")).toBe("Pool wallet");
  });

  it("joins at word boundaries only, never inside a Thai letter cluster", () => {
    for (const term of KEEP_TOGETHER_TERMS) {
      const joined = keepTogether(term.join(""));
      const next = [...joined].filter((_, i, all) => all[i - 1] === WORD_JOINER);
      // A joiner never sits before a vowel or tone mark that belongs to the letter before it.
      for (const char of next) expect(char).not.toMatch(/[ัำ-ฺ็-๎]/);
      expect(strip(joined)).toBe(term.join(""));
    }
  });

  it("each term is written as the words the line breaker splits it into", () => {
    const words = new Intl.Segmenter("th", { granularity: "word" });
    for (const term of KEEP_TOGETHER_TERMS) {
      const whole = term.join("");
      expect([...words.segment(whole)].map((part) => part.segment), whole).toEqual([...term]);
    }
  });

  it("the Pool wallet is on the list", () => {
    expect(KEEP_TOGETHER_TERMS.map((term) => term.join(""))).toContain("กองกลาง");
  });
});

describe("the Thai catalogue", () => {
  it("keeps its words: joined, then stripped, is the catalogue as written", () => {
    expect(strip(JSON.stringify(keepCatalogueTogether(th)))).toBe(strip(JSON.stringify(th)));
  });

  it("leaves no protected term in the form that can split, in any string", () => {
    const seen: string[] = [];
    const walk = (value: unknown, path: string) => {
      if (typeof value === "string") {
        for (const term of KEEP_TOGETHER_TERMS) {
          if (keepTogether(value).includes(term.join(""))) seen.push(`${path}: ${term.join("")} not joined`);
        }
      } else if (value && typeof value === "object") {
        for (const [key, inner] of Object.entries(value)) walk(inner, `${path}.${key}`);
      }
    };
    walk(keepCatalogueTogether(th), "th");
    expect(seen).toEqual([]);
  });

  it("is the same object each time it is asked for (one deep copy per catalogue)", () => {
    expect(keepCatalogueTogether(th)).toBe(keepCatalogueTogether(th));
  });

  it("leaves English untouched", () => {
    expect(JSON.stringify(keepCatalogueTogether(en))).toBe(JSON.stringify(en));
  });
});

describe("the seams screens read", () => {
  const raw = getStrings("th").poolLog.title;

  function Title() {
    return <p data-testid="title">{useText("poolLog", thPoolLog).title}</p>;
  }

  it("StringsProvider hands client components the joined Thai text", () => {
    render(
      <StringsProvider locale="th">
        <Title />
      </StringsProvider>,
    );
    const text = screen.getByTestId("title").textContent;
    expect(text).toBe(keepTogether(raw));
    expect(text).toContain(`กอง${WORD_JOINER}กลาง`);
  });
});

describe("no way round the seam", () => {
  const SRC = resolve(__dirname, "..");
  const sourceFiles = (dir: string): string[] =>
    readdirSync(dir).flatMap((name) => {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) return sourceFiles(path);
      return /\.(ts|tsx)$/.test(name) ? [path] : [];
    });
  const files = sourceFiles(SRC);

  it("no source file outside the Thai catalogue holds a raw word joiner: write it as the escape", () => {
    const raw = files.filter((file) => !relative(SRC, file).startsWith("strings/th/")).filter((file) => readFileSync(file, "utf8").includes(WORD_JOINER)).map((file) => relative(SRC, file));
    expect(raw).toEqual([]);
  });

  it("no screen or card hard-codes a protected term: words come from the catalogue, which the seams join", () => {
    const terms = KEEP_TOGETHER_TERMS.map((term) => term.join(""));
    // src/app/dev/ is the design preview, drawn by hand with sample text; it is not a screen people use.
    const offenders = files
      .filter((file) => !/^(strings|app\/dev)\b/.test(relative(SRC, file)) && !/\.test\.tsx?$/.test(file))
      .flatMap((file) =>
        readFileSync(file, "utf8")
          .replace(/\/\*[\s\S]*?\*\//g, "")
          .split("\n")
          .filter((line) => !/^\s*\/\//.test(line) && terms.some((term) => line.includes(term)))
          .map((line) => `${relative(SRC, file)}: ${line.trim()}`),
      );
    expect(offenders).toEqual([]);
  });

  it("nothing that saves, compares, searches or shares text reads the joined catalogue", () => {
    // The data layer (names, categories, search) and the share-text builders read getRawRequestStrings().
    const readsJoined = files
      .filter((file) => /^server\/data\//.test(relative(SRC, file)) || /share-text\.ts$/.test(file))
      .filter((file) => !/\.test\.tsx?$/.test(file) && /\b(getRequestStrings|useStrings|useText)\(/.test(readFileSync(file, "utf8")))
      .map((file) => relative(SRC, file));
    expect(readsJoined).toEqual([]);
  });
});
