/**
 * Block facts from data.gov.sg: HDB Property Information (storeys, year
 * completed, unit mix) and resale transactions since January 2017. Only the
 * block number and street name leave the device.
 *
 * data.gov.sg allows four datastore searches per ten seconds without a key,
 * so requests are paced on the device, retried politely on 429, cached in
 * memory and in localStorage, and shared when two callers ask the same thing
 * at once. data.gov.sg asks that API keys stay out of client code, so the way
 * to higher limits is a proxy that holds the key: `configureDataGov({ baseUrl })`.
 */

import { cacheGet, cachePut } from './cache';
import { createLimiter, getJson, untilAborted, type Limiter } from './http';
import { hdbBlock, hdbStreet, streetKey } from './street';
import type { BlockFacts, BlockHeight, BuildingKind, DataSource, FlatType, LayoutSeen, Resale, ResaleSummary, Result, UnitCount } from './types';

export const PROPERTY_RESOURCE = 'd_17f5382f26140b1fdae0ba2ef6239d2f';
export const RESALE_RESOURCE = 'd_8b84c4ee58e3cfc0ece0d773c8ca6abc';

export const PROPERTY_SOURCE: DataSource = Object.freeze({
  name: 'HDB Property Information',
  url: `https://data.gov.sg/datasets/${PROPERTY_RESOURCE}/view`
});
export const RESALE_SOURCE: DataSource = Object.freeze({
  name: 'Resale flat prices based on registration date from Jan-2017 onwards',
  url: `https://data.gov.sg/datasets/${RESALE_RESOURCE}/view`
});

export interface DataGovConfig {
  /** Replaces https://data.gov.sg, e.g. with a proxy that adds an API key. */
  baseUrl?: string | null;
  /** Sent as x-api-key. For development; data.gov.sg asks that keys not ship in client code. */
  apiKey?: string | null;
  /** Datastore searches to allow per ten seconds. Default 4, data.gov.sg's limit without a key. */
  ratePer10s?: number;
}

const DEFAULT_BASE = 'https://data.gov.sg';
let config: DataGovConfig = {};
let limiter: Limiter = createLimiter(4, 10000);

export function configureDataGov(next: DataGovConfig): void {
  config = { ...next };
  limiter = createLimiter(Math.max(1, next.ratePer10s ?? 4), 10000);
}

const DAY = 24 * 3600 * 1000;
/** Property Information changes when a block is completed or redeveloped; data.gov.sg refreshes it monthly. */
const FACTS_TTL_MS = 7 * DAY;
/** Resale data is refreshed daily as transactions register. */
const RESALES_TTL_MS = DAY;
/** "No such block" is kept briefly and in memory only, so a typo does not stick. */
const MISS_TTL_MS = 10 * 60 * 1000;
/** Enough for every resale any block has had since 2017 (the busiest has under 200). */
const RESALE_LIMIT = 500;
const RECENT = 30;

type Datastore = { ok: true; records: Record<string, unknown>[]; total: number } | { ok: false; result: Extract<Result<never>, { status: 'unavailable' | 'aborted' }> };

async function datastore(resource: string, params: Record<string, string>, signal?: AbortSignal): Promise<Datastore> {
  const q = new URLSearchParams({ resource_id: resource, ...params });
  const headers: Record<string, string> = config.apiKey ? { 'x-api-key': config.apiKey } : {};
  const r = await getJson(`${config.baseUrl ?? DEFAULT_BASE}/api/action/datastore_search?${q}`, { service: 'datagov', signal, headers, limiter });
  if (!r.ok) return { ok: false, result: r.result };
  const body = r.body as { success?: unknown; result?: { records?: unknown; total?: unknown } } | null;
  const records = body?.result?.records;
  if (body?.success !== true || !Array.isArray(records)) {
    return { ok: false, result: { status: 'unavailable', service: 'datagov', reason: 'bad-response', detail: 'unexpected datastore answer' } };
  }
  const rows = records.filter((x): x is Record<string, unknown> => typeof x === 'object' && x !== null);
  const total = typeof body.result?.total === 'number' ? body.result.total : rows.length;
  return { ok: true, records: rows, total };
}

