import { describe, expect, it } from 'vitest';
import type { Resale, ResaleSummary } from '../data';
import {
  askingSentence,
  axisMoney,
  dollars,
  niceTicks,
  lastMonths,
  leaseEndWords,
  leaseKnown,
  leaseMonths,
  leaseOf,
  monthIndex,
  monthLong,
  onStorey,
  parsePrice,
  perSqm,
  rangeWords,
  sameSize,
  soldBands,
  spread,
  typeSales,
  usualArea,
  yearsMonths
} from './sales';

const sale = (month: string, flatType: string, storeyRange: string, price: number, extra: Partial<Resale> = {}): Resale => ({
  month,
  flatType,
  flatModel: 'Model A',
  storeyRange,
  floorArea: flatType === '3 ROOM' ? 69 : 87,
  leaseStart: 2018,
  remainingLease: '',
  price,
  ...extra
});

/** Some of 440A Clementi Ave 3's records, newest first, as data.gov.sg had them on 28 Nov 2026. */
const SALES: Resale[] = [
  sale('2026-09', '3 ROOM', '25 TO 27', 890000, { remainingLease: '90 years 11 months' }),
  sale('2025-10', '4 ROOM', '28 TO 30', 1100000, { remainingLease: '91 years 10 months' }),
  sale('2025-08', '4 ROOM', '07 TO 09', 1000000),
  sale('2024-10', '3 ROOM', '22 TO 24', 840000),
  sale('2024-08', '3 ROOM', '10 TO 12', 780188),
  sale('2024-02', '3 ROOM', '16 TO 18', 738000),
  sale('2024-02', '3 ROOM', '28 TO 30', 820000)
];
const SUMMARY = { recent: SALES, sales: SALES, leaseStart: 2018 } as unknown as ResaleSummary;
const NOV_2026 = { year: 2026, month: 11 };

describe('the sales of a flat type', () => {
  it('keeps one type, newest first, or every sale when no type is asked', () => {
    expect(typeSales(SUMMARY, '4 ROOM').map((s) => s.month)).toEqual(['2025-10', '2025-08']);
    expect(typeSales(SUMMARY, null)).toHaveLength(7);
    expect(typeSales(null, '3 ROOM')).toEqual([]);
  });

  it('reads the storeys HDB publishes as a range, and says it as unit numbers do', () => {
    expect(onStorey(SALES[0], 25)).toBe(true);
    expect(onStorey(SALES[0], 27)).toBe(true);
    expect(onStorey(SALES[0], 28)).toBe(false);
    expect(rangeWords(SALES[2])).toBe('#07 to #09');
    expect(soldBands(typeSales(SUMMARY, '3 ROOM'))).toEqual([
      [10, 12],
      [16, 18],
      [22, 24],
      [25, 27],
      [28, 30]
    ]);
  });

  it('gives the price per square metre of floor area, and nothing where the area is not recorded', () => {
    expect(perSqm(SALES[0])).toBe(12899);
    expect(perSqm({ ...SALES[0], floorArea: 0 })).toBeNull();
  });
});

describe('the last 24 months', () => {
  it('takes the months up to and including this one', () => {
    const last = lastMonths(SALES, 24, NOV_2026);
    expect(last.map((s) => s.month)).toEqual(['2026-09', '2025-10', '2025-08']);
    // December 2024 is the first of the 24 months to November 2026.
    expect(lastMonths([sale('2024-12', '3 ROOM', '01 TO 03', 1), sale('2024-11', '3 ROOM', '01 TO 03', 1)], 24, NOV_2026)).toHaveLength(1);
  });

  it('has a low, a high and a middle, the middle of an even count being the mean of the middle two', () => {
    expect(spread(typeSales(SUMMARY, '3 ROOM'))).toEqual({ count: 5, low: 738000, high: 890000, median: 820000 });
    expect(spread(typeSales(SUMMARY, '4 ROOM'))).toEqual({ count: 2, low: 1000000, high: 1100000, median: 1050000 });
    expect(spread([])).toBeNull();
  });
});

