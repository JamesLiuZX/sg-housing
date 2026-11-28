import * as THREE from 'three';
import { boundsOf, centroid, clearAreaSqm, frameOf, offsetPoly, openingsOf, pointInPoly, solidSpans, wallOnEdge } from '../plan/geometry';
import type { Item, Opening, Plan, Pt, Wall, WallKind } from '../plan/types';
import { corridorRoofs } from '../sg/shade';
import { buildField, type LightField } from './field';
import { LOOKS, bakeFloor, bakeGroundShadow, floorLook, floorUv, lookCanvas, planksAlongY, type FloorLook } from './floorTexture';
import { withFixtures } from './fixtures';
import { furnish } from './furniture';
import { PAL, col, depthFor, glowMaterial, shade, tableMaterial, type Uniforms } from './materials';
import { Kit, holdable } from './mesh';
import type { MirrorUniforms } from './reflection';

export interface RoomAnchor {
  id: string;
  name: string;
  areaSqm: number;
  pos: THREE.Vector3;
}

/** What the viewer needs to decide which walls to cut down for the camera. */
export interface WallCut {
  /** Centre of the wall and its left normal, world. */
  x: number;
  z: number;
  nx: number;
  nz: number;
  /** For walls on the outline, which side of the normal is outdoors (+1 or -1). 0 for walls inside. */
  out: number;
  /** Parapets are low already and stay as they are. */
  cuttable: boolean;
}

export interface WallHit {
  wall: number;
  distance: number;
  point: THREE.Vector3;
}

export interface Built {
  root: THREE.Group;
  caps: THREE.Mesh;
  /** Walls above door heads, the ceiling and the corridor above: seen only from inside, but always casting shadow. */
  shell: THREE.Mesh[];
  /**
   * The corridor of the storey above, over the plan's common corridor or access balcony, when it has one: the slab
   * sg/shade.ts stops the sun with. Never seen from above; casts the sun's shadow always; walking, the soffit outside.
   */
  roof: THREE.Mesh | null;
  /** The floor and what lies under it: the slab's edge and the table. Never drawn into the floor's own mirror. */
  under: THREE.Object3D[];
  /** The bloom round the windows, seen only under the ceiling. */
  glow: THREE.Mesh;
  /**
   * Furniture meshes to hide when the flat is shown bare. The solid furniture is not among them: it holds
   * the flat's own fittings too, and its shader shrinks away only the loose pieces (mesh.ts, `Hold`).
   */
  furniture: THREE.Object3D[];
  lamps: THREE.Mesh;
  /** The plan as built: its own items and lights, and the fittings derived from it (fixtures.ts). */
  plan: Plan;
  anchors: RoomAnchor[];
  cuts: WallCut[];
  field: LightField;
  table: THREE.ShaderMaterial;
  /** World size of the table shadow image, metres. */
  tableSize: THREE.Vector2;
  box: THREE.Box3;
  height: number;
  /** Top of what casts the flat's shadow, metres: the ceiling, or the corridor above where there is one. */
  top: number;
  /** Thickness of the slab the model stands on, metres. */
  base: number;
  toWorld: (x: number, y: number) => [number, number];
  entry: THREE.Vector3;
  /** The first wall a ray meets, given how tall each wall stands right now. */
  pick: (ray: THREE.Ray, top: (wall: number) => number) => WallHit | null;
  /**
   * The floor's contact shading and the light field made again for the flat
   * as it now stands: `plan` is the plan as built with the walls taken down
   * left out. `field` is then a new one, and its bounce wants spreading again.
   */
  rebake: (plan: Plan) => void;
  dispose: () => void;
}

const BASE = 0.14;
/** The skirting: its height, metres, and how far it stands off the wall, mm. */
const SKIRT_H = 0.08;
const SKIRT_T = 12;

const RULE_COLOUR: Record<WallKind, number> = {
  external: PAL.ruleNo,
  structural: PAL.ruleNo,
  shelter: PAL.ruleShelter,
  partition: PAL.ruleYes,
  parapet: PAL.capParapet
};

/** How far each kind of section cap sits above its wall, so where walls overlap the stronger one is drawn. */
const CAP_LIFT: Record<WallKind, number> = { partition: 0.003, external: 0.005, structural: 0.005, shelter: 0.007, parapet: 0.002 };

/** Hand-rolled quad buffer with the extra per-vertex data the wall shaders need. */
class Quads {
  private pos: number[] = [];
  private nor: number[] = [];
  private rgb: number[] = [];
  private rule: number[] = [];
  private delay: number[] = [];
  private wall: number[] = [];
  private lift: number[] = [];
  private plan: number[] = [];
  private idx: number[] = [];

  quad(p: THREE.Vector3[], n: THREE.Vector3, c: THREE.Color, rule: THREE.Color, delay: number, wall: number, lift = 0, planOnly = 0): void {
    const base = this.pos.length / 3;
    // Keep the winding consistent with the stated normal so back faces cull correctly.
    const e1 = p[1].clone().sub(p[0]);
    const e2 = p[2].clone().sub(p[0]);
    const order = e1.cross(e2).dot(n) < 0 ? [0, 3, 2, 1] : [0, 1, 2, 3];
    for (const i of order) {
      this.pos.push(p[i].x, p[i].y, p[i].z);
      this.nor.push(n.x, n.y, n.z);
      this.rgb.push(c.r, c.g, c.b);
      this.rule.push(rule.r, rule.g, rule.b);
      this.delay.push(delay);
      this.wall.push(wall);
      this.lift.push(lift);
      this.plan.push(planOnly);
    }
    this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  build(caps = false): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.rgb, 3));
    g.setAttribute('aRule', new THREE.Float32BufferAttribute(this.rule, 3));
    g.setAttribute('aDelay', new THREE.Float32BufferAttribute(this.delay, 1));
    g.setAttribute('aWall', new THREE.Float32BufferAttribute(this.wall, 1));
    if (caps) {
      g.setAttribute('aLift', new THREE.Float32BufferAttribute(this.lift, 1));
      g.setAttribute('aPlan', new THREE.Float32BufferAttribute(this.plan, 1));
    }
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}

function capColour(wall: Wall, overWindow: boolean): number {
  if (wall.kind === 'parapet') return PAL.capParapet;
  if (overWindow) return PAL.capWindow;
  return wall.kind === 'partition' ? PAL.capPartition : PAL.capSolid;
}

