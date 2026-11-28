import { describe, expect, it } from 'vitest';
import { clearPoly, frameOf, offsetPoly, pointInPoly, polyArea, wallOnEdge } from '../geometry';
import { mirror } from '../mirror';
import type { Wall } from '../types';
import { validatePlan } from '../validate';
import { pickTemplates, templateById } from './index';
import { newgen4room94 as plan } from './newgen4room94';

const wall = (id: string): Wall => plan.walls.find((w) => w.id === id)!;
const room = (id: string) => plan.rooms.find((r) => r.id === id)!;
/** A wall's face on the side of lower (`-1`) or higher (`1`) x or y, or its centre line (`0`), mm. */
const face = (id: string, side: -1 | 0 | 1) => {
  const w = wall(id);
  const along = w.a[0] === w.b[0] ? w.a[0] : w.a[1];
  return along + (side * w.t) / 2;
};
/** A room as a tape measure would find it: width and depth between wall faces, mm. */
function inside(id: string): { w: number; d: number } {
  const p = clearPoly(plan, room(id));
  const xs = p.map((q) => q[0]);
  const ys = p.map((q) => q[1]);
  return { w: Math.round(Math.max(...xs) - Math.min(...xs)), d: Math.round(Math.max(...ys) - Math.min(...ys)) };
}
/** Which rooms a door or window joins, looking a little to either side of its middle. */
function joins(id: string): string[] {
  const o = plan.openings.find((x) => x.id === id)!;
  const f = frameOf(wall(o.wall));
  const u = o.at + o.w / 2;
  return [1, -1].map((s) => {
    const x = f.wall.a[0] + f.dx * u + f.nx * s * 300;
    const y = f.wall.a[1] + f.dy * u + f.ny * s * 300;
    const r = plan.rooms.find((rm) => pointInPoly(x, y, rm.poly));
    return r?.id ?? (plan.slabs.some((sl) => x > sl.rect[0] && x < sl.rect[2] && y > sl.rect[1] && y < sl.rect[3]) ? 'corridor' : 'outside');
  });
}

