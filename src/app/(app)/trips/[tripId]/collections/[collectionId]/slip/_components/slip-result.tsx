// Layout pieces shared by SlipSender (client) and SlipStatus (server). No directive and no hooks, so
// both sides can render them. ui-v1 `.res`, `.glyph` and `.kvs`.
import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { Icon } from "@/components/tp/icon";
import { cn } from "@/lib/utils";

export type SlipGlyphProps = {
  icon?: LucideIcon;
  /** line: a square tile. dash: a dashed round tile (waiting). solid: an ink square (done). */
  ring?: "line" | "dash" | "solid";
  /** err puts the disc in tomato (rejected, unreadable, used). */
  tone?: "sun" | "err";
  /** A spinner in place of the shapes (sending). */
  spin?: boolean;
};

/** A disc and a square, so result states mix shapes too. Decorative: the heading says what happened. */
export function SlipGlyph({ icon, ring = "line", tone = "sun", spin = false }: SlipGlyphProps) {
  if (spin) {
    return (
      <span aria-hidden="true" className="grid size-24 place-items-center">
        <span className="size-14 animate-spin rounded-full border-[5px] border-current border-r-transparent" />
      </span>
    );
  }
  const dash = ring === "dash";
  return (
    <span aria-hidden="true" className="relative block h-[100px] w-28">
      <i
        className={cn(
          "absolute right-1",
          dash ? "top-1.5 size-11" : "top-0 size-[60px] rounded-full",
          tone === "err" ? "bg-tomato" : "bg-sun",
        )}
      />
      <b
        className={cn(
          "absolute bottom-0 left-2.5 grid size-[76px] place-items-center",
          dash ? "rounded-full border-[2.5px] border-dashed border-ink bg-surface" : "border-2 border-ink",
          ring === "solid" ? "bg-ink text-surface" : !dash && "bg-surface",
        )}
      >
        {icon ? <Icon icon={icon} size={36} strokeWidth={2.5} /> : null}
      </b>
    </span>
  );
}

export type SlipResultProps = {
  /** A SlipGlyph, a Celebration, or a thumbnail. */
  visual: ReactNode;
  title: ReactNode;
  body?: ReactNode;
  /** Pills, a Reason, the details list. */
  children?: ReactNode;
  /** One primary (square) and at most one secondary (round), pinned to the bottom of the screen. */
  actions?: ReactNode;
  /** `status` announces the content as it changes (sending). */
  role?: "status";
  className?: string;
};

/**
 * One S10 outcome: what happened, in a heading, then the next step. The heading takes focus from
 * SlipSender when the outcome changes (tabIndex -1), so screen readers hear it.
 */
export function SlipResult({ visual, title, body, children, actions, role, className }: SlipResultProps) {
  return (
    <div className={cn("flex flex-1 flex-col", className)}>
      <div role={role} className="flex flex-col items-center gap-1.5 px-2 pt-7 text-center">
        {visual}
        <h2 tabIndex={-1} className="m-0 mt-2.5 text-[22px] leading-[1.3] font-bold outline-none [overflow-wrap:anywhere]">
          {title}
        </h2>
        {body ? <p className="m-0 max-w-[34ch] text-body text-ink-muted">{body}</p> : null}
      </div>
      {children}
      {actions ? <div className="mt-auto grid gap-3 pt-space-6">{actions}</div> : null}
    </div>
  );
}

/** Label and value rows under a 2px ink rule (ui-v1 `.kvs`). */
export function SlipDetails({ rows }: { rows: Array<{ label: string; value: ReactNode }> }) {
  return (
    <dl className="m-0 mt-5 border-t-2 border-ink">
      {rows.map((row) => (
        <div key={row.label} className="flex items-center justify-between gap-3 border-b border-line py-2.5 text-[15px] leading-[1.4] font-medium">
          <dt className="shrink-0 text-ink-muted">{row.label}</dt>
          <dd className="m-0 min-w-0 text-right [overflow-wrap:anywhere]">{row.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * A fixed base for resolving relative paths. It is the same on the server and in the browser (these
 * components render on the server, where there is no window), so the result never differs between
 * the two and hydration matches. `.invalid` is reserved and never resolves (RFC 2606).
 */
const BASE = "https://slip.invalid";
const BASE_ORIGIN = new URL(BASE).origin;

/**
 * The only image sources a Slip may use: the picked file's object URL (`blob:`), or a same-origin
 * path such as the authed `/api/trips/{tripId}/slips/{slipId}/image` route. The string is parsed
 * the way the browser will parse it (tabs, newlines and leading spaces removed), and the parsed
 * result is returned, never the input. Anything else (another host, `//host`, `javascript:`,
 * `data:`, an absolute URL, a bare relative path) is refused with null.
 */
export function safeSlipSrc(src: string): string | null {
  let url: URL;
  try {
    url = new URL(src, BASE);
  } catch {
    return null;
  }
  if (url.protocol === "blob:") return url.href;
  // Only a root-relative path lands on BASE_ORIGIN: an absolute URL to the base itself is refused.
  // Dot segments can normalise to "//host" ("/.//evil", "/a/..//evil"), which leaves the origin.
  if (url.origin === BASE_ORIGIN && src.startsWith("/") && !url.pathname.startsWith("//")) {
    return url.pathname + url.search;
  }
  return null;
}

/**
 * The Slip image itself: the picked file (an object URL) or the authed image route. A plain <img>,
 * because the route is private and no-store (next/image would cache it on our server). Renders
 * nothing when the source is not one safeSlipSrc allows.
 */
export function SlipThumb({ src, alt, size = "md" }: { src: string; alt: string; size?: "sm" | "md" }) {
  const safeSrc = safeSlipSrc(src);
  if (safeSrc === null) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- private, no-store image route (dev-lead)
    <img
      src={safeSrc}
      alt={alt}
      className={cn(
        "block h-auto border-2 border-ink bg-surface object-contain object-top",
        size === "sm" ? "max-h-24 w-14" : "max-h-[200px] w-[120px]",
      )}
    />
  );
}
