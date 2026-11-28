import { describe, expect, it } from 'vitest';
import { lookupDemo, type AddressHit, type Block, type BlockLookup, type DataSource, type Footprint, type Resale, type Result } from '../data';
import { templateById, templates, type Template } from '../plan/templates';
import { blockForm, hdbCandidates, layoutFor, noLayout, placeName, type BlockCheck } from './candidates';
import { flatOptions } from './place';

const hit = (blk: string, road: string, postal: string, building = ''): AddressHit => ({ blk, road, building, postal, lat: 1.3, lng: 103.8, address: '' });

const BLOCK = hit('440A', 'CLEMENTI AVENUE 3', '121440', 'CLEMENTI CASCADIA');
const CONDO = hit('1', 'CLEMENTI AVENUE 1', '129957', 'THE CLEMENT CANOPY');
const HOUSE = hit('12', 'JALAN BUNGA RAMPAI', '538448');
const NO_POSTAL = hit('3', 'SOME ROAD', '');

/** An index that knows the bundled block, has no HDB block at the others, and cannot be reached for sector 53. */
const index: BlockCheck = async (postal): Promise<Result<Block>> => {
  if (postal === '121440') return lookupDemo().block;
  if (postal.startsWith('53')) return { status: 'unavailable', service: 'blocks', reason: 'network' };
  return { status: 'not-found' };
};

describe('which addresses are HDB blocks', () => {
  it('keeps the blocks and sets the rest aside, in the order OneMap gave them', async () => {
    const asked: string[] = [];
    const check: BlockCheck = (postal, options) => {
      asked.push(`${postal}:${options.radius}`);
      return index(postal, options);
    };
    const sorted = await hdbCandidates([CONDO, BLOCK, NO_POSTAL], { check });
    expect(sorted).toEqual({ blocks: [BLOCK], others: [CONDO, NO_POSTAL] });
    // Only the index is asked, once per postal code, and for no neighbours.
    expect(asked).toEqual(['129957:0', '121440:0']);
  });

  it('keeps an address the index could not be asked about, so picking it can say why', async () => {
    const sorted = await hdbCandidates([HOUSE], { check: index });
    expect(sorted).toEqual({ blocks: [HOUSE], others: [] });
  });

  it('gives up when a newer search has started', async () => {
    const ctl = new AbortController();
    const check: BlockCheck = async () => {
      ctl.abort();
      return { status: 'aborted' };
    };
    expect(await hdbCandidates([BLOCK], { signal: ctl.signal, check })).toBeNull();
  });

  it('has nothing to sort when nothing was found', async () => {
    expect(await hdbCandidates([], { check: index })).toEqual({ blocks: [], others: [] });
  });

  it('calls a place by its building, or else by its address', () => {
    expect(placeName(CONDO)).toBe('The Clement Canopy');
    expect(placeName(HOUSE)).toBe('12 Jalan Bunga Rampai');
  });
});

// ── Which layout stands in for a flat ───────────────────────────────────────

/** A footprint of w by d metres, turned `deg` degrees, standing for one whose plan area is `area`. */
function footprint(w: number, d: number, area = w * d, deg = 0): Footprint {
  const a = (deg * Math.PI) / 180;
  const outer = [
    [-w / 2, -d / 2],
    [w / 2, -d / 2],
    [w / 2, d / 2],
    [-w / 2, d / 2]
  ].map(([x, y]) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)] as [number, number]);
  return { parts: [{ outer, holes: [] }], area, bounds: { minX: -w, minY: -d, maxX: w, maxY: d } };
}