function ruleColour(wall: Wall): number {
  if (wall.kind === 'partition' && wall.wet) return PAL.ruleWet;
  return RULE_COLOUR[wall.kind];
}

/** Builds the flat. With `mirror`, its glossy floors reflect the room while walking (reflection.ts). */
export function buildFlat(plan: Plan, u: Uniforms, maxAniso: number, mirror?: MirrorUniforms): Built {
  // The fittings every flat has, where the layout leaves them out: from here on, the plan as built.
  plan = withFixtures(plan);
  const b = boundsOf(plan);
  const cx = (b.minX + b.maxX) / 2;
  const cy = (b.minY + b.maxY) / 2;
  const toWorld = (x: number, y: number): [number, number] => [(x - cx) / 1000, (y - cy) / 1000];
  const H = plan.height / 1000;
  const root = new THREE.Group();

  const reach = Math.max(...plan.outline.map((p) => Math.hypot(p[0] - plan.entry.x, p[1] - plan.entry.y)));
  const delayOf = (x: number, y: number) => Math.min(1, Math.hypot(x - plan.entry.x, y - plan.entry.y) / reach);

  const field = buildField(plan, toWorld);
  u.uField.value = field.texture;
  u.uFieldDir.value = field.direction;
  u.uFieldRect.value.copy(field.rect);

  // ── Walls ────────────────────────────────────────────────────────────────
  const wallQ = new Quads();
  const capQ = new Quads();
  const headQ = new Quads();
  const UP = new THREE.Vector3(0, 1, 0);
  const DOWN = new THREE.Vector3(0, -1, 0);
  const white = col(PAL.paint);
  const planInk = col(PAL.planLine);
  const skirtCol = col(PAL.skirting);
  /** Whether a point on the plan lies in a room that has a skirting: one finished in porcelain or vinyl. Tiled and screeded rooms do not. */
  const skirted = (x: number, y: number) => {
    const room = plan.rooms.find((r) => pointInPoly(x, y, r.poly));
    if (!room) return false;
    const look = floorLook(room.finish, room);
    return look === 'porcelain' || look === 'planks';
  };

  plan.walls.forEach((wall, wi) => {
    const f = frameOf(wall);
    const wh = (wall.h ?? plan.height) / 1000;
    const half = wall.t / 2;
    const delay = delayOf((wall.a[0] + wall.b[0]) / 2, (wall.a[1] + wall.b[1]) / 2);
    const rule = col(ruleColour(wall));
    const lift = CAP_LIFT[wall.kind];
    /** A point in the wall's frame: u along it from `a`, v across it toward the left normal, mm; y in metres. */
    const at = (uu: number, v: number, y: number) => {
      const [x, z] = toWorld(wall.a[0] + f.dx * uu + f.nx * v, wall.a[1] + f.dy * uu + f.ny * v);
      return new THREE.Vector3(x, y, z);
    };
    const nIn = new THREE.Vector3(f.nx, 0, f.ny);
    const nOut = nIn.clone().negate();
    const dFwd = new THREE.Vector3(f.dx, 0, f.dy);
    const dBack = dFwd.clone().negate();
    /** A flat mark lying on the cap or the floor: a strip from u0 to u1 between v0 and v1. */
    const mark = (u0: number, u1: number, v0: number, v1: number, y: number, c: THREE.Color, markLift: number, planOnly: number) =>
      capQ.quad([at(u0, v0, y), at(u1, v0, y), at(u1, v1, y), at(u0, v1, y)], UP, c, wall.kind === 'parapet' ? c : rule, delay, wi, markLift, planOnly);

    const block = (u0: number, u1: number, y0: number, y1: number, into: Quads, capHex: number | null) => {
      const lo = y0 <= 0 ? -0.04 : y0;
      into.quad([at(u0, half, lo), at(u1, half, lo), at(u1, half, y1), at(u0, half, y1)], nIn, white, rule, delay, wi);
      into.quad([at(u0, -half, lo), at(u1, -half, lo), at(u1, -half, y1), at(u0, -half, y1)], nOut, white, rule, delay, wi);
      into.quad([at(u0, -half, lo), at(u0, half, lo), at(u0, half, y1), at(u0, -half, y1)], dBack, white, rule, delay, wi);
      into.quad([at(u1, -half, lo), at(u1, half, lo), at(u1, half, y1), at(u1, -half, y1)], dFwd, white, rule, delay, wi);
      if (y0 > 0) into.quad([at(u0, -half, y0), at(u1, -half, y0), at(u1, half, y0), at(u0, half, y0)], DOWN, white, rule, delay, wi);
      if (capHex === null) into.quad([at(u0, -half, y1), at(u1, -half, y1), at(u1, half, y1), at(u0, half, y1)], UP, white, rule, delay, wi);
      else mark(u0, u1, -half, half, y1, col(capHex), lift, 0);
      if (y0 <= 0 && wall.kind !== 'parapet') skirt(u0, u1);
    };

    /** The skirting along each face of a stretch of wall that fronts a room with one: SKIRT_H tall, SKIRT_T proud. */
    const skirt = (u0: number, u1: number) => {
      const mid = (u0 + u1) / 2;
      for (const side of [1, -1]) {
        const probe = side * (half + 150);
        if (!skirted(wall.a[0] + f.dx * mid + f.nx * probe, wall.a[1] + f.dy * mid + f.ny * probe)) continue;
        const v0 = side * half;
        const v1 = side * (half + SKIRT_T);
        wallQ.quad([at(u0, v1, 0), at(u1, v1, 0), at(u1, v1, SKIRT_H), at(u0, v1, SKIRT_H)], side > 0 ? nIn : nOut, skirtCol, rule, delay, wi);
        wallQ.quad([at(u0, v0, SKIRT_H), at(u1, v0, SKIRT_H), at(u1, v1, SKIRT_H), at(u0, v1, SKIRT_H)], UP, skirtCol, rule, delay, wi);
        wallQ.quad([at(u0, v0, 0), at(u0, v1, 0), at(u0, v1, SKIRT_H), at(u0, v0, SKIRT_H)], dBack, skirtCol, rule, delay, wi);
        wallQ.quad([at(u1, v0, 0), at(u1, v1, 0), at(u1, v1, SKIRT_H), at(u1, v0, SKIRT_H)], dFwd, skirtCol, rule, delay, wi);
      }
    };

    let cursor = -half;
    for (const o of openingsOf(plan, wall.id)) {
      if (o.at > cursor) block(cursor, o.at, 0, wh, wallQ, capColour(wall, false));
      const sill = (o.sill ?? 0) / 1000;
      const head = (o.head ?? plan.height) / 1000;
      if (o.type === 'window') {
        if (sill > 0) block(o.at, o.at + o.w, 0, sill, wallQ, null);
        if (head < wh) block(o.at, o.at + o.w, head, wh, wallQ, capColour(wall, true));
        // The glazing line of the plan symbol, kept on the cap.
        mark(o.at + 40, o.at + o.w - 40, -9, 9, wh, col(0x5f8293), lift + 0.0015, 0);
      } else if (o.type === 'door') {
        if (head < wh) block(o.at, o.at + o.w, head, wh - 0.002, headQ, null);
        doorSymbol(o, wall.t, (pts) => capQ.quad(pts.map(([uu, v]) => at(uu, v, 0)), UP, planInk, planInk, delay, wi, 0.004, 1));
      }
      cursor = o.at + o.w;
    }
    const end = f.len + half;
    if (end > cursor) block(cursor, end, 0, wh, wallQ, capColour(wall, false));
  });

  const walls = new THREE.Mesh(
    wallQ.build(),
    shade(new THREE.MeshLambertMaterial({ vertexColors: true }), u, { rise: true, fold: true, rule: 0.6, field: true, foot: 0.5, head: H, soft: true })
  );
  walls.castShadow = true;
  walls.receiveShadow = true;
  walls.customDepthMaterial = depthFor('rise', u);
  root.add(walls);

  const caps = new THREE.Mesh(capQ.build(true), shade(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true }), u, { rise: true, fold: true, cap: true, rule: 1 }));
  caps.renderOrder = 2;
  root.add(caps);

  // Door heads are hidden in the dollhouse so doorways read from above, but they always cast
  // their shadow: without it the sun would slip into a room over the top of every door.
  const heads = new THREE.Mesh(
    headQ.build(),
    shade(new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0 }), u, { rise: true, fold: true, field: true, head: H, soft: true })
  );
  heads.castShadow = true;
  heads.receiveShadow = true;
  heads.customDepthMaterial = depthFor('rise', u);
  // Unseen until walking, and writing no depth either, or doorways would show holes from above.
  const headMat = heads.material as THREE.Material;
  headMat.colorWrite = false;
  headMat.depthWrite = false;
  root.add(heads);

  // ── Windows and doors ────────────────────────────────────────────────────
  const fit = new Kit();
  plan.walls.forEach((wall, wi) => {
    const f = frameOf(wall);
    const theta = Math.atan2(f.dy, f.dx);
    for (const o of openingsOf(plan, wall.id)) {
      const [x, z] = toWorld(wall.a[0] + f.dx * o.at, wall.a[1] + f.dy * o.at);
      const w = o.w / 1000;
      const delay = delayOf(wall.a[0] + f.dx * (o.at + o.w / 2), wall.a[1] + f.dy * (o.at + o.w / 2));
      // The side of the wall the window's room is on, for its sill: toward the wall's left normal, or away from it.
      const room = o.type === 'window' ? plan.rooms.find((r) => r.id === o.room) : undefined;
      const mid = o.at + o.w / 2;
      const probe = wall.t / 2 + 150;
      const inside = room && !pointInPoly(wall.a[0] + f.dx * mid + f.nx * probe, wall.a[1] + f.dy * mid + f.ny * probe, room.poly) ? -1 : 1;
      fit.place(
        x,
        z,
        -theta,
        delay,
        () => {
          if (o.type === 'window') windowUnit(fit, w, (o.sill ?? 0) / 1000, (o.head ?? plan.height) / 1000, wall.t / 1000, inside);
          else if (o.type === 'door') doorUnit(fit, o, w, wall.t / 1000);
        },
        { wall: wi }
      );
    }
  });
  const fittings = new THREE.Mesh(
    fit.solid.build(),
    shade(new THREE.MeshLambertMaterial({ vertexColors: true }), u, { rise: true, fold: true, field: true, soft: true })
  );
  fittings.castShadow = true;
  fittings.receiveShadow = true;
  fittings.customDepthMaterial = depthFor('rise', u);
  root.add(fittings);

  // Each pane is a closed box, so drawing front faces only puts one surface of glass between the eye and the view.
  const glass = new THREE.Mesh(
    fit.glass.build(),
    shade(new THREE.MeshLambertMaterial({ color: PAL.windowGlass, transparent: true, depthWrite: false }), u, { rise: true, fold: true, glass: true })
  );
  glass.renderOrder = 3;
  root.add(glass);

  // The bloom round each window on its room side, a little in front of the wall (glowMaterial).
  const gPos: number[] = [];
  const gP: number[] = [];
  const gHalf: number[] = [];
  const gIn: number[] = [];
  const gIdx: number[] = [];
  const REACH = 0.45;
  for (const o of plan.openings) {
    if (o.type !== 'window') continue;
    const wall = plan.walls.find((x) => x.id === o.wall);
    const room = plan.rooms.find((r) => r.id === o.room);
    if (!wall || !room) continue;
    const f = frameOf(wall);
    const mid = o.at + o.w / 2;
    const probe = wall.t / 2 + 150;
    const side = pointInPoly(wall.a[0] + f.dx * mid + f.nx * probe, wall.a[1] + f.dy * mid + f.ny * probe, room.poly) ? 1 : -1;
    const sill = (o.sill ?? 0) / 1000;
    const head = (o.head ?? plan.height) / 1000;
    const halfW = o.w / 2000;
    const halfH = (head - sill) / 2;
    const cy0 = (sill + head) / 2;
    const v = side * (wall.t / 2 + 4);
    const base = gPos.length / 3;
    for (const [px, py] of [
      [-halfW - REACH, Math.max(0.01, sill - REACH) - cy0],
      [halfW + REACH, Math.max(0.01, sill - REACH) - cy0],
      [halfW + REACH, Math.min(H - 0.01, head + REACH) - cy0],
      [-halfW - REACH, Math.min(H - 0.01, head + REACH) - cy0]
    ]) {
      const uu = mid + px * 1000;
      const [x, z] = toWorld(wall.a[0] + f.dx * uu + f.nx * v, wall.a[1] + f.dy * uu + f.ny * v);
      gPos.push(x, cy0 + py, z);
      gP.push(px, py);
      gHalf.push(halfW, halfH);
      gIn.push(f.nx * side, f.ny * side);
    }
    gIdx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const glowGeo = new THREE.BufferGeometry();
  glowGeo.setAttribute('position', new THREE.Float32BufferAttribute(gPos, 3));
  glowGeo.setAttribute('aP', new THREE.Float32BufferAttribute(gP, 2));
  glowGeo.setAttribute('aHalf', new THREE.Float32BufferAttribute(gHalf, 2));
  glowGeo.setAttribute('aIn', new THREE.Float32BufferAttribute(gIn, 2));
  glowGeo.setIndex(gIdx);
  const glow = new THREE.Mesh(glowGeo, glowMaterial(u));
  glow.renderOrder = 4;
  root.add(glow);

  // ── Floor, base and ceiling ──────────────────────────────────────────────
  const bake = bakeFloor(plan);
  const aoTex = new THREE.CanvasTexture(bake.ao);
  const [rx, rz] = toWorld(bake.minX, bake.minY);
  const rect = new THREE.Vector4(rx, rz, bake.sizeX / 1000, bake.sizeY / 1000);
  const [ex, ez] = toWorld(plan.entry.x, plan.entry.y);

  // The slab follows the outer face of each wall on the outline, however thick it is.
  const ring = plan.outline;
  const outer = offsetPoly(
    ring,
    ring.map((p, i) => -(wallOnEdge(plan, p, ring[(i + 1) % ring.length])?.t ?? 0) / 2)
  );
  const slabPolys: Pt[][] = plan.slabs.map((s) => [
    [s.rect[0], s.rect[1]],
    [s.rect[2], s.rect[1]],
    [s.rect[2], s.rect[3]],
    [s.rect[0], s.rect[3]]
  ]);
  const floorPolys = [outer, ...slabPolys];

  /** Flat polygons at height y facing up or down, each with texture coordinates from its own `uv` (plan mm in), if given. */
  const flat = (polys: (Pt[] | { poly: Pt[]; uv: (x: number, y: number) => [number, number] })[], y: number, up: boolean, grow = 0) => {
    const pos: number[] = [];
    const nor: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    for (const item of polys) {
      const src = Array.isArray(item) ? item : item.poly;
      const uvOf = Array.isArray(item) ? null : item.uv;
      const poly = grow ? offsetPoly(src, -grow) : src;
      const base = pos.length / 3;
      const pts = poly.map(([x, yy]) => new THREE.Vector2(x, yy));
      for (const [x, yy] of poly) {
        const [wx, wz] = toWorld(x, yy);
        pos.push(wx, y, wz);
        nor.push(0, up ? 1 : -1, 0);
        if (uvOf) uv.push(...uvOf(x, yy));
      }
      for (const [a, b2, c] of THREE.ShapeUtils.triangulateShape(pts, [])) {
        // Wind each triangle to agree with its normal, whichever way the outline was drawn.
        const ax = poly[b2][0] - poly[a][0];
        const az = poly[b2][1] - poly[a][1];
        const bx = poly[c][0] - poly[a][0];
        const bz = poly[c][1] - poly[a][1];
        const ny = az * bx - ax * bz;
        if (ny > 0 === up) idx.push(base + a, base + b2, base + c);
        else idx.push(base + a, base + c, base + b2);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    if (uv.length) g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    return g;
  };

  // Each finish is its own mesh, with one seamless repeat of its pattern at true size. Tiles run on one grid
  // from the inner face of the outline's walls, so open-plan rooms in the same tile meet without a seam.
  const ox = Math.min(...plan.outline.map((p) => p[0])) + 100;
  const oy = Math.min(...plan.outline.map((p) => p[1])) + 100;
  const byLook = new Map<FloorLook, { poly: Pt[]; uv: (x: number, y: number) => [number, number] }[]>();
  const lay = (look: FloorLook, poly: Pt[], origin: Pt, alongY = false) => {
    if (!byLook.has(look)) byLook.set(look, []);
    byLook.get(look)!.push({ poly, uv: (x, y) => floorUv(look, x, y, origin, alongY) });
  };
  for (const room of plan.rooms) {
    const look = floorLook(room.finish, room);
    // Boards start from the room's own corner and run along its longer side.
    if (look === 'planks') lay(look, room.poly, [Math.min(...room.poly.map((p) => p[0])), Math.min(...room.poly.map((p) => p[1]))], planksAlongY(room.poly));
    else lay(look, room.poly, [ox, oy]);
  }
  slabPolys.forEach((poly, i) => lay(floorLook(plan.slabs[i].finish), poly, [poly[0][0], poly[0][1]]));

  const floorTex = new Map<HTMLCanvasElement, THREE.CanvasTexture>();
  const texFor = (look: FloorLook) => {
    const canvas = lookCanvas(look);
    let t = floorTex.get(canvas);
    if (!t) {
      t = new THREE.CanvasTexture(canvas);
      t.colorSpace = THREE.SRGBColorSpace;
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      // Enough to keep the grout crisp toward a far wall; more costs a phone (and a software renderer) far more for little.
      t.anisotropy = Math.min(4, maxAniso);
      floorTex.set(canvas, t);
    }
    return t;
  };
  const floorFeatures = { field: true, soft: true, reveal: { origin: new THREE.Vector2(ex, ez), reach: reach / 1000 }, contact: { map: aoTex, rect } };
  const floorMat = (look: FloorLook) => {
    const { gloss, rough, tint } = LOOKS[look];
    const shine = mirror && gloss > 0 ? { mirror: { uniforms: mirror, gloss, rough } } : {};
    return shade(new THREE.MeshLambertMaterial({ map: texFor(look), color: tint }), u, { ...floorFeatures, ...shine });
  };
  const floors: THREE.Mesh[] = [];
  for (const [look, polys] of byLook) {
    const mesh = new THREE.Mesh(flat(polys, 0, true), floorMat(look));
    mesh.receiveShadow = true;
    mesh.userData.look = look;
    floors.push(mesh);
    root.add(mesh);
  }
  // Rooms meet on wall centrelines, so a doorway between two rooms is floored by both. A doorway in an outer
  // wall is not, out to the wall's outer face: a threshold there, in the finish of the room it opens from,
  // held a little back in depth so where it overlaps a room's floor the room's wins. Small, so cheap; a
  // whole-floor underlay instead would be shaded in full under every room on a software renderer.
  const sills: { poly: Pt[]; uv: (x: number, y: number) => [number, number] }[] = [];
  for (const o of plan.openings) {
    if (o.type === 'window') continue;
    const wall = plan.walls.find((x) => x.id === o.wall);
    if (!wall) continue;
    const f = frameOf(wall);
    const mid = o.at + o.w / 2;
    const probe = wall.t / 2 + 150;
    const side = (s: number): Pt => [wall.a[0] + f.dx * mid + f.nx * probe * s, wall.a[1] + f.dy * mid + f.ny * probe * s];
    const inL = pointInPoly(...side(1), plan.outline);
    const inR = pointInPoly(...side(-1), plan.outline);
    if (inL === inR) continue;
    const half = wall.t / 2;
    const corner = (uu: number, v: number): Pt => [wall.a[0] + f.dx * uu + f.nx * v, wall.a[1] + f.dy * uu + f.ny * v];
    sills.push({ poly: [corner(o.at, -half), corner(o.at + o.w, -half), corner(o.at + o.w, half), corner(o.at, half)], uv: (x, y) => floorUv('porcelain', x, y, [ox, oy]) });
  }
  const base = new THREE.Mesh(flat(sills, 0, true), floorMat('porcelain'));
  const baseMat = base.material as THREE.Material;
  baseMat.polygonOffset = true;
  baseMat.polygonOffsetFactor = 1;
  baseMat.polygonOffsetUnits = 4;
  base.receiveShadow = true;
  base.visible = sills.length > 0;
  root.add(base);

  // The slab edge, so the model sits on the table like a cut section.
  const edgeQ = new Quads();
  const edgeCol = col(PAL.slabEdge);
  for (const poly of floorPolys) {
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i];
      const q = poly[(i + 1) % poly.length];
      const [x0, z0] = toWorld(p[0], p[1]);
      const [x1, z1] = toWorld(q[0], q[1]);
      const n = new THREE.Vector3(q[1] - p[1], 0, -(q[0] - p[0])).normalize();
      edgeQ.quad(
        [new THREE.Vector3(x0, -BASE, z0), new THREE.Vector3(x1, -BASE, z1), new THREE.Vector3(x1, 0, z1), new THREE.Vector3(x0, 0, z0)],
        n,
        edgeCol,
        edgeCol,
        0,
        0
      );
    }
  }
  const edge = new THREE.Mesh(edgeQ.build(), shade(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), u, { soft: true }));
  edge.castShadow = true;
  edge.receiveShadow = true;
  root.add(edge);

  // The ceiling faces down, so from above it is culled before it costs anything; it still
  // casts from both sides, which is what keeps the sun to the windows. It covers the flat only:
  // over the corridor stands the corridor above, and over a ledge nothing, as the sun's words have it.
  const ceilMat = shade(new THREE.MeshLambertMaterial({ color: PAL.paint, transparent: true, opacity: 0 }), u, { field: true });
  ceilMat.colorWrite = false;
  ceilMat.depthWrite = false;
  ceilMat.shadowSide = THREE.DoubleSide;
  const ceiling = new THREE.Mesh(flat([outer], H - 0.004, false, 60), ceilMat);
  ceiling.castShadow = true;
  root.add(ceiling);

  // The corridor of the storey above, over each corridor the plan draws: the very slab the sun's hours are worked out
  // with (sg/shade.ts corridorRoofs), so the patch on the floor and the words agree. It is shown and hidden with the
  // ceiling and drawn as the ceiling is, the same program, only greyer: never from above, so the corridor and the flat
  // stay in view; from inside, the soffit over the corridor; and always casting the sun's shadow.
  const over = corridorRoofs(plan);
  let roof: THREE.Mesh | null = null;
  if (over.length) {
    const roofMat = shade(new THREE.MeshLambertMaterial({ color: PAL.soffit, transparent: true, opacity: 0 }), u, { field: true });
    roofMat.colorWrite = false;
    roofMat.depthWrite = false;
    roofMat.shadowSide = THREE.DoubleSide;
    roof = new THREE.Mesh(
      boxes(
        over.map((r) => ({ rect: r.rect, y0: r.under / 1000, y1: r.top / 1000 })),
        toWorld
      ),
      roofMat
    );
    roof.castShadow = true;
    root.add(roof);
  }
  const top = Math.max(H, ...over.map((r) => r.top / 1000));

  // Soft shadow on the table under the whole model.
  const gs = bakeGroundShadow(plan);
  const gTex = new THREE.CanvasTexture(gs.canvas);
  const [gx, gz] = toWorld(gs.minX + gs.sizeX / 2, gs.minY + gs.sizeY / 2);
  const table = tableMaterial(gTex);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(gs.sizeX / 1000, gs.sizeY / 1000), table);
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(gx, -BASE + 0.001, gz);
  ground.renderOrder = -1;
  root.add(ground);

  // ── Furniture ────────────────────────────────────────────────────────────
  const wallOf = (it: Item) => {
    let best = -1;
    let bestD = Infinity;
    plan.walls.forEach((w, i) => {
      const f = frameOf(w);
      const rx = it.x - w.a[0];
      const ry = it.y - w.a[1];
      const along = rx * f.dx + ry * f.dy;
      const off = Math.abs(rx * f.nx + ry * f.ny);
      if (along > -50 && along < f.len + 50 && off < bestD) {
        bestD = off;
        best = i;
      }
    });
    return best;
  };
  const kit = new Kit();
  furnish(kit, plan, toWorld, delayOf, wallOf);
  const furn = new THREE.Mesh(
    kit.solid.build(),
    holdable(shade(new THREE.MeshLambertMaterial({ vertexColors: true }), u, { pop: true, fold: true, field: true, foot: 0.14, soft: true }), u)
  );
  furn.castShadow = true;
  furn.receiveShadow = true;
  furn.customDepthMaterial = holdable(depthFor('pop', u), u);
  root.add(furn);

  const furnGlass = new THREE.Mesh(
    kit.glass.build(),
    shade(new THREE.MeshLambertMaterial({ color: PAL.glass, transparent: true, depthWrite: false, side: THREE.DoubleSide }), u, { pop: true, glass: true })
  );
  furnGlass.renderOrder = 3;
  root.add(furnGlass);

  const lamps = new THREE.Mesh(
    kit.lamp.build(),
    holdable(shade(new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0xffc27a, emissiveIntensity: 0 }), u, { pop: true, field: true }), u)
  );
  lamps.castShadow = true;
  lamps.customDepthMaterial = holdable(depthFor('pop', u), u);
  root.add(lamps);

  // ── Anchors and cuts ─────────────────────────────────────────────────────
  const anchors: RoomAnchor[] = plan.rooms
    .filter((r) => !r.quiet)
    .map((r) => {
      const [lx, ly] = r.label ?? centroid(r.poly);
      const [x, z] = toWorld(lx, ly);
      return { id: r.id, name: r.name, areaSqm: clearAreaSqm(plan, r), pos: new THREE.Vector3(x, 0.02, z) };
    });

  const cuts: WallCut[] = plan.walls.map((w) => {
    const f = frameOf(w);
    const mx = (w.a[0] + w.b[0]) / 2;
    const my = (w.a[1] + w.b[1]) / 2;
    const probe = w.t / 2 + 250;
    const left = pointInPoly(mx + f.nx * probe, my + f.ny * probe, plan.outline);
    const right = pointInPoly(mx - f.nx * probe, my - f.ny * probe, plan.outline);
    const [x, z] = toWorld(mx, my);
    return { x, z, nx: f.nx, nz: f.ny, out: left && right ? 0 : left ? -1 : 1, cuttable: w.kind !== 'parapet' && (left || right) };
  });

  // Picking works on the plan rather than the meshes, so a cut wall is only as tall as it is drawn.
  const solid = plan.walls.map((w) => ({ w, f: frameOf(w), spans: solidSpans(plan, w), h: (w.h ?? plan.height) / 1000 }));
  const pick = (ray: THREE.Ray, top: (wall: number) => number): WallHit | null => {
    let best: WallHit | null = null;
    solid.forEach(({ w, f, spans, h }, i) => {
      const [ax, az] = toWorld(w.a[0], w.a[1]);
      const ox = ray.origin.x - ax;
      const oz = ray.origin.z - az;
      // The ray in the wall's own frame: along, across, up.
      const o = [(ox * f.dx + oz * f.dy) * 1000, (ox * f.nx + oz * f.ny) * 1000, ray.origin.y];
      const d = [(ray.direction.x * f.dx + ray.direction.z * f.dy) * 1000, (ray.direction.x * f.nx + ray.direction.z * f.ny) * 1000, ray.direction.y];
      const hi = Math.min(h, top(i));
      for (const [u0, u1] of spans) {
        const lo3 = [u0, -w.t / 2, 0];
        const hi3 = [u1, w.t / 2, hi];
        let t0 = 0;
        let t1 = Infinity;
        for (let k = 0; k < 3; k++) {
          if (Math.abs(d[k]) < 1e-9) {
            if (o[k] < lo3[k] || o[k] > hi3[k]) t1 = -1;
            continue;
          }
          const ta = (lo3[k] - o[k]) / d[k];
          const tb = (hi3[k] - o[k]) / d[k];
          t0 = Math.max(t0, Math.min(ta, tb));
          t1 = Math.min(t1, Math.max(ta, tb));
        }
        if (t1 >= t0 && t0 > 0 && (!best || t0 < best.distance)) best = { wall: i, distance: t0, point: ray.at(t0, new THREE.Vector3()) };
      }
    });
    return best;
  };

  const [bx0, bz0] = toWorld(b.minX, b.minY);
  const [bx1, bz1] = toWorld(b.maxX, b.maxY);
  const box = new THREE.Box3(new THREE.Vector3(bx0, 0, bz0), new THREE.Vector3(bx1, H, bz1));

  const built: Built = {
    root,
    caps,
    shell: roof ? [heads, ceiling, roof] : [heads, ceiling],
    roof,
    under: [...floors, base, edge, ground],
    glow,
    furniture: [furnGlass, lamps],
    lamps,
    plan,
    anchors,
    cuts,
    field,
    table,
    tableSize: new THREE.Vector2(gs.sizeX / 1000, gs.sizeY / 1000),
    box,
    height: H,
    top,
    base: BASE,
    toWorld,
    entry: new THREE.Vector3(ex, 0, ez),
    pick,
    rebake(p) {
      bakeFloor(p, bake);
      aoTex.needsUpdate = true;
      const next = buildField(p, toWorld);
      built.field.dispose();
      built.field = next;
      u.uField.value = next.texture;
      u.uFieldDir.value = next.direction;
      u.uFieldRect.value.copy(next.rect);
    },
    dispose() {
      root.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
        else mat?.dispose();
        if (mesh.customDepthMaterial) mesh.customDepthMaterial.dispose();
      });
      for (const t of floorTex.values()) t.dispose();
      aoTex.dispose();
      gTex.dispose();
      built.field.dispose();
    }
  };
  return built;
}

