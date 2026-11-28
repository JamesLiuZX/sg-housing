import type { BlockFacts, Resale, ResaleSummary } from '../data';
import { sqmText, storeyRange, storeyTag, typeWords } from './place';

/**
 * What Blk says about a block's resales: the sales of one flat type, the
 * storeys each was on, the spread of the last two years, the lease left, and
 * where an asking price sits against them. Plain functions of HDB's published
 * records, kept out of the components so the block stage and the Sales sheet
 * say the same thing the same way, and so they can be tested. Records only:
 * no valuation, no advice, no adjectives.
 */

/** A month of the calendar: 1 to 12. */
export interface YearMonth {
  year: number;
  month: number;
}

/** This month, by the device's clock. */
export function thisMonth(now = new Date()): YearMonth {
  return { year: now.getFullYear(), month: now.getMonth() + 1 };
}

/** "2026-09" as a count of months, so two months can be subtracted; NaN for anything else. */
export function monthIndex(month: string | YearMonth): number {
  if (typeof month !== 'string') return month.year * 12 + (month.month - 1);
  const m = /^(\d{4})-(\d{2})/.exec(month);
  return m ? Number(m[1]) * 12 + (Number(m[2]) - 1) : Number.NaN;
}

const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** "2026-09" to "September 2026". */
export function monthLong(month: string | YearMonth): string {
  const i = monthIndex(month);
  return Number.isFinite(i) ? `${MONTHS_LONG[i % 12]} ${Math.floor(i / 12)}` : String(month);
}

/** "S$448,000", as prices are written here. */
export function dollars(n: number): string {
  return `S$${String(Math.round(Math.abs(n))).replace(/\B(?=(\d{3})+(?!\d))/g, ',')}`;
}

/** The sales of one flat type, newest first; every sale when no type is given. Every sale since 2017, where the summary has them. */
export function typeSales(r: ResaleSummary | null, flatType: string | null | undefined): Resale[] {
  if (!r) return [];
  const all = r.sales ?? r.recent;
  return flatType ? all.filter((s) => s.flatType === flatType) : all;
}

/** Whether a sale's published storey range takes in this storey. */
export function onStorey(s: Resale, storey: number): boolean {
  const g = storeyRange(s.storeyRange);
  return !!g && storey >= g[0] && storey <= g[1];
}

/** The storey ranges these sales were on, each once, lowest first. */
export function soldBands(sales: readonly Resale[]): [number, number][] {
  const seen = new Map<string, [number, number]>();
  for (const s of sales) {
    const g = storeyRange(s.storeyRange);
    if (g) seen.set(`${g[0]}-${g[1]}`, g);
  }
  return [...seen.values()].sort((a, b) => a[0] - b[0]);
}

/** "#13 to #15", as a range of storeys is said. */
export function rangeWords(s: Resale): string {
  const g = storeyRange(s.storeyRange);
  return g ? `${storeyTag(g[0])} to ${storeyTag(g[1])}` : s.storeyRange.toLowerCase();
}

/** Price per square metre of floor area, whole dollars; null where the area is not recorded. */
export function perSqm(s: Resale): number | null {
  return s.floorArea > 0 ? Math.round(s.price / s.floorArea) : null;
}

/** The sales registered in the `months` months up to and including `now`'s month. */
export function lastMonths(sales: readonly Resale[], months: number, now: YearMonth): Resale[] {
  const end = monthIndex(now);
  return sales.filter((s) => {
    const i = monthIndex(s.month);
    return i <= end && i > end - months;
  });
}

export interface Spread {
  count: number;
  low: number;
  high: number;
  /** The middle price; for an even count, the mean of the middle two. */
  median: number;
}

/** Lowest, highest and middle price of some sales; null for none. */
export function spread(sales: readonly Resale[]): Spread | null {
  if (!sales.length) return null;
  const p = sales.map((s) => s.price).sort((a, b) => a - b);
  const mid = p.length >> 1;
  const median = p.length % 2 ? p[mid] : Math.round((p[mid - 1] + p[mid]) / 2);
  return { count: p.length, low: p[0], high: p[p.length - 1], median };
}

/**
 * Two floor areas are the same size of flat within this many square metres,
 * or 4 per cent of the larger, whichever is more: HDB records areas to the
 * square metre, and flats of one model differ by a metre or two.
 */
export const SAME_SIZE_SQM = 3;

