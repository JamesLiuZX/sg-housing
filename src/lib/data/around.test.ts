import { afterEach, describe, expect, it, vi } from 'vitest';
import realPlaces from '../../../public/around/places.json?raw';
import {
  exitCode,
  foodName,
  parkName,
  parseCsv,
  schoolKey,
  schoolsOf,
  stationName,
  stationsOf,
  takesPrimaryOne,
  titleCase
} from '../../../scripts/build-around.mjs';
import { AROUND_VERSION, aroundUrl, bearingWords, configureAround, distanceWords, isAroundFile, loadAround, PIN_MOST, placesNear, type AroundFile } from './around';
import { mockFetch } from './fetch.fixture';
import { localFrame } from './shard';

afterEach(() => {
  vi.unstubAllGlobals();
  configureAround({ baseUrl: null });
});

/** A point `east` and `north` metres from the origin. */
const O = { lat: 1.3, lng: 103.8 };
const at = (east: number, north: number): [number, number] => localFrame(O.lat, O.lng).toLatLng(east, north);
const SRC = { id: 'd_x', name: 'x', by: 'x', updated: '2026-11-28', url: 'https://data.gov.sg/datasets/d_x/view' };

function file(parts: Partial<Pick<AroundFile, 'mrt' | 'school' | 'food' | 'park'>>): AroundFile {
  return {
    v: AROUND_VERSION,
    built: '2026-11-28T00:00:00Z',
    licence: { name: 'Singapore Open Data Licence version 1.0', url: 'https://data.gov.sg/open-data-licence' },
    sources: { mrt: SRC, school: [SRC], food: SRC, park: SRC },
    mrt: [],
    school: [],
    food: [],
    park: [],
    ...parts
  };
}

describe('distances and directions', () => {
  it('are measured in a straight line in the block’s own frame, the one the model is drawn in', () => {
    const n = placesNear(file({ school: [['North School', ...at(0, 800), 0], ['East School', ...at(600, 0), 0]] }), O);
    const [east, north] = [n.schoolsNear.find((s) => s.name === 'East School')!, n.schoolsNear.find((s) => s.name === 'North School')!];
    expect(north.distance).toBeCloseTo(800, 3);
    expect(north.bearing).toBeCloseTo(0, 3);
    expect(east.east).toBeCloseTo(600, 3);
    expect(east.north).toBeCloseTo(0, 3);
    expect(east.bearing).toBeCloseTo(90, 3);
    expect(n.schoolsNear.map((s) => s.name)).toEqual(['East School', 'North School']);
  });

  it('are said as a person gives directions', () => {
    expect([0, 44, 46, 90, 135, 180, 225, 270, 315, 359].map(bearingWords)).toEqual([
      'north',
      'north-east',
      'north-east',
      'east',
      'south-east',
      'south',
      'south-west',
      'west',
      'north-west',
      'north'
    ]);
    expect([3, 348, 994, 1000, 1249, 1951].map(distanceWords)).toEqual(['10 m', '350 m', '990 m', '1.0 km', '1.2 km', '2.0 km']);
  });
});

describe('primary schools', () => {
  it('fall in the bands Primary 1 registration uses: within 1 km, and between 1 and 2 km', () => {
    const n = placesNear(
      file({
        school: [
          ['A', ...at(0, 999), 0],
          ['B', ...at(0, 1000), 0],
          ['C', ...at(0, 1001), 0],
          ['D', ...at(-1999, 0), 1],
          ['E', ...at(0, -2001), 0]
        ]
      }),
      O
    );
    expect(n.schoolsNear.map((s) => s.name)).toEqual(['A', 'B']);
    expect(n.schoolsFar.map((s) => s.name)).toEqual(['C', 'D']);
    expect(n.schoolsFar[1].gate).toBe(true);
  });
});

