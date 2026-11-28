import { bearingDiff, facadeFacing } from '../data/facades';
import type { Facade } from '../data/types';
import type { Lens } from '../engine/Viewer';

/**
 * The link is the flat. Everything that decides what is on screen is written
 * into the address as the person uses the app (src/lib/share/link.svelte.ts,
 * with history.replaceState, so a drag is not a history entry), and read back
 * here when a link is opened, so whoever opens it lands on the same view.
 *
 * Names are only ever added, never renamed or given a new meaning, so every
 * link ever sent keeps working. Anything that does not read cleanly is
 * dropped, never guessed at: a link can come from anywhere.
 *
 * A place, which opens on the block with these chosen:
 *
 *   ?postal=121440   a block by postal code (121440 is the bundled demo block, which needs no network)
 *   ?storey=25       the storey
 *   ?side=295        bearing of the side of the block the living room faces, degrees
 *   ?at=40           where along that side the flat is, per cent from its left end seen from outside; 50 when left out
 *   ?face=2          which side, when another faces within a degree or so the same way: its place in facades(),
 *                    used only if that side does face `side`
 *   ?type=4          flat type: 1 to 5, e for executive, m for multi-generation
 *   ?layout=bto-3room-68  the typical layout it was shown with, kept if it is a layout of that type
 *   ?mirror=1        the flat the other way round
 *   ?demo=1          the bundled block, 440A Clementi Ave 3
 *
 * The flat. A link that names a lens is a link to the flat: it lands on the
 * finished model, with no opening sequence (and with a place, no block stage).
 *
 *   ?lens=sun        space | sun | rules
 *   ?m=990           minutes of the day (990 is 4:30 pm)
 *   ?month=5         0 to 11; the day is always the 21st; June when left out
 *   ?bare=1          unfurnished
 *   ?wall=p-beds     a wall chosen in the Rules lens (implies lens=rules)
 *   ?removed=a,b     walls taken down in the Rules lens, by id
 *   ?walk=living     inside a room (?walk=1 for the front door)
 *   ?facing=295      the typical flat only: bearing of the top of the plan, degrees
 *   ?skip=1          land on the finished model whatever else is asked
 *
 * Inside Telegram a Mini App link carries the same query packed into
 * ?tgWebAppStartParam= (see packQuery); it is unpacked here and read the same way.
 *
 *   /?postal=121440&storey=25&side=295&type=4&lens=sun&m=990
 */
export interface Params {
  skip: boolean;
  lens: Lens | null;
  minutes: number | null;
  month: number | null;
  facing: number | null;
  bare: boolean;
  wall: string | null;
  /** Walls taken down in the Rules lens, by id, in the order they were taken down. */
  removed: string[];
  walk: string | null;
  demo: boolean;
  postal: string | null;
  storey: number | null;
  side: number | null;
  /** Where along the side the flat is, 0 to 1, from the side's `a` end (the left, seen from outside). */
  along: number | null;
  /** Which side, by its place in facades(block.footprint), when the bearing alone would pick another. */
  face: number | null;
  /** In the resale data's words: "4 ROOM", "EXECUTIVE". */
  type: string | null;
  /** A template id, as templateById takes it. */
  layout: string | null;
  mirror: boolean;
}

/** A link to write: any part of Params; null, false, empty and the defaults are left out. */
export type LinkParams = Partial<Params>;

const LENSES: readonly Lens[] = ['space', 'sun', 'rules'];
/** Wall, room and layout ids: what the plan format and the template library use. Anything else is not ours. */
const ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,47}$/;
/** More walls than any flat has. */
const MOST_REMOVED = 64;
/** June, when a link leaves the month out. */
export const DEFAULT_MONTH = 5;

function int(value: string | null, min: number, max: number): number | null {
  if (value === null || !/^\s*-?\d+(\.\d+)?\s*$/.test(value)) return null;
  const n = Math.round(Number(value));
  return n >= min && n <= max ? n : null;
}

function id(value: string | null): string | null {
  const v = value?.trim() ?? '';
  return ID.test(v) ? v : null;
}