const text = (v: unknown): string => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '');
const int = (v: unknown): number => {
  const n = Number.parseInt(text(v), 10);
  return Number.isFinite(n) ? n : 0;
};
const num = (v: unknown): number => {
  const n = Number.parseFloat(text(v));
  return Number.isFinite(n) ? n : 0;
};

/** Property Information's unit columns, as flat types. */
const UNIT_COLUMNS: [FlatType, string | null, string | null][] = [
  ['1 ROOM', '1room_sold', '1room_rental'],
  ['2 ROOM', '2room_sold', '2room_rental'],
  ['3 ROOM', '3room_sold', '3room_rental'],
  ['4 ROOM', '4room_sold', null],
  ['5 ROOM', '5room_sold', null],
  ['EXECUTIVE', 'exec_sold', null],
  ['MULTI-GENERATION', 'multigen_sold', null],
  ['STUDIO', 'studio_apartment_sold', null],
  ['OTHER', null, 'other_room_rental']
];

/** One Property Information record to facts. Exported for tests. */
export function toFacts(r: Record<string, unknown>): BlockFacts {
  const units: UnitCount[] = [];
  for (const [type, soldCol, rentalCol] of UNIT_COLUMNS) {
    const sold = soldCol ? int(r[soldCol]) : 0;
    const rental = rentalCol ? int(r[rentalCol]) : 0;
    if (sold || rental) units.push({ type, sold, rental });
  }
  // A height past any HDB block's is a slip in the record, as for the neighbours (toHeight): unknown, never shown as HDB's fact.
  const floors = int(r.max_floor_lvl);
  return {
    blk: text(r.blk_no).toUpperCase(),
    street: text(r.street).toUpperCase(),
    storeys: floors >= 1 && floors <= MAX_STOREYS ? floors : 0,
    yearCompleted: int(r.year_completed),
    dwellingUnits: int(r.total_dwelling_units),
    units,
    residential: text(r.residential).toUpperCase() === 'Y',
    source: PROPERTY_SOURCE
  };
}

/** One request under way for a key, and how many callers still wait for it (a caller with no signal never stops). */
interface Job {
  answer: Promise<Result<unknown>>;
  stop: AbortController;
  waiting: number;
}

const inflight = new Map<string, Job>();

/** The pace every data.gov.sg datastore search keeps, this module's and the agent check's (cea.ts) alike. */
export function dataGovLimiter(): Limiter {
  return limiter;
}

/**
 * Runs `work` once per key at a time and shares its answer: one caller giving
 * up does not cancel the answer another is waiting for, but when every caller
 * has given up, the work stops too, its place in data.gov.sg's queue and its
 * request with it, so a block the person has left never delays the one they
 * now want. A finished answer still lands in the cache.
 */
function shared<T>(key: string, work: (signal: AbortSignal) => Promise<Result<T>>, signal?: AbortSignal): Promise<Result<T>> {
  if (signal?.aborted) return Promise.resolve({ status: 'aborted' });
  let job = inflight.get(key);
  if (!job) {
    const stop = new AbortController();
    const fresh: Job = { stop, waiting: 0, answer: Promise.resolve({ status: 'aborted' }) };
    fresh.answer = work(stop.signal).finally(() => {
      if (inflight.get(key) === fresh) inflight.delete(key);
    });
    inflight.set(key, fresh);
    job = fresh;
  }
  const mine = job;
  mine.waiting++;
  const leave = (): void => {
    if (--mine.waiting > 0 || inflight.get(key) !== mine) return;
    // The last caller has gone: a caller who comes later starts afresh.
    inflight.delete(key);
    mine.stop.abort();
  };
  signal?.addEventListener('abort', leave, { once: true });
  return untilAborted(mine.answer as Promise<Result<T>>, signal).then((r) => {
    signal?.removeEventListener('abort', leave);
    return r ?? { status: 'aborted' };
  });
}

