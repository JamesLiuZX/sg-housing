import * as THREE from 'three';
import { NEAR_SCALE } from './field';
import { MIRROR_PARS, type MirrorUniforms } from './reflection';

/** The maquette palette. Colours are sRGB hex; three converts to linear on use. */
export const PAL = {
  wall: 0xfbf9f4,
  // Section cuts are pencil graphite rather than black, so they belong to the paper they are drawn on.
  capSolid: 0x3d3f44,
  capPartition: 0x9d9990,
  capWindow: 0x9fc3d2,
  capParapet: 0xbfbab0,
  /** Lines that exist only in the plan drawing: door swings and glazing. */
  planLine: 0x77736b,
  slabEdge: 0xe4ded2,
  paper: 0xf7f3ea,
  frame: 0x3b3e43,
  glass: 0xd3e6ee,

  // The flat's own finishes, generic to HDB flats: white emulsion on walls and ceiling, a dark timber-look skirting,
  // timber-look laminate doors in matching frames, and windows in powder-coated aluminium with grey-green glass.
  paint: 0xf1f1ee,
  /** The soffit of the corridor above, outside: the same emulsion on concrete as the ceiling, a shade greyer out in the weather. */
  soffit: 0xe5e3dd,
  skirting: 0x4c3f35,
  laminate: 0x8b6f57,
  alu: 0xc3c6c7,
  aluDark: 0x7a7f83,
  windowGlass: 0x8ea29a,
  sill: 0xe6e5e1,
  bifold: 0xe9e9e6,

  // Furniture: the few finishes a renovated HDB flat is made of. Pale oak and walnut laminate, off-white,
  // warm greys, a little charcoal and black metal, and nothing saturated; the flat is the subject.
  oak: 0xc4ae8e,
  oakLight: 0xd6c8b0,
  walnut: 0x655649,
  white: 0xf2f1ed,
  cream: 0xe6e2d9,
  linen: 0xd5d0c6,
  fabric: 0x9d9992,
  fabricLight: 0xb8b4ac,
  sage: 0x9ba196,
  sageDark: 0x6c7867,
  leaf: 0x56704f,
  leafLight: 0x7b9070,
  ink: 0x3e4044,
  inkLight: 0x8e8b86,
  orange: 0xa35a45,
  terracotta: 0xae8670,
  quartz: 0xe8e6e1,
  steel: 0x9ba0a5,
  steelDark: 0x60656b,
  dark: 0x2b2c2f,
  mirror: 0xb9c4c8,
  card: 0xbca17f,

  ruleNo: 0xd3463c,
  ruleShelter: 0x9c2a2a,
  ruleYes: 0x2f9e6c,
  ruleWet: 0xd99a1e,

  sun: 0xff9a3d
} as const;

const cache = new Map<number, THREE.Color>();
export function col(hex: number): THREE.Color {
  let c = cache.get(hex);
  if (!c) {
    c = new THREE.Color(hex);
    cache.set(hex, c);
  }
  return c;
}

