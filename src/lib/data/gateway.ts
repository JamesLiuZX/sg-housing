/**
 * The site's gateway to the public data, /api/gov, as one table: the exact
 * upstream endpoints Blk asks, the query each may carry, and how long an
 * answer from each may be kept. Two readers share it, so they cannot drift:
 *
 * - the browser (http.ts) sends a request through the gateway only when the
 *   table takes it, in one canonical spelling, so the site's CDN serves one
 *   person's lookup to the next;
 * - the function (api/_lib/gov.ts) refuses anything the table does not take:
 *   it is not an open proxy.
 *
 * To add an endpoint, add a row to ENDPOINTS (or a resource to DATASTORE, or a
 * dataset to DATASETS) with a check for every query parameter. A parameter
 * without a check is refused. Pure: no imports, no network.
 */

/** Seconds. */
const MINUTE = 60;
const HOUR = 3600;

/** A query parameter's check: the value to send upstream, or null to refuse the request. */
export type Check = (value: string) => string | null;

export interface Endpoint {
  /** The upstream address, without a query. */
  url: string;
  /** Every query parameter it may carry. */
  params: Readonly<Record<string, Check>>;
  /** Parameters it must carry. */
  required?: readonly string[];
  /** How long a good answer may be kept, seconds: by the site's CDN, and by browsers. 0 is never. */
  cdn: number;
  browser: number;
}

// ── Checks ──────────────────────────────────────────────────────────────────

/** A whole number from `min` to `max`, written plainly. */
export const int =
  (min: number, max: number): Check =>
  (v) => {
    if (!/^\d{1,9}$/.test(v)) return null;
    const n = Number(v);
    return n >= min && n <= max ? String(n) : null;
  };

/** Text matching `pattern`, at most `max` characters. */
export const text =
  (pattern: RegExp, max: number): Check =>
  (v) =>
    v.length <= max && pattern.test(v) ? v : null;

/** One of a fixed set. */
export const oneOf =
  (values: Iterable<string>): Check =>
  (v) =>
    new Set(values).has(v) ? v : null;

const NAME = /^[a-z0-9_]{1,40}$/;
/** The datastore's column values Blk sends: block numbers, street names, flat types, words of a name. */
const VALUE = /^[\p{L}\p{N} .,'’()/&@#-]{0,120}$/u;

function plainValue(v: unknown): v is string | number {
  return (typeof v === 'string' && VALUE.test(v)) || (typeof v === 'number' && Number.isFinite(v));
}

/**
 * A datastore `filters` or `q` object: column names to a value or a list of
 * values, as data.gov.sg takes them. Rewritten with its keys sorted, so the
 * same question is always spelt the same way.
 */
export const columns =
  (max: number): Check =>
  (v) => {
    if (v.length > max) return null;
    let o: unknown;
    try {
      o = JSON.parse(v);
    } catch {
      return null;
    }
    if (typeof o !== 'object' || o === null || Array.isArray(o)) return null;
    const out: Record<string, string | number | (string | number)[]> = {};
    for (const key of Object.keys(o).sort()) {
      const val = (o as Record<string, unknown>)[key];
      if (!NAME.test(key)) return null;
      if (Array.isArray(val)) {
        if (val.length < 1 || val.length > 200 || !val.every(plainValue)) return null;
        out[key] = val;
      } else if (plainValue(val)) out[key] = val;
      else return null;
    }
    return Object.keys(out).length ? JSON.stringify(out) : null;
  };

/** A comma-separated list of column names. */
const fieldList = text(/^[a-z0-9_]{1,40}(,[a-z0-9_]{1,40}){0,39}$/, 1000);
/** Columns to sort by, each optionally `asc` or `desc`. */
const sortList = text(/^[a-z0-9_]{1,40}( (asc|desc))?(, ?[a-z0-9_]{1,40}( (asc|desc))?){0,4}$/, 240);
/** "2026-11-28" or "2026-11-28T15:42:00", as data.gov.sg's real-time APIs take a moment. */
const moment = text(/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}:\d{2})?$/, 19);
/** data.gov.sg's v2 page token. */
const pageToken = text(/^[A-Za-z0-9+/=_-]{1,200}$/, 200);

