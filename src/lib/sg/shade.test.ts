import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { lookupDemo } from '../data/demo';
import { facadeFacing, facades } from '../data/facades';
import { knownNeighbourHeights } from '../data/neighbours';
import type { Block, Facade, Neighbour, Part, Ring } from '../data/types';
import { placeSite } from '../engine/placement';
import { floorY, roofY } from '../engine/site';
import { mainFacade, northForFacing } from '../plan/facing';
import { boundsOf } from '../plan/geometry';
import { mirror } from '../plan/mirror';
import { templateById, templates } from '../plan/templates';
import type { Plan } from '../plan/types';
import {
  NEAR,
  PARAPET,
  floorHeight,
  openScene,
  placeFlat,
  roofHeight,
  roomsAt,
  shadeScene,
  shutWindows,
  sunDay,
  windowsAt,
  type ShadeInput,
  type ShadeScene
} from './shade';
import { layoutFor } from '../ui/candidates';
import { flatOptions, usualOption } from '../ui/place';
import { roomSunForDay, sunAt, type Sun } from './solar';

const DEG = Math.PI / 180;
const UP = new THREE.Vector3(0, 1, 0);
const HERO = templateById('bto-4room-93')!.plan;

/** The flat's own frame, exactly as the scene builder draws it. */
function toWorldOf(plan: Plan): (x: number, y: number) => [number, number] {
  const b = boundsOf(plan);
  const cx = (b.minX + b.maxX) / 2;
  const cy = (b.minY + b.maxY) / 2;
  return (x, y) => [(x - cx) / 1000, (y - cy) / 1000];
}

/** A 64 by 16 m slab, counter-clockwise, whose first long side looks out on `bearing` (as in placement.test.ts). */
function slab(bearing: number): Ring {
  const corners: [number, number][] = [
    [-32, 8],
    [-32, -8],
    [32, -8],
    [32, 8]
  ];
  const a = -(bearing - 180) * DEG;
  return corners.map(([x, y]) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)]);
}

function rect(x0: number, y0: number, x1: number, y1: number): Ring {
  return [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1]
  ];
}

function area(r: Ring): number {
  let s = 0;
  for (let i = 0; i < r.length; i++) s += r[i][0] * r[(i + 1) % r.length][1] - r[(i + 1) % r.length][0] * r[i][1];
  return Math.abs(s) / 2;
}

function footprint(parts: Part[]) {
  const xs = parts.flatMap((p) => p.outer.map((q) => q[0]));
  const ys = parts.flatMap((p) => p.outer.map((q) => q[1]));
  const a = parts.reduce((t, p) => t + area(p.outer) - p.holes.reduce((h, r) => h + area(r), 0), 0);
  return { parts, area: a, bounds: { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) } };
}

function neighbour(postal: string, blk: string, outer: Ring, gap: number): Neighbour {
  return { postal, blk, gap, footprint: footprint([{ outer, holes: [] }]) };
}

function blockOf(parts: Part[], neighbours: Neighbour[] = []): Block {
  return { postal: '100001', blk: '1', lat: 1.35, lng: 103.8, footprint: footprint(parts), neighbours };
}

/** The hero flat on a side of a block, its plan turned so its living room looks out of that side. */
function scene(block: Block, facade: Facade, storey: number, extra: Partial<ShadeInput> = {}): ShadeScene {
  const plan = extra.plan ?? HERO;
  return shadeScene({
    block,
    storeys: 20,
    storeysKnown: true,
    neighbourStoreys: {},
    plan,
    bearing: northForFacing(plan, facade.bearing),
    storey,
    facade,
    along: 0.5,
    ...extra
  });
}

const sun = (azimuthDeg: number, altitudeDeg: number): Sun => ({ azimuth: azimuthDeg * DEG, altitude: altitudeDeg * DEG });

/** The living room's window that faces the side the flat was placed on. */
function livingWindow(s: ShadeScene, bearing: number) {
  const w = s.windows.find((x) => x.room === 'living' && Math.abs(((x.aspect.bearing - bearing + 540) % 360) - 180) < 1e-6);
  expect(w).toBeTruthy();
  return w!;
}

describe('heights, as the block stage draws them', () => {
  it('puts floors and roofs where engine/site.ts does', () => {
    for (const n of [1, 2, 3, 12, 30, 40]) {
      expect(floorHeight(n)).toBeCloseTo(floorY(n), 9);
      expect(roofHeight(n)).toBeCloseTo(roofY(n), 9);
    }
    // A 40-storey block: void deck, 39 floors of 2.8 m, and the parapet.
    expect(roofHeight(40) + PARAPET).toBeCloseTo(3.6 + 38 * 2.8 + 2.8 + 1.1, 9);
  });
});

