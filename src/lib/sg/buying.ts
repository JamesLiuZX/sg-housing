/**
 * The rules that decide, in Singapore, whether a person can buy a resale HDB
 * flat and on what terms, as the official pages state them: the lease against
 * the youngest buyer's age (CPF Board), the Proximity Housing Grant's 4 km
 * (CPF Board, HDB), the minimum occupation period (HDB), and the ethnic and
 * SPR quotas (HDB).
 *
 * Written by hand from each page on the day beside it, with every figure as
 * that page gave it, so a change of rule is a change of data here and nowhere
 * else. A page Blk could not read that day has `read: null`: it may be linked
 * for the reader, but nothing on screen rests on it, and it gets no source
 * line (sourceDate takes only a page that was read). Blk works out only dates,
 * ages and a straight-line distance; what follows from them is said in the
 * source's own terms, never as advice. The agencies decide, and their pages,
 * enquiries and calculators are linked.
 *
 * To update: read the page again, correct the figure or the sentence, and
 * set `read` (and `updated`, the page's own date) to the new day.
 */

/** A month of the calendar, 1 to 12 (the same shape as ui/sales.ts YearMonth). */
export interface YearMonth {
  year: number;
  month: number;
}

export interface Source {
  /** Who publishes it: "CPF Board", "HDB", "MyNiceHome (HDB)". */
  by: string;
  /** The page's own title. */
  title: string;
  url: string;
  /** The day Blk read the page and wrote what is here from it; null when it could not be read on `tried`. */
  read: string | null;
  /** The day Blk last tried, when it could not read it. */
  tried?: string;
  /** The page's own last-updated date, when it shows one. */
  updated?: string;
}

/** A page Blk read: the only kind a sentence on screen rests on, and the only kind with a source line. */
export type ReadSource = Source & { read: string };

/** The day the sources below were read. */
export const READ = '28 Nov 2026';

/**
 * HDB's www.hdb.gov.sg pages draw their text in the browser, and on this day
 * Blk's tools received the page and its title but none of its text: those
 * pages are linked for the reader, and nothing here rests on them alone.
 */