export function sameSize(a: number, b: number): boolean {
  return a > 0 && b > 0 && Math.abs(a - b) <= Math.max(SAME_SIZE_SQM, 0.04 * Math.max(a, b));
}

/** The floor area these sales were most often of, m²; between equals, the latest sale's. Null when none records one. */
export function usualArea(sales: readonly Resale[]): number | null {
  const counts = new Map<number, number>();
  for (const s of sales) if (s.floorArea > 0) counts.set(s.floorArea, (counts.get(s.floorArea) ?? 0) + 1);
  let best: number | null = null;
  let most = 0;
  // Sales come newest first, so the first area to reach a count is the latest one with it.
  for (const s of sales) {
    const n = counts.get(s.floorArea) ?? 0;
    if (n > most) [best, most] = [s.floorArea, n];
  }
  return best;
}

/**
 * Where an asking price sits against the sales of its flat type, in one
 * exact sentence, like with like: against sales of the same type and the same
 * size (`area`, m², the flat's; else the size this type was most often sold
 * at), the latest on the chosen storeys, else the latest in the block. The
 * sentence names the size and storeys of the sale it compared with. A
 * comparison, never a verdict. `sales` is the type's sales, newest first.
 */
export function askingSentence(asking: number, sales: readonly Resale[], storey: number, flatType: string, area: number | null = null): string {
  const type = typeWords(flatType);
  if (!sales.length) return `No ${type} flat in this block has a resale on record since January 2017, so there is no sale to set ${dollars(asking)} against.`;
  const size = area && area > 0 ? area : usualArea(sales);
  const like = size ? sales.filter((s) => sameSize(s.floorArea, size)) : [...sales];
  const here = like.find((s) => onStorey(s, storey));
  const ref = here ?? like[0];
  if (!ref) return `No ${type} flat of about ${sqmText(size!)} in this block has a resale on record since January 2017, so there is no sale like it to set ${dollars(asking)} against.`;
  const d = Math.round(asking) - Math.round(ref.price);
  const how = d === 0 ? 'the same as' : `${dollars(d)} ${d > 0 ? 'above' : 'below'}`;
  const flat = ref.floorArea > 0 ? `a ${type} flat of ${sqmText(ref.floorArea)}` : `a ${type} flat`;
  const which = here ? `the last sale of ${flat} on these storeys` : `the last sale of ${flat} in this block, on ${rangeWords(ref)}`;
  return `${dollars(asking)} is ${how} ${which}, in ${monthLong(ref.month)}.`;
}

/** The fewest dollars an HDB flat has been priced at is far above this; anything under it is a slip, not a price. */
const LEAST_PRICE = 10_000;
const MOST_PRICE = 100_000_000;

/**
 * An asking price as typed or pasted: "448000", "448,000", "S$448,000",
 * "$448k", "1.18m". Whole dollars, or null for anything that is not a price.
 */
export function parsePrice(text: string): number | null {
  const t = text.trim().toLowerCase().replace(/^s?\$\s*/, '').replace(/[,\s]/g, '');
  const m = /^(\d+(?:\.\d+)?)(k|m|mil|million)?$/.exec(t);
  if (!m) return null;
  const scale = m[2] === 'k' ? 1e3 : m[2] ? 1e6 : 1;
  const n = Math.round(Number(m[1]) * scale);
  return Number.isFinite(n) && n >= LEAST_PRICE && n <= MOST_PRICE ? n : null;
}

/** "90 years 11 months", "61 years", "70": months, or null. */
export function leaseMonths(remaining: string): number | null {
  const t = remaining.trim().toLowerCase();
  const y = /(\d+)\s*year/.exec(t);
  const m = /(\d+)\s*month/.exec(t);
  if (y || m) return Number(y?.[1] ?? 0) * 12 + Number(m?.[1] ?? 0);
  return /^\d+$/.test(t) ? Number(t) * 12 : null;
}

export interface Lease {
  /** The year the 99-year lease began, as HDB records it. */
  start: number;
  /**
   * The month the lease ends, worked out from the remaining lease HDB
   * published with the latest sale; null when no sale carries one, and then
   * only the year is known (start + 99).
   */
  end: YearMonth | null;
  endYear: number;
  /** Whole months left from `now`, where the end month is known; else whole years, as months. */
  left: number;
  /** The sale the end month was read from. */
  from: Resale | null;
}