export interface Uniforms {
  uRise: THREE.IUniform<number>;
  uDraw: THREE.IUniform<number>;
  uRule: THREE.IUniform<number>;
  uPop: THREE.IUniform<number>;
  uReveal: THREE.IUniform<number>;
  /** One entry per wall: 0 standing, 1 cut down to a stub so the camera can see past it. */
  uCut: THREE.IUniform<Float32Array>;
  /** x: height of a cut wall. y: height a standing wall is clipped at, clear of the overshoot as walls spring up. */
  uCutSpan: THREE.IUniform<THREE.Vector2>;
  /** One entry per wall: 0 standing, 1 taken down into the floor, shadow and all, to try the flat without it (Viewer.removeWall). */
  uGone: THREE.IUniform<Float32Array>;
  /** Toward the sun, world, for the bloom at the windows. */
  uSunDir: THREE.IUniform<THREE.Vector3>;
  /** How strong the bloom at the windows is, by day under the ceiling. */
  uGlow: THREE.IUniform<number>;
  /** Plan-space light: lamps (r), bounced sun (g), daylight from windows (b), indoors (a). */
  uField: THREE.IUniform<THREE.Texture | null>;
  /** Where that daylight comes from: the direction toward the windows (r, g) and how one-sided it is (b). field.ts. */
  uFieldDir: THREE.IUniform<THREE.Texture | null>;
  /** World rectangle the field covers: x, z, width, depth. */
  uFieldRect: THREE.IUniform<THREE.Vector4>;
  /** Lamplight colour times strength. Zero by day. */
  uLamp: THREE.IUniform<THREE.Color>;
  /** Sunlight bounced around a room once it comes through the windows. */
  uBounce: THREE.IUniform<THREE.Color>;
  /** 0 in the dollhouse, where the open top lets the sky into every room; 1 inside, where only windows do. */
  uInside: THREE.IUniform<number>;
  /**
   * The room's own exposure, applied by everything lit by the field: 1 for
   * the model on its table, higher under the ceiling, where the room is
   * exposed as a photographer exposes an interior. The view out of the
   * windows is not part of it and keeps its own.
   */
  uExpose: THREE.IUniform<number>;
  /** 0 night to 1 day, for the unlit section caps. */
  uDay: THREE.IUniform<number>;
  /** The wall chosen in the rules lens, or -1. The others step back so it stands out. */
  uSel: THREE.IUniform<number>;
  /**
   * How much of the floor's baked contact shading is applied: 1 in the fast
   * picture, 0 in the settled one, where the shadow of the studio dome, from
   * the real geometry, takes its place.
   */
  uBaked: THREE.IUniform<number>;
}

/** Height in metres of a wall cut down so the camera can see past it. */
export const STUB = 0.36;

/** How tall a wall is drawn for a cut value, matching the shader: eased, so it settles rather than stops. */
export function cutTop(cut: number, span: THREE.Vector2): number {
  const k = cut * cut * (3 - 2 * cut);
  return span.y + (span.x - span.y) * k;
}

/**
 * The shaders' per-wall arrays hold the flat's walls rounded up to a
 * multiple of this. The size is part of every program's key, so layouts of
 * a similar size share their programs and a change of layout compiles none
 * again; two arrays of 48 stay well inside WebGL 2's 256 uniform vectors.
 */
const WALL_SLOTS = 16;

export function makeUniforms(walls: number, height: number): Uniforms {
  const slots = Math.max(1, Math.ceil(walls / WALL_SLOTS)) * WALL_SLOTS;
  return {
    uRise: { value: 0 },
    uDraw: { value: 0 },
    uRule: { value: 0 },
    uPop: { value: 0 },
    uReveal: { value: 0 },
    uCut: { value: new Float32Array(slots) },
    uCutSpan: { value: new THREE.Vector2(STUB, height * 1.15) },
    uGone: { value: new Float32Array(slots) },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uGlow: { value: 1 },
    uField: { value: null },
    uFieldDir: { value: null },
    uFieldRect: { value: new THREE.Vector4(0, 0, 1, 1) },
    uLamp: { value: new THREE.Color(0, 0, 0) },
    uBounce: { value: new THREE.Color(0, 0, 0) },
    uInside: { value: 0 },
    uExpose: { value: 1 },
    uDay: { value: 1 },
    uSel: { value: -1 },
    uBaked: { value: 1 }
  };
}

