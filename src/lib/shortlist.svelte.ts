import { untrack } from 'svelte';
import type { AddressHit } from './data';
import { briefOf, type Brief } from './sg/outlook';
import type { DaySun } from './sg/shade';
import { faceOf, readParams, writeParams, type LinkParams } from './ui/params';
import { ok } from './ui/place';
import { leaseKnown, leaseOf, thisMonth, typeSales, type Lease, type LeaseKnown, type YearMonth } from './ui/sales';
import type { Arrival, Session } from './ui/session.svelte';

/**
 * The shortlist: flats a person has saved to come back to and compare, and
 * the last flat they looked at. It lives on their device only, in the
 * browser's local storage; nothing of it is sent anywhere. A blocked or full
 * store never breaks the app: the list then lasts for the visit.
 *
 * A flat is named in the words the shareable link uses (ui/params.ts): its
 * postal code, storey, side, flat type, layout and mirroring. Beside the
 * name, each saved flat keeps what the comparison shows, as it stood when the
 * flat was last on screen: the address, the type and size, the asking price
 * given, the block's last sale of that type, the lease, which way the living
 * room faces, what it looks at, and its afternoon sun with the neighbouring blocks and the
 * corridor above counted (sg/shade.ts). So the list opens at once, offline, without asking any
 * service again, and says how fresh it is.
 *
 * The top bar's Save button calls toggle and reads has; the shortlist sheet
 * reads list; the poster reads list and last; App.svelte calls seen.
 */

export interface SavedPlace {
  postal: string;
  /** As HDB writes them: "525B", "PASIR RIS ST 51". */
  blk: string;
  road: string;
  lat: number;
  lng: number;
}

/** The living room's direct sun after 1 pm, solar noon here, through the year. */
export interface AfternoonSun {
  /** Months, 0 to 11, with any. */
  months: number[];
  /** The most minutes of it in one day (the 21st of `month`). */
  most: number;
  month: number;
  /** The blocks round the flat were counted; false for the typical flat, which stands on its own. */
  placed: boolean;
  /** Some of it rests on a neighbouring block's estimated height. */
  guess: boolean;
  /** The edition of the sun model it was worked out with (SUN_EDITION); missing in a figure saved before the corridor above was counted. */
  edition?: number;
}

export interface SavedSale {
  price: number;
  /** "2026-03". */
  month: string;
  /** "07 TO 09", as HDB publishes it. */
  storeys: string;
  area: number;
}

/** One flat on the shortlist. */
export interface Saved {
  /** The flat in the link's words; two saves of the same flat have the same key. */
  key: string;
  savedAt: number;
  /** When it was last on screen, which is when the facts below were read. */
  seenAt: number;
  /** Null for the typical flat. */
  place: SavedPlace | null;
  storey: number | null;
  /** In the resale data's words: "4 ROOM". */
  flatType: string;
  model: string | null;
  /** m²: the type's usual floor area in the block's records (`recorded`), else the typical layout's. */
  area: number;
  recorded: boolean;
  mirrored: boolean;
  /** S$, as the person gave it. */
  asking: number | null;
  /** The block's latest resale of this flat type, and how many there have been since January 2017. */
  lastSale: SavedSale | null;
  sales: number;
  /** The year the 99-year lease began, from the resale records; never the year the block was completed. */
  leaseStart: number | null;
  /** The lease as ui/sales.ts leaseOf read it from the records, end month and all; missing in flats saved before it was kept. */
  lease?: LeaseKnown | null;
  completed: number | null;
  /** Bearing the living room's window looks out on, and its compass point. */
  facing: { deg: number; point: string };
  /** Null until worked out (it takes a moment; see refresh). */
  sun: AfternoonSun | null;
  /** What the living room looks at from the storey; null for the typical flat, which stands in no block; missing in flats saved before it was kept. */
  view?: Brief | null;
}

const KEY = 'blk:shortlist';
const VERSION = 1;
/** More than anyone views; past it the oldest saved flat makes room. */
const MOST = 40;
/** Solar noon here is near 1 pm. */
const NOON = 13 * 60;
/**
 * The edition of the sun model a saved figure comes from: 2 counts the
 * corridor above a window on the common corridor (sg/shade.ts). A figure from
 * an earlier edition is dropped when the list is read back, and worked out
 * again the next time the flat is on screen, so the list never shows hours of
 * sun the flat itself no longer gives.
 */
