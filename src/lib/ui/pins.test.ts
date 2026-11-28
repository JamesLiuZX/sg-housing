import { describe, expect, it } from 'vitest';
import { templates } from '../plan/templates';
import { PIN_PARTITION } from '../sg/rules';
import { templateById } from '../plan/templates';
import type { RoomDay } from '../sg/shade';
import { roomPins } from './pins';

describe('the wall pin in a walk', () => {
  it('says no more than the wall’s verdict: a kitchen and a bedroom keep the gas walled off', () => {
    const subs: { plan: string; room: string; sub: string }[] = [];
    for (const t of templates) {
      for (const r of t.plan.rooms) {
        const pin = roomPins(t.plan, r.id, undefined, 5).find((p) => p.kind === 'wall');
        if (pin) subs.push({ plan: t.id, room: r.name, sub: pin.sub ?? '' });
      }
    }
    expect(subs.length).toBeGreaterThan(0);
    // Some layout has a partition between a kitchen and a bedroom, and its pin carries the condition, from whichever
    // room it is seen (a hallway the same wall runs along included).
    const gas = subs.filter((s) => s.sub.includes('gas'));
    expect(gas.length).toBeGreaterThan(0);
    for (const g of gas) expect(g.sub).toBe(`${PIN_PARTITION.sub}, if gas stays walled off`);
    for (const s of subs.filter((x) => !x.sub.includes('gas'))) expect(s.sub).toBe(PIN_PARTITION.sub);
  });
});

describe('the sun pin on a window that opens onto the common corridor', () => {
  const plan = templateById('improved-3room-65')!.plan;
  const day = (spans: [number, number][], shaded: RoomDay['shaded']): RoomDay => ({ room: 'living', spans, reach: 0, shaded, minutes: 0, lost: 0, guess: false });
  const sunPin = (room: string, d: RoomDay) => roomPins(plan, room, { ...d, room }, 11).find((p) => p.kind === 'sun')!;

  it('names the corridor above when it keeps all direct sun from the window that day', () => {
    expect(sunPin('living', day([], [{ from: 560, to: 810, by: { above: 'corridor' } }]))).toMatchObject({
      text: 'No direct sun',
      sub: 'Shaded by the corridor above, 21 Dec'
    });
  });

  it('gives the hours as before when some sun comes in, and says nothing of the corridor when it is not why', () => {
    expect(sunPin('living', day([[435, 560]], [{ from: 560, to: 810, by: { above: 'corridor' } }]))).toMatchObject({
      text: '7:15 – 9:20 am',
      sub: 'Direct sun at this window, 21 Dec'
    });
    expect(sunPin('living', day([], []))).toMatchObject({ text: 'No direct sun', sub: 'At this window, 21 Dec' });
    // Bedroom 1 looks into the recess beside the flat, not onto the corridor.
    expect(sunPin('bed1', day([], [{ from: 560, to: 810, by: { above: 'corridor' } }])).sub).toBe('At this window, 21 Dec');
  });
});
