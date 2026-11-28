import { describe, expect, it } from 'vitest';
import { lookupDemo } from '../data/demo';
import { facadeFacing, facades } from '../data/facades';
import { knownNeighbourHeights } from '../data/neighbours';
import type { Block, Facade, Neighbour, Part, Ring, XY } from '../data/types';
import { northForFacing } from '../plan/facing';
import { mirror } from '../plan/mirror';
import { templateById, templates } from '../plan/templates';
import type { Plan } from '../plan/types';
import { flatOptions, usualOption } from '../ui/place';
import { layoutFor } from '../ui/candidates';
import {
  AGAINST,
  EYE,
  FAN,
  REACH,
  aheadDistance,
  bearingWords,
  briefOf,
  clearsFrom,
  corridorWindows,
  doorFacing,
  findingsOf,
  onCorridor,
  outlookOf,
  roomFacings,
  roomOutlook,
  roomWords,
  unbroken,
  viewQuestion,
  type Outlook,
  type WindowOutlook
} from './outlook';
import { PARAPET, floorHeight, openScene, roofHeight, shadeScene, type ShadeInput } from './shade';

const DEG = Math.PI / 180;
const HERO = templateById('bto-4room-93')!.plan;
/** Lines of sight, left to right, as outlook.ts draws them. */
const OFFS = Array.from({ length: 2 * FAN + 1 }, (_, i) => -FAN + i);

// ── Synthetic blocks, as in shade.test.ts ──