const SUN_EDITION = 2;
// ── Storage ─────────────────────────────────────────────────────────────────

export type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
let storageOverride: StorageLike | null | undefined;

/** Tests: use this storage instead of the browser's; null means none. Undefined restores the browser's. */
export function setShortlistStorage(storage: StorageLike | null | undefined): void {
  storageOverride = storage;
}

function storage(): StorageLike | null {
  if (storageOverride !== undefined) return storageOverride;
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    // Merely reading `localStorage` throws when storage is blocked.
    return null;
  }
}

const isText = (v: unknown): v is string => typeof v === 'string';
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
/** Missing, null, or a value of this shape: fields added after the first version are missing in older records. */
const maybe = (v: unknown, ok: (v: unknown) => boolean): boolean => v === undefined || v === null || ok(v);

function isPlace(v: unknown): v is SavedPlace {
  const p = v as Partial<SavedPlace>;
  return typeof v === 'object' && v !== null && isText(p.postal) && isText(p.blk) && isText(p.road) && isNum(p.lat) && isNum(p.lng);
}

/**
 * A record read back from the store, checked down to every field the list and
 * the poster read, so one damaged or hand-edited record is dropped instead of
 * breaking the page that shows it.
 */
function isSaved(x: unknown): x is Saved {
  if (typeof x !== 'object' || x === null) return false;
  const s = x as Partial<Saved>;
  const sun = s.sun as Partial<AfternoonSun> | null | undefined;
  const sale = s.lastSale as Partial<SavedSale> | null | undefined;
  const lease = s.lease as Partial<LeaseKnown> | null | undefined;
  const view = s.view as Partial<Brief> | null | undefined;
  return (
    isText(s.key) &&
    isNum(s.savedAt) &&
    isText(s.flatType) &&
    isNum(s.area) &&
    typeof s.facing === 'object' &&
    s.facing !== null &&
    isNum(s.facing.deg) &&
    isText(s.facing.point) &&
    maybe(s.place, isPlace) &&
    maybe(s.storey, isNum) &&
    maybe(s.asking, isNum) &&
    maybe(s.leaseStart, isNum) &&
    maybe(s.completed, isNum) &&
    maybe(s.model, isText) &&
    maybe(sun, () => Array.isArray(sun!.months) && sun!.months.every(isNum) && isNum(sun!.most) && isNum(sun!.month)) &&
    maybe(sale, () => isNum(sale!.price) && isText(sale!.month) && isText(sale!.storeys)) &&
    maybe(lease, () => isNum(lease!.start) && maybe(lease!.end, isText)) &&
    maybe(view, () => isText(view!.line))
  );
}

/** A saved flat with its sun dropped if an earlier edition of the sun model worked it out (SUN_EDITION). */
const current = (s: Saved): Saved => (s.sun && s.sun.edition !== SUN_EDITION ? { ...s, sun: null } : s);

/** What the store holds, read back; anything unreadable or of another version is nothing. */
export function readStore(raw: string | null): { list: Saved[]; last: Saved | null } {
  try {
    const o = raw ? (JSON.parse(raw) as { v?: unknown; list?: unknown; last?: unknown }) : null;
    if (!o || o.v !== VERSION) return { list: [], last: null };
    return { list: Array.isArray(o.list) ? o.list.filter(isSaved).map(current) : [], last: isSaved(o.last) ? current(o.last) : null };
  } catch {
    return { list: [], last: null };
  }
}

// ── The flat on screen ──────────────────────────────────────────────────────

/** The flat on screen in the link's words: everything that makes it this flat, and nothing about the view. */
export function flatParams(session: Session): LinkParams | null {
  const place = session.place;
  if (place && place.hit.postal) {
    const side = session.facade;
    if (!side || !session.option) return null;
    return {
      postal: place.hit.postal,
      storey: session.storey,
      side: side.bearing,
      along: session.along,
      face: faceOf(session.sides, side),
      type: session.option.flatType,
      layout: session.candidate?.template.id ?? null,
      mirror: session.mirrored
    };
  }
  return { facing: session.bearing };
}

