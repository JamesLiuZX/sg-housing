#!/usr/bin/env node
/**
 * Builds Blk's block index: HDB's building footprints, simplified and packed
 * into one small JSON file per two-digit postal sector, so the app can turn a
 * postal code into a footprint with one static fetch of a few kilobytes; and
 * the address list, every block's postal code, number and street in one file,
 * which the app searches on the device.
 *
 *   npm run blocks                        download both datasets and rebuild public/blocks/
 *   npm run blocks -- --input f.geojson   use footprints already downloaded
 *   npm run blocks -- --property f.csv    use HDB Property Information already downloaded
 *   npm run blocks -- --out some/dir      write somewhere else
 *
 * Node 22, no dependencies. The pure functions are exported so the tests can
 * check that what this script packs is exactly what src/lib/data/shard.ts
 * unpacks; `main()` only runs when the file is executed directly.
 *
 * Shard format (version 1), public/blocks/<NN>.json:
 *
 *   { "v": 1, "sector": "12", "origin": [lat, lng], "unit": 0.1,
 *     "blocks": [["121440", "440A", "<ring>", "<ring>", ...], ...] }
 *
 * - `origin` is the latitude and longitude of a local east-north frame for the
 *   whole file; `unit` is metres per coordinate step (decimetres).
 * - Each block row is postal code, block number, then rings. Rings come part
 *   by part: an outer ring (counter-clockwise, seen from above with north up)
 *   followed by that part's holes (clockwise). The block's largest part is first.
 * - A ring is a string. Its vertices are integers in `unit`s east and north of
 *   `origin`: the first vertex as is, every later one as the difference from
 *   the previous one, x then y. Each integer is zigzag-encoded (0, -1, 1, -2,
 *   ... become 0, 1, 2, 3, ...) and written five bits at a time, least
 *   significant first, as characters of ALPHABET: indices 0 to 31 end a
 *   number, 32 to 63 mean "more to come". This is Google's polyline idea with
 *   an alphabet that never needs escaping in JSON or URLs. It is about half the
 *   size of the same integers written as JSON arrays.
 * - Rings are not closed: the first vertex is not repeated at the end.
 *
 * Address list (version 1), public/blocks/addresses.json: every block's postal
 * code, block number and street, so the app can search addresses on the
 * device without loading the sector files.
 *
 *   { "v": 1, "built": "...", "blocks": 13509, "streets": ["ADMIRALTY DR", ...],
 *     "postal": "<n>", "blk": "<b>", "street": "<n>", "at": "<z>" }
 *
 * - One block after another in ascending postal-code order; each of the four
 *   strings holds one item per block in that order.
 * - `streets` is every street the list names, in HDB's spelling ("CLEMENTI
 *   AVE 3"), sorted.
 * - `postal`: each postal code as its difference from the one before (the
 *   first from 0), as an unsigned number.
 * - `blk`: one character when the block number is the postal code's last
 *   three digits as a number plus an optional letter: that letter, or "." for
 *   none ("440A" at 121440 is "A", "19" at 270019 is "."); otherwise the
 *   number in full between brackets, "(41)".
 * - `street`: one plus the street's index in `streets` as an unsigned number,
 *   or 0 where the street is not known for certain.
 * - `at`: the footprint's centroid (the origin `loadBlock` puts the block at),
 *   latitude then longitude in units of 0.00001 degrees, about a metre, each
 *   as its signed difference from the previous block's.
 * - Numbers are written five bits at a time in ALPHABET as the rings are;
 *   unsigned ones skip the zigzag step.
 *
 * Street names come from HDB Property Information, which has block numbers
 * and streets but no postal codes; the footprints have postal codes and SLA's
 * street code but no street names. `joinStreets` joins the two; see there.
 */

import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';

export const SHARD_VERSION = 1;
export const ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_';

/** data.gov.sg "HDB Existing Building": one footprint polygon per block. */
export const FOOTPRINT_DATASET = 'd_16b157c52ed637edd6ba1232e026258d';
/** data.gov.sg "HDB Property Information": block number, street and facts per block; no postal code. */
export const PROPERTY_DATASET = 'd_17f5382f26140b1fdae0ba2ef6239d2f';
export const ADDRESS_VERSION = 1;

export const DEFAULTS = Object.freeze({
  /** Douglas-Peucker tolerance, metres. Keeps every step a person would notice from the street. */
  tolerance: 0.3,
  /** Metres per stored coordinate step. */
  unit: 0.1,
  /** Holes smaller than this (m²) are air wells and light wells, not courtyards; they are dropped. */
  minHole: 50,
  /** Separate parts smaller than this (m²) are bin centres and lift shafts beside the block; dropped. */
  minPart: 25
});

