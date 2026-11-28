import * as THREE from 'three';

/**
 * The floor's reflection, walking: the single strongest cue of a real
 * Singapore flat, whose polished porcelain mirrors its windows.
 *
 * Once per fast frame, and only while walking, the room is drawn again from
 * the camera's mirror image under the floor, at half the canvas's size, into
 * a buffer that keeps light above white (half float where the device can) and
 * its depth. The floor then adds that image to its own light:
 *
 * - weighted by Fresnel, so it is strong toward grazing and almost nothing
 *   looking straight down, and by the finish's gloss: polished porcelain
 *   most, the kitchen's tile less, vinyl a satin sheen, matt tile none;
 * - blurred by how far the reflected surface stands off the floor, against
 *   how far the eye is from it, from the buffer's mipmaps: a chair leg is
 *   sharp where it meets the tile and its seat is soft;
 * - only ever added, so a sun patch on the floor is never dimmed by it.
 *
 * A near plane cut along the floor keeps everything under the floor out of
 * the mirror. The settled picture reuses the image the fast frame drew: the
 * reflection hardly changes as the sun moves within its disc.
 */

export interface MirrorUniforms {
  /** The mirror image: linear light, mipmapped. */
  uBlkMirror: THREE.IUniform<THREE.Texture | null>;
  /** Its depth, as the mirrored camera wrote it. */
  uBlkMirrorDepth: THREE.IUniform<THREE.Texture | null>;
  /** World to the image, 0 to 1 across it, projective. */
  uBlkMirrorMatrix: THREE.IUniform<THREE.Matrix4>;
  /** World to the mirrored camera. */
  uBlkMirrorView: THREE.IUniform<THREE.Matrix4>;
  /** The mirrored camera's projection undone, for reading a depth back as a point. */
  uBlkMirrorUnproject: THREE.IUniform<THREE.Matrix4>;
  /** How much of the reflection is shown, 0 to 1: it comes in as the walk lands. */
  uBlkMirrorOn: THREE.IUniform<number>;
  /** Texels of the image per radian at the middle of the view, for turning a blur angle into a mip level. */
  uBlkMirrorPx: THREE.IUniform<number>;
}

/** The plane of the floor: y up through the origin, where the flat's floor lies. */
const FLOOR = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
/** How far above the floor the mirror's near plane is cut, metres: just clear of the tile itself. */
const CLIP_BIAS = 0.003;

export class FloorMirror {
  readonly uniforms: MirrorUniforms = {
    uBlkMirror: { value: null },
    uBlkMirrorDepth: { value: null },
    uBlkMirrorMatrix: { value: new THREE.Matrix4() },
    uBlkMirrorView: { value: new THREE.Matrix4() },
    uBlkMirrorUnproject: { value: new THREE.Matrix4() },
    uBlkMirrorOn: { value: 0 },
    uBlkMirrorPx: { value: 100 }
  };
  /** Draw calls and triangles of the last mirror pass. */
  readonly drawn = { calls: 0, triangles: 0 };

  private target: THREE.WebGLRenderTarget | null = null;
  private half: boolean;
  private cam = new THREE.PerspectiveCamera();
  private keep = new THREE.Color();
  private size = new THREE.Vector2();
  private buf = new THREE.Vector2();
  private bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
  private p = new THREE.Vector3();
  private t = new THREE.Vector3();
  private rot = new THREE.Matrix4();
  private plane = new THREE.Plane();
  private clip = new THREE.Vector4();
  private q = new THREE.Vector4();

  constructor(renderer: THREE.WebGLRenderer) {
    const ext = renderer.extensions;
    this.half = ext.has('EXT_color_buffer_float') || ext.has('EXT_color_buffer_half_float');
  }

