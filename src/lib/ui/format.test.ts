import { describe, expect, it } from 'vitest';
import { dayWords, MONTHS } from './format';

/** A moment by Singapore's clocks, eight hours ahead of UTC. */
const SGT = (iso: string) => Date.parse(`${iso}+08:00`);

describe('a day, as Blk writes it under a source', () => {
  it('takes its month from the one list, as a resale month is written: never a browser’s “Sept”', () => {
    expect(dayWords(SGT('2026-09-21T12:00:00'), { sg: true })).toBe('21 Sep 2026');
    for (let m = 0; m < 12; m++) {
      expect(dayWords(Date.UTC(2026, m, 15, 4), { sg: true })).toBe(`15 ${MONTHS[m]} 2026`);
    }
  });

  it('gives the day without its year when asked', () => {
    expect(dayWords(SGT('2026-11-28T09:30:00'), { sg: true, year: false })).toBe('28 Nov');
    expect(dayWords(SGT('2026-12-01T00:00:00'), { sg: true, year: false })).toBe('1 Dec');
  });

  it('turns the day at Singapore’s midnight when the moment is a Singapore feed’s', () => {
    // 4:30 pm UTC is half past midnight in Singapore: the next day there.
    expect(dayWords(Date.UTC(2026, 10, 28, 16, 30), { sg: true })).toBe('29 Nov 2026');
    expect(dayWords(Date.UTC(2026, 10, 28, 15, 59), { sg: true })).toBe('28 Nov 2026');
    expect(dayWords(Date.UTC(2026, 11, 31, 16, 0), { sg: true })).toBe('1 Jan 2027');
    // A dataset's date, read at Singapore's midnight.
    expect(dayWords('2026-10-18T00:00:00+08:00', { sg: true })).toBe('18 Oct 2026');
  });

  it('keeps the device’s own day otherwise, as the records’ read dates always had it', () => {
    const local = new Date(2026, 8, 1, 23, 50);
    expect(dayWords(local.getTime())).toBe('1 Sep 2026');
    expect(dayWords(local.toISOString())).toBe('1 Sep 2026');
    expect(dayWords(new Date(2026, 1, 9, 0, 5).getTime(), { year: false })).toBe('9 Feb');
  });

  it('writes nothing for a time that cannot be read', () => {
    expect(dayWords('not a date')).toBe('');
    expect(dayWords(Number.NaN, { sg: true })).toBe('');
  });
});