function fromCache<T>(key: string): Result<T> | null {
  const c = cacheGet<T | null>(key);
  if (!c) return null;
  return c.data === null ? { status: 'not-found' } : { status: 'ok', data: c.data, fetchedAt: c.fetchedAt };
}

/**
 * The block's row in HDB Property Information.
 *
 * Tries the street in HDB's spelling first; if that misses, asks for every
 * block with this number and picks the one whose street matches loosely, so
 * an abbreviation this module does not know yet still finds the block.
 * `ok` carries the street exactly as HDB spells it.
 */
export function blockFacts(blk: string, street: string, options: { signal?: AbortSignal } = {}): Promise<Result<BlockFacts>> {
  const b = hdbBlock(blk);
  const s = hdbStreet(street);
  if (!b || !s) return Promise.resolve({ status: 'not-found' });
  const key = `facts:${b}|${s}`;
  const hit = fromCache<BlockFacts>(key);
  if (hit) return Promise.resolve(hit);

  return shared<BlockFacts>(
    key,
    async (signal) => {
      const exact = await datastore(PROPERTY_RESOURCE, { filters: JSON.stringify({ blk_no: b, street: s }), limit: '5' }, signal);
      if (!exact.ok) return exact.result;
      let row: Record<string, unknown> | undefined = exact.records[0];
      if (!row) {
        const loose = await datastore(PROPERTY_RESOURCE, { filters: JSON.stringify({ blk_no: b }), limit: '100' }, signal);
        if (!loose.ok) return loose.result;
        const want = streetKey(s);
        row = loose.records.find((r) => streetKey(text(r.street)) === want);
      }
      if (!row) {
        cachePut(key, null, MISS_TTL_MS, false);
        return { status: 'not-found' };
      }
      const facts = toFacts(row);
      cachePut(key, facts, FACTS_TTL_MS, true);
      return { status: 'ok', data: facts, fetchedAt: Date.now() };
    },
    options.signal
  );
}

/** One resale record, or null if it is missing what makes it a transaction. Exported for tests. */
export function toResale(r: Record<string, unknown>): Resale | null {
  const month = text(r.month);
  const flatType = text(r.flat_type).toUpperCase();
  if (!/^\d{4}-\d{2}$/.test(month) || !flatType) return null;
  return {
    month,
    flatType,
    flatModel: text(r.flat_model),
    storeyRange: text(r.storey_range),
    floorArea: num(r.floor_area_sqm),
    leaseStart: int(r.lease_commence_date),
    remainingLease: text(r.remaining_lease),
    price: num(r.resale_price)
  };
}

/**
 * The block's resale records summarised for choosing a layout: which flat
 * types and models have sold, at which floor areas, and when the lease began.
 * Pure; exported for tests.
 */
export function summariseResales(blk: string, street: string, records: Record<string, unknown>[], total = records.length): ResaleSummary {
  const sales = records.map(toResale).filter((x): x is Resale => x !== null);
  // Newest first, whatever order they came in.
  sales.sort((a, b) => (a.month < b.month ? 1 : a.month > b.month ? -1 : 0));
  const groups = new Map<string, LayoutSeen>();
  const leases = new Map<number, number>();
  for (const s of sales) {
    const k = `${s.flatType}|${s.flatModel}`;
    const g = groups.get(k) ?? { flatType: s.flatType, flatModel: s.flatModel, floorAreas: [], count: 0 };
    g.count++;
    if (s.floorArea > 0 && !g.floorAreas.includes(s.floorArea)) g.floorAreas.push(s.floorArea);
    groups.set(k, g);
    if (s.leaseStart) leases.set(s.leaseStart, (leases.get(s.leaseStart) ?? 0) + 1);
  }
  const layouts = [...groups.values()]
    .map((g) => ({ ...g, floorAreas: g.floorAreas.sort((a, b) => a - b) }))
    .sort((a, b) => b.count - a.count || a.flatType.localeCompare(b.flatType) || a.flatModel.localeCompare(b.flatModel));
  let leaseStart: number | null = null;
  let most = 0;
  for (const [year, n] of leases) if (n > most || (n === most && leaseStart !== null && year < leaseStart)) [leaseStart, most] = [year, n];
  const town = records.length ? text(records[0].town).toUpperCase() : '';
  return { blk, street, town, total: Math.max(total, sales.length), recent: sales.slice(0, RECENT), sales, layouts, leaseStart, source: RESALE_SOURCE };
}