export function flatKey(session: Session): string | null {
  const p = flatParams(session);
  return p ? writeParams(p) : null;
}

/** The living room's afternoon sun over a year of days (sg/shade.ts sunYear). Null when the flat has no windowed living room. */
export function afternoonOf(year: readonly DaySun[], room: string | null, placed: boolean): AfternoonSun | null {
  if (!room) return null;
  const out: AfternoonSun = { months: [], most: 0, month: 5, placed, guess: false, edition: SUN_EDITION };
  let seen = false;
  year.forEach((d, m) => {
    const r = d.rooms.find((x) => x.room === room);
    if (!r) return;
    seen = true;
    if (r.guess) out.guess = true;
    let after = 0;
    for (const [a, b] of r.spans) after += Math.max(0, b - Math.max(a, NOON));
    if (after > 0) out.months.push(d.date.month ?? m);
    if (after > out.most) {
      out.most = after;
      out.month = d.date.month ?? m;
    }
  });
  return seen ? out : null;
}

/** A saved flat's lease, counted at `now` the one way Blk counts a lease (ui/sales.ts leaseOf); a flat saved before the end month was kept counts from its start year. */
export function savedLease(s: Pick<Saved, 'lease' | 'leaseStart'>, now: YearMonth = thisMonth()): Lease | null {
  return leaseOf(s.lease ?? (s.leaseStart ? { start: s.leaseStart, end: null } : null), now);
}

/**
 * What the comparison shows for the flat on screen, now. With `sun`, its
 * afternoon sun is worked out too, from the session's year (some tens of
 * milliseconds the first time); without, `sun` is kept from `before`.
 */
export function savedOf(session: Session, { now = Date.now(), sun = true, before = null }: { now?: number; sun?: boolean; before?: Saved | null } = {}): Saved | null {
  const key = flatKey(session);
  if (!key) return null;
  const hit = session.place?.hit ?? null;
  const resales = ok(session.place?.resales);
  const facts = ok(session.place?.facts);
  const type = session.option?.flatType ?? session.template.flatType;
  // Every sale since January 2017, as the Sales sheet reads them: the type's last sale may be older than the block's newest 30.
  const last = typeSales(resales, type)[0];
  const living = session.plan.rooms.find((r) => /living/i.test(r.name))?.id ?? null;
  return {
    key,
    savedAt: before?.savedAt ?? now,
    seenAt: now,
    place: hit ? { postal: hit.postal, blk: hit.blk, road: hit.road, lat: hit.lat, lng: hit.lng } : null,
    storey: hit ? session.storey : null,
    flatType: type,
    model: session.option?.model ?? null,
    area: session.option?.areaSqm ?? session.plan.areaSqm,
    recorded: !!session.option?.areaSqm,
    mirrored: session.mirrored,
    asking: session.asking ?? before?.asking ?? null,
    lastSale: last ? { price: last.price, month: last.month, storeys: last.storeyRange, area: last.floorArea } : null,
    sales: resales?.layouts.filter((l) => l.flatType === type).reduce((n, l) => n + l.count, 0) ?? 0,
    leaseStart: resales?.leaseStart ?? null,
    lease: leaseKnown(leaseOf(resales, thisMonth(new Date(now)))),
    completed: facts?.yearCompleted || null,
    facing: { deg: session.facing.deg, point: session.facing.point },
    sun: sun ? afternoonOf(session.year, living, session.placed) : (before?.sun ?? null),
    view: briefOf(session.outlook, session.plan, living)
  };
}

/** What opening a saved flat takes: its block, and what to choose there, as a link would. Null for the typical flat. */
export function arrivalOf(s: Saved): { hit: AddressHit; want: Arrival } | null {
  if (!s.place) return null;
  const p = readParams(`?${s.key}`);
  const { postal, blk, road, lat, lng } = s.place;
  return {
    hit: { blk, road, building: '', postal, lat, lng, address: [blk, road, 'SINGAPORE', postal].filter(Boolean).join(' ') },
    want: { storey: p.storey, side: p.side, face: p.face, along: p.along, type: p.type, layout: p.layout, mirrored: p.mirror, asking: s.asking }
  };
}

