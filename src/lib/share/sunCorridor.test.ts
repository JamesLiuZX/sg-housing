import { describe, expect, it } from 'vitest';
import { lookupDemo } from '../data/demo';
import { templateById } from '../plan/templates';
import { Session } from '../ui/session.svelte';
import { questionsFor } from './questions';
import { messageFor, sunDayWords } from './words';

/**
 * The sun's words for a flat whose windows open onto a common corridor: the
 * 3-room Improved layout, whose living room and bedroom 2 look onto it, stood
 * on a side of the demo block, 25th storey.
 */
function corridorFlat(side: number, month: number): Session {
  const s = new Session({ minutes: 17 * 60, month });
  s.arrive(lookupDemo(), { storey: 25 });
  s.candidate = { template: templateById('improved-3room-65')!, confidence: 1, fit: 'good', reason: '' };
  s.chooseSide(s.sides.reduce((a, b) => (Math.abs(b.bearing - side) < Math.abs(a.bearing - side) ? b : a)), 0.5);
  s.stage = 'explore';
  return s;
}

describe('the sun’s words where a window opens onto the common corridor', () => {
  it('names the corridor above as what takes the sun, in the message too', () => {
    const s = corridorFlat(151, 11);
    expect(s.plan.id).toBe('improved-3room-65');
    expect(sunDayWords(s)).toBe('In December the living room gets direct morning sun 7:15 – 9:50 am, then the corridor above shades it.');
    s.lens = 'sun';
    // The message keeps saying that the rooms are a typical layout's.
    expect(messageFor(s, 'https://blk.example/').replace(/ /g, ' ')).toContain(
      'In a typical layout of this flat type, in December the living room gets direct morning sun 7:15 – 9:50 am, then the corridor above shades it.'
    );
  });

  it('says plainly when the corridor above keeps all the sun out of the living room, in this layout', () => {
    // Facing south-south-east, in June the sun stands over the corridor all day.
    expect(sunDayWords(corridorFlat(151, 5))).toMatch(
      /^In June no direct sun comes into the living room, which the corridor above shades in this layout; the [a-z ]+ gets direct afternoon sun /
    );
    // And when no room has any: the reason for the living room is still given.
    expect(sunDayWords(corridorFlat(328, 5))).toBe('In June no direct sun comes into any room: the corridor above shades the living room in this layout.');
  });

  it('asks the agent with the corridor counted, and says so', () => {
    const q = questionsFor(corridorFlat(151, 5), new Date('2026-06-10T10:00:00+08:00')).find((x) => x.id === 'sun')!.text;
    expect(q).toMatch(
      /^Does the living room get the morning sun\? A sun model of the block, counting the corridor above its window in this layout, has direct sun coming in from about 7:\d\d am in [A-Z][a-z]+, up to \d h( \d+ min)? a day\./
    );
  });

  it('says nothing of a corridor where no window opens onto one', () => {
    const s = new Session({ minutes: 990, month: 5 });
    s.arrive(lookupDemo(), { storey: 25 });
    s.chooseSide(s.sides.find((f) => Math.round(f.bearing) === 328)!, 0.5);
    expect(sunDayWords(s)).not.toContain('corridor');
    expect(questionsFor(s, new Date('2026-06-10T10:00:00+08:00')).find((x) => x.id === 'sun')!.text).not.toContain('corridor');
  });
});
