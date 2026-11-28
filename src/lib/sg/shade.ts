import { deepestPoint, flatsInPlan } from '../data/facades';
import type { Block, BuildingKind, Facade, Part, XY } from '../data/types';
import { mainFacade } from '../plan/facing';
import { centroid, frameOf, pointInPoly } from '../plan/geometry';
import type { Opening, Plan, Slab } from '../plan/types';
import { MEANINGFUL_REACH, sunAt, sunReach, windowAspects, type RoomSun, type Sun, type SunDate, type WindowAspect } from './solar';

/**
 * Shade from the blocks round a flat, and from the corridor above it.
 *
 * Blk knows what no listing says: the flat's block as HDB surveyed it, the
 * HDB buildings round it with their storeys, the storey the flat is on and
 * the side it looks out of. From those this answers, for any moment, whether
 * direct sun reaches each window or is stopped on its way: by the corridor
 * of the storey above, over a window that opens onto the common corridor, by
 * a neighbouring building, or by another part of the flat's own block; and
 * from that, room by room, the day's hours of direct sun, the year's, what
 * does the blocking, and when to view the flat to see its worst sun.
 *
 *   const scene = shadeScene({ block, storeys, storeysKnown, neighbourStoreys, plan, bearing, storey, facade, along });
 *   windowsAt(scene, sunAt(date, 17 * 60));   // each window: lit share, and what stops the sun
 *   sunDay(scene, date).rooms;                 // each room's spans of direct sun, and of shade
 *
 * Frames. The ground is metres east (x) and north (y) of the block's
 * footprint centroid, as in the block index (data/types.ts); heights are
 * metres above the ground. A plan is millimetres, x right, y down the page.
 * The flat stands in its block exactly where the block stage stands it
 * (engine/placement.ts, placeSite), so a window here is where the model
 * shows it, and the buildings are as tall as the model draws them
 * (engine/site.ts): a storey's floor at floorHeight, a roof at roofHeight,
 * and a parapet on blocks of flats and car parks.
 *
 * What is counted: the buildings in HDB's footprint data within 150 m of the
 * block and in its postal sector (the block index's neighbours); and, over a
 * window that opens onto the layout's common corridor or access balcony
 * (onCorridor), the corridor of the storey above (corridorRoofs): a floor
 * slab FLOOR_SLAB thick over the same ground as this storey's corridor, its
 * top one storey up. It is met where the line from each tested point of the
 * glass to the sun really passes through it, so a low sun still comes in
 * under its edge and a sun along the corridor has the longer way under it.
 * In a block it runs on along the side the flat stands on (runAlong). On the
 * top storey of a block whose storeys are on record no storey stands above,
 * and the same slab is the roof over the corridor, named as such. Its
 * parapet is left out: every point tested stands above the parapet, and a
 * line rising to the sun cannot come down to it, which a test holds every
 * layout to. The model draws the same slab and casts its shadow
 * (engine/build.ts). What is not counted: buildings that are not HDB's,
 * trees, anything across a sector boundary, and the fins, ledges and bays
 * right beside the flat, whether the block's own footprint has them or the
 * typical layout does.
 *
 * Why the corridor is counted when the fins and ledges are not, though it is
 * the typical layout's too: it changes the hours by far the most. In an older
 * corridor block the living room, and often a bedroom, have their windows on
 * the corridor, and the floor above it, 1.2 to 1.5 m deep over the glass,
 * lets the sun in only while it is low in front of them: on the 3-room
 * Improved layout, below about 30 to 40 degrees seen square to the wall.
 * Left out, such a flat was given most of the day's sun in exactly those
 * rooms. A fin or an air-con ledge beside a window takes a low sun off it
 * from one side only, for minutes. And where a window opens onto the
 * corridor in the layout, the app already says so and asks the person to
 * check it in the real flat (outlook.ts), so the hours this takes away rest
 * on something the person is told.
 *
 * A neighbour whose storeys are not on HDB's record yet stands at the height
 * the model gives it, and every answer it could change says so (`guess`).
 */

const DEG = Math.PI / 180;

/** The ground storey, the void deck, metres (engine/site.ts GROUND). */
export const GROUND_STOREY = 3.6;
/** Floor to floor above it, metres (engine/site.ts STOREY). */
export const STOREY_HEIGHT = 2.8;
/** Parapet round a roof of flats or a car park's top deck, metres (engine/site.ts). */
export const PARAPET = 1.1;
/**
 * The floor slab between storeys, metres: floor to floor, STOREY_HEIGHT, less
 * the layouts' 2.6 m floor to ceiling. The corridor of the storey above is a
 * slab this thick, its top that storey's floor, its underside level with this
 * flat's ceiling.
 */
export const FLOOR_SLAB = 0.2;
/** Storeys the model gives a neighbour whose height is not known: a typical older slab block (engine/site.ts). */
export const TYPICAL_STOREYS = 12;
/**
 * Within this many metres of the flat's own outline, the block's own
 * footprint is taken to be the flat itself. The side Blk lays a flat against
 * is a straight line through the footprint's 1 to 3 m steps (data/facades.ts),
 * so the real wall there may stand a little in front of or behind the
 * typical layout's; beyond this, the block's other parts shade as they stand.
 */
export const NEAR = 3;
/** Kinds of building the model draws as a plain mass, with no parapet. */
const PLAIN: ReadonlySet<BuildingKind> = new Set<BuildingKind>(['market', 'commercial', 'pavilion', 'other']);
/** Across the glass and up it: the points of a window that are tested, as fractions of its width and of its height. */
const ACROSS = [0.25, 0.75];
const UP = [0.3, 0.75];
/** A window counts as in sun when at least this share of it is. */
const HALF = 0.5;

