import { describe, expect, it } from 'vitest';
import { clearAreaSqm, pointInPoly } from '../plan/geometry';
import { hero4room } from '../plan/hero4room';
import { mirror } from '../plan/mirror';
import { templates } from '../plan/templates';
import type { Item, Plan, Room } from '../plan/types';
import { validatePlan } from '../plan/validate';
import { deriveFixtures, footprint, lightsOf, overlap, roomKind, withFixtures } from './fixtures';

/** Kinds the validator knows; the ceiling fittings and curtains are derived only, never listed. */
const LISTED = new Set(['aircon', 'wardrobe', 'washer', 'shoeCabinet', 'wc', 'vanity', 'showerScreen', 'counter', 'fridge']);

const room = (name: string, id = 'r'): Room => ({ id, name, poly: [[0, 0], [1000, 0], [1000, 1000], [0, 1000]], finish: 'tile' });
const inRoom = (p: Plan, it: Item, id: string) => pointInPoly(it.x, it.y, p.rooms.find((r) => r.id === id)!.poly);
const errors = (p: Plan) => validatePlan(p).filter((i) => i.level === 'error');
/** The plan with the derived fittings the validator knows listed as its own items. */
const asListed = (p: Plan, derived: Item[]): Plan => ({ ...p, items: [...p.items, ...derived.filter((it) => LISTED.has(it.kind))] });
const strip = (p: Plan, kinds: string[]): Plan => ({ ...p, items: p.items.filter((it) => !kinds.includes(it.kind)) });

const layouts: [string, Plan][] = templates.flatMap((t) => [
  [t.id, t.plan] as [string, Plan],
  [`${t.id} mirrored`, mirror(t.plan)] as [string, Plan]
]);

describe('roomKind', () => {
  it('reads the names HDB plans use', () => {
    expect(roomKind(room('Living/Dining'))).toBe('living');
    expect(roomKind(room('Dining'))).toBe('dining');
    expect(roomKind(room('Main bedroom'))).toBe('bedroom');
    expect(roomKind(room('Bedroom 2'))).toBe('bedroom');
    expect(roomKind(room('Master bedroom', 'mbr'))).toBe('bedroom');
    expect(roomKind(room('Master bath', 'mbath'))).toBe('bath');
    expect(roomKind(room('Bath/WC 1'))).toBe('bath');
    expect(roomKind(room('Household shelter'))).toBe('shelter');
    expect(roomKind(room('Store'))).toBe('shelter');
    expect(roomKind(room('Service yard'))).toBe('yard');
    expect(roomKind(room('Kitchen extension'))).toBe('kitchen');
    expect(roomKind(room('Study nook'))).toBe('study');
    expect(roomKind(room('Hallway', 'hall'))).toBe('hall');
    expect(roomKind(room('Utility'))).toBe('other');
  });
});

describe('ceiling fittings', () => {
  it('hangs a fan in the living room and a flush light at every other light, none where a pendant hangs', () => {
    const got = deriveFixtures(hero4room);
    const fans = got.filter((it) => it.kind === 'ceilingFan');
    expect(fans).toHaveLength(1);
    expect(inRoom(hero4room, fans[0], 'living')).toBe(true);
    const lights = got.filter((it) => it.kind === 'ceilingLight');
    // Eleven lights in the plan: one is the dining pendant's, one the living room's fan.
    expect(lights).toHaveLength(9);
    for (const l of lights) expect(hero4room.items.some((p) => p.kind === 'pendant' && Math.hypot(p.x - l.x, p.y - l.y) < 450)).toBe(false);
  });

  it('gives every room a light, adding one in the middle of a room the plan left without', () => {
    const p: Plan = { ...hero4room, lights: hero4room.lights.slice(1) };
    const lights = lightsOf(p);
    for (const r of p.rooms) expect(lights.some(([x, y]) => pointInPoly(x, y, r.poly)), r.id).toBe(true);
    expect(withFixtures(p).lights).toHaveLength(hero4room.lights.length);
  });
});

describe('curtains', () => {
  it('draws curtains at the living room and bedroom windows, and none in the kitchen, yard or bathrooms', () => {
    const got = deriveFixtures(hero4room).filter((it) => it.kind === 'curtain');
    const rooms = got.map((it) => hero4room.rooms.find((r) => pointInPoly(it.x, it.y, r.poly))!.id).sort();
    expect(rooms).toEqual(['bed2', 'bed3', 'living', 'mbr']);
  });

  for (const [name, plan] of layouts) {
    it(`keeps every stack on its own wall and clear of the furniture it stands over, in ${name}`, () => {
      for (const c of deriveFixtures(plan).filter((it) => it.kind === 'curtain')) {
        const o = c.opts!;
        expect(Number(o.l ?? 0) + Number(o.r ?? 0)).toBeGreaterThan(0);
        for (const side of ['l', 'r']) {
          if (!o[side]) continue;
          // The stack reaches past the window's edge no further than its own width.
          expect(Number(o[`${side}Reach`])).toBeGreaterThanOrEqual(0);
          expect(Number(o[`${side}Reach`])).toBeLessThanOrEqual(Number(o[side]));
          expect(Number(o[`${side}Hem`])).toBeLessThan(Number(o.top) - 500);
        }
      }
    });
  }
});