describe('the kind of block a footprint shows', () => {
  it('calls a long block a corridor block, whichever way it is turned', () => {
    expect(blockForm(footprint(133, 23.9, 2075))).toBe('slab');
    expect(blockForm(footprint(66.7, 27.4, 877, 37))).toBe('slab');
  });

  it('calls a compact tower a point block', () => {
    expect(blockForm(footprint(33, 32.2, 583), 36)).toBe('point');
    expect(blockForm(footprint(48.2, 38.9, 917, 20), 47)).toBe('point');
  });

  it('leaves a big compact cluster, a low one, or anything between, unsaid', () => {
    expect(blockForm(footprint(59.3, 56, 1638), 26)).toBeUndefined();
    expect(blockForm(footprint(33, 32.2, 583), 4)).toBeUndefined();
    expect(blockForm(footprint(50, 30, 1200), 12)).toBeUndefined();
    expect(blockForm({ parts: [], area: 0, bounds: { minX: 0, minY: 0, maxX: 0, maxY: 0 } })).toBeUndefined();
  });
});

describe('flat types Blk cannot draw', () => {
  it('says what a maisonette, a jumbo flat and a multi-generation flat would need', () => {
    expect(noLayout('EXECUTIVE', 'Maisonette')).toBe('A maisonette is on two floors joined by a stair inside it; drawing one needs a model of both floors.');
    expect(noLayout('5 ROOM', 'Model A-Maisonette')).toContain('two floors');
    expect(noLayout('4 ROOM', 'Premium Apartment Loft')).toContain('A loft flat is on two floors');
    expect(noLayout('3 ROOM', 'Terrace')).toContain('A terrace flat is on two floors');
    expect(noLayout('EXECUTIVE', 'Adjoined flat')).toBe('A jumbo flat is two flats joined into one, each pair in its own way; drawing one needs its own floor plan.');
    expect(noLayout('5 ROOM', 'Adjoined flat')).toContain('two flats joined into one');
    expect(noLayout('MULTI-GENERATION', 'Multi Generation')).toContain('three generations');
    expect(noLayout('5 ROOM', '3Gen')).toContain('three generations');
  });

  it('says which types it draws when a type has no layout at all', () => {
    expect(noLayout('2 ROOM', '2-room')).toBe("Only 3-room, 4-room and 5-room flats are drawn so far; a 2-room flat needs a layout of its own, drawn from a real one's dimensions.");
    expect(noLayout('EXECUTIVE', 'Apartment')).toContain('an executive flat needs a layout of its own');
    expect(noLayout('1 ROOM', 'Improved')).toContain('a 1-room flat');
  });

  it('has a layout for the types and models it draws', () => {
    for (const [type, model] of [
      ['3 ROOM', 'Model A'],
      ['4 ROOM', 'New Generation'],
      ['4 ROOM', undefined],
      ['5 ROOM', 'Improved']
    ] as [string, string | undefined][])
      expect(noLayout(type, model)).toBeNull();
  });
});

const SOURCE: DataSource = { name: 'test', url: 'https://data.gov.sg/' };

/** A block as its records describe it: footprint, height, completion, lease start, and its recent sales as [type, model, m², how many]. */
function block(spec: { fp: Footprint; storeys: number; year: number; lease: number; sales: [string, string, number, number][] }): BlockLookup {
  const recent: Resale[] = spec.sales.flatMap(([flatType, flatModel, floorArea, n]) =>
    Array.from({ length: n }, () => ({ month: '2026-01', flatType, flatModel, storeyRange: '07 TO 09', floorArea, leaseStart: spec.lease, remainingLease: '', price: 1 }))
  );
  const seen = new Map<string, { flatType: string; flatModel: string; floorAreas: number[]; count: number }>();
  for (const s of recent) {
    const k = `${s.flatType}|${s.flatModel}`;
    const l = seen.get(k) ?? { flatType: s.flatType, flatModel: s.flatModel, floorAreas: [], count: 0 };
    l.count++;
    if (!l.floorAreas.includes(s.floorArea)) l.floorAreas.push(s.floorArea);
    seen.set(k, l);
  }
  const layouts = [...seen.values()].sort((a, b) => b.count - a.count);
  const hit: AddressHit = { blk: '1', road: 'ROAD', building: '', postal: '000001', lat: 1.3, lng: 103.8, address: '' };
  return {
    hit,
    block: { status: 'ok', data: { postal: '000001', blk: '1', lat: 1.3, lng: 103.8, footprint: spec.fp, neighbours: [] }, fetchedAt: 0 },
    facts: { status: 'ok', data: { blk: '1', street: 'ROAD', storeys: spec.storeys, yearCompleted: spec.year, dwellingUnits: 100, units: [], residential: true, source: SOURCE }, fetchedAt: 0 },
    resales: { status: 'ok', data: { blk: '1', street: 'ROAD', town: 'TOWN', total: recent.length, recent, sales: recent, layouts, leaseStart: spec.lease, source: SOURCE }, fetchedAt: 0 }
  };
}

