"use client";

import { useEffect, useRef, useState } from "react";
import type { Shot } from "./list";
import { measure } from "./measure";

// THROWAWAY (UI walk branch, never merge).
// ?v=<shot>&f=402:th:0,375:en:1&h=940&c=<css>@n||<css>  shows frames side by side (width:language:scroll page).
// ?m=0-60&w=375,402,440&l=th,en  measures those shots and prints what it found.

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function load(frame: HTMLIFrameElement, url: string): Promise<Document | null> {
  await new Promise<void>((resolve) => {
    const done = () => { frame.removeEventListener("load", done); resolve(); };
    frame.addEventListener("load", done);
    frame.src = url;
    setTimeout(done, 25_000);
  });
  const doc = frame.contentDocument;
  if (!doc) return null;
  // A phone's scrollbars take no width; this browser's do.
  const bars = doc.createElement("style");
  bars.textContent = "*{scrollbar-width:none!important}*::-webkit-scrollbar{display:none!important}";
  doc.head.append(bars);
  await Promise.race([doc.fonts.ready, wait(4000)]);
  // Streaming: a page still on its skeleton says so with aria-busy.
  for (let i = 0; i < 20 && doc.querySelector("[aria-busy=true]") && !url.includes("/states/"); i++) await wait(250);
  await wait(450);
  if (doc.querySelector("[role=dialog]")) await wait(700);
  return doc;
}

const withLang = (u: string, lang: string) => `${u}${u.includes("?") ? "&" : "?"}_l=${lang}`;

function only(doc: Document, block?: string) {
  if (!block) return;
  const style = doc.createElement("style");
  style.textContent = `main > *:not(#${block}){display:none!important}`;
  doc.head.append(style);
}

async function press(doc: Document, steps: string[]) {
  for (const step of steps) {
    const at = step.lastIndexOf("@");
    const css = at > 0 ? step.slice(0, at) : step;
    const n = at > 0 ? Number(step.slice(at + 1)) : 0;
    const el = [...doc.querySelectorAll<HTMLElement>(css)].filter((e) => e.getBoundingClientRect().height > 0)[n];
    el?.click();
    await wait(900);
  }
}