const RESALE_FIELDS = 'month,town,flat_type,block,street_name,storey_range,floor_area_sqm,flat_model,lease_commence_date,remaining_lease,resale_price';

function resaleQuery(b: string, s: string, signal?: AbortSignal) {
  return datastore(
    RESALE_RESOURCE,
    {
      filters: JSON.stringify({ block: b, street_name: s }),
      sort: 'month desc',
      limit: String(RESALE_LIMIT),
      fields: RESALE_FIELDS
    },
    signal
  );
}

/**
 * The block's resale transactions since January 2017, newest first, with the
 * summary the interface uses to pick a template.
 *
 * - `ok` with `total: 0`: the block exists but has not been resold (too new, or rental only).
 * - `not-found`: there is no such block in HDB's data.
 */
export function blockResales(blk: string, street: string, options: { signal?: AbortSignal } = {}): Promise<Result<ResaleSummary>> {
  const b = hdbBlock(blk);
  const s = hdbStreet(street);
  if (!b || !s) return Promise.resolve({ status: 'not-found' });
  // "2": summaries cached before they carried every sale are not read back.
  const key = `resales2:${b}|${s}`;
  const hit = fromCache<ResaleSummary>(key);
  if (hit) return Promise.resolve(hit);

  return shared<ResaleSummary>(
    key,
    async (signal) => {
      const first = await resaleQuery(b, s, signal);
      if (!first.ok) return first.result;
      let summary: ResaleSummary | null = first.records.length ? summariseResales(b, s, first.records, first.total) : null;
      if (!summary) {
        // No sales under this spelling: either none at all, or HDB spells the street another way.
        // Property Information settles which, and gives HDB's spelling.
        const facts = await blockFacts(b, s, { signal });
        if (facts.status !== 'ok') {
          if (facts.status === 'not-found') cachePut(key, null, MISS_TTL_MS, false);
          return facts;
        }
        if (facts.data.street !== s) {
          const again = await resaleQuery(b, facts.data.street, signal);
          if (!again.ok) return again.result;
          summary = summariseResales(b, facts.data.street, again.records, again.total);
        } else {
          summary = summariseResales(b, s, []);
        }
      }
      cachePut(key, summary, RESALES_TTL_MS, true);
      return { status: 'ok', data: summary, fetchedAt: Date.now() };
    },
    options.signal
  );
}

// ---------------------------------------------------------------------------
// Heights of several buildings at once: what a block's neighbours need for their shadows.

/** The Property Information columns a building's height and kind are read from: under a third of a full row. */
export const HEIGHT_FIELDS: readonly string[] = Object.freeze([
  'blk_no',
  'street',
  'max_floor_lvl',
  'residential',
  'commercial',
  'market_hawker',
  'multistorey_carpark',
  'precinct_pavilion'
]);

/** HDB's tallest blocks have 50 storeys; a record far past that is a slip in the data, not a building. */
const MAX_STOREYS = 60;

/**
 * Storeys for a building whose record has no usable height, by kind: the
 * commonest height of each kind in Property Information (November 2026, when
 * every record had one), so a car park or a market is never drawn as a tower.
 * A block of flats without a usable height gets no answer instead, and keeps
 * the engine's typical block.
 */
const TYPICAL_STOREYS: Readonly<Partial<Record<BuildingKind, number>>> = Object.freeze({ carpark: 5, market: 1, commercial: 2, pavilion: 1, other: 1 });