/** The layout offered for one type in a block, through the same path the block stage takes. */
function offered(lookup: BlockLookup, flatType: string, library?: Template[]) {
  const option = flatOptions(lookup).find((o) => o.flatType === flatType)!;
  return layoutFor(option, lookup, library);
}

// Stand-ins for the older layouts drawn on other tracks, carrying the fields those layouts carry, so these tests
// read the same before and after they join the library.
const like = (id: string, flatType: string, areaSqm: number, rest: Partial<Template>): Template => {
  const t = templates.find((x) => x.flatType === flatType)!;
  return { ...t, id, plan: { ...t.plan, areaSqm }, blurb: id, ...rest };
};
const LIBRARY: Template[] = [
  ...templates,
  like('fixture-3room-improved-corridor', '3 ROOM', 65, { models: ['Improved'], area: [59, 70], lease: [1968, 1988], form: 'slab' }),
  like('fixture-3room-model-a-point', '3 ROOM', 69, { models: ['Model A'], area: [64, 70], lease: [2008, 2018], form: 'point' }),
  like('fixture-4room-new-generation', '4 ROOM', 94, { models: ['New Generation'], area: [91, 99], lease: [1975, 1990], form: 'slab' }),
  like('fixture-5room-improved', '5 ROOM', 120, { models: ['Improved'], area: [117, 128], lease: [1984, 1999], form: 'slab' })
];

