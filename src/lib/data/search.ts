/**
 * Address search on the device: what someone types, to HDB blocks, ranked.
 * It runs over the address list (addresses.ts), so nothing typed leaves the
 * device and finding a block needs no account with anyone.
 *
 * What people type: "440A Clementi Ave 3", "blk 440a clementi avenue 3",
 * "clementi ave 3 440A", "121440", "Clementi Avenue 3" (that street's blocks,
 * in block order), "19 Ghim Moh Road", "Blk 87 Dawson Rd", "bishan st 22 blk
 * 201", a unit number ("#12-345") or a postal code inside longer text, and
 * the start of any of these while it is being typed.
 *
 * How it reads them. Words become HDB's spelling (Avenue and Ave are AVE,
 * Commonwealth and C'wealth are C'WEALTH, Saint and St. are ST), case and
 * punctuation go, and "Blk", "Block", "Singapore" and unit numbers are set
 * aside. Initials stand for the words they begin, as people write them: AMK
 * Ave 10 is ANG MO KIO AVE 10, CCK is CHOA CHU KANG, BB is BT BATOK. A six-digit postal code anywhere decides on its own. Otherwise a
 * street is a run of words that spells one of HDB's streets from its start,
 * and the block is a number of up to three digits and a letter outside that
 * run ("Blk" before it settles which, if two could be).
 *
 * How it ranks, best first: the postal code; block and street exactly; block
 * exactly and the street with one letter wrong; the start of a block number
 * on an exact street, or an exact block on a street still being typed; a
 * street's blocks when no block is given; then the same with the street
 * mistyped or unfinished; then a block number alone, on every street that
 * has it; then the start of a postal code. One wrong letter is forgiven only
 * in a word of four letters or more, only once per street, and only where
 * just one word of any HDB street is that close, so a typo never stands in
 * for a different street that happens to be one letter away; numbers are
 * never guessed. Words that are no part of any street (an estate's name, say)
 * rank a result lower but do not hide it, unless the word could make the
 * street a longer one: "441 C'wealth Ave Wst" finds nothing rather than a
 * block on C'wealth Ave.
 */

import { bookOf, compareBlk, compareStreet, hitOf, loadAddresses, type Address, type AddressBook } from './addresses';
import { DEMO_POSTAL, lookupDemo } from './demo';
import { oneMapConfigured, searchOneMap } from './onemap';
import { HDB_ABBREVIATIONS, hdbStreet, wordKey } from './street';
import type { SearchResult } from './types';

/** Hits per page, as OneMap gave them. */
export const PAGE_SIZE = 10;

/** What a query says once read: a postal code if it has one, and its words as keys in HDB's spelling. */
export interface Query {
  postal: string | null;
  words: string[];
  /** Index in `words` of the word right after "Blk" or "Block", or -1. */
  marked: number;
  /** How the query was read, for `SearchHits.query`. */
  text: string;
}

const NOISE = new Set(['BLK', 'BLOCK', 'BK', 'BLKS', 'SINGAPORE', 'SPORE', 'SG', 'S', 'HDB']);
const MARKERS = new Set(['BLK', 'BLOCK', 'BK']);
const BLOCK = /^\d{1,3}[A-Z]?$/;

/**
 * Reads a query, or returns null when nothing searchable is left: fewer than
 * two letters or digits, or only words like "Blk" and "Singapore". Pure.
 */