/** What a material does beyond plain lighting. Each flag adds a small piece of shader. */
export interface Features {
  /** Grows out of the floor with uRise, staggered by aDelay. */
  rise?: boolean;
  /** Belongs to a wall (aWall) and is cut down with it. */
  fold?: boolean;
  /** Belongs to a wall (aWall) and goes with it when it is taken down (uGone), without being cut: for shadows. Fold implies it. */
  gone?: boolean;
  /** Scales up from aPivot with uPop. With fold, pieces hung on a wall (aWall ≥ 0) also leave with it. */
  pop?: boolean;
  /** How strongly the rules lens recolours this material, 0 to 1. Needs aRule. */
  rule?: number;
  /** Section caps: drawn in by uDraw, kept clear of what they cover (aLift), plan-only lines sink (aPlan). */
  cap?: boolean;
  /** Lit by the plan-space field: lamps, bounce and window daylight. */
  field?: boolean;
  /** Darken light from the sky and the room near the floor, over this many metres. */
  foot?: number;
  /** Ceiling height, metres: indoors, light falls off a little where walls meet the ceiling. Needs field. */
  head?: number;
  /** Soft-edged sun shadows. */
  soft?: boolean;
  /** Clear when seen straight through, milky along the pane. */
  glass?: boolean;
  /** The floor: blank paper until uReveal sweeps out from the door (world x, z), reaching `reach` metres. */
  reveal?: { origin: THREE.Vector2; reach: number };
  /**
   * Baked contact shading over a plan rectangle (world x, z, width, depth):
   * red from walls, green from furniture, which fades with uPop. Read by
   * position, so the floor's own texture can repeat at true size.
   */
  contact?: { map: THREE.Texture; rect: THREE.Vector4 };
  /** The floor's reflection while walking (reflection.ts), for a finish this glossy (0 to 1) and this rough (radians of spread). */
  mirror?: { uniforms: MirrorUniforms; gloss: number; rough: number };
}

const BACK_OUT = /* glsl */ `
float blkBack(float t) {
  float u = t - 1.0;
  return 1.0 + 2.2 * u * u * u + 1.2 * u * u;
}`;

/** Where a wall taken down ends, metres: just under the floor, so nothing of it shows. */
export const GONE_Y = -0.035;
/** A wall's top as it is taken down: from wherever the cut has it to just under the floor, eased as the cut is. */
const GONE_TOP = `blkTop = mix(blkTop, ${GONE_Y.toFixed(3)}, smoothstep(0.0, 1.0, uGone[int(aWall + 0.5)]));\n`;

/**
 * three's percentage-closer filter, widened. The 4×4 taps of the soft filter
 * are spread `shadowRadius` texels apart and blended bilinearly, so the edge
 * of a sun patch is a smooth ramp a few centimetres wide, with no banding and
 * no noise, for the same 16 reads.
 */
const SOFT_PCF = /* glsl */ `
			vec2 blkStep = max( shadowRadius, 1.0 ) / shadowMapSize;
			vec2 blkF = fract( shadowCoord.xy / blkStep + 0.5 );
			vec2 blkUv = shadowCoord.xy - blkF * blkStep;
			float blkZ = shadowCoord.z;
			#define BLK_TAP( x, y ) texture2DCompare( shadowMap, blkUv + vec2( x, y ) * blkStep, blkZ )
			#define BLK_ROW( y ) ( mix( BLK_TAP( -1.0, y ), BLK_TAP( 2.0, y ), blkF.x ) + BLK_TAP( 0.0, y ) + BLK_TAP( 1.0, y ) )
			shadow = ( mix( BLK_ROW( -1.0 ), BLK_ROW( 2.0 ), blkF.y ) + BLK_ROW( 0.0 ) + BLK_ROW( 1.0 ) ) * ( 1.0 / 9.0 );
			#undef BLK_ROW
			#undef BLK_TAP
`;

let softChunk: string | null = null;
/** The shadow chunk with the PCF branch of the directional filter swapped for SOFT_PCF. */
export function softShadowChunk(): string {
  if (softChunk !== null) return softChunk;
  const src = THREE.ShaderChunk.shadowmap_pars_fragment;
  const open = '#if defined( SHADOWMAP_TYPE_PCF )';
  const close = '#elif defined( SHADOWMAP_TYPE_PCF_SOFT )';
  const a = src.indexOf(open);
  const b = a < 0 ? -1 : src.indexOf(close, a);
  // If three changes the chunk, keep its own filter rather than break the shader.
  softChunk = a < 0 || b < 0 ? src : src.slice(0, a + open.length) + '\n' + SOFT_PCF + '\n' + src.slice(b);
  return softChunk;
}

