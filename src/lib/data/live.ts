/**
 * What changes by the minute round a block, read from Singapore's public
 * real-time services on data.gov.sg while someone is looking, never bundled:
 *
 *   free lots in HDB's car parks  https://api.data.gov.sg/v1/transport/carpark-availability
 *                                 (HDB's feed, each car park reporting about once a minute; kept a minute)
 *   NEA's two-hour forecast       https://api-open.data.gov.sg/v2/real-time/api/two-hr-forecast
 *                                 (47 areas, issued about every half hour; kept a minute)
 *   NEA's dengue clusters         data.gov.sg dataset d_dbfabf16158d1b0e1c420627c0819168, GeoJSON
 *                                 (updated through the week; kept ten minutes)
 *
 * None of these requests names the block: each is the whole island's answer,
 * and the block's own is picked out here, on the device. On the hosted site
 * they go by way of its gateway (gateway.ts), which keeps the same answers a
 * minute (an hour for dengue) for everyone; elsewhere they go straight to
 * data.gov.sg. The dengue file is served without CORS headers, so a browser
 * can read it only through the gateway: locally and in the preview it is
 * `unavailable`, and the interface says it could not be read.
 *
 * Every read resolves to a Result and never rejects. Pure parsers are
 * exported for the tests, which hold them to saved real answers.
 */

import { getDataset, getJson, unavailable, untilAborted } from './http';
import { localFrame } from './shard';
import type { Result } from './types';

export const CARPARK_FEED = 'https://api.data.gov.sg/v1/transport/carpark-availability';
export const FORECAST_FEED = 'https://api-open.data.gov.sg/v2/real-time/api/two-hr-forecast';
export const DENGUE_DATASET = 'd_dbfabf16158d1b0e1c420627c0819168';

/** The datasets' pages, for Source lines. */
export const LIVE_SOURCES = Object.freeze({
  carpark: { by: 'HDB', name: 'Carpark Availability', url: 'https://data.gov.sg/datasets/d_ca933a644e55d34fe21f28b8052fac63/view' },
  forecast: { by: 'NEA', name: '2-hour Weather Forecast', url: 'https://data.gov.sg/datasets/d_3f9e064e25005b0e42969944ccaf2e7a/view' },
  dengue: { by: 'NEA', name: 'Dengue Clusters (GEOJSON)', url: `https://data.gov.sg/datasets/${DENGUE_DATASET}/view` }
});

/** A reading this old is not "now": the car park has stopped reporting. */
export const READING_FRESH_MS = 15 * 60_000;
/** Kept this long, then asked again. The free lots are never kept longer. */
export const CARPARK_KEEP_MS = 60_000;
export const FORECAST_KEEP_MS = 60_000;
export const DENGUE_KEEP_MS = 10 * 60_000;
/** Nearer than this, the nearest cluster is named; further, the sheet says none is within it. */
export const DENGUE_REACH = 2000;

/** Singapore's times without a zone ("2026-11-28T23:11:38") are Singapore time. */
export function sgTime(text: string): number {
  const t = text.trim();
  const zoned = /([+-]\d{2}:?\d{2}|Z)$/.test(t) ? t : `${t}+08:00`;
  const ms = Date.parse(zoned);
  return Number.isFinite(ms) ? ms : NaN;
}

/** A moment as Singapore's clocks show it: "11:11 pm". */
export function sgClock(ms: number): string {
  const m = Math.floor((((ms / 60_000 + 8 * 60) % 1440) + 1440) % 1440);
  const h = Math.floor(m / 60);
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m % 60).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
}

/** A day as Singapore writes it: "25 Nov 2026". */
export function sgDay(ms: number): string {
  return new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Singapore' });
}

/** Today in Singapore: the minutes of the day and the month (0 to 11). */
export function sgNow(ms: number): { minutes: number; month: number } {
  const local = new Date(ms + 8 * 3_600_000);
  return { minutes: local.getUTCHours() * 60 + local.getUTCMinutes(), month: local.getUTCMonth() };
}

// ── Car parks ───────────────────────────────────────────────────────────────

export interface Lots {
  total: number;
  free: number;
}

/** One car park's last report. */
export interface LotsReading {
  /** HDB's code, as in places.json. */
  code: string;
  /** Lots for cars (HDB's type C), motorcycles (Y) and heavy vehicles (H), where it has them. */
  cars: Lots | null;
  motorcycles: Lots | null;
  heavy: Lots | null;
  /** When the car park reported, ms since epoch. */
  at: number;
}

export interface LotsFeed {
  /** The feed's own time, ms. */
  at: number;
  readings: ReadonlyMap<string, LotsReading>;
}

