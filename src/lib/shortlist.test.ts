import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { lookupDemo } from './data/demo';
import type { DaySun } from './sg/shade';
import { afternoonOf, arrivalOf, flatKey, readStore, savedLease, savedOf, setShortlistStorage, shortlist, type StorageLike } from './shortlist.svelte';
import { readParams } from './ui/params';
import { leaseOf } from './ui/sales';
import { Session } from './ui/session.svelte';

/** The bundled block's flat on its north-north-west side, as in the link tests. */
function demoFlat(storey = 25, type?: string): Session {
  const s = new Session({ minutes: 990, month: 5 });
  s.arrive(lookupDemo(), { storey, type });
  s.chooseSide(s.sides.find((f) => Math.round(f.bearing) === 328)!, 0.5);
  s.stage = 'explore';
  return s;
}

function memory(): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v), removeItem: (k) => void data.delete(k) };
}

let store: ReturnType<typeof memory>;
beforeEach(() => {
  store = memory();
  setShortlistStorage(store);
  shortlist.load();
});
afterEach(() => setShortlistStorage(undefined));

describe('the flat, named as a link names it', () => {
  it('is the place and the flat, nothing of the view', () => {
    const s = demoFlat();
    const key = flatKey(s)!;
    const p = readParams(`?${key}`);
    expect(p).toMatchObject({ postal: '121440', storey: 25, side: 328, type: s.option!.flatType, layout: s.candidate!.template.id, mirror: false });
    expect(key).not.toMatch(/lens|m=|month|walk|wall/);
    s.lens = 'sun';
    s.scrub(600);
    expect(flatKey(s)).toBe(key);
  });

  it('changes with the storey, the side, the type and the mirror', () => {
    const s = demoFlat();
    const keys = new Set([flatKey(s)]);
    s.setStorey(12);
    keys.add(flatKey(s));
    s.setMirrored(true);
    keys.add(flatKey(s));
    s.chooseSide(s.sides.find((f) => Math.round(f.bearing) !== 328)!, 0.5);
    keys.add(flatKey(s));
    expect(keys.size).toBe(4);
  });

  it('is nothing for a flat with no side chosen yet', () => {
    const s = new Session();
    s.arrive(lookupDemo(), {});
    expect(flatKey(s)).toBeNull();
  });

  it('names the typical flat by the way it is turned', () => {
    expect(flatKey(new Session({ bearing: 40 }))).toBe('facing=40');
  });
});

