import type { Wall } from '../plan/types';
import { CAVEAT, flatAge, OLDER_NOTE, verdictFor, wallPlace } from '../sg/rules';
import { isCorridorAbove } from '../sg/shade';
import { clock } from '../sg/solar';
import { MONTHS_LONG, clockRange, joinList } from '../ui/format';
import { roadName, typeWords } from '../ui/place';
import type { Session } from '../ui/session.svelte';
import { blockerName } from '../ui/sunText';

/**
 * What Blk says when a flat is sent: the caption under the picture, and the
 * message that goes with the link. Written for the lens in use, in plain
 * words a parent would read, and only from what the screen already says:
 * the sun as the Sun lens works it out, a wall's verdict as the Rules lens
 * gives it. Nothing here is new information, so nothing here can disagree
 * with the app.
 */

/** A piece of a line, so figures can be set in the mono face. */
export interface Run {
  text: string;
  mono?: boolean;
}

export interface Caption {
  /** "Blk 440A Clementi Ave 3", or for the typical flat "Typical 4-room BTO flat". */
  title: string;
  /** "Storey 25 · 3-room · 69 m²", with its figures marked. */
  flat: Run[];
  /** What the picture shows, for the lens in use: the sun at this minute, a wall's verdict, the layout. */
  line: string;
  /** The standing qualifier for the layout: it is typical, not this flat's own plan. */
  note: string;
}

const COMPASS: Record<string, string> = {
  N: 'north',
  NNE: 'north-north-east',
  NE: 'north-east',
  ENE: 'east-north-east',
  E: 'east',
  ESE: 'east-south-east',
  SE: 'south-east',
  SSE: 'south-south-east',
  S: 'south',
  SSW: 'south-south-west',
  SW: 'south-west',
  WSW: 'west-south-west',
  W: 'west',
  WNW: 'west-north-west',
  NW: 'north-west',
  NNW: 'north-north-west'
};

/** "WNW" as it is said: "west-north-west". */
export function compassWords(point: string): string {
  return COMPASS[point] ?? point;
}

/** Solar noon here is near 1 pm: sun before it is the morning's. */
const NOON = 13 * 60;

function lower(s: string): string {
  return s ? s[0].toLowerCase() + s.slice(1) : s;
}

function capital(s: string): string {
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}

/** A time range as clockRange writes it: "1:40 – 4:25 pm", "11:20 am – 1:05 pm". */
const RANGE = /\b(\d{1,2}:\d{2})( [ap]m)? – (\d{1,2}:\d{2}) ([ap]m)\b/g;

/**
 * Each time range in a message held on one line with no-break spaces, so a
 * chat never breaks "1:40" from "– 4:25 pm". Only the spaces inside a range
 * change: the words round it are left as they are.
 */
export function rangesHeld(text: string): string {
  return text.replace(RANGE, (_, a: string, half: string | undefined, b: string, half2: string) => `${a}${half ? ` ${half.trim()}` : ''} – ${b} ${half2}`);
}

/** A room as a sentence names it: "the living room", "the master bedroom", "bedroom 2". */
function roomWords(name: string): string {
  // WC stays an abbreviation in a sentence: "the WC", "the bath/WC 2".
  const n = name.toLowerCase().replace(/\bwc\b/g, 'WC');
  if (n === 'living' || n === 'living room') return 'the living room';
  if (/^bedroom \d+$/.test(n)) return n;
  return `the ${n}`;
}

/** The block and street, as the address is written: "Blk 440A Clementi Ave 3". Null for the typical flat. */
export function placeName(session: Session): string | null {
  const hit = session.place?.hit;
  if (!hit) return null;
  const road = hit.road ? roadName(hit.road) : '';
  return road ? `Blk ${hit.blk} ${road}` : `Blk ${hit.blk}`;
}

/** The flat's type in words: the block's own type when chosen, else the layout's ("4-room"). */
function typeOf(session: Session): string {
  return session.option ? typeWords(session.option.flatType) : session.plan.title;
}

/** Its floor area: the block's records when they give one, else the layout's. */
function areaOf(session: Session): number {
  return session.option?.areaSqm ?? session.plan.areaSqm;
}