const count = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && /^\s*\d+\s*$/.test(v) ? Number(v) : NaN;
  return Number.isFinite(n) && n >= 0 ? n : null;
};

/** The feed as data.gov.sg gives it, or null when it is not that. */
export function parseLots(body: unknown): LotsFeed | null {
  const item = (body as { items?: { timestamp?: unknown; carpark_data?: unknown }[] } | null)?.items?.[0];
  if (!item || !Array.isArray(item.carpark_data)) return null;
  const at = typeof item.timestamp === 'string' ? sgTime(item.timestamp) : NaN;
  const readings = new Map<string, LotsReading>();
  for (const c of item.carpark_data as { carpark_number?: unknown; update_datetime?: unknown; carpark_info?: unknown }[]) {
    const code = typeof c?.carpark_number === 'string' ? c.carpark_number.trim() : '';
    const when = typeof c?.update_datetime === 'string' ? sgTime(c.update_datetime) : NaN;
    if (!code || !Number.isFinite(when) || !Array.isArray(c.carpark_info)) continue;
    const of = (type: string): Lots | null => {
      const i = (c.carpark_info as { lot_type?: unknown; total_lots?: unknown; lots_available?: unknown }[]).find((x) => x?.lot_type === type);
      const total = count(i?.total_lots);
      const free = count(i?.lots_available);
      return i && total !== null && free !== null && total > 0 ? { total, free: Math.min(free, total) } : null;
    };
    readings.set(code, { code, cars: of('C'), motorcycles: of('Y'), heavy: of('H'), at: when });
  }
  return { at: Number.isFinite(at) ? at : Math.max(0, ...[...readings.values()].map((r) => r.at)), readings };
}

/**
 * What can be said of one car park now: its car lots when its last report is
 * recent, when that report was when it is not, or nothing when the feed does
 * not list it (or it has no car lots).
 */
export type LotsNow = { state: 'fresh'; lots: Lots; at: number } | { state: 'stale'; at: number } | { state: 'none' };

export function lotsNow(feed: LotsFeed | null, code: string, now: number): LotsNow {
  const r = feed?.readings.get(code);
  if (!r?.cars) return { state: 'none' };
  // A report from the future (a clock running fast) counts as now; one more than 15 minutes old does not.
  return now - r.at <= READING_FRESH_MS ? { state: 'fresh', lots: r.cars, at: r.at } : { state: 'stale', at: r.at };
}

let lotsKept: { feed: LotsFeed; at: number } | null = null;
let lotsAsked: Promise<Result<LotsFeed>> | null = null;

/** The island's free lots, as recent as a minute, shared by every caller. */
export function loadLots(signal?: AbortSignal, now = Date.now()): Promise<Result<LotsFeed>> {
  if (lotsKept && now - lotsKept.at < CARPARK_KEEP_MS) return Promise.resolve({ status: 'ok', data: lotsKept.feed, fetchedAt: lotsKept.at });
  lotsAsked ??= getJson(CARPARK_FEED, { service: 'datagov', timeoutMs: 12000, retries: 1 })
    .then((r): Result<LotsFeed> => {
      if (!r.ok) return r.result;
      const feed = parseLots(r.body);
      if (!feed) return unavailable('datagov', 'bad-response', 'not the car park feed');
      lotsKept = { feed, at: Date.now() };
      return { status: 'ok', data: feed, fetchedAt: lotsKept.at };
    })
    .finally(() => {
      lotsAsked = null;
    });
  // Shared by every caller; one giving up does not stop it for the rest.
  return untilAborted(lotsAsked, signal).then((r): Result<LotsFeed> => r ?? { status: 'aborted' });
}

// ── The two-hour forecast ───────────────────────────────────────────────────

export interface ForecastArea {
  name: string;
  lat: number;
  lng: number;
  /** NEA's words: "Thundery Showers", "Partly Cloudy (Night)". */
  forecast: string;
}

export interface ForecastFeed {
  areas: ForecastArea[];
  /** When NEA issued it, and the two hours it is for, ms. */
  issued: number;
  from: number;
  to: number;
}