describe('an asking price against the record', () => {
  const three = typeSales(SUMMARY, '3 ROOM');

  it('is set against the last sale of the same size on the chosen storeys, in one sentence that names it', () => {
    expect(askingSentence(910000, three, 26, '3 ROOM')).toBe('S$910,000 is S$20,000 above the last sale of a 3-room flat of 69 m² on these storeys, in September 2026.');
    expect(askingSentence(760188, three, 11, '3 ROOM')).toBe('S$760,188 is S$20,000 below the last sale of a 3-room flat of 69 m² on these storeys, in August 2024.');
    expect(askingSentence(840000, three, 23, '3 ROOM')).toBe('S$840,000 is the same as the last sale of a 3-room flat of 69 m² on these storeys, in October 2024.');
  });

  it("falls back to the type's last sale of that size anywhere in the block, and names its storeys", () => {
    expect(askingSentence(900000, three, 5, '3 ROOM')).toBe('S$900,000 is S$10,000 above the last sale of a 3-room flat of 69 m² in this block, on #25 to #27, in September 2026.');
  });

  it('compares like with like: never with a sale of another size on the same storeys', () => {
    // Two sizes of 3-room flat on one block's storeys, the larger sold last.
    const two = [
      sale('2026-09', '3 ROOM', '25 TO 27', 520000, { floorArea: 73 }),
      sale('2026-05', '3 ROOM', '25 TO 27', 420000, { floorArea: 60 }),
      sale('2025-11', '3 ROOM', '04 TO 06', 400000, { floorArea: 60 })
    ];
    // Against the latest sale on the storeys it would read S$70,000 below; like with like it is above.
    expect(askingSentence(450000, two, 26, '3 ROOM', 60)).toBe('S$450,000 is S$30,000 above the last sale of a 3-room flat of 60 m² on these storeys, in May 2026.');
    expect(askingSentence(450000, two, 26, '3 ROOM', 73)).toBe('S$450,000 is S$70,000 below the last sale of a 3-room flat of 73 m² on these storeys, in September 2026.');
    // With no size given, the size this type was most often sold at.
    expect(usualArea(two)).toBe(60);
    expect(askingSentence(450000, two, 26, '3 ROOM')).toContain('of 60 m²');
    // A size the block has never sold says so rather than compare with another.
    expect(askingSentence(450000, two, 26, '3 ROOM', 90)).toBe(
      'No 3-room flat of about 90 m² in this block has a resale on record since January 2017, so there is no sale like it to set S$450,000 against.'
    );
  });

  it('takes flats a metre or two apart as one size, and a model apart as two', () => {
    expect(sameSize(67, 69)).toBe(true);
    expect(sameSize(67, 70)).toBe(true);
    expect(sameSize(60, 67)).toBe(false);
    expect(sameSize(120, 124)).toBe(true);
    expect(sameSize(120, 126)).toBe(false);
    expect(sameSize(0, 0)).toBe(false);
    expect(usualArea([])).toBeNull();
  });

  it('says plainly when there is nothing to compare with', () => {
    expect(askingSentence(500000, [], 5, '2 ROOM')).toBe(
      'No 2-room flat in this block has a resale on record since January 2017, so there is no sale to set S$500,000 against.'
    );
  });

  it('never judges: no deal, no value, no advice', () => {
    for (const a of [100000, 840000, 2000000]) expect(askingSentence(a, three, 23, '3 ROOM')).not.toMatch(/deal|value|cheap|expensive|fair|should|good|bad/i);
  });
});

describe('a price as typed', () => {
  it('reads dollars, commas, S$, k and m', () => {
    expect(parsePrice('448000')).toBe(448000);
    expect(parsePrice('448,000')).toBe(448000);
    expect(parsePrice(' S$448,000 ')).toBe(448000);
    expect(parsePrice('$448k')).toBe(448000);
    expect(parsePrice('1.18m')).toBe(1180000);
    expect(parsePrice('1,188,888')).toBe(1188888);
  });

  it('turns away what is not a price rather than guess', () => {
    for (const t of ['', 'abc', '448', '4.4.8', '-448000', '448000 sqm', '1e9']) expect(parsePrice(t), t).toBeNull();
  });

  it('writes prices as they are written here', () => {
    expect(dollars(1188888)).toBe('S$1,188,888');
    expect(dollars(-20000)).toBe('S$20,000');
  });
});