/** Height of storey n's floor above the ground, metres. Storey 1 is the ground storey. */
export function floorHeight(storey: number): number {
  return storey <= 1 ? 0 : GROUND_STOREY + (storey - 2) * STOREY_HEIGHT;
}

/** Height of the roof slab of a building with this many storeys, metres. */
export function roofHeight(storeys: number): number {
  return storeys <= 1 ? GROUND_STOREY : floorHeight(storeys) + STOREY_HEIGHT;
}

// ── Buildings ───────────────────────────────────────────────────────────────

/** A building that can stand between a window and the sun. */
export interface Building {
  postal: string;
  /** As HDB writes it, e.g. "440B". */
  blk: string;
  /** The flat's own block. */
  own: boolean;
  /** Storeys it is drawn with. */
  storeys: number;
  /** True when the storeys are HDB's record; false when they are the model's estimate. */
  known: boolean;
  /** What HDB's records say it is, where they have been read. */
  kind: BuildingKind | null;
  /** Top of its walls above the ground, metres: the roof, and the parapet where it has one. */
  top: number;
  /** Shortest distance between its footprint and the flat's block, metres; 0 for the block itself. */
  gap: number;
}

export interface Obstacle {
  b: Building;
  parts: Part[];
  /** Every edge of every ring, as x0, y0, x1, y1. */
  edges: Float64Array;
  /** A circle round the footprint, for the quick test. */
  cx: number;
  cy: number;
  r: number;
}

/** Whether a neighbour was built with the chosen block, as its number says (440B beside 440A): it is then likely as tall. */
function sibling(a: string, b: string): boolean {
  const stem = (s: string) => s.replace(/[A-Z]+$/i, '');
  const lettered = (s: string) => /\d[A-Z]$/i.test(s);
  return lettered(a) && lettered(b) && stem(a) === stem(b);
}

function obstacle(b: Building, parts: Part[]): Obstacle {
  let n = 0;
  for (const p of parts) for (const r of [p.outer, ...p.holes]) n += r.length;
  const edges = new Float64Array(n * 4);
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let i = 0;
  for (const p of parts) {
    for (const r of [p.outer, ...p.holes]) {
      for (let k = 0; k < r.length; k++) {
        const [x0, y0] = r[k];
        const [x1, y1] = r[(k + 1) % r.length];
        edges[i++] = x0;
        edges[i++] = y0;
        edges[i++] = x1;
        edges[i++] = y1;
        minX = Math.min(minX, x0);
        minY = Math.min(minY, y0);
        maxX = Math.max(maxX, x0);
        maxY = Math.max(maxY, y0);
      }
    }
  }
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  let r = 0;
  for (const p of parts) for (const [x, y] of p.outer) r = Math.max(r, Math.hypot(x - cx, y - cy));
  return { b, parts, edges, cx, cy, r: r + 1e-6 };
}

function insideParts(parts: Part[], x: number, y: number): boolean {
  for (const p of parts) if (pointInPoly(x, y, p.outer) && !p.holes.some((h) => pointInPoly(x, y, h))) return true;
  return false;
}

/** What stands round the flat: its own block first, then the neighbours, nearest first. */
function buildingsOf(input: ShadeInput): Obstacle[] {
  const { block } = input;
  const own = obstacle(
    {
      postal: block.postal,
      blk: block.blk,
      own: true,
      storeys: input.storeys,
      known: input.storeysKnown,
      kind: 'residential',
      top: roofHeight(input.storeys) + PARAPET,
      gap: 0
    },
    block.footprint.parts
  );
  const out = [own];
  for (const n of block.neighbours) {
    const given = input.neighbourStoreys[n.postal];
    const known = !!given && given > 0;
    const storeys = known ? given : sibling(n.blk, block.blk) ? input.storeys : TYPICAL_STOREYS;
    const kind = input.neighbourKinds?.[n.postal] ?? null;
    // A building whose kind is not on record has a parapet only where the drawing gives it one (data/facades.ts).
    const rim = kind ? !PLAIN.has(kind) : sibling(n.blk, block.blk) || flatsInPlan(n.footprint.area, deepestPoint(n.footprint.parts).d);
    out.push(
      obstacle(
        { postal: n.postal, blk: n.blk || n.postal, own: false, storeys, known, kind, top: roofHeight(storeys) + (rim ? PARAPET : 0), gap: n.gap },
        n.footprint.parts
      )
    );
  }
  return out;
}

// ── The flat, stood in its block ────────────────────────────────────────────