/**
 * Khronos PBR Neutral, with a stronger pull toward white in the highlights.
 * Everything below the knee keeps its exact colour, so paper stays paper in
 * the shade; direct sun bleaches a floor toward cream the way it does in a
 * real room, which is what makes a patch read as sunlight and not as a
 * yellow rug. Installed through three's documented custom tone mapping hook.
 */
const TONE = /* glsl */ `
vec3 CustomToneMapping( vec3 color ) {
	const float start = 0.76;
	const float desaturation = 0.55;
	color *= toneMappingExposure;
	float x = min( color.r, min( color.g, color.b ) );
	float offset = x < 0.08 ? x - 6.25 * x * x : 0.04;
	color -= offset;
	float peak = max( color.r, max( color.g, color.b ) );
	if ( peak < start ) return color;
	float d = 1.0 - start;
	float newPeak = 1.0 - d * d / ( peak + d - start );
	color *= newPeak / peak;
	float g = 1.0 - 1.0 / ( desaturation * ( peak - newPeak ) + 1.0 );
	return mix( color, vec3( newPeak ), g );
}`;

export function installToneMapping(): void {
  const chunk = THREE.ShaderChunk.tonemapping_pars_fragment;
  const stub = 'vec3 CustomToneMapping( vec3 color ) { return color; }';
  if (chunk.includes(stub)) THREE.ShaderChunk.tonemapping_pars_fragment = chunk.replace(stub, TONE);
}