// ── The table ───────────────────────────────────────────────────────────────

/**
 * The datastore resources Blk reads, and how long the site's CDN may keep an
 * answer from each. A registration check is not kept anywhere: it is what
 * someone typed about a person (cea.ts promises as much).
 */
export const DATASTORE: Readonly<Record<string, { name: string; cdn: number; browser: number }>> = Object.freeze({
  // Refreshed monthly.
  d_17f5382f26140b1fdae0ba2ef6239d2f: { name: 'HDB Property Information', cdn: 12 * HOUR, browser: HOUR },
  // Refreshed daily as resales register.
  d_8b84c4ee58e3cfc0ece0d773c8ca6abc: { name: 'Resale flat prices from Jan-2017', cdn: 3 * HOUR, browser: HOUR },
  // HDB's median rents, published once a quarter.
  d_23000a00c52996c55106084ed0339566: { name: 'Median Rent by Town and Flat Type', cdn: 12 * HOUR, browser: HOUR },
  // CEA's register: never kept.
  d_07c63be0f37e6e59c07a4ddc2fd87fcb: { name: 'CEA Salesperson Information', cdn: 0, browser: 0 }
});

/** data.gov.sg datasets the gateway downloads whole: their poll-download link, then the file it points to. */
export const DATASETS: Readonly<Record<string, { name: string; cdn: number; browser: number }>> = Object.freeze({
  // NEA, updated through the week. The file is served without CORS headers, so a browser cannot fetch it itself.
  d_dbfabf16158d1b0e1c420627c0819168: { name: 'Dengue Clusters (GEOJSON)', cdn: HOUR, browser: 10 * MINUTE }
});

/** The address data.gov.sg gives a dataset's download link at. */
export function pollDownloadUrl(dataset: string): string {
  return `https://api-open.data.gov.sg/v1/public/api/datasets/${dataset}/poll-download`;
}

/** Where a dataset's file may be fetched from: data.gov.sg's own bucket, nowhere else. */
export const DOWNLOAD_PREFIX = 'https://s3.ap-southeast-1.amazonaws.com/blobs.data.gov.sg/';

export const ENDPOINTS: Readonly<Record<string, Endpoint>> = Object.freeze({
  /** HDB Property Information, resale prices, CEA's register: datastore searches. Kept per resource (DATASTORE). */
  datastore: {
    url: 'https://data.gov.sg/api/action/datastore_search',
    params: {
      resource_id: oneOf(Object.keys(DATASTORE)),
      filters: columns(4000),
      q: columns(400),
      fields: fieldList,
      sort: sortList,
      limit: int(1, 10000),
      offset: int(0, 1000000)
    },
    required: ['resource_id'],
    cdn: 0,
    browser: 0
  },
  /** HDB car parks' free lots, every minute (LTA DataMall's feed as data.gov.sg serves it). */
  'carpark-availability': {
    url: 'https://api.data.gov.sg/v1/transport/carpark-availability',
    params: { date_time: moment },
    cdn: MINUTE,
    browser: 0
  },
  /** NEA's two-hour forecast by area. */
  'two-hr-forecast': {
    url: 'https://api-open.data.gov.sg/v2/real-time/api/two-hr-forecast',
    params: { date: moment, paginationToken: pageToken },
    cdn: MINUTE,
    browser: 0
  },
  /** NEA's PSI readings by region. */
  psi: {
    url: 'https://api-open.data.gov.sg/v2/real-time/api/psi',
    params: { date: moment, paginationToken: pageToken },
    cdn: MINUTE,
    browser: 0
  }
});

// ── Reading a request ───────────────────────────────────────────────────────