// WGS84. The frame below must match src/lib/data/shard.ts exactly.
const WGS84_A = 6378137;
const WGS84_E2 = 0.00669437999014;
const RAD = Math.PI / 180;

/**
 * A local tangent-plane frame: metres east (x) and north (y) of an origin.
 * The scale factors are the ellipsoid's radii of curvature at the origin, so
 * distances and bearings are true at the origin and within a few parts per
 * million anywhere in a postal sector. A plain sphere would stretch
 * north-south distances against east-west ones by 0.7% at this latitude,
 * enough to turn a facade by a fifth of a degree.
 */
export function localFrame(lat0, lng0) {
  const s = Math.sin(lat0 * RAD);
  const w = 1 - WGS84_E2 * s * s;
  const meridional = (WGS84_A * (1 - WGS84_E2)) / (w * Math.sqrt(w));
  const primeVertical = WGS84_A / Math.sqrt(w);
  const kx = primeVertical * Math.cos(lat0 * RAD) * RAD;
  const ky = meridional * RAD;
  return {
    toLocal: (lat, lng) => [(lng - lng0) * kx, (lat - lat0) * ky],
    toLatLng: (x, y) => [lat0 + y / ky, lng0 + x / kx]
  };
}

export function signedArea(ring) {
  let s = 0;
  for (let i = 0, n = ring.length; i < n; i++) {
    const [x0, y0] = ring[i];
    const [x1, y1] = ring[(i + 1) % n];
    s += x0 * y1 - x1 * y0;
  }
  return s / 2;
}

function distToSegment(p, a, b) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  let t = len2 > 0 ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}

/** Douglas-Peucker on an open chain, iterative so a long ring cannot overflow the stack. */
function simplifyChain(pts, tol) {
  const keep = new Uint8Array(pts.length);
  keep[0] = 1;
  keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [i, j] = stack.pop();
    let worst = -1;
    let worstDist = tol;
    for (let k = i + 1; k < j; k++) {
      const d = distToSegment(pts[k], pts[i], pts[j]);
      if (d > worstDist) {
        worstDist = d;
        worst = k;
      }
    }
    if (worst >= 0) {
      keep[worst] = 1;
      stack.push([i, worst], [worst, j]);
    }
  }
  return pts.filter((_, k) => keep[k]);
}

/**
 * Douglas-Peucker on a closed ring. A ring has no natural ends, so it is split
 * at two vertices that are certainly corners: the one farthest from the
 * centre, and the one farthest from that. Both halves are then simplified.
 */
export function simplifyRing(ring, tol) {
  const n = ring.length;
  if (n <= 3 || tol <= 0) return ring.slice();
  let cx = 0;
  let cy = 0;
  for (const [x, y] of ring) {
    cx += x;
    cy += y;
  }
  cx /= n;
  cy /= n;
  const farthest = (from) => {
    let best = 0;
    let bestDist = -1;
    ring.forEach((p, i) => {
      const d = Math.hypot(p[0] - from[0], p[1] - from[1]);
      if (d > bestDist) {
        bestDist = d;
        best = i;
      }
    });
    return best;
  };
  const a = farthest([cx, cy]);
  const b = farthest(ring[a]);
  const turned = ring.slice(a).concat(ring.slice(0, a));
  const split = (b - a + n) % n;
  const first = simplifyChain(turned.slice(0, split + 1), tol);
  const second = simplifyChain(turned.slice(split).concat([turned[0]]), tol);
  return first.concat(second.slice(1, -1));
}

/** Rounds to whole units and drops the repeated and perfectly straight-through vertices rounding leaves behind. */
export function quantizeRing(ring, unit) {
  let pts = ring.map(([x, y]) => [Math.round(x / unit), Math.round(y / unit)]);
  pts = pts.filter((p, i) => {
    const q = pts[(i + 1) % pts.length];
    return p[0] !== q[0] || p[1] !== q[1];
  });
  let changed = true;
  while (changed && pts.length > 3) {
    changed = false;
    for (let i = 0; i < pts.length && pts.length > 3; i++) {
      const p = pts[(i + pts.length - 1) % pts.length];
      const q = pts[i];
      const r = pts[(i + 1) % pts.length];
      const cross = (q[0] - p[0]) * (r[1] - q[1]) - (q[1] - p[1]) * (r[0] - q[0]);
      // Zero cross product: either straight through (redundant) or a spike doubling back (degenerate).
      if (cross === 0) {
        pts.splice(i, 1);
        changed = true;
        i--;
      }
    }
  }
  return pts;
}