/** Adds the features to a three material through its shader hooks. */
export function shade<T extends THREE.Material>(mat: T, u: Uniforms, f: Features): T {
  const walls = u.uCut.value.length;
  const rule = f.rule ?? 0;
  const lit = !!(f.field || f.foot || f.contact);
  const key = [
    'blk',
    f.rise ? 'r' : '',
    f.fold ? `f${walls}` : '',
    f.gone && !f.fold ? `x${walls}` : '',
    f.pop ? 'p' : '',
    rule ? `u${rule}` : '',
    f.cap ? 'c' : '',
    f.field ? 'l' : '',
    f.foot ? `t${f.foot}` : '',
    f.head ? `h${f.head}` : '',
    f.soft ? 's' : '',
    f.glass ? 'g' : '',
    f.reveal ? 'v' : '',
    f.contact ? 'k' : '',
    f.mirror ? 'm' : ''
  ].join('');

  const uniforms: Record<string, THREE.IUniform> = {};
  let vHead = '';
  let vBody = '';
  let fHead = '';
  let fColor = '';
  let fLight = '';

  if (f.rise || f.pop) vHead += `attribute float aDelay;\n${BACK_OUT}\n`;
  if (f.fold) {
    Object.assign(uniforms, { uCut: u.uCut, uCutSpan: u.uCutSpan, uGone: u.uGone });
    vHead += `attribute float aWall;\nuniform float uCut[${walls}];\nuniform float uGone[${walls}];\nuniform vec2 uCutSpan;\n`;
  } else if (f.gone) {
    Object.assign(uniforms, { uCutSpan: u.uCutSpan, uGone: u.uGone });
    vHead += `attribute float aWall;\nuniform float uGone[${walls}];\nuniform vec2 uCutSpan;\n`;
  }
  if (f.rise) {
    uniforms.uRise = u.uRise;
    vHead += 'uniform float uRise;\n';
    vBody += 'float blkK = blkBack(clamp((uRise - aDelay * 0.62) / 0.38, 0.0, 1.0));\n';
    // Caps keep their lift whatever the scale; anything else waits a centimetre under the
    // floor while flat, so the plan state shows the drawn lines and nothing fighting them.
    vBody += f.cap ? 'transformed.y *= blkK;\n' : 'transformed.y = transformed.y * blkK - 0.012 * (1.0 - min(blkK, 1.0));\n';
  }
  if (f.fold && !f.pop) {
    // A cut wall is clipped at stub height. What stood above the cut is pressed into a
    // sliver rather than removed, so faces keep their order and nothing flickers.
    vBody += 'float blkTop = mix(uCutSpan.y, uCutSpan.x, smoothstep(0.0, 1.0, uCut[int(aWall + 0.5)]));\n';
    vBody += GONE_TOP;
    vBody += f.cap
      ? 'transformed.y = min(transformed.y, blkTop);\n'
      : 'transformed.y = min(transformed.y, blkTop) + max(transformed.y - blkTop, 0.0) * 0.0002;\n';
  }
  if (f.gone && !f.fold && !f.pop) {
    // Shadows ignore the cut, but a wall taken down is gone from the flat being tried, so its shadow goes too.
    vBody += 'float blkTop = uCutSpan.y;\n' + GONE_TOP;
    vBody += 'transformed.y = min(transformed.y, blkTop) + max(transformed.y - blkTop, 0.0) * 0.0002;\n';
  }
  if (f.cap) {
    Object.assign(uniforms, { uDraw: u.uDraw, uDay: u.uDay });
    if (!f.rise) Object.assign(uniforms, { uRise: u.uRise });
    vHead += 'attribute float aLift;\nattribute float aPlan;\nvarying float vBlkDelay;\n' + (f.rise ? '' : 'uniform float uRise;\n');
    // Lines that belong only to the drawing sink under the floor as the walls come up.
    vBody += 'transformed.y += aLift - aPlan * 0.05 * smoothstep(0.02, 0.3, uRise);\nvBlkDelay = aDelay;\n';
    fHead += 'uniform float uDraw;\nuniform float uDay;\nvarying float vBlkDelay;\n';
    fColor += 'diffuseColor.a *= smoothstep(vBlkDelay * 0.7, vBlkDelay * 0.7 + 0.3, uDraw);\n';
  }
  if (f.pop) {
    uniforms.uPop = u.uPop;
    vHead += 'attribute vec3 aPivot;\nuniform float uPop;\n';
    vBody += 'float blkS = blkBack(clamp((uPop - aDelay * 0.7) / 0.3, 0.0, 1.0));\n';
    if (f.fold) vBody += 'if (aWall > -0.5) blkS *= (1.0 - uCut[int(aWall + 0.5)]) * (1.0 - uGone[int(aWall + 0.5)]);\n';
    else if (f.gone) vBody += 'if (aWall > -0.5) blkS *= 1.0 - uGone[int(aWall + 0.5)];\n';
    vBody += 'transformed = aPivot + (transformed - aPivot) * blkS;\n';
  }
  if (rule) {
    Object.assign(uniforms, { uRule: u.uRule, uSel: u.uSel });
    vHead += 'attribute vec3 aRule;\nvarying vec3 vBlkRule;\nvarying float vBlkSel;\nuniform float uSel;\n';
    // With a wall chosen, every other wall keeps only a hint of its verdict.
    vBody += 'vBlkRule = aRule;\n';
    vBody += f.fold ? 'vBlkSel = uSel < -0.5 ? 1.0 : 1.0 - step(0.5, abs(aWall - uSel));\n' : 'vBlkSel = 1.0;\n';
    fHead += 'uniform float uRule;\nvarying vec3 vBlkRule;\nvarying float vBlkSel;\n';
    fColor += `diffuseColor.rgb = mix(diffuseColor.rgb, vBlkRule, uRule * ${rule.toFixed(2)} * mix(0.38, 1.0, vBlkSel));\n`;
  }
  if (f.cap) fColor += 'diffuseColor.rgb *= mix(0.34, 1.0, uDay);\n';
  if (lit) {
    vHead += 'varying float vBlkY;\n';
    vBody += 'vBlkY = (modelMatrix * vec4(transformed, 1.0)).y;\n';
    fHead += 'varying float vBlkY;\n';
    fLight += 'float blkAo = 1.0;\n';
  }
  if (f.reveal || f.contact || f.mirror) {
    // Where on the plan a fragment of floor lies, world x and z.
    vHead += 'varying vec2 vBlkFloor;\n';
    vBody += 'vBlkFloor = (modelMatrix * vec4(transformed, 1.0)).xz;\n';
    fHead += 'varying vec2 vBlkFloor;\n';
  }
  if (f.foot) fLight += `blkAo *= mix(0.62, 1.0, smoothstep(-0.02, ${f.foot.toFixed(3)}, vBlkY));\n`;
  if (f.contact) {
    Object.assign(uniforms, { uContactMap: { value: f.contact.map }, uContactRect: { value: f.contact.rect }, uPop: u.uPop, uBaked: u.uBaked });
    fHead += 'uniform sampler2D uContactMap;\nuniform vec4 uContactRect;\nuniform float uPop;\nuniform float uBaked;\n';
    // Furniture's shading arrives with the furniture and leaves with it. The image's first row is the plan's top edge.
    fLight += 'vec2 blkCUv = (vBlkFloor - uContactRect.xy) / uContactRect.zw;\nvec2 blkC = texture2D(uContactMap, vec2(blkCUv.x, 1.0 - blkCUv.y)).rg;\n';
    fLight += 'blkAo *= mix(1.0, blkC.r * mix(1.0, blkC.g, clamp(uPop, 0.0, 1.0)), uBaked);\n';
  }
  if (f.field) {
    Object.assign(uniforms, { uField: u.uField, uFieldDir: u.uFieldDir, uFieldRect: u.uFieldRect, uLamp: u.uLamp, uBounce: u.uBounce, uInside: u.uInside, uExpose: u.uExpose });
    vHead += 'uniform vec4 uFieldRect;\nvarying vec2 vBlkFieldUv;\nvarying vec3 vBlkN;\n';
    // Sample a hand's width in front of the surface, so each face of a wall takes the light of its own room.
    vBody += /* glsl */ `
vec3 blkW = (modelMatrix * vec4(transformed, 1.0)).xyz;
vec3 blkN = normalize(mat3(modelMatrix) * objectNormal);
vBlkFieldUv = (blkW.xz + blkN.xz * 0.14 - uFieldRect.xy) / uFieldRect.zw;
vBlkN = blkN;
`;
    fHead += 'uniform sampler2D uField;\nuniform sampler2D uFieldDir;\nuniform vec3 uLamp;\nuniform vec3 uBounce;\nuniform float uInside;\nuniform float uExpose;\nvarying vec2 vBlkFieldUv;\nvarying vec3 vBlkN;\n';
    fLight += /* glsl */ `
vec4 blkF = texture2D(uField, vBlkFieldUv);
// The field is stored as square roots so its dim tails keep their precision in eight bits.
blkF.rgb *= blkF.rgb;
vec3 blkNw = normalize(vBlkN);
// Indoors, the sky reaches a spot only through the windows that can see it, from their side and a little above:
// what faces the windows is lit, the wall they are in keeps its shade, and the ceiling, which sees only the
// floor, is darker than both. Between the windows and the far corners, light falls off with how much of them shows.
// Skipped whole in the dollhouse, which is most of the time, so it costs nothing there.
if (uInside > 0.0) {
  vec4 blkD = texture2D(uFieldDir, vBlkFieldUv);
  // Steeply down onto the floor beside a window, nearly level across the room: from about the middle of a window,
  // 1.6 m up, over the distance to it, and a little more for the sky above that.
  float blkRise = max(1.6 - vBlkY, 0.1) * blkD.a * ${NEAR_SCALE.toFixed(1)} + 0.25;
  vec3 blkL = normalize(vec3(blkD.r * 2.0 - 1.0, blkRise, blkD.g * 2.0 - 1.0));
  float blkFace = mix(0.85, 0.5 + 0.8 * max(dot(blkNw, blkL), 0.0), blkD.b);
  irradiance *= mix(1.0, 0.4 + 0.95 * blkF.b * blkFace, uInside * blkF.a);
}
// Lamps hang from the ceiling and shine down: what faces up takes the most, what faces sideways less, and the
// ceiling round them only what comes back off the room. Bounce mostly escapes through the open top of the
// dollhouse; under the ceiling it stays.
irradiance += uLamp * blkF.r * (0.66 + 0.34 * blkNw.y) + uBounce * blkF.g * mix(0.35, 1.0, uInside);
`;
    // Only indoors: from the dollhouse, the top of a wall is a section cut, not a corner.
    if (f.head) fLight += `blkAo *= 1.0 - 0.16 * uInside * blkF.a * smoothstep(${(f.head - 0.4).toFixed(3)}, ${f.head.toFixed(3)}, vBlkY);\n`;
  }
  if (lit) fLight += 'irradiance *= blkAo;\n';
  if (f.glass) {
    fColor += /* glsl */ `
float blkGlance = 1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition)));
diffuseColor.a = mix(0.1, 0.58, blkGlance * blkGlance);
`;
  }
  let fMap = '';
  let fFinal = '';
  if (f.reveal) {
    Object.assign(uniforms, {
      uReveal: u.uReveal,
      uOrigin: { value: f.reveal.origin },
      uReach: { value: f.reveal.reach },
      uPaper: { value: col(PAL.paper).clone() }
    });
    fHead += 'uniform float uReveal;\nuniform vec2 uOrigin;\nuniform float uReach;\nuniform vec3 uPaper;\nfloat blkBlank;\n';
    fMap = /* glsl */ `
float blkEdge = uReveal * (uReach + 1.6);
blkBlank = smoothstep(blkEdge - 1.6, blkEdge, distance(vBlkFloor, uOrigin));
`;
    // The blank sheet is drawn unlit, so the plan state is the colour of paper whatever the hour.
    fFinal = 'gl_FragColor.rgb = mix(gl_FragColor.rgb, uPaper, blkBlank);\n';
  }
  let fOut = '';
  if (f.mirror) {
    Object.assign(uniforms, f.mirror.uniforms, { uBlkGloss: { value: f.mirror.gloss }, uBlkRough: { value: f.mirror.rough } });
    fHead += MIRROR_PARS;
    // The reflection takes its share from the sky's light on the floor only. The sun's own light is never
    // reduced by it, so a sun patch on the floor stays exactly as bright as it would be on a matt floor.
    fOut = /* glsl */ `
if (uBlkMirrorOn > 0.001) {
  vec4 blkM = blkMirror(vec3(vBlkFloor.x, 0.0, vBlkFloor.y));
  float blkK = blkM.a * uBlkGloss * uBlkMirrorOn;
  outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse * (1.0 - blkK) + totalEmissiveRadiance + blkM.rgb * blkK;
}
`;
  }
  if (rule && lit) {
    // The verdict is a colour key, and a key must read the same at any hour: under amber lamps or a low sun, red
    // would turn the sun's orange. So on what carries a verdict the light keeps its strength and loses its tint.
    fOut += /* glsl */ `
vec3 blkE = outgoingLight / max(diffuseColor.rgb, vec3(0.02));
outgoingLight = mix(outgoingLight, diffuseColor.rgb * dot(blkE, vec3(0.2126, 0.7152, 0.0722)), uRule);
`;
  }
  // The room's exposure, after everything else it adds up (uExpose).
  if (f.field) fOut += 'outgoingLight *= uExpose;\n';

  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    let vs = shader.vertexShader;
    let fs = shader.fragmentShader;
    if (vHead) vs = vHead + vs;
    if (vBody) vs = vs.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + vBody);
    if (fHead) fs = fHead + fs;
    if (fMap) fs = fs.replace('#include <map_fragment>', '#include <map_fragment>\n' + fMap);
    if (fColor) fs = fs.replace('#include <color_fragment>', '#include <color_fragment>\n' + fColor);
    if (fLight) fs = fs.replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\n' + fLight);
    if (f.soft) fs = fs.replace('#include <shadowmap_pars_fragment>', softShadowChunk());
    if (fOut) fs = fs.replace('#include <opaque_fragment>', fOut + '#include <opaque_fragment>');
    if (fFinal) fs = fs.replace('#include <tonemapping_fragment>', '#include <tonemapping_fragment>\n' + fFinal);
    shader.vertexShader = vs;
    shader.fragmentShader = fs;
  };
  mat.customProgramCacheKey = () => key;
  return mat;
}

