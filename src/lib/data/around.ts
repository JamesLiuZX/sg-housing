/**
 * What is round a block: MRT and LRT stations, and those planned; HDB's car
 * parks; primary schools; child care centres and kindergartens; hawker
 * centres and markets; parks. All from official open data on data.gov.sg,
 * with the lines and opening dates of planned stations from LTA's own pages.
 * One static file (public/around/places.json, about 85 KB gzipped, built by
 * `npm run around`; scripts/build-around.mjs says where each part comes from)
 * is fetched the first time anything asks and kept for the visit. Every
 * distance is measured here, on the device, from the block's own position,
 * in a straight line: not the way a person walks, and for schools not the
 * way MOE measures for Primary 1 registration either.
 *
 * What changes by the minute (free lots, the weather, dengue clusters) is
 * not in the file: live.ts reads it while it is wanted.
 */

import { notFromDisk, onDisk } from './blocks';
import { getJson, unavailable, untilAborted } from './http';
import { localFrame } from './shard';
import type { Result } from './types';

export const AROUND_VERSION = 2;

/** A dataset a part of the file came from. */
export interface AroundSource {
  /** data.gov.sg's dataset id, "d_...". */
  id: string;
  /** As data.gov.sg titles it. */
  name: string;
  /** The agency that publishes it. */
  by: string;
  /** When data.gov.sg last updated it, "2026-10-18". */
  updated: string;
  /** Its page on data.gov.sg. */
  url: string;
}

/** A rail line, as LTA's page for it names it, and when that page was read. */
export interface RailLine {
  name: string;
  url: string;
  /** "2026-11-28". */
  read: string;
}

type LatLng = [lat: number, lng: number];
/** A line a station is on or will be: an index into `lines`, and when LTA expects it to open, in LTA's words ("2030", "late 2030s"). */
type LineWhen = [line: number, when: string];

/** The file as scripts/build-around.mjs writes it. */
export interface AroundFile {
  v: number;
  /** ISO time the file was built. */
  built: string;
  licence: { name: string; url: string };
  sources: {
    mrt: AroundSource;
    school: AroundSource[];
    food: AroundSource;
    park: AroundSource;
    carpark: AroundSource;
    /** ECDA's list of centres, then the two map layers that place a centre not in an HDB block. */
    centre: AroundSource[];
    /** URA's Master Plan rail stations, which planned stations come from. */
    rail: AroundSource;
  };
  /** The lines planned stations are on, each with the LTA page that says so. */
  lines: RailLine[];
  /** Each station, by line: its exits' positions and codes. */
  mrt: [name: string, line: string, exits: [...LatLng, code: string][]][];
  /** Each school that takes Primary 1; the last field is 1 where the position is LTA's school zone at its gate. */
  school: [name: string, ...LatLng, gate: number][];
  /** Each hawker centre and market NEA runs; the last field is 1 while it is being built. */
  food: [name: string, ...LatLng, building: number][];
  /** Each park NParks manages, by one point, or several for the longest. */
  park: [name: string, ...LatLng][];
  /**
   * Each HDB car park: HDB's code (the live feed's key), its address, its
   * position, HDB's words for its type, parking system, short-term and free
   * parking (indices into `carparkWords`), night parking (1 yes), decks,
   * gantry height in metres (0 for none), basement (1 yes).
   */
  carpark: [code: string, address: string, ...LatLng, type: number, system: number, short: number, free: number, night: number, decks: number, gantry: number, basement: number][];
  /** HDB's own values for those four fields, each list sorted. */
  carparkWords: [type: string[], system: string[], short: string[], free: string[]];
  /**
   * Each child care centre and kindergarten ECDA licenses: its name, its
   * position, 1 for a kindergarten, the levels it takes (bits, LEVELS), how it
   * was placed (0 at its HDB block, 1 by ECDA's map of December 2021, 2 at the
   * student care centre with its postal code), and where it is when its name
   * does not say.
   */
  centre: [name: string, ...LatLng, kindergarten: number, levels: number, placed: number, where: string][];
  /** Stations in URA's plan that are not open yet: the middle of URA's outline, and the lines they will be on. */
  planned: [name: string, ...LatLng, lines: LineWhen[]][];
  /** Lines LTA is bringing to stations that are open now, by "Clementi MRT". */
  coming: Record<string, LineWhen[]>;
}

export type PlaceKind = 'mrt' | 'lrt' | 'school' | 'food' | 'park' | 'carpark' | 'centre' | 'planned';