export const SOURCES = {
  cpfUse: {
    by: 'CPF Board',
    title: 'How much CPF savings you can use for your home purchase',
    url: 'https://www.cpf.gov.sg/member/infohub/educational-resources/how-much-cpf-savings-you-can-use-for-your-home-purchase',
    read: READ,
    updated: '26 May 2026'
  },
  cpf95: {
    by: 'CPF Board',
    title: 'How much CPF savings can I use to buy a property if its lease does not cover the youngest buyer to age 95?',
    url: 'https://www.cpf.gov.sg/service/article/how-much-cpf-savings-can-i-use-to-buy-a-property-if-its-lease-does-not-cover-the-youngest-buyer-to-age-95',
    read: READ,
    updated: '6 Jul 2026'
  },
  cpfCalculator: {
    by: 'CPF Board',
    title: 'CPF housing usage calculator',
    url: 'https://www.cpf.gov.sg/member/tools-and-services/calculators/cpf-housing-usage',
    read: READ
  },
  /**
   * Read on the day; the page carries no date. Its folded section "Details on
   * the HDB housing loan" says: "If the remaining lease of the flat does not
   * cover the youngest applicant to the age of 95 and above at the point of
   * flat application, the LTV limit will be pro-rated from 75%." That one
   * sentence is all Blk restates from the page (buyWords LOAN).
   */
  hdbLoan: {
    by: 'HDB',
    title: 'Housing Loan from HDB',
    url: 'https://www.hdb.gov.sg/buying-a-flat/flat-grant-and-loan-eligibility/housing-loan/housing-loan-from-hdb',
    read: READ
  },
  phg: {
    by: 'CPF Board',
    title: 'A guide to the Enhanced CPF Housing Grant and Proximity Housing Grant',
    url: 'https://www.cpf.gov.sg/member/infohub/educational-resources/a-guide-to-enhanced-cpf-housing-and-proximity-grant',
    read: READ,
    updated: '25 Mar 2026'
  },
  phgGuide: {
    by: 'MyNiceHome (HDB)',
    title: 'CPF Housing Grants for HDB Flat Buyers',
    url: 'https://www.mynicehome.gov.sg/get-started/hdb-grants-guide/',
    read: READ,
    updated: '23 Aug 2026'
  },
  phgFamilies: {
    by: 'HDB',
    title: 'Proximity Housing Grant for Families Buying Resale Flats',
    url: 'https://www.hdb.gov.sg/buying-a-flat/flat-grant-and-loan-eligibility/couples-and-families/proximity-housing-grant',
    read: null,
    tried: READ
  },
  phgSingles: {
    by: 'HDB',
    title: 'Proximity Housing Grant for Singles',
    url: 'https://www.hdb.gov.sg/buying-a-flat/flat-grant-and-loan-eligibility/singles/proximity-housing-grant',
    read: null,
    tried: READ
  },
  /** HDB's own enquiry for the grant's distance: linked and named by its title only, as Blk could not read what it asks or answers. */
  phgDistance: {
    by: 'HDB',
    title: 'Check Distance for Proximity Housing Grant',
    url: 'https://services2.hdb.gov.sg/webapp/BB292KM/BB292KM_ENQ.jsp',
    read: null,
    tried: READ
  },
  resaleTerms: {
    by: 'HDB',
    title: 'Terms and Conditions of Sale and Purchase of an HDB Resale Flat',
    url: 'https://www.hdb.gov.sg/-/media/managing-my-home/selling-a-flat/process-for-selling-a-flat/option-to-purchase/Resale-Terms--Conditions.pdf',
    read: READ,
    updated: '7 Sep 2026'
  },
  classes: {
    by: 'MyNiceHome (HDB)',
    title: 'HDB Flat Types and Classifications',
    url: 'https://www.mynicehome.gov.sg/hdb-how-to/buy-your-flat/what-are-standard-prime-and-plus-hdb-flats/',
    read: READ,
    updated: '4 Nov 2026'
  },
  afterBuying: {
    by: 'HDB',
    title: 'Conditions After Buying a Resale Flat',
    url: 'https://www.hdb.gov.sg/buying-a-flat/resale-flats/conditions-after-buying-a-resale-flat',
    read: null,
    tried: READ
  },
  eip: {
    by: 'HDB',
    title: 'EIP and SPR Quota',
    url: 'https://www.hdb.gov.sg/buying-a-flat/resale-flats/process-for-buying-a-resale-flat/resale-flat-planning/eip-and-spr-quota',
    read: null,
    tried: READ
  },
  /** HDB's own enquiry on the quotas: linked and named by its title only, as Blk could not read what it asks or answers. */
  eipCheck: {
    by: 'HDB',
    title: 'Enquiry on buyer’s eligibility under the Ethnic Integration Policy and SPR quota',
    url: 'https://services2.hdb.gov.sg/webapp/BB29ETHNIC/BB29STREET.jsp',
    read: null,
    tried: READ
  }
} as const satisfies Record<string, Source>;

/** Whether what a source says was read by Blk on the day it carries. */
export function checked(s: Source): s is ReadSource {
  return s.read !== null;
}

/** "updated 26 May · read 28 Nov 2026" (a year said once when both share it): for the source line of a page Blk read. */
export function sourceDate(s: ReadSource): string {
  if (!s.updated) return `read ${s.read}`;
  const year = / (\d{4})$/.exec(s.read)?.[1];
  const updated = year && s.updated.endsWith(` ${year}`) ? s.updated.slice(0, -5) : s.updated;
  return `updated ${updated} · read ${s.read}`;
}

// ── The lease against the youngest buyer's age ──────────────────────────────

/** CPF Board measures a lease against the youngest buyer's age at 95 (cpfUse, cpf95). */
export const COVER_AGE = 95;
/** CPF Board: a pro-rated amount of CPF can be used "if the property has a remaining lease of at least 20 years". */
export const CPF_LEAST_YEARS = 20;
/** The ages a buyer can be: an HDB buyer is an adult, and nobody buys at 100. Anything else is a slip. */
export const AGE_RANGE: readonly [number, number] = [16, 99];

