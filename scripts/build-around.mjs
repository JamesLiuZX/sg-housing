#!/usr/bin/env node
/**
 * Writes public/around/places.json: what a family asks about round a block
 * (MRT and LRT stations, primary schools, hawker centres and markets, parks),
 * from official open data on data.gov.sg only, for the Nearby sheet and the
 * pins on the block stage. The app loads it the first time Nearby is wanted
 * and measures every distance on the device, from the block's own position.
 *
 *   npm run around                  download every dataset afresh
 *   npm run around -- --cache DIR   keep the downloads in DIR and use them again
 *
 * The datasets, all under the Singapore Open Data Licence version 1.0:
 *
 *   LTA MRT Station Exit (GEOJSON)          every exit of every MRT and LRT station, with the station's name.
 *                                           A station's distance is to its nearest exit, the door a person walks to.
 *   MOE General information of schools      every school MOE runs, with its postal code but no position.
 *   MSF Student Care Services (GEOJSON)     student care centres with their positions and postal codes. Nearly
 *                                           every primary school has one in its own building, so a school is put
 *                                           where the centre at its postal code is. OneMap's search, which once
 *                                           turned a postal code into a position, has wanted a token since
 *                                           28 November 2026; no other official dataset gives schools' positions.
 *   LTA School Zone                         for the few schools with no student care centre at their postal code:
 *                                           the school zone LTA marks on the road at the school's gate (its
 *                                           centre), matched by name. Its zones were drawn in 2016, so a school
 *                                           with no zone under its present name is left out, and the script says so.
 *   NEA Hawker Centres (GEOJSON)            every hawker centre and market NEA runs, with whether it is open or
 *                                           still being built.
 *   NParks Parks                            one point for each park NParks manages (more for the longest);
 *                                           playgrounds, fitness corners, open spaces and car parks are left out.
 *
 * Supermarkets and polyclinics are not here: data.gov.sg has no current list
 * of either with their positions (SFA's supermarket layers were withdrawn,
 * and MOH's polyclinic layer lists only those that gave vaccinations), and
 * the app says so rather than show a partial list as if it were whole.
 *
 * Positions are WGS84 latitude and longitude to five decimals (about a
 * metre). The file is small enough to load whole: see the sizes printed.
 */

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';

export const AROUND_VERSION = 1;
const OUT = resolve('public/around/places.json');
const API_OPEN = 'https://api-open.data.gov.sg/v1/public/api/datasets';
const API_PROD = 'https://api-production.data.gov.sg/v2/public/api/datasets';
const LICENCE = 'Singapore Open Data Licence version 1.0';
const LICENCE_URL = 'https://data.gov.sg/open-data-licence';

/** The datasets, by what the app calls them. */
export const DATASETS = Object.freeze({
  mrt: { id: 'd_b39d3a0871985372d7e1637193335da5', file: 'mrt.geojson' },
  schools: { id: 'd_688b934f82c1059ed0a6993d2a829089', file: 'schools.csv' },
  care: { id: 'd_77e6e0d58ce4743dab1f26dfcbbeb6f4', file: 'studentcare.geojson' },
  zones: { id: 'd_abf023b38d9bc451484e3d67b562bc5c', file: 'schoolzone.geojson' },
  food: { id: 'd_4a086da0a5553be1d89383cd90d07ecd', file: 'hawker.geojson' },
  parks: { id: 'd_0542d48f0991541706b58059381a6eca', file: 'parks.geojson' }
});

/** Between requests to data.gov.sg: a script nobody waits on asks gently. */
const GAP_MS = 3000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ── Pure parts, exported for tests ───────────────────────────────────────────

const SMALL = new Set(['of', 'the', 'and', 'at', 'on', 'de', 'la']);
/** Words that keep their capitals. */
const KEEP = new Map([
  ['CHIJ', 'CHIJ'],
  ['MRT', 'MRT'],
  ['LRT', 'LRT'],
  ['HARBOURFRONT', 'HarbourFront'],
  ['MACPHERSON', 'MacPherson'],
  ['ONE-NORTH', 'one-north'],
  ['ST.', 'St.'],
  ['ST', 'St']
]);