/** HDB sells its flats on 99-year leases. */
export const LEASE_YEARS = 99;

/**
 * What a lease is known by, as a shortlisted flat keeps it: the year it began,
 * and the month it ends ("2075-08") where a sale published the lease left.
 */
export interface LeaseKnown {
  start: number;
  end: string | null;
}

const isSummary = (r: ResaleSummary | LeaseKnown): r is ResaleSummary => 'sales' in r || 'recent' in r;

/**
 * The lease: when it began (HDB's records of the block's resales), when it
 * ends, and how long is left at `now`. The one way Blk counts a lease, for the
 * Sales sheet, the shortlist and the questions for the agent alike: from the
 * block's resale record, or from what a shortlisted flat kept of it. Null
 * where the records say nothing of it, as for a block with no resales: the
 * year a block was completed is not the year its lease began, so it is never
 * used in its place.
 */
export function leaseOf(r: ResaleSummary | LeaseKnown | null, now: YearMonth): Lease | null {
  if (!r) return null;
  if (!isSummary(r)) return r.start ? counted(r.start, r.end ? monthIndex(r.end) : Number.NaN, null, now) : null;
  if (!r.leaseStart) return null;
  const start = r.leaseStart;
  const from = typeSales(r, null).find((s) => s.leaseStart === start && leaseMonths(s.remainingLease) !== null) ?? null;
  return counted(start, from ? monthIndex(from.month) + leaseMonths(from.remainingLease)! : Number.NaN, from, now);
}

/** A lease from its start year and, where known, the month it ends (as a month count), counted at `now`. */
function counted(start: number, endI: number, from: Resale | null, now: YearMonth): Lease {
  if (Number.isFinite(endI)) {
    const end = { year: Math.floor(endI / 12), month: (endI % 12) + 1 };
    return { start, end, endYear: end.year, left: Math.max(0, endI - monthIndex(now)), from };
  }
  const endYear = start + LEASE_YEARS;
  return { start, end: null, endYear, left: Math.max(0, endYear - now.year) * 12, from: null };
}

/** What to keep of a lease so leaseOf can count it again on another day. */
export function leaseKnown(lease: Lease | null): LeaseKnown | null {
  return lease ? { start: lease.start, end: lease.end ? `${lease.end.year}-${String(lease.end.month).padStart(2, '0')}` : null } : null;
}

/** "August 2075", or "2075" where only the year is known. */
export function leaseEndWords(lease: Lease): string {
  return lease.end ? monthLong(lease.end) : String(lease.endYear);
}

/** "90 years 9 months", "61 years", "11 months". */
export function yearsMonths(months: number): string {
  const y = Math.floor(months / 12);
  const m = months % 12;
  const ys = y ? `${y} ${y === 1 ? 'year' : 'years'}` : '';
  const ms = m ? `${m} ${m === 1 ? 'month' : 'months'}` : '';
  return [ys, ms].filter(Boolean).join(' ') || '0 months';
}

/**
 * Clean values for a price axis from `low` to `high`: about `count` of them,
 * a step of 1, 2, 2.5 or 5 times a power of ten, spanning the range.
 */
export function niceTicks(low: number, high: number, count = 3): number[] {
  if (!(high > low)) {
    const step = Math.max(1, 10 ** Math.floor(Math.log10(Math.max(1, Math.abs(low)))) / 2);
    return [Math.floor(low / step) * step, Math.floor(low / step) * step + step];
  }
  const raw = (high - low) / Math.max(1, count);
  const p = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * p).find((s) => s >= raw) ?? 10 * p;
  const out: number[] = [];
  for (let v = Math.floor(low / step) * step; v < high + step - 1e-9; v += step) out.push(Math.round(v));
  return out;
}

/** Prices along an axis, one style for the whole axis: "$600K" below a million, "$0.8M" and "$1.2M" on an axis that reaches one. */
export function axisMoney(ticks: readonly number[]): string[] {
  const millions = ticks.some((t) => t >= 1e6);
  return ticks.map((t) => (millions ? `$${(t / 1e6).toFixed(t % 1e5 === 0 ? 1 : 2)}M` : `$${Math.round(t / 1e3)}K`));
}

/** The year a block was completed, for the lease sentence when it is all there is. */
export function completed(facts: BlockFacts | null): number | null {
  return facts && facts.yearCompleted > 0 ? facts.yearCompleted : null;
}
