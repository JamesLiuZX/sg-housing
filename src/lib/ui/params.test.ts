import { describe, expect, it } from 'vitest';
import type { Facade } from '../data/types';
import { DEFAULT_MONTH, faceOf, packQuery, readParams, sideOf, unpackQuery, writeParams, type Params } from './params';

/** Everything a link can say, as readParams returns it for a link that says nothing. */
const NOTHING: Params = {
  skip: false,
  lens: null,
  minutes: null,
  month: null,
  facing: null,
  bare: false,
  wall: null,
  removed: [],
  walk: null,
  demo: false,
  postal: null,
  storey: null,
  side: null,
  along: null,
  face: null,
  type: null,
  layout: null,
  mirror: false
};

const read = (q: string) => readParams(q.startsWith('?') ? q : `?${q}`);

describe('reading a link', () => {
  it('reads the link the brief gives as its example', () => {
    expect(read('?postal=121440&storey=25&side=295&type=4&lens=sun&m=990')).toEqual({
      ...NOTHING,
      skip: true,
      lens: 'sun',
      minutes: 990,
      postal: '121440',
      storey: 25,
      side: 295,
      type: '4 ROOM'
    });
  });

  it('reads nothing from an empty address', () => {
    expect(read('')).toEqual(NOTHING);
  });

  it('keeps every older link working', () => {
    // Milestone 1: the typical flat, straight onto the model.
    expect(read('skip=1&lens=sun&m=990&month=5&facing=295&bare=1&wall=p-beds&walk=living')).toMatchObject({
      skip: true,
      lens: 'rules',
      minutes: 990,
      month: 5,
      facing: 295,
      bare: true,
      wall: 'p-beds',
      walk: 'living'
    });
    // Milestone 2: a place, which opens on the block.
    expect(read('demo=1')).toMatchObject({ demo: true, skip: false });
    expect(read('postal=121440&storey=25&side=295&type=4&mirror=1')).toMatchObject({
      postal: '121440',
      storey: 25,
      side: 295,
      type: '4 ROOM',
      mirror: true,
      skip: false
    });
    expect(read('walk=1').walk).toBe('1');
  });

  it('reads a flat type however a person might write it', () => {
    for (const t of ['4', '4-room', '4 room', '4ROOM', '4_ROOM', ' 4 ']) expect(read(`type=${encodeURIComponent(t)}`).type).toBe('4 ROOM');
    for (const t of ['e', 'E', 'exec', 'executive']) expect(read(`type=${t}`).type).toBe('EXECUTIVE');
    expect(read('type=m').type).toBe('MULTI-GENERATION');
    expect(read('type=multi-generation').type).toBe('MULTI-GENERATION');
  });

  it('reads a postal code as an envelope writes it, and one that lost its leading zero', () => {
    expect(read('postal=S121440').postal).toBe('121440');
    expect(read('postal=s121440').postal).toBe('121440');
    expect(read('postal=18934').postal).toBe('018934');
  });

  it('reads where along the side the flat is, and which side', () => {
    expect(read('side=295&at=40').along).toBe(0.4);
    expect(read('side=295&at=0').along).toBe(0);
    expect(read('side=295&at=100').along).toBe(1);
    expect(read('side=295&face=2').face).toBe(2);
    expect(read('side=360').side).toBe(0);
  });

  it('takes a wall or a walk as a link to the finished model', () => {
    expect(read('wall=w12')).toMatchObject({ skip: true, lens: 'rules', wall: 'w12' });
    expect(read('walk=mbr')).toMatchObject({ skip: true, walk: 'mbr', lens: null });
    expect(read('lens=space').skip).toBe(true);
  });

  it('reads the walls taken down in order, once each', () => {
    expect(read('removed=p-kit,p-beds,p-kit').removed).toEqual(['p-kit', 'p-beds']);
    const many = Array.from({ length: 80 }, (_, i) => `w${i}`).join(',');
    expect(read(`removed=${many}`).removed).toHaveLength(64);
  });
});

