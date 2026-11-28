import { describe, expect, it } from 'vitest';
import {
  AGE_RANGE,
  checked,
  COVER_AGE,
  CPF_LEAST_YEARS,
  coverOf,
  firstResales,
  kmWords,
  monthsTo,
  MOP_LONG_YEARS,
  MOP_YEARS,
  PHG_AMOUNTS,
  PHG_CLOSE_KM,
  PHG_KM,
  phgSide,
  quarterWords,
  quartersTo,
  quotaDetails,
  READ,
  readAge,
  readPostal,
  sourceDate,
  SOURCES,
  straightKm,
  type ReadSource,
  type Source
} from './buying';

const NOV_2026 = { year: 2026, month: 11 };
const months = (years: number, extra = 0) => years * 12 + extra;

describe('the sources', () => {
  const all = Object.entries(SOURCES) as [string, Source][];

  it('each name who publishes it, the page, and when Blk read it or tried to', () => {
    for (const [id, s] of all) {
      expect(s.url, id).toMatch(/^https:\/\/[a-z0-9.-]+\.gov\.sg\//);
      expect(s.by, id).toMatch(/^(CPF Board|HDB|MyNiceHome \(HDB\))$/);
      expect(s.title.length, id).toBeGreaterThan(5);
      if (s.read) expect(s.read, id).toBe(READ);
      else expect(s.tried, id).toBe(READ);
    }
  });

  it('never link the addresses HDB retired in 2026', () => {
    for (const [id, s] of all) expect(s.url, id).not.toMatch(/hdb\.gov\.sg\/(cs\/infoweb|residential)\//);
  });

  it('rest every figure on a page that was read: only HDB pages drawn in the browser, and its enquiries, are unchecked', () => {
    const unchecked = all.filter(([, s]) => !checked(s)).map(([id]) => id);
    expect(unchecked.sort()).toEqual(['afterBuying', 'eip', 'eipCheck', 'phgDistance', 'phgFamilies', 'phgSingles']);
    for (const id of ['cpfUse', 'cpf95', 'phg', 'phgGuide', 'resaleTerms', 'classes', 'hdbLoan'] as const) expect(checked(SOURCES[id]), id).toBe(true);
  });

  it('say how fresh a page that was read is, and write a source line for no other', () => {
    expect(sourceDate(SOURCES.cpfUse)).toBe('updated 26 May · read 28 Nov 2026');
    expect(sourceDate({ ...SOURCES.cpfUse, updated: '25 Mar 2025' })).toBe('updated 25 Mar 2025 · read 28 Nov 2026');
    expect(sourceDate(SOURCES.cpfCalculator)).toBe('read 28 Nov 2026');
    // HDB's loan page, opened on the day: no date of its own.
    expect(sourceDate(SOURCES.hdbLoan)).toBe('read 28 Nov 2026');
    for (const [id, s] of all) if (checked(s)) expect(sourceDate(s), id).toMatch(/^(updated .+ · )?read 28 Nov 2026$/);
    // A page Blk could not read cannot be given a source line at all: the type keeps it out (npm run check).
    // @ts-expect-error `read` is null
    const unread: ReadSource = SOURCES.eip;
    expect(checked(unread)).toBe(false);
  });
});

describe('the lease against the youngest buyer’s age', () => {
  it('reads an age in whole years, and nothing else', () => {
    expect(readAge('34')).toBe(34);
    expect(readAge(' 61 ')).toBe(61);
    for (const t of ['', 'abc', '3.5', '-30', '150', '0', '12', '34 years']) expect(readAge(t), t).toBeNull();
    expect(readAge(String(AGE_RANGE[0]))).toBe(AGE_RANGE[0]);
    expect(readAge(String(AGE_RANGE[1]))).toBe(AGE_RANGE[1]);
  });

  it('lasts a young buyer of a new block past 95: CPF use is capped at the price', () => {
    // 440A Clementi Ave 3: 90 years 9 months left in November 2026.
    const c = coverOf(months(90, 9), 30);
    expect(c).toMatchObject({ age: 30, toAge: 120, covers: true, case: 'price' });
  });

  it('falls short of 95 for a buyer of a 1976 block: CPF use is pro-rated', () => {
    // 19 Ghim Moh Rd: the lease began in 1976; about 48 years 8 months left.
    const c = coverOf(months(48, 8), 34);
    expect(c).toMatchObject({ toAge: 82, covers: false, case: 'pro-rated' });
  });

  it('turns on the birthday within a year of 95, and says so rather than guess', () => {
    // Exactly 95 at the end, counted from the age in whole years: the earliest they can be is 95.
    expect(coverOf(months(55), 40).case).toBe('price');
    // 94.5: they reach 95 only if their birthday is in the first half of the year.
    expect(coverOf(months(54, 6), 40).case).toBe('close');
    // 94: under 95 whatever their birthday.
    expect(coverOf(months(54), 40).case).toBe('pro-rated');
  });

  it('allows another year either way when only the year the lease began is known', () => {
    expect(coverOf(months(56), 40, false).case).toBe('price');
    expect(coverOf(months(55), 40, false).case).toBe('close');
    expect(coverOf(months(53, 11), 40, false).case).toBe('close');
    expect(coverOf(months(53), 40, false).case).toBe('pro-rated');
  });

  it('says first when fewer than 20 years are left, under any CPF use CPF Board describes', () => {
    expect(coverOf(months(19, 11), 21).case).toBe('under-20');
    expect(coverOf(months(20), 21).case).toBe('pro-rated');
    expect(CPF_LEAST_YEARS).toBe(20);
    expect(COVER_AGE).toBe(95);
  });

  it('does not depend on the day of purchase: a year later the buyer is older and the lease shorter by the same', () => {
    expect(coverOf(months(48, 8) - 12, 35).toAge).toBe(coverOf(months(48, 8), 34).toAge);
  });
});

describe('near parents or children: the 4 km', () => {
  it('measures the straight line between two points as a great circle', () => {
    // A tenth of a degree of latitude: 11.12 km on the mean Earth.
    expect(straightKm({ lat: 1.3, lng: 103.8 }, { lat: 1.4, lng: 103.8 })).toBeCloseTo(11.1195, 3);
    expect(straightKm({ lat: 1.3, lng: 103.8 }, { lat: 1.3, lng: 103.8 })).toBe(0);
  });

  it('agrees with a flat-ground measure to a few metres at the scale of the grant', () => {
    // 440A Clementi Ave 3 (121440) and 19 Ghim Moh Rd (270019), footprint centres from Blk's address list (built 28 Nov 2026).
    const a = { lat: 1.31593, lng: 103.76404 };
    const b = { lat: 1.31144, lng: 103.7883 };
    const rad = Math.PI / 180;
    const x = (b.lng - a.lng) * rad * Math.cos(((a.lat + b.lat) / 2) * rad) * 6371.0088;
    const y = (b.lat - a.lat) * rad * 6371.0088;
    expect(Math.abs(straightKm(a, b) - Math.hypot(x, y))).toBeLessThan(0.005);
    expect(straightKm(a, b)).toBeCloseTo(2.743, 2);
    expect(phgSide(straightKm(a, b))).toBe('inside');
    // 225 Bt Batok Ctrl (650225) is well outside it.
    expect(phgSide(straightKm({ lat: 1.34838, lng: 103.75255 }, b))).toBe('outside');
  });

  it('puts a distance inside, outside, or too near the line to call', () => {
    expect(PHG_KM).toBe(4);
    expect(phgSide(0)).toBe('inside');
    expect(phgSide(3.2)).toBe('inside');
    expect(phgSide(PHG_KM - PHG_CLOSE_KM - 0.01)).toBe('inside');
    expect(phgSide(3.85)).toBe('line');
    expect(phgSide(4)).toBe('line');
    expect(phgSide(4.15)).toBe('line');
    expect(phgSide(PHG_KM + PHG_CLOSE_KM)).toBe('outside');
    expect(phgSide(11)).toBe('outside');
  });

  it('carries the grant as CPF Board gave it', () => {
    expect(PHG_AMOUNTS).toEqual({ families: { with: 30000, near: 20000 }, singles: { with: 15000, near: 10000 } });
  });

  it('writes distances as people say them', () => {
    expect(kmWords(0.853)).toBe('850 m');
    expect(kmWords(3.24)).toBe('3.2 km');
    expect(kmWords(4)).toBe('4.0 km');
    expect(kmWords(12.96)).toBe('13.0 km');
  });

  it('reads a postal code as people write one', () => {
    expect(readPostal('270019')).toBe('270019');
    expect(readPostal('S270019')).toBe('270019');
    expect(readPostal(' 270 019 ')).toBe('270019');
    for (const t of ['', '27001', '2700190', 'Ghim Moh', '27OO19']) expect(readPostal(t), t).toBeNull();
  });
});

describe('the minimum occupation period', () => {
  it('says nothing for an older block', () => {
    expect(firstResales(1976, ['2017-01'], NOV_2026)).toBeNull();
    expect(firstResales(2016, ['2021-08'], NOV_2026)).toBeNull();
  });

  it('says nothing when the year it was completed is not known', () => {
    expect(firstResales(null, [], NOV_2026)).toBeNull();
    expect(firstResales(0, [], NOV_2026)).toBeNull();
  });

  it('gives a recent block about when its first resales could begin, and the first in the record', () => {
    expect(firstResales(2017, ['2023-02', '2022-11', '2026-09'], NOV_2026)).toEqual({ completed: 2017, from: 2022, first: '2022-11' });
    expect(firstResales(2021, [], NOV_2026)).toEqual({ completed: 2021, from: 2026, first: null });
    expect(firstResales(2026, [], NOV_2026)).toEqual({ completed: 2026, from: 2031, first: null });
    expect(MOP_YEARS).toBe(5);
    expect(MOP_LONG_YEARS).toBe(10);
  });
});

describe('the ethnic and SPR quotas', () => {
  it('gives the block as HDB’s enquiry asks for it', () => {
    expect(quotaDetails('19', ' ghim moh  rd ')).toEqual({ blk: '19', street: 'GHIM MOH RD' });
    expect(quotaDetails('440a', 'CLEMENTI AVE 3')).toEqual({ blk: '440A', street: 'CLEMENTI AVE 3' });
  });
});

describe('the town’s periods', () => {
  it('takes the 12 months to and including this one', () => {
    const m = monthsTo(NOV_2026);
    expect(m).toHaveLength(12);
    expect(m[0]).toBe('2025-12');
    expect(m[11]).toBe('2026-11');
    expect(monthsTo({ year: 2026, month: 1 }, 3)).toEqual(['2025-11', '2025-12', '2026-01']);
  });

  it('asks for the quarters that reach the latest HDB has published', () => {
    expect(quartersTo(NOV_2026)).toEqual(['2025-Q4', '2026-Q1', '2026-Q2', '2026-Q3', '2026-Q4']);
    expect(quartersTo({ year: 2027, month: 1 }, 2)).toEqual(['2026-Q4', '2027-Q1']);
  });

  it('says a quarter in words', () => {
    expect(quarterWords('2026-Q3')).toBe('July to September 2026');
    expect(quarterWords('2026-Q1')).toBe('January to March 2026');
    expect(quarterWords('Q3')).toBe('Q3');
  });
});