describe('the flat stood in its block', () => {
  const plans: Plan[] = templates.flatMap((t) => [t.plan, mirror(t.plan)]);
  for (const plan of plans) {
    it(`${plan.id}: every window where placeSite puts it`, () => {
      for (const bearing of [0, 90, 181, 250.3]) {
        for (const along of [0, 0.3, 1]) {
          const facade = facadeFacing(facades(slab(bearing)), bearing)!;
          const north = northForFacing(plan, facade.bearing);
          const storey = 9;
          const engine = placeSite(plan, north, { storey, facade, along }, toWorldOf(plan));
          const mine = placeFlat(plan, north, facade, along, storey);
          expect(mine.along).toBeCloseTo(engine.along, 9);
          expect(mine.floor).toBeCloseTo(floorY(storey), 9);
          const toWorld = toWorldOf(plan);
          const inverse = new THREE.Matrix4().makeRotationAxis(UP, engine.yaw).setPosition(engine.offset).invert();
          for (const [x, y] of plan.outline) {
            const [wx, wz] = toWorld(x, y);
            // The world point back into the site frame: x east, y up, z south.
            const site = new THREE.Vector3(wx, 0, wz).applyMatrix4(inverse);
            const [e, n] = mine.toGround(x, y);
            expect(e).toBeCloseTo(site.x, 6);
            expect(n).toBeCloseTo(-site.z, 6);
            expect(site.y).toBeCloseTo(floorY(storey), 6);
            const [px, py] = mine.toPlan(e, n);
            expect(px).toBeCloseTo(x, 4);
            expect(py).toBeCloseTo(y, 4);
          }
        }
      }
    });
  }
});

describe('a building whose kind is not on record', () => {
  it('has a parapet only where the drawing gives it one: a slab of flats, never a car park’s deep plan', () => {
    // 10 m deep, 2,000 m²: a slab of flats. 40 by 80 m, 20 m deep at its middle: a car park's plan.
    const slabNb = neighbour('100002', '2', rect(-48, -100, -38, 100), 30);
    const deck = neighbour('100003', '3', rect(-100, -40, -60, 40), 52);
    const block = blockOf([{ outer: slab(270), holes: [] }], [slabNb, deck]);
    const west = facadeFacing(facades(block.footprint), 270)!;
    const s = scene(block, west, 5, { neighbourStoreys: { '100002': 20, '100003': 20 } });
    const top = (postal: string) => s.buildings.find((b) => b.postal === postal)!.top;
    expect(top('100002')).toBeCloseTo(roofHeight(20) + PARAPET, 9);
    expect(top('100003')).toBeCloseTo(roofHeight(20), 9);
  });
});

