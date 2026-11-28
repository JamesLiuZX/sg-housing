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
  FLOOR_SLAB,
  NEAR,
  PARAPET,
  STOREY_HEIGHT,
  blockersOf,
  corridorRoofs,
  floorHeight,
  isCorridorAbove,
  onCorridor,
  openScene,
  placeFlat,
  roofHeight,
  roomsAt,
  shadeScene,
  shutWindows,
  sunDay,
  underRoof,
  windowsAt,
  type Blocker,
  type Building,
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

/** The building that stops the sun, or null when nothing does or the corridor above does. */
const building = (b: Blocker | null | undefined): Building | null => (b && !isCorridorAbove(b) ? b : null);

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
    expect(building(low.by)?.postal).toBe('100002');
    expect(building(low.by)?.known).toBe(true);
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
    expect(building(living.by)?.blk).toBe('2');
  });

  it('works with a height that is only estimated, and says so', () => {
    // No record: the model stands the wall at a typical 12 storeys.
    const s = scene(block, west, 5);
    const w = livingWindow(s, 270);
    const low = windowsAt(s, sun(270, 20)).find((x) => x.id === w.id)!;
    expect(building(low.by)?.storeys).toBe(12);
    expect(building(low.by)?.known).toBe(false);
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
    expect(building(at.by)?.postal).toBe('100003');
    expect(building(windowsAt(s, sun(240, 8)).find((x) => x.id === w.id)!.by)?.postal).toBe('100004');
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
    expect(building(low.by)?.own).toBe(true);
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
    expect(building(nw.by)?.own).toBe(true);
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
    expect(living.shaded.map((x) => building(x.by)?.blk)).toEqual(['440B']);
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
    expect(low.shaded.map((x) => building(x.by)?.blk)).toContain('440');
    expect(building(low.shaded[low.shaded.length - 1].by)?.kind).toBe('carpark');
  });
});

