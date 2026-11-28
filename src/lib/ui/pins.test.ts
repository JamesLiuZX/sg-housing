import { describe, expect, it } from 'vitest';
import { templates } from '../plan/templates';
import { PIN_PARTITION } from '../sg/rules';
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