/** The forecast as data.gov.sg gives it, or null when it is not that. */
export function parseForecast(body: unknown): ForecastFeed | null {
  const data = (body as { data?: { area_metadata?: unknown; items?: unknown } } | null)?.data;
  const meta = Array.isArray(data?.area_metadata) ? (data.area_metadata as { name?: unknown; label_location?: { latitude?: unknown; longitude?: unknown } }[]) : null;
  const item = Array.isArray(data?.items) ? (data.items[0] as { update_timestamp?: unknown; valid_period?: { start?: unknown; end?: unknown }; forecasts?: unknown } | undefined) : undefined;
  if (!meta || !item || !Array.isArray(item.forecasts)) return null;
  const said = new Map<string, string>();
  for (const f of item.forecasts as { area?: unknown; forecast?: unknown }[]) if (typeof f?.area === 'string' && typeof f.forecast === 'string') said.set(f.area, f.forecast.trim());
  const areas: ForecastArea[] = [];
  for (const m of meta) {
    const lat = Number(m?.label_location?.latitude);
    const lng = Number(m?.label_location?.longitude);
    const forecast = typeof m?.name === 'string' ? said.get(m.name) : undefined;
    if (typeof m?.name === 'string' && forecast && Number.isFinite(lat) && Number.isFinite(lng)) areas.push({ name: m.name, lat, lng, forecast });
  }
  const t = (v: unknown) => (typeof v === 'string' ? sgTime(v) : NaN);
  const [issued, from, to] = [t(item.update_timestamp), t(item.valid_period?.start), t(item.valid_period?.end)];
  if (!areas.length || !Number.isFinite(from) || !Number.isFinite(to)) return null;
  return { areas, issued: Number.isFinite(issued) ? issued : from, from, to };
}

/** The forecast for the area whose label NEA puts nearest the block, while it is still for now; null once its two hours are over. */
export function forecastAt(feed: ForecastFeed | null, at: { lat: number; lng: number }, now: number): (ForecastArea & { issued: number; from: number; to: number }) | null {
  if (!feed || now > feed.to || now < feed.from - 30 * 60_000) return null;
  const frame = localFrame(at.lat, at.lng);
  let best: ForecastArea | null = null;
  let bestD = Infinity;
  for (const a of feed.areas) {
    const d = Math.hypot(...frame.toLocal(a.lat, a.lng));
    if (d < bestD) [best, bestD] = [a, d];
  }
  return best ? { ...best, issued: feed.issued, from: feed.from, to: feed.to } : null;
}

/** NEA's words as a sentence starts: "Thundery Showers" is "Thundery showers"; "(Day)" and "(Night)" are dropped, the clock says which. */
export function weatherWords(forecast: string): string {
  const t = forecast.replace(/\s*\((Day|Night)\)\s*$/i, '').trim().toLowerCase();
  return t.charAt(0).toUpperCase() + t.slice(1);
}

let forecastKept: { feed: ForecastFeed; at: number } | null = null;
let forecastAsked: Promise<Result<ForecastFeed>> | null = null;

/** NEA's two-hour forecast for the island, as recent as a minute. */
export function loadForecast(signal?: AbortSignal, now = Date.now()): Promise<Result<ForecastFeed>> {
  if (forecastKept && now - forecastKept.at < FORECAST_KEEP_MS) return Promise.resolve({ status: 'ok', data: forecastKept.feed, fetchedAt: forecastKept.at });
  forecastAsked ??= getJson(FORECAST_FEED, { service: 'datagov', timeoutMs: 10000, retries: 1 })
    .then((r): Result<ForecastFeed> => {
      if (!r.ok) return r.result;
      const feed = parseForecast(r.body);
      if (!feed) return unavailable('datagov', 'bad-response', 'not the two-hour forecast');
      forecastKept = { feed, at: Date.now() };
      return { status: 'ok', data: feed, fetchedAt: forecastKept.at };
    })
    .finally(() => {
      forecastAsked = null;
    });
  // Shared by every caller; one giving up does not stop it for the rest.
  return untilAborted(forecastAsked, signal).then((r): Result<ForecastFeed> => r ?? { status: 'aborted' });
}

// ── Dengue clusters ─────────────────────────────────────────────────────────

export interface Cluster {
  /** NEA's words for where it is: "Ang Mo Kio Ave 9 (Blk 620, 625, 627)". */
  locality: string;
  /** Cases NEA counts in it. */
  cases: number;
  /** Its outline: polygons of rings of [lat, lng], the first ring of each the outside. */
  polygons: [number, number][][][];
  /** When NEA last changed it, ms. */
  updated: number;
}

