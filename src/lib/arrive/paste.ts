import { findBlocks, readQuery, streetKey, type Address, type AddressBook } from '../data';

/**
 * Reading a listing someone has pasted: a link from the HDB Flat Portal,
 * PropertyGuru, 99.co, EdgeProp, Ohmyhome or SRX, or text copied from one or
 * forwarded on WhatsApp. Two pure steps, so every rule here is tested:
 *
 *   const listing = readListing(pasted);        // the facts, and the text the address must be in
 *   const place = placeListing(listing, book);  // that address among HDB's blocks (data/addresses.ts)
 *
 * What is read: the block and street ("Blk 525B Pasir Ris St 51", "19 Ghim
 * Moh Road"), a postal code, the storey ("#12-345", "storey 06", "11 to 15",
 * "more than 30", "high floor"), the flat type in HDB's resale words ("4-room",
 * "4A", "4NG", "5I", "EM", "Jumbo"; "3 bedroom" is not a flat type), the floor
 * area (m² or sq ft) and the asking price ("S$828,000", "828k", "$1.188M").
 * Anything that does not read cleanly is left out rather than guessed: the
 * person sees what was understood, and corrects it, before anything is used.
 *
 * A link is read only from what the link itself says: many portals put the
 * block and street in the address path. Blk never fetches the portal's page:
 * EdgeProp's and Ohmyhome's terms forbid automated collection, and the others
 * block it (docs/03-listing-test.md). The HDB Flat Portal's links carry only a
 * number, so for those the person is asked for the block and street.
 *
 * All of it runs on the device. Nothing pasted is kept or sent anywhere.
 */

export type Portal = 'hdb' | 'propertyguru' | '99co' | 'edgeprop' | 'ohmyhome' | 'srx';

/** The storey, as precisely as the listing gives it. */
export type Storey =
  /** From a unit number ("#12-345") or "storey 12", "12th floor". */
  | { kind: 'exact'; storey: number }
  /** "11 to 15", "storeys 06 - 10": HDB's portal and its resale records give storeys in bands like these. */
  | { kind: 'range'; from: number; to: number }
  /** "More than 30", "above 30": above storey `from`. */
  | { kind: 'above'; from: number }
  /** "High floor", "mid floor", "low floor", "top floor": a part of the block, by its own height. */
  | { kind: 'band'; band: 'low' | 'mid' | 'high' | 'top' };

export interface Link {
  portal: Portal | null;
  /** The site as people name it: "the HDB Flat Portal", "EdgeProp". */
  site: string;
  href: string;
  /** Whether the link's own address has words in it that could name a block. */
  addressed: boolean;
}

export interface Listing {
  /** The first link in what was pasted. */
  link: Link | null;
  /** A six-digit postal code, not yet checked against HDB's list. */
  postal: string | null;
  storey: Storey | null;
  /** In the resale data's words: "4 ROOM", "EXECUTIVE", "MULTI-GENERATION". */
  flatType: string | null;
  /** In the resale data's words: "Model A", "New Generation", "Improved", "Maisonette", "Adjoined flat". */
  model: string | null;
  /** The type as the listing put it, when that says more than type and model: "Jumbo". */
  typeSaid: string | null;
  /** Floor area, m²; converted when the listing gave square feet (`sqft`). */
  areaSqm: number | null;
  sqft: number | null;
  /** S$. */
  asking: number | null;
  /** What is left once the facts are taken out, in the pieces it came in: the address is in here, if anywhere. */
  pieces: string[];
}

/** The block a listing names, the street it names when it gives no block number, or neither. */
export type Place =
  | { kind: 'block'; address: Address; by: 'postal' | 'address' }
  | { kind: 'street'; street: string; blocks: readonly Address[] }
  | { kind: 'none' };

// ── Limits of what a fact can be ────────────────────────────────────────────

/** HDB flats run from about 30 m² (a studio) to about 300 m² (the largest jumbo flats). */
const SQM = [25, 300] as const;
const SQFT_PER_SQM = 10.7639;
/** HDB resale prices: none below S$100,000 for years, none near S$2 million yet. Wider, to be safe. */
const PRICE = [50_000, 3_000_000] as const;
/** The tallest HDB blocks have 50 storeys. */
const TOP_STOREY = 60;

const within = (v: number, [lo, hi]: readonly [number, number]) => v >= lo && v <= hi;

// ── Tidying ─────────────────────────────────────────────────────────────────

/**
 * Text as the patterns below read it: upper case, one kind of dash and
 * apostrophe, emoji and bullets turned into line breaks (in a forwarded
 * listing they start each fact), and WhatsApp's bold and italic markers gone.
 * NFKC turns "m²" into "m2", "㎡" into "m2" and wide digits into plain ones.
 */
