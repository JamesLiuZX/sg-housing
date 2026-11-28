import type { Plan, Room } from '../plan/types';
import { worstOf, type Building, type DaySun, type RoomDay, type RoomNow, type ShadeScene } from '../sg/shade';
import { clock, compassPoint, windowAspects, type RoomSun, type Sun } from '../sg/solar';
import { MONTHS_LONG, clockRange, joinList } from './format';

/** The sun counts as up once its top edge clears the horizon, the same line sunTimes uses. */
const HORIZON = (-0.833 * Math.PI) / 180;

export function sunIsUp(sun: Sun): boolean {
  return sun.altitude >= HORIZON;
}

/** A room's name as it reads in the middle of a sentence. */
function inSentence(name: string): string {
  // WC stays an abbreviation in a sentence: "the WC", "the bath/WC 2".
  const n = name.toLowerCase().replace(/\bwc\b/g, 'WC');
  if (n === 'living') return 'the living room';
  if (n === 'dining') return 'the dining area';
  if (n === 'bath') return 'the common bath';
  if (/^bedroom \d+$/.test(n)) return n;
  return `the ${n}`;
}

const ALL_OF = ['', '', 'both', 'all three', 'all four', 'all five'];

/** Rooms in the order a sentence takes them: the living room first, because it is the room people ask about. */
function ordered(plan: Plan): Room[] {
  return [...plan.rooms].sort((a, b) => Number(/living/i.test(b.name)) - Number(/living/i.test(a.name)));
}

/**
 * Some rooms as a sentence names them. Bedrooms and bathrooms fold into
 * "all three bedrooms" when every one is named, because that is how a person
 * would say it. The second value is true when the names are more than one room.
 */
function named(plan: Plan, ids: ReadonlySet<string>): [string[], boolean] {
  const groups: { rooms: Room[]; noun: string; said: boolean }[] = [
    { rooms: plan.rooms.filter((r) => /bedroom/i.test(r.name)), noun: 'bedrooms', said: false },
    { rooms: plan.rooms.filter((r) => /bath/i.test(r.name)), noun: 'bathrooms', said: false }
  ].filter((g) => g.rooms.length >= 2 && g.rooms.every((r) => ids.has(r.id)));
  const parts: string[] = [];
  for (const room of ordered(plan)) {
    if (!ids.has(room.id)) continue;
    const group = groups.find((g) => g.rooms.includes(room));
    if (!group) {
      parts.push(inSentence(room.name));
    } else if (!group.said) {
      group.said = true;
      parts.push(`${ALL_OF[group.rooms.length] ?? `all ${group.rooms.length}`} ${group.noun}`);
    }
  }
  return [parts, parts.length > 1 || groups.length > 0];
}

function capital(s: string): string {
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}

/** A building as a sentence names it: "Blk 440B", "the car park at Blk 440", or for the flat's own block "Blk 440A itself". */
export function buildingName(b: Building): string {
  if (b.own) return `Blk ${b.blk} itself`;
  if (b.kind === 'carpark') return `the car park at Blk ${b.blk}`;
  return `Blk ${b.blk}`;
}

/** Said after a building whose storeys are the model's estimate rather than HDB's record. */
function estimated(b: Building): string {
  return b.known ? '' : ' (height estimated)';
}

/** The span of the day that holds this minute. */
function spanAt(spans: readonly [number, number][] | undefined, minutes: number): [number, number] | null {
  return spans?.find(([a, b]) => minutes >= a && minutes < b) ?? null;
}

/**
 * One plain sentence, two at most, about the sun in the flat at this minute,
 * true to the blocks round it: which rooms have direct sun and until when,
 * which building takes it away, or when it comes. `now` and `day` come from
 * sg/shade.ts (roomsAt, sunDay).
 *
 *   Direct sun in the living room 1:20 – 4:25 pm. Blk 440B shades it after that.
 *   Blk 440B shades the living room now. It had direct sun 1:20 – 4:25 pm.
 *   No direct sun in any room right now. The living room gets it from 3:40 pm.
 *   The sun has set. The living room had direct sun 1:20 – 4:25 pm, then Blk 440B shaded it.
 */
