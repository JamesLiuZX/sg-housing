/**
 * The address list: every HDB block's postal code, block number and street,
 * in one static file (public/blocks/addresses.json, about 47 KB gzipped, built
 * by `npm run blocks`), fetched the first time anything asks for an address
 * and kept for the visit. Address search runs on it, on the device, so finding
 * a block needs no account with anyone and nothing typed is sent anywhere.
 *
 * Streets are HDB's own spelling, from HDB Property Information, joined to the
 * footprints' postal codes through SLA's street codes (scripts/build-blocks.mjs
 * says how). Where that join is not certain the street is left out, and the
 * block can still be found by its postal code and block number.
 */

import { indexUrl, notFromDisk, onDisk } from './blocks';
import { getJson, unavailable, untilAborted } from './http';
import { decodeNumbers } from './shard';
import type { AddressHit, Result } from './types';

export const ADDRESS_VERSION = 1;

/** The file as scripts/build-blocks.mjs writes it; its header describes each field. */
export interface AddressFile {
  v: number;
  built?: string;
  blocks: number;
  streets: string[];
  postal: string;
  blk: string;
  street: string;
  at: string;
}

/** One block's address. */
export interface Address {
  /** Six digits. */
  postal: string;
  /** As HDB writes it, e.g. "440A". */
  blk: string;
  /** As HDB writes it, e.g. "CLEMENTI AVE 3"; empty where the street is not known for certain. */
  street: string;
  /** The footprint's centroid, the point `loadBlock` puts the block at, to about a metre. */
  lat: number;
  lng: number;
}

export interface AddressBook {
  /** ISO time the list was built, if it says. */
  built: string | null;
  /** Every block, in postal-code order. */
  list: readonly Address[];
  /** Every street the list names, in HDB's spelling, sorted. */
  streets: readonly string[];
  byPostal: ReadonlyMap<string, Address>;
  /** Each street's blocks, in block order. */
  onStreet: ReadonlyMap<string, readonly Address[]>;
  /** The blocks with each number, by street. */
  byNumber: ReadonlyMap<string, readonly Address[]>;
}

const E5 = 1e5;

export function isAddressFile(x: unknown): x is AddressFile {
  if (typeof x !== 'object' || x === null) return false;
  const f = x as Partial<AddressFile>;
  return (
    f.v === ADDRESS_VERSION &&
    typeof f.blocks === 'number' &&
    Array.isArray(f.streets) &&
    f.streets.every((s) => typeof s === 'string') &&
    typeof f.postal === 'string' &&
    typeof f.blk === 'string' &&
    typeof f.street === 'string' &&
    typeof f.at === 'string'
  );
}

/** The exact inverse of packAddresses in scripts/build-blocks.mjs. Null for anything malformed rather than a guess. */
export function decodeAddresses(file: AddressFile): Address[] | null {
  const n = file.blocks;
  const postals = decodeNumbers(file.postal, false);
  const streets = decodeNumbers(file.street, false);
  const at = decodeNumbers(file.at, true);
  if (!postals || !streets || !at || postals.length !== n || streets.length !== n || at.length !== 2 * n) return null;
  const out: Address[] = [];
  let p = 0;
  let lat = 0;
  let lng = 0;
  let c = 0;
  for (let i = 0; i < n; i++) {
    p += postals[i];
    if (postals[i] < 1 || p > 999999) return null;
    const postal = String(p).padStart(6, '0');
    let blk: string;
    const ch = file.blk[c];
    if (ch === '(') {
      const end = file.blk.indexOf(')', c);
      if (end < c + 2) return null;
      blk = file.blk.slice(c + 1, end);
      c = end + 1;
    } else if (ch === '.' || (ch >= 'A' && ch <= 'Z')) {
      const number = Number(postal.slice(3));
      if (number < 1) return null;
      blk = String(number) + (ch === '.' ? '' : ch);
      c++;
    } else return null;
    const s = streets[i];
    if (s > file.streets.length) return null;
    lat += at[2 * i];
    lng += at[2 * i + 1];
    out.push({ postal, blk, street: s ? file.streets[s - 1] : '', lat: lat / E5, lng: lng / E5 });
  }
  return c === file.blk.length ? out : null;
}

/** Block order as HDB counts: 9, 10, 10A, 10B, 11, 100. */
export function compareBlk(a: string, b: string): number {
  const ma = /^(\d*)(.*)$/.exec(a)!;
  const mb = /^(\d*)(.*)$/.exec(b)!;
  const na = ma[1] ? Number(ma[1]) : Number.MAX_SAFE_INTEGER;
  const nb = mb[1] ? Number(mb[1]) : Number.MAX_SAFE_INTEGER;
  if (na !== nb) return na < nb ? -1 : 1;
  return ma[2] < mb[2] ? -1 : ma[2] > mb[2] ? 1 : 0;
}