/** "4", "4-room" or "4 ROOM" to "4 ROOM"; "e" or "executive" to "EXECUTIVE"; "m" to "MULTI-GENERATION". */
function flatType(value: string | null): string | null {
  const v = value?.trim().toUpperCase().replace(/[-_\s]+/g, ' ') ?? '';
  const n = v.match(/^([1-5])( ?ROOM)?$/);
  if (n) return `${n[1]} ROOM`;
  if (v === 'E' || v === 'EXEC' || v === 'EXECUTIVE') return 'EXECUTIVE';
  return v === 'M' || v === 'MULTI GENERATION' ? 'MULTI-GENERATION' : null;
}

/** "4 ROOM" as a link writes it: "4"; "EXECUTIVE": "e"; "MULTI-GENERATION": "m". */
function typeKey(type: string): string | null {
  const t = flatType(type);
  if (!t) return null;
  return t === 'EXECUTIVE' ? 'e' : t === 'MULTI-GENERATION' ? 'm' : t[0];
}

/** Six digits, as written on an envelope ("S121440" too); five are a code whose leading zero was lost. */
function postal(value: string | null): string | null {
  const v = value?.trim().replace(/^S/i, '') ?? '';
  return /^\d{5,6}$/.test(v) ? v.padStart(6, '0') : null;
}

function ids(value: string | null): string[] {
  if (!value) return [];
  const out: string[] = [];
  for (const part of value.split(',')) {
    const v = id(part);
    if (v && !out.includes(v)) out.push(v);
    if (out.length >= MOST_REMOVED) break;
  }
  return out;
}

// ── The side a link names ───────────────────────────────────────────────────

/**
 * How near two bearings are to count as "facing the same way" for a link. A
 * link writes whole degrees, so the side it was made on reads back within
 * half a degree of its own bearing.
 */
export const SAME_WAY = 1;

/**
 * The side of a block a link names: the side at `face` if it faces `bearing`,
 * else whichever side faces `bearing` most nearly. A footprint with two
 * parallel sides (an L block's arms, a courtyard) has two answers for one
 * bearing, and `face` says which. A `face` that no longer faces that way
 * (the footprints were rebuilt since the link was made) is ignored.
 */
export function sideOf(sides: Facade[], bearing: number, face?: number | null): Facade | null {
  const named = face !== null && face !== undefined ? sides[face] : undefined;
  if (named && bearingDiff(named.bearing, bearing) <= SAME_WAY) return named;
  return facadeFacing(sides, bearing);
}

/**
 * The same side of the same footprint. Lists of sides are worked out afresh
 * in several places (the session, the engine's block), so a side is matched
 * by where it is, not by which copy it is.
 */
function sameSide(a: Facade, b: Facade): boolean {
  return a === b || (a.part === b.part && a.ring === b.ring && a.bearing === b.bearing && a.a[0] === b.a[0] && a.a[1] === b.a[1] && a.b[0] === b.b[0] && a.b[1] === b.b[1]);
}

/**
 * What a link needs to name `side` among `sides`: its place in the list, or
 * null when its bearing alone, rounded as a link rounds it, already finds it.
 */
export function faceOf(sides: Facade[], side: Facade): number | null {
  const at = sides.findIndex((s) => sameSide(s, side));
  if (at < 0) return null;
  return facadeFacing(sides, Math.round(side.bearing) % 360) === sides[at] ? null : at;
}

// ── Telegram's start parameter ──────────────────────────────────────────────

/**
 * A query string packed for Telegram's `startapp`, which takes only letters,
 * digits, _ and -, up to 512 of them: base64url, unpadded. Null if it would
 * not fit.
 */
export function packQuery(query: string): string | null {
  const bytes = new TextEncoder().encode(query.replace(/^\?/, ''));
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  const packed = btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return packed.length <= 512 ? packed : null;
}

/** The inverse of packQuery; null for anything that is not one. */
export function unpackQuery(packed: string): string | null {
  if (!/^[A-Za-z0-9_-]{1,512}$/.test(packed)) return null;
  try {
    const bin = atob(packed.replace(/-/g, '+').replace(/_/g, '/'));
    const query = new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
    // A packed query is ours: plain name=value pairs, nothing else.
    return /^[\w.,=&%-]*$/.test(query) ? query : null;
  } catch {
    return null;
  }
}

