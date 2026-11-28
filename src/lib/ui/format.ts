import { SQFT_PER_SQM } from '../plan/geometry';
import { clock } from '../sg/solar';

/** Floor area the way it is quoted here: one decimal in m², whole sq ft beside it. */
export function sqm(area: number): string {
  return area.toFixed(1);
}

export function sqft(area: number): string {
  return String(Math.round(area * SQFT_PER_SQM));
}

/** "3:40 – 6:50 pm", or "11:20 am – 1:05 pm" when the span crosses noon. */
export function clockRange(from: number, to: number): string {
  const a = clock(from);
  const b = clock(to);
  const sameHalf = a.slice(-2) === b.slice(-2);
  return `${sameHalf ? a.slice(0, -3) : a} – ${b}`;
}

/** "a", "a and b", "a, b and c". */
export function joinList(items: string[]): string {
  if (items.length <= 1) return items[0] ?? '';
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

/** The names agents and floor plans use when a room is too small on screen for its full name. */
export function shortName(name: string): string {
  return name
    .replace(/^Master bedroom$/i, 'MBR')
    .replace(/^Bedroom (\d+)$/i, 'Bed $1')
    .replace(/^Master bath$/i, 'MBR bath')
    .replace(/^Household shelter$/i, 'Shelter')
    .replace(/^Service yard$/i, 'Yard');
}

export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

export const MONTHS_LONG = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December'
] as const;

/** Singapore's clocks: eight hours ahead of UTC all year, with no summer time. */
const SG_AHEAD_MS = 8 * 3_600_000;

/**
 * A day as Blk writes it, "21 Sep 2026", or "21 Sep" without the year: the
 * month always from MONTHS, the way a resale month is written ("Sep 2026"),
 * where a browser's own en-GB or en-SG dates say "Sept", and not every
 * browser alike. With `sg` the day is Singapore's, for a moment a Singapore
 * feed gives; else it is the device's own, as when it read a record.
 * Empty for a time that cannot be read.
 */
export function dayWords(at: number | string, { sg = false, year = true }: { sg?: boolean; year?: boolean } = {}): string {
  const ms = typeof at === 'number' ? at : Date.parse(at);
  if (!Number.isFinite(ms)) return '';
  const d = new Date(sg ? ms + SG_AHEAD_MS : ms);
  const day = sg ? d.getUTCDate() : d.getDate();
  const month = MONTHS[sg ? d.getUTCMonth() : d.getMonth()];
  return year ? `${day} ${month} ${sg ? d.getUTCFullYear() : d.getFullYear()}` : `${day} ${month}`;
}