export function readQuery(raw: string): Query | null {
  let s = raw
    .normalize('NFKC')
    .toUpperCase()
    .replace(/[‘’ʼ`´]/g, "'")
    .slice(0, 200);
  if ((s.match(/[A-Z0-9]/g)?.length ?? 0) < 2) return null;
  // Unit numbers: "#12-345", "# 12 - 34A", "unit 12-345", and a floor typed on its own, "#12".
  s = s
    .replace(/#\s*[A-Z]?\d{1,3}\s*-\s*[A-Z]?\d{1,5}[A-Z]?/g, ' ')
    .replace(/\bUNIT\s+[A-Z]?\d{1,3}\s*-\s*\d{1,5}[A-Z]?/g, ' ')
    .replace(/#\s*\d{1,3}\b/g, ' ');
  const postal = /(?:^|\D)(\d{6})(?!\d)/.exec(s)?.[1] ?? null;
  if (postal) s = s.replace(postal, ' ');

  const raws: string[] = [];
  for (let w of s.split(/[^A-Z0-9'.]+/)) {
    w = w.replace(/^[.']+|[.']+$/g, '');
    if (!w) continue;
    // "BLK440A" and "Ave3": a word run into a number.
    const run = /^(BLK|BLOCK|BK)\.?(\d.*)$/.exec(w) ?? /^([A-Z]{2,})(\d{1,3})$/.exec(w);
    if (run) raws.push(run[1], run[2]);
    else raws.push(w);
  }
  const words: string[] = [];
  let marked = -1;
  let mark = false;
  for (let i = 0; i < raws.length; i++) {
    let w = raws[i].replace(/[.']/g, '');
    // "440 A" is block 440A.
    if (/^\d{1,3}$/.test(w) && /^[A-RT-Z]$/.test(raws[i + 1] ?? '')) w += raws[++i];
    if (NOISE.has(w)) {
      if (MARKERS.has(w)) mark = true;
      continue;
    }
    const key = wordKey(w);
    if (!key) continue;
    if (mark && marked < 0 && BLOCK.test(key)) marked = words.length;
    mark = false;
    words.push(key);
  }
  if (!postal && !words.length) return null;
  return { postal, words, marked, text: postal ?? words.join(' ') };
}

// ── Matching ────────────────────────────────────────────────────────────────

interface Street {
  name: string;
  keys: string[];
  blocks: readonly Address[];
  /** Another street's name starts with all of this one's words: C'WEALTH AVE and C'WEALTH AVE WEST. */
  extendable: boolean;
}

interface Prepared {
  book: AddressBook;
  streets: Street[];
  byFirst: Map<string, Street[]>;
  vocabulary: Set<string>;
  /**
   * What a typo may be corrected to: street words of four letters or more,
   * and the words HDB abbreviates, spelled out (ROAD for RD), each with the key it stands for.
   */
  long: [word: string, key: string][];
  typos: Map<string, string | null>;
}

const prepared = new WeakMap<AddressBook, Prepared>();

function prepare(book: AddressBook): Prepared {
  let p = prepared.get(book);
  if (p) return p;
  const streets: Street[] = [...book.onStreet].map(([name, blocks]) => ({ name, keys: name.split(' ').map(wordKey).filter(Boolean), blocks, extendable: false }));
  const names = new Set(streets.map((s) => s.keys.join(' ')));
  for (const s of streets) for (const other of names) if (other.length > s.keys.join(' ').length && other.startsWith(s.keys.join(' ') + ' ')) s.extendable = true;
  const byFirst = new Map<string, Street[]>();
  const vocabulary = new Set<string>();
  for (const s of streets) {
    (byFirst.get(s.keys[0]) ?? byFirst.set(s.keys[0], []).get(s.keys[0])!).push(s);
    for (const k of s.keys) vocabulary.add(k);
  }
  const long: [string, string][] = [...vocabulary].filter((w) => w.length >= 4 && /^[A-Z]+$/.test(w)).map((w) => [w, w]);
  for (const full of Object.keys(HDB_ABBREVIATIONS)) if (full.length >= 4 && vocabulary.has(wordKey(full))) long.push([full, wordKey(full)]);
  p = { book, streets, byFirst, vocabulary, long, typos: new Map() };
  prepared.set(book, p);
  return p;
}

/** At most one letter apart: one changed, added, dropped, or two side by side swapped. */
export function oneEditApart(a: string, b: string): boolean {
  if (a === b) return false;
  if (Math.abs(a.length - b.length) > 1) return false;
  if (a.length === b.length) {
    const diff: number[] = [];
    for (let i = 0; i < a.length && diff.length <= 2; i++) if (a[i] !== b[i]) diff.push(i);
    if (diff.length === 1) return true;
    return diff.length === 2 && diff[1] === diff[0] + 1 && a[diff[0]] === b[diff[1]] && a[diff[1]] === b[diff[0]];
  }
  const [s, l] = a.length < b.length ? [a, b] : [b, a];
  let i = 0;
  while (i < s.length && s[i] === l[i]) i++;
  return s.slice(i) === l.slice(i + 1);
}

/** The one street word a mistyped word stands for, or null: not a word, too short, a real word, or close to two. */
function typoFor(p: Prepared, word: string): string | null {
  if (word.length < 4 || !/^[A-Z]+$/.test(word) || p.vocabulary.has(word)) return null;
  const known = p.typos.get(word);
  if (known !== undefined) return known;
  let found: string | null = null;
  for (const [w, key] of p.long) {
    if (!oneEditApart(word, w) || key === found) continue;
    // A word close to two different words stands for neither.
    if (found) {
      found = null;
      break;
    }
    found = key;
  }
  p.typos.set(word, found);
  return found;
}

interface Span {
  start: number;
  end: number;
  /** The query ended inside the street, or its last word is only the start of the street's. */
  partial: boolean;
  typo: boolean;
}

/**
 * HDB's short forms of street types (RD, PL, DR, ST ...). Typed, they are the word itself, never initials: read as
 * initials, the RD of "Orchard Road" was R(IVERVALE) D(R), and every "... Road" listed Rivervale Drive.
 */
const STREET_TYPES: ReadonlySet<string> = new Set(Object.values(HDB_ABBREVIATIONS));

/** The street's words spelled from `start`, as far as the query goes. */
function align(p: Prepared, keys: string[], q: string[], start: number): Span | null {
  let qi = start;
  let si = 0;
  let typo = false;
  let partial = false;
  while (si < keys.length && qi < q.length) {
    const t = q[qi];
    if (t === keys[si]) {
      qi++;
      si++;
      continue;
    }
    // One word for two or three of HDB's: RACECOURSE for RACE COURSE, or their initials as people write them, AMK for ANG MO KIO.
    let joined = 0;
    const initials = /^[A-Z]+$/.test(t) && !STREET_TYPES.has(t);
    for (let n = 2; n <= 3 && si + n <= keys.length && !joined; n++) {
      const run = keys.slice(si, si + n);
      if (t === run.join('') || (initials && t.length === n && run.every((k, j) => k[0] === t[j] && /^[A-Z]/.test(k)))) joined = n;
    }
    if (joined) {
      qi++;
      si += joined;
      continue;
    }
    // The word being typed; a street type is a whole word ("Place" is PL, never the start of PLANTATION).
    if (qi === q.length - 1 && !STREET_TYPES.has(t) && keys[si].startsWith(t)) {
      qi++;
      si++;
      partial = true;
      break;
    }
    if (!typo && typoFor(p, t) === keys[si]) {
      typo = true;
      qi++;
      si++;
      continue;
    }
    return null;
  }
  if (si < keys.length) partial = true;
  return qi > start ? { start, end: qi, partial, typo } : null;
}

function better(a: Span, b: Span): boolean {
  if (a.partial !== b.partial) return !a.partial;
  if (a.typo !== b.typo) return !a.typo;
  return a.end - a.start > b.end - b.start;
}

/** One block found, with what decides its place in the list. */
interface Found {
  address: Address;
  tier: number;
  unknown: number;
  consumed: number;
}

/** Tiers by how the street matched (exact, one letter wrong, unfinished) and the block (exact, its start, none given). */
const TIER = [
  [1, 3, 5],
  [2, 6, 7],
  [4, 8, 9]
];
const BY_NUMBER = 10;
const BY_NUMBER_START = 11;
const BY_POSTAL_START = 12;

/** Every block that answers a query, best first. Pure: the same book and query always give the same list. */
export function findBlocks(book: AddressBook, query: Query): Address[] {
  return rank(book, query).map((f) => f.address);
}

function rank(book: AddressBook, query: Query): Found[] {
  if (query.postal) {
    const a = book.byPostal.get(query.postal);
    if (a) return [{ address: a, tier: 0, unknown: 0, consumed: 1 }];
  }
  const q = query.words;
  if (!q.length) return [];
  const p = prepare(book);
  const out: Found[] = [];

  // Streets worth aligning: those whose first word is a word of the query, a
  // typo of one, the start of the last, or the first letter of initials.
  const candidates = new Set<Street>();
  for (let i = 0; i < q.length; i++) {
    for (const s of p.byFirst.get(q[i]) ?? []) candidates.add(s);
    const fix = typoFor(p, q[i]);
    if (fix) for (const s of p.byFirst.get(fix) ?? []) candidates.add(s);
    for (const [first, list] of p.byFirst) {
      if (q[i].length > first.length && q[i].startsWith(first)) for (const s of list) candidates.add(s);
      if (i === q.length - 1 && first.startsWith(q[i])) for (const s of list) candidates.add(s);
      if (/^[A-Z]{2,3}$/.test(q[i]) && first[0] === q[i][0]) for (const s of list) candidates.add(s);
    }
  }

  let anyStreet = false;
  for (const s of candidates) {
    let best: Span | null = null;
    for (let i = 0; i < q.length; i++) {
      const span = align(p, s.keys, q, i);
      if (span && (!best || better(span, best))) best = span;
    }
    if (!best) continue;
    const left: number[] = [];
    for (let i = 0; i < q.length; i++) if (i < best.start || i >= best.end) left.push(i);
    // The block: the number after "Blk", else the first that can be one, else any number left over,
    // which no block has, so that "9999 Clementi Ave 3" finds nothing rather than the whole street.
    const blockAt =
      left.includes(query.marked) && BLOCK.test(q[query.marked])
        ? query.marked
        : (left.find((i) => BLOCK.test(q[i])) ?? left.find((i) => /^\d/.test(q[i])) ?? -1);
    const unknown = left.filter((i) => i !== blockAt);
    // A word straight after the street that could make it a longer one: maybe that one, mistyped.
    if (!best.partial && s.extendable && unknown.includes(best.end) && /^[A-Z]/.test(q[best.end])) continue;
    anyStreet = true;
    const sq = best.partial ? 2 : best.typo ? 1 : 0;
    const consumed = best.end - best.start;
    if (blockAt < 0) {
      for (const a of s.blocks) out.push({ address: a, tier: TIER[sq][2], unknown: unknown.length, consumed });
      continue;
    }
    const b = q[blockAt];
    const typing = blockAt === q.length - 1;
    for (const a of s.blocks) {
      if (a.blk === b) out.push({ address: a, tier: TIER[sq][0], unknown: unknown.length, consumed });
      else if (typing && a.blk.startsWith(b)) out.push({ address: a, tier: TIER[sq][1], unknown: unknown.length, consumed });
    }
  }

  if (!anyStreet && q.length === 1) {
    const [w] = q;
    if (BLOCK.test(w)) {
      for (const a of book.byNumber.get(w) ?? []) out.push({ address: a, tier: BY_NUMBER, unknown: 0, consumed: 1 });
      if (!/[A-Z]$/.test(w))
        for (const [n, list] of book.byNumber)
          if (n !== w && n.startsWith(w) && /^[A-Z]$/.test(n.slice(w.length))) for (const a of list) out.push({ address: a, tier: BY_NUMBER_START, unknown: 0, consumed: 1 });
    } else if (/^\d{4,5}$/.test(w)) {
      for (const a of book.list) if (a.postal.startsWith(w)) out.push({ address: a, tier: BY_POSTAL_START, unknown: 0, consumed: 1 });
    }
  }

  return out.sort(
    (x, y) =>
      x.tier - y.tier ||
      x.unknown - y.unknown ||
      y.consumed - x.consumed ||
      (x.tier === BY_POSTAL_START ? x.address.postal.localeCompare(y.address.postal) : 0) ||
      compareStreet(x.address.street, y.address.street) ||
      compareBlk(x.address.blk, y.address.blk) ||
      x.address.postal.localeCompare(y.address.postal)
  );
}

// ── The search the interface calls ──────────────────────────────────────────

let demoBook: AddressBook | null = null;

/** The bundled block alone, for when the address list cannot be loaded, as in the single-file preview. */
function bundledBook(): AddressBook {
  if (!demoBook) {
    const { hit, block } = lookupDemo();
    demoBook = bookOf([{ postal: DEMO_POSTAL, blk: hit.blk, street: hdbStreet(hit.road), lat: block.data.lat, lng: block.data.lng }]);
  }
  return demoBook;
}

/**
 * Finds HDB blocks for an address, a postal code or the start of either, on
 * the device.
 *
 * - `ok`: one page of blocks, best first (`hits`, ten at most), and how many
 *   match in all (`total`). Every hit is a block in HDB's list (`hdb`).
 * - `not-found`: no HDB block matches. Blk covers HDB blocks only, so a
 *   condominium, a landed home or a shop is not found.
 * - `empty`: nothing searchable was typed.
 * - `unavailable`: the address list could not be loaded (service `blocks`).
 *   The bundled block is still found by its postal code or its exact address.
 * - `aborted`: `signal` fired; a newer query has probably replaced this one.
 *
 * With `configureOneMap` given a token or a proxy, a query the list does not
 * answer is put to OneMap as well, whose answers may be any kind of place.
 */
export async function searchAddress(query: string, options: { signal?: AbortSignal; page?: number } = {}): Promise<SearchResult> {
  const { signal } = options;
  const page = Math.max(1, Math.floor(options.page ?? 1));
  const read = readQuery(query);
  if (!read) return { status: 'empty' };
  if (signal?.aborted) return { status: 'aborted' };
  const r = await loadAddresses(signal);
  if (r.status === 'aborted') return r;
  const pageOf = (list: Address[], fetchedAt: number): SearchResult => ({
    status: 'ok',
    data: { query: read.text, hits: list.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map(hitOf), total: list.length, hdb: true },
    fetchedAt
  });
  if (r.status !== 'ok') {
    // Only an exact answer: a street's other blocks are not in the bundle, so a street or a partial answer would mislead.
    const exact = rank(bundledBook(), read).filter((f) => f.tier <= 1 && f.unknown === 0);
    return exact.length ? pageOf(exact.map((f) => f.address), Date.now()) : r;
  }
  const found = findBlocks(r.data, read);
  if (found.length) return pageOf(found, r.fetchedAt);
  if (oneMapConfigured()) return searchOneMap(query, { signal, page });
  return { status: 'not-found' };
}