function scrollTo(doc: Document, page: number, height: number) {
  const dialog = [...doc.querySelectorAll<HTMLElement>("[role=dialog]")].at(-1);
  const inner = dialog && [...dialog.querySelectorAll<HTMLElement>("*")].find((e) => /auto|scroll/.test(doc.defaultView!.getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight + 4);
  if (inner) inner.scrollTop = page * (inner.clientHeight - 40);
  else doc.defaultView!.scrollTo(0, page * (height - 60));
}

export function Walk({ shots, errors, info }: { shots: Shot[]; errors: string[]; info: Record<string, string> }) {
  const [report, setReport] = useState("starting");
  const frames = useRef<HTMLDivElement>(null);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const q = new URLSearchParams(location.search);
    const host = frames.current!;
    const make = (width: number, height: number) => {
      const f = document.createElement("iframe");
      f.style.cssText = `width:${width}px;height:${height}px;border:0;outline:1px solid #bbb;flex:none`;
      host.append(f);
      return f;
    };

    const view = async (id: string) => {
      const shot = shots.find((s) => s.id === id);
      if (!shot) return setReport(`no shot ${id}`);
      const h = Number(q.get("h") ?? 940);
      const steps = q.get("c")?.split("||") ?? [];
      const specs = (q.get("f") ?? "402:th:0,375:th:0,402:en:0,375:en:0").split(",").map((x) => x.split(":"));
      const notes = await Promise.all(specs.map(async ([w, lang, page]) => {
        const f = make(Number(w), h);
        const doc = await load(f, withLang(shot.u, lang!));
        if (!doc) return "no doc";
        only(doc, shot.b);
        await press(doc, steps);
        scrollTo(doc, Number(page ?? 0), h);
        await wait(300);
        const body = doc.scrollingElement!;
        const find = q.get("s") ? measure(doc, shot.b).map((x) => `${x.kind} ${x.detail} ${x.at}`).join("\n") : "";
        return `${w}:${lang}:${page} total ${body.scrollHeight} at ${doc.defaultView!.location.pathname} ${find}`;
      }));
      setReport(`READY ${id} ${shot.u}\n${notes.join("\n")}`);
    };

    const run = async (range: string) => {
      const [from, to] = range.split("-").map(Number);
      const picked = q.get("only") ? shots.filter((s) => q.get("only")!.split(",").includes(s.id)) : shots.slice(from, to! + 1);
      const widths = (q.get("w") ?? "375,402,440").split(",").map(Number);
      const langs = (q.get("l") ?? "th,en").split(",");
      const found = new Map<string, { n: number; first: string; where: Set<string> }>();
      const notes: string[] = [];
      let done = 0;
      const jobs = picked.flatMap((shot) => langs.map((lang) => ({ shot, lang })));
      const keep = (doc: Document, shot: Shot, tag: string) => {
        for (const x of measure(doc, shot.b)) {
          const key = `${x.kind} | ${x.sig}`;
          const e = found.get(key) ?? { n: 0, first: `${x.detail} ${x.at}`, where: new Set<string>() };
          e.n++;
          e.where.add(`${shot.id}/${tag}`);
          found.set(key, e);
        }
      };
      const worker = async () => {
        const f = make(widths[0]!, 860);
        for (let job = jobs.shift(); job; job = jobs.shift()) {
          const { shot, lang } = job;
          try {
            f.style.width = `${widths[0]}px`;
            const doc = await load(f, withLang(shot.u, lang));
            if (!doc) { notes.push(`${shot.id}/${lang}: no page`); continue; }
            only(doc, shot.b);
            const landed = doc.defaultView!.location.pathname;
            const asked = new URL(shot.u, location.href).pathname;
            const heading = doc.querySelector("h1,[role=dialog] h2")?.textContent?.trim().slice(0, 40) ?? "?";
            notes.push(`${shot.id}/${lang}: ${landed === asked ? "" : `-> ${landed} `}${heading}${doc.querySelector("[role=dialog]") ? " [sheet]" : ""}`);
            for (const w of widths) { f.style.width = `${w}px`; await wait(160); keep(doc, shot, `${lang}${w}`); }
            if (shot.sheets) {
              f.style.width = `${widths[0]}px`;
              const scope = doc.getElementById(shot.b!);
              const count = scope?.querySelectorAll("button").length ?? 0;
              let sheets = 0;
              for (let i = 0; i < Math.min(count, 60); i++) {
                const b = doc.getElementById(shot.b!)?.querySelectorAll("button")[i];
                if (!b || b.disabled || b.type === "submit" || b.getAttribute("role") === "radio" || b.getAttribute("role") === "checkbox" || b.hasAttribute("aria-pressed") || doc.querySelector("[role=dialog]")) continue;
                b.click();
                await wait(120);
                if (!doc.querySelector("[role=dialog]")) continue;
                await wait(800);
                sheets++;
                for (const w of widths) { f.style.width = `${w}px`; await wait(160); keep(doc, shot, `sheet${i}-${lang}${w}`); }
                doc.activeElement?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
                doc.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
                for (let k = 0; k < 12 && doc.querySelector("[role=dialog]"); k++) await wait(150);
                if (doc.querySelector("[role=dialog]")) { const again = await load(f, withLang(shot.u, lang)); if (again) only(again, shot.b); break; }
              }
              if (sheets) notes.push(`${shot.id}/${lang}: ${sheets} sheets opened`);
            }
          } catch (error) {
            notes.push(`${shot.id}/${lang}: FAILED ${String(error).slice(0, 120)}`);
          }
          done++;
          setReport(`WORKING ${done} done, ${jobs.length} left`);
        }
        f.remove();
      };
      await Promise.all(Array.from({ length: Number(q.get("p") ?? 4) }, worker));
      const body = [...found].sort((a, b) => a[0].localeCompare(b[0])).map(([key, e]) => `${key}\n   x${e.n} e.g. ${e.first}\n   in ${[...e.where].slice(0, 14).join(" ")}${e.where.size > 14 ? ` +${e.where.size - 14}` : ""}`);
      setReport(`FINISHED ${picked.length} shots, ${found.size} kinds\n${q.get("quiet") ? "" : notes.join("\n")}\n====\n${body.join("\n")}`);
    };

    const H = 960;
    const pagesOf = (doc: Document) => {
      const dialog = [...doc.querySelectorAll<HTMLElement>("[role=dialog]")].at(-1);
      const inner = dialog && [...dialog.querySelectorAll<HTMLElement>("*")].find((e) => /auto|scroll/.test(doc.defaultView!.getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight + 24);
      const total = inner ? inner.scrollHeight : dialog ? 0 : doc.scrollingElement!.scrollHeight;
      const view = inner ? inner.clientHeight : H;
      return total > view + 24 ? 1 + Math.ceil((total - view) / (view - (inner ? 40 : 60))) : 1;
    };
    const planKey = (lang: string, w: number) => `plan:${lang}:${w}`;

    // ?plan=0-60&l=th&w=375  counts the screens of each page and keeps the list in this browser.
    const plan = async (spec: string) => {
      const [from, to] = spec.split("-").map(Number);
      const lang = q.get("l") ?? "th";
      const w = Number(q.get("w") ?? 375);
      const saved: Record<string, number> = JSON.parse(localStorage.getItem(planKey(lang, w)) ?? "{}");
      const jobs = shots.slice(from, to! + 1);
      const all = jobs.length;
      const odd: string[] = [];
      let done = 0;
      await Promise.all(Array.from({ length: Number(q.get("p") ?? 6) }, async () => {
        const f = make(w, H);
        for (let shot = jobs.shift(); shot; shot = jobs.shift()) {
          const doc = await load(f, withLang(shot.u, lang));
          if (!doc) odd.push(shot.id);
          else { only(doc, shot.b); await wait(60); saved[shot.id] = pagesOf(doc); }
          setReport(`PLANNING ${++done} of ${all}`);
        }
        f.remove();
      }));
      localStorage.setItem(planKey(lang, w), JSON.stringify(saved));
      setReport(`PLANNED ${Object.keys(saved).length} shots, ${Object.values(saved).reduce((x, y) => x + y, 0)} screens; not read: ${odd.join(" ") || "none"}`);
    };

    // ?row=3&l=th&w=375&per=5  one row of the kept list; ?tiles=id:0,id:1 names them.
    const row = async () => {
      const lang = q.get("l") ?? "th";
      const w = Number(q.get("w") ?? 375);
      const per = Number(q.get("per") ?? 5);
      const saved: Record<string, number> = JSON.parse(localStorage.getItem(planKey(lang, w)) ?? "{}");
      const skip = new RegExp(q.get("skip") ?? "^g-");
      const listed = shots.filter((s) => s.id in saved && !skip.test(s.id)).flatMap((s) => Array.from({ length: Math.min(saved[s.id]!, 6) }, (_, i) => [s.id, i] as const));
      const k = Number(q.get("row") ?? 0);
      const tiles = q.get("tiles") ? q.get("tiles")!.split(",").map((x) => [x.split(":")[0]!, Number(x.split(":")[1] ?? 0)] as const) : listed.slice(k * per, k * per + per);
      host.style.gap = "5px";
      await Promise.all(tiles.map(async ([id, page]) => {
        const shot = shots.find((s) => s.id === id)!;
        const box = document.createElement("div");
        box.style.cssText = `flex:none;width:${w}px;font:11px/18px monospace`;
        const f = document.createElement("iframe");
        f.style.cssText = `display:block;width:${w}px;height:${H}px;border:0;outline:1px solid #bbb`;
        box.append(f, `${id} ${lang} ${w} p${page}`);
        host.append(box);
        const doc = await load(f, withLang(shot.u, lang));
        if (!doc) return;
        only(doc, shot.b);
        await wait(60);
        scrollTo(doc, page, H);
      }));
      setReport(`READY row ${k} of ${Math.ceil(listed.length / per)}`);
    };

    if (q.get("plan")) void plan(q.get("plan")!);
    else if (q.get("row") || q.get("tiles")) void row();
    else if (q.get("v")) void view(q.get("v")!);
    else if (q.get("m") || q.get("only")) void run(q.get("m") ?? "0-0");
    else setReport(`READY list\n${errors.length ? `ERRORS\n${errors.join("\n")}\n` : "no seed errors\n"}${JSON.stringify(info)}\n${shots.map((s, i) => `${i} ${s.id} ${s.u}`).join("\n")}`);
  }, [shots, errors, info]);

  return (
    <div lang="en">
      <div ref={frames} style={{ display: "flex", gap: 12, alignItems: "flex-start" }} />
      <pre id="walk-report" style={{ whiteSpace: "pre-wrap", fontSize: 11 }}>{report}</pre>
    </div>
  );
}