/**
 * Depth material so shadows follow the same rise and pop as the visible mesh.
 * The cut is left out on purpose: shadows come from the flat as built, so the
 * sun on the floor stays true whichever walls are cut. A wall taken down in
 * the Rules lens is not cut but gone, and its shadow goes with it.
 */
export function depthFor(kind: 'rise' | 'pop', u: Uniforms): THREE.MeshDepthMaterial {
  return shade(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), u, kind === 'rise' ? { rise: true, gone: true } : { pop: true, gone: true });
}

/**
 * The bloom round a window seen from inside, as a camera exposed for the
 * room records it: the bright panes bleed a little over their frames and a
 * soft halo spreads onto the wall round them, falling off within a hand's
 * width or two. Over the glass itself it adds only a little, so the view out
 * stays readable. Drawn on the room side of each window, added to what is
 * there, only under the ceiling and only by day; stronger on the side the
 * sun is on. Per vertex: aP, the point in the window's own plane from its
 * middle (metres); aHalf, half the opening's width and height; aIn, the
 * window's inward normal (world x, z).
 */
export function glowMaterial(u: Uniforms): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    // Light added to what is there; the coverage (alpha) is left as it was.
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor,
    blendSrcAlpha: THREE.ZeroFactor,
    blendDstAlpha: THREE.OneFactor,
    uniforms: { uInside: u.uInside, uDay: u.uDay, uSunDir: u.uSunDir, uStrength: u.uGlow },
    vertexShader: /* glsl */ `
attribute vec2 aP;
attribute vec2 aHalf;
attribute vec2 aIn;
varying vec2 vP;
varying vec2 vHalf;
varying float vSun;
uniform vec3 uSunDir;
void main() {
  vP = aP;
  vHalf = aHalf;
  // Sun that falls on the window from outside: the sun on the far side of the glass, above the horizon.
  vSun = max(dot(-vec2(aIn), normalize(uSunDir.xz + vec2(1e-5))), 0.0) * smoothstep(0.0, 0.08, uSunDir.y);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,
    fragmentShader: /* glsl */ `