describe('a wall of known height at a known distance', () => {
  // A west-facing slab, its long side on x = -8; 30 m to the west a 200 m wall of a block, 10 m deep, 20 storeys.
  const wall = neighbour('100002', '2', rect(-48, -100, -38, 100), 30);
  const block = blockOf([{ outer: slab(270), holes: [] }], [wall]);
  const west = facadeFacing(facades(block.footprint), 270)!;
  const top = roofHeight(20) + PARAPET;

  /** The share of a window's points that clear the wall's top with the sun due west at this altitude, by hand. */
  function byHand(points: [number, number, number][], altitudeDeg: number): number {
    const clear = points.filter(([e, , z]) => z + (e - -38) * Math.tan(altitudeDeg * DEG) >= top);
    return clear.length / points.length;
  }

  it('shades the 5th storey below the angle to the wall top, and not above it', () => {
    const s = scene(block, west, 5, { neighbourStoreys: { '100002': 20 } });
    const w = livingWindow(s, 270);
    // The middle of the glass, 30 m from the wall, about 14 m up: the wall's top is 56° above it.
    const zMid = w.points.reduce((t, p) => t + p[2], 0) / w.points.length;
    const dist = w.points[0][0] - -38;
    expect(dist).toBeGreaterThan(29.9);
    expect(dist).toBeLessThan(30.1);
    const critical = Math.atan((top - zMid) / dist) / DEG;
    expect(critical).toBeGreaterThan(54);
    expect(critical).toBeLessThan(58);

    for (const alt of [critical - 6, critical - 1, critical + 1, critical + 6]) {
      const at = windowsAt(s, sun(270, alt)).find((x) => x.id === w.id)!;
      expect(at.lit).toBeCloseTo(byHand(w.points, alt), 9);
    }
    const low = windowsAt(s, sun(270, critical - 6)).find((x) => x.id === w.id)!;
    expect(low.lit).toBe(0);
    expect(low.by?.postal).toBe('100002');
    expect(low.by?.known).toBe(true);
    expect(low.guess).toBe(false);
    const high = windowsAt(s, sun(270, critical + 6)).find((x) => x.id === w.id)!;
    expect(high.lit).toBe(1);
    expect(high.by).toBeNull();
  });

  it('leaves a flat above the wall in sun however low the sun is', () => {
    const s = scene(block, west, 25, { neighbourStoreys: { '100002': 20 } });
    expect(floorHeight(25)).toBeGreaterThan(top);
    const w = livingWindow(s, 270);
    expect(windowsAt(s, sun(270, 4)).find((x) => x.id === w.id)!.lit).toBe(1);
  });

  it('says nothing of a sun behind the window', () => {
    const s = scene(block, west, 5, { neighbourStoreys: { '100002': 20 } });
    const w = livingWindow(s, 270);
    const at = windowsAt(s, sun(90, 20)).find((x) => x.id === w.id)!;
    expect(at.reach).toBe(0);
    expect(at.by).toBeNull();
    expect(shutWindows(windowsAt(s, sun(90, 20)))).not.toContain(w.id);
  });

  it('names the room, and shuts the window in the model, while the wall shades it', () => {
    const s = scene(block, west, 5, { neighbourStoreys: { '100002': 20 } });
    const w = livingWindow(s, 270);
    const now = windowsAt(s, sun(270, 30));
    expect(shutWindows(now)).toContain(w.id);
    const living = roomsAt(now).find((r) => r.room === 'living')!;
    expect(living.sun).toBe(false);
    expect(living.by?.blk).toBe('2');
  });

  it('works with a height that is only estimated, and says so', () => {
    // No record: the model stands the wall at a typical 12 storeys.
    const s = scene(block, west, 5);
    const w = livingWindow(s, 270);
    const low = windowsAt(s, sun(270, 20)).find((x) => x.id === w.id)!;
    expect(low.by?.storeys).toBe(12);
    expect(low.by?.known).toBe(false);
    expect(low.guess).toBe(true);
    // Over a 12-storey wall the sun gets in, but the answer still rests on the estimate.
    const high = windowsAt(s, sun(270, 50)).find((x) => x.id === w.id)!;
    expect(high.lit).toBe(1);
    expect(high.guess).toBe(true);
  });
});

describe('a gap between two blocks', () => {
  // Two 50 m blocks 30 m west of the slab, with 20 m of open ground between them, straight out from the middle of the side.
  const north = neighbour('100003', '3', rect(-48, 10, -38, 60), 30);
  const south = neighbour('100004', '4', rect(-48, -60, -38, -10), 30);
  const block = blockOf([{ outer: slab(270), holes: [] }], [north, south]);
  const west = facadeFacing(facades(block.footprint), 270)!;
  const s = scene(block, west, 3, { neighbourStoreys: { '100003': 30, '100004': 30 } });
  const w = livingWindow(s, 270);
  const y = w.points.reduce((t, p) => t + p[1], 0) / w.points.length;

  it('lets a low sun through the gap', () => {
    expect(Math.abs(y)).toBeLessThan(8);
    expect(windowsAt(s, sun(270, 8)).find((x) => x.id === w.id)!.lit).toBe(1);
  });

  it('and stops it once it comes round behind either block', () => {
    // 30° off due west, the line to the sun meets the blocks' line 30 m out about 17 m along: well inside one block or the other.
    const at = windowsAt(s, sun(300, 8)).find((x) => x.id === w.id)!;
    expect(at.lit).toBe(0);
    expect(at.by?.postal).toBe('100003');
    expect(windowsAt(s, sun(240, 8)).find((x) => x.id === w.id)!.by?.postal).toBe('100004');
  });
});

