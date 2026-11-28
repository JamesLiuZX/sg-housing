import { describe, expect, it } from 'vitest';
import { boundsOf } from '../plan/geometry';
import { hero4room } from '../plan/hero4room';
import type { Plan } from '../plan/types';
import { Nav, type P2 } from './nav';

/**
 * Viewer.removeWall rebuilds the way round the flat without the walls taken
 * down, so a walk goes through the gap. This is that, on the hero flat:
 * bedrooms 2 and 3 share a wall with no door in it.
 */
const b = boundsOf(hero4room);
const cx = (b.minX + b.maxX) / 2;
const cy = (b.minY + b.maxY) / 2;
const toWorld = (x: number, y: number): [number, number] => [(x - cx) / 1000, (y - cy) / 1000];
const at = (x: number, y: number): P2 => {
  const [wx, wz] = toWorld(x, y);
  return { x: wx, z: wz };
};
const length = (pts: P2[]) => pts.slice(1).reduce((s, p, i) => s + Math.hypot(p.x - pts[i].x, p.z - pts[i].z), 0);
const without = (plan: Plan, id: string): Plan => ({ ...plan, walls: plan.walls.filter((w) => w.id !== id) });

describe('walking through a wall taken down', () => {
  // Either side of p-beds (x = 6300), a metre from it, clear of the beds against the facade.
  const bed2 = at(5700, 2700);
  const bed3 = at(6900, 2700);

  it('goes round by the doors and the hallway while the wall stands', () => {
    const route = new Nav(hero4room, toWorld).path(bed2, bed3);
    expect(route).not.toBeNull();
    expect(route!.length).toBeGreaterThan(2);
    // Out into the hallway (y > 3200 on the plan) and back.
    expect(Math.max(...route!.map((p) => p.z))).toBeGreaterThan(at(0, 3300).z);
    expect(length(route!)).toBeGreaterThan(2);
  });

  it('goes straight through once it is down', () => {
    const route = new Nav(without(hero4room, 'p-beds'), toWorld).path(bed2, bed3);
    expect(route).not.toBeNull();
    expect(route!.length).toBe(2);
    expect(length(route!)).toBeLessThan(1.4);
  });
});