/**
 * What CPF Board's pages say follows from the cover, in their terms:
 * - `price`: the lease lasts the youngest owner to 95, and CPF use is capped at
 *   the lower of the purchase price and the valuation (cpfUse);
 * - `pro-rated`: it does not, and CPF use is pro-rated (cpfUse, cpf95);
 * - `under-20`: fewer than 20 years are left, under the least CPF Board's pages
 *   describe any CPF use for (cpf95);
 * - `close`: within the year of 95 that a whole-year age cannot settle; CPF's
 *   calculator settles it.
 */
export type CpfCase = 'price' | 'pro-rated' | 'under-20' | 'close';

export interface Cover {
  /** The youngest buyer's age today, in whole years, as given. */
  age: number;
  /** Lease left today, months. */
  left: number;
  /** Their age in whole years when the lease ends: this, or a year more, by their birthday (and the lease's month, when not `exact`). */
  toAge: number;
  /** The lease lasts them to 95 whatever their birthday. */
  covers: boolean;
  case: CpfCase;
}

/** An age as typed: whole years within AGE_RANGE, else null. */
export function readAge(text: string): number | null {
  const t = text.trim();
  if (!/^\d{1,3}$/.test(t)) return null;
  const n = Number(t);
  return n >= AGE_RANGE[0] && n <= AGE_RANGE[1] ? n : null;
}

/**
 * The lease against a buyer's age. The age the youngest buyer will be when
 * the lease ends does not change with the day they buy (each year they wait,
 * they are a year older and the lease a year shorter), so it is worked out
 * from today. A whole-year age leaves up to a year unknown: someone 34 today
 * may be days from 35. `exact` is false when only the lease's start year is
 * known, which leaves another year either way.
 */
export function coverOf(leftMonths: number, age: number, exact = true): Cover {
  const left = Math.max(0, Math.round(leftMonths));
  const end = age + left / 12;
  // The person is somewhere in [age, age + 1) today, the lease end somewhere in [end - slack, end + slack].
  const slack = exact ? 0 : 1;
  const surely = end - slack >= COVER_AGE;
  const never = end + slack + 1 <= COVER_AGE;
  const years = Math.floor(left / 12);
  const kind: CpfCase = years < CPF_LEAST_YEARS ? 'under-20' : surely ? 'price' : never ? 'pro-rated' : 'close';
  return { age, left, toAge: Math.floor(end), covers: surely, case: kind };
}

// ── Near parents or children: the Proximity Housing Grant ───────────────────

/** "Within 4km of the resale flat you plan to buy" (CPF Board, phg). */
export const PHG_KM = 4;
/**
 * Blk measures between the two blocks' footprint centres; no page Blk read
 * says between which points the 4 km is measured. A footprint is up to about
 * 100 m long, so within 200 m of the line Blk does not say which side it is.
 */
export const PHG_CLOSE_KM = 0.2;

/** The grant, S$, as CPF Board's guide gives it (phg), and MyNiceHome's the same (phgGuide). */
export const PHG_AMOUNTS = Object.freeze({
  families: Object.freeze({ with: 30_000, near: 20_000 }),
  singles: Object.freeze({ with: 15_000, near: 10_000 })
});

export type Side = 'inside' | 'outside' | 'line';

/** Where a straight-line distance falls against the 4 km. */
export function phgSide(km: number): Side {
  if (Math.abs(km - PHG_KM) < PHG_CLOSE_KM) return 'line';
  return km < PHG_KM ? 'inside' : 'outside';
}

export interface Place {
  lat: number;
  lng: number;
}

/** The mean radius of the Earth, km: at Singapore's latitude the straight line comes out within metres over 4 km. */
const EARTH_KM = 6371.0088;