export function sunSummary(plan: Plan, now: readonly RoomNow[], day: DaySun, sun: Sun, minutes: number, rise: number): string {
  const days = new Map(day.rooms.map((r) => [r.room, r]));
  const order = ordered(plan).map((r) => r.id);
  const nameOf = (id: string) => inSentence(plan.rooms.find((r) => r.id === id)?.name ?? id);
  if (!sunIsUp(sun)) {
    if (minutes < 12 * 60) return `The sun is down. Sunrise is at ${clock(rise)}.`;
    // After dark, when viewings happen, the day that was: the living room first, or the first room that had sun.
    const had = order.map((id) => days.get(id)).find((r) => !!r?.spans.length);
    if (!had) return 'The sun has set. No room had direct sun today.';
    const spans = had.spans.slice(-2);
    const last = spans[spans.length - 1][1];
    const after = had.shaded.find((s) => s.from === last);
    const then = after ? `, then ${buildingName(after.by)} shaded it` : '';
    return `The sun has set. ${capital(nameOf(had.room))} had direct sun ${joinList(spans.map(([a, b]) => clockRange(a, b)))}${then}.`;
  }

  const lit = new Set(now.filter((r) => r.sun).map((r) => r.room));
  if (lit.size) {
    const first = order.find((id) => lit.has(id))!;
    const span = spanAt(days.get(first)?.spans, minutes);
    const [names, many] = named(plan, lit);
    // The building that takes the sun away when this stretch ends, if one does.
    const after = span ? days.get(first)?.shaded.find((s) => s.from === span[1]) : undefined;
    const shared = !!span && [...lit].every((id) => {
      const s = spanAt(days.get(id)?.spans, minutes);
      return !!s && s[0] === span[0] && s[1] === span[1];
    });
    if (span && shared) {
      // "from 1:20 to 4:35 pm": a room's own number never runs into the time ("bedroom 2 1:20").
      const out = `Direct sun in ${joinList(names)} from ${clockRange(span[0], span[1]).replace(' – ', ' to ')}.`;
      return after ? `${out} ${capital(buildingName(after.by))} shades ${many ? 'them' : 'it'} after that${estimated(after.by)}.` : out;
    }
    const out = `Direct sun now in ${joinList(names)}.`;
    if (!after) return out;
    return many
      ? `${out} ${capital(buildingName(after.by))} shades ${nameOf(first)} from ${clock(after.from)}${estimated(after.by)}.`
      : `${out} ${capital(buildingName(after.by))} shades it from ${clock(after.from)}${estimated(after.by)}.`;
  }

  const shaded = now.filter((r) => r.by);
  if (shaded.length) {
    const first = order.find((id) => shaded.some((r) => r.room === id))!;
    const by = shaded.find((r) => r.room === first)!.by!;
    const [names, many] = named(plan, new Set(shaded.filter((r) => r.by!.postal === by.postal).map((r) => r.room)));
    const out = `${capital(buildingName(by))} shades ${joinList(names)} now${estimated(by)}.`;
    if (many) return out;
    const spans = days.get(first)?.spans ?? [];
    const next = spans.find(([a]) => a > minutes);
    if (next) return `${out} Direct sun returns at ${clock(next[0])}.`;
    const before = spans.filter(([, b]) => b <= minutes).pop();
    return before ? `${out} It had direct sun ${clockRange(before[0], before[1])}.` : out;
  }

  if (!day.sun.length) return 'No direct sun in any room today.';
  let next: { id: string; at: number } | null = null;
  for (const id of order) for (const [a] of days.get(id)?.spans ?? []) if (a > minutes && (!next || a < next.at)) next = { id, at: a };
  return next ? `No direct sun in any room right now. ${capital(nameOf(next.id))} gets it from ${clock(next.at)}.` : 'No direct sun in any room right now.';
}

/** What a room's label says in the Sun lens: "Sun 3:40 – 6:50 pm" or "No direct sun". */
export function roomSunLabel(rs: RoomSun | undefined): string {
  if (!rs || !rs.spans.length) return 'No direct sun';
  return `Sun ${rs.spans
    .slice(0, 2)
    .map(([from, to]) => clockRange(from, to))
    .join(', ')}`;
}

export interface Facing {
  /** "Living room" */
  room: string;
  /** Compass bearing the room's window looks out on, whole degrees. */
  deg: number;
  /** "WNW" */
  point: string;
}

/**
 * Which way the living room looks out, given the bearing of the top of the plan.
 * The summary states the bearing it used, so a wrong orientation is easy to spot.
 */