/** A 64 by 16 m slab, counter-clockwise, whose first long side looks out on `bearing`. */
function slab(bearing: number): Ring {
  const corners: XY[] = [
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

/** The hero flat on a side of a block, its living room looking out of that side, and what its windows look at. */
function look(block: Block, facade: Facade, storey: number, extra: Partial<ShadeInput> = {}): { view: Outlook; plan: Plan } {
  const plan = extra.plan ?? HERO;
  const scene = shadeScene({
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
  return { view: outlookOf(scene, plan, storey)!, plan };
}

function living(view: Outlook, plan: Plan): WindowOutlook {
  const w = roomOutlook(view, plan, 'living');
  expect(w).toBeTruthy();
  return w!;
}

describe('a wall of known height at a known distance', () => {
  // A west-facing slab, its long side on x = -8; 30 m to the west a 200 m wall of a block, 10 m deep, 20 storeys.
  const wall = neighbour('100002', '2', rect(-48, -100, -38, 100), 30);
  const block = blockOf([{ outer: slab(270), holes: [] }], [wall]);
  const west = facadeFacing(facades(block.footprint), 270)!;
  const top = roofHeight(20) + PARAPET;
  const known = { neighbourStoreys: { '100002': 20 }, neighbourKinds: { '100002': 'residential' as const } };

  it('meets it straight out, 30 m away, and along every line at 30 m over the cosine', () => {
    const { view, plan } = look(block, west, 5, known);
    const w = living(view, plan);
    expect(w.bearing).toBeCloseTo(270, 6);
    expect(w.eye).toBeCloseTo(floorHeight(5) + EYE, 9);
    expect(w.lines.map((l) => l.off)).toEqual(OFFS);
    // The window stands 30 mm off the facade on x = -8, so the wall's face is 29.97 m away straight out.
    const d = w.at[0] - -38;
    expect(d).toBeGreaterThan(29.9);
    expect(d).toBeLessThan(30.1);
    for (const l of w.lines) {
      expect(l.bearing).toBeCloseTo(270 + l.off, 9);
      expect(l.stop?.b.postal).toBe('100002');
      expect(l.stop!.at).toBeCloseTo(d / Math.cos(l.off * DEG), 6);
      expect(l.stop!.rise).toBeCloseTo(top - w.eye, 9);
    }
  });

  it('says it fills the view, how much taller it is, and that no storey of a 20-storey block sees over it', () => {
    const { view, plan } = look(block, west, 5, known);
    const w = living(view, plan);
    expect(w.open).toBe(0);
    expect(w.seen).toHaveLength(1);
    const s = w.seen[0];
    expect(s.wide).toBeCloseTo(60, 9);
    // 44.4 m above eye level, 30 m off: 56° up.
    expect(s.rise).toBeCloseTo(roofHeight(20) + PARAPET - (floorHeight(5) + EYE), 9);
    expect(s.up).toBeCloseTo(Math.atan((top - w.eye) / (w.at[0] + 38)) / DEG, 6);
    expect(s.clears).toBeNull();
    const f = findingsOf(w, plan, view);
    expect(f.short).toBe('Looks at Blk 2, 30 m away');
    expect(f.ahead).toBe('It looks at Blk 2, 30 m away: 20 storeys, 15 above this one. It fills the view.');
    expect(f.spread).toBe('No storey of Blk 1 sees over it.');
    expect(f.privacy).toBe('Blk 2 has flats at this height, 30 m away.');
    expect(f.corridor).toBe('');
    expect(aheadDistance(w)).toBe(30);
  });

  it('names the storey from which the view would clear it, in a block tall enough', () => {
    // 57.9 m: the eye clears it at storey 21 (58.3 m), not 20 (55.5 m).
    expect(top).toBeCloseTo(57.9, 9);
    expect(clearsFrom(top, 30)).toBe(21);
    expect(floorHeight(21) + EYE).toBeGreaterThan(top);
    expect(floorHeight(20) + EYE).toBeLessThan(top);
    const { view, plan } = look(block, west, 5, { ...known, storeys: 30 });
    expect(findingsOf(living(view, plan), plan, view).spread).toBe('From storey 21 up, the view clears it.');
  });

  it('above its roof, looks over it', () => {
    const { view, plan } = look(block, west, 25, known);
    expect(floorHeight(25) + EYE).toBeGreaterThan(top);
    const w = living(view, plan);
    expect(w.ahead.stop).toBeNull();
    expect(w.ahead.over.map((m) => m.b.postal)).toEqual(['100002']);
    expect(w.open).toBeCloseTo(60, 9);
    expect(w.seen).toEqual([]);
    const f = findingsOf(w, plan, view);
    expect(f.ahead).toBe(`Open for at least ${REACH} m among the blocks Blk has, over the roof of Blk 2 (20 storeys).`);
    expect(f.short).toBe(`Open for ${REACH} m among the blocks Blk has`);
    expect(f.privacy).toBe('');
    expect(aheadDistance(w)).toBe(REACH);
  });

  it('works with a height that is only estimated, and says so', () => {
    // No record: the model stands the wall at a typical 12 storeys, parapet and all (it is large enough to be flats).
    const low = look(block, west, 5);
    const w = living(low.view, low.plan);
    expect(w.ahead.stop?.b.storeys).toBe(12);
    expect(w.ahead.stop?.b.known).toBe(false);
    expect(w.guess).toBe(true);
    const f = findingsOf(w, low.plan, low.view);
    expect(f.ahead).toBe('It looks at Blk 2, 30 m away: 12 storeys (height estimated), 7 above this one. It fills the view.');
    expect(f.privacy).toBe('Blk 2 (height estimated) has floors at this height, 30 m away.');
    // Over a 12-storey wall the view is open, but that still rests on the estimate.
    const high = look(block, west, 13);
    const h = living(high.view, high.plan);
    expect(floorHeight(13) + EYE).toBeGreaterThan(roofHeight(12) + PARAPET);
    expect(h.ahead.stop).toBeNull();
    expect(h.guess).toBe(true);
    expect(findingsOf(h, high.plan, high.view).ahead).toBe(`Open for at least ${REACH} m among the blocks Blk has, over the roof of Blk 2 (12 storeys, height estimated).`);
  });
});

describe('a gap between two blocks', () => {
  // Two 50 m blocks 30 to 40 m west of the slab, with 20 m of open ground between them, straight out from the middle of the side.
  const north = neighbour('100003', '3', rect(-48, 10, -38, 60), 30);
  const south = neighbour('100004', '4', rect(-48, -60, -38, -10), 30);
  const block = blockOf([{ outer: slab(270), holes: [] }], [north, south]);
  const west = facadeFacing(facades(block.footprint), 270)!;
  const { view, plan } = look(block, west, 3, { neighbourStoreys: { '100003': 30, '100004': 30 } });
  const w = living(view, plan);

  it('is open straight out, through the gap, and as wide as the gap is by hand', () => {
    expect(w.ahead.stop).toBeNull();
    // A line clears both blocks when it passes their far faces, 40 m out, inside the gap.
    const [x0, y0] = w.at;
    const far = x0 - -48;
    const open = OFFS.filter((off) => Math.abs(y0 + far * Math.tan(off * DEG)) < 10).length;
    expect(open).toBeGreaterThan(10);
    expect(w.open).toBeCloseTo((open / OFFS.length) * 2 * FAN, 9);
    // Turning right from west turns north.
    expect(w.lines[w.lines.length - 1].stop?.b.blk).toBe('3');
    expect(w.lines[0].stop?.b.blk).toBe('4');
  });

  it('says what stands either side, as wide as each is by hand, and that the view is open between', () => {
    expect(w.seen.map((s) => s.b.blk).sort()).toEqual(['3', '4']);
    // A line enters the north block once it is 10 m north of the window's line by the blocks' far faces; the south block likewise.
    const [x0, y0] = w.at;
    const far = x0 - -48;
    const north3 = OFFS.filter((off) => y0 + far * Math.tan(off * DEG) >= 10).length;
    const south4 = OFFS.filter((off) => y0 + far * Math.tan(off * DEG) <= -10).length;
    const three = w.seen.find((s) => s.b.blk === '3')!;
    const four = w.seen.find((s) => s.b.blk === '4')!;
    expect(three.wide).toBeCloseTo((north3 / OFFS.length) * 2 * FAN, 9);
    expect(four.wide).toBeCloseTo((south4 / OFFS.length) * 2 * FAN, 9);
    expect(three.side).toBe(1);
    expect(four.side).toBe(-1);
    const f = findingsOf(w, plan, view);
    expect(f.ahead).toBe(`Open for at least ${REACH} m among the blocks Blk has.`);
    const main = north3 >= south4 ? ['3', 'right'] : ['4', 'left'];
    expect(f.spread).toMatch(new RegExp(`^Blk ${main[0]}, 3\\d m away, takes up (a little|a quarter|a third) of the view, on the ${main[1]}\\.$`));
  });
});

describe("the flat's own block", () => {
  it('across a courtyard, faces its own wing', () => {
    // A 60 m square block round a 30 m courtyard; the flat on the courtyard's west side, looking east into it.
    const outer = rect(-30, -30, 30, 30);
    const hole = rect(-15, -15, 15, 15).reverse();
    const block = blockOf([{ outer, holes: [hole] }]);
    const facade = facadeFacing(
      facades(block.footprint).filter((f) => f.ring === 1),
      90
    )!;
    const { view, plan } = look(block, facade, 3, { storeys: 12 });
    const w = living(view, plan);
    expect(w.ahead.inside).toBe(false);
    expect(w.ahead.stop?.b.own).toBe(true);
    // Straight out, the far side of the courtyard, 30 m across.
    expect(w.ahead.stop!.at).toBeGreaterThan(29.9);
    expect(w.ahead.stop!.at).toBeLessThan(30.1);
    expect(w.open).toBe(0);
    // The nearest of the courtyard's walls within the view, by hand: the far wall at x = 15, or a side wall at y = ±15.
    const [x0, y0] = w.at;
    const near = Math.min(
      ...OFFS.map((off) => {
        const ux = Math.sin((90 + off) * DEG);
        const uy = Math.cos((90 + off) * DEG);
        const side = uy > 1e-9 ? (15 - y0) / uy : uy < -1e-9 ? (-15 - y0) / uy : Infinity;
        return Math.min((15 - x0) / ux, side);
      })
    );
    expect(w.seen[0].near).toBeCloseTo(near, 6);
    const d = Math.round(near);
    expect(d).toBeLessThan(30);
    const f = findingsOf(w, plan, view);
    expect(f.short).toBe(`Faces the block's own wing, ${d} m away`);
    expect(f.ahead).toBe(`It faces the block's own wing, ${d} m away. It fills the view.`);
    expect(f.spread).toBe('');
    expect(f.privacy).toBe(`The block's own wing has flats at this height, ${d} m away.`);
  });

  it('sees the other arm of an L on one side, and the open estate ahead', () => {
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
    const facade = facades(block.footprint).find((f) => Math.abs(f.bearing) < 1e-6 && f.mid[0] > 30)!;
    const { view, plan } = look(block, facade, 4, { storeys: 20 });
    // The master bedroom, at the west end of the hero's facade, nearest the other arm.
    const w = roomOutlook(view, plan, 'mbr')!;
    expect(w.ahead.stop).toBeNull();
    const arm = w.seen.find((s) => s.b.own)!;
    expect(arm.side).toBe(-1);
    // The nearest line to meet it is the leftmost, 30° west of north, at x = 16: twice the window's distance east of that,
    // and short of the arm's end at y = 60.
    const [x0] = w.at;
    expect(16 + (x0 - 16) * 2 * Math.cos(30 * DEG)).toBeLessThan(60);
    expect(arm.near).toBeCloseTo(2 * (x0 - 16), 6);
    expect(findingsOf(w, plan, view).spread).toBe(`The block's own wing, ${Math.round(2 * (x0 - 16))} m away, takes up a little of the view, on the left.`);
    // From the living room, at the east end, the same line passes beyond the arm's end: the view there is open.
    const l = living(view, plan);
    expect(16 + (l.at[0] - 16) * 2 * Math.cos(30 * DEG)).toBeGreaterThan(60);
    expect(l.open).toBeCloseTo(60, 9);
  });

  it('runs back into the block from the windows at the back of the flat, and says what that means', () => {
    // A plain 16 m deep slab: the hero's kitchen looks back across the slab, deeper than the flat.
    const block = blockOf([{ outer: slab(270), holes: [] }]);
    const { view, plan } = look(block, facadeFacing(facades(block.footprint), 270)!, 10);
    const kitchen = view.windows.find((w) => w.id === 'win-kitchen')!;
    expect(kitchen.bearing).toBeCloseTo(90, 6);
    expect(kitchen.ahead.inside).toBe(true);
    expect(kitchen.inside).toBeCloseTo(60, 9);
    const f = findingsOf(kitchen, plan, view);
    expect(f.short).toBe('Looks back into the block');
    expect(f.ahead).toBe('It looks back into Blk 1. What is there (a corridor, an air well, another flat) depends on the real layout, which Blk does not have.');
    expect(f.privacy).toBe('');
    expect(aheadDistance(kitchen)).toBeNull();
  });
});

describe('the typical flat', () => {
  it('stands in no block, so there is nothing to look at', () => {
    expect(outlookOf(openScene(HERO, 295), HERO, 10)).toBeNull();
  });
});

describe('windows on the common corridor', () => {
  it('finds the corridor windows of the 1970s Improved flat, and the kitchen of the open 4-room', () => {
    expect(corridorWindows(templateById('improved-3room-65')!.plan)).toEqual(['win-living', 'win-bed2']);
    expect(corridorWindows(templateById('open-4room-93')!.plan)).toEqual(['win-kitchen']);
  });

  it('finds none in flats whose windows look out over open air or the ledges', () => {
    for (const id of ['bto-4room-93', 'bto-3room-68', 'bto-5room-113', 'point-4room-87', 'point-3room-69', 'newgen-4room-94', 'improved-5room-120']) {
      expect(corridorWindows(templateById(id)!.plan)).toEqual([]);
    }
  });

  it('keeps them through a mirror, and every template has its answer', () => {
    for (const t of templates) expect(corridorWindows(mirror(t.plan))).toEqual(corridorWindows(t.plan));
    // A door is not a window, even the one that opens onto the corridor.
    const plan = templateById('improved-3room-65')!.plan;
    expect(onCorridor(plan, plan.openings.find((o) => o.id === 'door-main'))).toBe(false);
  });

  it('says so in the findings, naming the room', () => {
    // The Improved 3-room on the west side of a slab: its corridor windows face the side chosen.
    const plan = templateById('improved-3room-65')!.plan;
    const block = blockOf([{ outer: slab(270), holes: [] }]);
    const { view } = look(block, facadeFacing(facades(block.footprint), 270)!, 6, { plan });
    const bed2 = view.windows.find((w) => w.id === 'win-bed2')!;
    const f = findingsOf(bed2, plan, view);
    expect(bed2.corridor).toBe(true);
    expect(f.corridor).toBe("Bedroom 2's window opens onto the common corridor.");
    expect(f.short).toBe('Opens onto the common corridor');
    expect(findingsOf(view.windows.find((w) => w.id === 'win-living')!, plan, view).corridor).toBe("The living room's window opens onto the common corridor.");
    expect(findingsOf(view.windows.find((w) => w.id === 'win-bed1')!, plan, view).corridor).toBe('');
  });
});

describe('facing', () => {
  it('gives each room its windows bearing, the living room first, and the main door both ways', () => {
    // The hero turned so its facade looks WNW: bedrooms and living room on it, the kitchen and the door at the back.
    const north = northForFacing(HERO, 295);
    expect(north).toBe(295);
    const rooms = roomFacings(HERO, north);
    expect(rooms.map((r) => r.room)).toEqual(['living', 'mbr', 'bed2', 'bed3', 'kitchen', 'dining'].filter((id) => rooms.some((r) => r.room === id)));
    expect(rooms[0]).toEqual({ room: 'living', faces: [{ deg: 295, point: 'WNW' }] });
    expect(rooms.find((r) => r.room === 'kitchen')!.faces).toEqual([{ deg: 115, point: 'ESE' }]);
    expect(doorFacing(HERO, north)).toEqual({ out: { deg: 115, point: 'ESE' }, in: { deg: 295, point: 'WNW' } });
  });

  it('gives a room with windows on two sides both bearings, its widest window first', () => {
    // The 5-room Improved's bedroom 3 has windows on the back wall (plan-up) and the east side (plan-right).
    const plan = templateById('improved-5room-120')!.plan;
    const bed3 = roomFacings(plan, 200).find((r) => r.room === 'bed3')!;
    expect(bed3.faces.map((b) => b.deg).sort((a, b) => a - b)).toEqual([200, 290]);
    const widest = plan.openings.filter((o) => o.room === 'bed3').sort((a, b) => b.w - a.w)[0];
    expect(bed3.faces[0].deg).toBe(widest.wall === 'back' ? 200 : 290);
  });

  it('turns the main door with the plan, whichever wall it is on', () => {
    // The New Generation flat's door is at the end of the corridor, on its west wall in the plan.
    const plan = templateById('newgen-4room-94')!.plan;
    expect(doorFacing(plan, 0)).toEqual({ out: { deg: 270, point: 'W' }, in: { deg: 90, point: 'E' } });
    expect(doorFacing(plan, 90)!.out.deg).toBe(0);
    // Mirrored, the flat is the same flat seen in a mirror: the door looks the other way across the plan.
    expect(doorFacing(mirror(plan), 0)!.out.deg).toBe(90);
  });

  it('holds each figure to its unit and each block to its number on screen', () => {
    expect(unbroken('Blk 440C has flats at this height, 51 m away: 40 storeys, 3 decks, 2 floors.')).toBe(
      'Blk 440C has flats at this height, 51 m away: 40 storeys, 3 decks, 2 floors.'
    );
    // Not a unit: left alone.
    expect(unbroken('From storey 4 up, 2 more')).toBe('From storey 4 up, 2 more');
  });

  it('writes a bearing as the app shows it and as it is said', () => {
    expect(bearingWords({ deg: 328, point: 'NNW' })).toBe('NNW, 328°');
    expect(bearingWords({ deg: 328, point: 'NNW' }, true)).toBe('north-north-west (328°)');
  });
});

describe('the question for the agent', () => {
  const wall = neighbour('100002', '2', rect(-48, -100, -38, 100), 30);
  const block = blockOf([{ outer: slab(270), holes: [] }], [wall]);
  const west = facadeFacing(facades(block.footprint), 270)!;
  const known = { neighbourStoreys: { '100002': 20 }, neighbourKinds: { '100002': 'residential' as const } };

  it('names what stands in front of the living room and how far, and asks if that is the view', () => {
    const { view, plan } = look(block, west, 5, known);
    expect(viewQuestion(plan, view)).toBe('In a model of the block, the living room looks at Blk 2, about 30 m away. Is that the view from this unit?');
  });

  it('over the roofs, says only that the model has no block in front, and asks what is there', () => {
    const { view, plan } = look(block, west, 25, known);
    expect(viewQuestion(plan, view)).toBe(`A model of the block shows no HDB block above eye level in front of the living room within ${REACH} m. What does it look out on?`);
  });

  it("across a courtyard, says it faces the block's own wing", () => {
    const court = blockOf([{ outer: rect(-30, -30, 30, 30), holes: [rect(-15, -15, 15, 15).reverse()] }]);
    const facade = facadeFacing(
      facades(court.footprint).filter((f) => f.ring === 1),
      90
    )!;
    const { view, plan } = look(court, facade, 3, { storeys: 12 });
    const d = Math.round(living(view, plan).seen[0].near);
    expect(viewQuestion(plan, view)).toBe(`In a model of the block, the living room faces the block's own wing, about ${d} m away. Is that the view from this unit?`);
  });

  it('asks about the corridor when the living room window opens onto it, placed or typical', () => {
    const plan = templateById('improved-3room-65')!.plan;
    const { view } = look(blockOf([{ outer: slab(270), holes: [] }]), west, 6, { plan });
    const asked = "In this layout the living room's window opens onto the common corridor. Is that so in this unit?";
    expect(viewQuestion(plan, view)).toBe(asked);
    expect(viewQuestion(plan, null)).toBe(asked);
  });

  it('for the typical flat with no corridor window, only asks', () => {
    expect(viewQuestion(HERO, null)).toBe('What does the living room look out on? Is there a block in front, and how near?');
  });
});

describe('a real case: Blk 440A Clementi Ave 3, from the bundled snapshot', () => {
  const look440 = lookupDemo();
  const block = look440.block.data;
  const known = knownNeighbourHeights(block);
  const plan = layoutFor(usualOption(look440, flatOptions(look440)), look440).candidate!.template.plan;
  // The side that looks NNW, over the car park towards Blk 440B and 440C.
  const side = facades(block.footprint).reduce((a, b) => (Math.abs(b.bearing - 328) < Math.abs(a.bearing - 328) ? b : a));
  const at = (storey: number): Outlook =>
    outlookOf(
      shadeScene({
        block,
        storeys: look440.facts.data.storeys,
        storeysKnown: true,
        neighbourStoreys: known.storeys,
        neighbourKinds: Object.fromEntries(known.found.map((h) => [h.postal, h.kind])),
        plan,
        bearing: northForFacing(plan, side.bearing),
        storey,
        facade: side,
        along: 0.5
      }),
      plan,
      storey
    )!;

  /** Where a ray from a point first meets a footprint, worked out here on its own, edge by edge. */
  function firstMeet(from: XY, bearing: number, ring: Ring): number {
    const ux = Math.sin(bearing * DEG);
    const uy = Math.cos(bearing * DEG);
    let best = Infinity;
    for (let i = 0; i < ring.length; i++) {
      const [x0, y0] = ring[i];
      const [x1, y1] = ring[(i + 1) % ring.length];
      const ex = x1 - x0;
      const ey = y1 - y0;
      const den = ux * ey - uy * ex;
      if (Math.abs(den) < 1e-12) continue;
      const t = ((x0 - from[0]) * ey - (y0 - from[1]) * ex) / den;
      const s = ((x0 - from[0]) * uy - (y0 - from[1]) * ux) / den;
      if (t > 0 && s >= 0 && s <= 1) best = Math.min(best, t);
    }
    return best;
  }

  it('on the 25th storey the living room looks at Blk 440C, 40 storeys, about 51 m off', () => {
    const view = at(25);
    const w = living(view, plan);
    expect(Math.round(w.bearing)).toBe(328);
    const c = block.neighbours.find((n) => n.blk === '440C')!;
    expect(w.ahead.stop?.b.blk).toBe('440C');
    // Straight out meets 440C's footprint where the map says it does.
    expect(w.ahead.stop!.at).toBeCloseTo(firstMeet(w.at, w.bearing, c.footprint.parts[0].outer), 6);
    // Over the car park first, which is 3 storeys and far below.
    expect(w.ahead.over.map((m) => m.b.blk)).toEqual(['440']);
    const s = w.seen[0];
    expect(s.b.blk).toBe('440C');
    expect(s.near).toBeGreaterThan(45);
    expect(s.near).toBeLessThan(56);
    // 440C's top is 113.9 m; the eye on the 25th storey is at 69.5 m.
    expect(s.rise).toBeCloseTo(roofHeight(40) + PARAPET - (floorHeight(25) + EYE), 9);
    expect(s.clears).toBeNull();
    // 440B stands off to the left (west-north-west), at the edge of the view.
    expect(w.seen.find((x) => x.b.blk === '440B')?.side).toBe(-1);
    const f = findingsOf(w, plan, view);
    expect(f.short).toBe(`Looks at Blk 440C, ${Math.round(s.near)} m away`);
    expect(f.ahead).toBe(`It looks at Blk 440C, ${Math.round(s.near)} m away: 40 storeys, 15 above this one.`);
    expect(f.spread).toBe('No storey of Blk 440A sees over it. Open sky across a third of the view among the blocks Blk has.');
    expect(f.privacy).toBe(`Blk 440C has flats at this height, ${Math.round(s.near)} m away.`);
    expect(w.guess).toBe(false);
  });

  it('on the 3rd storey it looks at the car park standing against the block, and clears it from storey 4', () => {
    const view = at(3);
    const w = living(view, plan);
    expect(w.ahead.stop?.b.kind).toBe('carpark');
    expect(w.ahead.stop!.at).toBeLessThan(AGAINST);
    // The car park's parapet is 10.3 m up, 2.4 m above the eye; on the 4th storey the eye is at 10.7 m.
    expect(w.ahead.stop!.rise).toBeCloseTo(roofHeight(3) + PARAPET - (floorHeight(3) + EYE), 9);
    expect(w.seen[0].clears).toBe(4);
    const f = findingsOf(w, plan, view);
    expect(f.short).toBe('Looks at the car park at Blk 440, right outside');
    // Its height in storeys, as HDB's property record has it: HDB's car park list, which Nearby quotes, counts 6 decks for it.
    expect(f.ahead).toBe('It looks at the car park at Blk 440, right outside, against the block: 3 storeys, its top above eye level. It fills the view.');
    expect(f.spread).toBe('From storey 4 up, the view clears it.');
    expect(f.privacy).toBe('The car park at Blk 440 has floors at this height, right outside, against the block.');
    expect(`${f.ahead} ${f.spread} ${f.privacy} ${f.short}`).not.toMatch(/deck/);
  });

  it('keeps the living room in brief for the shortlist: the short finding and how far it sees', () => {
    const high = at(25);
    const near = Math.round(living(high, plan).seen[0].near);
    expect(briefOf(high, plan, 'living')).toEqual({ line: `Looks at Blk 440C, ${near} m away`, m: near, guess: false });
    const low = at(3);
    // Against the block, the distance is kept only to rank by; the line says "right outside".
    const car = Math.max(1, Math.round(living(low, plan).seen[0].near));
    expect(car).toBeLessThan(AGAINST);
    expect(briefOf(low, plan, 'living')).toEqual({ line: 'Looks at the car park at Blk 440, right outside', m: car, guess: false });
    expect(briefOf(null, plan, 'living')).toBeNull();
  });

  it("from the back of the typical layout, the kitchen looks back into 440A's own footprint", () => {
    for (const storey of [3, 25]) {
      const kitchen = roomOutlook(at(storey), plan, 'kitchen')!;
      expect(kitchen.ahead.inside).toBe(true);
    }
  });
});

describe('roomWords', () => {
  it('names a room as a sentence does, keeping WC an abbreviation', () => {
    expect(roomWords('WC')).toBe('the WC');
    expect(roomWords('Bath/WC 2')).toBe('the bath/WC 2');
    expect(roomWords('Living')).toBe('the living room');
    expect(roomWords('Bedroom 2')).toBe('bedroom 2');
    expect(roomWords('Kitchen extension')).toBe('the kitchen extension');
  });
});