/** "20261125141507", NEA's stamp in Singapore time. */
function stamp(v: unknown): number {
  const m = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})$/.exec(String(v ?? '').trim());
  return m ? sgTime(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}`) : NaN;
}

/** NEA's clusters from the GeoJSON file, or null when it is not that. */
export function parseClusters(body: unknown): Cluster[] | null {
  const features = (body as { features?: unknown } | null)?.features;
  if (!Array.isArray(features)) return null;
  const out: Cluster[] = [];
  for (const f of features as { properties?: Record<string, unknown>; geometry?: { type?: unknown; coordinates?: unknown } }[]) {
    const g = f?.geometry;
    const raw = g?.type === 'Polygon' ? [g.coordinates] : g?.type === 'MultiPolygon' ? (g.coordinates as unknown[]) : null;
    if (!Array.isArray(raw)) continue;
    const polygons = raw
      .map((poly) => (Array.isArray(poly) ? poly.map((ring) => (Array.isArray(ring) ? ring.filter((p) => Array.isArray(p) && p.length >= 2).map((p) => [Number(p[1]), Number(p[0])] as [number, number]) : [])).filter((r) => r.length >= 3) : []))
      .filter((p) => p.length > 0);
    if (!polygons.length) continue;
    const cases = count(f.properties?.CASE_SIZE) ?? 0;
    out.push({ locality: String(f.properties?.LOCALITY ?? '').trim().replace(/\s+/g, ' '), cases, polygons, updated: stamp(f.properties?.FMEL_UPD_D) });
  }
  return out;
}

/** What NEA's clusters say of one block. */
export interface DengueHere {
  /** The cluster the block stands in, if it stands in one. */
  inside: Cluster | null;
  /** Otherwise the nearest within DENGUE_REACH: how far its edge is, m, and which way. */
  nearest: { cluster: Cluster; distance: number; bearing: number } | null;
  /** Active clusters island-wide. */
  count: number;
  /** The latest change among them, ms (NaN when NEA gave none). */
  latest: number;
}

function inRing(x: number, y: number, ring: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function toSegment(px: number, py: number, [ax, ay]: [number, number], [bx, by]: [number, number]): [number, number] {
  const [dx, dy] = [bx - ax, by - ay];
  const len = dx * dx + dy * dy;
  const t = len ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len)) : 0;
  return [ax + t * dx, ay + t * dy];
}

/** Where a block stands against NEA's clusters, measured in its own frame. Pure. */
export function dengueAt(clusters: Cluster[], at: { lat: number; lng: number }): DengueHere {
  const frame = localFrame(at.lat, at.lng);
  let inside: Cluster | null = null;
  let nearest: DengueHere['nearest'] = null;
  for (const c of clusters) {
    const polys = c.polygons.map((p) => p.map((ring) => ring.map(([lat, lng]) => frame.toLocal(lat, lng))));
    // Inside a polygon's outside ring and none of its holes.
    if (polys.some((p) => inRing(0, 0, p[0]) && !p.slice(1).some((hole) => inRing(0, 0, hole)))) {
      if (!inside || c.cases > inside.cases) inside = c;
      continue;
    }
    for (const p of polys)
      for (const ring of p)
        for (let i = 0; i < ring.length; i++) {
          const [x, y] = toSegment(0, 0, ring[i], ring[(i + 1) % ring.length]);
          const d = Math.hypot(x, y);
          if (d <= DENGUE_REACH && (!nearest || d < nearest.distance)) nearest = { cluster: c, distance: d, bearing: ((Math.atan2(x, y) * 180) / Math.PI + 360) % 360 };
        }
  }
  const times = clusters.map((c) => c.updated).filter(Number.isFinite);
  return { inside, nearest: inside ? null : nearest, count: clusters.length, latest: times.length ? Math.max(...times) : NaN };
}

let dengueKept: { clusters: Cluster[]; at: number } | null = null;
let dengueAsked: Promise<Result<Cluster[]>> | null = null;

/** NEA's active clusters, as recent as ten minutes. */
export function loadDengue(signal?: AbortSignal, now = Date.now()): Promise<Result<Cluster[]>> {
  if (dengueKept && now - dengueKept.at < DENGUE_KEEP_MS) return Promise.resolve({ status: 'ok', data: dengueKept.clusters, fetchedAt: dengueKept.at });
  dengueAsked ??= getDataset(DENGUE_DATASET, { service: 'datagov', timeoutMs: 15000, retries: 1 })
    .then((r): Result<Cluster[]> => {
      if (!r.ok) return r.result;
      const clusters = parseClusters(r.body);
      if (!clusters) return unavailable('datagov', 'bad-response', 'not the dengue clusters');
      dengueKept = { clusters, at: Date.now() };
      return { status: 'ok', data: clusters, fetchedAt: dengueKept.at };
    })
    .finally(() => {
      dengueAsked = null;
    });
  // Shared by every caller; one giving up does not stop it for the rest.
  return untilAborted(dengueAsked, signal).then((r): Result<Cluster[]> => r ?? { status: 'aborted' });
}

/** Forgets every kept answer. For tests. */
export function clearLive(): void {
  lotsKept = forecastKept = null;
  dengueKept = null;
  lotsAsked = forecastAsked = null;
  dengueAsked = null;
}
