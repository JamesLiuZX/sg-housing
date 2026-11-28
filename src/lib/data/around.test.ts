import { afterEach, describe, expect, it, vi } from 'vitest';
import realPlaces from '../../../public/around/places.json?raw';
import {
  addressCase,
  carparksOf,
  centreName,
  centresOf,
  centreWhere,
  COMING,
  exitCode,
  foodName,
  levelsOf,
  LINES,
  parkName,
  parseCsv,
  PLANNED,
  plannedOf,
  schoolKey,
  schoolsOf,
  stationKey,
  stationName,
  stationsOf,
  svy21ToLatLng,
  takesPrimaryOne,
  titleCase
} from '../../../scripts/build-around.mjs';
import {
  AROUND_VERSION,
  aroundUrl,
  bearingWords,
  CARPARK_REACH,
  carParkWords,
  CENTRE_REACH,
  configureAround,
  distanceWords,
  hoursWords,
  isAroundFile,
  levelWords,
  loadAround,
  namesBlock,
  PIN_MOST,
  placesNear,
  PLANNED_REACH,
  type AroundFile
} from './around';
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
const WORDS: AroundFile['carparkWords'] = [
  ['MULTI-STOREY CAR PARK', 'SURFACE CAR PARK'],
  ['COUPON PARKING', 'ELECTRONIC PARKING'],
  ['7AM-10.30PM', 'NO', 'WHOLE DAY'],
  ['NO', 'SUN & PH FR 7AM-10.30PM']
];
const LINE = { name: 'Cross Island Line', url: 'https://www.lta.gov.sg/x.html', read: '2026-11-28' };

function file(parts: Partial<Omit<AroundFile, 'v' | 'built' | 'licence' | 'sources'>>): AroundFile {
  return {
    v: AROUND_VERSION,
    built: '2026-11-28T00:00:00Z',
    licence: { name: 'Singapore Open Data Licence version 1.0', url: 'https://data.gov.sg/open-data-licence' },
    sources: { mrt: SRC, school: [SRC], food: SRC, park: SRC, carpark: SRC, centre: [SRC], rail: SRC },
    lines: [LINE],
    mrt: [],
    school: [],
    food: [],
    park: [],
    carpark: [],
    carparkWords: WORDS,
    centre: [],
    planned: [],
    coming: {},
    ...parts
  };
}

/** A car park row `east` and `north` metres away: multi-storey, electronic, short-term all day, free Sundays, night parking, 12 decks, 2.15 m. */
const carpark = (code: string, address: string, east: number, north: number): AroundFile['carpark'][number] => [code, address, ...at(east, north), 0, 1, 2, 1, 1, 12, 2.15, 0];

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

describe('stations to come', () => {
  it('lists a planned station within 1 km with its line and LTA’s date, and none further', () => {
    const n = placesNear(
      file({
        planned: [
          ['Teck Ghee', ...at(0, 650), [[0, '2030']]],
          ['Far Away', ...at(0, PLANNED_REACH + 50), [[0, '2032']]]
        ]
      }),
      O
    );
    expect(n.planned).toHaveLength(1);
    expect(n.planned[0]).toMatchObject({ kind: 'planned', name: 'Teck Ghee', lines: [{ name: 'Cross Island Line', when: '2030', url: LINE.url, read: '2026-11-28' }] });
    expect(n.planned[0].distance).toBeCloseTo(650, 3);
  });

  it('says which open stations a new line is coming to', () => {
    const n = placesNear(file({ mrt: [['Clementi', 'MRT', [[...at(0, 400), 'A']]]], coming: { 'Clementi MRT': [[0, '2032']] } }), O);
    expect(n.stations[0].lines).toEqual([{ name: 'Cross Island Line', when: '2032', url: LINE.url, read: LINE.read }]);
    const none = placesNear(file({ mrt: [['Dover', 'MRT', [[...at(0, 400), 'A']]]], coming: { 'Clementi MRT': [[0, '2032']] } }), O);
    expect(none.stations[0].lines).toBeUndefined();
  });
});