/** "ST. ANTHONY'S CANOSSIAN PRIMARY SCHOOL" as it is written: "St. Anthony's Canossian Primary School". */
export function titleCase(text) {
  const words = text.trim().replace(/\s+/g, ' ').split(' ');
  return words
    .map((w, i) => {
      const kept = KEEP.get(w.toUpperCase().replace(/^\(/, ''));
      if (kept) return (w.startsWith('(') ? '(' : '') + kept;
      const lower = w.toLowerCase();
      if (i > 0 && SMALL.has(lower)) return lower;
      // The first letter after a bracket or a hyphen is a capital; after an apostrophe it is not (Anthony's).
      return lower.replace(/(^|[(\-/])([a-z])/g, (_, a, b) => a + b.toUpperCase());
    })
    .join(' ')
    .replace(/^(de|la) /, (m) => m[0].toUpperCase() + m.slice(1));
}

/** "CLEMENTI MRT STATION" to { name: "Clementi", line: "MRT" }. */
export function stationName(raw) {
  const m = /^(.*?)\s+(MRT|LRT)\s+STATION$/i.exec(raw.trim());
  return m ? { name: titleCase(m[1]), line: m[2].toUpperCase() } : { name: titleCase(raw.replace(/\s+STATION$/i, '')), line: 'MRT' };
}

/** "Exit 2", "EXIT A" to "2", "A". */
export function exitCode(raw) {
  return String(raw ?? '').trim().replace(/^exit\s*/i, '').toUpperCase();
}

/** Words in NParks' names that are not parks. */
const NOT_PARK = /\b(PG|PLAYGROUND|FC|FITNESS|OS|OPEN SPACE|GREEN SPACE|CAR PARK|NURSERY|FOOTBALL|PLANT CENTRE)\b|\(FCP\)|^HDB\b|^PULAU\b/;
const IS_PARK = /\b(PK|PARK|GARDENS?|GREEN|RESERVE|WOODS|PROMENADE|CORRIDOR|BOARDWALK|CREEK|CONNECTOR|EXTENSION)\b/;

/**
 * An NParks name as a park is called, or null for a playground, a fitness
 * corner, an open space or a car park: "GEYLANG EAST PK" is "Geylang East
 * Park"; a part of a long park is the park ("EAST COAST PARK AREA E" is
 * "East Coast Park"), and a plot or stretch in brackets is dropped.
 */
export function parkName(raw) {
  const t = raw.trim().toUpperCase().replace(/\s+/g, ' ');
  if (NOT_PARK.test(t) || !IS_PARK.test(t)) return null;
  const name = t
    .replace(/\s*\([^)]*\)\s*$/, '')
    .replace(/\bPK\b/g, 'PARK')
    .replace(/\s+AREA\s+[A-Z]\d*$/, '')
    .replace(/\s+[A-Z]$/, '')
    .trim();
  return titleCase(name);
}

/** A school's name as MOE writes it, as a key for matching across datasets that spell it a little differently. */
export function schoolKey(name) {
  return name
    .toUpperCase()
    .replace(/[’']/g, '')
    .replace(/\bST\.?\s/g, 'ST ')
    .replace(/[^A-Z0-9]+/g, ' ')
    .replace(/\bPRIMARY\b|\bSCHOOL\b|\bJUNIOR\b|\bJR\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** The levels that take Primary 1: primary schools, and the few that run from Primary 1 to Secondary 4. */
export function takesPrimaryOne(level) {
  return level === 'PRIMARY' || /^MIXED LEVEL \(P1/.test(level);
}

/** [lng, lat] (maybe with a height) to [lat, lng] to five decimals. */
export function latLng(coords) {
  const [lng, lat] = coords;
  return [Math.round(lat * 1e5) / 1e5, Math.round(lng * 1e5) / 1e5];
}

/** The middle of a polygon's outer ring, by its vertices' mean: enough for a zone tens of metres across. */
export function ringMiddle(geometry) {
  const ring = geometry.type === 'Polygon' ? geometry.coordinates[0] : geometry.coordinates[0][0];
  const n = ring.length - (ring.length > 1 && ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1] ? 1 : 0);
  let x = 0;
  let y = 0;
  for (let i = 0; i < n; i++) [x, y] = [x + ring[i][0], y + ring[i][1]];
  return [x / n, y / n];
}

/** A small CSV reader for MOE's file: quoted fields, commas and doubled quotes inside them. */
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') [field, i] = [field + '"', i + 1];
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') [row, field] = [[...row, field], ''];
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      rows.push([...row, field]);
      [row, field] = [[], ''];
    } else field += c;
  }
  if (field || row.length) rows.push([...row, field]);
  const [head, ...body] = rows.filter((r) => r.some((x) => x.trim()));
  const keys = head.map((h) => h.replace(/^﻿/, '').trim());
  return body.map((r) => Object.fromEntries(keys.map((k, i) => [k, (r[i] ?? '').trim()])));
}

/**
 * Stations from their exits: one entry per station and line, its exits'
 * positions and codes, so the app can measure to the nearest door.
 */
export function stationsOf(features) {
  const by = new Map();
  for (const f of features) {
    const raw = String(f.properties?.STATION_NA ?? '').trim();
    if (!raw || f.geometry?.type !== 'Point') continue;
    const s = by.get(raw) ?? by.set(raw, { ...stationName(raw), exits: [] }).get(raw);
    const [lat, lng] = latLng(f.geometry.coordinates);
    if (!s.exits.some((e) => e[0] === lat && e[1] === lng)) s.exits.push([lat, lng, exitCode(f.properties.EXIT_CODE)]);
  }
  return [...by.values()].sort((a, b) => a.name.localeCompare(b.name) || a.line.localeCompare(b.line)).map((s) => [s.name, s.line, s.exits]);
}

/**
 * Primary schools with their positions: where the student care centre at the
 * school's postal code is; else a centre whose address names the school (the
 * primary section of a school MOE lists at its secondary campus); else the
 * middle of the school zone under the school's name. Returns the rows and the
 * schools left out.
 */
export function schoolsOf(rows, care, zones) {
  const atPostal = new Map();
  const named = [];
  for (const f of care) {
    // MSF writes a postal code that begins with 0 without it (88256 for 088256).
    const p = String(f.properties?.SCC_POSTAL_CODE ?? '').replace(/\D/g, '').padStart(6, '0');
    if (f.geometry?.type !== 'Point') continue;
    if (/^\d{6}$/.test(p) && !atPostal.has(p)) atPostal.set(p, latLng(f.geometry.coordinates));
    named.push({ key: ` ${schoolKey(String(f.properties?.SCC_ADDRESS ?? ''))} `, at: latLng(f.geometry.coordinates) });
  }
  const zoneAt = new Map();
  for (const f of zones) {
    const m = /SITENAME<\/th>\s*<td>([^<]+)</.exec(String(f.properties?.Description ?? ''));
    if (m && f.geometry) zoneAt.set(schoolKey(m[1]), latLng(ringMiddle(f.geometry)));
  }
  const out = [];
  const missing = [];
  for (const r of rows) {
    if (!takesPrimaryOne(r.mainlevel_code)) continue;
    const postal = r.postal_code.replace(/\D/g, '').padStart(6, '0');
    const key = schoolKey(r.school_name);
    const byCare = atPostal.get(postal) ?? named.find((n) => key.length > 3 && n.key.includes(` ${key} `))?.at;
    const byZone = byCare ? null : zoneAt.get(key);
    const at = byCare ?? byZone;
    if (!at) {
      missing.push(r.school_name);
      continue;
    }
    // The last field says where the position came from: 0 the school's own building, 1 the school zone at its gate.
    out.push([titleCase(r.school_name), at[0], at[1], byCare ? 0 : 1]);
  }
  return { rows: out.sort((a, b) => a[0].localeCompare(b[0])), missing };
}

/**
 * A hawker centre as people know it. NEA names many by street and block with
 * the common name in brackets ("Jurong East Street 24 Blk 254 (Yuhua Village
 * Market and Food Centre)"): the common name; with none, the block and street
 * ("Blk 505 Jurong West Street 52").
 */
export function foodName(raw) {
  const t = raw.trim().replace(/\s+/g, ' ');
  const m = /^(.*?)\s+Blk\s+([\w/]+)\s*(?:\((.+)\))?$/i.exec(t);
  if (!m) return t;
  return m[3] ? m[3].trim() : `Blk ${m[2]} ${m[1]}`;
}

/** Hawker centres and markets, each with NEA's status in a number: 0 open, 1 being built. */
export function foodOf(features) {
  return features
    .filter((f) => f.geometry?.type === 'Point' && String(f.properties?.NAME ?? '').trim())
    .map((f) => {
      const [lat, lng] = latLng(f.geometry.coordinates);
      const building = /construction/i.test(String(f.properties.STATUS ?? ''));
      return [foodName(String(f.properties.NAME)), lat, lng, building ? 1 : 0];
    })
    .sort((a, b) => a[0].localeCompare(b[0]));
}

export function parksOf(features) {
  const seen = new Set();
  const out = [];
  for (const f of features) {
    const name = parkName(String(f.properties?.NAME ?? ''));
    if (!name || f.geometry?.type !== 'Point') continue;
    const [lat, lng] = latLng(f.geometry.coordinates);
    const k = `${name}|${lat}|${lng}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push([name, lat, lng]);
  }
  return out.sort((a, b) => a[0].localeCompare(b[0]) || a[1] - b[1]);
}

// ── Network and files. Only main() touches these. ───────────────────────────

async function getJson(url) {
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(url, { headers: { accept: 'application/json' } });
    if (res.ok) return res.json();
    if ((res.status === 429 || res.status >= 500) && attempt < 5) {
      const wait = Number(res.headers.get('retry-after')) * 1000 || 6000 * attempt;
      console.warn(`  ${res.status} from ${new URL(url).host}, waiting ${Math.round(wait / 1000)} s`);
      await sleep(wait);
      continue;
    }
    throw new Error(`${res.status} ${res.statusText} for ${url}`);
  }
}

/** A dataset's file, through data.gov.sg's own download: ask for it to be prepared, then poll for its link. */
async function download(id) {
  for (let attempt = 1; attempt <= 8; attempt++) {
    const body = await getJson(`${API_OPEN}/${id}/poll-download`);
    if (body?.data?.url) {
      const res = await fetch(body.data.url);
      if (!res.ok) throw new Error(`${res.status} downloading ${id}`);
      return res.text();
    }
    if (attempt === 1) await getJson(`${API_OPEN}/${id}/initiate-download`).catch(() => null);
    await sleep(5000);
  }
  throw new Error(`data.gov.sg did not prepare a download for ${id}`);
}

async function metadata(id) {
  const d = (await getJson(`${API_PROD}/${id}/metadata`))?.data ?? {};
  return { id, name: d.name ?? id, by: d.managedBy ?? '', updated: String(d.lastUpdatedAt ?? '').slice(0, 10), url: `https://data.gov.sg/datasets/${id}/view` };
}

function parseArgs(argv) {
  const args = { cache: null };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--cache') args.cache = argv[++i];
    else throw new Error(`Unknown argument ${argv[i]}`);
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.cache) await mkdir(args.cache, { recursive: true });
  const raw = {};
  const sources = {};
  for (const [kind, { id, file }] of Object.entries(DATASETS)) {
    sources[kind] = await metadata(id);
    await sleep(GAP_MS);
    const cached = args.cache ? await readFile(join(args.cache, file), 'utf8').catch(() => null) : null;
    if (cached) {
      console.log(`${sources[kind].name}: from ${join(args.cache, file)}`);
      raw[kind] = cached;
      continue;
    }
    console.log(`${sources[kind].name}: downloading (${id}, updated ${sources[kind].updated})`);
    raw[kind] = await download(id);
    if (args.cache) await writeFile(join(args.cache, file), raw[kind]);
    await sleep(GAP_MS);
  }

  const features = (k) => JSON.parse(raw[k]).features ?? [];
  const mrt = stationsOf(features('mrt'));
  const schools = schoolsOf(parseCsv(raw.schools), features('care'), features('zones'));
  const food = foodOf(features('food'));
  const parks = parksOf(features('parks'));

  const built = new Date().toISOString();
  const file = {
    v: AROUND_VERSION,
    built,
    licence: { name: LICENCE, url: LICENCE_URL },
    sources: {
      mrt: sources.mrt,
      school: [sources.schools, sources.care, sources.zones],
      food: sources.food,
      park: sources.parks
    },
    mrt,
    school: schools.rows,
    food,
    park: parks
  };
  const text = JSON.stringify(file);
  await mkdir(resolve('public/around'), { recursive: true });
  await writeFile(OUT, text);
  const fromZone = schools.rows.filter((r) => r[3] === 1).map((r) => r[0]);
  console.log(`Stations: ${mrt.length} (${mrt.reduce((n, s) => n + s[2].length, 0)} exits)`);
  console.log(`Primary schools: ${schools.rows.length}; at a school zone: ${fromZone.join(', ') || 'none'}; left out: ${schools.missing.join(', ') || 'none'}`);
  console.log(`Hawker centres and markets: ${food.length} (${food.filter((f) => f[3]).length} being built)`);
  console.log(`Parks: ${parks.length} points`);
  console.log(`Wrote ${OUT}: ${(text.length / 1024).toFixed(1)} KB, ${(gzipSync(text).length / 1024).toFixed(1)} KB gzipped`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  });
}