describe('the layout offered for each listing in S/listings, from its block records', () => {
  // Footprints as the smallest rectangle round each real one, with its real plan area; heights, years and sales from
  // HDB's records (data.gov.sg), the sales as the resale dataset gives them for the listing's block.
  const BLOCKS: [string, string, BlockLookup, (t: Template) => boolean][] = [
    ['525B Pasir Ris St 51', '4 ROOM', block({ fp: footprint(41.7, 29.7, 835), storeys: 13, year: 2014, lease: 2015, sales: [['4 ROOM', 'Model A', 93, 6]] }), (t) => t.id === 'bto-4room-93'],
    ['55 Havelock Rd', '3 ROOM', block({ fp: footprint(33, 32.2, 583), storeys: 36, year: 2011, lease: 2013, sales: [['3 ROOM', 'Model A', 69, 6]] }), (t) => t.form === 'point' && t.models.includes('Model A')],
    [
      '225 Serangoon Ave 4',
      '4 ROOM',
      block({ fp: footprint(65.2, 64.2, 1732), storeys: 12, year: 1984, lease: 1985, sales: [['4 ROOM', 'New Generation', 94, 4], ['4 ROOM', 'New Generation', 96, 2]] }),
      (t) => t.models.includes('New Generation')
    ],
    [
      '19 Ghim Moh Rd',
      '3 ROOM',
      block({ fp: footprint(133, 23.9, 2075), storeys: 14, year: 1976, lease: 1977, sales: [['3 ROOM', 'Improved', 65, 5], ['3 ROOM', 'Improved', 76, 1]] }),
      (t) => t.models.includes('Improved') && t.form === 'slab'
    ],
    [
      '326 Sembawang Cres',
      '5 ROOM',
      block({ fp: footprint(68.8, 26.4, 886), storeys: 15, year: 1997, lease: 1999, sales: [['5 ROOM', 'Improved', 122, 3], ['5 ROOM', 'Improved', 121, 1], ['5 ROOM', 'Improved', 120, 1]] }),
      (t) => t.models.includes('Improved') && t.lease[1] < 2003
    ],
    [
      '87 Dawson Rd',
      '4 ROOM',
      block({ fp: footprint(48.2, 38.9, 917), storeys: 47, year: 2015, lease: 2016, sales: [['4 ROOM', 'Premium Apartment', 87, 3], ['4 ROOM', 'Premium Apartment', 83, 3]] }),
      (t) => t.id === 'point-4room-87'
    ],
    ['422B Northshore Dr', '4 ROOM', block({ fp: footprint(59.3, 56, 1638), storeys: 26, year: 2021, lease: 2021, sales: [['4 ROOM', 'Model A', 93, 6]] }), (t) => t.id === 'open-4room-93']
  ];
  for (const [where, type, lookup, right] of BLOCKS) {
    it(`offers ${where} the right layout for its ${type.toLowerCase()} flats, as a good match`, () => {
      const got = offered(lookup, type, LIBRARY);
      expect(got.missing).toBeNull();
      expect(right(got.candidate!.template), `${got.candidate?.template.id}: ${got.candidate?.reason}`).toBe(true);
      expect(got.candidate!.fit).toBe('good');
    });
  }

  it('says 254 Kim Keat Ave has no layout for its executive maisonettes, and offers no stand-in', () => {
    const kimKeat = block({ fp: footprint(89.3, 24.8, 1235), storeys: 13, year: 1988, lease: 1989, sales: [['EXECUTIVE', 'Maisonette', 146, 5], ['EXECUTIVE', 'Apartment', 146, 1]] });
    expect(offered(kimKeat, 'EXECUTIVE')).toEqual({ candidate: null, missing: 'A maisonette is on two floors joined by a stair inside it; drawing one needs a model of both floors.' });
  });

  it('says 418 Ang Mo Kio Ave 10 has no layout for its jumbo flats, and still offers its other types', () => {
    const amk = block({
      fp: footprint(111.1, 23.4, 1757),
      storeys: 14,
      year: 1978,
      lease: 1979,
      sales: [['3 ROOM', 'New Generation', 74, 15], ['3 ROOM', 'New Generation', 89, 2], ['EXECUTIVE', 'Adjoined flat', 176, 1], ['EXECUTIVE', 'Adjoined flat', 163, 1], ['4 ROOM', 'New Generation', 99, 1]]
    });
    expect(flatOptions(amk).map((o) => o.flatType)).toEqual(['3 ROOM', '4 ROOM', 'EXECUTIVE']);
    expect(offered(amk, 'EXECUTIVE').candidate).toBeNull();
    expect(offered(amk, 'EXECUTIVE').missing).toContain('two flats joined into one');
    // Its New Generation 3-rooms have no layout of their own model: the nearest is offered, saying what differs.
    const three = offered(amk, '3 ROOM', LIBRARY).candidate!;
    expect(three.fit).not.toBe('good');
    expect(three.reason).toMatch(/^Drawn for .*; this one is .*New Generation/);
  });
});

describe('the layout offered in the bundled block', () => {
  it('gives its 4-room and 3-room flats their BTO layouts, and says it has none for its 2-rooms', () => {
    const d = lookupDemo();
    expect(offered(d, '4 ROOM')).toMatchObject({ missing: null, candidate: { fit: 'good', template: { id: 'bto-4room-93' } } });
    expect(offered(d, '3 ROOM', LIBRARY)).toMatchObject({ missing: null, candidate: { fit: 'good', template: { id: 'bto-3room-68' } } });
    expect(offered(d, '2 ROOM').candidate).toBeNull();
    expect(offered(d, '2 ROOM').missing).toContain('a 2-room flat needs a layout of its own');
    // It is a long block, so the point-block 4-room does not stand in for its 87 m² flats.
    expect(blockForm(d.block.data.footprint, d.facts.data.storeys)).toBe('slab');
    expect(templateById('point-4room-87')).toBeDefined();
  });

  it('chooses on type, model and area alone when nothing is known of the block', () => {
    expect(layoutFor({ flatType: '4 ROOM', model: 'Model A', areaSqm: 93 }, null)).toMatchObject({ candidate: { template: { id: 'bto-4room-93' }, fit: 'close' } });
  });
});
