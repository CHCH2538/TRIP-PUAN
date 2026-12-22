// THROWAWAY (UI walk branch, never merge). Finds things that should line up and don't, in one page.
export type Finding = { kind: string; sig: string; detail: string; at: string };

const round = (n: number) => Math.round(n * 10) / 10;

export function measure(doc: Document, blockId?: string): Finding[] {
  const win = doc.defaultView!;
  const out: Finding[] = [];
  const dialogs = [...doc.querySelectorAll<HTMLElement>("[role=dialog]")].filter((d) => d.getBoundingClientRect().height > 0);
  const scope: HTMLElement = dialogs.at(-1) ?? (blockId ? doc.getElementById(blockId) : null) ?? doc.querySelector("main") ?? doc.body;
  const css = (el: Element) => win.getComputedStyle(el);
  const memo = new Map<Element, boolean>();
  const visible = (el: Element): boolean => {
    const known = memo.get(el);
    if (known !== undefined) return known;
    const r = el.getBoundingClientRect();
    const c = css(el);
    const ok = r.width > 1.5 && r.height > 1.5 && c.visibility !== "hidden" && c.opacity !== "0" && c.display !== "none" && !(c.position === "absolute" && c.clipPath !== "none" && r.width < 3);
    memo.set(el, ok);
    return ok;
  };
  const text = (el: Element) => (el.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 38);
  const cls = (el: Element) => `${el.tagName.toLowerCase()}.${(el.getAttribute("class") ?? "").split(/\s+/).slice(0, 5).join(".")}`;
  const stateOf = (el: Element): string => {
    if (!blockId || dialogs.length) return "";
    let label = "";
    for (const p of scope.querySelectorAll("p[lang=en], [data-shot] > p")) {
      if (p.compareDocumentPosition(el) & win.Node.DOCUMENT_POSITION_FOLLOWING) label = text(p);
      else break;
    }
    return label;
  };
  const add = (kind: string, el: Element, detail: string, sig = `${cls(el.parentElement ?? el)} > ${cls(el)}`) =>
    out.push({ kind, sig, detail, at: `${stateOf(el)}${stateOf(el) ? " / " : ""}"${text(el)}"` });

  const flowKids = (el: Element) => [...el.children].filter((k) => visible(k) && !["absolute", "fixed"].includes(css(k).position));
  const hasBorder = (el: Element) => {
    const c = css(el);
    return [c.borderTopWidth, c.borderBottomWidth, c.borderLeftWidth, c.borderRightWidth].every((w) => parseFloat(w) >= 1.5) && c.borderTopStyle !== "none";
  };
  const isBox = (el: Element) => visible(el) && el.getBoundingClientRect().height >= 30 && (hasBorder(el) || el.matches("button,a[class*=bg-],[role=radio],[role=checkbox]"));
  const firstBox = (el: Element): Element | null => {
    if (isBox(el)) return el;
    for (const k of el.querySelectorAll("*")) if (isBox(k)) return k;
    return null;
  };
  /** Rects of an element's own text, line by line. */
  const textRects = (el: Element): DOMRect[] => {
    const rects: DOMRect[] = [];
    const walker = doc.createTreeWalker(el, win.NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode;
      if (!node.textContent?.trim() || !node.parentElement || !visible(node.parentElement)) continue;
      const range = doc.createRange();
      range.selectNodeContents(node);
      rects.push(...[...range.getClientRects()].filter((r) => r.width > 1 && r.height > 1));
    }
    return rects;
  };
  const lines = (el: Element) => {
    const tops: number[] = [];
    for (const r of textRects(el)) if (!tops.some((t) => Math.abs(t - (r.top + r.height / 2)) < r.height * 0.6)) tops.push(r.top + r.height / 2);
    return tops.length;
  };

  const all = [scope, ...scope.querySelectorAll<HTMLElement>("*")].filter((el) => !(el instanceof win.SVGElement) && visible(el));

  for (const el of all) {
    const c = css(el);
    const flexRow = c.display.includes("flex") && !c.flexDirection.startsWith("column");
    const grid = c.display.includes("grid");
    if (flexRow || grid) {
      const kids = flowKids(el);
      // Children side by side, row by row.
      const rows: Element[][] = [];
      for (const k of kids) {
        const r = k.getBoundingClientRect();
        const row = rows.find((g) => g.every((o) => { const p = o.getBoundingClientRect(); return Math.min(p.bottom, r.bottom) - Math.max(p.top, r.top) > Math.min(p.height, r.height) * 0.4 && (p.right <= r.left + 1 || r.right <= p.left + 1); }));
        if (row) row.push(k);
        else rows.push([k]);
      }
      for (const row of rows.filter((g) => g.length > 1)) {
        // 1. Boxes in one row with different tops or heights.
        const boxes = row.map(firstBox);
        const rects = boxes.map((b) => b?.getBoundingClientRect());
        for (let i = 1; i < row.length; i++) {
          const [a, b] = [rects[i - 1], rects[i]];
          if (!a || !b) continue;
          const peers = Math.min(a.width, b.width) / Math.max(a.width, b.width) > 0.45 && Math.min(a.height, b.height) / Math.max(a.height, b.height) > 0.5;
          const [dt, dh, db] = [Math.abs(a.top - b.top), Math.abs(a.height - b.height), Math.abs(a.bottom - b.bottom)];
          if (peers && (dt > 0.9 || dh > 0.9)) add("row-boxes", el, `top ${round(a.top)} vs ${round(b.top)}, height ${round(a.height)} vs ${round(b.height)}, bottom off ${round(db)} [${text(boxes[i - 1]!)} | ${text(boxes[i]!)}]`, `${cls(el)} :: ${cls(boxes[i - 1]!)} | ${cls(boxes[i]!)}`);
        }
        // 2. Labels or button words that wrap to different line counts.
        const counts = row.map((k) => { const label = k.matches("label,button,a,[role=radio]") ? k : k.querySelector("label"); return label ? lines(label) : 0; });
        const some = counts.filter(Boolean);
        if (some.length > 1 && Math.max(...some) !== Math.min(...some)) add("uneven-wrap", el, `lines ${counts.join("/")} [${row.map(text).join(" | ")}]`, cls(el));
        // 3. Texts on one line of the row whose middles are apart (not centred or baseline aligned).
        const single = row.filter((k) => lines(k) === 1 && !firstBox(k));
        const mids = single.map((k) => { const r = textRects(k)[0]!; return r.top + r.height / 2; });
        const spread = mids.length > 1 ? Math.max(...mids) - Math.min(...mids) : 0;
        if (spread > 2.5 && spread < 30 && !c.alignItems.includes("baseline")) add("row-text", el, `middles ${round(spread)} apart, align ${c.alignItems} [${single.map(text).join(" | ")}]`, cls(el));
        // 4. An icon off its text's first line (when the row starts at the top), or off a single line.
        const svg = row.find((k) => k.tagName.toLowerCase() === "svg" || (k.children.length === 1 && k.firstElementChild?.tagName.toLowerCase() === "svg" && !k.textContent?.trim()));
        const words = row.find((k) => k !== svg && textRects(k).length > 0);
        if (svg && words) {
          const s = svg.getBoundingClientRect();
          const first = textRects(words)[0]!;
          const one = lines(words) === 1;
          const off = s.top + s.height / 2 - (first.top + first.height / 2);
          if ((one || !["center"].includes(c.alignItems)) && Math.abs(off) > 2.5) add("icon-off", el, `icon middle ${round(off)} from ${one ? "the line" : "first line"}, align ${c.alignItems}`, cls(el));
        }
      }
      // 5. Peers in a stack with uneven gaps.
      if (rows.length > 2) {
        const bounds = rows.map((g) => { const rs = g.map((k) => k.getBoundingClientRect()); return { top: Math.min(...rs.map((r) => r.top)), bottom: Math.max(...rs.map((r) => r.bottom)), sig: g[0]!.getAttribute("class") }; });
        if (bounds.every((b) => b.sig === bounds[0]!.sig)) {
          const gaps = bounds.slice(1).map((b, i) => b.top - bounds[i]!.bottom);
          if (Math.max(...gaps) - Math.min(...gaps) > 1.5) add("uneven-gaps", el, gaps.map(round).join(", "), cls(el));
        }
      }
    }
    // 6. A label nearer to what is above it than to its own box, or squeezed.
    if (el.matches("label, .text-label, legend") && el.nextElementSibling && visible(el.nextElementSibling)) {
      const r = el.getBoundingClientRect();
      const below = el.nextElementSibling.getBoundingClientRect().top - r.bottom;
      let above = -Infinity;
      for (const o of all) {
        if (o === el || o.contains(el) || el.contains(o) || o.children.length > 0 || !o.textContent?.trim()) {
          if (!(o !== el && !o.contains(el) && !el.contains(o) && isBox(o))) continue;
        }
        const p = o.getBoundingClientRect();
        if (p.bottom <= r.top + 6 && p.right > r.left + 4 && p.left < r.right - 4 && p.bottom > above) above = p.bottom;
      }
      const gap = r.top - above;
      if (above > -Infinity && gap < 11.5) add("tight-label", el, `${round(gap)}px above the label, ${round(below)}px under it`);
    }
    // 7. Text past its box, or cut off.
    const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent?.trim());
    if (own) {
      const rs = textRects(el);
      const right = Math.max(...rs.map((r) => r.right));
      const left = Math.min(...rs.map((r) => r.left));
      let box: Element | null = el;
      while (box && box !== scope && !(hasBorder(box) || css(box).overflowX !== "visible" || (css(box).backgroundColor !== "rgba(0, 0, 0, 0)" && box.matches("a,button,span,p,div")))) box = box.parentElement;
      const b = (box ?? scope).getBoundingClientRect();
      const scrolls = (() => { for (let p: Element | null = el; p && p !== scope; p = p.parentElement) if (["auto", "scroll"].includes(css(p).overflowX) && p.scrollWidth > p.clientWidth) return true; return false; })();
      if (!scrolls && (right > b.right - 1 || left < b.left - 1)) add("text-past-box", el, `text ${round(left)}..${round(right)}, box ${round(b.left)}..${round(b.right)}`);
      if (!scrolls && right > win.innerWidth - 6) add("text-at-edge", el, `text ends ${round(right)} of ${win.innerWidth}`);
      const ec = css(el);
      if (ec.overflowX !== "visible" && el.scrollWidth > el.clientWidth + 1) add("cut-off", el, `${el.scrollWidth} in ${el.clientWidth}`);
      if (ec.webkitLineClamp !== "none" && el.scrollHeight > el.clientHeight + 1) add("clamped", el, `${el.scrollHeight} in ${el.clientHeight}`);
    }
    // 8. Words in a pill or button on more than one line; content off the middle of it.
    const r = el.getBoundingClientRect();
    if (parseFloat(c.borderTopLeftRadius) >= r.height / 2 - 1 && r.width > r.height * 1.3 && el.textContent?.trim() && r.height < 90 && lines(el) > 1) add("pill-wrap", el, `${lines(el)} lines, ${round(r.width)}x${round(r.height)}`);
    if (el.matches("button,a") && (hasBorder(el) || c.backgroundColor !== "rgba(0, 0, 0, 0)") && r.height < 90) {
      const content = [...textRects(el), ...[...el.querySelectorAll("svg")].filter(visible).map((s) => s.getBoundingClientRect())];
      if (content.length && ["center"].includes(c.justifyContent)) {
        const [l, rr, t, bb] = [Math.min(...content.map((x) => x.left)), Math.max(...content.map((x) => x.right)), Math.min(...content.map((x) => x.top)), Math.max(...content.map((x) => x.bottom))];
        const dx = (l + rr) / 2 - (r.left + r.right) / 2;
        const dy = (t + bb) / 2 - (r.top + r.bottom) / 2;
        if (Math.abs(dx) > 2 || Math.abs(dy) > 2.5) add("button-off-centre", el, `x ${round(dx)}, y ${round(dy)}`);
      }
    }
    // 9. Bordered box: top and bottom padding far apart.
    if (hasBorder(el) && !el.matches("button,a,input,[role=radio],[role=checkbox]") && r.height > 70 && r.height < 600) {
      const inner = [...textRects(el), ...[...el.querySelectorAll("*")].filter((k) => isBox(k)).map((k) => k.getBoundingClientRect())];
      if (inner.length) {
        const top = Math.min(...inner.map((x) => x.top)) - r.top;
        const bottom = r.bottom - Math.max(...inner.map((x) => x.bottom));
        if (Math.abs(top - bottom) >= 8) add("box-padding", el, `top ${round(top)}, bottom ${round(bottom)}`);
      }
    }
    // 10. Controls that touch: under 6px between two buttons or boxes one above the other.
  }

  // 11. Left edges a few pixels off the column's own edge.
  const leftOf = (el: Element) => el.getBoundingClientRect().left;
  const column = all.filter((el) => el.matches("p,h1,h2,h3,label,ul,section,form,button,a") && el.getBoundingClientRect().width > 40);
  const tally = new Map<number, number>();
  for (const el of column) tally.set(Math.round(leftOf(el)), (tally.get(Math.round(leftOf(el))) ?? 0) + 1);
  const edge = [...tally].sort((a, b) => b[1] - a[1])[0]?.[0];
  if (edge !== undefined) for (const el of column) { const d = leftOf(el) - edge; if (Math.abs(d) > 0.9 && Math.abs(d) < 7.5) add("left-edge", el, `${round(d)}px from the column at ${edge}`); }

  // 12. Texts on top of each other.
  const leaves = all.filter((el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent?.trim()) && !["fixed", "absolute"].includes(css(el).position)).slice(0, 500);
  const boxesOf = leaves.map((el) => textRects(el));
  const inFixed = (el: Element) => { for (let p: Element | null = el; p && p !== scope; p = p.parentElement) if (["fixed", "sticky", "absolute"].includes(css(p).position)) return true; return false; };
  for (let i = 0; i < leaves.length; i++)
    for (let j = i + 1; j < Math.min(leaves.length, i + 25); j++) {
      if (leaves[i]!.contains(leaves[j]!) || leaves[j]!.contains(leaves[i]!) || inFixed(leaves[i]!) || inFixed(leaves[j]!)) continue;
      for (const a of boxesOf[i]!) for (const b of boxesOf[j]!) if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 3 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > Math.min(a.height, b.height) * 0.35) { add("texts-overlap", leaves[j]!, `with "${text(leaves[i]!)}"`); break; }
    }

  // 13. The page scrolls sideways.
  if (doc.documentElement.scrollWidth > win.innerWidth + 1) add("sideways-scroll", scope, `${doc.documentElement.scrollWidth} in ${win.innerWidth}`, "page");
  return out;
}