/** "Typical layout", or "Closest typical layout" when the stand-in is not drawn for this type and size. */
function layoutWords(session: Session): string {
  return session.candidate && session.candidate.fit !== 'good' ? 'Closest typical layout' : 'Typical layout';
}

// ── The sun ─────────────────────────────────────────────────────────────────

/**
 * The chosen day for the living room (or the first room the sun reaches),
 * for a message: "In June the living room gets direct afternoon sun
 * 1:20 – 4:25 pm, then Blk 440B shades it." A living room the corridor above
 * keeps all sun out of that day is said to be shaded by it, in this layout:
 * "In December no direct sun comes into the living room, which the corridor
 * above shades in this layout; bedroom 1 gets ..."
 */
export function sunDayWords(session: Session): string {
  const month = MONTHS_LONG[session.month];
  const plan = session.plan;
  const day = session.day;
  const byRoom = new Map(day.rooms.map((r) => [r.room, r]));
  const living = plan.rooms.find((r) => /living/i.test(r.name));
  const order = [...(living ? [living] : []), ...plan.rooms.filter((r) => r !== living)];
  const lit = order.find((r) => (byRoom.get(r.id)?.spans.length ?? 0) > 0);
  // The corridor above, when it keeps sun out of the living room this day.
  const above = living ? byRoom.get(living.id)?.shaded.find((s) => isCorridorAbove(s.by))?.by : undefined;
  if (!lit) return above ? `In ${month} no direct sun comes into any room: ${blockerName(above)} shades the living room in this layout.` : `In ${month} no direct sun comes into any room.`;
  const rd = byRoom.get(lit.id)!;
  const spans = rd.spans;
  const all = spans.reduce((s, [a, b]) => s + (b - a), 0);
  const morning = spans.reduce((s, [a, b]) => s + ((a + b) / 2 < NOON ? b - a : 0), 0);
  const part = morning >= 0.8 * all ? 'morning ' : morning <= 0.2 * all ? 'afternoon ' : '';
  const last = spans[spans.length - 1][1];
  const after = rd.shaded.find((s) => s.from === last);
  const by = after ? `, then ${blockerName(after.by)}${isCorridorAbove(after.by) || after.by.known ? '' : ' (its height estimated)'} shades it` : '';
  const when = joinList(spans.slice(0, 3).map(([a, b]) => clockRange(a, b)));
  const shut = above ? `, which ${blockerName(above)} shades in this layout` : '';
  const none = living && lit !== living ? `no direct sun comes into the living room${shut}; ${roomWords(lit.name)} gets` : `${roomWords(lit.name)} gets`;
  return `In ${month} ${none} direct ${part}sun ${when}${by}.`;
}

/** The sun at the minute on screen, for the caption: "4:30 pm, 21 June. Blk 440B shades the living room now." */
export function sunNowWords(session: Session): string {
  return `${clock(session.minutes)}, 21 ${MONTHS_LONG[session.month]}. ${session.summary}`;
}

// ── A wall ──────────────────────────────────────────────────────────────────

/**
 * Where a wall is, inside a sentence: the Rules lens's "Between Kitchen and
 * Hallway" as "between the kitchen and the hallway".
 */
export function wallWhere(session: Session, wall: Wall): string {
  const where = wallPlace(session.plan, wall);
  const m = where.match(/^(Between|Along) (.+)$/);
  if (!m) return lower(where);
  // "Along 4 rooms" stays as it is; names become a sentence's.
  if (/^\d+ rooms$/.test(m[2])) return lower(where);
  return `${m[1].toLowerCase()} ${joinList(m[2].split(/, | and /).map(roomWords))}`;
}

/**
 * "Partition wall between the master bedroom and bedroom 2: can come down, with an HDB permit." The verdict the
 * Rules panel gives this wall in this flat: with the plan, so a wall between a kitchen and a bedroom keeps the gas
 * condition, and with the flat's age, so an older flat's verdict says it is less certain. Null for a wall with no verdict.
 */