  /**
   * Draws the room's mirror image for this camera. Everything in `hide` is
   * left out (the floor itself, what lies under it, the site outside). Returns
   * false when the camera is under the floor and there is nothing to mirror.
   */
  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, hide: THREE.Object3D[]): boolean {
    const eye = this.p.setFromMatrixPosition(camera.matrixWorld);
    if (eye.y <= CLIP_BIAS) return false;
    const target = this.ensure(renderer);
    const cam = this.cam;

    // The camera's mirror image, kept a proper camera (no reflected handedness) by reflecting where it stands,
    // where it looks and which way is up; the picture comes out mirrored, which is what the floor samples.
    this.rot.extractRotation(camera.matrixWorld);
    const look = this.t.set(0, 0, -1).applyMatrix4(this.rot).add(eye);
    cam.position.set(eye.x, -eye.y, eye.z);
    cam.up.set(0, 1, 0).applyMatrix4(this.rot);
    cam.up.y = -cam.up.y;
    cam.lookAt(look.x, -look.y, look.z);
    cam.far = camera.far;
    cam.near = camera.near;
    cam.layers.mask = camera.layers.mask;
    cam.updateMatrixWorld();
    cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
    cam.projectionMatrix.copy(camera.projectionMatrix);

    const u = this.uniforms;
    u.uBlkMirrorMatrix.value.copy(this.bias).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
    u.uBlkMirrorView.value.copy(cam.matrixWorldInverse);
    u.uBlkMirrorPx.value = (cam.projectionMatrix.elements[5] * this.size.y) / 2;

    // The near plane laid along the floor (Lengyel's oblique clipping), so nothing under it is mirrored.
    const plane = this.plane.copy(FLOOR).applyMatrix4(cam.matrixWorldInverse);
    const clip = this.clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    const P = cam.projectionMatrix.elements;
    const q = this.q.set((Math.sign(clip.x) + P[8]) / P[0], (Math.sign(clip.y) + P[9]) / P[5], -1, (1 + P[10]) / P[14]);
    clip.multiplyScalar(2 / clip.dot(q));
    P[2] = clip.x;
    P[6] = clip.y;
    P[10] = clip.z + 1 - CLIP_BIAS;
    P[14] = clip.w;
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    u.uBlkMirrorUnproject.value.copy(cam.projectionMatrixInverse);

    const shown = hide.map((o) => o.visible);
    for (const o of hide) o.visible = false;
    const before = renderer.getRenderTarget();
    renderer.getClearColor(this.keep);
    const alpha = renderer.getClearAlpha();
    renderer.setRenderTarget(target);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.render(scene, cam);
    this.drawn.calls = renderer.info.render.calls;
    this.drawn.triangles = renderer.info.render.triangles;
    renderer.setRenderTarget(before);
    renderer.setClearColor(this.keep, alpha);
    hide.forEach((o, i) => (o.visible = shown[i]));
    return true;
  }

  /**
   * Asks three for the programs of these objects as this pass draws them,
   * into its own buffer and without the screen's tone map, ahead of the
   * first frame that needs them: otherwise they compile on that frame.
   */
  compile(renderer: THREE.WebGLRenderer, objects: THREE.Object3D[], camera: THREE.Camera, scene: THREE.Scene): void {
    const target = this.ensure(renderer);
    const before = renderer.getRenderTarget();
    renderer.setRenderTarget(target);
    for (const o of objects) renderer.compile(o, camera, scene);
    renderer.setRenderTarget(before);
  }

  /** The buffers, made for the canvas as it is now: half its size each way. */
  private ensure(renderer: THREE.WebGLRenderer): THREE.WebGLRenderTarget {
    const buf = renderer.getDrawingBufferSize(this.buf);
    const w = Math.max(1, Math.round(buf.x / 2));
    const h = Math.max(1, Math.round(buf.y / 2));
    if (this.target && this.size.x === w && this.size.y === h) return this.target;
    this.target?.depthTexture?.dispose();
    this.target?.dispose();
    this.size.set(w, h);
    const depth = new THREE.DepthTexture(w, h);
    depth.minFilter = depth.magFilter = THREE.NearestFilter;
    this.target = new THREE.WebGLRenderTarget(w, h, {
      type: this.half ? THREE.HalfFloatType : THREE.UnsignedByteType,
      minFilter: THREE.LinearMipmapLinearFilter,
      magFilter: THREE.LinearFilter,
      generateMipmaps: true,
      depthTexture: depth
    });
    this.uniforms.uBlkMirror.value = this.target.texture;
    this.uniforms.uBlkMirrorDepth.value = depth;
    return this.target;
  }

  /** Bytes the buffers hold, for the stats. */
  memory(): number {
    // Colour in half float (or eight bits) with its mipmaps, and depth.
    return Math.round(this.size.x * this.size.y * ((this.half ? 8 : 4) * 1.34 + 4));
  }

  /** After the context was lost: the buffers died with it, and are made again when next used. */
  restored(): void {
    this.target = null;
    this.size.set(0, 0);
    this.uniforms.uBlkMirror.value = null;
    this.uniforms.uBlkMirrorDepth.value = null;
  }

  dispose(): void {
    this.target?.depthTexture?.dispose();
    this.target?.dispose();
    this.target = null;
  }
}

