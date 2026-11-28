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
 *   HDB Carpark Information                 every HDB car park: its address, type, parking system, short-term,
 *                                           free and night parking, decks, gantry height and basement, placed by
 *                                           HDB's own SVY21 grid position (converted here, svy21ToLatLng). How
 *                                           many lots are free right now is not here: the app reads HDB's live
 *                                           feed for that while the Nearby sheet is open (src/lib/data/live.ts).
 *   ECDA Listing of Centres                 every child care centre and kindergarten ECDA licenses, as of today,
 *                                           with the levels each takes (from infant care to K2). ECDA gives no
 *                                           positions, so a centre is placed by its postal code: the HDB block
 *                                           (public/blocks/addresses.json) when it is in one, else ECDA's own
 *                                           map layers, whose records date from December 2021 (Child Care
 *                                           Services, Kindergartens), else the student care centre at the same
 *                                           postal code. A centre none of them places is left out, and counted.
 *   URA Amendment to Master Plan 2025       every rail station in URA's plan, open or not. A station is planned
 *       Rail Station Layer                  (not yet open) when LTA's station exits above list no station of its
 *                                           name and none within 150 m of it. URA names no lines and no dates:
 *                                           which line a planned station is on and when LTA expects it to open
 *                                           are in PLANNED below, written by hand from LTA's own project pages.
 *
 * Supermarkets and polyclinics are not here: data.gov.sg has no current list
 * of either with their positions (SFA's supermarket layers were withdrawn,
 * and MOH's polyclinic layer lists only those that gave vaccinations), and
 * the app says so rather than show a partial list as if it were whole.
 *
 * Positions are WGS84 latitude and longitude to five decimals (about a
 * metre). The file is small enough to load whole: see the sizes printed.
 *
 * Needs Node 22.18 or later, which reads TypeScript: the address list's
 * number coding comes from the app's own src/lib/data/shard.ts.
 */

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { decodeNumbers } from '../src/lib/data/shard.ts';

export const AROUND_VERSION = 2;
const OUT = resolve('public/around/places.json');
/** The app's list of every HDB block, built by `npm run blocks`: where each HDB postal code is. */
const ADDRESSES = resolve('public/blocks/addresses.json');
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
  parks: { id: 'd_0542d48f0991541706b58059381a6eca', file: 'parks.geojson' },
  carparks: { id: 'd_23f946fa557947f93a8043bbef41dd09', file: 'carparks.csv' },
  centres: { id: 'd_696c994c50745b079b3684f0e90ffc53', file: 'centres.csv' },
  childcare: { id: 'd_5d668e3f544335f8028f546827b773b4', file: 'childcare.geojson' },
  kindergartens: { id: 'd_7fe9a72b1afff18e48111772c8d0fd39', file: 'kindergartens.geojson' },
  rail: { id: 'd_6f5107a8cf6c9a32439cffbfa9013423', file: 'rail.geojson' }
});

/** When the line table below was last checked against LTA's pages. */
export const LINES_READ = '2026-11-28';
const LTA_RAIL = 'https://www.lta.gov.sg/content/ltagov/en/upcoming_projects/rail_expansion';

/** The lines planned stations belong to, each with the LTA page that says so. */
export const LINES = Object.freeze([
  { name: 'Cross Island Line', url: `${LTA_RAIL}/cross_island_line.html` },
  { name: 'Jurong Region Line', url: `${LTA_RAIL}/jurong_region_line.html` },
  { name: 'Thomson-East Coast Line', url: `${LTA_RAIL}/thomson_east_coast_line.html` },
  { name: 'Downtown Line', url: `${LTA_RAIL}/downtown_line_2_and_3_extensions.html` },
  { name: 'North-South Line', url: 'https://www.lta.gov.sg/content/ltagov/en/newsroom/2023/7/news-releases/new-brickland-station-to-enhance-rail-connectivity-in-western-si.html' }
]);
const [CRL, JRL, TEL, DTL, NSL] = [0, 1, 2, 3, 4];