/** A line at a station, with when LTA expects it, and its page. */
export interface LineToCome {
  name: string;
  /** LTA's words: "2030", "late 2030s", "opening date to be advised". */
  when: string;
  url: string;
  /** When the page was read, "2026-11-28". */
  read: string;
}

/** A place, measured from a block. */
export interface Place {
  kind: PlaceKind;
  name: string;
  lat: number;
  lng: number;
  /** Metres east and north of the block's centroid: the block's own frame, as the Viewer's sitePoint takes them. */
  east: number;
  north: number;
  /** Metres from the block's centroid, in a straight line. */
  distance: number;
  /** Compass bearing from the block to the place, degrees clockwise from north. */
  bearing: number;
  /** A station: the exit the distance is to, as LTA codes it ("A", "2"). */
  exit?: string;
  /** A hawker centre NEA lists as being built. */
  building?: boolean;
  /** A school placed by the school zone at its gate, not by its own building. */
  gate?: boolean;
  /** An open station a new line is coming to, or a planned station's lines. */
  lines?: LineToCome[];
}

/** What HDB says of one car park. */
export interface CarPark extends Place {
  kind: 'carpark';
  /** HDB's code, "AK19", which the live feed uses. */
  code: string;
  /** Its address as HDB gives it: the car park's name. */
  address: string;
  /** HDB's own words, as HDB writes them: "MULTI-STOREY CAR PARK", "WHOLE DAY", "SUN & PH FR 7AM-10.30PM". */
  type: string;
  system: string;
  short: string;
  free: string;
  night: boolean;
  decks: number;
  /** Metres; 0 for none. */
  gantry: number;
  basement: boolean;
  /** Its address names this block. */
  atBlock: boolean;
}

/** A child care centre or kindergarten. */
export interface Centre extends Place {
  kind: 'centre';
  kindergarten: boolean;
  /** The levels it takes, as bits (LEVELS). */
  levels: number;
  /** Where it is, when its name does not say: "Blk 309 Canberra Road". */
  where: string;
  /** Placed by ECDA's own map of December 2021 (1) or a student care centre at its postal code (2), not at its HDB block (0). */
  placed: number;
}

/** What a family asks about, round one block. */
export interface Nearby {
  /** The nearest stations, nearest first, each measured to its nearest exit; the nearest MRT station always among them. */
  stations: Place[];
  /** Stations not open yet within PLANNED_REACH, nearest first, each with its lines. */
  planned: Place[];
  /** HDB car parks within CARPARK_REACH (or at least the nearest), one whose address names this block first. */
  carparks: CarPark[];
  /** Primary schools within 1 km, and between 1 and 2 km: the bands Primary 1 registration uses. */
  schoolsNear: Place[];
  schoolsFar: Place[];
  /** Child care centres and kindergartens within CENTRE_REACH (or at least the nearest), nearest first. */
  centres: Centre[];
  /** Hawker centres and markets within 1.5 km, or at least the nearest. */
  food: Place[];
  /** Parks within 1 km, or at least the nearest; one entry for each park. */
  parks: Place[];
  /** A handful for the map: the nearest station and primary school, the car park and the planned station, then what is within about 600 m. */
  pins: Place[];
}

/** Bands that matter for Primary 1 registration, metres. */
export const SCHOOL_BANDS = [1000, 2000] as const;
export const FOOD_REACH = 1500;
export const PARK_REACH = 1000;
/** A planned station this near is worth knowing about, metres. */
export const PLANNED_REACH = 1000;
/** Car parks a resident would walk to, metres. */
export const CARPARK_REACH = 500;
/** About a five-minute walk with a child, metres. */
export const CENTRE_REACH = 400;
/** Pins stand for places within this many metres. */
export const PIN_REACH = 600;
export const PIN_MOST = 6;
const STATIONS = 3;
const FOOD_MOST = 6;
const PARK_MOST = 5;
const PLANNED_MOST = 2;
const CARPARK_MOST = 6;
const CENTRE_MOST = 16;
/** A car park whose address names the block, this near, is the block's own. */
const AT_BLOCK = 250;

/** ECDA's levels, in order, as the bits of `Centre.levels`. */
export const LEVELS = ['Infant care', 'Playgroup', 'Nursery 1', 'Nursery 2', 'K1', 'K2'] as const;

const POINTS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'] as const;