/** Street names in reading order, numbers as numbers: AVE 2 before AVE 10. */
export function compareStreet(a: string, b: string): number {
  const ta = a.split(' ');
  const tb = b.split(' ');
  for (let i = 0; i < Math.min(ta.length, tb.length); i++) {
    if (ta[i] === tb[i]) continue;
    const c = compareBlk(ta[i], tb[i]);
    if (/^\d/.test(ta[i]) && /^\d/.test(tb[i]) && c) return c;
    return ta[i] < tb[i] ? -1 : 1;
  }
  return ta.length - tb.length;
}

/** The decoded list with the lookups search and the neighbours need. Pure. */
export function bookOf(list: Address[], built: string | null = null, streets?: string[]): AddressBook {
  const byPostal = new Map<string, Address>();
  const onStreet = new Map<string, Address[]>();
  const byNumber = new Map<string, Address[]>();
  for (const a of list) {
    byPostal.set(a.postal, a);
    if (a.street) (onStreet.get(a.street) ?? onStreet.set(a.street, []).get(a.street)!).push(a);
    (byNumber.get(a.blk) ?? byNumber.set(a.blk, []).get(a.blk)!).push(a);
  }
  for (const blocks of onStreet.values()) blocks.sort((x, y) => compareBlk(x.blk, y.blk) || x.postal.localeCompare(y.postal));
  for (const blocks of byNumber.values()) blocks.sort((x, y) => compareStreet(x.street, y.street) || x.postal.localeCompare(y.postal));
  return { built, list, streets: streets ?? [...onStreet.keys()].sort(), byPostal, onStreet, byNumber };
}

/** An address as the search and lookup functions hand it out: the same shape OneMap's answers had. */
export function hitOf(a: Address): AddressHit {
  return {
    blk: a.blk,
    road: a.street,
    building: '',
    postal: a.postal,
    lat: a.lat,
    lng: a.lng,
    address: [a.blk, a.street, 'SINGAPORE', a.postal].filter(Boolean).join(' ')
  };
}

let request: { url: string; book: Promise<Result<AddressBook>> } | null = null;

/**
 * The address list, fetched once a visit and shared by every caller; the
 * browser's HTTP cache keeps it across visits. A failure is not kept, so the
 * next keystroke tries again. `unavailable` (service `blocks`) when the file
 * cannot be had: offline, in the single-file preview, or a broken deploy;
 * from a page opened from disk without asking at all (blocks.ts onDisk).
 */
export function loadAddresses(signal?: AbortSignal): Promise<Result<AddressBook>> {
  const url = indexUrl('addresses.json');
  if (!request || request.url !== url) {
    const book = onDisk(url)
      ? Promise.resolve(notFromDisk(url))
      : getJson(url, { service: 'blocks', sameOrigin: true, retries: 1 }).then((r): Result<AddressBook> => {
          if (!r.ok) return r.result;
          const list = isAddressFile(r.body) ? decodeAddresses(r.body) : null;
          if (!list) return unavailable('blocks', 'bad-response', 'addresses.json is not a version 1 address list');
          const file = r.body as AddressFile;
          return { status: 'ok', data: bookOf(list, file.built ?? null, file.streets), fetchedAt: Date.now() };
        });
    const mine = { url, book };
    request = mine;
    void book.then((r) => {
      if (r.status !== 'ok' && request === mine) request = null;
    });
  }
  return untilAborted(request.book, signal).then((r) => r ?? { status: 'aborted' });
}

/**
 * The block at a postal code, with its number, street and position, from the
 * address list. For the neighbours' streets, and anything else that knows a
 * postal code and wants the address.
 *
 * - `ok`: an HDB block whose street is known.
 * - `not-found`: no HDB block has this postal code, its street is not known
 *   for certain, or the text is not a postal code at all.
 * - `unavailable`: the address list could not be loaded. `aborted` when `signal` fires.
 */
export async function addressOfPostal(postal: string, options: { signal?: AbortSignal } = {}): Promise<Result<AddressHit>> {
  if (!/^\d{6}$/.test(postal)) return { status: 'not-found' };
  const r = await loadAddresses(options.signal);
  if (r.status !== 'ok') return r;
  const a = r.data.byPostal.get(postal);
  return a && a.street ? { status: 'ok', data: hitOf(a), fetchedAt: r.fetchedAt } : { status: 'not-found' };
}