/**
 * Every station URA's plan shows that is not open, by URA's name: its line (an
 * index into LINES), the code LTA gives it, and when LTA expects it to open,
 * in LTA's words, as its pages had them on LINES_READ:
 *
 *   Cross Island Line    "Phase 1, 2030" (CR2 to CR13), "CRL – Punggol Extension, 2032" (CP2), "Phase 2, 2032"
 *                        (CR14 to CR19). LTA lists most stations by code; the names are URA's, and LTA calls
 *                        them working names.
 *   Jurong Region Line   "Stage 1, 2028" (JS1 to JS8, JW1, JW2), "Stage 2, 2028" (JE1 to JE7), "Stage 3, 2029"
 *                        (JS9 to JS12, JW3 to JW5). By code on LTA's page; the names are URA's.
 *   Thomson-East Coast   "Stage 5, 2026": Bedok South, Sungei Bedok. Mount Pleasant: "Opening date to be
 *                        advised". Founders' Memorial "will open in tandem with the Founders' Memorial".
 *   Downtown Line        "DTL 3 Extension (DTL3e), 2026": Xilin, Sungei Bedok. "DTL 2 Extension (DTL2e), 2035":
 *                        DE1 and the NS6/DE2 interchange, neither named yet.
 *   North-South Line     Brickland (NS3A), "targeted for completion in 2034" (LTA, 28 July 2023; a working name).
 *
 * A URA station that is neither open nor here is left out, and the script
 * names it, so the table can be brought up to date.
 */
export const PLANNED = Object.freeze({
  'AVIATION PARK': [[CRL, 'CR2', '2030']],
  LOYANG: [[CRL, 'CR3', '2030']],
  'PASIR RIS EAST': [[CRL, 'CR4', '2030']],
  'TAMPINES NORTH': [[CRL, 'CR6', '2030']],
  DEFU: [[CRL, 'CR7', '2030']],
  'SERANGOON NORTH': [[CRL, 'CR9', '2030']],
  TAVISTOCK: [[CRL, 'CR10', '2030']],
  'TECK GHEE': [[CRL, 'CR12', '2030']],
  ELIAS: [[CRL, 'CP2', '2032']],
  'TURF CITY': [[CRL, 'CR14', '2032']],
  MAJU: [[CRL, 'CR16', '2032']],
  'WEST COAST': [[CRL, 'CR18', '2032']],
  'JURONG LAKE DISTRICT': [[CRL, 'CR19', '2032']],
  'CHOA CHU KANG WEST': [[JRL, 'JS2', '2028']],
  TENGAH: [[JRL, 'JS3', '2028']],
  'HONG KAH': [[JRL, 'JS4', '2028']],
  CORPORATION: [[JRL, 'JS5', '2028']],
  'JURONG WEST': [[JRL, 'JS6', '2028']],
  'BAHAR JUNCTION': [[JRL, 'JS7', '2028']],
  'GEK POH': [[JRL, 'JW1', '2028']],
  TAWAS: [[JRL, 'JW2', '2028']],
  'TENGAH PLANTATION': [[JRL, 'JE1', '2028']],
  'TENGAH PARK': [[JRL, 'JE2', '2028']],
  'BUKIT BATOK WEST': [[JRL, 'JE3', '2028']],
  'TOH GUAN': [[JRL, 'JE4', '2028']],
  'JURONG TOWN HALL': [[JRL, 'JE6', '2028']],
  'PANDAN RESERVOIR': [[JRL, 'JE7', '2028']],
  ENTERPRISE: [[JRL, 'JS9', '2029']],
  TUKANG: [[JRL, 'JS10', '2029']],
  'JURONG HILL': [[JRL, 'JS11', '2029']],
  'JURONG PIER': [[JRL, 'JS12', '2029']],
  'NANYANG GATEWAY': [[JRL, 'JW3', '2029']],
  'NANYANG CRESCENT': [[JRL, 'JW4', '2029']],
  'PENG KANG HILL': [[JRL, 'JW5', '2029']],
  'BEDOK SOUTH': [[TEL, '', '2026']],
  'SUNGEI BEDOK': [
    [TEL, '', '2026'],
    [DTL, '', '2026']
  ],
  XILIN: [[DTL, '', '2026']],
  'MOUNT PLEASANT': [[TEL, '', 'opening date to be advised']],
  "FOUNDERS' MEMORIAL": [[TEL, '', 'to open with the Founders’ Memorial']],
  DE1: [[DTL, 'DE1', '2035']],
  // One interchange, which URA draws as two stations: DE2 under NS6.
  DE2: [
    [DTL, 'DE2', '2035'],
    [NSL, 'NS6', '2035']
  ],
  NS6: [
    [DTL, 'DE2', '2035'],
    [NSL, 'NS6', '2035']
  ],
  BRICKLAND: [[NSL, 'NS3A', '2034']]
});