describe('car parks', () => {
  it('lists those within reach, the one whose address names this block first, with HDB’s facts', () => {
    const n = placesNear(
      file({
        carpark: [carpark('Q1', 'Blk 18 Ghim Moh Road', 40, 0), carpark('Q2', 'Blk 19/20 Ghim Moh Road', 120, 0), carpark('Q3', 'Blk 9 Far Road', CARPARK_REACH + 20, 0)]
      }),
      { ...O, blk: '19' }
    );
    expect(n.carparks.map((c) => [c.code, c.atBlock])).toEqual([
      ['Q2', true],
      ['Q1', false]
    ]);
    expect(n.carparks[0]).toMatchObject({ kind: 'carpark', address: 'Blk 19/20 Ghim Moh Road', type: 'MULTI-STOREY CAR PARK', system: 'ELECTRONIC PARKING', short: 'WHOLE DAY', free: 'SUN & PH FR 7AM-10.30PM', night: true, decks: 12, gantry: 2.15, basement: false });
  });

  it('gives the nearest when none is within reach, and names no block for a car park far from it', () => {
    const n = placesNear(file({ carpark: [carpark('F1', 'Blk 19 Ghim Moh Road', 900, 0)] }), { ...O, blk: '19' });
    expect(n.carparks.map((c) => [c.code, c.atBlock])).toEqual([['F1', false]]);
  });

  it('reads the blocks HDB names in an address, ranges and letters too', () => {
    expect(namesBlock('Blk 213-215,218-227 Bishan Street 23', '220')).toBe(true);
    expect(namesBlock('Blk 213-215,218-227 Bishan Street 23', '216')).toBe(false);
    expect(namesBlock('351A-351D Anchorvale Road', '351B')).toBe(true);
    expect(namesBlock('351A-351D Anchorvale Road', '351')).toBe(false);
    expect(namesBlock('Blk 26 And 27 Dover Crescent', '27')).toBe(true);
    expect(namesBlock('12 To 14 Dover Close East', '13')).toBe(true);
    expect(namesBlock('Blk 98A Aljunied Crescent', '98A')).toBe(true);
    expect(namesBlock('Blk 98A Aljunied Crescent', '98')).toBe(false);
    expect(namesBlock('Blk 440 Clementi Avenue 3', '440A')).toBe(false);
    expect(namesBlock('Next To Blk 226 Serangoon Avenue 4', '226')).toBe(true);
    expect(namesBlock('Ang Mo Kio Avenue 9', '9')).toBe(false);
  });

  it('says HDB’s facts in plain words', () => {
    const multi = { type: 'MULTI-STOREY CAR PARK', system: 'ELECTRONIC PARKING', short: 'WHOLE DAY', free: 'SUN & PH FR 7AM-10.30PM', night: true, decks: 12, gantry: 2.15 };
    expect(carParkWords(multi)).toEqual({
      what: 'Multi-storey · 12 decks · gantry 2.15 m · electronic parking',
      when: 'Short-term parking all day · free on Sundays and public holidays, 7 am to 10.30 pm · night parking'
    });
    const surface = { type: 'SURFACE CAR PARK', system: 'COUPON PARKING', short: '7AM-7PM', free: 'NO', night: false, decks: 0, gantry: 0 };
    expect(carParkWords(surface)).toEqual({ what: 'Surface · coupon parking', when: 'Short-term parking 7 am to 7 pm · no night parking' });
    expect(carParkWords({ ...surface, type: 'SURFACE/MULTI-STOREY CAR PARK', short: 'NO', gantry: 9.99 }).what).toBe('Surface and multi-storey · coupon parking');
    expect(carParkWords({ ...surface, gantry: 4.5 }).what).toBe('Surface · gantry 4.5 m · coupon parking');
    expect(hoursWords('7AM-10.30PM')).toBe('7 am to 10.30 pm');
    expect(hoursWords('1PM-10.30PM')).toBe('1 pm to 10.30 pm');
  });
});