function segmentsCross(a, b, c, d) {
  const o = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  const o1 = o(a, b, c);
  const o2 = o(a, b, d);
  const o3 = o(c, d, a);
  const o4 = o(c, d, b);
  if (o1 !== o2 && o3 !== o4 && o1 !== 0 && o2 !== 0 && o3 !== 0 && o4 !== 0) return true;
  const on = (p, q, r) =>
    Math.min(p[0], q[0]) <= r[0] && r[0] <= Math.max(p[0], q[0]) && Math.min(p[1], q[1]) <= r[1] && r[1] <= Math.max(p[1], q[1]);
  return (o1 === 0 && on(a, b, c)) || (o2 === 0 && on(a, b, d)) || (o3 === 0 && on(c, d, a)) || (o4 === 0 && on(c, d, b));
}

/** True when no two non-adjacent edges touch. Simplification can fold a thin ring over itself; this catches it. */
export function isSimpleRing(ring) {
  const n = ring.length;
  if (n < 3) return false;
  for (let i = 0; i < n; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % n];
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      if (segmentsCross(a, b, ring[j], ring[(j + 1) % n])) return false;
    }
  }
  return true;
}

/**
 * Simplifies and quantizes one ring, stepping the tolerance down if the result
 * folds over itself or loses more than 2% of its area. Returns integer units,
 * oriented counter-clockwise for an outer ring and clockwise for a hole.
 */
export function packRing(ring, { tolerance, unit, hole }) {
  const area0 = Math.abs(signedArea(ring));
  let pts = null;
  for (const tol of [tolerance, tolerance / 2, 0]) {
    const q = quantizeRing(simplifyRing(ring, tol), unit);
    if (q.length < 3) continue;
    const area = (Math.abs(signedArea(q)) * unit * unit);
    if (isSimpleRing(q) && Math.abs(area - area0) <= 0.02 * area0) {
      pts = q;
      break;
    }
    pts = q;
  }
  if (!pts || pts.length < 3) return null;
  const ccw = signedArea(pts) > 0;
  if (ccw === hole) pts.reverse();
  return pts;
}

export function encodeInt(v) {
  let z = v < 0 ? -2 * v - 1 : 2 * v;
  let s = '';
  while (z >= 32) {
    s += ALPHABET[32 + (z % 32)];
    z = Math.floor(z / 32);
  }
  return s + ALPHABET[z];
}

/** Integer-unit vertices to the ring string described at the top of this file. */
export function encodeRing(pts) {
  let s = '';
  let px = 0;
  let py = 0;
  for (const [x, y] of pts) {
    s += encodeInt(x - px) + encodeInt(y - py);
    px = x;
    py = y;
  }
  return s;
}

/** Postal codes are six digits; the dataset has carried them as numbers before, which drops a leading zero. */
export function normalisePostal(v) {
  const s = String(v ?? '').trim();
  return /^\d{1,6}$/.test(s) ? s.padStart(6, '0') : null;
}

function polygonsOf(geometry) {
  if (!geometry) return [];
  if (geometry.type === 'Polygon') return [geometry.coordinates];
  if (geometry.type === 'MultiPolygon') return geometry.coordinates;
  return [];
}

/** GeoJSON ring [[lng, lat], ...] to plain [lat, lng] pairs without the closing repeat. */
function openRing(coords) {
  const pts = coords.map(([lng, lat]) => [lat, lng]);
  const last = pts.length - 1;
  if (last > 0 && pts[0][0] === pts[last][0] && pts[0][1] === pts[last][1]) pts.pop();
  return pts;
}

/**
 * Area-weighted centroid of packed rings (integer units, outer rings
 * counter-clockwise and holes clockwise), in metres. The same sum as
 * centroidOf in src/lib/data/shard.ts runs on the decoded rings, so the
 * address list and `loadBlock` agree on where a block is.
 */
export function ringsCentroid(rings, unit) {
  let cx = 0;
  let cy = 0;
  let a = 0;
  for (const r of rings)
    for (let i = 0, n = r.length; i < n; i++) {
      const [x0, y0] = r[i];
      const [x1, y1] = r[(i + 1) % n];
      const k = x0 * y1 - x1 * y0;
      cx += (x0 + x1) * k;
      cy += (y0 + y1) * k;
      a += k;
    }
  if (a === 0) return [rings[0][0][0] * unit, rings[0][0][1] * unit];
  return [(cx / (3 * a)) * unit, (cy / (3 * a)) * unit];
}