/** What a planned station is called on screen, where URA's name is LTA's code for a station not yet named. */
const UNNAMED = Object.freeze({ DE1: 'DE1, not yet named', DE2: 'NS6/DE2, not yet named', NS6: 'NS6/DE2, not yet named' });

/** Sentosa Express: open, but run by Sentosa, not LTA, so LTA's exits do not list it. URA calls it LRT. */
export const NOT_LTA = Object.freeze(['BEACH', 'IMBIAH', 'RESORTS WORLD']);

/**
 * Lines LTA is bringing to stations that are open now, by the station's name
 * and line as places.json has them, from the interchanges LTA's pages name.
 */
export const COMING = Object.freeze({
  'Pasir Ris MRT': [[CRL, '2030']],
  'Hougang MRT': [[CRL, '2030']],
  'Ang Mo Kio MRT': [[CRL, '2030']],
  'Bright Hill MRT': [[CRL, '2030']],
  'Riviera LRT': [[CRL, '2032']],
  'Punggol MRT': [[CRL, '2032']],
  'Clementi MRT': [[CRL, '2032']],
  'King Albert Park MRT': [[CRL, '2032']],
  'Gul Circle MRT': [[CRL, 'late 2030s']],
  'Choa Chu Kang MRT': [[JRL, '2028']],
  'Boon Lay MRT': [[JRL, '2028']],
  'Jurong East MRT': [[JRL, '2028']]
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

// ── SVY21, the grid HDB's car park list is in ───────────────────────────────

/*
 * SVY21 (EPSG:3414) as the Singapore Land Authority defines it: a transverse
 * Mercator projection on the WGS84 ellipsoid, origin 1°22'N 103°50'E, false
 * northing 38744.572 m, false easting 28001.642 m, scale 1.
 */
const WGS84_A = 6378137;
const WGS84_F = 1 / 298.257223563;
const SVY21_LAT0 = ((1 + 22 / 60) * Math.PI) / 180;
const SVY21_LNG0 = ((103 + 50 / 60) * Math.PI) / 180;
const SVY21_N0 = 38744.572;
const SVY21_E0 = 28001.642;
const SVY21_K = 1;

/**
 * An SVY21 grid position (x east, y north, metres) as WGS84 [lat, lng]: the
 * inverse transverse Mercator series. Checked against NEA's own records, which
 * give both for fifteen places from Tuas to Changi (around.test.ts).
 */
export function svy21ToLatLng(x, y) {
  const [a, f, k] = [WGS84_A, WGS84_F, SVY21_K];
  const e2 = 2 * f - f * f;
  const [e4, e6] = [e2 * e2, e2 * e2 * e2];
  const a0 = 1 - e2 / 4 - (3 * e4) / 64 - (5 * e6) / 256;
  const a2 = (3 / 8) * (e2 + e4 / 4 + (15 * e6) / 128);
  const a4 = (15 / 256) * (e4 + (3 * e6) / 4);
  const a6 = (35 * e6) / 3072;
  const meridian = (lat) => a * (a0 * lat - a2 * Math.sin(2 * lat) + a4 * Math.sin(4 * lat) - a6 * Math.sin(6 * lat));
  const b = a * (1 - f);
  const n = (a - b) / (a + b);
  const [n2, n3, n4] = [n * n, n * n * n, n * n * n * n];
  const g = a * (1 - n) * (1 - n2) * (1 + (9 * n2) / 4 + (225 * n4) / 64) * (Math.PI / 180);
  const sigma = ((meridian(SVY21_LAT0) + (y - SVY21_N0) / k) * Math.PI) / (180 * g);
  // The footpoint latitude, then the corrections for the distance east of the central meridian.
  const fp =
    sigma +
    ((3 * n) / 2 - (27 * n3) / 32) * Math.sin(2 * sigma) +
    ((21 * n2) / 16 - (55 * n4) / 32) * Math.sin(4 * sigma) +
    ((151 * n3) / 96) * Math.sin(6 * sigma) +
    ((1097 * n4) / 512) * Math.sin(8 * sigma);
  const s2 = Math.sin(fp) ** 2;
  const rho = (a * (1 - e2)) / Math.pow(1 - e2 * s2, 1.5);
  const nu = a / Math.sqrt(1 - e2 * s2);
  const psi = nu / rho;
  const [psi2, psi3, psi4] = [psi ** 2, psi ** 3, psi ** 4];
  const t = Math.tan(fp);
  const [t2, t4, t6] = [t ** 2, t ** 4, t ** 6];
  const e = x - SVY21_E0;
  const q = e / (k * nu);
  const [q3, q5, q7] = [q ** 3, q ** 5, q ** 7];
  const lf = t / (k * rho);
  const lat =
    fp -
    lf * ((e * q) / 2) +
    lf * ((e * q3) / 24) * (-4 * psi2 + 9 * psi * (1 - t2) + 12 * t2) -
    lf * ((e * q5) / 720) * (8 * psi4 * (11 - 24 * t2) - 12 * psi3 * (21 - 71 * t2) + 15 * psi2 * (15 - 98 * t2 + 15 * t4) + 180 * psi * (5 * t2 - 3 * t4) + 360 * t4) +
    lf * ((e * q7) / 40320) * (1385 - 3633 * t2 + 4095 * t4 + 1575 * t6);
  const sec = 1 / Math.cos(fp);
  const lng =
    SVY21_LNG0 +
    q * sec -
    ((q3 * sec) / 6) * (psi + 2 * t2) +
    ((q5 * sec) / 120) * (-4 * psi3 * (1 - 6 * t2) + psi2 * (9 - 68 * t2) + 72 * psi * t2 + 24 * t4) -
    ((q7 * sec) / 5040) * (61 + 662 * t2 + 1320 * t4 + 720 * t6);
  return [(lat * 180) / Math.PI, (lng * 180) / Math.PI];
}

const round5 = (v) => Math.round(v * 1e5) / 1e5;

// ── Car parks ───────────────────────────────────────────────────────────────

/** An address as it is written: "BLK 98A ALJUNIED CRESCENT" is "Blk 98A Aljunied Crescent", block letters kept. */
export function addressCase(text) {
  return titleCase(text)
    .split(' ')
    .map((w) => (/\d/.test(w) ? w.toUpperCase() : w))
    .join(' ');
}

/** HDB's own words in the fields that take one of a few values, which the file keeps once each. */
export const CARPARK_WORDS = ['car_park_type', 'type_of_parking_system', 'short_term_parking', 'free_parking'];

/**
 * HDB's car parks, placed by their grid positions. Each row: code, address,
 * lat, lng, then an index into `words` for each of CARPARK_WORDS, then night
 * parking (1 yes), decks, gantry height in metres (0 for none), basement (1
 * yes). `words` holds HDB's own values, sorted, so a rebuild changes nothing
 * that did not change.
 */
export function carparksOf(rows) {
  const words = Object.fromEntries(CARPARK_WORDS.map((k) => [k, [...new Set(rows.map((r) => String(r[k] ?? '').trim().toUpperCase()))].sort()]));
  const out = [];
  const skipped = [];
  for (const r of rows) {
    const code = String(r.car_park_no ?? '').trim();
    const x = Number(r.x_coord);
    const y = Number(r.y_coord);
    // The grid covers Singapore with positive numbers; a blank or zero is no position at all.
    if (!code || !(x > 1000 && y > 1000)) {
      skipped.push(code || '(no code)');
      continue;
    }
    const [lat, lng] = svy21ToLatLng(x, y).map(round5);
    const pick = (k) => words[k].indexOf(String(r[k] ?? '').trim().toUpperCase());
    out.push([
      code,
      addressCase(String(r.address ?? '')),
      lat,
      lng,
      ...CARPARK_WORDS.map(pick),
      String(r.night_parking).trim().toUpperCase() === 'YES' ? 1 : 0,
      Math.max(0, Math.round(Number(r.car_park_decks) || 0)),
      Math.max(0, Number(r.gantry_height) || 0),
      String(r.car_park_basement).trim().toUpperCase() === 'Y' ? 1 : 0
    ]);
  }
  return { rows: out.sort((a, b) => a[0].localeCompare(b[0])), words, skipped };
}

// ── Pre-schools ─────────────────────────────────────────────────────────────

/**
 * Every HDB postal code's position, [lat, lng], from the app's address list
 * (public/blocks/addresses.json, version 1): postal codes as rising deltas,
 * positions as deltas in 1e-5 degrees, as src/lib/data/addresses.ts reads it.
 */
export function hdbPositions(file) {
  const n = file?.blocks;
  const postals = file?.v === 1 ? decodeNumbers(file.postal, false) : null;
  const at = file?.v === 1 ? decodeNumbers(file.at, true) : null;
  if (!postals || !at || postals.length !== n || at.length !== 2 * n) throw new Error('public/blocks/addresses.json is not a version 1 address list; run `npm run blocks`');
  const out = new Map();
  let [p, lat, lng] = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    p += postals[i];
    lat += at[2 * i];
    lng += at[2 * i + 1];
    out.set(String(p).padStart(6, '0'), [lat / 1e5, lng / 1e5]);
  }
  return out;
}

/** The levels a centre takes, in ECDA's order, as bits: infant care 1, playgroup 2, N1 4, N2 8, K1 16, K2 32. */
export const LEVELS = ['infant', 'pg', 'n1', 'n2', 'k1', 'k2'];

/** The levels ECDA lists a centre as taking: those whose vacancy this month is anything but "Not Applicable". */
export function levelsOf(row) {
  return LEVELS.reduce((bits, l, i) => {
    const v = String(row[`${l}_vacancy_current_month`] ?? '').trim();
    return v && !/^not applicable$/i.test(v) && v !== 'na' ? bits | (1 << i) : bits;
  }, 0);
}

/** "MY FIRST SKOOL PTE. LTD." as people say it, "My First Skool"; PCF's (KN), (DS), (EY) tags dropped. */
export function centreName(raw) {
  const t = String(raw ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/[\s,.]*\b(PTE\.?\s*LTD\.?|PRIVATE LIMITED|LIMITED|LTD\.?|LLP)\s*$/i, '')
    .replace(/\s*\((KN|DS|EY|CC|IC)\)\s*$/i, '')
    .trim();
  return titleCase(t)
    .split(' ')
    .map((w) => (ACRONYMS.has(w.toUpperCase()) ? w.toUpperCase() : /^etonhouse$/i.test(w) ? 'EtonHouse' : /\d/.test(w) ? w.toUpperCase() : w))
    .join(' ');
}

/** Operators' initials, kept in capitals. */
const ACRONYMS = new Set(['PCF', 'MOE', 'NTUC', 'YMCA', 'YWCA', 'SKH', 'ACS', 'AWWA', 'CDAC', 'SPD', 'EYC']);

/** Where a centre is, briefly, for names that do not say: "Blk 309 Canberra Road" or "221 East Coast Road". */
export function centreWhere(address, inHdb) {
  const parts = String(address ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const [no, street] = parts;
  if (!no || !street || !/\d/.test(no) || /^#/.test(street)) return '';
  return `${inHdb ? 'Blk ' : ''}${addressCase(no)} ${addressCase(street)}`;
}

/**
 * The centres ECDA licenses, placed by postal code: an HDB block's position
 * (`hdb`), else ECDA's own map layers (`ecda`, December 2021), else a student
 * care centre at that postal code (`care`). Each row: name, lat, lng, kind (0
 * child care, 1 kindergarten), the levels it takes (levelsOf), how it was
 * placed (0 HDB block, 1 ECDA's map, 2 student care centre), and where it is
 * when its name does not say. Centres ECDA names "na" are left out.
 */
export function centresOf(rows, hdb, ecda, care) {
  const out = [];
  const unplaced = [];
  for (const r of rows) {
    const raw = String(r.centre_name ?? '').trim();
    if (!raw || /^na$/i.test(raw)) continue;
    const postal = String(r.postal_code ?? '').replace(/\D/g, '').padStart(6, '0');
    const hit = [hdb.get(postal), ecda.get(postal), care.get(postal)];
    const how = hit.findIndex(Boolean);
    if (how < 0) {
      unplaced.push(raw);
      continue;
    }
    const name = centreName(raw);
    const kind = String(r.service_model).trim().toUpperCase() === 'KN' ? 1 : 0;
    const where = /@|\bBlk\b/i.test(name) ? '' : centreWhere(r.centre_address, how === 0);
    const [lat, lng] = hit[how].map(round5);
    out.push([name, lat, lng, kind, levelsOf(r), how, where]);
  }
  return { rows: out.sort((a, b) => a[0].localeCompare(b[0]) || a[1] - b[1]), unplaced };
}

/** Postal code to position, from a GeoJSON layer's points and the property its postal code is in. */
export function pointsByPostal(features, key) {
  const out = new Map();
  for (const f of features) {
    const p = String(f.properties?.[key] ?? '').replace(/\D/g, '').padStart(6, '0');
    if (/^\d{6}$/.test(p) && f.geometry?.type === 'Point' && !out.has(p)) out.set(p, latLng(f.geometry.coordinates));
  }
  return out;
}

// ── Planned stations ────────────────────────────────────────────────────────

/** A station's name as a key across LTA's and URA's spellings: "ONE-NORTH MRT STATION" and "ONE NORTH" agree. */
export function stationKey(raw) {
  return String(raw ?? '')
    .toUpperCase()
    .replace(/\s+(MRT|LRT)\s+STATION$/, '')
    .replace(/\s+INTERCHANGE$/, '')
    .replace(/[-/]+/g, ' ')
    .replace(/[^A-Z0-9 ]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Metres between two [lat, lng] points, on a flat Singapore: enough to tell 150 m from more. */
function metres(a, b) {
  const k = Math.cos((((a[0] + b[0]) / 2) * Math.PI) / 180);
  return Math.hypot((a[1] - b[1]) * 111320 * k, (a[0] - b[0]) * 110574);
}

/** A station URA draws this near an open station's exit is that station, whatever URA calls it. */
export const SAME_STATION = 150;

/**
 * The stations in URA's plan that are not open: no station of the name among
 * LTA's exits (`exits`, the MRT Station Exit features) and no exit within
 * SAME_STATION metres. Each row: name, lat, lng (the middle of URA's
 * outline), and its lines as [index into LINES, LTA's words for when it
 * opens]. One station URA draws twice (an interchange) is one row. Returns
 * the rows and the planned stations PLANNED does not know, to be added.
 */
export function plannedOf(features, exits) {
  const open = new Set(exits.map((f) => stationKey(f.properties?.STATION_NA)));
  const doors = exits.filter((f) => f.geometry?.type === 'Point').map((f) => latLng(f.geometry.coordinates));
  const rows = new Map();
  const unknown = new Set();
  for (const f of features) {
    const raw = String(f.properties?.NAME ?? '').trim().toUpperCase();
    const key = stationKey(raw);
    if (!key || !f.geometry || open.has(key) || NOT_LTA.includes(key)) continue;
    const at = latLng(ringMiddle(f.geometry));
    if (doors.some((d) => metres(d, at) <= SAME_STATION)) continue;
    const lines = PLANNED[raw] ?? PLANNED[key];
    if (!lines) {
      unknown.add(raw);
      continue;
    }
    const name = UNNAMED[key] ?? titleCase(raw);
    if (rows.has(name)) continue;
    rows.set(name, [name, at[0], at[1], lines.map(([line, , when]) => [line, when])]);
  }
  return { rows: [...rows.values()].sort((a, b) => a[0].localeCompare(b[0])), unknown: [...unknown].sort() };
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
  const carparks = carparksOf(parseCsv(raw.carparks));
  const hdb = hdbPositions(JSON.parse(await readFile(ADDRESSES, 'utf8')));
  const ecda = new Map([...pointsByPostal(features('kindergartens'), 'ADDRESSPOSTALCODE'), ...pointsByPostal(features('childcare'), 'ADDRESSPOSTALCODE')]);
  const centres = centresOf(parseCsv(raw.centres), hdb, ecda, pointsByPostal(features('care'), 'SCC_POSTAL_CODE'));
  const planned = plannedOf(features('rail'), features('mrt'));
  // Lines LTA is bringing to open stations, for the stations the file has.
  const names = new Set(mrt.map(([name, line]) => `${name} ${line}`));
  const coming = Object.fromEntries(Object.entries(COMING).filter(([k]) => names.has(k)));

  const built = new Date().toISOString();
  const file = {
    v: AROUND_VERSION,
    built,
    licence: { name: LICENCE, url: LICENCE_URL },
    sources: {
      mrt: sources.mrt,
      school: [sources.schools, sources.care, sources.zones],
      food: sources.food,
      park: sources.parks,
      carpark: sources.carparks,
      centre: [sources.centres, sources.childcare, sources.kindergartens],
      rail: sources.rail
    },
    lines: LINES.map((l) => ({ ...l, read: LINES_READ })),
    mrt,
    school: schools.rows,
    food,
    park: parks,
    carpark: carparks.rows,
    carparkWords: CARPARK_WORDS.map((k) => carparks.words[k]),
    centre: centres.rows,
    planned: planned.rows,
    coming
  };
  const text = JSON.stringify(file);
  await mkdir(resolve('public/around'), { recursive: true });
  await writeFile(OUT, text);
  const fromZone = schools.rows.filter((r) => r[3] === 1).map((r) => r[0]);
  const how = [0, 1, 2].map((h) => centres.rows.filter((r) => r[5] === h).length);
  console.log(`Stations: ${mrt.length} (${mrt.reduce((n, s) => n + s[2].length, 0)} exits)`);
  console.log(`Primary schools: ${schools.rows.length}; at a school zone: ${fromZone.join(', ') || 'none'}; left out: ${schools.missing.join(', ') || 'none'}`);
  console.log(`Hawker centres and markets: ${food.length} (${food.filter((f) => f[3]).length} being built)`);
  console.log(`Parks: ${parks.length} points`);
  console.log(`HDB car parks: ${carparks.rows.length}; without a position: ${carparks.skipped.join(', ') || 'none'}`);
  console.log(`Pre-schools: ${centres.rows.length} placed (${how[0]} at an HDB block, ${how[1]} by ECDA's 2021 map, ${how[2]} at a student care centre); ${centres.unplaced.length} not placed`);
  console.log(`Planned stations: ${planned.rows.map((r) => r[0]).join(', ')}`);
  if (planned.unknown.length) console.warn(`  Not open and not in PLANNED, so left out (add them from LTA's pages): ${planned.unknown.join(', ')}`);
  console.log(`Lines to come at open stations: ${Object.keys(coming).join(', ')}`);
  console.log(`Wrote ${OUT}: ${(text.length / 1024).toFixed(1)} KB, ${(gzipSync(text).length / 1024).toFixed(1)} KB gzipped`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  });
}