describe("the flat's own block", () => {
  it('shades a window across a courtyard', () => {
    // A 60 m square block round a 30 m courtyard; the flat on the courtyard's west side, looking east into it.
    const outer = rect(-30, -30, 30, 30);
    const hole = rect(-15, -15, 15, 15).reverse();
    const block = blockOf([{ outer, holes: [hole] }]);
    const inner = facades(block.footprint).filter((f) => f.ring === 1);
    const facade = facadeFacing(inner, 90)!;
    expect(Math.abs(facade.bearing - 90)).toBeLessThan(1e-6);
    const s = scene(block, facade, 3, { storeys: 12 });
    const w = livingWindow(s, 90);
    // The far side of the courtyard, 30 m off, stands 35.5 m: about 43° above a window on the 3rd storey.
    const zMid = w.points.reduce((t, p) => t + p[2], 0) / w.points.length;
    const critical = Math.atan((roofHeight(12) + PARAPET - zMid) / 30) / DEG;
    expect(critical).toBeGreaterThan(40);
    expect(critical).toBeLessThan(45);
    const low = windowsAt(s, sun(90, critical - 5)).find((x) => x.id === w.id)!;
    expect(low.lit).toBe(0);
    expect(low.by?.own).toBe(true);
    expect(windowsAt(s, sun(90, critical + 5)).find((x) => x.id === w.id)!.lit).toBe(1);
  });

  it('shades a window from the other wing of an L, and not from the open side', () => {
    // Two 16 m deep arms meeting at the origin: one running east, one running north.
    const outer: Ring = [
      [0, 0],
      [60, 0],
      [60, 16],
      [16, 16],
      [16, 60],
      [0, 60]
    ];
    const block = blockOf([{ outer, holes: [] }]);
    // The east arm's north face, from the inner corner out to its end, looking north.
    const facade = facades(block.footprint).find((f) => Math.abs(f.bearing) < 1e-6 && f.mid[0] > 30)!;
    expect(facade).toBeTruthy();
    const s = scene(block, facade, 4, { storeys: 20 });
    s.windows.forEach((w) => expect(w.points.length).toBe(4));
    const w = livingWindow(s, 0);
    // The other arm stands to the north-west, the open estate to the north-east.
    const nw = windowsAt(s, sun(315, 30)).find((x) => x.id === w.id)!;
    expect(nw.by?.own).toBe(true);
    expect(windowsAt(s, sun(45, 30)).find((x) => x.id === w.id)!.lit).toBe(1);
  });

  it('does not let the block shade the windows on its open side', () => {
    // A plain slab and nothing round it: a window on its west side is never stopped, whatever the sun does.
    const block = blockOf([{ outer: slab(270), holes: [] }]);
    const s = scene(block, facadeFacing(facades(block.footprint), 270)!, 10);
    const west = new Set(s.windows.filter((w) => Math.abs(((w.aspect.bearing - 270 + 540) % 360) - 180) < 1e-6).map((w) => w.id));
    expect(west.size).toBeGreaterThan(1);
    for (let az = 195; az <= 345; az += 15)
      for (const alt of [5, 25, 45, 65])
        for (const w of windowsAt(s, sun(az, alt))) {
          if (west.has(w.id)) expect(w.by).toBeNull();
        }
    // The near zone is wider than the steps the facade line runs through (data/facades.ts).
    expect(NEAR).toBeGreaterThan(2.5);
  });
});

