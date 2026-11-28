import { describe, expect, it } from 'vitest';
import { coverOf, SOURCES } from '../sg/buying';
import { coverWords, firstResalesWords, LOAN, OWN_MOP, phgWords, rentWords, townPriceWords } from './buyWords';

const m = (years: number, months = 0) => years * 12 + months;
const NEVER = /deal|value|cheap|expensive|fair|should|recommend|eligible|qualif|guarantee|afford/i;

describe('the lease against the youngest buyer’s age, in words', () => {
  it('says how far it lasts them and what CPF Board says follows, with the page', () => {
    const past = coverWords(coverOf(m(90, 9), 30));
    expect(past.lasts).toBe('It lasts a buyer aged 30 today to about 120, past 95.');
    expect(past.rule.text).toMatch(/^CPF Board: when the remaining lease can last the youngest owner until 95, the CPF savings that can be used are capped at the lower of the purchase price and the valuation price/);
    expect(past.rule.sources).toEqual([SOURCES.cpfUse]);

    const short = coverWords(coverOf(m(48, 8), 34));
    expect(short.lasts).toBe('It lasts a buyer aged 34 today to about 82, short of 95.');
    expect(short.rule.text).toContain('pro-rated by the youngest owner’s age and the lease left');
    expect(short.rule.sources).toEqual([SOURCES.cpfUse, SOURCES.cpf95]);
  });

  it('says plainly when a whole-year age cannot settle it, and points at CPF’s calculator', () => {
    const near = coverWords(coverOf(m(54, 6), 40));
    expect(near.lasts).toBe('It lasts a buyer aged 40 today to about 94: too near 95 to say from an age in years.');
    expect(near.rule.sources).toContain(SOURCES.cpfCalculator);
  });

  it('says what CPF Board sets for a lease under 20 years, and nothing it does not', () => {
    const under = coverWords(coverOf(m(18, 4), 30));
    expect(under.lasts).toBe('The lease has 18 years 4 months left.');
    expect(under.rule.text).toBe('CPF Board: a pro-rated amount of CPF savings can be used when the property has a remaining lease of at least 20 years.');
  });

  it('marks HDB’s loan rule as resting on a page Blk could not read', () => {
    expect(LOAN.sources[0].read).toBeNull();
    expect(LOAN.text).toContain('pro-rates its housing loan');
  });

  it('never advises', () => {
    for (const [left, age] of [[m(90), 30], [m(48), 34], [m(54, 6), 40], [m(10), 50]]) {
      const w = coverWords(coverOf(left, age));
      expect(`${w.lasts} ${w.rule.text}`).not.toMatch(NEVER);
    }
  });
});

describe('the grant’s 4 km, in words', () => {
  it('says the straight-line distance and where it falls', () => {
    expect(phgWords(2.743, 'Blk 19 Ghim Moh Rd')).toBe('Blk 19 Ghim Moh Rd is 2.7 km in a straight line from this block: inside the grant’s 4 km.');
    expect(phgWords(5.72, 'Blk 225 Bt Batok Ctrl')).toBe('Blk 225 Bt Batok Ctrl is 5.7 km in a straight line from this block: outside the grant’s 4 km.');
    expect(phgWords(3.9, 'Blk 1 X St')).toBe('Blk 1 X St is 3.9 km in a straight line from this block: too near the 4 km line for Blk’s measure to say which side.');
    expect(phgWords(0.45, 'Blk 17 Ghim Moh Rd')).toBe('Blk 17 Ghim Moh Rd is 450 m in a straight line from this block: inside the grant’s 4 km.');
    expect(phgWords(0, 'Blk 19 Ghim Moh Rd', true)).toBe('Blk 19 Ghim Moh Rd is this block: within 4 km, as near as can be.');
  });
});

describe('a recent block’s first resales, in words', () => {
  it('gives the rule and what the record shows', () => {
    const w = firstResalesWords({ completed: 2017, from: 2022, first: '2022-11' });
    expect(w.rule).toBe(
      'Completed in 2017. A flat bought from HDB can be sold on the open market once its owners have lived in it for 5 years (10 for Plus and Prime flats), so resales here could begin from about 2022.'
    );
    expect(w.record).toBe('The record’s first resale here was in November 2022.');
    expect(firstResalesWords({ completed: 2024, from: 2029, first: null }).record).toBe('The resale record has none here yet.');
    // 440A Clementi Ave 3: completed 2017, yet resold from December 2020. Said as the record has it, with no reason made up.
    expect(firstResalesWords({ completed: 2017, from: 2022, first: '2020-12' }).record).toBe(
      'The record’s first resale here was in December 2020, earlier than that; the record does not say why.'
    );
    expect(OWN_MOP).toContain('5 years from the resale’s completion');
  });
});

describe('the town, in words', () => {
  it('names the count, the type, the town and the months of a median', () => {
    expect(townPriceWords({ town: 'QUEENSTOWN', flatType: '3 ROOM', from: '2025-12', to: '2026-11', count: 373, median: 465000 })).toBe(
      'The median of the 373 3-room resales in Queenstown registered from December 2025 to November 2026.'
    );
    expect(townPriceWords({ town: 'KALLANG/WHAMPOA', flatType: 'EXECUTIVE', from: '2025-12', to: '2026-11', count: 1, median: 900000 })).toBe(
      'The median of the 1 Executive resale in Kallang/Whampoa registered from December 2025 to November 2026.'
    );
    expect(townPriceWords({ town: 'BUKIT TIMAH', flatType: '1 ROOM', from: '2025-12', to: '2026-11', count: 0, median: null })).toBe(
      'No 1-room flat in Bukit Timah was resold from December 2025 to November 2026.'
    );
  });

  it('names HDB’s quarter for a rent, and says so when HDB published none', () => {
    expect(rentWords({ town: 'QUEENSTOWN', flatType: '3 ROOM', quarter: '2026-Q3', rent: 3100, latest: '2026-Q3' })).toBe(
      'HDB’s median monthly rent for 3-room flats in Queenstown, July to September 2026.'
    );
    expect(rentWords({ town: 'MARINE PARADE', flatType: '3 ROOM', quarter: null, rent: null, latest: '2026-Q3' })).toBe(
      'HDB published no median rent for 3-room flats in Marine Parade in the quarters to July to September 2026.'
    );
  });
});