/**
 * Closed boxes, each a plan rectangle (mm) between two heights (m), every face
 * wound to its outward normal so the side seen from outside is the front.
 */
function boxes(items: { rect: [number, number, number, number]; y0: number; y1: number }[], toWorld: (x: number, y: number) => [number, number]): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const idx: number[] = [];
  const face = (p: THREE.Vector3[], n: THREE.Vector3) => {
    const base = pos.length / 3;
    const e1 = p[1].clone().sub(p[0]);
    const e2 = p[2].clone().sub(p[0]);
    const order = e1.cross(e2).dot(n) < 0 ? [0, 3, 2, 1] : [0, 1, 2, 3];
    for (const i of order) {
      pos.push(p[i].x, p[i].y, p[i].z);
      nor.push(n.x, n.y, n.z);
    }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  for (const { rect, y0, y1 } of items) {
    const [ax, az] = toWorld(Math.min(rect[0], rect[2]), Math.min(rect[1], rect[3]));
    const [bx, bz] = toWorld(Math.max(rect[0], rect[2]), Math.max(rect[1], rect[3]));
    face([v(ax, y0, az), v(bx, y0, az), v(bx, y0, bz), v(ax, y0, bz)], v(0, -1, 0));
    face([v(ax, y1, az), v(bx, y1, az), v(bx, y1, bz), v(ax, y1, bz)], v(0, 1, 0));
    face([v(ax, y0, az), v(bx, y0, az), v(bx, y1, az), v(ax, y1, az)], v(0, 0, -1));
    face([v(ax, y0, bz), v(bx, y0, bz), v(bx, y1, bz), v(ax, y1, bz)], v(0, 0, 1));
    face([v(ax, y0, az), v(ax, y0, bz), v(ax, y1, bz), v(ax, y1, az)], v(-1, 0, 0));
    face([v(bx, y0, az), v(bx, y0, bz), v(bx, y1, bz), v(bx, y1, az)], v(1, 0, 0));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}

/**
 * The plan symbol of a door, drawn flat in the wall's frame (u along, v across,
 * mm): the leaf standing open at a right angle and the arc it sweeps. Folding
 * doors are drawn as their two leaves.
 */
function doorSymbol(o: Opening, t: number, quad: (pts: [number, number][]) => void): void {
  const into = o.into ?? 1;
  const startHinge = (o.hinge ?? 'start') === 'start';
  const hu = startHinge ? o.at : o.at + o.w;
  const sweep = startHinge ? 1 : -1;
  const hv = into * (t / 2);
  const line = (u0: number, v0: number, u1: number, v1: number, w: number) => {
    const du = u1 - u0;
    const dv = v1 - v0;
    const len = Math.hypot(du, dv) || 1;
    const pu = (-dv / len) * (w / 2);
    const pv = (du / len) * (w / 2);
    quad([
      [u0 + pu, v0 + pv],
      [u1 + pu, v1 + pv],
      [u1 - pu, v1 - pv],
      [u0 - pu, v0 - pv]
    ]);
  };
  if (o.leaf === 'fold') {
    const a = (72 * Math.PI) / 180;
    const half = o.w / 2;
    const mu = hu + sweep * Math.cos(a) * half;
    const mv = hv + into * Math.sin(a) * half;
    line(hu, hv, mu, mv, 30);
    line(mu, mv, hu + sweep * 2 * Math.cos(a) * half, hv, 30);
    return;
  }
  const r = o.w;
  line(hu, hv, hu, hv + into * r, 36);
  const steps = 14;
  for (let i = 0; i < steps; i++) {
    const a0 = (i / steps) * (Math.PI / 2);
    const a1 = ((i + 1) / steps) * (Math.PI / 2);
    const p = (a: number, rr: number): [number, number] => [hu + sweep * Math.cos(a) * rr, hv + into * Math.sin(a) * rr];
    quad([p(a0, r - 11), p(a1, r - 11), p(a1, r + 11), p(a0, r + 11)]);
  }
}

/**
 * An HDB window in the frame of its wall: x along the wall from the opening's start, z across it, metres.
 * Slim powder-coated aluminium: an outer frame divided into bays about 600 mm wide, each a casement sash
 * with its own frame and a small lever handle on its closing side; on a window tall enough, a transom
 * with top-hung vents over it; on one that comes down to a low parapet, a rail at a metre with a fixed
 * pane under it. Grey-green glass, and a sill on the room's side (`inside`: +1 toward the wall's left normal).
 */
function windowUnit(k: Kit, w: number, sill: number, head: number, t: number, inside: number): void {
  const FR = 0.04;
  const FD = 0.07;
  const SR = 0.028;
  const SD = 0.045;
  const bar = FR * 0.9;
  const sz = inside * 0.012;
  const al = PAL.alu;
  const h = head - sill;
  const inner = w - 2 * FR;
  k.box(w, FR, FD, w / 2, sill, 0, al, 0.004);
  k.box(w, FR, FD, w / 2, head - FR, 0, al, 0.004);
  k.box(FR, h, FD, FR / 2, sill, 0, al, 0.004);
  k.box(FR, h, FD, w - FR / 2, sill, 0, al, 0.004);
  const bays = Math.max(1, Math.round(inner / 0.6));
  const bay = inner / bays;
  for (let i = 1; i < bays; i++) k.box(bar, h - 2 * FR, FD, FR + bay * i, sill + FR, 0, al, 0.004);
  let lo = sill + FR;
  let hi = head - FR;
  if (sill < 0.8 && 1.0 - sill > 0.25 && head - 1.0 > 1.0) {
    k.box(inner, bar, FD, w / 2, 1.0 - bar / 2, 0, al, 0.004);
    lo = 1.0 + bar / 2;
  }
  let vent: [number, number] | null = null;
  if (hi - lo > 1.05) {
    const yt = hi - 0.42;
    k.box(inner, bar, FD, w / 2, yt - bar / 2, 0, al, 0.004);
    vent = [yt + bar / 2, hi];
    hi = yt - bar / 2;
  }
  /** A sash's own frame inside its bay, standing a little into the room, with a handle at `handle` along it if it has one. */
  const sash = (x0: number, x1: number, ya: number, yb: number, handle: number | null) => {
    const sw = x1 - x0;
    const sh = yb - ya;
    if (sw < 0.1 || sh < 0.1) return;
    k.box(sw, SR, SD, (x0 + x1) / 2, ya, sz, al, 0.003);
    k.box(sw, SR, SD, (x0 + x1) / 2, yb - SR, sz, al, 0.003);
    k.box(SR, sh, SD, x0 + SR / 2, ya, sz, al, 0.003);
    k.box(SR, sh, SD, x1 - SR / 2, ya, sz, al, 0.003);
    if (handle !== null) k.box(0.016, 0.11, 0.018, handle, (ya + yb) / 2 - 0.055, sz + inside * (SD / 2 + 0.009), PAL.aluDark, 0.004);
  };
  for (let i = 0; i < bays; i++) {
    const x0 = FR + bay * i + (i > 0 ? bar / 2 : 0);
    const x1 = FR + bay * (i + 1) - (i < bays - 1 ? bar / 2 : 0);
    // Neighbouring casements open away from each other, so each handle is on the side they close against.
    sash(x0, x1, lo, hi, i % 2 === 0 ? x1 - SR - 0.012 : x0 + SR + 0.012);
    if (vent) sash(x0, x1, vent[0], vent[1], null);
  }
  k.box(inner, h - 2 * FR, 0.006, w / 2, sill + FR, 0, PAL.windowGlass, 0, undefined, 'glass');
  // The sill: from the frame to a little proud of the wall, on the room's side.
  if (sill > 0.05) {
    const depth = t / 2 - FD / 2 + 0.025;
    k.box(w + 0.06, 0.022, depth, w / 2, sill - 0.022, inside * (FD / 2 + depth / 2), PAL.sill, 0.004);
  }
}

/**
 * A doorway's frame, its leaf drawn open, and the gate for a main door. The frame lines the opening (jambs
 * and a head) and, for a timber or laminate door, has an architrave round it on both faces of the wall.
 */
function doorUnit(k: Kit, o: Opening, w: number, t: number): void {
  const head = (o.head ?? 2100) / 1000;
  const J = 0.03;
  const leafH = head - J - 0.006;
  const into = o.into ?? 1;
  const hingeAtStart = (o.hinge ?? 'start') === 'start';
  const hx = hingeAtStart ? J + 0.003 : w - J - 0.003;
  const cx = hingeAtStart ? 1 : -1;
  const hz = into * (t / 2 - 0.025);
  const lw = w - 2 * J - 0.006;
  const kind = o.leaf ?? 'room';
  const frameHex = { timber: PAL.walnut, room: PAL.laminate, fold: PAL.bifold, glass: PAL.alu, steel: PAL.steel }[kind];

  k.box(J, head, t + 0.004, J / 2, 0, 0, frameHex, 0.003);
  k.box(J, head, t + 0.004, w - J / 2, 0, 0, frameHex, 0.003);
  k.box(w, J, t + 0.004, w / 2, head - J, 0, frameHex, 0.003);
  if (kind === 'room' || kind === 'timber') {
    const A = 0.07;
    const AT = 0.012;
    for (const s of [-1, 1]) {
      const z = s * (t / 2 + AT / 2);
      k.box(A, head - J + A, AT, J - A / 2, 0, z, frameHex, 0.003);
      k.box(A, head - J + A, AT, w - J + A / 2, 0, z, frameHex, 0.003);
      k.box(w - 2 * J + 2 * A, A, AT, w / 2, head - J, z, frameHex, 0.003);
    }
  }

  const leaf = (len: number, fromX: number, fromZ: number, deg: number, side: number, draw: (len: number) => void) => {
    const a = (deg * Math.PI) / 180;
    const dx = cx * Math.cos(a);
    const dz = side * Math.sin(a);
    k.sub(fromX + (dx * len) / 2, 0, fromZ + (dz * len) / 2, Math.atan2(-dz, dx), () => draw(len));
    return [fromX + dx * len, fromZ + dz * len] as const;
  };
  /** A lever handle on each face of a leaf `th` thick: a round rose, a short neck, and the lever turned toward the hinge. */
  const levers = (len: number, th: number, hex: number) => {
    const x = len / 2 - 0.065;
    for (const s of [-1, 1]) {
      const z = s * (th / 2);
      k.cyl(0.026, 0.026, 0.008, x, 1.0, z + s * 0.004, hex, 16, [Math.PI / 2, 0, 0]);
      k.box(0.016, 0.016, 0.03, x, 0.992, z + s * 0.019, hex, 0.004);
      k.box(0.13, 0.018, 0.018, x - 0.057, 0.991, z + s * 0.034, hex, 0.006);
    }
  };

  switch (o.leaf) {
    case 'fold': {
      const [mx, mz] = leaf(lw / 2, hx, hz, 72, into, (len) => k.box(len, leafH, 0.03, 0, 0, 0, PAL.bifold, 0.004));
      leaf(lw / 2, mx, mz, 72, -into, (len) => k.box(len, leafH, 0.03, 0, 0, 0, PAL.bifold, 0.004));
      break;
    }
    case 'glass':
      leaf(lw, hx, hz, o.angle ?? 84, into, (len) => {
        const bar = 0.05;
        k.box(len, bar, 0.035, 0, 0, 0, PAL.alu, 0.004);
        k.box(len, bar, 0.035, 0, leafH - bar, 0, PAL.alu, 0.004);
        for (const s of [-1, 1]) k.box(bar, leafH, 0.035, s * (len / 2 - bar / 2), 0, 0, PAL.alu, 0.004);
        k.box(len - bar * 2, leafH - bar * 2, 0.008, 0, bar, 0, PAL.windowGlass, 0, undefined, 'glass');
        levers(len, 0.035, PAL.steel);
      });
      break;
    case 'steel':
      leaf(lw, hx, hz, o.angle ?? 24, into, (len) => {
        k.box(len, leafH, 0.07, 0, 0, 0, PAL.steel, 0.006);
        k.box(len - 0.12, leafH - 0.14, 0.076, 0, 0.07, 0, 0x979da3, 0.004);
        for (const y of [0.75, 1.25]) for (const s of [-1, 1]) k.box(0.2, 0.03, 0.035, len / 2 - 0.16, y, s * 0.052, PAL.steelDark, 0.008);
      });
      break;
    default: {
      const timber = o.leaf === 'timber';
      leaf(lw, hx, hz, o.angle ?? 82, into, (len) => {
        k.box(len, leafH, 0.042, 0, 0, 0, timber ? PAL.walnut : PAL.laminate, 0.005);
        if (timber) for (const y of [0.25, 1.1]) k.box(len - 0.2, 0.7, 0.048, 0, y, 0, 0x86654a, 0.004);
        levers(len, timber ? 0.048 : 0.042, timber ? PAL.dark : PAL.steel);
      });
    }
  }

  if (o.gate) {
    leaf(lw, hx, -into * (t / 2 + 0.01), 112, -into, (len) => {
      const bar = 0.03;
      const gh = leafH - 0.02;
      k.box(len, bar, bar, 0, 0.02, 0, PAL.dark, 0.004);
      k.box(len, bar, bar, 0, gh - bar, 0, PAL.dark, 0.004);
      k.box(len, bar, bar, 0, gh * 0.48, 0, PAL.dark, 0.004);
      for (const s of [-1, 1]) k.box(bar, gh, bar, s * (len / 2 - bar / 2), 0.02, 0, PAL.dark, 0.004);
      const n = Math.round(len / 0.105);
      for (let i = 1; i < n; i++) k.box(0.012, gh, 0.012, -len / 2 + (len / n) * i, 0.02, 0, PAL.dark, 0.003);
      k.box(0.1, 0.16, 0.04, len / 2 - 0.08, 0.95, 0, PAL.steelDark, 0.006);
    });
  }
}