describe('the day, with nothing round the flat', () => {
  it('agrees exactly with roomSunForDay, but for the rooms whose windows open onto a common corridor', () => {
    const onIt: string[] = [];
    for (const t of templates) {
      const corridor = new Set(t.plan.openings.filter((o) => onCorridor(t.plan, o)).map((o) => o.room!));
      if (corridor.size) onIt.push(t.id);
      for (const bearing of [0, 115, 295]) {
        for (const month of [2, 5, 11]) {
          const date = { year: 2026, month, day: 21 };
          const day = sunDay(openScene(t.plan, bearing), date);
          const before = roomSunForDay(t.plan, bearing, date);
          const plain = (rooms: { room: string; spans: [number, number][]; reach: number }[]) =>
            rooms.filter((r) => !corridor.has(r.room)).map((r) => ({ room: r.room, spans: r.spans, reach: r.reach }));
          expect(plain(day.rooms)).toEqual(plain(before));
          for (const r of day.rooms) {
            if (!corridor.has(r.room)) {
              expect(r.shaded).toEqual([]);
              continue;
            }
            // Under the corridor above a room never has more sun than before, and what it loses, the corridor above takes.
            const was = before.find((x) => x.room === r.room)!.spans;
            for (const [a, b] of r.spans) expect(was.some(([x, y]) => x <= a && b <= y)).toBe(true);
            for (const sp of r.shaded) expect(isCorridorAbove(sp.by)).toBe(true);
          }
          // A layout with no window on a corridor gives exactly the day it gave before.
          if (!corridor.size) expect(day.shade).toEqual([]);
        }
      }
    }
    expect(onIt.sort()).toEqual(['improved-3room-65', 'open-4room-93']);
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

describe('the corridor above', () => {
  /**
   * A 6 by 5 m flat with north up the page: a living room along a common corridor on its south side, its window
   * 1.2 m wide from 1.0 to 2.1 m, and a bedroom with a window to the north. The corridor runs 7 m along the flat,
   * half a metre past it each side, and 1.4 m out from the wall's outer face; its parapet stands at the edge.
   */
  const CORRIDOR: Plan = {
    id: 'test-corridor',
    title: 'Corridor flat',
    subtitle: 'For the tests',
    areaSqm: 30,
    height: 2600,
    north: 0,
    outline: [
      [0, 0],
      [6000, 0],
      [6000, 5000],
      [0, 5000]
    ],
    entry: { x: 3000, y: 4000, face: 'N' },
    walls: [
      { id: 'n', a: [0, 0], b: [6000, 0], t: 200, kind: 'external' },
      { id: 'e', a: [6000, 0], b: [6000, 5000], t: 200, kind: 'external' },
      { id: 'corridor', a: [6000, 5000], b: [0, 5000], t: 200, kind: 'external' },
      { id: 'w', a: [0, 5000], b: [0, 0], t: 200, kind: 'external' },
      { id: 'mid', a: [0, 2500], b: [6000, 2500], t: 100, kind: 'partition' },
      { id: 'corridor-parapet', a: [6500, 6500], b: [-500, 6500], t: 120, kind: 'parapet', h: 1050 }
    ],
    openings: [
      { id: 'win-c', wall: 'corridor', at: 2400, w: 1200, type: 'window', sill: 1000, head: 2100, room: 'living' },
      { id: 'win-n', wall: 'n', at: 2400, w: 1200, type: 'window', sill: 1000, head: 2100, room: 'bed' }
    ],
    rooms: [
      { id: 'living', name: 'Living', finish: 'porcelain', poly: [[0, 2500], [6000, 2500], [6000, 5000], [0, 5000]] },
      { id: 'bed', name: 'Bedroom 1', finish: 'vinyl', poly: [[0, 0], [6000, 0], [6000, 2500], [0, 2500]] }
    ],
    slabs: [{ id: 'corridor', rect: [-500, 5000, 6500, 6500], finish: 'cement' }],
    items: [],
    lights: [],
    source: 'template'
  };
  // The glass is tested 30 mm off the wall's outer face (y = 5100), 1,370 mm in from the slab's edge at y = 6500,
  // 30% and 75% of the way up it: 1,330 and 1,825 mm above the floor. The slab above is 2,600 to 2,800 mm up.
  const IN_FROM_EDGE = 6500 - (5000 + 100 + 30);
  const LOW = 1000 + 0.3 * 1100;
  const HIGH = 1000 + 0.75 * 1100;
  const UNDER = Math.round((STOREY_HEIGHT - FLOOR_SLAB) * 1000);
  const at = (scene: ShadeScene, az: number, alt: number, id = 'win-c') => windowsAt(scene, sun(az, alt)).find((w) => w.id === id)!;
  // North up the page: the corridor side looks due south.
  const open = openScene(CORRIDOR, 0);

  it('stands where the arithmetic puts it', () => {
    expect(UNDER).toBe(2600);
    const w = open.windows.find((x) => x.id === 'win-c')!;
    expect(w.aspect.bearing).toBeCloseTo(180, 9);
    expect(w.glass.map((p) => p[1])).toEqual([5130, 5130, 5130, 5130]);
    expect([...new Set(w.glass.map((p) => p[2]))].sort()).toEqual([LOW, HIGH]);
    expect(w.roof).toMatchObject({ rect: [-500, 5000, 6500, 6500], under: 2600, top: 2800, by: { above: 'corridor' }, run: false });
    expect(open.windows.find((x) => x.id === 'win-n')!.roof).toBeNull();
  });

  it('lets in a low sun square to the wall and stops a high one, each point at the angle of the slab’s edge from it', () => {
    // From the glass to the slab's edge, the line to the sun has to stay under 2.6 m: above 29.5° the upper points
    // meet the slab, above 42.8° the lower ones too.
    const upper = Math.atan((UNDER - HIGH) / IN_FROM_EDGE) / DEG;
    const lower = Math.atan((UNDER - LOW) / IN_FROM_EDGE) / DEG;
    expect(upper).toBeCloseTo(29.5, 1);
    expect(lower).toBeCloseTo(42.83, 1);
    expect(at(open, 180, upper - 0.3)).toMatchObject({ lit: 1, by: null });
    expect(at(open, 180, upper + 0.3)).toMatchObject({ lit: 0.5, by: null });
    expect(at(open, 180, lower - 0.3)).toMatchObject({ lit: 0.5, by: null });
    const high = at(open, 180, lower + 0.3);
    expect(high).toMatchObject({ lit: 0, by: { above: 'corridor' } });
    expect(at(open, 180, 70)).toMatchObject({ lit: 0, by: { above: 'corridor' } });
    // The room has no direct sun then, the corridor above is what stops it, and the model shuts the window.
    const now = windowsAt(open, sun(180, lower + 0.3));
    expect(roomsAt(now).find((r) => r.room === 'living')).toMatchObject({ sun: false, by: { above: 'corridor' } });
    expect(shutWindows(now)).toEqual(['win-c']);
  });

  it('stops a sun that comes along the corridor lower, over the longer way under the slab', () => {
    // 60° off square, the line runs 1,370 / cos 60° = 2,740 mm under the slab before its edge: stopped above 24.9°,
    // where square to the wall it would come in up to 42.8°.
    const lower = Math.atan((UNDER - LOW) / (IN_FROM_EDGE / Math.cos(60 * DEG))) / DEG;
    expect(lower).toBeCloseTo(24.87, 1);
    expect(at(open, 240, lower - 0.3).lit).toBe(0.5);
    expect(at(open, 240, lower + 0.3)).toMatchObject({ lit: 0, by: { above: 'corridor' } });
    expect(at(open, 180, lower + 0.3).lit).toBe(1);
  });

  it('works on the slab’s real rectangle: a sun along the corridor comes in past its end', () => {
    // 80° off square the line leaves by the end of the slab, x = -500, before its edge: 3,200 and 3,800 mm along it
    // from the two points across the glass, 3,249 and 3,859 mm away, so the lower points are stopped only above
    // 21.4° and 18.2°. At 15° they are lit and the upper ones are not.
    const end = (x: number) => Math.atan((UNDER - LOW) / ((x + 500) / Math.sin(80 * DEG))) / DEG;
    expect(end(2700)).toBeCloseTo(21.35, 1);
    expect(end(3300)).toBeCloseTo(18.21, 1);
    expect(at(open, 260, 15).lit).toBe(0.5);
    expect(at(open, 260, Math.max(end(2700), end(3300)) + 0.3).lit).toBe(0);
    // Were the slab to run on past the flat, the same sun would be stopped at the glass.
    const w = open.windows.find((x) => x.id === 'win-c')!;
    const long = { ...w.roof!, rect: [-50000, 5000, 50000, 6500] as [number, number, number, number] };
    const [vx, vy] = open.dirToPlan(Math.sin(260 * DEG), Math.cos(260 * DEG));
    expect(w.glass.map((p) => underRoof(long, p, vx, vy, Math.tan(15 * DEG)))).toEqual([true, true, true, true]);
  });

  it('in a block, runs on along the side the flat stands on, so the next flat’s stretch stops that sun too', () => {
    const block = blockOf([{ outer: slab(180), holes: [] }]);
    const south = facadeFacing(facades(block.footprint), 180)!;
    const s = scene(block, south, 5, { plan: CORRIDOR, storeys: 12 });
    const roof = s.windows.find((w) => w.id === 'win-c')!.roof!;
    expect(roof.run).toBe(true);
    // The side is 64 m long and the flat stands in its middle: the corridor runs 32 m either way of it.
    expect(roof.rect[2] - roof.rect[0]).toBeGreaterThan(63000);
    expect(roof.rect[1]).toBe(5000);
    expect(roof.rect[3]).toBe(6500);
    expect(at(s, 260, 15)).toMatchObject({ lit: 0, by: { above: 'corridor' } });
    // Square to the wall it is the same slab as on its own.
    for (const alt of [20, 35, 50]) expect(at(s, 180, alt).lit).toBe(at(open, 180, alt).lit);
  });

  it('keeps to the stretch the layout draws when the corridor is not on the side the flat stands on', () => {
    // The same flat with its living room to the north: it stands on the block by its north side, the corridor behind it.
    const back: Plan = {
      ...CORRIDOR,
      openings: CORRIDOR.openings.map((o) => ({ ...o, room: o.room === 'living' ? 'bed' : 'living' })),
      rooms: CORRIDOR.rooms.map((r) => ({ ...r, name: r.id === 'living' ? 'Bedroom 1' : 'Living', id: r.id === 'living' ? 'bed' : 'living' }))
    };
    const block = blockOf([{ outer: slab(0), holes: [] }]);
    const north = facadeFacing(facades(block.footprint), 0)!;
    const s = scene(block, north, 5, { plan: back, storeys: 12 });
    const roof = s.windows.find((w) => w.id === 'win-c')!.roof!;
    expect(roof.run).toBe(false);
    expect(roof.rect).toEqual([-500, 5000, 6500, 6500]);
  });

  it('names the access balcony above where the plan calls it that', () => {
    const access: Plan = { ...CORRIDOR, slabs: [{ id: 'access-balcony', rect: [-500, 5000, 6500, 6500], finish: 'cement' }] };
    expect(corridorRoofs(access)[0].by).toEqual({ above: 'access balcony' });
    expect(corridorRoofs(access)[0].kind).toBe('access balcony');
    expect(at(openScene(access, 0), 180, 60).by).toEqual({ above: 'access balcony' });
  });

  it('on the top storey of a block whose storeys are on record, names the roof over the corridor, the same slab', () => {
    const block = blockOf([{ outer: slab(180), holes: [] }]);
    const south = facadeFacing(facades(block.footprint), 180)!;
    const top = scene(block, south, 12, { plan: CORRIDOR, storeys: 12 });
    const below = scene(block, south, 11, { plan: CORRIDOR, storeys: 12 });
    const roof = top.windows.find((w) => w.id === 'win-c')!.roof!;
    expect(roof).toMatchObject({ kind: 'corridor', by: { above: 'roof' }, under: 2600, top: 2800, run: true });
    expect(below.windows.find((w) => w.id === 'win-c')!.roof!.by).toEqual({ above: 'corridor' });
    expect(at(top, 180, 60)).toMatchObject({ lit: 0, by: { above: 'roof' } });
    for (const alt of [20, 35, 50]) expect(at(top, 180, alt).lit).toBe(at(below, 180, alt).lit);
    // A block whose height is only the model's estimate may have storeys above: the corridor above stays.
    const guessed = scene(block, south, 12, { plan: CORRIDOR, storeys: 12, storeysKnown: false });
    expect(guessed.windows.find((w) => w.id === 'win-c')!.roof!.by).toEqual({ above: 'corridor' });
  });

  it('leaves a window that does not open onto the corridor as it was', () => {
    for (const alt of [10, 30, 50, 70]) for (const az of [320, 0, 40]) expect(at(open, az, alt, 'win-n')).toMatchObject({ lit: 1, by: null });
    const date = { year: 2026, month: 5, day: 21 };
    const bed = sunDay(open, date).rooms.find((r) => r.room === 'bed')!;
    expect(bed.spans).toEqual(roomSunForDay(CORRIDOR, 0, date).find((r) => r.room === 'bed')!.spans);
    expect(bed.shaded).toEqual([]);
  });

  it('with no corridor, gives exactly the hours it gave before', () => {
    const none: Plan = { ...CORRIDOR, slabs: [] };
    for (const month of [2, 5, 11]) {
      const date = { year: 2026, month, day: 21 };
      const day = sunDay(openScene(none, 0), date);
      expect(day.rooms.map((r) => ({ room: r.room, spans: r.spans, reach: r.reach }))).toEqual(
        roomSunForDay(none, 0, date).map((r) => ({ room: r.room, spans: r.spans, reach: r.reach }))
      );
      expect(day.shade).toEqual([]);
    }
  });

  it('counts its hours in the day and the year as what kept the sun out', () => {
    const december = sunDay(open, { year: 2026, month: 11, day: 21 });
    const living = december.rooms.find((r) => r.room === 'living')!;
    expect(living.lost).toBeGreaterThan(0);
    expect(living.shaded.every((x) => isCorridorAbove(x.by))).toBe(true);
    const [first] = blockersOf([december]);
    expect(first.by).toEqual({ above: 'corridor' });
    expect(first.minutes).toBe(living.lost);
  });

  it('never meets a parapet: every point tested on a corridor window stands above every parapet in every layout', () => {
    // A line from a point above a parapet's top, rising to the sun, cannot come down to it, so the parapet is left out.
    for (const t of templates) {
      for (const plan of [t.plan, mirror(t.plan)]) {
        const parapet = Math.max(0, ...plan.walls.filter((w) => w.kind === 'parapet').map((w) => w.h ?? plan.height));
        for (const w of openScene(plan, 0).windows.filter((x) => x.roof)) for (const p of w.glass) expect(p[2]).toBeGreaterThan(parapet);
      }
    }
  });

  it('is the slab the model draws: the corridor’s rectangle, one floor slab thick, its top one storey up', () => {
    for (const t of templates) {
      for (const r of corridorRoofs(t.plan)) {
        expect(r.rect).toEqual(t.plan.slabs.find((x) => x.id === r.slab)!.rect);
        // Its underside is level with the flat's ceiling, its top is the next storey's floor as the block stage stands it.
        expect(r.under).toBe(t.plan.height);
        expect(r.top / 1000).toBeCloseTo(floorY(10) - floorY(9), 9);
      }
    }
  });

  it('takes the 3-room Improved flat’s living room on its corridor down to its morning sun in December', () => {
    // The flat of Blk 19 Ghim Moh Rd's kind: SSE, on a slab block with nothing round it, the 13th storey.
    const plan = templateById('improved-3room-65')!.plan;
    const block = blockOf([{ outer: slab(167), holes: [] }]);
    const side = facadeFacing(facades(block.footprint), 167)!;
    const s = scene(block, side, 13, { plan, storeys: 14 });
    const december = { year: 2026, month: 11, day: 21 };
    const living = sunDay(s, december).rooms.find((r) => r.room === 'living')!;
    const was = roomSunForDay(plan, northForFacing(plan, side.bearing), december).find((r) => r.room === 'living')!;
    const hours = (spans: [number, number][]) => spans.reduce((t, [a, b]) => t + b - a, 0) / 60;
    // Without the corridor above, seven hours and more, most of the day; with it, a low sun only, before 9:30 am and
    // after 5:30 pm, and the corridor above takes the rest.
    expect(hours(was.spans)).toBeGreaterThan(7);
    expect(hours(living.spans)).toBeLessThan(3);
    for (const [a, b] of living.spans) expect(b <= 9 * 60 + 30 || a >= 17 * 60 + 30).toBe(true);
    expect(living.shaded.some((x) => isCorridorAbove(x.by) && x.from <= 12 * 60 && x.to >= 12 * 60)).toBe(true);
  });
});