/** No block number has more rows than this (Blk 1 has 36, on as many streets), so a search by number alone gets them all. */
const ROWS_PER_NUMBER = 50;

const flag = (r: Record<string, unknown>, column: string): boolean => text(r[column]).toUpperCase() === 'Y';

/**
 * What a Property Information row says a building is. Flats come first, as a
 * tower over shops or a market is still a tower; then a car park, whatever is
 * at its foot. Pure.
 */
export function buildingKind(r: Record<string, unknown>): BuildingKind {
  if (flag(r, 'residential')) return 'residential';
  if (flag(r, 'multistorey_carpark')) return 'carpark';
  if (flag(r, 'market_hawker')) return 'market';
  if (flag(r, 'commercial')) return 'commercial';
  if (flag(r, 'precinct_pavilion')) return 'pavilion';
  return 'other';
}

/** A building's height and kind from its Property Information row, or null when nothing can be drawn from it. Pure; exported for tests. */
export function toHeight(r: Record<string, unknown>, postal: string): BlockHeight | null {
  const blk = text(r.blk_no).toUpperCase();
  const street = text(r.street).toUpperCase();
  if (!blk || !street) return null;
  const kind = buildingKind(r);
  const floors = int(r.max_floor_lvl);
  const storeys = floors >= 1 && floors <= MAX_STOREYS ? floors : TYPICAL_STOREYS[kind];
  return storeys ? { postal, blk, street, storeys, kind } : null;
}

/** A building to ask about: its postal code, and its block number and street in any spelling. */
export interface BlockRef {
  postal: string;
  blk: string;
  street: string;
}

const unique = (xs: string[]): string[] => [...new Set(xs)];

function heightQuery(blks: string[], streets: string[] | null, limit: number): Record<string, string> {
  // data.gov.sg takes a list of values per column: a row matches any value in each list, and every list.
  const filters: Record<string, string[]> = streets ? { blk_no: blks, street: streets } : { blk_no: blks };
  return { filters: JSON.stringify(filters), fields: HEIGHT_FIELDS.join(','), limit: String(limit) };
}

/**
 * Property Information's answer for each of `refs`, in their order, from as
 * few datastore searches as data.gov.sg allows: one for every block number
 * asked about on every street asked about (rows that pair one block's number
 * with another's street are dropped), and a second, by number alone, only for
 * a street spelt some way HDB does not, matched loosely as `blockFacts` does.
 * Both are paced with every other data.gov.sg request. Never rejects.
 */
export async function blockHeights(refs: readonly BlockRef[], options: { signal?: AbortSignal } = {}): Promise<Result<BlockHeight>[]> {
  const { signal } = options;
  const asks = refs.map((r) => ({ postal: r.postal, blk: hdbBlock(r.blk), street: hdbStreet(r.street) }));
  const out: Result<BlockHeight>[] = asks.map(() => ({ status: 'not-found' }));
  const use = (i: number, row: Record<string, unknown>): void => {
    const h = toHeight(row, asks[i].postal);
    out[i] = h ? { status: 'ok', data: h, fetchedAt: Date.now() } : { status: 'not-found' };
  };

  let open = asks.flatMap((a, i) => (a.blk && a.street ? [i] : []));
  if (!open.length) return out;
  const blks = unique(open.map((i) => asks[i].blk));
  const streets = unique(open.map((i) => asks[i].street));
  const exact = await datastore(PROPERTY_RESOURCE, heightQuery(blks, streets, blks.length * streets.length), signal);
  if (!exact.ok) return out.map((r, i) => (open.includes(i) ? exact.result : r));
  open = open.filter((i) => {
    const row = exact.records.find((r) => text(r.blk_no).toUpperCase() === asks[i].blk && text(r.street).toUpperCase() === asks[i].street);
    if (row) use(i, row);
    return !row;
  });
  if (!open.length) return out;

  const numbers = unique(open.map((i) => asks[i].blk));
  const loose = await datastore(PROPERTY_RESOURCE, heightQuery(numbers, null, numbers.length * ROWS_PER_NUMBER), signal);
  if (!loose.ok) return out.map((r, i) => (open.includes(i) ? loose.result : r));
  for (const i of open) {
    const want = streetKey(asks[i].street);
    const row = loose.records.find((r) => text(r.blk_no).toUpperCase() === asks[i].blk && streetKey(text(r.street)) === want);
    if (row) use(i, row);
  }
  return out;
}

