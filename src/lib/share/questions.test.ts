import { describe, expect, it } from 'vitest';
import { lookupDemo } from '../data/demo';
import { leaseOf, monthLong, yearsMonths } from '../ui/sales';
import { Session } from '../ui/session.svelte';
import { letterFor, questionsFor } from './questions';

/** The demo flat on its north-north-west side, 25th storey. */
function demoFlat(): Session {
  const s = new Session({ minutes: 990, month: 5 });
  s.arrive(lookupDemo(), { storey: 25 });
  s.chooseSide(s.sides.find((f) => Math.round(f.bearing) === 328)!, 0.5);
  s.stage = 'explore';
  return s;
}

const NOV = new Date('2026-11-28T10:00:00+08:00');
const JUNE = new Date('2026-06-10T10:00:00+08:00');

describe('questions for the agent', () => {
  it('asks, in order, about the facing, the view, the sun, the walls, the sales, the lease, the occupation period, the quotas and the photos', () => {
    const q = questionsFor(demoFlat(), NOV);
    expect(q.map((x) => x.id)).toEqual(['facing', 'view', 'sun', 'walls', 'sales', 'lease', 'mop', 'quota', 'photos']);
  });

  it('asks whether the living room looks at what the model has in front of it', () => {
    const s = demoFlat();
    expect(questionsFor(s, NOV).find((x) => x.id === 'view')!.text).toBe('In a model of the block, the living room looks at Blk 440C, about 51 m away. Is that the view from this unit?');
    s.setStorey(3);
    expect(questionsFor(s, NOV).find((x) => x.id === 'view')!.text).toBe('In a model of the block, the living room looks at the car park at Blk 440, right outside. Is that the view from this unit?');
  });

  it('says which way Blk has it facing, in words', () => {
    expect(questionsFor(demoFlat(), NOV)[0].text).toBe('Which way does the living room face? On the side of the block I picked, it looks north-north-west.');
  });

  it("gives the living room's sunniest month, and in a month with sun, the time to come and see it", () => {
    const s = demoFlat();
    const nov = questionsFor(s, NOV).find((x) => x.id === 'sun')!.text;
    expect(nov).toBe('Does the living room get the afternoon sun? A sun model of the block has direct sun coming in from about 3:40 pm in March, up to 3 h 30 min a day.');
    const june = questionsFor(s, JUNE).find((x) => x.id === 'sun')!.text;
    expect(june).toMatch(/Could I view it at about \d{1,2}:\d{2} pm, when the most sun comes in this month\?$/);
  });

  it('names the wall chosen in the Rules lens, as the Rules lens calls it', () => {
    const s = demoFlat();
    s.lens = 'rules';
    s.wall = s.plan.walls.find((w) => w.id === 'p-kitchen-n')!;
    const walls = questionsFor(s, NOV).find((x) => x.id === 'walls')!.text;
    expect(walls).toMatch(/^Can the wall between the kitchen and the hallway come down\? In a typical layout of this type it is a partition wall\. /);
    expect(walls).toContain('with an HDB permit?');
  });

  it('puts the last sales of this type on these storeys against the asking price, with their source', () => {
    const s = demoFlat();
    let sales = questionsFor(s, NOV).find((x) => x.id === 'sales')!;
    // The 4-room sales on the same storeys are left out: the flat is a 3-room.
    expect(sales.text).toBe('The last 3-room flat sold in this block on storeys 25 to 27 went for $890,000 (69 m², Sep 2026). What is the asking price, and how was it set?');
    expect(sales.source).toMatchObject({ by: 'HDB', via: 'data.gov.sg' });
    expect(sales.source!.href).toContain('d_8b84c4ee58e3cfc0ece0d773c8ca6abc');
    s.asking = 868000;
    sales = questionsFor(s, NOV).find((x) => x.id === 'sales')!;
    expect(sales.text).toMatch(/How does the asking price of \$868,000 compare\?$/);
  });

  it('says so when none of this type sold on these storeys', () => {
    const s = demoFlat();
    s.setStorey(3);
    const sales = questionsFor(s, NOV).find((x) => x.id === 'sales')!;
    expect(sales.text).toBe("HDB's records show no 3-room flat sold in this block on storeys 1 to 3 since January 2017. What is the asking price based on?");
  });

  it('reads every sale since 2017, not only the newest 30, before it says none sold on these storeys', () => {
    const s = demoFlat();
    const r = s.resales!;
    // Thirty newer sales elsewhere in the block push the 3-room sale on storeys 25 to 27 out of the newest 30.
    const newer = Array.from({ length: 30 }, (_, i) => ({ ...r.sales[0], month: '2026-10', storeyRange: '01 TO 03', price: 500000 + i }));
    const old = { ...r.sales[0], month: '2023-03', storeyRange: '25 TO 27', flatType: '3 ROOM', floorArea: 68, price: 905000 };
    const sales = [...newer, old];
    s.place = { ...s.place!, resales: { status: 'ok', data: { ...r, total: sales.length, sales, recent: sales.slice(0, 30) }, fetchedAt: Date.now() } };
    expect(s.resales!.recent.some((x) => x.storeyRange === '25 TO 27')).toBe(false);
    const q = questionsFor(s, NOV).find((x) => x.id === 'sales')!;
    expect(q.text).toBe('The last 3-room flat sold in this block on storeys 25 to 27 went for $905,000 (68 m², Mar 2023). What is the asking price, and how was it set?');
  });

  it('says nothing of a sale it cannot see when the block has more sales than one search returns', () => {
    const s = demoFlat();
    s.setStorey(3);
    const r = s.resales!;
    s.place = { ...s.place!, resales: { status: 'ok', data: { ...r, total: r.sales.length + 600 }, fetchedAt: Date.now() } };
    expect(questionsFor(s, NOV).find((x) => x.id === 'sales')!.text).toBe('What is the asking price based on?');
  });

  it('counts the lease as the Sales sheet does, from what the newest sale says was left, with its source and date', () => {
    const s = demoFlat();
    const lease = questionsFor(s, NOV).find((x) => x.id === 'lease')!;
    const counted = leaseOf(s.resales, { year: 2026, month: 11 })!;
    expect(lease.text).toBe(`HDB's resale records give the lease start as 2018: it ends in ${monthLong(counted.end!)}, which leaves ${yearsMonths(counted.left)}. Can you confirm?`);
    expect(lease.source).toMatchObject({ by: 'HDB', via: 'data.gov.sg' });
    expect(lease.source?.asOf).toMatch(/^[A-Z][a-z]{2} \d{4}$/);
  });

  it('never takes the year a block was completed for the year its lease began', () => {
    const s = demoFlat();
    // The same block with its resale record gone: facts still give 2017 as the year completed.
    s.place = { ...s.place!, resales: { status: 'unavailable', service: 'datagov', reason: 'network' } };
    const q = questionsFor(s, NOV);
    expect(q.find((x) => x.id === 'lease')).toBeUndefined();
    expect(q.map((x) => x.text).join(' ')).not.toMatch(/lease start as 2017/);
  });

  it('asks a recent block whether the seller has met the occupation period, and every real block about the quotas', () => {
    const q = questionsFor(demoFlat(), NOV);
    expect(q.find((x) => x.id === 'mop')!.text).toBe(
      'The block was completed in 2017. Has the seller lived in the flat for the 5-year minimum occupation period? I understand HDB holds an option to purchase granted before it to be null and void.'
    );
    const quota = q.find((x) => x.id === 'quota')!;
    expect(quota.text).toContain('ethnic and SPR quotas');
    expect(quota.source?.asOf).toBe('updated 7 Sep 2026');
    // In 2030 the block is no longer recent: no occupation period question.
    expect(questionsFor(demoFlat(), new Date('2030-06-01T10:00:00+08:00')).find((x) => x.id === 'mop')).toBeUndefined();
  });

  it('asks about edited photos, with CEA as the source', () => {
    const p = questionsFor(demoFlat(), NOV).find((x) => x.id === 'photos')!;
    expect(p.text).toContain('virtually staged');
    expect(p.source?.by).toBe('CEA');
  });

  it('for the typical flat, asks only what a typical flat can ask', () => {
    const s = new Session({ minutes: 990 });
    s.stage = 'explore';
    const q = questionsFor(s, NOV);
    expect(q.map((x) => x.id)).toEqual(['facing', 'view', 'walls', 'photos']);
    expect(q[0].text).toBe('Which way does the living room face?');
    expect(q[1].text).toBe('What does the living room look out on? Is there a block in front, and how near?');
  });
});

describe('the letter', () => {
  it('greets, names the flat, numbers the questions and thanks', () => {
    const s = demoFlat();
    const q = questionsFor(s, NOV).filter((x) => x.id === 'facing' || x.id === 'photos');
    expect(letterFor(s, q)).toBe(
      [
        'Hello, I am interested in the 3-room flat at Blk 440A Clementi Ave 3, storey 25. Before I view it, may I ask:',
        '',
        '1. Which way does the living room face? On the side of the block I picked, it looks north-north-west.',
        '2. Have any of the listing photos been edited, decluttered or virtually staged? I understand CEA requires listings to represent the flat accurately.',
        '',
        'Thank you.'
      ].join('\n')
    );
  });
});