describe('saving', () => {
  it('saves the flat on screen and takes it off again', () => {
    const s = demoFlat();
    expect(shortlist.has(s)).toBe(false);
    shortlist.toggle(s);
    expect(shortlist.has(s)).toBe(true);
    expect(shortlist.list).toHaveLength(1);
    shortlist.toggle(s);
    expect(shortlist.has(s)).toBe(false);
    expect(shortlist.list).toHaveLength(0);
  });

  it('keeps the list on the device, newest first, and reads it back', () => {
    shortlist.toggle(demoFlat(25));
    shortlist.toggle(demoFlat(10));
    expect(JSON.parse(store.data.get('blk:shortlist')!).v).toBe(1);
    shortlist.load();
    expect(shortlist.list.map((x) => x.storey)).toEqual([10, 25]);
  });

  it('never breaks when the store refuses or is missing', () => {
    const refusing: StorageLike = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('full');
      },
      removeItem: () => {}
    };
    for (const st of [refusing, null]) {
      setShortlistStorage(st);
      shortlist.load();
      const s = demoFlat();
      shortlist.toggle(s);
      expect(shortlist.has(s)).toBe(true);
      shortlist.toggle(s);
      expect(shortlist.has(s)).toBe(false);
    }
  });

  it('ignores a store it cannot read', () => {
    for (const raw of [null, '', 'not json', '{"v":2,"list":[]}', '{"v":1,"list":[{"key":1}]}', '[]']) {
      expect(readStore(raw)).toEqual({ list: [], last: null });
    }
  });

  it('drops a record whose nested parts are damaged, and keeps the good ones', () => {
    const good = savedOf(demoFlat(), { now: 1 })!;
    // The record that once blanked the page: a place with no street and no position.
    const noRoad = { key: 'postal=121440&storey=25', savedAt: 1, seenAt: 1, flatType: '4 ROOM', area: 93, facing: { deg: 1, point: 'N' }, place: { postal: '121440', blk: '440A' } };
    const bad = [
      noRoad,
      { ...good, key: 'a', facing: {} },
      { ...good, key: 'b', sun: { months: 'all', most: 1, month: 5 } },
      { ...good, key: 'c', lastSale: { price: '900000', month: '2026-09', storeys: '25 TO 27' } },
      { ...good, key: 'd', lease: { start: 2018, end: 2117 } },
      { ...good, key: 'e', view: { m: 30 } },
      { ...good, key: 'f', storey: '25' }
    ];
    const read = readStore(JSON.stringify({ v: 1, list: [...bad, good], last: noRoad }));
    expect(read.list.map((x) => x.key)).toEqual([good.key]);
    expect(read.last).toBeNull();
    // A record saved before the lease and the view were kept still reads.
    const { lease: _l, view: _v, ...older } = good;
    expect(readStore(JSON.stringify({ v: 1, list: [older], last: older })).list).toHaveLength(1);
  });

  it('drops a sun worked out before the corridor above was counted, to be worked out again, and keeps the rest of the record', () => {
    const good = savedOf(demoFlat(), { now: 1 })!;
    expect(good.sun?.edition).toBe(2);
    // As a flat saved before the corridor above was counted has it: the same figure with no edition.
    const { edition: _e, ...before } = good.sun!;
    const old = { ...good, sun: { ...before, months: [9, 10, 11], most: 90, month: 11 } };
    const read = readStore(JSON.stringify({ v: 1, list: [old, good], last: old }));
    expect(read.list.map((x) => x.sun)).toEqual([null, good.sun]);
    expect(read.last?.sun).toBeNull();
    expect({ ...read.list[0], sun: old.sun }).toEqual(old);
    // Looked at again, the flat's sun is worked out afresh.
    shortlist.list = read.list;
    const s = demoFlat();
    shortlist.refresh(s, old.key);
    expect(shortlist.list[0].sun).toEqual(good.sun);
  });
});

describe('what a saved flat keeps', () => {
  it('keeps the address, the flat, the price and the block’s records', () => {
    const s = demoFlat();
    s.asking = 905000;
    const saved = savedOf(s, { now: 1 })!;
    const demo = lookupDemo();
    const sales = demo.resales.data.recent.filter((r) => r.flatType === saved.flatType);
    expect(saved.place).toMatchObject({ postal: '121440', blk: '440A', road: demo.hit.road });
    expect(saved).toMatchObject({ storey: 25, asking: 905000, savedAt: 1, seenAt: 1, mirrored: false });
    expect(saved.lastSale).toEqual(sales[0] ? { price: sales[0].price, month: sales[0].month, storeys: sales[0].storeyRange, area: sales[0].floorArea } : null);
    expect(saved.leaseStart).toBe(demo.resales.data.leaseStart);
    expect(saved.completed).toBe(demo.facts.data.yearCompleted);
    expect(saved.facing).toEqual({ deg: s.facing.deg, point: s.facing.point });
    expect(saved.sun?.placed).toBe(true);
  });

  it('keeps the type’s last sale even when it is older than the block’s newest 30', () => {
    const s = demoFlat();
    const r = s.resales!;
    const other = s.option!.flatType === '4 ROOM' ? '3 ROOM' : '4 ROOM';
    const newer = Array.from({ length: 30 }, () => ({ ...r.sales[0], flatType: other, month: '2026-10' }));
    const old = { ...r.sales[0], flatType: s.option!.flatType, month: '2022-04', storeyRange: '10 TO 12', price: 610000, floorArea: 68 };
    const sales = [...newer, old];
    s.place = { ...s.place!, resales: { status: 'ok', data: { ...r, total: sales.length, sales, recent: sales.slice(0, 30) }, fetchedAt: 1 } };
    expect(savedOf(s, { now: 1 })!.lastSale).toEqual({ price: 610000, month: '2022-04', storeys: '10 TO 12', area: 68 });
  });

  it('works out the living room’s afternoon sun from the session’s year', () => {
    const s = demoFlat();
    const saved = savedOf(s)!;
    const living = s.plan.rooms.find((r) => /living/i.test(r.name))!.id;
    expect(saved.sun).toEqual(afternoonOf(s.year, living, true));
  });

  it('opens again as the same flat', () => {
    const s = demoFlat(18);
    s.setMirrored(true);
    s.asking = 880000;
    const saved = savedOf(s)!;
    const again = arrivalOf(saved)!;
    expect(again.hit.postal).toBe('121440');
    const t = new Session();
    t.arrive(lookupDemo(), again.want);
    t.stage = 'explore';
    expect(flatKey(t)).toBe(saved.key);
    expect(t.asking).toBe(880000);
  });

  it('has no way back to the typical flat by address', () => {
    expect(arrivalOf(savedOf(new Session({ bearing: 40 }))!)).toBeNull();
  });
});