/** Where a flat stands in its block, as the block stage stands it. */
export interface Placing {
  /** A plan point, mm, to the ground: metres east and north of the block's centroid. */
  toGround(x: number, y: number): XY;
  /** A ground point back to the plan, mm. */
  toPlan(e: number, n: number): [number, number];
  /** A ground direction (east, north) as a plan direction (x right, y down), unit for unit. */
  dirToPlan(e: number, n: number): [number, number];
  /** Height of the flat's floor above the ground, metres. */
  floor: number;
  /** Where along the facade the flat's window side sits, 0 at its `a` end to 1 at `b`, once kept on it. */
  along: number;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * A plan offset (right, down the page) as ground (east, north), unit for
 * unit, for a plan whose top faces `bearing`; and back, since the matrix is
 * its own inverse.
 */
function turned(bearing: number): (dx: number, dz: number) => XY {
  const yaw = bearing * DEG;
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  return (dx, dz) => [dx * cos - dz * sin, -dx * sin - dz * cos];
}

/**
 * The flat on `storey` with its window side against `facade`, `along` of the
 * way from its `a` end, turned to `bearing` (the bearing of plan-up, as
 * Session.bearing and northForFacing give it). The same sums as
 * engine/placement.ts placeSite, which a test holds this to.
 */
export function placeFlat(plan: Plan, bearing: number, facade: Facade, along: number, storey: number): Placing {
  const yaw = bearing * DEG;
  const rot = turned(bearing);

  // The middle of the outer face of the flat's window side, plan mm.
  const main = mainFacade(plan);
  let pm: [number, number];
  if (main) {
    const half = Math.max(0, ...main.walls.map((id) => plan.walls.find((w) => w.id === id)?.t ?? 0)) / 2;
    pm = [(main.a[0] + main.b[0]) / 2 + main.out[0] * half, (main.a[1] + main.b[1]) / 2 + main.out[1] * half];
  } else {
    // No outside window to go by: the flat's middle, brought out to its face on the facade's side.
    const nx = Math.sin(facade.bearing * DEG - yaw);
    const ny = -Math.cos(facade.bearing * DEG - yaw);
    const c = centroid(plan.outline);
    let reach = 0;
    for (const [x, y] of plan.outline) reach = Math.max(reach, (x - c[0]) * nx + (y - c[1]) * ny);
    pm = [c[0] + nx * reach, c[1] + ny * reach];
  }

  // Keep the whole flat on the facade where it fits, however near an end it was asked for.
  const len = facade.length;
  const fdx = (facade.b[0] - facade.a[0]) / len;
  const fdy = (facade.b[1] - facade.a[1]) / len;
  let lo = Infinity;
  let hi = -Infinity;
  for (const [x, y] of plan.outline) {
    const [e, n] = rot((x - pm[0]) / 1000, (y - pm[1]) / 1000);
    const s = e * fdx + n * fdy;
    lo = Math.min(lo, s);
    hi = Math.max(hi, s);
  }
  const s = hi - lo <= len ? clamp(clamp(along, 0, 1) * len, -lo, len - hi) : len / 2 - (lo + hi) / 2;
  const k = s / len;
  const fx = facade.a[0] + (facade.b[0] - facade.a[0]) * k;
  const fy = facade.a[1] + (facade.b[1] - facade.a[1]) * k;

  return {
    toGround: (x, y) => {
      const [e, n] = rot((x - pm[0]) / 1000, (y - pm[1]) / 1000);
      return [fx + e, fy + n];
    },
    toPlan: (e, n) => {
      const [dx, dz] = rot(e - fx, n - fy);
      return [pm[0] + dx * 1000, pm[1] + dz * 1000];
    },
    dirToPlan: (e, n) => rot(e, n),
    floor: floorHeight(storey),
    along: k
  };
}

// ── The corridor above ──────────────────────────────────────────────────────

/** Points across a window, as shares of its width, and how far beyond the wall's outer face they are tested, mm. */
const PROBES = [0.1, 0.3, 0.5, 0.7, 0.9];
const BEYOND = 300;

/** The floor outside the flat that neighbours walk along: the plan's common corridor or access balcony (plan/types.ts Slab). */
export function corridorSlab(id: string): boolean {
  return /corridor|access/i.test(id);
}

/**
 * The common corridor or access balcony a window opens onto: the slab that
 * most of the ground just outside its glass is, when most of it is one. Null
 * for a door, or a window that opens elsewhere.
 */
function corridorOf(plan: Plan, o: Opening | undefined): Slab | null {
  if (!o || o.type !== 'window') return null;
  const wall = plan.walls.find((w) => w.id === o.wall);
  const slabs = plan.slabs.filter((s) => corridorSlab(s.id));
  if (!wall || !slabs.length) return null;
  const f = frameOf(wall);
  // Outward is whichever side of the wall is not the room the window lights (solar.ts windowAspects).
  const room = plan.rooms.find((r) => r.id === o.room);
  const mid = o.at + o.w / 2;
  const mx = wall.a[0] + f.dx * mid;
  const my = wall.a[1] + f.dy * mid;
  const inward = room && pointInPoly(mx + f.nx * 400, my + f.ny * 400, room.poly) ? 1 : -1;
  const reach = wall.t / 2 + BEYOND;
  const on = new Map<Slab, number>();
  let all = 0;
  for (const u of PROBES) {
    const a = o.at + o.w * u;
    const x = wall.a[0] + f.dx * a - f.nx * inward * reach;
    const y = wall.a[1] + f.dy * a - f.ny * inward * reach;
    const s = slabs.find(({ rect: [x0, y0, x1, y1] }) => x >= Math.min(x0, x1) && x <= Math.max(x0, x1) && y >= Math.min(y0, y1) && y <= Math.max(y0, y1));
    if (!s) continue;
    on.set(s, (on.get(s) ?? 0) + 1);
    all++;
  }
  if (all / PROBES.length < 0.5) return null;
  return [...on].reduce((a, b) => (b[1] > a[1] ? b : a))[0];
}

/**
 * Whether a window opens onto the common corridor or access balcony that
 * neighbours walk along: most of the ground just outside its glass is the
 * corridor the plan draws. Older corridor flats have bedroom and living room
 * windows on it; a flat off a lift lobby has none.
 */
export function onCorridor(plan: Plan, o: Opening | undefined): boolean {
  return corridorOf(plan, o) !== null;
}

/** The corridor or access balcony of the storey above, or on the top storey the roof over this one, as what stops the sun at a window. */
export interface CorridorAbove {
  /**
   * What stands over this storey's corridor: the next storey's, as the plan
   * calls this one, or on the top storey of a block whose storeys are on
   * record, its roof. A sentence names it "the corridor above", "the access
   * balcony above" or "the roof above".
   */
  above: 'corridor' | 'access balcony' | 'roof';
}

/** What can stand between a window and the sun: a building, or the corridor above. */
export type Blocker = Building | CorridorAbove;

export function isCorridorAbove(b: Blocker): b is CorridorAbove {
  return 'above' in b;
}

/** One key for each thing that stops the sun, to tell one from another: a building's postal code, or the corridor above. */
export function blockerKey(b: Blocker): string {
  return isCorridorAbove(b) ? `above:${b.above}` : b.postal;
}

/**
 * The floor of the storey above over one of the plan's corridor slabs: the
 * same ground as this storey's, FLOOR_SLAB thick, its top one storey up.
 * Plan millimetres across, and millimetres above this flat's floor.
 */
export interface CorridorRoof {
  /** The slab of this storey it stands over (plan/types.ts Slab). */
  slab: string;
  /** What the plan calls that slab: the common corridor or an access balcony. */
  kind: 'corridor' | 'access balcony';
  rect: [number, number, number, number];
  under: number;
  top: number;
  by: CorridorAbove;
  /** Run on along the side of the block the flat stands on (runAlong); false where it is the stretch the layout draws. */
  run: boolean;
}

/** The corridor above each of the plan's corridor slabs, in the plan's order: what the sun meets here and the model draws (engine/build.ts). */
export function corridorRoofs(plan: Plan): CorridorRoof[] {
  const top = Math.round(STOREY_HEIGHT * 1000);
  const under = Math.round((STOREY_HEIGHT - FLOOR_SLAB) * 1000);
  return plan.slabs
    .filter((s) => corridorSlab(s.id))
    .map((s) => {
      const kind = /access/i.test(s.id) ? 'access balcony' : 'corridor';
      return { slab: s.id, kind, rect: s.rect, under, top, by: { above: kind }, run: false };
    });
}

/** Within this, as the sine of an angle, the side of the block runs straight across or straight down the plan. */
const SQUARE = 0.01;
/** A corridor whose rectangle comes this near the line of the side the flat stands on, mm, lies along that side. */
const AGAINST_SIDE = 500;

/**
 * The corridor above, run on along the side of the block the flat stands on.
 * The plan draws a corridor only across the flat's own frontage, with half a
 * metre to spare; in a corridor block it runs on past the neighbours' doors
 * to the ends of that side, and a sun that comes along it, low in the east
 * or the west, meets the stretch in front of the next flat before it can
 * reach this flat's glass. So a corridor that lies along the side is taken
 * to run from one end of it to the other. One that does not keeps the
 * stretch the layout draws, as does the typical flat, which is in no block.
 * The model draws only that stretch (engine/build.ts); what the rest takes
 * off a window reaches the picture as the neighbours' shade does, through
 * shutWindows.
 */
function runAlong(roof: CorridorRoof, placing: Placing, facade: Facade): CorridorRoof {
  const a = placing.toPlan(facade.a[0], facade.a[1]);
  const b = placing.toPlan(facade.b[0], facade.b[1]);
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (len < 1) return roof;
  // Which way the side runs on the plan: 0 across the page, 1 down it.
  const along = Math.abs(b[1] - a[1]) / len < SQUARE ? 0 : Math.abs(b[0] - a[0]) / len < SQUARE ? 1 : null;
  if (along === null) return roof;
  const across = along === 0 ? 1 : 0;
  const [x0, y0, x1, y1] = roof.rect;
  const lo = [Math.min(x0, x1), Math.min(y0, y1)];
  const hi = [Math.max(x0, x1), Math.max(y0, y1)];
  const line = (a[across] + b[across]) / 2;
  if (line < lo[across] - AGAINST_SIDE || line > hi[across] + AGAINST_SIDE) return roof;
  lo[along] = Math.min(lo[along], a[along], b[along]);
  hi[along] = Math.max(hi[along], a[along], b[along]);
  return { ...roof, rect: [lo[0], lo[1], hi[0], hi[1]], run: true };
}

/**
 * Whether the corridor above stands between a point of the glass and the sun.
 * The point is on the plan with its height above the floor, mm; the sun lies
 * along (vx, vy) on the plan, a unit vector, and rises `tan` per unit across
 * it. The line toward it is followed through the slab's real rectangle: it is
 * stopped when, somewhere over the rectangle, it is between the slab's
 * underside and its top. A low sun passes under the slab's edge; a sun that
 * comes along the corridor stays under it for longer and rises into it
 * sooner, unless it leaves by an end of the rectangle first.
 */
export function underRoof(roof: CorridorRoof, p: readonly [number, number, number], vx: number, vy: number, tan: number): boolean {
  if (tan <= 0 || p[2] >= roof.top) return false;
  const [x0, y0, x1, y1] = roof.rect;
  // Where along the line it is over the rectangle, mm across the plan...
  let t0 = 0;
  let t1 = Infinity;
  for (const [q, v, lo, hi] of [
    [p[0], vx, Math.min(x0, x1), Math.max(x0, x1)],
    [p[1], vy, Math.min(y0, y1), Math.max(y0, y1)]
  ]) {
    if (Math.abs(v) < 1e-12) {
      if (q < lo || q > hi) return false;
      continue;
    }
    const a = (lo - q) / v;
    const b = (hi - q) / v;
    t0 = Math.max(t0, Math.min(a, b));
    t1 = Math.min(t1, Math.max(a, b));
  }
  // ...and where it is between the slab's underside and its top.
  return Math.max(t0, (roof.under - p[2]) / tan) < Math.min(t1, (roof.top - p[2]) / tan);
}

/** A window of the flat, as the sun sees it. */
export interface ShadeWindow {
  /** The opening's id in the plan. */
  id: string;
  /** The room it lights. */
  room: string;
  /** Which way it looks and how high its head is (solar.ts). */
  aspect: WindowAspect;
  /** Glass area, m². */
  area: number;
  /** Points on the outside of the glass: metres east, north, and up from the ground. Empty for a flat in no block. */
  points: [number, number, number][];
  /** The same points on the plan: mm across and down the page, and mm above the flat's floor. */
  glass: [number, number, number][];
  /** The corridor of the storey above, when the window opens onto the common corridor or access balcony (onCorridor); else null. */
  roof: CorridorRoof | null;
}

/** Everything needed to say whether the sun reaches each window of one flat. */
export interface ShadeScene {
  windows: ShadeWindow[];
  /** What stands round the flat, its own block first, then the neighbours, nearest first. Empty for a flat in no block. */
  buildings: Building[];
  /** False for a flat in no block: then nothing round it is counted, only the corridor above its own windows. */
  placed: boolean;
  obstacles: Obstacle[];
  /** Where a ray from a window leaves the flat's own near zone, metres along it. */
  exit(p: readonly [number, number, number], ux: number, uy: number): number;
  /** A ground direction (east, north) as a plan direction (x right, y down), unit for unit: the plan as it is turned. */
  dirToPlan(e: number, n: number): XY;
}

export interface ShadeInput {
  block: Block;
  /** Storeys of the chosen block, as drawn, and whether that is HDB's record. */
  storeys: number;
  storeysKnown: boolean;
  /** Storeys of the neighbours HDB's records give, by postal code. A neighbour left out stands at the model's estimate. */
  neighbourStoreys: Readonly<Record<string, number>>;
  /** What the neighbours are, where known: decides the parapet, as in the model. */
  neighbourKinds?: Readonly<Record<string, BuildingKind>>;
  plan: Plan;
  /** Compass bearing of the top of the plan, degrees. */
  bearing: number;
  storey: number;
  facade: Facade;
  /** 0 to 1 along the facade. */
  along: number;
}

/** The windows of a plan turned to `bearing`, with nothing placed round them: the typical flat, with only its own corridor above counted. */
export function openScene(plan: Plan, bearing: number): ShadeScene {
  const rot = turned(bearing);
  return { windows: planWindows(plan, bearing, corridorRoofs(plan)), buildings: [], placed: false, obstacles: [], exit: () => 0, dirToPlan: (e, n) => rot(e, n) };
}

function glassArea(plan: Plan, o: Plan['openings'][number]): number {
  return (o.w / 1000) * (((o.head ?? plan.height) - (o.sill ?? 0)) / 1000);
}

/**
 * Each window of a plan turned to `bearing`, in the plan's order: the points
 * of its glass that are tested, on the plan, just off the outer face of the
 * wall, and the corridor above it, of `over`, if it opens onto one. Nothing
 * placed yet.
 */
function planWindows(plan: Plan, bearing: number, over: CorridorRoof[]): ShadeWindow[] {
  const aspects = new Map(windowAspects(plan, bearing).map((a) => [a.id, a]));
  const roofs = new Map(over.map((r) => [r.slab, r]));
  const windows: ShadeWindow[] = [];
  for (const o of plan.openings) {
    const aspect = aspects.get(o.id);
    if (o.type !== 'window' || !aspect) continue;
    const wall = plan.walls.find((w) => w.id === o.wall)!;
    const room = plan.rooms.find((r) => r.id === o.room)!;
    const f = frameOf(wall);
    const mid = o.at + o.w / 2;
    const px = wall.a[0] + f.dx * mid;
    const py = wall.a[1] + f.dy * mid;
    // Outward is whichever side of the wall is not the room, as windowAspects has it; the points sit just off the outer face.
    const inward = pointInPoly(px + f.nx * 400, py + f.ny * 400, room.poly) ? 1 : -1;
    const off = wall.t / 2 + 30;
    const ox = -f.nx * inward * off;
    const oy = -f.ny * inward * off;
    const sill = o.sill ?? 0;
    const head = o.head ?? plan.height;
    const glass: [number, number, number][] = [];
    for (const u of ACROSS) {
      for (const v of UP) {
        const a = (u - 0.5) * o.w;
        glass.push([px + f.dx * a + ox, py + f.dy * a + oy, sill + (head - sill) * v]);
      }
    }
    const slab = corridorOf(plan, o);
    windows.push({ id: o.id, room: aspect.room, aspect, area: glassArea(plan, o), points: [], glass, roof: slab ? (roofs.get(slab.id) ?? null) : null });
  }
  return windows;
}

/** The flat in its block, with the buildings round it. */
export function shadeScene(input: ShadeInput): ShadeScene {
  const { plan, bearing } = input;
  const placing = placeFlat(plan, bearing, input.facade, input.along, input.storey);
  // On the top storey of a block whose storeys are on record, no storey stands above: the roof covers the corridor instead.
  const roofed = input.storeysKnown && input.storey >= input.storeys;
  const windows = planWindows(
    plan,
    bearing,
    corridorRoofs(plan).map((r) => runAlong(roofed ? { ...r, by: { above: 'roof' } } : r, placing, input.facade))
  );
  for (const w of windows) {
    w.points = w.glass.map(([x, y, h]): [number, number, number] => {
      const [e, n] = placing.toGround(x, y);
      return [e, n, placing.floor + h / 1000];
    });
  }

  // The flat's near zone: its plan's box, NEAR metres larger all round, in plan mm.
  let zx0 = Infinity;
  let zy0 = Infinity;
  let zx1 = -Infinity;
  let zy1 = -Infinity;
  for (const [x, y] of plan.outline) {
    zx0 = Math.min(zx0, x);
    zy0 = Math.min(zy0, y);
    zx1 = Math.max(zx1, x);
    zy1 = Math.max(zy1, y);
  }
  const m = NEAR * 1000;
  zx0 -= m;
  zy0 -= m;
  zx1 += m;
  zy1 += m;
  const exit = (p: readonly [number, number, number], ux: number, uy: number): number => {
    const [qx, qy] = placing.toPlan(p[0], p[1]);
    if (qx < zx0 || qx > zx1 || qy < zy0 || qy > zy1) return 0;
    const [vx, vy] = placing.dirToPlan(ux, uy);
    let t = Infinity;
    if (vx > 1e-9) t = Math.min(t, (zx1 - qx) / vx);
    else if (vx < -1e-9) t = Math.min(t, (zx0 - qx) / vx);
    if (vy > 1e-9) t = Math.min(t, (zy1 - qy) / vy);
    else if (vy < -1e-9) t = Math.min(t, (zy0 - qy) / vy);
    return Math.max(0, t / 1000);
  };

  const obstacles = buildingsOf(input);
  return { windows, buildings: obstacles.map((o) => o.b), placed: true, obstacles, exit, dirToPlan: placing.dirToPlan };
}

// ── The sun's way to a window ───────────────────────────────────────────────

/** Smallest t ≥ t0 at which (px, py) + t·(ux, uy) is inside the footprint; Infinity when it never is. */
export function entry(ob: Obstacle, px: number, py: number, ux: number, uy: number, t0: number): number {
  if (insideParts(ob.parts, px + ux * t0, py + uy * t0)) return t0;
  let best = Infinity;
  const e = ob.edges;
  for (let i = 0; i < e.length; i += 4) {
    const x0 = e[i];
    const y0 = e[i + 1];
    const ex = e[i + 2] - x0;
    const ey = e[i + 3] - y0;
    const den = ux * ey - uy * ex;
    if (den > -1e-12 && den < 1e-12) continue;
    const qx = x0 - px;
    const qy = y0 - py;
    const t = (qx * ey - qy * ex) / den;
    if (t <= t0 || t >= best) continue;
    const s = (qx * uy - qy * ux) / den;
    if (s >= 0 && s <= 1) best = t;
  }
  return best;
}

interface Stop {
  /** The first building in the way, or null. */
  by: Obstacle | null;
  /** The answer would change with a height that is only estimated. */
  guess: boolean;
}

/** What, if anything, stands between a point and the sun, which lies along (ux, uy) and rises `tan` per metre. */
function stopAt(scene: ShadeScene, p: readonly [number, number, number], ux: number, uy: number, tan: number): Stop {
  const [px, py, z] = p;
  let best = Infinity;
  let by: Obstacle | null = null;
  let guess = false;
  for (const ob of scene.obstacles) {
    const { top, known } = ob.b;
    // Above a roof whose height is known, nothing of that building is in the way.
    if (z >= top && known) continue;
    const dx = ob.cx - px;
    const dy = ob.cy - py;
    const along = dx * ux + dy * uy;
    if (along < -ob.r) continue;
    if (dx * dx + dy * dy - along * along > ob.r * ob.r) continue;
    const t0 = ob.b.own ? scene.exit(p, ux, uy) : 0;
    // Beyond this the ray has risen over the roof.
    const over = z >= top ? -1 : (top - z) / tan;
    if (known && Math.max(t0, along - ob.r) > over) continue;
    const t = entry(ob, px, py, ux, uy, t0);
    if (t === Infinity) continue;
    if (t <= over) {
      if (t < best) {
        best = t;
        by = ob;
      }
    } else if (!known) {
      // It passes over a building whose real height could be greater.
      guess = true;
    }
  }
  if (by && !by.b.known) guess = true;
  return { by, guess };
}

/** One window at one moment. */
export interface WindowSun {
  id: string;
  room: string;
  /** How far the patch would reach across the floor with nothing outside in the way, mm; 0 when the sun is not in front of the glass. */
  reach: number;
  /** Share of the window the sun gets to, 0 to 1; 0 when the sun is not in front of it. */
  lit: number;
  /** What stops the sun at most of the window, when something does: the corridor above, or a building. */
  by: Blocker | null;
  /** The answer would change with a neighbour's estimated height. */
  guess: boolean;
  /** Direct sun through this glass, as a share of the sun's full strength on a square metre square to it: area × lit × incidence × clear-sky strength. */
  gain: number;
}

/**
 * The share of the sun's full strength that reaches the ground through a
 * clear sky at this altitude: the beam weakens as it crosses more air
 * (Kasten and Young's air mass; Meinel's 0.7 per air mass). Relative, for
 * comparing one hour with another, not a forecast.
 */
export function beam(altitude: number): number {
  if (altitude <= 0) return 0;
  const deg = altitude / DEG;
  const air = 1 / (Math.sin(altitude) + 0.50572 * Math.pow(deg + 6.07995, -1.6364));
  return Math.pow(0.7, Math.pow(air, 0.678));
}

/** Every window at one moment: whether the sun is in front of it, how much of it the sun reaches, and what stops the rest. */
export function windowsAt(scene: ShadeScene, sun: Sun): WindowSun[] {
  const up = sun.altitude > 0;
  const ux = Math.sin(sun.azimuth);
  const uy = Math.cos(sun.azimuth);
  const tan = Math.tan(sun.altitude);
  const strength = beam(sun.altitude);
  // The sun's way across the plan, for the corridor above.
  const [vx, vy] = scene.dirToPlan(ux, uy);
  return scene.windows.map((w): WindowSun => {
    const reach = up ? sunReach(w.aspect, sun) : 0;
    if (reach <= 0) return { id: w.id, room: w.room, reach: 0, lit: 0, by: null, guess: false, gain: 0 };
    const incidence = Math.cos(sun.altitude) * Math.cos(sun.azimuth - w.aspect.bearing * DEG);
    const around = scene.placed && w.points.length > 0;
    if (!around && !w.roof) return { id: w.id, room: w.room, reach, lit: 1, by: null, guess: false, gain: w.area * incidence * strength };
    let clear = 0;
    let guess = false;
    const count = new Map<Blocker, number>();
    for (let i = 0; i < w.glass.length; i++) {
      // The corridor above is the nearest thing in the way: sun it stops never gets as far as the blocks round the flat.
      if (w.roof && underRoof(w.roof, w.glass[i], vx, vy, tan)) {
        count.set(w.roof.by, (count.get(w.roof.by) ?? 0) + 1);
        continue;
      }
      if (!around) {
        clear++;
        continue;
      }
      const s = stopAt(scene, w.points[i], ux, uy, tan);
      if (s.guess) guess = true;
      if (s.by) count.set(s.by.b, (count.get(s.by.b) ?? 0) + 1);
      else clear++;
    }
    const lit = clear / w.glass.length;
    let by: Blocker | null = null;
    if (lit < HALF) for (const [b, c] of count) if (!by || c > count.get(by)!) by = b;
    return { id: w.id, room: w.room, reach, lit, by, guess, gain: w.area * lit * incidence * strength };
  });
}

/** Whether a window has meaningful direct sun: a patch deep enough to count, through most of the glass. */
export function sunnyWindow(w: WindowSun): boolean {
  return w.reach >= MEANINGFUL_REACH && w.lit >= HALF;
}

/** Whether a window would have meaningful direct sun but something outside stops it. */
export function shadedWindow(w: WindowSun): boolean {
  return w.reach >= MEANINGFUL_REACH && w.lit < HALF && !!w.by;
}

/**
 * The windows a building or the corridor above is keeping the sun off at this
 * moment, however shallow the patch would be: what the model must not draw as
 * lit. The model draws the corridor above too (engine/build.ts), so its
 * shadow there agrees; a shut window keeps the rest of a half-stopped patch
 * off the floor, as the words count that window unlit.
 */
export function shutWindows(windows: readonly WindowSun[]): string[] {
  return windows.filter((w) => w.reach > 0 && w.lit < HALF && !!w.by).map((w) => w.id);
}

/** One room at one moment. */
export interface RoomNow {
  room: string;
  /** Direct sun in the room. */
  sun: boolean;
  /** No direct sun, but there would be without this building, or without the corridor above. */
  by: Blocker | null;
  guess: boolean;
}

/** Each windowed room at one moment, from its windows. */
export function roomsAt(windows: readonly WindowSun[]): RoomNow[] {
  const rooms = new Map<string, RoomNow>();
  const reachOf = new Map<string, number>();
  for (const w of windows) {
    const r = rooms.get(w.room) ?? { room: w.room, sun: false, by: null, guess: false };
    rooms.set(w.room, r);
    if (w.guess && w.reach >= MEANINGFUL_REACH) r.guess = true;
    if (sunnyWindow(w)) r.sun = true;
    else if (shadedWindow(w) && w.reach > (reachOf.get(w.room) ?? 0)) {
      // The window that would have let in the most sun names what stops it.
      r.by = w.by;
      reachOf.set(w.room, w.reach);
    }
  }
  for (const r of rooms.values()) if (r.sun) r.by = null;
  return [...rooms.values()];
}

// ── A day, a year ───────────────────────────────────────────────────────────

/** A stretch of minutes when the sun would be in, but a building or the corridor above keeps it out. */
export interface ShadedSpan {
  from: number;
  to: number;
  by: Blocker;
}

/** One room's day: when it has direct sun (as solar.ts's RoomSun), and when a building or the corridor above keeps the sun out. */
export interface RoomDay extends RoomSun {
  shaded: ShadedSpan[];
  /** Minutes of direct sun in the day. */
  minutes: number;
  /** Minutes the sun would be in but a building or the corridor above keeps it out. */
  lost: number;
  /** Some of the answer rests on a neighbour's estimated height. */
  guess: boolean;
}

/** A moment of the day and how much direct sun comes in through the flat's windows then. */
export interface Peak {
  minutes: number;
  /** Sum of WindowSun.gain over the windows with meaningful direct sun (sunnyWindow). */
  gain: number;
}

export interface DaySun {
  date: SunDate;
  /** Minutes between samples. */
  step: number;
  rooms: RoomDay[];
  /** The whole flat: minutes with direct sun in at least one room. */
  sun: [number, number][];
  /** Minutes with no direct sun in any room, when a building or the corridor above keeps it out of one. */
  shade: ShadedSpan[];
  /** The moment the most direct sun comes in, or null when none does all day. */
  peak: Peak | null;
  /**
   * Between 9 am and 5 pm, the moment the sun stands highest while it lights
   * no room directly: daylight at its strongest, with no sun in the rooms.
   * When some room has sun all that time, the moment the least comes in.
   */
  calm: number | null;
}

/** Opens and closes spans as a state changes from sample to sample. */
class Spans<K> {
  open: { key: K; from: number } | null = null;
  done: { key: K; from: number; to: number }[] = [];
  at(key: K | null, m: number, same: (a: K, b: K) => boolean): void {
    if (this.open && (key === null || !same(this.open.key, key))) {
      this.done.push({ ...this.open, to: m });
      this.open = null;
    }
    if (key !== null && !this.open) this.open = { key, from: m };
  }
}

const CALM_FROM = 9 * 60;
const CALM_TO = 17 * 60;

/**
 * Each windowed room's day, sampled every `step` minutes from midnight, with
 * the spans' ends at the first sample that is no longer lit, as
 * roomSunForDay (solar.ts) has them; with nothing placed round the flat and
 * no window on a corridor, the two agree exactly.
 */
export function sunDay(scene: ShadeScene, date: SunDate, step = 5): DaySun {
  const ids = [...new Set(scene.windows.map((w) => w.room))];
  const lit = new Map(ids.map((id) => [id, new Spans<true>()]));
  const shade = new Map(ids.map((id) => [id, new Spans<Blocker>()]));
  const reach = new Map(ids.map((id) => [id, 0]));
  const guess = new Set<string>();
  const flatSun = new Spans<true>();
  const flatShade = new Spans<Blocker>();
  const same = (a: Blocker, b: Blocker) => blockerKey(a) === blockerKey(b);
  let peak: Peak | null = null;
  let calm: { minutes: number; alt: number; gain: number } | null = null;

  for (let m = 0; m <= 1440; m += step) {
    const sun = sunAt(date, m);
    const windows = windowsAt(scene, sun);
    const rooms = roomsAt(windows);
    // Only sun that reaches into a room counts: a sliver on the glass at a grazing angle is not what a viewing would show.
    let gain = 0;
    for (const w of windows) if (sunnyWindow(w)) gain += w.gain;
    // Deepest patch of the day, through glass the sun gets to, as roomSunForDay measures it.
    for (const w of windows) if (w.lit >= HALF) reach.set(w.room, Math.max(reach.get(w.room)!, Math.min(w.reach, 12000)));
    let anySun = false;
    let anyBy: Blocker | null = null;
    for (const r of rooms) {
      lit.get(r.room)!.at(r.sun ? true : null, m, () => true);
      shade.get(r.room)!.at(r.by, m, same);
      if (r.guess) guess.add(r.room);
      if (r.sun) anySun = true;
      if (r.by && !anyBy) anyBy = r.by;
    }
    flatSun.at(anySun ? true : null, m, () => true);
    flatShade.at(anySun ? null : anyBy, m, same);
    if (gain > 0 && (!peak || gain > peak.gain)) peak = { minutes: m, gain };
    if (m >= CALM_FROM && m <= CALM_TO && sun.altitude > 0) {
      // No room lit beats any room lit; then the higher sun, or the smaller gain.
      const better =
        !calm ||
        (anySun ? calm.gain > 0 && (gain < calm.gain || (gain === calm.gain && sun.altitude > calm.alt)) : calm.gain > 0 || sun.altitude > calm.alt);
      if (better) calm = { minutes: m, alt: sun.altitude, gain: anySun ? gain : 0 };
    }
  }
  const end = 1440 + step;
  for (const s of [...lit.values(), ...shade.values()]) (s as Spans<unknown>).at(null, end, () => false);
  flatSun.at(null, end, () => true);
  flatShade.at(null, end, same);

  const rooms: RoomDay[] = ids.map((id) => {
    const spans = lit.get(id)!.done.map((s): [number, number] => [s.from, s.to]);
    const shaded = shade.get(id)!.done.map((s) => ({ from: s.from, to: s.to, by: s.key }));
    return {
      room: id,
      spans,
      reach: reach.get(id)!,
      shaded,
      minutes: spans.reduce((t, [a, b]) => t + b - a, 0),
      lost: shaded.reduce((t, s) => t + s.to - s.from, 0),
      guess: guess.has(id)
    };
  });
  return {
    date,
    step,
    rooms,
    sun: flatSun.done.map((s): [number, number] => [s.from, s.to]),
    shade: flatShade.done.map((s) => ({ from: s.from, to: s.to, by: s.key })),
    peak,
    calm: calm?.minutes ?? null
  };
}

/** Years already worked out, per scene: a scene does not change once made, so neither does its year. */
const years = new WeakMap<ShadeScene, Map<string, DaySun[]>>();

/**
 * The 21st of every month, January first: the days the Sun lens shows.
 * Twelve days take some tens of milliseconds, so each scene's year is kept
 * and can be worked out ahead, while nothing else is happening.
 */
export function sunYear(scene: ShadeScene, year: number, step = 10): DaySun[] {
  const kept = years.get(scene) ?? new Map<string, DaySun[]>();
  years.set(scene, kept);
  const key = `${year}:${step}`;
  let out = kept.get(key);
  if (!out) {
    out = Array.from({ length: 12 }, (_, month) => sunDay(scene, { year, month, day: 21 }, step));
    kept.set(key, out);
  }
  return out;
}

/** Of a year of days, the day and moment the most direct sun comes in. Null when none ever does. */
export function worstOf(days: readonly DaySun[]): { month: number; minutes: number; gain: number } | null {
  let best: { month: number; minutes: number; gain: number } | null = null;
  for (const d of days) if (d.peak && (!best || d.peak.gain > best.gain)) best = { month: d.date.month, ...d.peak };
  return best;
}

/** What keeps sun out of any room on these days, the buildings by postal code and the corridor above, with the minutes each keeps out. */
export function blockersOf(days: readonly DaySun[]): { by: Blocker; minutes: number }[] {
  const out = new Map<string, { by: Blocker; minutes: number }>();
  for (const d of days) {
    for (const r of d.rooms) {
      for (const s of r.shaded) {
        const e = out.get(blockerKey(s.by)) ?? { by: s.by, minutes: 0 };
        e.minutes += s.to - s.from;
        out.set(blockerKey(s.by), e);
      }
    }
  }
  return [...out.values()].sort((a, b) => b.minutes - a.minutes);
}