/** Great-circle distance between two points, km. */
export function straightKm(a: Place, b: Place): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** "3.2 km", "850 m": a distance as a sentence says it. */
export function kmWords(km: number): string {
  return km < 1 ? `${Math.round((km * 1000) / 10) * 10} m` : `${(Math.round(km * 10) / 10).toFixed(1)} km`;
}

/** A six-digit postal code from what was typed ("S270019", "270 019"), or null. */
export function readPostal(text: string): string | null {
  const t = text.replace(/[\s-]/g, '').replace(/^s/i, '');
  return /^\d{6}$/.test(t) ? t : null;
}

// ── The minimum occupation period ───────────────────────────────────────────

/** HDB's resale terms (resaleTerms): 5 years, for a flat bought from HDB and for a resale flat. MyNiceHome (classes): 5 for Standard flats. */
export const MOP_YEARS = 5;
/** MyNiceHome (classes): 10 years for Plus and Prime flats, Prime including PLH flats sold before the October 2024 sales exercise. */
export const MOP_LONG_YEARS = 10;

export interface FirstResales {
  /** The year HDB records the block as completed. */
  completed: number;
  /** The year its first owners' 5-year minimum occupation period could end: about when resales could begin. */
  from: number;
  /** The first resale month in the record ("2023-05"), or null when there is none yet. */
  first: string | null;
}

/**
 * For a block recent enough that its first owners' minimum occupation period
 * is close in time, about when its resales could begin and whether the record
 * already shows them; null for an older block, for which nothing needs saying,
 * and when the year it was completed is not known. Owners collect keys when a
 * block is completed or after, so `from` is an earliest, never a flat's own date.
 */
export function firstResales(completed: number | null, saleMonths: readonly string[], now: YearMonth): FirstResales | null {
  if (!completed || completed < 1960 || now.year - completed >= MOP_LONG_YEARS) return null;
  const first = saleMonths.filter((m) => /^\d{4}-\d{2}$/.test(m)).sort()[0] ?? null;
  return { completed, from: completed + MOP_YEARS, first };
}

// ── The ethnic and SPR quotas ───────────────────────────────────────────────

/**
 * This block as HDB writes it, set beside HDB's quota enquiry: its number and
 * its street as HDB spells it ("19", "GHIM MOH RD"). Blk could not read the
 * enquiry itself, so nothing says what it asks for.
 */
export function quotaDetails(blk: string, street: string): { blk: string; street: string } {
  return { blk: blk.trim().toUpperCase(), street: street.trim().toUpperCase().replace(/\s+/g, ' ') };
}

// ── The town ────────────────────────────────────────────────────────────────

/** The town's prices are the resales of the last 12 months, this one included. */
export const TOWN_MONTHS = 12;
/** HDB publishes median rents by quarter, about a month after each ends: ask for enough to reach the latest. */
export const RENT_QUARTERS = 5;

/** The `count` months to and including `now`, oldest first, as the resale records write them: "2025-12". */
export function monthsTo(now: YearMonth, count = TOWN_MONTHS): string[] {
  const out: string[] = [];
  const end = now.year * 12 + now.month - 1;
  for (let i = end - count + 1; i <= end; i++) out.push(`${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`);
  return out;
}

/** The `count` quarters to and including `now`'s, oldest first, as HDB's rent data writes them: "2026-Q3". */
export function quartersTo(now: YearMonth, count = RENT_QUARTERS): string[] {
  const out: string[] = [];
  const end = now.year * 4 + Math.floor((now.month - 1) / 3);
  for (let i = end - count + 1; i <= end; i++) out.push(`${Math.floor(i / 4)}-Q${(i % 4) + 1}`);
  return out;
}

const QUARTER_MONTHS = ['January to March', 'April to June', 'July to September', 'October to December'];

/** "2026-Q3" as a sentence says it: "July to September 2026". */
export function quarterWords(quarter: string): string {
  const m = /^(\d{4})-Q([1-4])$/.exec(quarter);
  return m ? `${QUARTER_MONTHS[Number(m[2]) - 1]} ${m[1]}` : quarter;
}