describe('the lease', () => {
  it('ends where the remaining lease HDB recorded at the latest sale says, and counts what is left to the month', () => {
    const lease = leaseOf(SUMMARY, NOV_2026)!;
    expect(lease.start).toBe(2018);
    // September 2026 plus 90 years 11 months.
    expect(lease.end).toEqual({ year: 2117, month: 8 });
    expect(lease.left).toBe(90 * 12 + 9);
    expect(yearsMonths(lease.left)).toBe('90 years 9 months');
    expect(lease.from?.month).toBe('2026-09');
  });

  it('falls back to 99 years from the year it began when no sale carries a remaining lease', () => {
    const bare = { recent: [SALES[2]], sales: [SALES[2]], leaseStart: 2018 } as unknown as ResaleSummary;
    expect(leaseOf(bare, NOV_2026)).toMatchObject({ start: 2018, end: null, endYear: 2117, left: 91 * 12 });
  });

  it('says nothing for a block whose records do not give it', () => {
    expect(leaseOf(null, NOV_2026)).toBeNull();
    expect(leaseOf({ recent: [], sales: [], leaseStart: null } as unknown as ResaleSummary, NOV_2026)).toBeNull();
    expect(leaseOf({ start: 0, end: null }, NOV_2026)).toBeNull();
  });

  it('counts a lease kept with a shortlisted flat exactly as it counts the record, on any later day', () => {
    const fresh = leaseOf(SUMMARY, NOV_2026)!;
    const kept = leaseKnown(fresh)!;
    expect(kept).toEqual({ start: 2018, end: '2117-08' });
    expect(leaseOf(kept, NOV_2026)).toMatchObject({ start: 2018, end: fresh.end, endYear: 2117, left: fresh.left });
    // A year on, a year less.
    expect(leaseOf(kept, { year: 2027, month: 11 })!.left).toBe(fresh.left - 12);
    // A 1976 lease known only by its year: 99 years from it.
    expect(leaseOf({ start: 1976, end: null }, NOV_2026)).toMatchObject({ end: null, endYear: 2075, left: 49 * 12 });
    expect(leaseKnown(null)).toBeNull();
  });

  it('says when it ends, to the month where the record gives it', () => {
    expect(leaseEndWords(leaseOf(SUMMARY, NOV_2026)!)).toBe('August 2117');
    expect(leaseEndWords(leaseOf({ start: 1976, end: null }, NOV_2026)!)).toBe('2075');
  });

  it('reads the ways the remaining lease is written', () => {
    expect(leaseMonths('90 years 11 months')).toBe(1091);
    expect(leaseMonths('61 years 01 month')).toBe(733);
    expect(leaseMonths('61 years')).toBe(732);
    expect(leaseMonths('70')).toBe(840);
    expect(leaseMonths('')).toBeNull();
    expect(yearsMonths(1)).toBe('1 month');
    expect(yearsMonths(12)).toBe('1 year');
  });
});

describe('the price axis', () => {
  it('steps by clean amounts and spans the prices', () => {
    expect(niceTicks(738000, 890000)).toEqual([700000, 800000, 900000]);
    expect(niceTicks(738000, 890000, 6)).toEqual([700000, 750000, 800000, 850000, 900000]);
    expect(niceTicks(380000, 1188888, 4)).toEqual([250000, 500000, 750000, 1000000, 1250000]);
    const t = niceTicks(412000, 468000, 3);
    expect(t[0]).toBeLessThanOrEqual(412000);
    expect(t[t.length - 1]).toBeGreaterThanOrEqual(468000);
    // One sale: still an axis, round its price.
    expect(niceTicks(450000, 450000).length).toBe(2);
  });

  it('writes the whole axis one way', () => {
    expect(axisMoney([700000, 800000, 900000])).toEqual(['S$700k', 'S$800k', 'S$900k']);
    expect(axisMoney([750000, 1000000, 1250000])).toEqual(['S$0.75M', 'S$1.0M', 'S$1.25M']);
  });
});

describe('months', () => {
  it('count and read as months do', () => {
    expect(monthIndex('2026-09') - monthIndex('2025-09')).toBe(12);
    expect(monthIndex({ year: 2026, month: 9 })).toBe(monthIndex('2026-09'));
    expect(Number.isNaN(monthIndex('Sep 2026'))).toBe(true);
    expect(monthLong('2026-03')).toBe('March 2026');
    expect(monthLong({ year: 2117, month: 8 })).toBe('August 2117');
  });
});
