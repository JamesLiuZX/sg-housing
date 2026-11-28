import { describe, expect, it } from 'vitest';
import { frameOf, offsetPoly, pointInPoly, polyArea, wallOnEdge } from '../geometry';
import { mirror } from '../mirror';
import type { Wall } from '../types';
import { validatePlan } from '../validate';
import { pickTemplates } from './index';
import { point3room69 as plan } from './point3room69';

const wall = (id: string): Wall => plan.walls.find((w) => w.id === id)!;
/** A wall's face on the side of lower (`-1`) or higher (`1`) x or y, mm. */
const face = (id: string, side: -1 | 1) => {
  const w = wall(id);
  const along = w.a[0] === w.b[0] ? w.a[0] : w.a[1];
  return along + (side * w.t) / 2;
};
/** A wall's centreline, as the x of an upright wall or the y of a level one. */
const line = (id: string) => face(id, -1) + wall(id).t / 2;
/** Which rooms a door or opening joins, looking a little to either side of its middle. */
function joins(id: string): string[] {
  const o = plan.openings.find((x) => x.id === id)!;
  const f = frameOf(wall(o.wall));
  const u = o.at + o.w / 2;
  return [1, -1].map((s) => {
    const x = f.wall.a[0] + f.dx * u + f.nx * s * 400;
    const y = f.wall.a[1] + f.dy * u + f.ny * s * 400;
    const r = plan.rooms.find((rm) => pointInPoly(x, y, rm.poly));
    return r?.id ?? (plan.slabs.some((sl) => x > sl.rect[0] && x < sl.rect[2] && y > sl.rect[1] && y < sl.rect[3]) ? 'corridor' : 'outside');
  });
}

describe('3-room Model A, 2010s point block', () => {
  it('validates with nothing to report, and so does its mirror', () => {
    expect(validatePlan(plan)).toEqual([]);
    expect(validatePlan(mirror(plan))).toEqual([]);
  });

  it("rebuilds every dimension string on HDB's plan, between the faces HDB measured to", () => {
    // Across the top: the main bedroom's outer wall, the two bedrooms, the living room; 10125 overall.
    expect(face('mbr-w-rc', 1) - face('mbr-w-rc', -1)).toBe(300);
    expect(line('p-beds') - face('mbr-w-rc', 1)).toBe(2900);
    expect(face('br2-e', 1) - line('p-beds')).toBe(3600);
    expect(line('living-e') - face('br2-e', 1)).toBe(3325);
    expect(line('living-e') - face('mbr-w-rc', -1)).toBe(10125);
    // Down the left: bedrooms, bathrooms, kitchen and yard; 8450 overall to the kitchen's outer face.
    expect(face('p-baths-n', -1) - face('facade', -1)).toBe(3800);
    expect(face('p-baths-s', 1) - face('p-baths-n', -1)).toBe(2020);
    expect(face('back', -1) - face('p-baths-s', 1)).toBe(2380);
    expect(face('back', 1) - face('facade', -1)).toBe(8450);
    // Bedroom 2 and the passage below it.
    expect(face('p-br2-s', -1) - face('facade', -1)).toBe(2750);
    expect(face('p-baths-n', -1) - face('p-br2-s', -1)).toBe(1050);
    // The bathrooms and the shelter, from the inside of the outer wall to the shelter's outer face.
    expect(line('p-baths') - face('bath1-w', 1)).toBe(2300);
    expect(face('hs-w', -1) - line('p-baths')).toBe(1900);
    expect(face('hs-e', 1) - face('hs-w', -1)).toBe(2100);
    // The service yard and the kitchen.
    expect(line('p-yard-e') - face('yard-w', 1)).toBe(1200);
    expect(face('p-kitchen-e', 1) - line('p-yard-e')).toBe(3000);
    // The living room: 500 of bay window, then 5500 to the outside of the wall on the lift lobby (to the drawing's 35 mm).
    expect(Math.abs(face('front', 1) - face('bay', 1) - 6000)).toBeLessThanOrEqual(35);
  });

  it('keeps a real edge at every corner of its outer faces, as the floor slab and ceiling are built from them', () => {
    // The step between the main bedroom's outer wall and bath/WC 1's is 100 mm; their outer faces must not line up, or the edge between vanishes.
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

  it('covers its stated 69 m², bay window included', () => {
    const drawn = plan.rooms.reduce((s, r) => s + polyArea(r.poly), 0) / 1e6;
    expect(Math.abs(drawn - 69) / 69).toBeLessThanOrEqual(0.03);
  });

  it('is arranged as HDB drew it: bath/WC 1 off the main bedroom, the shelter opening into the kitchen', () => {
    expect(joins('door-bath1').sort()).toEqual(['bath1', 'mbr']);
    expect(joins('door-bath2').sort()).toEqual(['bath2', 'hall']);
    expect(joins('door-mbr').sort()).toEqual(['hall', 'mbr']);
    expect(joins('door-br2').sort()).toEqual(['br2', 'hall']);
    expect(joins('door-hs').sort()).toEqual(['kitchen', 'shelter']);
    expect(joins('door-yard').sort()).toEqual(['kitchen', 'yard']);
    expect(joins('open-kitchen').sort()).toEqual(['kitchen', 'living']);
    expect(joins('door-main').sort()).toEqual(['corridor', 'living']);
    // The air-conditioner ledge is reached through a window in the main bedroom, as the listing's photograph shows.
    expect(joins('win-ledge')).toContain('mbr');
    expect(plan.slabs.find((s) => s.id === 'ledge')).toBeDefined();
  });

  it('looks out on two sides: the bedrooms on the top facade, the living room through its bay window', () => {
    const facade = plan.openings.filter((o) => o.wall === 'facade').map((o) => o.room);
    expect(facade.sort()).toEqual(['br2', 'mbr']);
    const bay = plan.openings.find((o) => o.id === 'win-living')!;
    expect(bay.wall).toBe('bay');
    expect(bay.sill).toBe(500);
  });

  it("marks each wall as HDB's line weight has it", () => {
    for (const id of ['mbr-w-rc', 'bath1-w', 'br2-e', 'br2-e-out', 'living-e', 'back']) expect(wall(id).kind, id).toBe('structural');
    for (const id of ['hs-n', 'hs-e', 'hs-s', 'hs-w']) expect(wall(id).kind, id).toBe('shelter');
    const between = plan.walls.filter((w) => w.id.startsWith('p-'));
    expect(between.length).toBe(8);
    for (const w of between) expect(w.kind, w.id).toBe('partition');
  });

  it('is the layout offered for 55 Havelock Road, a 69 m² 3-room Model A of 2013 in a point block', () => {
    const c = pickTemplates({ flatType: '3 ROOM', model: 'Model A', areaSqm: 69, leaseStart: 2013, form: 'point' })[0];
    expect(c.template.id).toBe('point-3room-69');
    expect(c.fit).toBe('good');
  });
});