describe('a link from anywhere is read safely', () => {
  it('drops what does not read cleanly, rather than guessing', () => {
    const p = read(
      'lens=evil&m=abc&month=12&facing=1e3&storey=0&side=-5&at=101&face=-1&type=9&postal=1234567&wall=%3Cscript%3E&walk=..%2Fx&layout=a%20b&bare=yes&mirror=true&demo=0&skip=2'
    );
    expect(p).toEqual(NOTHING);
  });

  it('keeps numbers in their ranges', () => {
    expect(read('m=1441').minutes).toBeNull();
    expect(read('m=-1').minutes).toBeNull();
    expect(read('m=1440').minutes).toBe(1440);
    expect(read('m=990.4').minutes).toBe(990);
    expect(read('m=%20990%20').minutes).toBe(990);
    expect(read('m=Infinity').minutes).toBeNull();
    expect(read('m=0x10').minutes).toBeNull();
    expect(read('storey=61').storey).toBeNull();
    expect(read('storey=60').storey).toBe(60);
    expect(read('month=-1').month).toBeNull();
    expect(read('facing=360').facing).toBeNull();
  });

  it('takes only ids of the plan format: letters, digits, - and _', () => {
    expect(read('wall=p-beds_2').wall).toBe('p-beds_2');
    expect(read('wall=-x').wall).toBeNull();
    expect(read(`wall=${'w'.repeat(49)}`).wall).toBeNull();
    expect(read('walk=living%20room').walk).toBeNull();
    expect(read('removed=a,,b%3E,c').removed).toEqual(['a', 'c']);
  });

  it('reads a repeated name by its first value, as URLSearchParams does', () => {
    expect(read('storey=12&storey=40').storey).toBe(12);
  });
});

describe('writing a link', () => {
  it('writes the example back as the brief gives it, in a fixed order', () => {
    expect(writeParams({ postal: '121440', storey: 25, side: 295, type: '4 ROOM', lens: 'sun', minutes: 990 })).toBe(
      'postal=121440&storey=25&side=295&type=4&lens=sun&m=990'
    );
    // Whatever order the parts come in.
    expect(writeParams({ minutes: 990, lens: 'sun', type: '4 ROOM', side: 295, storey: 25, postal: '121440' })).toBe(
      'postal=121440&storey=25&side=295&type=4&lens=sun&m=990'
    );
  });

  it('leaves out every default, so the shortest link is the bare address', () => {
    expect(writeParams({})).toBe('');
    expect(writeParams({ month: DEFAULT_MONTH, bare: false, mirror: false, removed: [], wall: null, skip: false })).toBe('');
    // Halfway along is where a flat sits when the link does not say.
    expect(writeParams({ side: 90, along: 0.5 })).toBe('side=90');
    // A lens already lands on the model.
    expect(writeParams({ skip: true, lens: 'space' })).toBe('lens=space');
    expect(writeParams({ skip: true })).toBe('skip=1');
  });

  it('rounds as a link rounds: whole degrees, whole minutes, along to a per cent', () => {
    expect(writeParams({ side: 327.6, along: 0.333, minutes: 990.49 })).toBe('side=328&at=33&m=990');
    expect(writeParams({ side: 359.7 })).toBe('side=0');
    expect(writeParams({ side: -10 })).toBe('side=350');
    expect(writeParams({ side: 90, along: 7 })).toBe('side=90&at=100');
    expect(writeParams({ minutes: 2000 })).toBe('m=1440');
  });

  it('names the side among others only with a side', () => {
    expect(writeParams({ face: 2 })).toBe('');
    expect(writeParams({ side: 90, face: 2 })).toBe('side=90&face=2');
    expect(writeParams({ side: 90, face: -1 })).toBe('side=90');
  });

  it('writes flat types short', () => {
    expect(writeParams({ type: '3 ROOM' })).toBe('type=3');
    expect(writeParams({ type: 'EXECUTIVE' })).toBe('type=e');
    expect(writeParams({ type: 'MULTI-GENERATION' })).toBe('type=m');
    expect(writeParams({ type: 'STUDIO' })).toBe('');
  });

  it('turns only the typical flat: a flat on a real block faces the way its side does', () => {
    expect(writeParams({ facing: 295 })).toBe('facing=295');
    expect(writeParams({ postal: '121440', facing: 295 })).toBe('postal=121440');
    expect(writeParams({ demo: true, facing: 295 })).toBe('demo=1');
  });

  it('names the demo by its postal code once it has one', () => {
    expect(writeParams({ demo: true })).toBe('demo=1');
    expect(writeParams({ demo: true, postal: '121440' })).toBe('postal=121440');
  });

  it('writes the walls taken down with plain commas, and drops what is not an id', () => {
    expect(writeParams({ lens: 'rules', removed: ['p-kit', 'p-beds', 'p-kit', 'no good'] })).toBe('lens=rules&removed=p-kit,p-beds');
  });

  it('never writes anything a reader would refuse', () => {
    expect(writeParams({ wall: '<b>', walk: '../x', layout: 'a b', postal: '12' })).toBe('');
  });
});