/**
 * Turns the footprint FeatureCollection into shard objects, one per sector,
 * and lists every block packed (postal code, block number, SLA street code
 * and centroid) for the address list. Pure: no I/O, so the tests can run it
 * on a hand-made collection.
 */
export function buildShards(collection, options = {}) {
  const opts = { ...DEFAULTS, ...options };
  const stats = { features: 0, blocks: 0, skipped: { postal: 0, geometry: 0 }, droppedHoles: 0, droppedParts: 0, verticesIn: 0, verticesOut: 0, maxVertices: 0 };

  // Gather by postal code first: two features with one postal code are one block in two pieces.
  const byPostal = new Map();
  for (const f of collection.features ?? []) {
    stats.features++;
    const postal = normalisePostal(f?.properties?.POSTAL_COD);
    if (!postal) {
      stats.skipped.postal++;
      continue;
    }
    const polys = polygonsOf(f.geometry).map((p) => p.map(openRing)).filter((p) => p.length && p[0].length >= 3);
    if (!polys.length) {
      stats.skipped.geometry++;
      continue;
    }
    const blk = String(f.properties.BLK_NO ?? '').trim().toUpperCase();
    const code = String(f.properties.ST_COD ?? '').trim().toUpperCase();
    const entry = byPostal.get(postal) ?? { postal, blk, code, polys: [] };
    entry.polys.push(...polys);
    byPostal.set(postal, entry);
  }

  const bySector = new Map();
  for (const entry of byPostal.values()) {
    const sector = entry.postal.slice(0, 2);
    if (!bySector.has(sector)) bySector.set(sector, []);
    bySector.get(sector).push(entry);
  }

  const shards = new Map();
  const blocks = [];
  for (const [sector, entries] of [...bySector].sort(([a], [b]) => a.localeCompare(b))) {
    // The frame's origin is the middle of the sector, rounded so that the
    // file states exactly the origin the coordinates were measured from.
    let s = Infinity;
    let w = Infinity;
    let n = -Infinity;
    let e = -Infinity;
    for (const { polys } of entries)
      for (const p of polys)
        for (const [lat, lng] of p[0]) {
          s = Math.min(s, lat);
          n = Math.max(n, lat);
          w = Math.min(w, lng);
          e = Math.max(e, lng);
        }
    const lat0 = Number(((s + n) / 2).toFixed(6));
    const lng0 = Number(((w + e) / 2).toFixed(6));
    const frame = localFrame(lat0, lng0);

    const rows = [];
    for (const entry of entries.sort((a, b) => a.postal.localeCompare(b.postal))) {
      const parts = [];
      for (const poly of entry.polys) {
        const [outer, ...holes] = poly.map((r) => r.map(([lat, lng]) => frame.toLocal(lat, lng)));
        const area = Math.abs(signedArea(outer));
        stats.verticesIn += poly.reduce((k, r) => k + r.length, 0);
        if (area < opts.minPart) {
          stats.droppedParts++;
          continue;
        }
        const packedOuter = packRing(outer, { ...opts, hole: false });
        if (!packedOuter) continue;
        const packedHoles = [];
        for (const h of holes) {
          if (Math.abs(signedArea(h)) < opts.minHole) {
            stats.droppedHoles++;
            continue;
          }
          const ph = packRing(h, { ...opts, hole: true });
          if (ph) packedHoles.push(ph);
        }
        parts.push({ area, rings: [packedOuter, ...packedHoles] });
      }
      if (!parts.length) {
        // Every part was too small to be a block, so keep the largest rather than lose the address.
        const biggest = entry.polys
          .map((p) => p[0].map(([lat, lng]) => frame.toLocal(lat, lng)))
          .sort((a, b) => Math.abs(signedArea(b)) - Math.abs(signedArea(a)))[0];
        const packed = biggest && packRing(biggest, { ...opts, hole: false });
        if (!packed) {
          stats.skipped.geometry++;
          continue;
        }
        parts.push({ area: 0, rings: [packed] });
      }
      parts.sort((a, b) => b.area - a.area);
      const rings = parts.flatMap((p) => p.rings);
      const vertices = rings.reduce((k, r) => k + r.length, 0);
      stats.verticesOut += vertices;
      stats.maxVertices = Math.max(stats.maxVertices, vertices);
      stats.blocks++;
      rows.push([entry.postal, entry.blk, ...rings.map(encodeRing)]);
      const [lat, lng] = frame.toLatLng(...ringsCentroid(rings, opts.unit));
      blocks.push({ postal: entry.postal, blk: entry.blk, code: entry.code, lat, lng });
    }
    shards.set(sector, {
      shard: { v: SHARD_VERSION, sector, origin: [lat0, lng0], unit: opts.unit, blocks: rows },
      bbox: [s, w, n, e].map((v) => Number(v.toFixed(6)))
    });
  }
  blocks.sort((a, b) => a.postal.localeCompare(b.postal));
  return { shards, blocks, stats, options: opts };
}