/**
 * The floor's half of the mirror, for materials.ts: for a fragment of floor at
 * world point `p`, the light its mirror image holds (rgb) and the share of it
 * the floor reflects toward the eye (a), before the finish's gloss. Expects
 * the MirrorUniforms above, and uBlkGloss and uBlkRough for the finish.
 *
 * The share is Schlick's Fresnel from a normal-incidence reflectance of 0.12.
 * A glaze alone is nearer 0.05, but that is not what the eye or a camera
 * takes from a polished porcelain floor: in the listing photographs its
 * reflections of doors, frames and windows read at a fifth to a third of
 * their own brightness. So the floor here mirrors 12% looking straight down,
 * about 16% four metres off at eye height, and rises steeply past that.
 */
export const MIRROR_PARS = /* glsl */ `
uniform sampler2D uBlkMirror;
uniform sampler2D uBlkMirrorDepth;
uniform mat4 uBlkMirrorMatrix;
uniform mat4 uBlkMirrorView;
uniform mat4 uBlkMirrorUnproject;
uniform float uBlkMirrorOn;
uniform float uBlkMirrorPx;
uniform float uBlkGloss;
uniform float uBlkRough;
vec4 blkMirror( vec3 p ) {
	vec4 c = uBlkMirrorMatrix * vec4( p, 1.0 );
	vec2 uv = c.xy / c.w;
	if ( c.w <= 0.0 || any( lessThan( uv, vec2( 0.0 ) ) ) || any( greaterThan( uv, vec2( 1.0 ) ) ) ) return vec4( 0.0 );
	// How far what is reflected here stands off the floor, against the whole way from the eye to it.
	float d = texture2D( uBlkMirrorDepth, uv ).r;
	vec4 o = uBlkMirrorUnproject * vec4( uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0 );
	vec3 seen = o.xyz / o.w;
	vec3 at = ( uBlkMirrorView * vec4( p, 1.0 ) ).xyz;
	float share = d > 0.99999 ? 1.0 : clamp( distance( seen, at ) / max( length( seen ), 0.05 ), 0.0, 1.0 );
	float lod = log2( max( 1.0, uBlkRough * share * uBlkMirrorPx ) );
	vec3 v = normalize( cameraPosition - p );
	float f = 0.16 + 0.84 * pow( 1.0 - clamp( v.y, 0.0, 1.0 ), 5.0 );
	// Toward grazing, a glossy floor draws what it reflects out along the line of sight: window light runs
	// down polished tile in streaks. So the image is read along a short line up and down the picture, longer
	// the more the floor is seen edge on, as well as blurred.
	// The taps' spacing, texels: none looking down, up to one and a half blurs apart near edge on.
	float run = exp2( lod ) * 1.5 * smoothstep( 0.35, 0.9, 1.0 - v.y );
	vec2 step = vec2( 0.0, run / float( textureSize( uBlkMirror, 0 ).y ) );
	vec4 m = 0.25 * ( textureLod( uBlkMirror, uv - 1.5 * step, lod ) + textureLod( uBlkMirror, uv - 0.5 * step, lod )
		+ textureLod( uBlkMirror, uv + 0.5 * step, lod ) + textureLod( uBlkMirror, uv + 1.5 * step, lod ) );
	// What the image holds there, and how much of the texel it covers once blurred: nothing is drawn where nothing was.
	return vec4( m.rgb / max( m.a, 1e-3 ), f * clamp( m.a, 0.0, 1.0 ) );
}
`;
