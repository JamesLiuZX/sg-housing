import { describe, expect, it } from 'vitest';
import { lookupDemo } from '../data/demo';
import type { Resale } from '../data/types';
import { Session } from '../ui/session.svelte';
import { leaseLeft, letterFor, questionsFor } from './questions';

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
  it('asks, in order, about the facing, the view, the sun, the walls, the sales, the lease and the photos', () => {
    const q = questionsFor(demoFlat(), NOV);
    expect(q.map((x) => x.id)).toEqual(['facing', 'view', 'sun', 'walls', 'sales', 'lease', 'photos']);
  });

  it('asks whether the living room looks at what the model has in front of it', () => {
    const s = demoFlat();
    expect(questionsFor(s, NOV).find((x) => x.id === 'view')!.text).toBe('The living room looks at Blk 440C, about 51 m away. Is that the view from this unit?');
    s.setStorey(3);
    expect(questionsFor(s, NOV).find((x) => x.id === 'view')!.text).toBe('The living room looks at the car park at Blk 440, right outside. Is that the view from this unit?');
  });

  it('says which way Blk has it facing, in words', () => {
    expect(questionsFor(demoFlat(), NOV)[0].text).toBe("Which way does the living room face? By the block's plan it looks north-north-west.");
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
    expect(sales.text).toBe('The last 3-room flat sold in this block on storeys 25 to 27 went for $890,000 (Sep 2026). What is the asking price, and how was it set?');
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
    expect(sales.text).toBe("HDB's records show no 3-room flat sold in this block around #03 since 2017. What is the asking price based on?");
  });

  it('counts the lease from what the newest sale says was left', () => {
    const lease = questionsFor(demoFlat(), NOV).find((x) => x.id === 'lease')!;
    expect(lease.text).toBe("HDB's records give the lease start as 2018, which leaves about 90 of its 99 years. Can you confirm?");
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
        "1. Which way does the living room face? By the block's plan it looks north-north-west.",
        '2. Have any of the listing photos been edited, decluttered or virtually staged? I understand CEA asks agents to say so.',
        '',
        'Thank you.'
      ].join('\n')
    );
  });
});

describe('lease left', () => {
  const sale = (month: string, remainingLease: string) => ({ month, remainingLease }) as Resale;

  it('counts on from the newest sale', () => {
    expect(leaseLeft([sale('2026-09', '90 years 11 months')], 2018, NOV)).toBe(90);
    expect(leaseLeft([sale('2026-09', '91 years')], 2018, NOV)).toBe(90);
    expect(leaseLeft([sale('2020-01', '61 years 02 months')], 1982, NOV)).toBe(54);
  });

  it('falls back to the lease start, counting it from the start of its year', () => {
    expect(leaseLeft([], 2018, NOV)).toBe(90);
    expect(leaseLeft([sale('2026-09', 'unknown')], 1980, NOV)).toBe(52);
  });
});