// ---------------------------------------------------------------------------
// The town: one flat type's resales across the block's town, and HDB's median rent for it.
// Only the town and the flat type leave the device.

export const RENT_RESOURCE = 'd_23000a00c52996c55106084ed0339566';
export const RENT_SOURCE: DataSource = Object.freeze({
  name: 'Median Rent by Town and Flat Type',
  url: `https://data.gov.sg/datasets/${RENT_RESOURCE}/view`
});

/** HDB publishes median rents each quarter; a day is soon enough to see a new one. */
const RENT_TTL_MS = DAY;
/** The busiest town and type has about a thousand resales a year (Tampines 4-room, 996 in the year to November 2026). */
const TOWN_LIMIT = 5000;

/** The middle value; for an even count, the mean of the middle two, rounded. Null for none. Pure. */
export function median(values: readonly number[]): number | null {
  const v = values.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return null;
  const mid = v.length >> 1;
  return v.length % 2 ? v[mid] : Math.round((v[mid - 1] + v[mid]) / 2);
}

export interface TownPrices {
  /** As the resale data names it: "QUEENSTOWN". */
  town: string;
  flatType: string;
  /** The first and last month asked about: "2025-12", "2026-11". */
  from: string;
  to: string;
  /** Resales registered in those months. */
  count: number;
  /** Their median price, S$; null when there were none. */
  median: number | null;
}

const MONTH = /^\d{4}-\d{2}$/;

/**
 * The resales of one flat type in a town over some months (the resale data's
 * months, "2026-11"): how many, and their median price. One datastore search,
 * for the price column only; the answer kept on the device for a day, and on
 * Blk's own site shared through its gateway. `not-found` for a town or months
 * that cannot be asked about.
 */
export function townPrices(town: string, flatType: string, months: readonly string[], options: { signal?: AbortSignal } = {}): Promise<Result<TownPrices>> {
  const t = town.trim().toUpperCase();
  const type = flatType.trim().toUpperCase();
  if (!t || !type || !months.length || !months.every((m) => MONTH.test(m))) return Promise.resolve({ status: 'not-found' });
  const from = months[0];
  const to = months[months.length - 1];
  const key = `town:${t}|${type}|${from}|${to}|${months.length}`;
  const hit = fromCache<TownPrices>(key);
  if (hit) return Promise.resolve(hit);
  return shared<TownPrices>(
    key,
    async (signal) => {
      const r = await datastore(RESALE_RESOURCE, { filters: JSON.stringify({ town: t, flat_type: type, month: [...months] }), fields: 'resale_price', limit: String(TOWN_LIMIT) }, signal);
      if (!r.ok) return r.result;
      // Never a median of part of the sales.
      if (r.total > r.records.length) return unavailableTown('more sales than one search returns');
      const prices = r.records.map((x) => num(x.resale_price)).filter((p) => p > 0);
      const data: TownPrices = { town: t, flatType: type, from, to, count: prices.length, median: median(prices) };
      cachePut(key, data, RESALES_TTL_MS, true);
      return { status: 'ok', data, fetchedAt: Date.now() };
    },
    options.signal
  );
}

function unavailableTown(detail: string): Result<never> {
  return { status: 'unavailable', service: 'datagov', reason: 'bad-response', detail };
}

/** The resale data's flat type as HDB's rent data writes it ("3 ROOM" is "3-RM"); null for a type it has no rents for. Pure. */
export function rentFlatType(flatType: string): string | null {
  const t = flatType.trim().toUpperCase();
  const n = /^([1-5]) ROOM$/.exec(t);
  if (n) return `${n[1]}-RM`;
  return t === 'EXECUTIVE' ? 'EXEC' : null;
}