describe('both ways', () => {
  /** Links as the app writes them, from the poster to a wall in the Rules lens. */
  const views: Partial<Params>[] = [
    {},
    { lens: 'space', minutes: 990, facing: 295 },
    { lens: 'sun', minutes: 1015, month: 11, facing: 40, bare: true },
    { lens: 'rules', minutes: 990, wall: 'p-beds', removed: ['p-kit', 'p-store'] },
    { lens: 'space', minutes: 600, walk: 'living' },
    { lens: 'space', minutes: 600, walk: '1' },
    { postal: '121440', storey: 25, minutes: 1035 },
    { postal: '121440', storey: 25, side: 328, along: 0.4, face: 3, type: '3 ROOM', layout: 'bto-3room-68', mirror: true, minutes: 1035, month: 0 },
    { postal: '121440', storey: 25, side: 328, type: '4 ROOM', layout: 'bto-4room-93', lens: 'sun', minutes: 990, month: 8 },
    { postal: '018934', storey: 2, side: 0, along: 0, type: 'EXECUTIVE', lens: 'rules', minutes: 420, wall: 'w-3', bare: true }
  ];

  for (const view of views) {
    const q = writeParams(view);
    it(`reads back what it wrote: ${q || '(the bare address)'}`, () => {
      const back = read(q);
      // Everything given comes back as given; a lens, wall or walk also makes it a link to the model.
      const want: Params = { ...NOTHING, ...view, skip: !!(view.lens || view.wall || view.walk) };
      if (view.month === DEFAULT_MONTH) want.month = null;
      expect(back).toEqual({ ...want, removed: view.removed ?? [] });
      // And writing what was read gives the same link: one view, one link.
      expect(writeParams(back)).toBe(q);
    });
  }

  it('stays short: the demo flat in the Sun lens is under 100 characters', () => {
    const q = writeParams(views[8]);
    expect(q).toBe('postal=121440&storey=25&side=328&type=4&layout=bto-4room-93&lens=sun&m=990&month=8');
    expect(q.length).toBeLessThan(100);
  });
});

describe('the side a link names', () => {
  const side = (bearing: number, x: number): Facade => ({ part: 0, ring: 0, a: [x, 0], b: [x + 10, 0], mid: [x + 5, 0], length: 10, bearing });
  // An L block: two arms whose fronts face the same way to within half a degree, and an end.
  const sides = [side(90.3, 0), side(180, 20), side(89.8, 40), side(270, 60)];

  it('is the side facing that way, or the one the link names when two do', () => {
    expect(sideOf(sides, 90)).toBe(sides[2]);
    expect(sideOf(sides, 90, 0)).toBe(sides[0]);
    expect(sideOf(sides, 90, 2)).toBe(sides[2]);
    expect(sideOf(sides, 180, 0)).toBe(sides[1]);
  });

  it('ignores a named side that no longer faces that way, or is not there', () => {
    expect(sideOf(sides, 270, 0)).toBe(sides[3]);
    expect(sideOf(sides, 90, 9)).toBe(sides[2]);
    expect(sideOf([], 90, 0)).toBeNull();
  });

  it('is named only when the bearing alone would find another', () => {
    expect(faceOf(sides, sides[0])).toBe(0);
    expect(faceOf(sides, sides[2])).toBeNull();
    expect(faceOf(sides, sides[1])).toBeNull();
    expect(faceOf(sides, side(90, 99))).toBeNull();
  });

  it('is found in a list worked out afresh: the engine and the session each have their own copy', () => {
    const copies = sides.map((s) => ({ ...s, a: [...s.a] as [number, number], b: [...s.b] as [number, number] }));
    expect(faceOf(copies, sides[0])).toBe(0);
    expect(faceOf(copies, sides[2])).toBeNull();
  });

  it('comes back from its own link for every side', () => {
    for (const s of sides) {
      const p = read(writeParams({ side: s.bearing, face: faceOf(sides, s) }));
      expect(sideOf(sides, p.side!, p.face)).toBe(s);
    }
  });
});

describe("Telegram's start parameter", () => {
  it('packs a query into what startapp takes, and back', () => {
    const q = 'postal=121440&storey=25&side=328&type=4&layout=bto-4room-93&lens=sun&m=990&removed=p-kit,p-beds';
    const packed = packQuery(q)!;
    expect(packed).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(unpackQuery(packed)).toBe(q);
    expect(packQuery(`?${q}`)).toBe(packed);
  });

  it('refuses a query too long to fit, and anything that is not a packed query', () => {
    expect(packQuery(`removed=${'w'.repeat(400)}`)).toBeNull();
    expect(unpackQuery('not base64!')).toBeNull();
    expect(unpackQuery('')).toBeNull();
    expect(unpackQuery(packQuery('a=<b>')!)).toBeNull();
    expect(unpackQuery(btoa('\xff\xfe').replace(/=+$/, ''))).toBeNull();
  });

  it('opens the flat a Mini App link carries', () => {
    const q = 'postal=121440&storey=25&side=328&type=3&lens=sun&m=990';
    expect(read(`tgWebAppStartParam=${packQuery(q)}`)).toEqual(read(q));
    // A start parameter that is not ours leaves the rest of the address to be read.
    expect(read('tgWebAppStartParam=hello&storey=7').storey).toBe(7);
  });
});