// ---------------------------------------------------------------------------
// Street names for the address list.

/** RFC 4180 CSV (data.gov.sg's download format) to one object per row, keyed by the header. */
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch !== '"') field += ch;
      else if (text[i + 1] === '"') {
        field += '"';
        i++;
      } else quoted = false;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      field = '';
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
    } else field += ch;
  }
  if (field !== '' || row.length) {
    row.push(field);
    rows.push(row);
  }
  const [head = [], ...body] = rows;
  const keys = head.map((h) => h.replace(/^﻿/, '').trim());
  return body.map((r) => Object.fromEntries(keys.map((k, i) => [k, r[i] ?? ''])));
}

/** HDB's abbreviations spelled out, for reading a street code's letters. The table in src/lib/data/street.ts, reversed. */
const SPELLED = {
  AVE: 'AVENUE', BT: 'BUKIT', CTRL: 'CENTRAL', CL: 'CLOSE', "C'WEALTH": 'COMMONWEALTH', CRES: 'CRESCENT', DR: 'DRIVE',
  GDN: 'GARDEN', GDNS: 'GARDENS', HTS: 'HEIGHTS', IND: 'INDUSTRIAL', JLN: 'JALAN', KG: 'KAMPONG', LOR: 'LORONG', MKT: 'MARKET',
  NTH: 'NORTH', PK: 'PARK', PL: 'PLACE', RD: 'ROAD', STH: 'SOUTH', SQ: 'SQUARE', ST: 'STREET', TG: 'TANJONG', TER: 'TERRACE', UPP: 'UPPER'
};
const NUMBERED = /^\d+[A-Z]?$/;

/**
 * The three letters SLA's street code starts with for a street in HDB's
 * spelling: "CLEMENTI AVE 3" is CLA..., "JLN BT MERAH" BUM..., "HAIG RD" HAI....
 * Spell out HDB's abbreviations, drop a leading JALAN, LORONG or KAMPONG and
 * any number after it, a closing ROAD and closing numbers ("5", "1A", not
 * "E3"); then a one-word name gives its first three letters and a longer one
 * the first two letters of its first word and the first of its last. A
 * leading "ST." is Saint, kept as ST. Read off the 640 street codes whose
 * blocks are exactly one street's in November 2026, every one of which it fits.
 */
export function codeLetters(street) {
  let w = String(street)
    .trim()
    .toUpperCase()
    .split(/\s+/)
    .map((x, i) => (i === 0 && x === 'ST.' ? 'ST' : (SPELLED[x] ?? x)).replace(/[^A-Z0-9]/g, ''))
    .filter(Boolean);
  while (w.length > 1 && ['JALAN', 'LORONG', 'KAMPONG'].includes(w[0])) w = w.slice(1);
  while (w.length > 1 && NUMBERED.test(w[0])) w = w.slice(1);
  if (w.length > 1 && w[w.length - 1] === 'ROAD') w = w.slice(0, -1);
  while (w.length > 1 && NUMBERED.test(w[w.length - 1])) w = w.slice(0, -1);
  if (!w.length) return '';
  return w.length === 1 ? w[0].slice(0, 3) : w[0].slice(0, 2) + w[w.length - 1][0];
}

/**
 * How sure a street code's street must be. Jaccard of block-number sets: the
 * best street must share at least this much, and the next best less than
 * RUNNER_UP, or the code keeps no street. In November 2026 every street taken
 * scored 0.75 or more and the only runner-up 0.4.
 */
export const JOIN = Object.freeze({ least: 0.6, runnerUp: 0.5 });

/**
 * Gives each block its street, or none where that is not certain.
 *
 * The footprints carry a postal code, a block number and SLA's street code
 * (ST_COD, e.g. CLA03R) but no street name; HDB Property Information carries
 * a block number and a street name but no postal code. Within a street code
 * every block shares one street, so the join is per code: the candidates are
 * the streets whose name spells the code's letters (`codeLetters`), each
 * scored by how far its block numbers and the code's agree (Jaccard), and the
 * best is taken only when it is clear (`JOIN`). A street claimed by two codes,
 * and a block number claimed twice on one street, lose their street: an
 * address cannot be in two places.
 *
 * `blocks`: { postal, blk, code }; `rows`: { blk_no, street } as Property
 * Information has them. Returns the street per postal code and a report.
 */
