/**
 * What is round a block: MRT and LRT stations, primary schools, hawker
 * centres and markets, and parks, from official open data on data.gov.sg.
 * One static file (public/around/places.json, about 14 KB gzipped, built by
 * `npm run around`; scripts/build-around.mjs says where each part comes from)
 * is fetched the first time anything asks and kept for the visit. Every
 * distance is measured here, on the device, from the block's own position,
 * in a straight line: not the way a person walks, and for schools not the
 * way MOE measures for Primary 1 registration either.
 */

import { getJson, unavailable, untilAborted } from './http';
import { localFrame } from './shard';
import type { Result } from './types';

export const AROUND_VERSION = 1;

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

type LatLng = [lat: number, lng: number];

/** The file as scripts/build-around.mjs writes it. */
export interface AroundFile {
  v: number;
  /** ISO time the file was built. */
  built: string;
  licence: { name: string; url: string };
  sources: { mrt: AroundSource; school: AroundSource[]; food: AroundSource; park: AroundSource };
  /** Each station, by line: its exits' positions and codes. */
  mrt: [name: string, line: string, exits: [...LatLng, code: string][]][];
  /** Each school that takes Primary 1; the last field is 1 where the position is LTA's school zone at its gate. */
  school: [name: string, ...LatLng, gate: number][];
  /** Each hawker centre and market NEA runs; the last field is 1 while it is being built. */
  food: [name: string, ...LatLng, building: number][];
  /** Each park NParks manages, by one point, or several for the longest. */
  park: [name: string, ...LatLng][];
}

export type PlaceKind = 'mrt' | 'lrt' | 'school' | 'food' | 'park';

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
}

/** What a family asks about, round one block. */
export interface Nearby {
  /** The nearest stations, nearest first, each measured to its nearest exit; the nearest MRT station always among them. */
  stations: Place[];
  /** Primary schools within 1 km, and between 1 and 2 km: the bands Primary 1 registration uses. */
  schoolsNear: Place[];
  schoolsFar: Place[];
  /** Hawker centres and markets within 1.5 km, or at least the nearest. */
  food: Place[];
  /** Parks within 1 km, or at least the nearest; one entry for each park. */
  parks: Place[];
  /** A handful for the map: what is within about 600 m, with the nearest station and the nearest primary school always among them. */
  pins: Place[];
}

/** Bands that matter for Primary 1 registration, metres. */
export const SCHOOL_BANDS = [1000, 2000] as const;
export const FOOD_REACH = 1500;
export const PARK_REACH = 1000;
/** Pins stand for places within this many metres. */
export const PIN_REACH = 600;
export const PIN_MOST = 6;
const STATIONS = 3;
const FOOD_MOST = 6;
const PARK_MOST = 5;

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

export function isAroundFile(x: unknown): x is AroundFile {
  if (typeof x !== 'object' || x === null) return false;
  const f = x as Partial<AroundFile>;
  const rows = (r: unknown, n: number) => Array.isArray(r) && r.every((e) => Array.isArray(e) && e.length === n && typeof e[0] === 'string');
  return (
    f.v === AROUND_VERSION &&
    typeof f.built === 'string' &&
    typeof f.sources === 'object' &&
    f.sources !== null &&
    rows(f.mrt, 3) &&
    (f.mrt as AroundFile['mrt']).every((s) => s[2].every((e) => Array.isArray(e) && typeof e[0] === 'number' && typeof e[1] === 'number')) &&
    rows(f.school, 4) &&
    rows(f.food, 4) &&
    rows(f.park, 3)
  );
}

/**
 * Everything in the file measured from a point (the block's centroid,
 * `block.lat` and `block.lng`), sorted and banded for the Nearby sheet and
 * the pins. Pure.
 */
export function placesNear(file: AroundFile, at: { lat: number; lng: number }): Nearby {
  const frame = localFrame(at.lat, at.lng);
  const measure = (kind: PlaceKind, name: string, lat: number, lng: number, extra: Partial<Place> = {}): Place => {
    const [east, north] = frame.toLocal(lat, lng);
    const bearing = ((Math.atan2(east, north) * 180) / Math.PI + 360) % 360;
    return { kind, name, lat, lng, east, north, distance: Math.hypot(east, north), bearing, ...extra };
  };
  const nearest = (a: Place, b: Place) => a.distance - b.distance;

  // A station is as far as its nearest exit.
  const stations = file.mrt
    .map(([name, line, exits]) =>
      exits
        .map(([lat, lng, code]) => measure(line === 'LRT' ? 'lrt' : 'mrt', name, lat, lng, code ? { exit: code } : {}))
        .sort(nearest)[0]
    )
    .filter((p): p is Place => !!p)
    .sort(nearest);
  const shown = stations.slice(0, STATIONS);
  const firstMrt = stations.find((s) => s.kind === 'mrt');
  if (firstMrt && !shown.includes(firstMrt)) shown.push(firstMrt);

  const schools = file.school.map(([name, lat, lng, gate]) => measure('school', name, lat, lng, gate ? { gate: true } : {})).sort(nearest);
  const [near, far] = SCHOOL_BANDS;
  const schoolsNear = schools.filter((s) => s.distance <= near);
  const schoolsFar = schools.filter((s) => s.distance > near && s.distance <= far);

  const within = (all: Place[], reach: number, most: number) => {
    const inside = all.filter((p) => p.distance <= reach).slice(0, most);
    return inside.length ? inside : all.slice(0, 1);
  };
  const food = within(file.food.map(([name, lat, lng, b]) => measure('food', name, lat, lng, b ? { building: true } : {})).sort(nearest), FOOD_REACH, FOOD_MOST);
  // A long park has several points: each park once, at its nearest.
  const byPark = new Map<string, Place>();
  for (const [name, lat, lng] of file.park) {
    const p = measure('park', name, lat, lng);
    const had = byPark.get(name);
    if (!had || p.distance < had.distance) byPark.set(name, p);
  }
  const parks = within([...byPark.values()].sort(nearest), PARK_REACH, PARK_MOST);

  return { stations: shown, schoolsNear, schoolsFar, food, parks, pins: pinsOf(stations, schools, food, parks) };
}

/**
 * The pins: the nearest station and the nearest primary school, then the
 * nearest of everything else within PIN_REACH, never two of one name, never
 * more than PIN_MOST.
 */
function pinsOf(stations: Place[], schools: Place[], food: Place[], parks: Place[]): Place[] {
  const out: Place[] = [];
  const add = (p: Place | undefined) => {
    if (p && out.length < PIN_MOST && !out.some((q) => q.name === p.name && q.kind === p.kind)) out.push(p);
  };
  add(stations[0]);
  add(schools[0]);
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
 * offline, in the single-file preview, or on a broken deploy.
 */
export function loadAround(signal?: AbortSignal): Promise<Result<AroundFile>> {
  if (!request) {
    const mine = getJson(aroundUrl(), { service: 'blocks', sameOrigin: true, retries: 1 }).then((r): Result<AroundFile> => {
      if (!r.ok) return r.result;
      if (!isAroundFile(r.body)) return unavailable('blocks', 'bad-response', 'places.json is not a version 1 file');
      return { status: 'ok', data: r.body, fetchedAt: Date.now() };
    });
    request = mine;
    void mine.then((r) => {
      if (r.status !== 'ok' && request === mine) request = null;
    });
  }
  return untilAborted(request, signal).then((r) => r ?? { status: 'aborted' });
}