export function facingOf(plan: Plan, bearing: number): Facing {
  const aspects = windowAspects(plan, bearing);
  const nameOf = (id: string) => plan.rooms.find((r) => r.id === id)?.name ?? '';
  const aspect = aspects.find((a) => /living/i.test(nameOf(a.room))) ?? aspects[0];
  const deg = aspect ? Math.round(aspect.bearing) % 360 : Math.round(bearing) % 360;
  const name = aspect ? nameOf(aspect.room) : 'Flat';
  return { room: /^living$/i.test(name) ? 'Living room' : name, deg, point: compassPoint(deg) };
}

/** "WNW · 23° high", for the readout that rides with the sun. */
export function sunReadout(sun: Sun): string {
  if (!sunIsUp(sun)) return 'below the horizon';
  const az = (sun.azimuth * 180) / Math.PI;
  const alt = Math.max(0, Math.round((sun.altitude * 180) / Math.PI));
  return `${compassPoint(az)} · ${alt}° high`;
}

// ── Through the year ────────────────────────────────────────────────────────

/** "3 h 10 min", "2 h", "40 min", to the nearest 5 minutes. */
export function duration(minutes: number): string {
  const m = Math.round(minutes / 5) * 5;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return h && r ? `${h} h ${r} min` : h ? `${h} h` : `${r} min`;
}

/** Months, 0 to 11, as a person says them: "April to August", "November to January", "March and September", "all year". */
export function monthRanges(months: readonly number[]): string {
  const on = new Set(months.map((m) => ((m % 12) + 12) % 12));
  if (on.size === 12) return 'all year';
  if (!on.size) return '';
  // Start each run just after a month that is off, so a run across the new year stays whole.
  const start = [...Array(12).keys()].find((m) => !on.has(m))!;
  const runs: [number, number][] = [];
  for (let k = 1; k <= 12; k++) {
    const m = (start + k) % 12;
    if (!on.has(m)) continue;
    const last = runs[runs.length - 1];
    if (last && (last[1] + 1) % 12 === m) last[1] = m;
    else runs.push([m, m]);
  }
  return joinList(runs.map(([a, b]) => (a === b ? MONTHS_LONG[a] : `${MONTHS_LONG[a]} to ${MONTHS_LONG[b]}`)));
}

/** The rooms that have windows, in the order the year's drawing offers them: living room, bedrooms, then the rest as the plan has them. */
export function windowedRooms(plan: Plan, scene: ShadeScene): Room[] {
  const ids = new Set(scene.windows.map((w) => w.room));
  const rank = (r: Room) => (/living/i.test(r.name) ? 0 : /bedroom/i.test(r.name) ? 1 : 2);
  return plan.rooms.filter((r) => ids.has(r.id)).sort((a, b) => rank(a) - rank(b));
}

/** Solar noon here is near 1 pm: sun before it is the morning's. */
const NOON = 13 * 60;

/** What the year comes to for one room, and for a viewing of the flat: three plain findings. */
export interface YearFindings {
  /** "The living room faces NNW: afternoon sun February to October, up to 3 h 10 min a day in June." */
  season: string;
  /** "Blk 440B shades it after about 4:30 pm, April to August: up to 2 h 40 min a day in June." */
  shade: string;
  /** "Viewing this month: come at 4:40 pm to see its worst sun, or at 12:50 pm for daylight with no sun in the rooms." */
  viewing: string;
  /** The moments the viewing line names, so the interface can show them: month 0 to 11, minutes of the day. */
  worst: { month: number; minutes: number } | null;
  calm: { month: number; minutes: number } | null;
}

/**
 * The findings under the year's drawing. `year` is sunYear's twelve days,
 * `room` a room id, `now` the month a viewing would be in (this month).
 */