describe('stations', () => {
  it('are as far as their nearest exit, and say which exit', () => {
    const n = placesNear(file({ mrt: [['Clementi', 'MRT', [[...at(0, 900), 'A'], [...at(0, 400), 'B']]]] }), O);
    expect(n.stations).toHaveLength(1);
    expect(n.stations[0]).toMatchObject({ kind: 'mrt', name: 'Clementi', exit: 'B' });
    expect(n.stations[0].distance).toBeCloseTo(400, 3);
  });

  it('keep the nearest MRT station among them even when LRT stations are nearer', () => {
    const lrt = (name: string, d: number): AroundFile['mrt'][number] => [name, 'LRT', [[...at(d, 0), '1']]];
    const n = placesNear(file({ mrt: [lrt('Fernvale', 300), lrt('Layar', 500), lrt('Tongkang', 700), lrt('Renjong', 900), ['Sengkang', 'MRT', [[...at(0, 1200), 'A']]]] }), O);
    expect(n.stations.map((s) => `${s.name} ${s.kind}`)).toEqual(['Fernvale lrt', 'Layar lrt', 'Tongkang lrt', 'Sengkang mrt']);
  });
});

describe('food and parks', () => {
  it('list what is within reach, or at least the nearest, and say what is still being built', () => {
    const near = placesNear(file({ food: [['Far Centre', ...at(0, 3000), 0], ['New Centre', ...at(0, 1400), 1]] }), O);
    expect(near.food.map((f) => f.name)).toEqual(['New Centre']);
    expect(near.food[0].building).toBe(true);
    const far = placesNear(file({ food: [['Far Centre', ...at(0, 3000), 0]] }), O);
    expect(far.food.map((f) => f.name)).toEqual(['Far Centre']);
  });

  it('give a long park once, at its nearest point', () => {
    const n = placesNear(file({ park: [['East Coast Park', ...at(0, 900)], ['East Coast Park', ...at(0, 300)], ['Small Park', ...at(500, 0)]] }), O);
    expect(n.parks.map((p) => [p.name, Math.round(p.distance)])).toEqual([
      ['East Coast Park', 300],
      ['Small Park', 500]
    ]);
  });
});

describe('the pins on the map', () => {
  it('always carry the nearest station and school, then the nearest within 600 m, and never crowd', () => {
    const many: AroundFile['park'] = Array.from({ length: 10 }, (_, i) => [`Park ${i}`, ...at(100 + i * 40, 0)]);
    const n = placesNear(
      file({
        mrt: [['Far Station', 'MRT', [[...at(0, 1500), 'A']]]],
        school: [['Far School', ...at(0, -1800), 0]],
        food: [['Over There', ...at(0, 700), 0]],
        park: many
      }),
      O
    );
    expect(n.pins).toHaveLength(PIN_MOST);
    expect(n.pins.slice(0, 2).map((p) => p.name)).toEqual(['Far Station', 'Far School']);
    expect(n.pins.slice(2).map((p) => p.name)).toEqual(['Park 0', 'Park 1', 'Park 2', 'Park 3']);
    expect(n.pins.some((p) => p.name === 'Over There')).toBe(false);
  });
});