// ── Reading ─────────────────────────────────────────────────────────────────

export function readParams(search: string = location.search): Params {
  let q = new URLSearchParams(search);
  // Opened as a Telegram Mini App: the flat is in the start parameter.
  const start = q.get('tgWebAppStartParam');
  const unpacked = start ? unpackQuery(start) : null;
  if (unpacked !== null) q = new URLSearchParams(unpacked);
  const lens = q.get('lens') as Lens | null;
  const wall = id(q.get('wall'));
  const walk = id(q.get('walk'));
  const asked = lens && LENSES.includes(lens) ? lens : null;
  const at = int(q.get('at'), 0, 100);
  const side = int(q.get('side'), 0, 360);
  return {
    // A link that names a state means "show me that", not "show me the poster".
    skip: q.get('skip') === '1' || !!wall || !!walk || !!asked,
    lens: wall ? 'rules' : asked,
    minutes: int(q.get('m'), 0, 1440),
    month: int(q.get('month'), 0, 11),
    facing: int(q.get('facing'), 0, 359),
    bare: q.get('bare') === '1',
    wall,
    removed: ids(q.get('removed')),
    walk,
    demo: q.get('demo') === '1',
    postal: postal(q.get('postal')),
    storey: int(q.get('storey'), 1, 60),
    side: side === null ? null : side % 360,
    along: at === null ? null : at / 100,
    face: int(q.get('face'), 0, 99),
    type: flatType(q.get('type')),
    layout: id(q.get('layout')),
    mirror: q.get('mirror') === '1'
  };
}

// ── Writing ─────────────────────────────────────────────────────────────────

/**
 * The query for a link, without the "?": short, in a fixed order (the
 * place, then the flat), with every default left out, so the same view always
 * writes the same link. readParams(writeParams(p)) gives p back, rounded as a
 * link rounds it (whole degrees, whole minutes, along to a per cent).
 */
export function writeParams(p: LinkParams): string {
  const out: [string, string][] = [];
  const put = (name: string, value: string | number | null | undefined) => {
    if (value !== null && value !== undefined && value !== '') out.push([name, String(value)]);
  };
  const deg = (n: number | null | undefined) => (n === null || n === undefined || !Number.isFinite(n) ? null : ((Math.round(n) % 360) + 360) % 360);

  if (p.demo && !p.postal) put('demo', 1);
  put('postal', p.postal ? postal(p.postal) : null);
  put('storey', p.storey ? Math.round(p.storey) : null);
  put('side', deg(p.side));
  if (p.side !== null && p.side !== undefined && p.along !== null && p.along !== undefined && Number.isFinite(p.along)) {
    const at = Math.round(Math.min(1, Math.max(0, p.along)) * 100);
    if (at !== 50) put('at', at);
  }
  if (p.side !== null && p.side !== undefined) put('face', p.face !== null && p.face !== undefined && p.face >= 0 ? Math.round(p.face) : null);
  put('type', p.type ? typeKey(p.type) : null);
  put('layout', id(p.layout ?? null));
  if (p.mirror) put('mirror', 1);

  put('lens', p.lens && LENSES.includes(p.lens) ? p.lens : null);
  put('m', p.minutes === null || p.minutes === undefined ? null : Math.min(1440, Math.max(0, Math.round(p.minutes))));
  if (p.month !== null && p.month !== undefined && Math.round(p.month) !== DEFAULT_MONTH) put('month', ((Math.round(p.month) % 12) + 12) % 12);
  if (p.bare) put('bare', 1);
  put('wall', id(p.wall ?? null));
  const removed = (p.removed ?? []).filter((w) => ID.test(w));
  if (removed.length) put('removed', [...new Set(removed)].slice(0, MOST_REMOVED).join(','));
  put('walk', id(p.walk ?? null));
  // The typical flat turns; a flat on a real block faces the way its side does.
  if (!p.postal && !p.demo) put('facing', deg(p.facing));
  if (p.skip && !p.lens && !p.wall && !p.walk) put('skip', 1);

  // URLSearchParams would write "," as "%2C"; every value here is already plain.
  return out.map(([k, v]) => `${k}=${encodeURIComponent(v).replace(/%2C/g, ',')}`).join('&');
}