export function yearFindings(plan: Plan, scene: ShadeScene, year: readonly DaySun[], room: string, now: number): YearFindings {
  const name = inSentence(plan.rooms.find((r) => r.id === room)?.name ?? room);
  const days = year.map((d) => d.rooms.find((r) => r.room === room)).filter((r): r is RoomDay => !!r);

  // ── Its season ──
  const glass = scene.windows.filter((w) => w.room === room).sort((a, b) => b.area - a.area);
  const faces = glass.length ? compassPoint(glass[0].aspect.bearing) : '';
  const sunny = year.map((d, m) => ({ m, r: d.rooms.find((r) => r.room === room) })).filter((x) => x.r && x.r.minutes > 0);
  let season: string;
  if (!sunny.length) {
    season = `${capital(name)} faces ${faces}: no direct sun at any time of year.`;
  } else {
    let morning = 0;
    let all = 0;
    for (const { r } of sunny) {
      for (const [a, b] of r!.spans) {
        all += b - a;
        if ((a + b) / 2 < NOON) morning += b - a;
      }
    }
    const part = morning >= 0.8 * all ? 'morning sun' : morning <= 0.2 * all ? 'afternoon sun' : 'morning and afternoon sun';
    const best = sunny.reduce((p, q) => (q.r!.minutes > p.r!.minutes ? q : p));
    season = `${capital(name)} faces ${faces}: ${part} ${monthRanges(sunny.map((x) => x.m))}, up to ${duration(best.r!.minutes)} a day in ${MONTHS_LONG[best.m]}.`;
  }

  // ── What shades it ──
  let shade: string;
  if (!scene.placed) {
    shade = 'Shade from other blocks is not counted: this typical flat stands on its own.';
  } else {
    const by = new Map<string, { b: Building; total: number; months: Map<number, { minutes: number; first: [number, number] }> }>();
    year.forEach((d, m) => {
      const r = d.rooms.find((x) => x.room === room);
      for (const s of r?.shaded ?? []) {
        const e = by.get(s.by.postal) ?? { b: s.by, total: 0, months: new Map() };
        const mm = e.months.get(m) ?? { minutes: 0, first: [s.from, s.to] as [number, number] };
        mm.minutes += s.to - s.from;
        e.months.set(m, mm);
        e.total += s.to - s.from;
        by.set(s.by.postal, e);
      }
    });
    const ranked = [...by.values()].sort((a, b) => b.total - a.total);
    const main = ranked[0];
    if (!main) {
      shade = 'No block round it stands in its sun at any time of year.';
    } else {
      // When in the day it shades, as most months have it: from a time in the afternoon at the earliest, or until one in the morning at the latest.
      const firsts = [...main.months.values()].map((x) => x.first);
      const later = firsts.filter(([a, b]) => (a + b) / 2 >= NOON).length >= firsts.length / 2;
      const at = later ? Math.min(...firsts.map(([a]) => a)) : Math.max(...firsts.map(([, b]) => b));
      const most = [...main.months.entries()].reduce((p, q) => (q[1].minutes > p[1].minutes ? q : p));
      const who = `${capital(buildingName(main.b))}${estimated(main.b)}`;
      const when = later ? `from ${clock(at)} at the earliest` : `until ${clock(at)} at the latest`;
      shade = `${who} shades it ${when}, ${monthRanges([...main.months.keys()])}: up to ${duration(most[1].minutes)} a day in ${MONTHS_LONG[most[0]]}.`;
      if (ranked[1]) shade += ` ${capital(buildingName(ranked[1].b))}${estimated(ranked[1].b)} shades it too.`;
    }
    const unsure = scene.buildings.filter((b) => !b.known && !b.own);
    if (days.some((r) => r.guess) && unsure.length) shade += ` This rests on an estimated height for ${joinList(unsure.slice(0, 2).map((b) => buildingName(b)))}.`;
  }

  // ── When to view it ──
  const day = year[now];
  const overall = worstOf(year);
  let viewing: string;
  let worst: YearFindings['worst'] = null;
  let calm: YearFindings['calm'] = null;
  if (day?.peak) {
    worst = { month: now, minutes: day.peak.minutes };
    calm = day.calm !== null ? { month: now, minutes: day.calm } : null;
    viewing = calm
      ? `Viewing this month: come at ${clock(worst.minutes)} to see its worst sun, or at ${clock(calm.minutes)} for daylight with no sun in the rooms.`
      : `Viewing this month: come at ${clock(worst.minutes)} to see its worst sun.`;
  } else if (overall) {
    worst = { month: overall.month, minutes: overall.minutes };
    calm = day && day.calm !== null ? { month: now, minutes: day.calm } : null;
    const light = calm ? `; daylight is strongest at ${clock(calm.minutes)}` : '';
    viewing = `Viewing this month: no direct sun comes in${light}. Its worst sun is in ${MONTHS_LONG[overall.month]}, at ${clock(overall.minutes)}.`;
  } else {
    calm = day && day.calm !== null ? { month: now, minutes: day.calm } : null;
    viewing = 'Direct sun does not come in at any time of year, so any hour of daylight shows its light.';
  }
  return { season, shade, viewing, worst, calm };
}