export function joinStreets(blocks, rows) {
  const onStreet = new Map();
  for (const r of rows) {
    const blk = String(r.blk_no ?? '').trim().toUpperCase();
    const street = String(r.street ?? '').trim().toUpperCase().replace(/\s+/g, ' ');
    if (!blk || !street) continue;
    if (!onStreet.has(street)) onStreet.set(street, new Set());
    onStreet.get(street).add(blk);
  }
  const byLetters = new Map();
  for (const s of onStreet.keys()) {
    const k = codeLetters(s);
    if (!byLetters.has(k)) byLetters.set(k, []);
    byLetters.get(k).push(s);
  }
  const byCode = new Map();
  for (const b of blocks) {
    if (!byCode.has(b.code)) byCode.set(b.code, []);
    byCode.get(b.code).push(b);
  }

  const report = { codes: byCode.size, exact: 0, close: [], unmatched: [], doubled: [], clashes: [], fromCode: [] };
  const chosen = new Map();
  for (const [code, list] of [...byCode].sort(([a], [b]) => a.localeCompare(b))) {
    const mine = new Set(list.map((b) => b.blk));
    const ranked = (code.length >= 3 ? (byLetters.get(code.slice(0, 3)) ?? []) : [])
      .map((street) => {
        const theirs = onStreet.get(street);
        let both = 0;
        for (const x of mine) if (theirs.has(x)) both++;
        return { street, score: both / (mine.size + theirs.size - both) };
      })
      .filter((c) => c.score > 0)
      .sort((a, b) => b.score - a.score || a.street.localeCompare(b.street));
    const [best, next] = ranked;
    const line = { code, blocks: list.length, best: best?.street ?? null, score: best?.score ?? 0, next: next?.street ?? null, nextScore: next?.score ?? 0 };
    if (!best || best.score < JOIN.least || (next && next.score >= JOIN.runnerUp)) {
      report.unmatched.push(line);
      continue;
    }
    chosen.set(code, best.street);
    if (best.score === 1) report.exact++;
    else report.close.push(line);
  }

  const claims = new Map();
  for (const [code, street] of chosen) {
    if (!claims.has(street)) claims.set(street, []);
    claims.get(street).push(code);
  }
  for (const [street, codes] of claims)
    if (codes.length > 1) {
      report.doubled.push({ street, codes });
      for (const c of codes) chosen.delete(c);
    }

  const streets = new Map();
  for (const b of blocks) {
    const street = chosen.get(b.code);
    if (street) streets.set(b.postal, street);
  }
  const at = new Map();
  for (const b of blocks) {
    const street = streets.get(b.postal);
    if (!street) continue;
    const key = `${b.blk}|${street}`;
    if (!at.has(key)) at.set(key, []);
    at.get(key).push(b.postal);
  }
  for (const [key, postals] of at)
    if (postals.length > 1) {
      report.clashes.push({ address: key.replace('|', ' '), postals });
      for (const p of postals) streets.delete(p);
    }
  for (const b of blocks) {
    const street = streets.get(b.postal);
    if (street && !onStreet.get(street).has(b.blk)) report.fromCode.push({ postal: b.postal, blk: b.blk, street });
  }
  return { streets, report };
}

/** Unsigned integers, five bits a character: the ring encoding without the zigzag step. */
export function encodeUint(v) {
  let z = v;
  let s = '';
  while (z >= 32) {
    s += ALPHABET[32 + (z % 32)];
    z = Math.floor(z / 32);
  }
  return s + ALPHABET[z];
}

/** The `blk` item for a block: one character when its number is the postal code's last three digits, else the number in brackets. */
export function blkToken(blk, postal) {
  const m = /^([1-9]\d{0,2})([A-Z]?)$/.exec(blk);
  if (m && m[1].padStart(3, '0') === postal.slice(3)) return m[2] || '.';
  if (!/^[0-9A-Z]+$/.test(blk)) throw new Error(`block number ${JSON.stringify(blk)} at ${postal} cannot be written`);
  return `(${blk})`;
}

const E5 = 1e5;

/**
 * Packs the address list described at the top of this file. `blocks`:
 * { postal, blk, lat, lng } in any order; `streets`: street by postal code,
 * for the blocks that have one. Pure.
 */