/** The facts that change between two looks at one flat, to tell whether a fresh copy is worth writing. */
const sameFacts = (a: Saved, b: Saved) =>
  JSON.stringify({ ...a, savedAt: 0, seenAt: 0 }) === JSON.stringify({ ...b, savedAt: 0, seenAt: 0 });

// ── The list ────────────────────────────────────────────────────────────────

class Shortlist {
  /** Newest first. */
  list = $state.raw<Saved[]>([]);
  /** The last flat on a real block that was on screen, saved or not. */
  last = $state.raw<Saved | null>(null);
  /** Opens a saved flat; the poster sets it while it is up. Without one, the flat's link is opened instead. */
  opener: ((s: Saved) => void) | null = null;

  #refresh: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    this.load();
    // Another tab of Blk saved or removed a flat.
    if (typeof window !== 'undefined') window.addEventListener('storage', (e) => e.key === KEY && this.load());
  }

  load(): void {
    let raw: string | null = null;
    try {
      raw = storage()?.getItem(KEY) ?? null;
    } catch {
      raw = null;
    }
    const { list, last } = readStore(raw);
    this.list = list;
    this.last = last;
  }

  #write(): void {
    const body = JSON.stringify({ v: VERSION, list: this.list, last: this.last });
    try {
      storage()?.setItem(KEY, body);
    } catch {
      // Full or refused: the list lasts for this visit.
    }
  }

  /** Whether the flat on screen is saved. */
  has(session: Session): boolean {
    const key = flatKey(session);
    return !!key && this.list.some((s) => s.key === key);
  }

  /** Saves the flat on screen, or removes it if it is already saved. */
  toggle(session: Session): void {
    const key = flatKey(session);
    if (!key) return;
    if (this.list.some((s) => s.key === key)) return this.remove(key);
    const saved = savedOf(session);
    if (!saved) return;
    this.list = [saved, ...this.list].slice(0, MOST);
    this.#write();
  }

  remove(key: string): void {
    this.list = this.list.filter((s) => s.key !== key);
    this.#write();
  }

  /** The asking price of a saved flat, given or corrected in the list; null takes it away. */
  setAsking(key: string, asking: number | null): void {
    this.list = this.list.map((s) => (s.key === key ? { ...s, asking } : s));
    this.#write();
  }

  /**
   * The flat on screen, as App.svelte sees it: kept as the last flat looked
   * at, and when it is saved, its saved facts brought up to date (an asking
   * price given since, the neighbours' heights arriving). The sun is worked
   * out a moment later, off the push into the flat.
   */
  seen(session: Session): void {
    if ((session.stage !== 'explore' && session.stage !== 'walk') || !session.place) return;
    const now = untrack(() => this.last);
    const fresh = savedOf(session, { sun: false, before: now?.key === flatKey(session) ? now : null });
    if (!fresh) return;
    untrack(() => {
      if (!this.last || this.last.key !== fresh.key || !sameFacts(this.last, fresh)) {
        this.last = fresh;
        this.#write();
      }
      if (!this.list.some((s) => s.key === fresh.key)) return;
      clearTimeout(this.#refresh);
      this.#refresh = setTimeout(() => this.refresh(session, fresh.key), 1200);
    });
  }

  /** Brings a saved flat's facts up to date from the session, if it is still the flat on screen. */
  refresh(session: Session, key: string): void {
    const before = this.list.find((s) => s.key === key);
    if (!before || flatKey(session) !== key) return;
    const fresh = savedOf(session, { before });
    if (!fresh || sameFacts(before, fresh)) return;
    this.list = this.list.map((s) => (s.key === key ? fresh : s));
    this.#write();
  }

  /** Opens a saved flat: from the poster, by the way it opens any block; from anywhere else, by its link. */
  open(s: Saved): void {
    if (this.opener) return this.opener(s);
    location.assign(`?${s.key}`);
  }
}

export const shortlist = new Shortlist();