describe('4-room New Generation, at the end of a 1980s corridor', () => {
  it('validates with nothing to report, and so does its mirror', () => {
    expect(validatePlan(plan)).toEqual([]);
    expect(validatePlan(mirror(plan))).toEqual([]);
  });

  it("rebuilds every dimension string on HDB's plan, between the faces HDB measured to", () => {
    // Across the top: party wall centre, the chute's outer face, the kitchen wall, the bath's end wall, the gable's centre.
    expect(face('chute-e', 1) - face('party-w', 0)).toBe(500);
    expect(face('col-k', -1) - face('chute-e', 1)).toBe(2400);
    expect(face('p-bath2-w', -1)).toBe(face('col-k', -1));
    expect(face('bath-e', 1) - face('col-k', -1)).toBe(3300);
    expect(face('gable', 0) - face('bath-e', 1)).toBe(1300);
    expect(face('gable', 0) - face('party-w', 0)).toBe(7500);
    // Across the bottom: the living room, then bedroom 3.
    expect(face('p-bed3-w', 0) - face('party-w', 0)).toBe(3400);
    expect(face('gable', 0) - face('p-bed3-w', 0)).toBe(4100);
    // Down the kitchen side: the rear wall, the kitchen, the store, the living room to the inside of the front wall.
    expect(face('back', 1) - face('back', -1)).toBe(200);
    expect(face('p-kitchen-s', 0) - face('back', 1)).toBe(6050);
    expect(face('p-store-s', 0) - face('p-kitchen-s', 0)).toBe(1400);
    expect(face('front', -1) - face('p-store-s', 0)).toBe(6900);
    // Down the bedroom side.
    expect(face('p-baths', 1) - face('back', -1)).toBe(1500);
    expect(face('s-bath1-s', -1) - face('p-baths', 1)).toBe(1400);
    expect(face('p-mbr-s', -1) - face('s-bath1-s', -1)).toBe(4550);
    expect(face('p-beds', -1) - face('p-mbr-s', -1)).toBe(4000);
    expect(face('front', -1) - face('p-beds', -1)).toBe(3100);
    expect(face('front', 1) - face('front', -1)).toBe(200);
    expect(face('front', 1) - face('back', -1)).toBe(14750);
    // The store, 1750 clear from the party wall.
    expect(inside('store').w).toBe(1750);
  });

  it('keeps a real edge at every corner of its outer faces, as the floor slab and ceiling are built from them', () => {
    for (const p of [plan, mirror(plan)]) {
      const ring = p.outline;
      const outer = offsetPoly(ring, ring.map((q, i) => -(wallOnEdge(p, q, ring[(i + 1) % ring.length])?.t ?? 0) / 2));
      for (let i = 0; i < outer.length; i++) {
        const [a, b] = [outer[i], outer[(i + 1) % outer.length]];
        expect(Math.hypot(b[0] - a[0], b[1] - a[1])).toBeGreaterThan(1);
      }
      for (const q of offsetPoly(outer, -60)) expect(q.every(Number.isFinite)).toBe(true);
    }
  });

  it('covers its stated 94 m² and gives each room its real size', () => {
    const drawn = plan.rooms.reduce((s, r) => s + polyArea(r.poly), 0) / 1e6;
    expect(Math.abs(drawn - 94) / 94).toBeLessThanOrEqual(0.03);
    expect(inside('bath1')).toEqual({ w: 1750, d: 1400 });
    expect(inside('bath2')).toEqual({ w: 3000, d: 1200 });
    expect(inside('bed2')).toEqual({ w: 2850, d: 3900 });
    expect(inside('bed3')).toEqual({ w: 3900, d: 3000 });
    expect(inside('kitchen').w).toBe(2850);
    expect(inside('mbr').w).toBe(2900);
  });

  it('is arranged as a flat of its time: the chute in the kitchen, two bath/WCs, a store, no household shelter', () => {
    expect(plan.rooms.some((r) => /shelter/i.test(r.name))).toBe(false);
    expect(plan.walls.some((w) => w.kind === 'shelter')).toBe(false);
    // The chute shaft is shared with the next flat: its walls stand 500 mm either side of the party wall's centre.
    expect(face('chute-s', 1)).toBe(1370);
    expect(joins('door-bath2').sort()).toEqual(['bath2', 'kitchen']);
    expect(joins('door-bath1').sort()).toEqual(['bath1', 'mbr']);
    expect(joins('door-mbr').sort()).toEqual(['mbr', 'passage']);
    expect(joins('door-store').sort()).toEqual(['passage', 'store']);
    expect(joins('door-bed2').sort()).toEqual(['bed2', 'hall']);
    expect(joins('door-bed3').sort()).toEqual(['bed3', 'hall']);
  });

  it('opens where the corridor ends, into the living room, with its gate outside', () => {
    expect(joins('door-main').sort()).toEqual(['corridor', 'living']);
    expect(plan.openings.find((o) => o.id === 'door-main')).toMatchObject({ gate: true, w: 810 });
    expect(plan.openings.filter((o) => o.type === 'door')[0].id).toBe('door-main');
  });

  it('has windows where HDB drew casements, and none in the gable walls', () => {
    const lit = (id: string) => plan.openings.filter((o) => o.type === 'window' && o.room === id).map((o) => o.wall);
    expect(lit('living')).toEqual(['front', 'front']);
    expect(lit('bed3')).toEqual(['front']);
    expect(lit('bed2')).toEqual(['bed2-n']);
    expect(lit('kitchen')).toEqual(['back', 'back']);
    // The main bedroom looks out of its bay, set at 45 degrees.
    expect(lit('mbr')).toEqual(['bay']);
    const bay = frameOf(wall('bay'));
    expect(Math.abs(bay.dx)).toBeCloseTo(Math.SQRT1_2, 9);
    expect(Math.abs(bay.dy)).toBeCloseTo(Math.SQRT1_2, 9);
    expect(plan.openings.some((o) => o.wall === 'gable' || o.wall === 'mbr-e')).toBe(false);
    for (const id of ['win-bath1', 'win-bath2']) expect(joins(id)).toContain('outside');
  });

  it("marks each wall as HDB's line weight has it", () => {
    for (const id of ['party-w', 'chute-s', 'chute-e', 'col-k', 's-bath1-s', 's-mbr-s', 's-pier']) expect(wall(id).kind, id).toBe('structural');
    const between = plan.walls.filter((w) => w.id.startsWith('p-'));
    expect(between.length).toBe(11);
    for (const w of between) expect(w.kind, w.id).toBe('partition');
    for (const id of ['p-bath2-w', 'p-bath1-w', 'p-baths', 's-bath1-s', 'bath-s', 'ensuite-e']) expect(wall(id).wet, id).toBe(true);
  });

  it('is the layout offered for a 4-room New Generation flat, as 225 Serangoon Ave 4 records them', () => {
    for (const areaSqm of [94, 96]) {
      const c = pickTemplates({ flatType: '4 ROOM', model: 'New Generation', areaSqm, leaseStart: 1985 })[0];
      expect(c.template.id).toBe('newgen-4room-94');
      expect(c.fit).toBe('good');
    }
    expect(templateById('newgen-4room-94')?.form).toBe('slab');
  });
});
