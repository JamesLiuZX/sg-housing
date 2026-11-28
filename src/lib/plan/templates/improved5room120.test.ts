import { describe, expect, it } from 'vitest';
import { clearPoly, frameOf, offsetPoly, pointInPoly, polyArea, wallOnEdge } from '../geometry';
import { mirror } from '../mirror';
import type { Wall } from '../types';
import { validatePlan } from '../validate';
import { improved5room120 as plan } from './improved5room120';
import { pickTemplates } from './index';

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
/** Which rooms a door, doorway or window joins, looking a little to either side of its middle. */
function joins(id: string): string[] {
  const o = plan.openings.find((x) => x.id === id)!;
  const f = frameOf(wall(o.wall));
  const u = o.at + o.w / 2;
  return [1, -1].map((s) => {
    const x = f.wall.a[0] + f.dx * u + f.nx * s * 300;
    const y = f.wall.a[1] + f.dy * u + f.ny * s * 300;
    const r = plan.rooms.find((rm) => pointInPoly(x, y, rm.poly));
    return r?.id ?? (plan.slabs.some((sl) => sl.id === 'corridor' && x > sl.rect[0] && x < sl.rect[2] && y > sl.rect[1] && y < sl.rect[3]) ? 'corridor' : 'outside');
  });
}