function tidy(text: string): string {
  return text
    .normalize('NFKC')
    .replace(/[​-‍⁠﻿︎️]/g, '')
    .replace(/\p{Extended_Pictographic}/gu, '\n')
    .replace(/[•●▪◦‣∙·|¦]/g, '\n')
    .replace(/[‘’ʼ`´]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[‐‑‒–—−]/g, '-')
    .replace(/[*_~]/g, ' ')
    // Every run of white space as one space, or one line break where it held one: with long runs kept, the
    // patterns' optional separators could split a run in polynomially many ways, and one paste froze the page.
    .replace(/\s+/g, (w) => (w.includes('\n') ? '\n' : ' '))
    .toUpperCase();
}

/** Takes every match of `re` out of `s` (a global pattern), leaving a line break where each was, and returns the matches. */
function take(s: { text: string }, re: RegExp, keep: (m: RegExpExecArray) => boolean = () => true): RegExpExecArray[] {
  const found: RegExpExecArray[] = [];
  s.text = s.text.replace(re, (...args) => {
    const groups = args.slice(0, -2) as string[];
    const index = args[args.length - 2] as number;
    const m = Object.assign([...groups], { index, input: s.text }) as unknown as RegExpExecArray;
    if (!keep(m)) return groups[0];
    found.push(m);
    return '\n';
  });
  return found;
}

const num = (s: string) => Number(s.replace(/,/g, ''));

// ── Links ───────────────────────────────────────────────────────────────────

const SITES: [RegExp, Portal, string][] = [
  [/(^|\.)hdb\.gov\.sg$/, 'hdb', 'the HDB Flat Portal'],
  [/(^|\.)propertyguru\.com\.sg$/, 'propertyguru', 'PropertyGuru'],
  [/(^|\.)99\.co$/, '99co', '99.co'],
  [/(^|\.)edgeprop\.sg$/, 'edgeprop', 'EdgeProp'],
  [/(^|\.)ohmyhome\.com$/, 'ohmyhome', 'Ohmyhome'],
  [/(^|\.)srx\.com\.sg$/, 'srx', 'SRX']
];

/** Path words that are the site's own, never part of an address. */
const PATH_NOISE = new Set(['LISTING', 'LISTINGS', 'PROPERTY', 'PROPERTIES', 'SALE', 'SALES', 'RENT', 'RENTAL', 'BUY', 'SINGAPORE', 'EN', 'SG', 'EN-SG', 'HOME', 'HOMES', 'RESALE', 'DETAILS', 'DETAIL', 'PROJECT', 'PROJECTS', 'FOR', 'HDB', 'FLAT', 'FLATS', 'TYPE']);
const URL_IN_TEXT = /\b(?:https?:\/\/|www\.)[^\s<>"'()]+|\b(?:[a-z0-9-]+\.)+(?:com\.sg|com|sg|co)\/[^\s<>"'()]*/gi;

/**
 * The words of a link's path that might be an address or a flat type, one
 * piece per path segment, with the site's own words and listing ids left out:
 * ".../hdb/4ng-new-generation/225-serangoon-avenue-4/m_9000001" gives
 * "4NG NEW GENERATION" and "225 SERANGOON AVENUE 4".
 */
function pathPieces(url: URL): string[] {
  const out: string[] = [];
  for (const raw of url.pathname.split('/')) {
    let seg: string;
    try {
      seg = decodeURIComponent(raw);
    } catch {
      seg = raw;
    }
    const words = seg
      .toUpperCase()
      .replace(/\.(HTML?|PHP|ASPX?)$/, '')
      .split(/[-_+\s.,]+/)
      .filter(Boolean)
      // A listing's id: a long run of digits, or of letters and digits mixed (hex ids, short codes).
      .filter((w) => !/^\d{5,}$/.test(w) && !(/\d/.test(w) && /[A-Z]/.test(w) && w.length >= 6) && !/^M\d+$/.test(w));
    const kept = words.filter((w) => !PATH_NOISE.has(w));
    if (kept.length) out.push(words.join(' '));
  }
  return out;
}

function readLink(raw: string): { link: Link; pieces: string[] } | null {
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase();
  const site = SITES.find(([re]) => re.test(host));
  // The HDB Flat Portal's links are a listing number and nothing else.
  const pieces = site?.[1] === 'hdb' ? [] : pathPieces(url);
  const addressed = pieces.some((p) => /\d/.test(p) && /[A-Z]{3}/.test(p)) || pieces.some((p) => /\b(ST|STREET|AVE|AVENUE|RD|ROAD|DR|DRIVE|CRES|CRESCENT|LANE|WAY|WALK|LINK|CLOSE|CENTRAL|LOOP)\b/.test(p));
  return { link: { portal: site?.[1] ?? null, site: site?.[2] ?? host.replace(/^www\./, ''), href: url.href, addressed }, pieces };
}

// ── The asking price ────────────────────────────────────────────────────────

/** Words before a sum that make it something other than the price: a renovation's cost, cash over valuation, a grant. */
const NOT_PRICE_BEFORE = /(RENO(?:VATION|VATED)?|COV|CASH\s+OVER|OVER\s+VALUATION|VALUATION|VALUED|GRANTS?|LOAN|DEPOSIT|OPTION\s+FEE|SPENT|PSF|MONTHLY|INSTAL+MENTS?|SAVINGS?|SAVED?|COSTS?|ENHANCED|CPF|STAMP\s+DUTY|FEES?|COMMISSION)\s*(?:OF|AT|IS|ABOUT|AROUND|APPROX\.?|~|:|-)?\s*(?:S\s?\$|SGD|\$)?\s*$/;
/** Words after a sum that make it a rate, a distance or a cost. */
const NOT_PRICE_AFTER = /^\s*(?:PSF|P\.?S\.?F|PER\s+(?:SQ|SQUARE|MONTH|MTH)|\/\s*(?:SQ|MTH|MONTH|MO|PSF)|PM\b|MONTHLY|A\s+MONTH|COV|CASH\b|RENO|IN\s+RENO|TO\b|FROM\b|AWAY|WALK|HIGH\b|WIDE|LONG|CEILING|SQ|M2|SQM)/;
const ASKED = /(ASKING|PRICE|SELLING|SELL|OFFERS?|LISTED|FOR\s+SALE)\b[^\n]{0,16}$/;
const MONEY =
  /(S\s?\$|SGD\s?\$?|\$)\s?(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?)\s?(K|M|MIL|MILLION|MN)?(?![A-Z0-9])|(?<![\d,.$])(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s?(K|M|MIL|MILLION|MN)(?![A-Z0-9])|((?:ASKING|PRICE|SELLING|OFFER)(?:\s+(?:PRICE|AT|FOR|IS|OF))*\s*[:=-]?\s*)(\d{1,3}(?:,\d{3})+|\d{5,7})(?![\d,.])/g;

/** A sum of money as written: "828,000", "828" with "K", "1.188" with "M". */
function sum(digits: string, scale: string | undefined): number {
  const n = num(digits);
  const s = scale?.trim();
  return Math.round(s === 'K' ? n * 1e3 : s ? n * 1e6 : n);
}

/** The asking price in a piece of text, S$, or null. The one said to be the asking price wins; then the first. */
export function readPrice(text: string): number | null {
  return askingIn({ text: tidy(text) });
}

/** Every sum of money comes out of the text, so none is read as a block number; the likeliest asking price is kept. */
function askingIn(s: { text: string }): number | null {
  const before = s.text;
  let best: { value: number; score: number } | null = null;
  for (const m of take(s, MONEY)) {
    const value = m[2] ? sum(m[2], m[3]) : m[4] ? sum(m[4], m[5]) : sum(m[7], undefined);
    if (!within(value, PRICE)) continue;
    const prefix = before.slice(Math.max(0, m.index - 28), m.index);
    const suffix = before.slice(m.index + m[0].length, m.index + m[0].length + 18);
    if (NOT_PRICE_BEFORE.test(prefix) || NOT_PRICE_AFTER.test(suffix)) continue;
    const score = (m[6] || ASKED.test(prefix) ? 4 : 0) + (m[1] ? 2 : 0) + (m[3] || m[5] ? 1 : 0);
    if (!best || score > best.score) best = { value, score };
  }
  return best?.value ?? null;
}

// ── The floor area ──────────────────────────────────────────────────────────

const AREA_SQM = /(?<![\d.,])(\d{2,3}(?:\.\d{1,2})?)\s?(?:SQ\.?\s?M(?:ETRES?|ETERS?|TRS?)?|SQM|M2|SQUARE\s+M(?:ETRES?|ETERS?))(?![A-Z0-9])/g;
const AREA_SQFT = /(?<![\d.,])(\d{1,2},\d{3}|\d{3,4})\s?(?:SQ\.?\s?F(?:T|EET)\.?|SQFT|SF|FT2|SQUARE\s+F(?:EET|OOT))(?![A-Z0-9])/g;

function areaIn(s: { text: string }): { sqm: number; sqft: number | null } | null {
  const sqm = take(s, AREA_SQM, (m) => within(num(m[1]), SQM)).map((m) => num(m[1]));
  const sqft = take(s, AREA_SQFT, (m) => within(num(m[1]) / SQFT_PER_SQM, SQM)).map((m) => num(m[1]));
  if (sqm.length) return { sqm: sqm[0], sqft: null };
  if (sqft.length) return { sqm: Math.round((sqft[0] / SQFT_PER_SQM) * 10) / 10, sqft: sqft[0] };
  return null;
}

// ── The storey ──────────────────────────────────────────────────────────────

const STOREY_WORD = '(?:FLOORS?|FLRS?|STOREYS?|STORIES|STOREY|LEVELS?|LVLS?)';
const ORD = '(?:ST|ND|RD|TH)?';
const UNIT_NO = /(?:#\s?|UNIT\s+(?:NO\.?\s*)?:?\s*#?\s?)0?(\d{1,2})\s?-\s?\d{1,5}[A-Z]?(?![\d-])/g;
// One \s* between any two tokens, each optional token carrying its own: the same texts, and no way to split white space.
const RANGE_AFTER_WORD = new RegExp(`${STOREY_WORD}(?:\\s+(?:LEVEL|RANGE|BAND|NO\\.?))?\\s*(?:[:=(]\\s*)?(?:#\\s*)?0?(\\d{1,2})${ORD}\\s*(?:TO|-|~|AND)\\s*0?(\\d{1,2})${ORD}(?!\\d|[.,]\\d)`, 'g');
const RANGE_BEFORE_WORD = new RegExp(`(?<![\\d#-])0?(\\d{1,2})${ORD}\\s*(?:TO|-|~)\\s*0?(\\d{1,2})${ORD}\\s*${STOREY_WORD}\\b`, 'g');
const RANGE_BARE = /(?<![\d#\-$.,])\b0?(\d{1,2})\s+TO\s+0?(\d{1,2})\b(?!\s*(?:MINS?|MINUTES?|KM|M\b|YEARS?|YRS?|%|SQ|PM|AM|DAYS?|WEEKS?|MONTHS?|K\b|BED|ROOM|RM|PAX|PEOPLE|STOPS?|BUS))/g;
const EXACT_AFTER_WORD = new RegExp(
  `${STOREY_WORD}\\s*(?:NO\\.?\\s*)?(?:[:=]\\s*)?(?:#\\s*)?0?(\\d{1,2})(?![\\dA-Z]|[.,]\\d|\\s*(?:TO|-|~|AND)\\s*\\d|\\s*(?:SQ|M2|SQM|-?\\s*ROOMS?|RMS?|BED|BR))`,
  'g'
);
const EXACT_ORDINAL = new RegExp(`(?<![\\d.])0?(\\d{1,2})(?:ST|ND|RD|TH)\\s+${STOREY_WORD}\\b`, 'g');
const ABOVE = new RegExp(
  `(?:(${STOREY_WORD})[^\\d]{0,14})?(?:MORE\\s+THAN|ABOVE|OVER|HIGHER\\s+THAN|>)\\s*0?(\\d{1,2})${ORD}(\\s*${STOREY_WORD})?(?!\\s*(?:YEARS?|YRS?|MINS?|MINUTES?|%|SQ|K\\b|M\\b|DAYS?|UNITS?|FLATS?|\\$))|0?(\\d{1,2})${ORD}\\s*(?:\\+|AND\\s+ABOVE|&\\s*ABOVE|OR\\s+HIGHER)\\s*${STOREY_WORD}`,
  'g'
);
const BAND = new RegExp(`\\b(?:VERY\\s+|SUPER\\s+)?(HIGH|HIGHER|MID|MIDDLE|LOW|LOWER|TOP)\\s*-?\\s*${STOREY_WORD}\\b`, 'g');

const storeyOk = (n: number) => n >= 1 && n <= TOP_STOREY;

/** A storey range as HDB publishes them: threes from the first storey (1 to 3, 4 to 6) in its resale records, fives (1 to 5, 6 to 10) on its flat portal. */
export function hdbBand(from: number, to: number): boolean {
  return (to === from + 2 && from % 3 === 1) || (to === from + 4 && from % 5 === 1);
}

/** Every way of giving a storey, most precise first; the first kind found wins. */
function storeyIn(s: { text: string }): Storey | null {
  const found: Storey[] = [];
  for (const m of take(s, UNIT_NO, (m) => storeyOk(+m[1]))) found.push({ kind: 'exact', storey: +m[1] });
  const range = (m: RegExpExecArray) => storeyOk(+m[1]) && storeyOk(+m[2]) && +m[1] < +m[2];
  for (const re of [RANGE_AFTER_WORD, RANGE_BEFORE_WORD]) for (const m of take(s, re, range)) found.push({ kind: 'range', from: +m[1], to: +m[2] });
  // With no storey word beside it, "2 to 4" is as likely a viewing time or a count: only a range HDB publishes is read.
  for (const m of take(s, RANGE_BARE, (m) => range(m) && hdbBand(+m[1], +m[2]))) found.push({ kind: 'range', from: +m[1], to: +m[2] });
  for (const re of [EXACT_AFTER_WORD, EXACT_ORDINAL]) for (const m of take(s, re, (m) => storeyOk(+m[1]) && +m[1] > 0)) found.push({ kind: 'exact', storey: +m[1] });
  for (const m of take(s, ABOVE, (m) => (m[2] ? !!(m[1] || m[3]) && storeyOk(+m[2]) : storeyOk(+m[4])))) found.push({ kind: 'above', from: +(m[2] ?? m[4]) });
  for (const m of take(s, BAND)) {
    const w = m[1];
    found.push({ kind: 'band', band: w === 'TOP' ? 'top' : w.startsWith('HIGH') ? 'high' : w.startsWith('LOW') ? 'low' : 'mid' });
  }
  const rank = { exact: 0, range: 1, above: 2, band: 3 } as const;
  return found.sort((a, b) => rank[a.kind] - rank[b.kind])[0] ?? null;
}

/** The storey in a few words someone typed: "12", "#12-345", "11 to 15", "more than 30", "high floor". */
export function readStorey(text: string): Storey | null {
  const t = tidy(text).trim();
  const plain = /^0?(\d{1,2})$/.exec(t);
  if (plain && storeyOk(+plain[1])) return { kind: 'exact', storey: +plain[1] };
  const pair = /^0?(\d{1,2})\s*(?:TO|-|~)\s*0?(\d{1,2})$/.exec(t);
  if (pair && storeyOk(+pair[1]) && storeyOk(+pair[2]) && +pair[1] < +pair[2]) return { kind: 'range', from: +pair[1], to: +pair[2] };
  const bare = /^(?:MORE\s+THAN|ABOVE|OVER|>)\s*0?(\d{1,2})$/.exec(t);
  if (bare && storeyOk(+bare[1])) return { kind: 'above', from: +bare[1] };
  const band = /^(HIGH|MID|MIDDLE|LOW|TOP)$/.exec(t);
  if (band) return storeyIn({ text: `${band[1]} FLOOR` });
  return storeyIn({ text: t });
}

/**
 * The storey to start on in a block of `storeys`: the one given, the middle of
 * a range, or the middle of the part of the block a band names. Never below
 * `lowest` (storey 2 where the ground storey is the void deck).
 */
export function storeyFor(s: Storey, storeys: number, lowest = Math.min(2, storeys)): number {
  const clamp = (n: number) => Math.min(storeys, Math.max(lowest, Math.round(n)));
  switch (s.kind) {
    case 'exact':
      return clamp(s.storey);
    case 'range':
      return clamp((s.from + s.to) / 2);
    case 'above':
      return clamp((Math.min(s.from + 1, storeys) + storeys) / 2);
    case 'band': {
      if (s.band === 'top') return clamp(storeys);
      const third = (storeys - lowest + 1) / 3;
      const start = s.band === 'low' ? lowest : s.band === 'mid' ? lowest + third : lowest + 2 * third;
      return clamp(start + third / 2 - 0.5);
    }
  }
}

/** The storey as the understood facts say it: "#12", "storeys 11 to 15", "above storey 30", "high floor". */
export function storeyWords(s: Storey): string {
  switch (s.kind) {
    case 'exact':
      return `#${String(s.storey).padStart(2, '0')}`;
    case 'range':
      return `storeys ${s.from} to ${s.to}`;
    case 'above':
      return `above storey ${s.from}`;
    case 'band':
      return `${s.band} floor`;
  }
}

// ── The flat type ───────────────────────────────────────────────────────────

const NUMBER_WORDS: Record<string, string> = { ONE: '1', TWO: '2', THREE: '3', FOUR: '4', FIVE: '5' };
/** Agents' shorthand after the number of rooms: 4A, 4NG, 5I, 4S, 4PA. */
const SHORT_MODELS: Record<string, string> = { A: 'Model A', NG: 'New Generation', I: 'Improved', S: 'Simplified', PA: 'Premium Apartment' };
/** Model names as the resale data writes them, from the ways listings write them. */
const MODELS: [RegExp, string][] = [
  [/^MODEL\s?A\s?2$/, 'Model A2'],
  [/^MODEL\s?A$/, 'Model A'],
  [/^NEW\s?GEN(?:ERATION)?$/, 'New Generation'],
  [/^PREMIUM\s+APARTMENT\s+LOFT$/, 'Premium Apartment Loft'],
  [/^PREMIUM\s+APARTMENT$/, 'Premium Apartment'],
  [/^PREMIUM\s+MAISONETTE$/, 'Premium Maisonette'],
  [/^MAISONETTE$/, 'Maisonette'],
  [/^DBSS$/, 'DBSS'],
  [/^IMPROVED$/, 'Improved'],
  [/^SIMPLIFIED$/, 'Simplified'],
  [/^STANDARD$/, 'Standard'],
  [/^TERRACE$/, 'Terrace'],
  [/^ADJOINED(?:\s+FLAT)?$/, 'Adjoined flat'],
  [/^TYPE\s?S\s?1$/, 'Type S1'],
  [/^TYPE\s?S\s?2$/, 'Type S2']
];
const MODEL_WORDS = 'MODEL\\s?A\\s?2|MODEL\\s?A|NEW\\s?GEN(?:ERATION)?|PREMIUM\\s+APARTMENT(?:\\s+LOFT)?|PREMIUM\\s+MAISONETTE|MAISONETTE|DBSS|IMPROVED|SIMPLIFIED|STANDARD|TERRACE|ADJOINED(?:\\s+FLAT)?|TYPE\\s?S\\s?[12]';

function modelName(words: string): string | null {
  const w = words.trim().replace(/\s+/g, ' ');
  return MODELS.find(([re]) => re.test(w))?.[1] ?? null;
}

/** Words that may follow agents' shorthand ("3A HDB", "4NG New Generation") without it being a block number ("4A Eunos Cres"). */
const AFTER_SHORT = `(?=\\s*(?:$|\\n|[,.;:)@/]|HDB|FLAT|UNIT|MODEL|TYPE|RESALE|FOR\\b|CORNER|HIGH|MID|LOW|TOP|\\(|${MODEL_WORDS}))`;
const TYPES = new RegExp(
  [
    // 4-room, 4 room, 4rm, four-room; then a model if one follows.
    `(?<![\\d#])\\b([1-5]|ONE|TWO|THREE|FOUR|FIVE)\\s*-?\\s*(?:ROOMS?|RMS?|ROOMERS?)\\b(?:\\s*(?:FLAT|HDB|UNIT))?(?:\\s*[,(-]?\\s*(${MODEL_WORDS})\\b)?`,
    // Executive maisonette, executive apartment, exec.
    `\\b(EXEC(?:UTIVE)?)\\.?(?!\\s*CONDO)(?:\\s+(MAISONETTE|MAISO|APARTMENT|APT|FLAT))?\\b`,
    // EM, EA, jumbo, multi-generation.
    `\\b(EM|EA|JUMBO|MULTI\\s?-?\\s?GEN(?:ERATION)?|3\\s?GEN)\\b`,
    // Agents' shorthand: 3A, 4NG, 5I, 4S, 4PA, not after "Blk" or "#".
    `(?<!(?:BLK|BLOCK|BK|#|UNIT|NO)\\.?\\s*)(?<![\\d#-])\\b([2-5])\\s?(NG|PA|A|I|S)\\b${AFTER_SHORT}`
  ].join('|'),
  'g'
);
const BEDROOMS = /\b\d\s?\+?\s?\d?\s?-?\s?(?:BED(?:ROOM)?S?|BR|BDRS?|BATH(?:ROOM)?S?|BA|TOILETS?|WCS?)\b/g;

interface TypeRead {
  flatType: string;
  model: string | null;
  said: string | null;
}

function typeIn(s: { text: string }): TypeRead | null {
  let first: TypeRead | null = null;
  take(s, TYPES, (m) => {
    let t: TypeRead;
    if (m[1]) t = { flatType: `${NUMBER_WORDS[m[1]] ?? m[1]} ROOM`, model: m[2] ? modelName(m[2]) : null, said: null };
    else if (m[3]) t = { flatType: 'EXECUTIVE', model: m[4] ? (m[4].startsWith('MAISO') ? 'Maisonette' : 'Apartment') : null, said: null };
    else if (m[5] === 'EM') t = { flatType: 'EXECUTIVE', model: 'Maisonette', said: null };
    else if (m[5] === 'EA') t = { flatType: 'EXECUTIVE', model: 'Apartment', said: null };
    else if (m[5] === 'JUMBO') t = { flatType: 'EXECUTIVE', model: 'Adjoined flat', said: 'Jumbo' };
    else if (m[5]) t = { flatType: 'MULTI-GENERATION', model: null, said: null };
    else t = { flatType: `${m[6]} ROOM`, model: SHORT_MODELS[m[7]] ?? null, said: null };
    if (!first) first = t;
    else if (!first.model && t.model && t.flatType === first.flatType) first.model = t.model;
    return true;
  });
  // A model named on its own, after the type: "4-room, Model A".
  const f = first as TypeRead | null;
  if (f && !f.model) {
    const m = new RegExp(`\\b(${MODEL_WORDS})\\b`).exec(s.text);
    const model = m ? modelName(m[1]) : null;
    // Standard and Terrace are ordinary words too; they count only right after a type.
    if (model && model !== 'Standard' && model !== 'Terrace') f.model = model;
  }
  return f;
}

/** The flat type as a person reads it: "4-room Model A", "Executive maisonette", "Jumbo (two flats joined)". */
export function typeLabel(flatType: string, model?: string | null, said?: string | null): string {
  if (said === 'Jumbo') return 'Jumbo (two flats joined)';
  const n = /^(\d) ROOM$/.exec(flatType);
  if (n) return model ? `${n[1]}-room ${model}` : `${n[1]}-room`;
  if (flatType === 'EXECUTIVE') return model === 'Maisonette' ? 'Executive maisonette' : model === 'Apartment' ? 'Executive apartment' : model ? `Executive ${model}` : 'Executive';
  if (flatType === 'MULTI-GENERATION') return 'Multi-generation';
  return flatType.charAt(0) + flatType.slice(1).toLowerCase();
}

// ── Noise ───────────────────────────────────────────────────────────────────

/**
 * What a listing says that is none of the facts above and must not be read as
 * an address: phone numbers, CEA registration numbers, years, leases, times,
 * distances, percentages, dates.
 */
const NOISE: RegExp[] = [
  /(?:\+?65[\s-]?)?(?<!\d)[689]\d{3}[\s-]?\d{4}(?!\d)/g,
  /\b[RL]\d{6}[A-Z]\b/g,
  /\bCEA\b[^\n]{0,24}?\b(?:NO|REG|LICEN[CS]E)\b[.:\s]*[A-Z0-9-]*/g,
  /\b\d{1,3}\s*(?:YEARS?|YRS?)(?:\s*\d{1,2}\s*(?:MONTHS?|MTHS?))?\b/g,
  /\b\d{1,3}\s*(?:MINS?|MINUTES?|SECS?)\b(?:\s*(?:WALK|DRIVE|AWAY))?/g,
  /\b\d+(?:\.\d+)?\s*(?:KM|M)\b(?=\s*(?:TO|FROM|AWAY|WALK)\b)/g,
  /\b\d+(?:\.\d+)?\s*%/g,
  /\b\d{1,2}\s*[/.-]\s*\d{1,2}\s*[/.-]\s*\d{2,4}\b/g,
  /\b\d{1,2}\s+(?:JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|SEPT|OCT|NOV|DEC)[A-Z]*\.?\s+\d{2,4}\b/g,
  /\b(?:19|20)\d{2}\b/g,
  /\b\d{1,2}\s*(?:AM|PM)\b/g
];

// ── The whole listing ───────────────────────────────────────────────────────

/** Pieces of what is left, each a line or a part of one, for the address search to try one at a time. */
function piecesOf(text: string): string[] {
  return text
    .split(/\n|;|!|\?|\s-\s|\s@\s|@/)
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter((p) => /[A-Z]{2}/.test(p) || /\d{6}/.test(p));
}

/**
 * The facts in what someone pasted, and the pieces of text the address must
 * be in. Pure; never throws; reads at most the first 4,000 characters.
 */
export function readListing(input: string): Listing {
  const raw = input.slice(0, 4000);
  let link: Link | null = null;
  const linkPieces: string[] = [];
  const rest = raw.replace(URL_IN_TEXT, (u) => {
    const r = readLink(u.replace(/[.,;:!?]+$/, ''));
    if (r && !link) {
      link = r.link;
      linkPieces.push(...r.pieces);
    }
    return '\n';
  });

  // The link's words first: they are the portal's own, and short. Then the text.
  const s = { text: [...linkPieces.map((p) => `${p}\n`), tidy(rest)].join('\n') };
  const asking = askingIn(s);
  const area = areaIn(s);
  // "3 bedroom" says how many bedrooms, not the flat type; it comes out first so it is read as neither, nor as a storey.
  take(s, BEDROOMS);
  // The type before the storey, so "high floor 4-room" is not storey 4.
  const type = typeIn(s);
  const storey = storeyIn(s);
  for (const re of NOISE) take(s, re);
  // A postal code: six digits on their own, as written after "Singapore" or "S".
  const postal = /(?<![\d$,.])(?:S\s?\(?\s?)?(\d{6})(?![\d,.]|\s?(?:K|SQ|PSF))/.exec(s.text)?.[1] ?? null;

  return {
    link,
    postal,
    storey,
    flatType: type?.flatType ?? null,
    model: type?.model ?? null,
    typeSaid: type?.said ?? null,
    areaSqm: area?.sqm ?? null,
    sqft: area?.sqft ?? null,
    asking,
    pieces: piecesOf(s.text)
  };
}

/** Whether there is more here than an address: a link, or any fact a listing gives. */
export function isListing(l: Listing): boolean {
  return !!(l.link || l.storey || l.flatType || l.areaSqm || l.asking);
}

// ── The facts as the person confirms them ───────────────────────────────────

/** What a listing says about the flat, as shown to the person to correct before it is used. */
export interface ListedFlat {
  storey: Storey | null;
  flatType: string | null;
  model: string | null;
  typeSaid: string | null;
  areaSqm: number | null;
  sqft: number | null;
  asking: number | null;
}

export function listedOf(l: Listing): ListedFlat {
  return { storey: l.storey, flatType: l.flatType, model: l.model, typeSaid: l.typeSaid, areaSqm: l.areaSqm, sqft: l.sqft, asking: l.asking };
}

/** "828,000" with S$ before it, as a listing writes a price. */
export function askingWords(n: number): string {
  return `S$${String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',')}`;
}

/** The flat in one line: "4-room Model A · 93 m²"; an area given in square feet says so. Null when neither is known. */
export function flatWords(f: Pick<ListedFlat, 'flatType' | 'model' | 'typeSaid' | 'areaSqm' | 'sqft'>): string | null {
  const type = f.flatType ? typeLabel(f.flatType, f.model, f.typeSaid) : null;
  const area = f.areaSqm ? (f.sqft ? `${f.sqft.toLocaleString('en-SG')} sq ft (${Math.round(f.areaSqm)} m²)` : `${f.areaSqm} m²`) : null;
  return [type, area].filter(Boolean).join(' · ') || null;
}

/** The flat's type and floor area from a few words someone typed: "4-room Model A, 93 sqm", "5I 120", "EM". Null if neither reads. */
export function readFlat(text: string): Pick<ListedFlat, 'flatType' | 'model' | 'typeSaid' | 'areaSqm' | 'sqft'> | null {
  // A bare number among the words is the area in m², as the label beside the field asks.
  const l = readListing(text.replace(/(^|[\s,·])(\d{2,3}(?:\.\d)?)\s*$/, '$1$2 sqm'));
  if (!l.flatType && !l.areaSqm) return null;
  return { flatType: l.flatType, model: l.model, typeSaid: l.typeSaid, areaSqm: l.areaSqm, sqft: l.sqft };
}

/**
 * Where the listing is, among HDB's blocks: the block whose postal code it
 * gives; else the block it names by number and street (the first piece that
 * names one); else the street it names, for the person to pick the block on
 * it. Each piece is read as the search box reads what is typed (data/search.ts),
 * so a listing can write the address any way a person can type it.
 */
export function placeListing(l: Listing, book: AddressBook): Place {
  if (l.postal) {
    const a = book.byPostal.get(l.postal);
    if (a) return { kind: 'block', address: a, by: 'postal' };
  }
  let street: { street: string; blocks: readonly Address[] } | null = null;
  let loose: Address | null = null;
  for (const piece of l.pieces) {
    const q = readQuery(piece);
    if (!q || !q.words.length) continue;
    const hits = findBlocks(book, q);
    if (!hits.length) continue;
    // A block named by its number on a street spelled out in full is the listing's own address.
    const named = hits.filter((a) => q.words.includes(a.blk) && a.street);
    const exact = named.find((a) => streetKey(piece).includes(streetKey(a.street)));
    if (exact) return { kind: 'block', address: exact, by: 'address' };
    // Named, on a street the search had to forgive (a letter wrong, initials): kept in case nothing better comes.
    if (named.length && !loose && new Set(named.map((a) => a.street)).size === 1) loose = named[0];
    // No block number: the street, when every block found is on one street and the piece spells all of it.
    // (A word one letter from a street's, "Rare" for Race Course, is not a street named.)
    if (!named.length && !street) {
      const streets = new Set(hits.map((a) => a.street));
      const one = hits[0].street;
      if (streets.size === 1 && one && streetKey(piece).includes(streetKey(one))) street = { street: one, blocks: book.onStreet.get(one) ?? hits };
    }
  }
  if (loose) return { kind: 'block', address: loose, by: 'address' };
  return street ? { kind: 'street', ...street } : { kind: 'none' };
}
