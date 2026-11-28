import * as THREE from 'three';
import { frameOf } from '../plan/geometry';
import type { Wall } from '../plan/types';
import { PAL, col } from './materials';

/** How far each outline's quad reaches past the wall's footprint, metres, so the outer half of the line has room. */
const MARGIN = 0.04;
/** Dash and gap along the outline, metres: the dashed line a renovation drawing marks a wall to be taken down with. */
const DASH = 0.1;
const GAP = 0.06;
/** Width of the line, in pixels of the canvas, whatever the distance. */
const WIDTH = 1.7;
/** Height above the floor, metres; the polygon offset does the rest. */
const LIFT = 0.003;

const VERTEX = /* glsl */ `
attribute vec2 aP;
varying vec2 vP;
void main() {
  vP = aP;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const FRAGMENT = /* glsl */ `
uniform vec2 uHalf;
uniform vec3 uInk;
uniform float uShow;
uniform float uWidth;
uniform float uDash;
uniform float uGap;
varying vec2 vP;
void main() {
  // Signed distance to the edge of the wall's footprint, metres: negative inside.
  vec2 q = abs(vP) - uHalf;
  float sd = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
  float px = max(fwidth(sd), 1e-6);
  float line = 1.0 - smoothstep(uWidth * 0.5 - 0.5, uWidth * 0.5 + 0.5, abs(sd) / px);
  // Dashes along the long sides, centred on the wall's middle; its short ends are drawn whole.
  float period = uDash + uGap;
  float t = mod(abs(vP.x) + uDash * 0.5, period);
  float fw = max(fwidth(vP.x), 1e-6);
  float dash = smoothstep(0.0, fw, t) * (1.0 - smoothstep(uDash - fw, uDash, t));
  float along = q.y > q.x ? dash : 1.0;
  // Traced from the middle outward as the wall goes down, so the line is seen to come from it.
  float reach = uShow * (uHalf.x + uDash);
  float drawn = 1.0 - smoothstep(reach - uDash, reach, abs(vP.x));
  // A faint wash over the strip of floor the wall stood on.
  float inside = 1.0 - smoothstep(-px, 0.0, sd);
  float a = (line * along * 0.92 + inside * 0.07) * drawn * smoothstep(0.0, 0.25, uShow);
  if (a < 0.003) discard;
  gl_FragColor = vec4(uInk, a);
  #include <colorspace_fragment>
}`;

interface Mark {
  mesh: THREE.Mesh;
  show: THREE.IUniform<number>;
}

/**
 * Where walls stood before the Rules lens took them down: each wall's
 * footprint, dashed on the floor, the way a renovation drawing marks a wall
 * to be removed. It stays while the wall is down, in every lens and walking,
 * as the mark of where it was. One flat quad per wall, made the first time
 * it is needed; line and dashes are worked out per pixel, so they keep their
 * width from the dollhouse to standing beside them.
 */
export class WallMarks {
  readonly group = new THREE.Group();
  private marks = new Map<number, Mark>();

  constructor(
    private walls: readonly Wall[],
    private toWorld: (x: number, y: number) => [number, number]
  ) {
    this.group.name = 'wall-marks';
  }

  /** Shows the outline of wall i, from 0 (none) to 1 (drawn in full). */
  show(i: number, k: number): void {
    let m = this.marks.get(i);
    if (!m) {
      if (k <= 0 || !this.walls[i]) return;
      m = this.make(this.walls[i]);
      this.marks.set(i, m);
      this.group.add(m.mesh);
    }
    m.show.value = k;
    m.mesh.visible = k > 0.001;
  }

  private make(wall: Wall): Mark {
    const f = frameOf(wall);
    const half = wall.t / 2;
    const m = MARGIN * 1000;
    const pos: number[] = [];
    const local: number[] = [];
    // u along the wall from `a`, v across it toward its left normal, mm; as built, it runs half its thickness past each end.
    for (const [uu, v] of [
      [-half - m, -half - m],
      [f.len + half + m, -half - m],
      [f.len + half + m, half + m],
      [-half - m, half + m]
    ]) {
      const [x, z] = this.toWorld(wall.a[0] + f.dx * uu + f.nx * v, wall.a[1] + f.dy * uu + f.ny * v);
      pos.push(x, LIFT, z);
      local.push((uu - f.len / 2) / 1000, v / 1000);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('aP', new THREE.Float32BufferAttribute(local, 2));
    geo.setIndex([0, 2, 1, 0, 3, 2]);
    geo.computeBoundingSphere();
    const show = { value: 0 };
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uHalf: { value: new THREE.Vector2((f.len + wall.t) / 2000, half / 1000) },
        uInk: { value: col(PAL.ink).clone() },
        uShow: show,
        uWidth: { value: WIDTH * Math.min(window.devicePixelRatio || 1, 2) },
        uDash: { value: DASH },
        uGap: { value: GAP }
      },
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -4
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = 3;
    mesh.frustumCulled = false;
    return { mesh, show };
  }

  dispose(): void {
    for (const { mesh } of this.marks.values()) {
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
    }
    this.marks.clear();
    this.group.removeFromParent();
  }
}