describe('the last flat looked at', () => {
  it('is the flat on screen on a real block, kept on the device', () => {
    const s = demoFlat();
    shortlist.seen(s);
    expect(shortlist.last?.key).toBe(flatKey(s));
    shortlist.load();
    expect(shortlist.last?.storey).toBe(25);
  });

  it('is not the typical flat, nor a flat between stages', () => {
    shortlist.seen(Object.assign(new Session(), { stage: 'explore' as const }));
    const s = demoFlat();
    s.stage = 'entering';
    shortlist.seen(s);
    expect(shortlist.last).toBeNull();
  });

  it('brings a saved flat up to date when it is looked at again', () => {
    const s = demoFlat();
    shortlist.toggle(s);
    s.asking = 999000;
    shortlist.refresh(s, flatKey(s)!);
    expect(shortlist.list[0].asking).toBe(999000);
  });
});

describe('the lease and the sun, worked out', () => {
  it('counts the lease left the way the Sales sheet does, to the month the records give', () => {
    const s = demoFlat();
    const saved = savedOf(s, { now: Date.parse('2026-11-28') })!;
    const nov = { year: 2026, month: 11 };
    // The same figure the Sales sheet shows for the block, from the same function.
    expect(savedLease(saved, nov)).toEqual({ ...leaseOf(s.resales, nov)!, from: null });
    expect(saved.lease?.end).toMatch(/^\d{4}-\d{2}$/);
    // A flat saved before the end month was kept counts 99 years from the year the lease began.
    expect(savedLease({ leaseStart: 2015 }, nov)!.left).toBe(88 * 12);
    expect(savedLease({ leaseStart: 1979, lease: undefined }, nov)!.left).toBe(52 * 12);
    expect(savedLease({ leaseStart: 1900 }, nov)!.left).toBe(0);
    expect(savedLease({ leaseStart: null }, nov)).toBeNull();
  });

  it('counts only direct sun after 1 pm, month by month', () => {
    const day = (month: number, spans: [number, number][]): DaySun =>
      ({ date: { year: 2026, month, day: 21 }, step: 5, rooms: [{ room: 'living', spans, reach: 2000, shaded: [], minutes: 0, lost: 0, guess: month === 6 }], sun: [], shade: [], peak: null, calm: null }) as DaySun;
    const year = Array.from({ length: 12 }, (_, m) => day(m, m >= 3 && m <= 7 ? [[8 * 60, 9 * 60], [15 * 60, 15 * 60 + 20 * (m - 2)]] : [[8 * 60, 10 * 60]]));
    expect(afternoonOf(year, 'living', true)).toEqual({ months: [3, 4, 5, 6, 7], most: 100, month: 7, placed: true, guess: true, edition: 2 });
    expect(afternoonOf(year, 'bedroom', true)).toBeNull();
    expect(afternoonOf(year, null, true)).toBeNull();
  });
});