describe('a real case: Blk 440A Clementi Ave 3, from the bundled snapshot', () => {
  const look = lookupDemo();
  const block = look.block.data;
  const known = knownNeighbourHeights(block);
  const plan = layoutFor(usualOption(look, flatOptions(look)), look).candidate!.template.plan;
  // The side that looks NNW, over the car park towards Blk 440B and 440C.
  const side = facades(block.footprint).reduce((a, b) => (Math.abs(b.bearing - 328) < Math.abs(a.bearing - 328) ? b : a));
  const at = (storey: number) =>
    shadeScene({
      block,
      storeys: look.facts.data.storeys,
      storeysKnown: true,
      neighbourStoreys: known.storeys,
      neighbourKinds: Object.fromEntries(known.found.map((h) => [h.postal, h.kind])),
      plan,
      bearing: northForFacing(plan, side.bearing),
      storey,
      facade: side,
      along: 0.5
    });
  const june = { year: 2026, month: 5, day: 21 };

  it('knows every neighbour it counts', () => {
    expect(Math.round(side.bearing)).toBe(328);
    const s = at(25);
    expect(s.buildings[0].own).toBe(true);
    expect(s.buildings[0].storeys).toBe(30);
    expect(s.buildings.find((b) => b.blk === '440B')).toMatchObject({ storeys: 40, known: true, kind: 'residential' });
    expect(s.buildings.find((b) => b.blk === '440')).toMatchObject({ storeys: 3, known: true, kind: 'carpark' });
  });

  it('on the 25th storey, Blk 440B takes the June afternoon sun off the living room', () => {
    const s = at(25);
    const living = sunDay(s, june).rooms.find((r) => r.room === 'living')!;
    // Direct sun from early afternoon, as the sun comes round from the north...
    expect(living.spans.length).toBe(1);
    const [from, to] = living.spans[0];
    expect(from).toBeGreaterThan(13 * 60);
    expect(from).toBeLessThan(14 * 60);
    // ...until Blk 440B, 40 storeys and 20 m off to the west-north-west, stands in its way, until sunset.
    expect(to).toBeGreaterThan(16 * 60);
    expect(to).toBeLessThan(17 * 60);
    expect(living.shaded.map((x) => x.by.blk)).toEqual(['440B']);
    expect(living.shaded[0].from).toBe(to);
    expect(living.shaded[0].to).toBeGreaterThan(19 * 60);
    expect(living.guess).toBe(false);

    // And that matches the map: at that moment the sun is behind 440B as the window sees it, and below its top.
    const win = s.windows.find((w) => w.room === 'living' && Math.abs(w.aspect.bearing - side.bearing) < 1)!;
    const [e, n, z] = win.points[0];
    const b440 = block.neighbours.find((x) => x.blk === '440B')!;
    const angles = b440.footprint.parts[0].outer.map(([x, y]) => (Math.atan2(x - e, y - n) / DEG + 360) % 360);
    const sunThen = sunAt(june, to);
    const az = sunThen.azimuth / DEG;
    expect(az).toBeGreaterThan(Math.min(...angles));
    expect(az).toBeLessThan(Math.max(...angles));
    const nearest = Math.min(...b440.footprint.parts[0].outer.map(([x, y]) => Math.hypot(x - e, y - n)));
    expect(Math.tan(sunThen.altitude)).toBeLessThan((roofHeight(40) + PARAPET - z) / nearest);
  });

  it('on the 3rd storey, the car park standing against the block takes it earlier', () => {
    const high = sunDay(at(25), june).rooms.find((r) => r.room === 'living')!;
    const low = sunDay(at(3), june).rooms.find((r) => r.room === 'living')!;
    expect(low.minutes).toBeLessThan(high.minutes);
    expect(low.shaded.map((x) => x.by.blk)).toContain('440');
    expect(low.shaded[low.shaded.length - 1].by.kind).toBe('carpark');
  });
});

describe('the day, with nothing round the flat', () => {
  it('agrees exactly with roomSunForDay', () => {
    for (const t of templates) {
      for (const bearing of [0, 115, 295]) {
        for (const month of [2, 5, 11]) {
          const date = { year: 2026, month, day: 21 };
          const day = sunDay(openScene(t.plan, bearing), date);
          const before = roomSunForDay(t.plan, bearing, date);
          expect(day.rooms.map((r) => ({ room: r.room, spans: r.spans, reach: r.reach }))).toEqual(before.map((r) => ({ room: r.room, spans: r.spans, reach: r.reach })));
          for (const r of day.rooms) expect(r.shaded).toEqual([]);
          expect(day.shade).toEqual([]);
        }
      }
    }
  });

  it('keeps the flat-wide spans, the peak and the calm hour consistent with the rooms', () => {
    // The hero turned so its living room looks WNW, at 295°.
    const north = northForFacing(HERO, 295);
    expect(mainFacade({ ...HERO, north })!.bearing).toBeCloseTo(295, 6);
    const day = sunDay(openScene(HERO, north), { year: 2026, month: 5, day: 21 });
    const any = day.rooms.flatMap((r) => r.spans);
    expect(day.sun.length).toBeGreaterThan(0);
    for (const [a, b] of day.sun) {
      expect(b).toBeGreaterThan(a);
      expect(any.some(([x, y]) => x <= a && y > a)).toBe(true);
    }
    // A WNW living room in June: the most sun comes in through the afternoon.
    expect(day.peak!.minutes).toBeGreaterThan(14 * 60);
    expect(day.calm).not.toBeNull();
    expect(day.calm!).toBeGreaterThanOrEqual(9 * 60);
    expect(day.calm!).toBeLessThanOrEqual(17 * 60);
  });
});
