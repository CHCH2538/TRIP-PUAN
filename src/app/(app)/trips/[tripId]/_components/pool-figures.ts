import { formatBaht } from "@/domain/money";
import { formatDate } from "@/domain/dates";
import { format, getStrings } from "@/strings";
import type { Locale } from "@/strings/locale";
import type { HomeBalance, HomePool, PhaseInfo } from "./types";

type Strings = ReturnType<typeof getStrings>["tripHome"];

const pct = (part: number, whole: number) => (whole > 0 ? (part / whole) * 100 : 0);

export type Figures = {
  label: string;
  satang: number;
  sub?: string;
  plus?: boolean;
  value?: string;
  progress?: { value: number; label: string };
};

/** Adds "ขาด ฿x" to the line under the Pool wallet while there is a Shortfall (pre-trip and Trip phase alike). */
function withShortfall(sub: string, pool: HomePool, t: Strings): string {
  if (pool.shortfallSatang <= 0) return sub;
  return `${sub} · ${format(t.hero.shortfall, { amount: formatBaht(pool.shortfallSatang) })}`;
}

/** The Pool part of the hero: label, big number, progress and the line under it, by phase. */
export function poolFigures(info: PhaseInfo, pool: HomePool, balance: HomeBalance | null, t: Strings, heroUnsettled: string, locale: Locale, closedUnsettled = 0, emptySub = t.hero.noMoney): Figures {
  const b = formatBaht;
  if (info.phase === "closed") {
    return {
      label: format(t.hero.closed, { date: formatDate(info.closedOn, locale) }),
      satang: 0,
      value:
        closedUnsettled > 0
          ? format(heroUnsettled, { left: closedUnsettled })
          : format(t.hero.closedValue, { amount: b(0) }),
    };
  }
  if (info.phase === "settling" && balance) {
    const word = balance.satang > 0 ? t.hero.owed : balance.satang < 0 ? t.hero.owes : t.hero.even;
    return { label: t.hero.myBalance, satang: balance.satang, plus: true, sub: word };
  }
  if (info.phase === "pre-trip") {
    if (pool.targetSatang <= 0) return { label: t.hero.pool, satang: pool.walletSatang, sub: withShortfall(emptySub, pool, t) };
    const sub = withShortfall(format(t.hero.collected, { collected: b(pool.collectedSatang), target: b(pool.targetSatang) }), pool, t);
    return {
      label: t.hero.pool,
      satang: pool.walletSatang,
      sub,
      progress: { value: pct(pool.collectedSatang, pool.targetSatang), label: t.hero.progress.collected },
    };
  }
  // Trip phase, and Settling before a Balance exists: what is left, and how much was spent of what came in.
  if (pool.collectedSatang <= 0 && pool.spentSatang <= 0) {
    return { label: t.hero.poolLeft, satang: pool.walletSatang, sub: emptySub };
  }
  const sub = withShortfall(format(t.hero.spent, { spent: b(pool.spentSatang), collected: b(pool.collectedSatang) }), pool, t);
  return {
    label: t.hero.poolLeft,
    satang: pool.walletSatang,
    sub,
    progress: {
      value: pool.shortfallSatang > 0 ? 100 : pct(pool.spentSatang, pool.collectedSatang),
      label: t.hero.progress.spent,
    },
  };
}

/**
 * The same figures for the กองกลาง tab. My Balance and the Closed line belong to ของฉัน, so Settling and Closed
 * show what the Pool wallet has left and how much was spent, as the Trip phase does.
 */
export function poolTabFigures(info: PhaseInfo, pool: HomePool, t: Strings, locale: Locale, emptySub?: string): Figures {
  const shown: PhaseInfo = info.phase === "pre-trip" ? info : { phase: "trip", day: 0, days: 0 };
  // A Closed Trip has nothing left to collect: no "ขาด" line, whatever shortfall the Pool once had.
  const figuresPool = info.phase === "closed" ? { ...pool, shortfallSatang: 0 } : pool;
  return poolFigures(shown, figuresPool, null, t, "", locale, 0, emptySub);
}