export function packAddresses(blocks, streets) {
  const list = [...blocks].sort((a, b) => a.postal.localeCompare(b.postal));
  const names = [...new Set(list.map((b) => streets.get(b.postal)).filter(Boolean))].sort();
  const index = new Map(names.map((s, i) => [s, i]));
  let postal = '';
  let blk = '';
  let street = '';
  let at = '';
  let prev = 0;
  let lat0 = 0;
  let lng0 = 0;
  for (const b of list) {
    const p = Number(b.postal);
    if (!/^\d{6}$/.test(b.postal) || p <= prev) throw new Error(`postal code ${b.postal} out of order or repeated`);
    postal += encodeUint(p - prev);
    prev = p;
    blk += blkToken(b.blk, b.postal);
    const s = streets.get(b.postal);
    street += encodeUint(s ? index.get(s) + 1 : 0);
    const lat = Math.round(b.lat * E5);
    const lng = Math.round(b.lng * E5);
    at += encodeInt(lat - lat0) + encodeInt(lng - lng0);
    lat0 = lat;
    lng0 = lng;
  }
  return { v: ADDRESS_VERSION, blocks: list.length, streets: names, postal, blk, street, at };
}

// ---------------------------------------------------------------------------
// Network and files. Only main() touches these.

const API_OPEN = 'https://api-open.data.gov.sg/v1/public/api/datasets';
const API_PROD = 'https://api-production.data.gov.sg/v2/public/api/datasets';
const LICENCE_URL = 'https://data.gov.sg/open-data-licence';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** GET with polite retries: data.gov.sg allows two download calls per ten seconds without a key. */
async function getJson(url, tries = 4) {
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(url, { headers: { accept: 'application/json' } });
    if (res.ok) return res.json();
    if ((res.status === 429 || res.status >= 500) && attempt < tries) {
      const wait = Number(res.headers.get('retry-after')) * 1000 || 5000 * attempt;
      console.warn(`  ${res.status} from ${new URL(url).host}, waiting ${Math.round(wait / 1000)} s`);
      await sleep(wait);
      continue;
    }
    throw new Error(`${res.status} ${res.statusText} for ${url}`);
  }
}

async function datasetUrl(id) {
  for (let attempt = 1; attempt <= 6; attempt++) {
    const body = await getJson(`${API_OPEN}/${id}/poll-download`);
    if (body?.data?.url) return body.data.url;
    // Not prepared yet: ask for it once, then keep polling.
    if (attempt === 1) await getJson(`${API_OPEN}/${id}/initiate-download`).catch(() => null);
    await sleep(5000);
  }
  throw new Error(`data.gov.sg did not prepare a download for ${id}`);
}

async function datasetMeta(id, fallbackName) {
  const body = await getJson(`${API_PROD}/${id}/metadata`);
  const d = body?.data ?? {};
  return { id, name: d.name ?? fallbackName, lastUpdatedAt: d.lastUpdatedAt ?? null, url: `https://data.gov.sg/datasets/${id}/view` };
}