describe('the file the app ships', () => {
  const real = JSON.parse(realPlaces) as unknown;

  it('is a version 1 file, small enough to load whole', () => {
    expect(isAroundFile(real)).toBe(true);
    expect(realPlaces.length).toBeLessThan(80_000);
    expect(isAroundFile({ ...(real as object), v: 2 })).toBe(false);
    expect(isAroundFile({ ...(real as object), school: [['x', 1, 2]] })).toBe(false);
  });

  it('names every dataset it comes from, all published on data.gov.sg', () => {
    const f = real as AroundFile;
    const all = [f.sources.mrt, ...f.sources.school, f.sources.food, f.sources.park];
    expect(all.map((s) => s.id)).toEqual([
      'd_b39d3a0871985372d7e1637193335da5',
      'd_688b934f82c1059ed0a6993d2a829089',
      'd_77e6e0d58ce4743dab1f26dfcbbeb6f4',
      'd_abf023b38d9bc451484e3d67b562bc5c',
      'd_4a086da0a5553be1d89383cd90d07ecd',
      'd_0542d48f0991541706b58059381a6eca'
    ]);
    for (const s of all) {
      expect(s.url).toBe(`https://data.gov.sg/datasets/${s.id}/view`);
      expect(s.updated).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
    expect(f.licence.name).toBe('Singapore Open Data Licence version 1.0');
  });

  it('puts every place in Singapore', () => {
    const f = real as AroundFile;
    const points = [...f.mrt.flatMap((s) => s[2].map((e) => [e[0], e[1]])), ...f.school.map((s) => [s[1], s[2]]), ...f.food.map((s) => [s[1], s[2]]), ...f.park.map((s) => [s[1], s[2]])];
    expect(points.length).toBeGreaterThan(1000);
    for (const [lat, lng] of points) {
      expect(lat).toBeGreaterThan(1.15);
      expect(lat).toBeLessThan(1.48);
      expect(lng).toBeGreaterThan(103.6);
      expect(lng).toBeLessThan(104.1);
    }
    // Every school MOE lists as taking Primary 1 has a position.
    expect(f.school.length).toBeGreaterThanOrEqual(180);
  });

  it('finds what is round two real blocks', () => {
    const f = real as AroundFile;
    // Blk 440A Clementi Ave 3 and Blk 19 Ghim Moh Rd, where the address list puts them.
    const clementi = placesNear(f, { lat: 1.31593, lng: 103.76404 });
    expect(clementi.stations[0].name).toBe('Clementi');
    expect(clementi.schoolsNear.length + clementi.schoolsFar.length).toBeGreaterThan(3);
    const ghimMoh = placesNear(f, { lat: 1.31144, lng: 103.7883 });
    expect(ghimMoh.stations[0].kind).toBe('mrt');
    expect(ghimMoh.stations[0].distance).toBeLessThan(1500);
    expect(ghimMoh.food.map((p) => p.name)).toContain('Blk 20 Ghim Moh Road');
  });
});

describe('loading the file', () => {
  it('fetches it once a visit, and says so when it cannot be had', async () => {
    configureAround({ baseUrl: 'https://app.test/around/' });
    expect(aroundUrl()).toBe('https://app.test/around/places.json');
    const calls = mockFetch(() => new Response(realPlaces, { status: 200 }));
    const [a, b] = await Promise.all([loadAround(), loadAround()]);
    expect(a.status).toBe('ok');
    expect(b).toEqual(a);
    expect(calls).toHaveLength(1);
    configureAround({ baseUrl: 'https://app.test/around/' });
    mockFetch(() => Promise.reject(new TypeError('Failed to fetch')));
    expect((await loadAround()).status).toBe('unavailable');
    // A failure is not kept: the next ask tries again.
    mockFetch(() => new Response(realPlaces, { status: 200 }));
    expect((await loadAround()).status).toBe('ok');
  });
});

describe('the build script', () => {
  it('writes names as they are written', () => {
    expect(titleCase("ST. ANTHONY'S CANOSSIAN PRIMARY SCHOOL")).toBe("St. Anthony's Canossian Primary School");
    expect(titleCase('CHIJ (KELLOCK)')).toBe('CHIJ (Kellock)');
    expect(titleCase("METHODIST GIRLS' SCHOOL (PRIMARY)")).toBe("Methodist Girls' School (Primary)");
    expect(titleCase('CHIJ OUR LADY OF GOOD COUNSEL')).toBe('CHIJ Our Lady of Good Counsel');
    expect(titleCase('ANGLO-CHINESE SCHOOL (JUNIOR)')).toBe('Anglo-Chinese School (Junior)');
    expect(titleCase('DE LA SALLE SCHOOL')).toBe('De la Salle School');
  });

  it('reads stations and their exits as LTA names them', () => {
    expect(stationName('CLEMENTI MRT STATION')).toEqual({ name: 'Clementi', line: 'MRT' });
    expect(stationName('FERNVALE LRT STATION')).toEqual({ name: 'Fernvale', line: 'LRT' });
    expect(stationName('HARBOURFRONT MRT STATION')).toEqual({ name: 'HarbourFront', line: 'MRT' });
    expect(exitCode('Exit 2')).toBe('2');
    expect(exitCode('EXIT B')).toBe('B');
    const pt = (name: string, exit: string, lng: number) => ({ properties: { STATION_NA: name, EXIT_CODE: exit }, geometry: { type: 'Point', coordinates: [lng, 1.3, 0] } });
    expect(stationsOf([pt('CLEMENTI MRT STATION', 'Exit A', 103.76), pt('CLEMENTI MRT STATION', 'Exit B', 103.77), pt('CLEMENTI MRT STATION', 'Exit B', 103.77)])).toEqual([
      ['Clementi', 'MRT', [[1.3, 103.76, 'A'], [1.3, 103.77, 'B']]]
    ]);
  });

  it('keeps parks and leaves out playgrounds, fitness corners, open spaces and car parks', () => {
    expect(parkName('GEYLANG EAST PK')).toBe('Geylang East Park');
    expect(parkName('EAST COAST PARK AREA E')).toBe('East Coast Park');
    expect(parkName('ANG MO KIO LINEAR PK (PLOT 3)')).toBe('Ang Mo Kio Linear Park');
    expect(parkName('BUKIT TIMAH NATURE RESERVE')).toBe('Bukit Timah Nature Reserve');
    for (const n of ['GROVE LANE PG', 'FABER HILLS PLAYGROUND', 'ROWELL RD OS', 'HOLLAND GROVE VIEW FC', 'EAST COAST PARK AREA E1 CAR PARK', 'JUBILEE PARK (FCP)', 'PASIR PANJANG NURSERY'])
      expect(parkName(n), n).toBeNull();
  });

  it('calls a hawker centre by the name people use', () => {
    expect(foodName('Jurong East Street 24 Blk 254 (Yuhua Village Market and Food Centre)')).toBe('Yuhua Village Market and Food Centre');
    expect(foodName('Jurong West Street 52 Blk 505')).toBe('Blk 505 Jurong West Street 52');
    expect(foodName('Adam Road Food Centre')).toBe('Adam Road Food Centre');
  });

  it("places a school at the student care centre in its own building, then by its name, then at its gate's school zone", () => {
    const rows = parseCsv(
      'school_name,postal_code,mainlevel_code\r\n"CANTONMENT PRIMARY SCHOOL",88256,PRIMARY\r\nMARIS STELLA HIGH SCHOOL,368051,MIXED LEVEL (P1-S4)\r\n"ST ANDREW\'S SCHOOL (JUNIOR)",359337,PRIMARY\r\nA SECONDARY SCHOOL,111111,SECONDARY (S1-S4)\r\nNOWHERE PRIMARY SCHOOL,222222,PRIMARY\r\n'
    );
    const care = [
      { properties: { SCC_POSTAL_CODE: '88256', SCC_ADDRESS: '1, Cantonment Close, Singapore 088256' }, geometry: { type: 'Point', coordinates: [103.84, 1.276] } },
      { properties: { SCC_POSTAL_CODE: '539786', SCC_ADDRESS: '80, Bartley Road, Maris Stella High School (Primary), Singapore 539786' }, geometry: { type: 'Point', coordinates: [103.877, 1.342] } }
    ];
    const zone = (name: string) => ({
      properties: { Description: `<th>SITENAME</th> <td>${name}</td>` },
      geometry: { type: 'Polygon', coordinates: [[[103.87, 1.34], [103.88, 1.34], [103.88, 1.35], [103.87, 1.35], [103.87, 1.34]]] }
    });
    const { rows: out, missing } = schoolsOf(rows, care, [zone("ST ANDREWS' JUNIOR SCHOOL")]);
    expect(out).toEqual([
      ['Cantonment Primary School', 1.276, 103.84, 0],
      ['Maris Stella High School', 1.342, 103.877, 0],
      ["St Andrew's School (Junior)", 1.345, 103.875, 1]
    ]);
    expect(missing).toEqual(['NOWHERE PRIMARY SCHOOL']);
    expect(takesPrimaryOne('SECONDARY (S1-S4)')).toBe(false);
    expect(schoolKey('CHIJ ST. NICHOLAS GIRLS’ SCHOOL')).toBe(schoolKey("CHIJ ST. NICHOLAS GIRLS' SCHOOL"));
  });
});