export function wallWords(session: Session, wall: Wall): string | null {
  const verdict = verdictFor(wall, session.plan, flatAge(session.facts?.yearCompleted, session.template.lease));
  if (!verdict) return null;
  const place = wallWhere(session, wall);
  return `${verdict.title}${place ? ` ${place}` : ''}: ${lower(verdict.chip)}.${verdict.certain ? '' : ` ${OLDER_NOTE}`}`;
}

// ── The layout ──────────────────────────────────────────────────────────────

/** Which way the living room looks out: "the living room faces NNW (328°)", or spoken, "north-north-west (328°)". */
function facingWords(session: Session, spoken: boolean): string {
  const f = session.facing;
  const room = f.room === 'Living room' ? 'the living room' : roomWords(f.room);
  return `${room} faces ${spoken ? compassWords(f.point) : f.point} (${f.deg}°)`;
}

/**
 * The layout as shown: "Typical layout of 68 m², furnished. The living room
 * faces NNW (328°)." The typical flat's name already says what it is, so it
 * is only "Furnished. The living room faces WNW (295°)."
 */
export function spaceWords(session: Session, spoken = false): string {
  const kept = session.furnished ? 'furnished' : 'bare, as HDB hands it over';
  const shown = session.place ? `${layoutWords(session)} of ${session.plan.areaSqm} m², ${kept}` : capital(kept);
  return `${shown}. ${capital(facingWords(session, spoken))}.`;
}

/** The typical flat's name: "Typical 4-room BTO flat". */
function typicalName(session: Session): string {
  return `Typical ${typeOf(session)} ${/BTO/.test(session.plan.subtitle) ? 'BTO ' : ''}flat`;
}

// ── Together ────────────────────────────────────────────────────────────────

/** What the picture shows, for the lens in use. */
function lensLine(session: Session): string {
  if (session.lens === 'sun') return sunNowWords(session);
  if (session.lens === 'rules') {
    const w = session.wall ? wallWords(session, session.wall) : null;
    return w ?? 'Each wall coloured by what HDB allows: green can usually go with a permit, red cannot be hacked.';
  }
  return spaceWords(session);
}

/** The caption under the shared picture. */
export function captionFor(session: Session): Caption {
  const place = placeName(session);
  const type = typeOf(session);
  const area = areaOf(session);
  const flat: Run[] = place
    ? [{ text: 'Storey ' }, { text: String(session.storey), mono: true }, { text: ` · ${type} · ` }, { text: `${area} m²`, mono: true }]
    : [{ text: `${type} · ` }, { text: `${area} m²`, mono: true }];
  const rules = session.lens === 'rules' && !!session.wall;
  return {
    title: place ?? typicalName(session),
    flat,
    line: lensLine(session),
    note: rules ? CAVEAT : place ? `${layoutWords(session)}, not this flat's own floor plan.` : `${layoutWords(session)}, not a real flat's floor plan.`
  };
}

/**
 * The message that goes with the link, written for the lens in use:
 * "Blk 440A Clementi Ave 3, storey 25, 3-room. In June the living room gets
 * direct afternoon sun 1:20 – 4:25 pm, then Blk 440B shades it. See it: <link>"
 */
export function messageFor(session: Session, url: string): string {
  const place = placeName(session);
  // With no address to anchor it, the typical flat says which way it was turned: the sun depends on it.
  const who = place
    ? `${place}, storey ${session.storey}, ${lower(typeOf(session))}.`
    : `A ${lower(typicalName(session))}, ${session.plan.areaSqm} m²${session.lens === 'sun' ? `; ${facingWords(session, true)}` : ''}.`;
  let what: string;
  if (session.lens === 'sun') {
    // The rooms are a typical layout's, so their sun is too; the typical flat has said what it is already.
    const day = sunDayWords(session);
    what = place ? `In a typical layout of this flat type, ${day.charAt(0).toLowerCase()}${day.slice(1)}` : day;
  } else if (session.lens === 'rules') {
    const w = session.wall ? wallWords(session, session.wall) : null;
    what = w
      ? `${w} (Typical for this flat type; the HDB floor plan and permit decide.)`
      : 'Every wall is marked with what HDB allows: which can go with a permit, and which cannot be hacked (typical for this flat type).';
  } else {
    what = spaceWords(session, true);
  }
  return `${who} ${rangesHeld(what)} See it: ${url}`;
}