describe('child care centres and kindergartens', () => {
  it('lists those within a five-minute walk, nearest first, with the levels they take', () => {
    const n = placesNear(
      file({
        centre: [
          ['My First Skool', ...at(0, 300), 0, 0b111111, 0, 'Blk 309 Canberra Road'],
          ['MOE Kindergarten @ Dazhong', ...at(0, 120), 1, 0b110000, 2, ''],
          ['Too Far', ...at(0, CENTRE_REACH + 10), 0, 0b11, 0, '']
        ]
      }),
      O
    );
    expect(n.centres.map((c) => [c.name, c.kindergarten, levelWords(c.levels), c.placed])).toEqual([
      ['MOE Kindergarten @ Dazhong', true, 'K1 and K2', 2],
      ['My First Skool', false, 'Infant care to K2', 0]
    ]);
    expect(n.centres[1].where).toBe('Blk 309 Canberra Road');
    // None within reach: the nearest, so the sheet can say how far it is.
    expect(placesNear(file({ centre: [['Too Far', ...at(0, 900), 0, 2, 0, '']] }), O).centres.map((c) => c.name)).toEqual(['Too Far']);
  });

  it('says the levels as ECDA names them', () => {
    expect(levelWords(0b000001)).toBe('Infant care only');
    expect(levelWords(0b111110)).toBe('Playgroup to K2');
    expect(levelWords(0b001111)).toBe('Infant care to Nursery 2');
    expect(levelWords(0b101001)).toBe('Infant care, Nursery 2, K2');
    expect(levelWords(0)).toBe('');
  });
});