describe('standing fan', () => {
  for (const [name, plan] of layouts) {
    it(`stands one fan in a corner of a bedroom or the living room of ${name}, in nobody's way`, () => {
      const got = deriveFixtures(plan);
      const fans = got.filter((it) => it.kind === 'standingFan');
      expect(fans).toHaveLength(1);
      const room = plan.rooms.find((r) => pointInPoly(fans[0].x, fans[0].y, r.poly))!;
      expect(['bedroom', 'living']).toContain(roomKind(room));
      // The validator does not list fans; a plant of the same round footprint stands in for it.
      const listed = asListed(plan, got);
      expect(errors({ ...listed, items: [...listed.items, { ...fans[0], kind: 'plant', w: 400, d: 400 }] })).toEqual([]);
      // And no floor-length curtain stands where it does.
      for (const c of got.filter((it) => it.kind === 'curtain')) expect(Math.hypot(c.x - fans[0].x, c.y - fans[0].y) > 300 || Number(c.opts?.lHem) > 100 || Number(c.opts?.rHem) > 100).toBe(true);
    });
  }
});

describe('fittings a layout leaves out', () => {
  for (const [name, plan] of layouts) {
    it(`adds nothing the layout lists already, in ${name}`, () => {
      const got = deriveFixtures(plan);
      expect(got.filter((it) => LISTED.has(it.kind))).toEqual([]);
      expect(errors(asListed(plan, got))).toEqual([]);
    });

    it(`puts an air-conditioner in the living room and each bedroom of ${name} without them`, () => {
      const bare = strip(plan, ['aircon']);
      const got = deriveFixtures(bare).filter((it) => it.kind === 'aircon');
      const wanted = bare.rooms.filter((r) => ['living', 'bedroom'].includes(roomKind(r)));
      for (const r of wanted) expect(got.filter((it) => inRoom(bare, it, r.id)), r.id).toHaveLength(1);
      expect(errors(asListed(bare, got))).toEqual([]);
    });

    it(`builds a wardrobe into each bedroom of ${name} that has none, clear of doors, windows and furniture`, () => {
      const bare = strip(plan, ['wardrobe']);
      const got = deriveFixtures(bare);
      const robes = got.filter((it) => it.kind === 'wardrobe');
      const beds = bare.rooms.filter((r) => roomKind(r) === 'bedroom');
      // Every bedroom gets one where its walls allow; none goes in any other room.
      expect(robes.length).toBeGreaterThanOrEqual(beds.length - 1);
      for (const w of robes) expect(beds.some((r) => inRoom(bare, w, r.id))).toBe(true);
      for (const w of robes) expect(w.w).toBeGreaterThanOrEqual(900);
      expect(errors(asListed(bare, got))).toEqual([]);
    });
  }

  for (const [name, plan] of layouts) {
    it(`fits out the service yard, the front door, the bathrooms and the kitchen of ${name} when it lists none of them`, () => {
      const bare = strip(plan, ['washer', 'shoeCabinet', 'wc', 'vanity', 'showerScreen', 'counter', 'fridge']);
      const got = deriveFixtures(bare);
      const count = (kind: string) => got.filter((it) => it.kind === kind).length;
      // The washer goes in the service yard, or in the kitchen of a flat that has none (a 1970s flat has a utility room).
      const yard = bare.rooms.find((r) => roomKind(r) === 'yard') ?? bare.rooms.find((r) => roomKind(r) === 'kitchen')!;
      expect(got.filter((it) => it.kind === 'washer' && inRoom(bare, it, yard.id))).toHaveLength(1);
      expect(count('shoeCabinet')).toBe(1);
      const baths = bare.rooms.filter((r) => roomKind(r) === 'bath');
      for (const r of baths) {
        expect(got.filter((it) => it.kind === 'wc' && inRoom(bare, it, r.id)), r.id).toHaveLength(1);
        // A basin beside the WC wherever there is room for both; the WC and the bath of a 1970s flat (1.3 and 1.8 m²) have none.
        const basins = got.filter((it) => it.kind === 'vanity' && inRoom(bare, it, r.id)).length;
        if (clearAreaSqm(bare, r) >= 2.4) expect(basins, r.id).toBe(1);
        else expect(basins, r.id).toBeLessThanOrEqual(1);
      }
      const kitchen = bare.rooms.find((r) => roomKind(r) === 'kitchen')!;
      const counters = got.filter((it) => it.kind === 'counter' && inRoom(bare, it, kitchen.id));
      expect(counters).toHaveLength(1);
      expect(typeof counters[0].opts?.sink).toBe('number');
      expect(errors(asListed(bare, got))).toEqual([]);
    });

    it(`furnishes ${name} with every fitting when it lists none, and every room can still be walked into`, () => {
      const bare = strip(plan, [...LISTED]);
      const got = deriveFixtures(bare);
      expect(got.filter((it) => it.kind === 'aircon').length).toBeGreaterThanOrEqual(bare.rooms.filter((r) => ['living', 'bedroom'].includes(roomKind(r))).length);
      expect(errors(asListed(bare, got))).toEqual([]);
    });
  }

  it('keeps a derived air-conditioner off a derived wardrobe and off a curtain track', () => {
    const bare = strip(hero4room, ['aircon', 'wardrobe']);
    const got = deriveFixtures(bare);
    const units = got.filter((it) => it.kind === 'aircon');
    const tall = got.filter((it) => it.kind === 'wardrobe');
    for (const a of units) for (const t of tall) expect(overlap(footprint(a)[0], footprint(t)[0])).toBeLessThanOrEqual(2);
    expect(errors(asListed(bare, got))).toEqual([]);
  });
});