/** A request the gateway takes, spelt one way. */
export interface Routed {
  /** The endpoint's name in ENDPOINTS, or "dataset". */
  ep: string;
  /** The upstream address to ask (for a dataset, its poll-download link). */
  upstream: string;
  /** The gateway's own query for it, canonical: what goes after /api/gov?. */
  query: string;
  cdn: number;
  browser: number;
}

const canonical = (pairs: [string, string][]): string =>
  pairs
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join('&');

/** Checks every parameter of `query` against an endpoint. The checked pairs, or null to refuse. */
function checked(endpoint: Endpoint, query: Iterable<[string, string]>, skip: string | null): [string, string][] | null {
  const out: [string, string][] = [];
  const seen = new Set<string>();
  for (const [name, value] of query) {
    if (name === skip) continue;
    const check = Object.prototype.hasOwnProperty.call(endpoint.params, name) ? endpoint.params[name] : undefined;
    // A parameter the table does not know, or the same one twice, is refused rather than dropped.
    if (!check || seen.has(name)) return null;
    seen.add(name);
    const v = check(value);
    if (v === null) return null;
    out.push([name, v]);
  }
  for (const name of endpoint.required ?? []) if (!seen.has(name)) return null;
  return out;
}

function routedEndpoint(ep: string, endpoint: Endpoint, pairs: [string, string][]): Routed {
  const upstream = pairs.length ? `${endpoint.url}?${canonical([...pairs])}` : endpoint.url;
  // A datastore answer is kept as long as its resource allows.
  const kept = ep === 'datastore' ? DATASTORE[pairs.find(([k]) => k === 'resource_id')![1]] : endpoint;
  return { ep, upstream, query: canonical([['ep', ep], ...pairs]), cdn: kept.cdn, browser: kept.browser };
}

/**
 * The gateway request for an upstream address the app is about to ask, or
 * null when the gateway does not take it (then the app asks it directly).
 * For the browser.
 */
export function routeUpstream(url: string): Routed | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' || u.username || u.password || u.port || u.hash) return null;
  const base = `${u.origin}${u.pathname}`;
  for (const [ep, endpoint] of Object.entries(ENDPOINTS)) {
    if (endpoint.url !== base) continue;
    const pairs = checked(endpoint, u.searchParams, null);
    return pairs ? routedEndpoint(ep, endpoint, pairs) : null;
  }
  return null;
}

/** The gateway request for a whole dataset, or null for one the table does not have. */
export function routeDataset(dataset: string): Routed | null {
  const d = Object.prototype.hasOwnProperty.call(DATASETS, dataset) ? DATASETS[dataset] : undefined;
  if (!d) return null;
  return { ep: 'dataset', upstream: pollDownloadUrl(dataset), query: canonical([['ep', 'dataset'], ['id', dataset]]), cdn: d.cdn, browser: d.browser };
}

/**
 * What a request to the gateway asks for, or why it is refused. For the
 * function: everything in the query is checked, nothing is passed on unread.
 */
export function routeGateway(query: URLSearchParams): Routed | { refused: string } {
  const eps = query.getAll('ep');
  if (eps.length !== 1) return { refused: 'name one endpoint with ep=' };
  const ep = eps[0];
  if (ep === 'dataset') {
    const ids = query.getAll('id');
    if (ids.length !== 1 || [...query.keys()].some((k) => k !== 'ep' && k !== 'id')) return { refused: 'a dataset takes id= alone' };
    return routeDataset(ids[0]) ?? { refused: 'not a dataset Blk reads' };
  }
  const endpoint = Object.prototype.hasOwnProperty.call(ENDPOINTS, ep) ? ENDPOINTS[ep] : undefined;
  if (!endpoint) return { refused: 'not an endpoint Blk reads' };
  const pairs = checked(endpoint, query, 'ep');
  return pairs ? routedEndpoint(ep, endpoint, pairs) : { refused: 'a parameter is not one Blk sends' };
}