describe('the file the app ships', () => {
  const real = JSON.parse(realPlaces) as unknown;

  it('is a version 2 file, small enough to load whole', () => {
    expect(isAroundFile(real)).toBe(true);
    expect(realPlaces.length).toBeLessThan(400_000);
    expect(isAroundFile({ ...(real as object), v: 1 })).toBe(false);
    expect(isAroundFile({ ...(real as object), school: [['x', 1, 2]] })).toBe(false);
    expect(isAroundFile({ ...(real as object), carpark: [['x', 'y', 1, 2]] })).toBe(false);
  });

  it('names every dataset it comes from, all published on data.gov.sg', () => {
    const f = real as AroundFile;
    const all = [f.sources.mrt, ...f.sources.school, f.sources.food, f.sources.park, f.sources.carpark, ...f.sources.centre, f.sources.rail];
    expect(all.map((s) => s.id)).toEqual([
      'd_b39d3a0871985372d7e1637193335da5',
      'd_688b934f82c1059ed0a6993d2a829089',
      'd_77e6e0d58ce4743dab1f26dfcbbeb6f4',
      'd_abf023b38d9bc451484e3d67b562bc5c',
      'd_4a086da0a5553be1d89383cd90d07ecd',
      'd_0542d48f0991541706b58059381a6eca',
      'd_23f946fa557947f93a8043bbef41dd09',
      'd_696c994c50745b079b3684f0e90ffc53',
      'd_5d668e3f544335f8028f546827b773b4',
      'd_7fe9a72b1afff18e48111772c8d0fd39',
      'd_6f5107a8cf6c9a32439cffbfa9013423'
    ]);
    for (const s of all) {
      expect(s.url).toBe(`https://data.gov.sg/datasets/${s.id}/view`);
      expect(s.updated).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
    expect(f.licence.name).toBe('Singapore Open Data Licence version 1.0');
    // Every line a planned station is on comes with LTA's page and the day it was read.
    for (const l of f.lines) {
      expect(l.url).toMatch(/^https:\/\/www\.lta\.gov\.sg\//);
      expect(l.read).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it('never calls an open station planned, and gives every planned station a line and a date', () => {
    const f = real as AroundFile;
    const open = new Set(f.mrt.map((s) => s[0].toUpperCase()));
    expect(f.planned.length).toBeGreaterThan(30);
    for (const [name, , , lines] of f.planned) {
      expect(open.has(name.toUpperCase()), name).toBe(false);
      expect(lines.length, name).toBeGreaterThan(0);
      for (const [line, when] of lines) {
        expect(f.lines[line], name).toBeDefined();
        expect(when, name).toMatch(/\d{4}|advised|Memorial/);
      }
    }
    // Every planned station is more than 150 m from every open station's exits.
    const exits = f.mrt.flatMap((s) => s[2]);
    for (const [name, lat, lng] of f.planned) {
      const frame = localFrame(lat, lng);
      const closest = Math.min(...exits.map(([a, b]) => Math.hypot(...frame.toLocal(a, b))));
      expect(closest, name).toBeGreaterThan(150);
    }
  });

  it('puts every place in Singapore', () => {
    const f = real as AroundFile;
    const points = [
      ...f.mrt.flatMap((s) => s[2].map((e) => [e[0], e[1]])),
      ...f.school.map((s) => [s[1], s[2]]),
      ...f.food.map((s) => [s[1], s[2]]),
      ...f.park.map((s) => [s[1], s[2]]),
      ...f.carpark.map((s) => [s[2], s[3]]),
      ...f.centre.map((s) => [s[1], s[2]]),
      ...f.planned.map((s) => [s[1], s[2]])
    ];
    expect(points.length).toBeGreaterThan(5000);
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
    const ghimMoh = placesNear(f, { lat: 1.31144, lng: 103.7883, blk: '19' });
    expect(ghimMoh.stations[0].kind).toBe('mrt');
    expect(ghimMoh.stations[0].distance).toBeLessThan(1500);
    expect(ghimMoh.food.map((p) => p.name)).toContain('Blk 20 Ghim Moh Road');
    // HDB's car parks round Ghim Moh, the nearest a few dozen metres off; pre-schools within a five-minute walk.
    expect(ghimMoh.carparks.length).toBeGreaterThan(1);
    expect(ghimMoh.carparks[0].distance).toBeLessThan(CARPARK_REACH);
    expect(ghimMoh.centres.length).toBeGreaterThan(1);
    expect(ghimMoh.centres.every((c) => c.distance <= CENTRE_REACH)).toBe(true);
    // The Cross Island Line comes to Clementi, and stops at West Coast, about 850 m from 440A.
    expect(clementi.stations[0].lines?.map((l) => l.name)).toEqual(['Cross Island Line']);
    expect(clementi.planned.map((p) => [p.name, p.lines?.[0].when])).toEqual([['West Coast', '2032']]);
  });
});

describe('positions on HDB’s grid', () => {
  // NEA's own records, which give both its SVY21 address point and its WGS84 position (NEA Offices, Dedicated Columbaria, data.gov.sg).
  const NEA: [string, number, number, number, number][] = [
    ['NEA HQ', 28333.84512, 32538.67917, 1.3105427722205667, 103.83631834015314],
    ['Western Regional Office', 20866.91781, 33725.28886, 1.3212732207403002, 103.76922409731529],
    ['Airport Health Office', 45883.80386, 39612.95019, 1.3745145293087104, 103.99401724111841],
    ['Yishun Columbarium', 28026.57722, 46263.84849, 1.4346683001362075, 103.83355739981563],
    ['Choa Chu Kang Columbarium', 11674.19264, 39591.58329, 1.3743222000857827, 103.68661959962833]
  ];

  it('turn into latitude and longitude within a centimetre of NEA’s own, from Choa Chu Kang to Changi', () => {
    for (const [name, x, y, lat, lng] of NEA) {
      const [la, lo] = svy21ToLatLng(x, y);
      const [e, n] = localFrame(lat, lng).toLocal(la, lo);
      expect(Math.hypot(e, n), name).toBeLessThan(0.01);
    }
  });

  it('put the grid’s own origin at 1°22′N 103°50′E', () => {
    const [lat, lng] = svy21ToLatLng(28001.642, 38744.572);
    expect(lat).toBeCloseTo(1 + 22 / 60, 9);
    expect(lng).toBeCloseTo(103 + 50 / 60, 9);
  });
});

describe('the build script’s new parts', () => {
  it('reads HDB’s car parks as HDB writes them, placed on the grid', () => {
    const rows = parseCsv(
      'car_park_no,address,x_coord,y_coord,car_park_type,type_of_parking_system,short_term_parking,free_parking,night_parking,car_park_decks,gantry_height,car_park_basement\n' +
        'ACB,BLK 270/271 ALBERT CENTRE BASEMENT CAR PARK,30314.7936,31490.4942,BASEMENT CAR PARK,ELECTRONIC PARKING,WHOLE DAY,NO,YES,1,1.8,Y\n' +
        'ACM,BLK 98A ALJUNIED CRESCENT,33758.4143,33695.5198,MULTI-STOREY CAR PARK,ELECTRONIC PARKING,WHOLE DAY,SUN & PH FR 7AM-10.30PM,YES,5,2.1,N\n' +
        'AK19,BLOCK 253 ANG MO KIO STREET 21,28185.4359,39012.6664,SURFACE CAR PARK,COUPON PARKING,7AM-7PM,NO,NO,0,0,N\n' +
        'X0,NOWHERE,0,0,SURFACE CAR PARK,COUPON PARKING,NO,NO,NO,0,0,N\n'
    );
    const { rows: out, words, skipped } = carparksOf(rows);
    expect(skipped).toEqual(['X0']);
    expect(words.car_park_type).toEqual(['BASEMENT CAR PARK', 'MULTI-STOREY CAR PARK', 'SURFACE CAR PARK']);
    expect(out.map((r: unknown[]) => [r[0], r[1]])).toEqual([
      ['ACB', 'Blk 270/271 Albert Centre Basement Car Park'],
      ['ACM', 'Blk 98A Aljunied Crescent'],
      ['AK19', 'Block 253 Ang Mo Kio Street 21']
    ]);
    expect(out[0].slice(2, 4)).toEqual(svy21ToLatLng(30314.7936, 31490.4942).map((v: number) => Math.round(v * 1e5) / 1e5));
    // The basement car park under Albert Centre lies under NEA's own point for the Albert Centre hawker centre (1.3011, 103.85412).
    expect(Math.hypot(...localFrame(1.3011, 103.85412).toLocal(out[0][2], out[0][3]))).toBeLessThan(30);
    expect(out[0].slice(4)).toEqual([0, 1, 2, 0, 1, 1, 1.8, 1]);
    expect(addressCase('BLK 120/120A/121-127 ALEXANDRA VILLAGE')).toBe('Blk 120/120A/121-127 Alexandra Village');
  });

  it('places a pre-school at its HDB block, else by ECDA’s map, else at the student care centre with its postal code', () => {
    const head = 'centre_name,service_model,centre_address,postal_code,infant_vacancy_current_month,pg_vacancy_current_month,n1_vacancy_current_month,n2_vacancy_current_month,k1_vacancy_current_month,k2_vacancy_current_month\n';
    const rows = parseCsv(
      head +
        'MY FIRST SKOOL,CC,"309,Canberra Road,#01-109,750309",750309,Limited,Full,Full,Available,Full,Full\n' +
        'PCF Sparkletots Preschool @ Clementi Blk 330 (DS),DS,"330,Clementi Avenue 2,#01-1,120330",120330,Not Applicable,Full,Full,Full,Full,Full\n' +
        'E-BRIDGE PRE-SCHOOL PTE. LTD.,CC,"221,EAST COAST ROAD,428918",428918,Not Applicable,Available,Available,Available,Available,Available\n' +
        'MOE KINDERGARTEN @ DAZHONG,KN,"35,BUKIT BATOK STREET 31,Dazhong Primary School,659441",659441,Not Applicable,Not Applicable,Not Applicable,Not Applicable,Available,Full\n' +
        'NOWHERE KIDS,CC,"1,NO ROAD,999999",999999,Available,Available,Available,Available,Available,Available\n' +
        'na,CC,"1,NA ROAD,750309",750309,Available,Available,Available,Available,Available,Available\n'
    );
    const hdb = new Map<string, [number, number]>([
      ['750309', [1.44812, 103.82854]],
      ['120330', [1.31433, 103.76712]]
    ]);
    const ecda = new Map<string, [number, number]>([['428918', [1.30812, 103.90741]]]);
    const care = new Map<string, [number, number]>([['659441', [1.35121, 103.75197]]]);
    const { rows: out, unplaced } = centresOf(rows, hdb, ecda, care);
    expect(unplaced).toEqual(['NOWHERE KIDS']);
    expect(out).toEqual([
      ['E-Bridge Pre-School', 1.30812, 103.90741, 0, 0b111110, 1, '221 East Coast Road'],
      ['MOE Kindergarten @ Dazhong', 1.35121, 103.75197, 1, 0b110000, 2, ''],
      ['My First Skool', 1.44812, 103.82854, 0, 0b111111, 0, 'Blk 309 Canberra Road'],
      ['PCF Sparkletots Preschool @ Clementi Blk 330', 1.31433, 103.76712, 0, 0b111110, 0, '']
    ]);
    expect(centreName('APRICOT ACADEMY (LAGUNA) PTE. LTD.')).toBe('Apricot Academy (Laguna)');
    expect(centreWhere('7A/ 9,GALISTAN AVENUE,669682', false)).toBe('7A/ 9 Galistan Avenue');
    expect(levelsOf({ infant_vacancy_current_month: 'Full', pg_vacancy_current_month: 'Not Applicable', n1_vacancy_current_month: 'na' })).toBe(1);
  });

  it('finds the stations in URA’s plan that LTA does not list, and gives each its line from LTA’s pages', () => {
    const box = (lat: number, lng: number) => ({
      type: 'Polygon',
      coordinates: [[[lng, lat], [lng + 0.001, lat], [lng + 0.001, lat + 0.001], [lng, lat + 0.001], [lng, lat]]]
    });
    const ura = (name: string, lat: number, lng: number) => ({ properties: { NAME: name }, geometry: box(lat, lng) });
    const exit = (name: string, lat: number, lng: number) => ({ properties: { STATION_NA: name }, geometry: { type: 'Point', coordinates: [lng, lat] } });
    const exits = [exit('CLEMENTI MRT STATION', 1.3151, 103.7653), exit('GARDENS BY THE BAY MRT STATION', 1.2802, 103.8686)];
    const { rows, unknown } = plannedOf(
      [
        ura('TECK GHEE', 1.3652, 103.8435),
        ura('CLEMENTI', 1.3156, 103.7648), // open, by its name
        ura('GARDEN BY THE BAY', 1.28015, 103.86855), // open: URA spells it otherwise, but it is at the exits
        ura('IMBIAH', 1.2543, 103.8185), // Sentosa Express: open, not LTA's
        ura('DE2', 1.4131, 103.7490),
        ura('NS6', 1.4133, 103.7488), // the same interchange, drawn twice
        ura('SOMEWHERE NEW', 1.4, 103.9)
      ],
      exits
    );
    expect(rows.map((r: unknown[]) => [r[0], r[3]])).toEqual([
      ['NS6/DE2, not yet named', [[3, '2035'], [4, '2035']]],
      ['Teck Ghee', [[0, '2030']]]
    ]);
    expect(unknown).toEqual(['SOMEWHERE NEW']);
    expect(LINES[0].name).toBe('Cross Island Line');
    expect(stationKey('ONE-NORTH MRT STATION')).toBe(stationKey('ONE NORTH'));
    // Every line named in the tables is one LINES has.
    for (const lines of [...Object.values(PLANNED), ...Object.values(COMING)] as [number, ...unknown[]][][]) for (const [i] of lines) expect(LINES[i]).toBeDefined();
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

  it('asks for nothing from a page opened from disk, and fails soft as a refused request does', async () => {
    // The single-file build opened as a file: places.json beside it is a file: address, which a browser will not fetch.
    vi.stubGlobal('location', new URL('file:///Users/someone/Downloads/blk/index.html'));
    configureAround({ baseUrl: null });
    const calls = mockFetch(() => new Response(realPlaces, { status: 200 }));
    expect(await loadAround()).toMatchObject({ status: 'unavailable', service: 'blocks', reason: 'network' });
    expect(await loadAround()).toMatchObject({ status: 'unavailable', service: 'blocks', reason: 'network' });
    expect(calls).toHaveLength(0);
    // Served over https, the same page asks as it always has.
    vi.stubGlobal('location', new URL('https://blk-sg.vercel.app/'));
    configureAround({ baseUrl: 'https://blk-sg.vercel.app/around/' });
    expect((await loadAround()).status).toBe('ok');
    expect(calls.map((c) => c.url.href)).toEqual(['https://blk-sg.vercel.app/around/places.json']);
    configureAround({ baseUrl: null });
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