/**
 * A town as both datasets can be matched by: trimmed (the rent data writes
 * "QUEENSTOWN " in recent quarters), spaced once, and the city centre by one
 * name ("CENTRAL AREA" in the resale data, "CENTRAL" in the rent data). Pure.
 */
export function townKey(town: string): string {
  const t = town.trim().toUpperCase().replace(/\s+/g, ' ');
  return t === 'CENTRAL AREA' ? 'CENTRAL' : t;
}

export interface TownRent {
  /** As the resale data names it. */
  town: string;
  flatType: string;
  /** The latest of the quarters asked about with a median for this town and type: "2026-Q3"; null when none has one. */
  quarter: string | null;
  /** HDB's median monthly rent then, S$. */
  rent: number | null;
  /** The latest quarter HDB has published for any town, of those asked about. */
  latest: string | null;
}

/** Per flat type, every town's medians in the quarters asked about, newest first: what one search gives and what is kept. */
interface RentTable {
  latest: string | null;
  towns: Record<string, [quarter: string, rent: number | null][]>;
}

/** The rent data's rows to a table by town. "na" and "-" (no median published) are kept as null. Pure; exported for tests. */
export function rentTable(records: Record<string, unknown>[]): RentTable {
  const towns: RentTable['towns'] = {};
  let latest: string | null = null;
  for (const r of records) {
    const quarter = text(r.quarter);
    if (!/^\d{4}-Q[1-4]$/.test(quarter)) continue;
    const raw = text(r.median_rent);
    const rent = /^\d+(\.\d+)?$/.test(raw) ? Math.round(Number(raw)) : null;
    (towns[townKey(text(r.town))] ??= []).push([quarter, rent]);
    if (!latest || quarter > latest) latest = quarter;
  }
  for (const list of Object.values(towns)) list.sort((a, b) => (a[0] < b[0] ? 1 : a[0] > b[0] ? -1 : 0));
  return { latest, towns };
}

/** A town's latest median from a table. Pure; exported for tests. */
export function pickRent(table: RentTable, town: string, flatType: string): TownRent {
  const got = (table.towns[townKey(town)] ?? []).find(([, rent]) => rent !== null);
  return { town: town.trim().toUpperCase(), flatType: flatType.trim().toUpperCase(), quarter: got?.[0] ?? null, rent: got?.[1] ?? null, latest: table.latest };
}

/**
 * HDB's median rent for a flat type in a town, from the latest of `quarters`
 * ("2026-Q3") that has one. One datastore search per flat type covers every
 * town, so the same answer serves every block; kept on the device for a day.
 * `not-found` for a type the rent data does not cover (studio, multi-generation).
 */
export function townRent(town: string, flatType: string, quarters: readonly string[], options: { signal?: AbortSignal } = {}): Promise<Result<TownRent>> {
  const type = rentFlatType(flatType);
  if (!town.trim() || !type || !quarters.length || !quarters.every((q) => /^\d{4}-Q[1-4]$/.test(q))) return Promise.resolve({ status: 'not-found' });
  const key = `rent:${type}|${quarters.join(',')}`;
  const answer = (r: Result<RentTable>): Result<TownRent> => (r.status === 'ok' ? { status: 'ok', data: pickRent(r.data, town, flatType), fetchedAt: r.fetchedAt } : r);
  const hit = fromCache<RentTable>(key);
  if (hit) return Promise.resolve(answer(hit));
  return shared<RentTable>(
    key,
    async (signal) => {
      const r = await datastore(RENT_RESOURCE, { filters: JSON.stringify({ flat_type: type, quarter: [...quarters] }), limit: '1000' }, signal);
      if (!r.ok) return r.result;
      const table = rentTable(r.records);
      cachePut(key, table, RENT_TTL_MS, true);
      return { status: 'ok', data: table, fetchedAt: Date.now() };
    },
    options.signal
  ).then(answer);
}