describe('5-room Improved, late-1990s corridor block', () => {
  it('validates with nothing to report, and so does its mirror', () => {
    expect(validatePlan(plan)).toEqual([]);
    expect(validatePlan(mirror(plan))).toEqual([]);
  });

  it("rebuilds every dimension string on HDB's plan, between the faces HDB measured to", () => {
    // Across the rear: inside the side walls, and bedroom 2 to the partition between the bedrooms.
    expect(face('side-e', -1) - face('side-w', 1)).toBe(10600);
    expect(face('p-beds', 0) - face('side-w', 1)).toBe(5600);
    expect(face('side-e', -1) - face('p-beds', 0)).toBe(5000);
    // The main bedroom to the bathrooms' wall, and the study to the end wall.
    expect(face('p-bath1-w', 0) - face('side-w', 1)).toBe(2400);
    expect(face('side-e', 0) - face('p-study-w', 0)).toBe(3000);
    // Along the corridor side: service balcony, kitchen to the passage, the shelter, the entrance to the end wall's outer face.
    expect(face('p-yard-e', 0) - face('yard-w', 1)).toBe(1750);
    expect(face('p-baths-e', 1) - face('p-yard-e', 0)).toBe(3300);
    expect(face('hs-e', 1) - face('p-baths-e', 1)).toBe(3700);
    expect(face('side-e', 1) - face('hs-e', 1)).toBe(2000);
    expect(face('hs-e', 1) - face('hs-w', -1)).toBe(4000);
    // Down the left: bedroom 2, the main bedroom, the bathrooms' band.
    expect(face('s-mbr-n', 0) - face('back', -1)).toBe(3000);
    expect(face('s-mbr-s', 0) - face('s-mbr-n', 0)).toBe(3300);
    expect(face('recess-s', 0) - face('s-mbr-s', 0)).toBe(3100);
    // Down the right, the drawing puts bedroom 3 and the study in line with bedroom 2 and the main bedroom. The chain
    // there (3300 | 3300 | 5600) does not meet these walls: its ticks stand 300 mm below them on the drawing itself.
    expect(face('s-bed3-s', 0)).toBe(face('s-mbr-n', 0));
    expect(face('s-study-s', 0)).toBe(face('s-mbr-s', 0));
    expect(face('s-study-s', 0) - face('s-bed3-s', 0)).toBe(3300);
    // Beside the bathrooms: Bath/WC 1 and 2, and the 800 mm passage to the shelter.
    expect(face('p-baths', 0) - face('s-bath1-n', 0)).toBe(1700);
    expect(face('p-bath2-s', 0) - face('p-baths', 0)).toBe(1600);
    expect(face('hs-n', -1) - face('p-bath2-s', 1)).toBe(800);
    // The plan is a photograph of a paper copy, and its two side chains disagree by 100 mm at the corridor wall
    // (12100 on the left, 12200 on the right): the strings that end there hold to within 50 mm.
    expect(Math.abs(face('kitchen-s', 0) - face('recess-s', 0) - 2700)).toBeLessThanOrEqual(50);
    expect(Math.abs(face('hs-s', 1) - face('hs-n', -1) - 1700)).toBeLessThanOrEqual(50);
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

  it('covers its stated 120 m² and gives each room its real size', () => {
    const drawn = plan.rooms.reduce((s, r) => s + polyArea(r.poly), 0) / 1e6;
    expect(Math.abs(drawn - 120) / 120).toBeLessThanOrEqual(0.03);
    // HDB counts the floor inside the outer walls: measured that way the drawing gives 120 m² too.
    const shell = (10600 * (face('kitchen-s', -1) - face('back', 1)) - (face('recess-e', 0) - face('side-w', 1)) * (face('recess-s', -1) - face('recess-n', 1))) / 1e6;
    expect(Math.abs(shell - 120)).toBeLessThanOrEqual(1);
    expect(inside('bed2').w).toBe(5550);
    expect(inside('mbr')).toEqual({ w: 4950, d: 3150 });
    expect(inside('study')).toEqual({ w: 2875, d: 3200 });
    expect(inside('yard').w).toBe(1700);
    expect(inside('shelter').w).toBe(3600);
  });

  it('is arranged as HDB built it: a lobby to bedrooms 2 and 3, an open study, a dressing area to Bath/WC 1', () => {
    expect(joins('door-bed2').sort()).toEqual(['bed2', 'hall']);
    expect(joins('door-bed3').sort()).toEqual(['bed3', 'hall']);
    expect(joins('door-mbr').sort()).toEqual(['living', 'mbr']);
    expect(joins('door-dress').sort()).toEqual(['dress', 'mbr']);
    expect(joins('door-bath1').sort()).toEqual(['bath1', 'dress']);
    expect(joins('door-bath2').sort()).toEqual(['bath2', 'kitchen']);
    expect(joins('door-yard').sort()).toEqual(['kitchen', 'yard']);
    // The study is a study: open to the dining end, with no door.
    const study = plan.openings.find((o) => o.id === 'open-study')!;
    expect(study.type).toBe('open');
    expect(joins('open-study').sort()).toEqual(['living', 'study']);
    expect(plan.openings.some((o) => o.type === 'door' && joins(o.id).includes('study'))).toBe(false);
  });

  it('has its household shelter by the kitchen, closed in shelter walls, its steel door opening outward', () => {
    expect(room('shelter').name).toMatch(/household shelter/i);
    for (const id of ['hs-n', 'hs-w', 'hs-e', 'hs-s']) expect(wall(id).kind, id).toBe('shelter');
    expect(joins('door-hs').sort()).toEqual(['living', 'shelter']);
    expect(plan.openings.find((o) => o.id === 'door-hs')).toMatchObject({ leaf: 'steel', into: -1 });
  });

  it('opens off the common corridor into the living and dining room, and keeps its air-con ledge in the recess', () => {
    expect(joins('door-main').sort()).toEqual(['corridor', 'living']);
    expect(plan.openings.filter((o) => o.type === 'door')[0].id).toBe('door-main');
    for (const id of ['win-bath1', 'win-bath2']) expect(joins(id)).toContain('outside');
    const ledge = plan.slabs.find((s) => s.id === 'ledge')!;
    const compressors = plan.items.filter((it) => it.kind === 'compressor');
    expect(compressors.length).toBe(2);
    for (const c of compressors) expect(c.x > ledge.rect[0] && c.x < ledge.rect[2] && c.y > ledge.rect[1] && c.y < ledge.rect[3]).toBe(true);
  });

  it("marks each wall as HDB's line weight has it", () => {
    for (const id of ['s-mbr-n', 's-bed3-s', 's-study-s', 's-mbr-s', 's-bath1-n', 's-col']) expect(wall(id).kind, id).toBe('structural');
    const between = plan.walls.filter((w) => w.id.startsWith('p-'));
    expect(between.length).toBe(14);
    for (const w of between) expect(w.kind, w.id).toBe('partition');
    for (const id of ['p-bath1-w', 'p-baths', 'p-baths-e', 'p-bath2-s', 's-bath1-n', 'recess-e']) expect(wall(id).wet, id).toBe(true);
  });

  it('is the layout offered for a 5-room Improved of the late 1990s, and only that', () => {
    for (const areaSqm of [120, 121, 122]) {
      const c = pickTemplates({ flatType: '5 ROOM', model: 'Improved', areaSqm, leaseStart: 1999, form: 'slab' })[0];
      expect(c.template.id).toBe('improved-5room-120');
      expect(c.fit).toBe('good');
    }
    // The current BTO 5-room keeps its own flats.
    expect(pickTemplates({ flatType: '5 ROOM', model: 'Improved', areaSqm: 113, leaseStart: 2019 })[0].template.id).toBe('bto-5room-113');
    // An older 5-room Improved, with a plain store where this one has its shelter, is offered it as the closest, saying why.
    const older = pickTemplates({ flatType: '5 ROOM', model: 'Improved', areaSqm: 121, leaseStart: 1990 })[0];
    expect(older.template.id).toBe('improved-5room-120');
    expect(older.fit).not.toBe('good');
    expect(older.reason).toBe('Drawn for a flat from 1998 to 2002; this one is from 1990.');
  });
});