uniform float uInside;
uniform float uDay;
uniform float uStrength;
varying vec2 vP;
varying vec2 vHalf;
varying float vSun;
void main() {
  // Distance from the opening's edge, metres: negative inside it.
  vec2 q = abs(vP) - vHalf;
  float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
  // Over the glass only a thin bleed along the frame, so the view through the panes stays as it is.
  float halo = d < 0.0 ? 0.16 * exp(d / 0.03) : 0.2 * exp(-d / 0.06) + 0.05 * exp(-d / 0.25);
  float k = halo * uInside * uDay * uStrength * (1.0 + 0.7 * vSun);
  gl_FragColor = vec4(vec3(0.98, 0.99, 1.0) * k, 1.0);
}`
  });
}

/**
 * The shade the model throws on the table, from one baked image of its
 * footprint: a tight contact shadow that is always there, and a soft cast
 * shadow swept away from the sun. Both are quiet, so the model sits on the
 * paper instead of on a grey sheet.
 */
export function tableMaterial(map: THREE.Texture): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      map: { value: map },
      /** How far the cast shadow reaches, as a fraction of the image. */
      uShift: { value: new THREE.Vector2() },
      uContact: { value: 0.22 },
      uCast: { value: 0 },
      uTint: { value: new THREE.Color(0x2a2218) }
    },
    vertexShader: /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,
    fragmentShader: /* glsl */ `
uniform sampler2D map;
uniform vec2 uShift;
uniform float uContact;
uniform float uCast;
uniform vec3 uTint;
varying vec2 vUv;
void main() {
  float tight = texture2D(map, vUv).r;
  // A box on a table throws its outline swept along the light, so sample along the sweep.
  float wide = 0.0;
  for (int i = 1; i <= 5; i++) wide = max(wide, texture2D(map, vUv - uShift * (float(i) / 5.0)).g * (1.0 - 0.1 * float(i)));
  float a = 1.0 - (1.0 - uContact * tight) * (1.0 - uCast * wide);
  gl_FragColor = vec4(uTint, a);
  #include <colorspace_fragment>
}`
  });
}
