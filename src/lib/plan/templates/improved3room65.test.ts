import { describe, expect, it } from 'vitest';
import { clearPoly, frameOf, offsetPoly, polyArea, wallOnEdge } from '../geometry';
import { mirror } from '../mirror';
import type { Wall } from '../types';
import { validatePlan } from '../validate';
import { improved3room65 as plan } from './improved3room65';
import { pickTemplates } from './index';

const wall = (id: string): Wall => plan.walls.find((w) => w.id === id)!;
const room = (id: string) => plan.rooms.find((r) => r.id === id)!;
/** A wall's face on the side of lower (`-1`) or higher (`1`) x or y, mm. */
const face = (id: string, side: -1 | 1) => {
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
/** Which rooms a door or opening joins, looking a little to either side of its middle. */
function joins(id: string): string[] {
  const o = plan.openings.find((x) => x.id === id)!;
  const f = frameOf(wall(o.wall));
  const u = o.at + o.w / 2;
  return [1, -1].map((s) => {
    const x = f.wall.a[0] + f.dx * u + f.nx * s * 300;
    const y = f.wall.a[1] + f.dy * u + f.ny * s * 300;
    const r = plan.rooms.find((rm) => {
      let inPoly = false;
      for (let i = 0, j = rm.poly.length - 1; i < rm.poly.length; j = i++) {
        const [xi, yi] = rm.poly[i];
        const [xj, yj] = rm.poly[j];
        if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inPoly = !inPoly;
      }
      return inPoly;
    });
    return r?.id ?? (plan.slabs.some((sl) => x > sl.rect[0] && x < sl.rect[2] && y > sl.rect[1] && y < sl.rect[3]) ? 'corridor' : 'outside');
  });
}

describe('3-room Improved, 1970s corridor block', () => {
  it('validates with nothing to report, and so does its mirror', () => {
    expect(validatePlan(plan)).toEqual([]);
    expect(validatePlan(mirror(plan))).toEqual([]);
  });

  it("rebuilds every dimension string on HDB's plan, between the faces HDB measured to", () => {
    // Across: party wall to party wall, and the line between the bedrooms and the living room and kitchen.
    expect(wall('party-e').a[0] - wall('party-w').a[0]).toBe(6096);
    expect(wall('p-bed1-e').a[0] - wall('party-w').a[0]).toBe(3162);
    expect(wall('party-e').a[0] - wall('p-bed1-e').a[0]).toBe(2934);
    // The utility room and the kitchen extension behind it.
    expect(inside('utility')).toEqual({ w: 2050, d: 2100 });
    expect(face('kext-e', -1) - face('util-e', -1)).toBe(1300);
    // The WC and bath block, from its outside face to the kitchen wall.
    expect(face('p-wcbath-e', -1) - face('wcbath-w', -1)).toBe(1562);
    // Down the bedroom side.
    expect(face('p-wcbath', -1) - face('back', -1)).toBe(1066);
    expect(face('p-bath-s', 1) - face('p-wcbath', -1)).toBe(1448);
    expect(inside('bed1').d).toBe(4000);
    expect(face('corridor', 1) - face('p-beds', -1)).toBe(4064);
    // Down the living room side.
    expect(face('p-kitchen-s', -1) - face('kext-n', 1)).toBe(5059);
    expect(face('corridor', 1) - face('p-kitchen-s', -1)).toBe(6312);
    // Overall, from the back of the utility room to the corridor: 12841 on the plan, whose back wall is 13 mm thicker.
    expect(Math.abs(face('corridor', 1) - face('util-n', -1) - 12841)).toBeLessThanOrEqual(15);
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

  it('covers its stated 65 m² and gives each room its real size', () => {
    const drawn = plan.rooms.reduce((s, r) => s + polyArea(r.poly), 0) / 1e6;
    expect(Math.abs(drawn - 65) / 65).toBeLessThanOrEqual(0.03);
    expect(inside('bed2').d).toBe(3814);
    expect(inside('living')).toEqual({ w: 2784, d: 6062 });
    expect(inside('wc')).toEqual({ w: 1462, d: 916 });
  });

  it('is arranged as a flat of its time: separate WC and bath off the kitchen, no household shelter', () => {
    expect(plan.rooms.some((r) => /shelter/i.test(r.name))).toBe(false);
    expect(plan.walls.some((w) => w.kind === 'shelter')).toBe(false);
    expect(joins('door-wc').sort()).toEqual(['kitchen', 'wc']);
    expect(joins('door-bath').sort()).toEqual(['bath', 'kitchen']);
    expect(joins('door-utility').sort()).toEqual(['kext', 'utility']);
    expect(joins('open-kitchen').sort()).toEqual(['kitchen', 'living']);
    expect(joins('door-bed1').sort()).toEqual(['bed1', 'living']);
    expect(joins('door-bed2').sort()).toEqual(['bed2', 'living']);
  });

  it('opens off the access balcony, with the living room and bedroom 2 looking onto it', () => {
    expect(joins('door-main').sort()).toEqual(['corridor', 'living']);
    const onCorridor = plan.openings.filter((o) => o.wall === 'corridor' && o.type === 'window').map((o) => o.room);
    expect(onCorridor.sort()).toEqual(['bed2', 'living']);
    // Bedroom 1, the WC and the bath look the other way, into the recess beside the flat.
    for (const id of ['win-bed1', 'win-wc', 'win-bath']) expect(joins(id)).toContain('outside');
  });

  it("marks each wall as HDB's line weight has it", () => {
    for (const id of ['party-e', 'party-w', 'chute-w', 'chute-s', 'back']) expect(wall(id).kind, id).toBe('structural');
    const between = plan.walls.filter((w) => w.id.startsWith('p-') || w.id === 'util-diag');
    expect(between.length).toBe(8);
    for (const w of between) expect(w.kind, w.id).toBe('partition');
    for (const id of ['p-wcbath-e', 'p-wcbath', 'p-bath-s', 'wcbath-w']) expect(wall(id).wet, id).toBe(true);
  });

  it('is the layout offered for a 3-room Improved flat of the 1970s', () => {
    const c = pickTemplates({ flatType: '3 ROOM', model: 'Improved', areaSqm: 65, leaseStart: 1977 })[0];
    expect(c.template.id).toBe('improved-3room-65');
    expect(c.fit).toBe('good');
  });
});