/** A dataset's file: from disk when a path is given, else downloaded from data.gov.sg. */
async function datasetText(id, path, label) {
  if (path) {
    console.log(`Reading ${path}`);
    return readFile(path, 'utf8');
  }
  const url = await datasetUrl(id);
  console.log(`Downloading ${label}`);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} downloading ${label}`);
  return res.text();
}

function parseArgs(argv) {
  const args = { input: null, property: null, out: 'public/blocks' };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--input') args.input = argv[++i];
    else if (argv[i] === '--property') args.property = argv[++i];
    else if (argv[i] === '--out') args.out = argv[++i];
    else throw new Error(`Unknown argument ${argv[i]}`);
  }
  return args;
}

const kb = (n) => `${(n / 1024).toFixed(1)} KB`;

export function attributionLine(datasetName, accessed) {
  const date = accessed.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Singapore' });
  return `Contains information from ${datasetName} accessed on ${date} from data.gov.sg which is made available under the terms of the Singapore Open Data Licence version 1.0 ${LICENCE_URL}`;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const out = resolve(args.out);
  const accessed = new Date();

  console.log('Fetching dataset details from data.gov.sg');
  const meta = await datasetMeta(FOOTPRINT_DATASET, 'HDB Existing Building');
  await sleep(3000);
  const propertyMeta = await datasetMeta(PROPERTY_DATASET, 'HDB Property Information');
  await sleep(3000);
  const collection = JSON.parse(await datasetText(FOOTPRINT_DATASET, args.input, `${meta.name} (updated ${meta.lastUpdatedAt})`));
  if (!args.input && !args.property) await sleep(5000);
  const property = parseCsv(await datasetText(PROPERTY_DATASET, args.property, `${propertyMeta.name} (updated ${propertyMeta.lastUpdatedAt})`));
  if (!property.length || !('blk_no' in property[0]) || !('street' in property[0])) throw new Error('HDB Property Information has no blk_no and street columns');
  const { shards, blocks, stats, options } = buildShards(collection);
  const { streets, report } = joinStreets(blocks, property);
  const addresses = { ...packAddresses(blocks, streets), built: accessed.toISOString() };

  await mkdir(out, { recursive: true });
  // Clear old shards so a sector that loses its last block does not linger.
  for (const f of await readdir(out)) if (/^\d\d\.json$/.test(f)) await rm(join(out, f));

  const sectors = {};
  let total = 0;
  let largest = { sector: '', bytes: 0, gzip: 0 };
  for (const [sector, { shard, bbox }] of shards) {
    const body = JSON.stringify(shard);
    const bytes = Buffer.byteLength(body);
    const gzip = gzipSync(body, { level: 9 }).length;
    await writeFile(join(out, `${sector}.json`), body);
    sectors[sector] = { blocks: shard.blocks.length, bytes, bbox };
    total += bytes;
    if (bytes > largest.bytes) largest = { sector, bytes, gzip };
  }

  // The address list: ordered keys first so the file reads top to bottom.
  const { v, built, blocks: count, streets: names, ...columns } = addresses;
  const addressBody = JSON.stringify({ v, built, blocks: count, streets: names, ...columns });
  await writeFile(join(out, 'addresses.json'), addressBody);
  const addressBytes = Buffer.byteLength(addressBody);
  const addressGzip = gzipSync(addressBody, { level: 9 }).length;
  total += addressBytes;

  const manifest = {
    v: SHARD_VERSION,
    built: accessed.toISOString(),
    blocks: stats.blocks,
    sectors,
    addresses: { file: 'addresses.json', v: ADDRESS_VERSION, blocks: count, withStreet: streets.size, streets: names.length, bytes: addressBytes },
    simplify: { tolerance: options.tolerance, unit: options.unit, minHole: options.minHole, minPart: options.minPart },
    sources: [meta, propertyMeta],
    licence: 'Singapore Open Data Licence version 1.0',
    licenceUrl: LICENCE_URL,
    attribution: attributionLine(`${meta.name} and ${propertyMeta.name}`, accessed)
  };
  // One line per sector keeps the monthly diff readable without spreading every bbox over six lines.
  const manifestBody = JSON.stringify(manifest, null, 1).replace(/\[\s+([^\]{}]*?)\s+\]/g, (_, inner) => `[${inner.replace(/\s+/g, ' ')}]`);
  await writeFile(join(out, 'manifest.json'), manifestBody + '\n');
  total += Buffer.byteLength(manifestBody);

  console.log(`\n${stats.blocks} blocks from ${stats.features} features in ${shards.size} sector files`);
  console.log(`  skipped: ${stats.skipped.postal} without a postal code, ${stats.skipped.geometry} without usable geometry`);
  console.log(`  dropped: ${stats.droppedHoles} air wells under ${options.minHole} m², ${stats.droppedParts} fragments under ${options.minPart} m²`);
  console.log(`  vertices: ${stats.verticesIn} in, ${stats.verticesOut} out (mean ${(stats.verticesOut / stats.blocks).toFixed(1)}, max ${stats.maxVertices})`);
  console.log(`  size: ${kb(total)} in all; largest ${largest.sector}.json ${kb(largest.bytes)} (${kb(largest.gzip)} gzipped)`);
  console.log(`\nStreets from ${propertyMeta.name} (${property.length} rows): ${report.codes} street codes, ${report.exact} exactly one street's blocks`);
  for (const c of report.close) console.log(`  near: ${c.code} (${c.blocks} blocks) is ${c.best}, ${c.score.toFixed(2)}${c.next ? `; next ${c.next} ${c.nextScore.toFixed(2)}` : ''}`);
  for (const c of report.unmatched) console.log(`  no street: ${c.code} (${c.blocks} blocks)${c.best ? `, best ${c.best} ${c.score.toFixed(2)}` : ''}${c.next ? `, next ${c.next} ${c.nextScore.toFixed(2)}` : ''}`);
  for (const d of report.doubled) console.log(`  no street: ${d.street} is claimed by ${d.codes.join(' and ')}`);
  for (const c of report.clashes) console.log(`  no street: ${c.address} is claimed by ${c.postals.join(' and ')}`);
  for (const f of report.fromCode) console.log(`  street from its code only (no such row in HDB's list): ${f.blk} ${f.street}, ${f.postal}`);
  console.log(`  ${streets.size} of ${count} blocks have a street, ${count - streets.size} have none`);
  console.log(`  addresses.json ${kb(addressBytes)} (${kb(addressGzip)} gzipped)`);
  console.log(`Wrote ${out}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  });
}
