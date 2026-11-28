/**
 * The walk camera's lens, held as an architectural photographer holds one:
 * level, so verticals stay upright, with the frame shifted down rather than
 * the camera tipped, the way a shift lens drops the horizon to show more
 * floor and less ceiling without converging the walls.
 *
 * The width of the view decides the lens. On a phone held upright the
 * picture is tall and narrow, so a wide horizontal angle would bring a very
 * tall vertical one with it and stretch whatever stands near the top and
 * bottom edges; the horizontal angle is therefore moderate on a narrow
 * screen, widening toward a landscape one.
 */

const DEG = Math.PI / 180;

/** Horizontal angle of view on a tall phone screen and on a wide one, degrees, and the aspects they belong to. */
export const H_FOV_TALL = 60;
export const H_FOV_WIDE = 80;
const ASPECT_TALL = 0.46;
const ASPECT_WIDE = 1.6;
/** Where the horizon sits in a level view, as a share of the height from the top: a little above the middle. */
export const HORIZON = 0.42;
/** The steepest the frame may look up or down at its top and bottom edges, degrees from level, so nothing near them stretches far. */
const MAX_EDGE = 58;

export interface WalkLens {
  /** Vertical angle of view of the whole, unshifted image the frame is cut from, degrees: three's camera.fov. */
  fov: number;
  /** How far the optical axis, and with it the horizon of a level view, sits above the middle of the frame, as a share of its height. */
  lift: number;
}

/** The lens for a view of w by h pixels. */
export function walkLens(w: number, h: number): WalkLens {
  const aspect = w / Math.max(1, h);
  const t = Math.min(1, Math.max(0, (aspect - ASPECT_TALL) / (ASPECT_WIDE - ASPECT_TALL)));
  const hfov = (H_FOV_TALL + (H_FOV_WIDE - H_FOV_TALL) * t) * DEG;
  // Focal length in pixels for that horizontal angle.
  let f = w / 2 / Math.tan(hfov / 2);
  // No edge steeper than MAX_EDGE: on a very tall screen the lens narrows instead.
  const below = (1 - HORIZON) * h;
  f = Math.max(f, below / Math.tan(MAX_EDGE * DEG));
  const lift = 0.5 - HORIZON;
  // The whole image is centred on the optical axis, so it reaches as far above the axis as the frame reaches below it.
  const half = below;
  return { fov: (2 * Math.atan(half / f)) / DEG, lift };
}

/** Angles the frame of a lens covers at its edges, degrees: above and below the level of the eye, and either side. For tests and checks. */
export function lensSpan(lens: WalkLens, w: number, h: number): { up: number; down: number; side: number } {
  const half = (0.5 + lens.lift) * h;
  const f = half / Math.tan((lens.fov * DEG) / 2);
  return {
    up: Math.atan(((0.5 - lens.lift) * h) / f) / DEG,
    down: Math.atan(((0.5 + lens.lift) * h) / f) / DEG,
    side: Math.atan(w / 2 / f) / DEG
  };
}