/** A bearing in the words a person gives directions in: "north-east". */
export function bearingWords(deg: number): string {
  const d = ((deg % 360) + 360) % 360;
  return POINTS[Math.round(d / 45) % 8];
}

/** "350 m" up to a kilometre, to the nearest 10 m; then "1.2 km". */
export function distanceWords(m: number): string {
  if (m < 995) return `${Math.max(10, Math.round(m / 10) * 10)} m`;
  return `${(Math.round(m / 100) / 10).toFixed(1)} km`;
}

/** "7AM-10.30PM" as people say it: "7 am to 10.30 pm". */
export function hoursWords(span: string): string {
  return span
    .trim()
    .replace(/(\d+(?:\.\d+)?)\s*(AM|PM)/gi, (_, t: string, ap: string) => `${t} ${ap.toLowerCase()}`)
    .replace(/\s*-\s*/, ' to ');
}

/**
 * HDB's facts about a car park in plain words, in the order a driver asks:
 * what it is and how tall a car may be, then when a visitor may park, free
 * parking, night parking, and how it is paid. HDB's own values, reworded only.
 */
export function carParkWords(c: Pick<CarPark, 'type' | 'system' | 'short' | 'free' | 'night' | 'decks' | 'gantry'>): { what: string; when: string } {
  const type = c.type.replace(/\s*CAR PARK$/i, '').replace(/\//g, ' and ').toLowerCase();
  const what = [
    type.charAt(0).toUpperCase() + type.slice(1),
    c.decks > 1 ? `${c.decks} decks` : '',
    // HDB writes 0 for no gantry, and 9.99 where no height is set.
    c.gantry > 0 && c.gantry < 9 ? `gantry ${c.gantry.toFixed(2).replace(/0$/, '')} m` : '',
    /COUPON/i.test(c.system) ? 'coupon parking' : /ELECTRONIC/i.test(c.system) ? 'electronic parking' : ''
  ].filter(Boolean);
  const short = /^WHOLE DAY$/i.test(c.short) ? 'Short-term parking all day' : /^NO$/i.test(c.short) ? 'No short-term parking' : `Short-term parking ${hoursWords(c.short)}`;
  const free = /^SUN & PH FR (.+)$/i.exec(c.free.trim());
  const when = [short, free ? `free on Sundays and public holidays, ${hoursWords(free[1])}` : '', c.night ? 'night parking' : 'no night parking'].filter(Boolean);
  return { what: what.join(' · '), when: when.join(' · ') };
}

/** A centre's levels in words: "Infant care to K2", "K1 and K2", "Infant care only". */
export function levelWords(bits: number): string {
  const on = LEVELS.filter((_, i) => bits & (1 << i));
  if (!on.length) return '';
  if (on.length === 1) return `${on[0]} only`;
  const first = LEVELS.indexOf(on[0]);
  const runs = on.every((l, i) => LEVELS.indexOf(l) === first + i);
  if (on.length === 2 && runs) return `${on[0]} and ${on[1]}`;
  return runs ? `${on[0]} to ${on[on.length - 1]}` : on.join(', ');
}

/**
 * Whether an HDB car park's address names a block: "Blk 213-215,218-227
 * Bishan Street 23" names 214 and 220; "351A-351D Anchorvale Road" names
 * 351B; "Blk 26 And 27 Dover Crescent" names 27. Numbers only; the caller
 * checks the car park is near.
 */
export function namesBlock(address: string, blk: string): boolean {
  const want = blk.toUpperCase().replace(/^(BLK|BLOCK)\s*/, '').trim();
  const m = /^(?:NEXT TO\s+)?(?:BLKS?|BLOCKS?)?\.?\s*(\d+[A-Z]?(?:\s*(?:[/,&-]|\bAND\b|\bTO\b)\s*\d+[A-Z]?)*)/i.exec(address.trim());
  if (!m || !want) return false;
  const parse = (s: string): [number, string] | null => {
    const p = /^(\d+)([A-Z]?)$/i.exec(s.trim());
    return p ? [Number(p[1]), p[2].toUpperCase()] : null;
  };
  const target = parse(want);
  if (!target) return false;
  for (const part of m[1].split(/\s*(?:[/,&]|\bAND\b)\s*/i)) {
    const [lo, hi] = part.split(/\s*(?:-|\bTO\b)\s*/i).map(parse);
    if (!lo) continue;
    const end = hi ?? lo;
    if (lo[0] === end[0]) {
      // One number, or letters of one number: 351A-351D.
      if (target[0] === lo[0] && (!hi ? target[1] === lo[1] : target[1] >= lo[1] && target[1] <= end[1])) return true;
    } else if (target[0] >= lo[0] && target[0] <= end[0] && (!target[1] || (target[0] !== lo[0] && target[0] !== end[0]))) return true;
  }
  return false;
}

export function isAroundFile(x: unknown): x is AroundFile {
  if (typeof x !== 'object' || x === null) return false;
  const f = x as Partial<AroundFile>;
  const rows = (r: unknown, n: number) => Array.isArray(r) && r.every((e) => Array.isArray(e) && e.length === n && typeof e[0] === 'string');
  return (
    f.v === AROUND_VERSION &&
    typeof f.built === 'string' &&
    typeof f.sources === 'object' &&
    f.sources !== null &&
    Array.isArray(f.lines) &&
    rows(f.mrt, 3) &&
    (f.mrt as AroundFile['mrt']).every((s) => s[2].every((e) => Array.isArray(e) && typeof e[0] === 'number' && typeof e[1] === 'number')) &&
    rows(f.school, 4) &&
    rows(f.food, 4) &&
    rows(f.park, 3) &&
    rows(f.carpark, 12) &&
    Array.isArray(f.carparkWords) &&
    f.carparkWords.length === 4 &&
    rows(f.centre, 7) &&
    rows(f.planned, 4) &&
    (f.planned as AroundFile['planned']).every((p) => Array.isArray(p[3])) &&
    typeof f.coming === 'object' &&
    f.coming !== null
  );
}

/**
 * Everything in the file measured from a point (the block's centroid,
 * `block.lat` and `block.lng`; its number, `block.blk`, finds the car park
 * that names it), sorted and banded for the Nearby sheet and the pins. Pure.
 */
export function placesNear(file: AroundFile, at: { lat: number; lng: number; blk?: string }): Nearby {
  const frame = localFrame(at.lat, at.lng);
  const measure = (kind: PlaceKind, name: string, lat: number, lng: number, extra: Partial<Place> = {}): Place => {
    const [east, north] = frame.toLocal(lat, lng);
    const bearing = ((Math.atan2(east, north) * 180) / Math.PI + 360) % 360;
    return { kind, name, lat, lng, east, north, distance: Math.hypot(east, north), bearing, ...extra };
  };
  const nearest = (a: Place, b: Place) => a.distance - b.distance;
  const linesOf = (list: LineWhen[] | undefined): LineToCome[] | undefined =>
    list?.length ? list.flatMap(([i, when]) => (file.lines[i] ? [{ name: file.lines[i].name, when, url: file.lines[i].url, read: file.lines[i].read }] : [])) : undefined;
  const within = <P extends Place>(all: P[], reach: number, most: number): P[] => {
    const inside = all.filter((p) => p.distance <= reach).slice(0, most);
    return inside.length ? inside : all.slice(0, 1);
  };

  // A station is as far as its nearest exit; a line coming to it rides along.
  const stations = file.mrt
    .map(([name, line, exits]) => {
      const coming = linesOf(file.coming[`${name} ${line}`]);
      return exits
        .map(([lat, lng, code]) => measure(line === 'LRT' ? 'lrt' : 'mrt', name, lat, lng, { ...(code ? { exit: code } : {}), ...(coming ? { lines: coming } : {}) }))
        .sort(nearest)[0];
    })
    .filter((p): p is Place => !!p)
    .sort(nearest);
  const shown = stations.slice(0, STATIONS);
  const firstMrt = stations.find((s) => s.kind === 'mrt');
  if (firstMrt && !shown.includes(firstMrt)) shown.push(firstMrt);

  const planned = file.planned
    .map(([name, lat, lng, lines]) => measure('planned', name, lat, lng, { lines: linesOf(lines) ?? [] }))
    .filter((p) => p.distance <= PLANNED_REACH)
    .sort(nearest)
    .slice(0, PLANNED_MOST);

  const [types, systems, shorts, frees] = file.carparkWords;
  const allParks = file.carpark
    .map(([code, address, lat, lng, type, system, short, free, night, decks, gantry, basement]): CarPark => {
      const p = measure('carpark', address, lat, lng);
      return {
        ...p,
        kind: 'carpark',
        code,
        address,
        type: types[type] ?? '',
        system: systems[system] ?? '',
        short: shorts[short] ?? '',
        free: frees[free] ?? '',
        night: night === 1,
        decks,
        gantry,
        basement: basement === 1,
        atBlock: !!at.blk && p.distance <= AT_BLOCK && namesBlock(address, at.blk)
      };
    })
    .sort((a, b) => Number(b.atBlock) - Number(a.atBlock) || a.distance - b.distance);
  const carparks = within(allParks, CARPARK_REACH, CARPARK_MOST);

  const schools = file.school.map(([name, lat, lng, gate]) => measure('school', name, lat, lng, gate ? { gate: true } : {})).sort(nearest);
  const [near, far] = SCHOOL_BANDS;
  const schoolsNear = schools.filter((s) => s.distance <= near);
  const schoolsFar = schools.filter((s) => s.distance > near && s.distance <= far);

  const centres = within(
    file.centre
      .map(([name, lat, lng, kindergarten, levels, placed, where]): Centre => ({ ...measure('centre', name, lat, lng), kind: 'centre', kindergarten: kindergarten === 1, levels, placed, where }))
      .sort(nearest),
    CENTRE_REACH,
    CENTRE_MOST
  );

  const food = within(file.food.map(([name, lat, lng, b]) => measure('food', name, lat, lng, b ? { building: true } : {})).sort(nearest), FOOD_REACH, FOOD_MOST);
  // A long park has several points: each park once, at its nearest.
  const byPark = new Map<string, Place>();
  for (const [name, lat, lng] of file.park) {
    const p = measure('park', name, lat, lng);
    const had = byPark.get(name);
    if (!had || p.distance < had.distance) byPark.set(name, p);
  }
  const parks = within([...byPark.values()].sort(nearest), PARK_REACH, PARK_MOST);

  return {
    stations: shown,
    planned,
    carparks,
    schoolsNear,
    schoolsFar,
    centres,
    food,
    parks,
    pins: pinsOf(stations, schools, carparks, planned, food, parks)
  };
}

/**
 * The pins: the nearest station and the nearest primary school, the car park
 * that names the block (or the nearest within reach) and the nearest planned
 * station, then the nearest of everything else within PIN_REACH, never two of
 * one name, never more than PIN_MOST. Child care centres are too many to pin.
 */
function pinsOf(stations: Place[], schools: Place[], carparks: CarPark[], planned: Place[], food: Place[], parks: Place[]): Place[] {
  const out: Place[] = [];
  const add = (p: Place | undefined) => {
    if (p && out.length < PIN_MOST && !out.some((q) => q.name === p.name && q.kind === p.kind)) out.push(p);
  };
  add(stations[0]);
  add(schools[0]);
  const park = carparks[0];
  if (park && park.distance <= CARPARK_REACH) add(park);
  add(planned[0]);
  const rest = [...stations.slice(1), ...schools.slice(1), ...food, ...parks].filter((p) => p.distance <= PIN_REACH).sort((a, b) => a.distance - b.distance);
  rest.forEach(add);
  return out;
}

let base: string | null = null;
let request: Promise<Result<AroundFile>> | null = null;

/** Where the file lives, if not `<BASE_URL>around/`. For tests, or a CDN later. Must end with a slash. */
export function configureAround(options: { baseUrl?: string | null }): void {
  base = options.baseUrl ?? null;
  request = null;
}

/** Where the file is served: next to the page, under the app's base path. */
export function aroundUrl(): string {
  return `${base ?? `${import.meta.env.BASE_URL}around/`}places.json`;
}

/**
 * The file, fetched once a visit and shared by every caller. A failure is not
 * kept, so opening Nearby again tries again. `unavailable` (service `blocks`)
 * offline, in the single-file preview, or on a broken deploy; from a page
 * opened from disk without asking at all (blocks.ts onDisk).
 */
export function loadAround(signal?: AbortSignal): Promise<Result<AroundFile>> {
  if (!request) {
    const url = aroundUrl();
    const mine = onDisk(url)
      ? Promise.resolve(notFromDisk(url))
      : getJson(url, { service: 'blocks', sameOrigin: true, retries: 1 }).then((r): Result<AroundFile> => {
          if (!r.ok) return r.result;
          if (!isAroundFile(r.body)) return unavailable('blocks', 'bad-response', `places.json is not a version ${AROUND_VERSION} file`);
          return { status: 'ok', data: r.body, fetchedAt: Date.now() };
        });
    request = mine;
    void mine.then((r) => {
      if (r.status !== 'ok' && request === mine) request = null;
    });
  }
  return untilAborted(request, signal).then((r) => r ?? { status: 'aborted' });
}
