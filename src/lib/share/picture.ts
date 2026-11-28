import type { Caption, Run } from './words';

/**
 * The picture that is sent: the model as it stands on screen, on the page's
 * own sky, with a caption strip made by us underneath (the flat, what the
 * picture shows, the standing disclosure and the wordmark). Drawn on a 2D
 * canvas from Viewer.snapshot's still, in the interface's three typefaces
 * and the theme's colours, so by night it is a night picture.
 */

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The theme the picture is drawn in, read from the page as it is now. */
export interface Look {
  /** The sky's three stops, centre to edge, as atmosphere.ts sets them. */
  sky: [string, string, string];
  /** "r g b" triplets, as the CSS variables hold them. */
  ink: string;
  surface: string;
}

/** Daylight paper: the stylesheet's own fallbacks. */
const DAY: Look = { sky: ['#faf7f1', '#f1ede5', '#e3ddd0'], ink: '30 31 34', surface: '251 248 242' };

/** Wide enough for a chat to show it sharp on any phone, small enough to send on mobile data. */
const WIDTH = 1080;
/** The photo above the caption, as a share of the width. */
const PHOTO = 0.9;

/**
 * The box round everything drawn in an RGBA image: the pixels at least
 * `threshold` opaque. The canvas is clear where the sky shows through, so
 * this finds the model and its shadow, the sun's arc, the compass, whatever
 * the lens draws. Null when nothing is drawn.
 */
export function alphaBounds(data: Uint8ClampedArray, width: number, height: number, threshold = 16): Box | null {
  let x0 = width;
  let y0 = height;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < height; y++) {
    const row = y * width * 4;
    for (let x = 0; x < width; x++) {
      if (data[row + x * 4 + 3] < threshold) continue;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

/** A box grown by `margin` of its larger side on every edge, kept inside the image. */
export function padBox(b: Box, width: number, height: number, margin = 0.04): Box {
  const m = Math.round(Math.max(b.w, b.h) * margin);
  const x = Math.max(0, b.x - m);
  const y = Math.max(0, b.y - m);
  return { x, y, w: Math.min(width, b.x + b.w + m) - x, h: Math.min(height, b.y + b.h + m) - y };
}

/** Where a w × h image goes, as large as fits inside `room` and centred in it. */
export function fitInto(w: number, h: number, room: Box): Box {
  const k = Math.min(room.w / w, room.h / h);
  const fw = w * k;
  const fh = h * k;
  return { x: room.x + (room.w - fw) / 2, y: room.y + (room.h - fh) / 2, w: fw, h: fh };
}

/** "Blk 440A Clementi Ave 3" and "Storey 25" to "blk-440a-clementi-ave-3-storey-25.jpg". */
export function pictureName(caption: Caption): string {
  const words = `${caption.title} ${caption.flat.map((r) => r.text).join('')}`
    .toLowerCase()
    .replace(/m²/g, 'sqm')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return `${words.slice(0, 80).replace(/-$/, '') || 'blk'}.jpg`;
}

/** The theme as the page has it now: the sky's stops and the two theme colours. */
export function readLook(): Look {
  const sky = document.querySelector<HTMLElement>('.sky');
  const root = getComputedStyle(document.documentElement);
  const s = sky ? getComputedStyle(sky) : null;
  const stop = (i: number) => s?.getPropertyValue(`--sky-${i}`).trim() || DAY.sky[i];
  return {
    sky: [stop(0), stop(1), stop(2)],
    ink: root.getPropertyValue('--ink-rgb').trim() || DAY.ink,
    surface: root.getPropertyValue('--surface-rgb').trim() || DAY.surface
  };
}

const rgb = (triplet: string, alpha = 1) => `rgb(${triplet} / ${alpha})`;

const SANS = '"Instrument Sans", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const MONO = '"DM Mono", ui-monospace, "SF Mono", Menlo, Consolas, monospace';
const MARK = '"Barlow Condensed", "Arial Narrow", "Roboto Condensed", sans-serif';

/** The faces the caption uses, loaded if the page has them; offline the fallbacks stand in. */
async function fontsReady(): Promise<void> {
  const fonts = document.fonts;
  if (!fonts?.load) return;
  const want = [`600 60px ${MARK}`, `700 60px ${MARK}`, `400 30px ${SANS}`, `500 30px ${SANS}`, `600 30px ${SANS}`, `500 30px ${MONO}`];
  await Promise.race([Promise.all(want.map((f) => fonts.load(f).catch(() => []))), new Promise((done) => setTimeout(done, 2500))]);
}

/** Splits text into lines no wider than `width` in the context's current font. */
function wrap(ctx: CanvasRenderingContext2D, text: string, width: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > width) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/** Draws runs one after the other on a baseline; figures in the mono face. Returns the x reached. */
function drawRuns(ctx: CanvasRenderingContext2D, runs: Run[], x: number, y: number, size: number): number {
  for (const r of runs) {
    ctx.font = r.mono ? `500 ${size * 0.94}px ${MONO}` : `500 ${size}px ${SANS}`;
    ctx.fillText(r.text, x, y);
    x += ctx.measureText(r.text).width;
  }
  return x;
}

/** The page's sky, as app.css draws it: an ellipse 120% by 95% of the box, centred at 50% 42%. */
function paintSky(ctx: CanvasRenderingContext2D, look: Look, box: Box): void {
  const cx = box.x + box.w * 0.5;
  const cy = box.y + box.h * 0.42;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(box.w * 1.2, box.h * 0.95);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  g.addColorStop(0, look.sky[0]);
  g.addColorStop(0.52, look.sky[1]);
  g.addColorStop(1, look.sky[2]);
  ctx.fillStyle = g;
  ctx.fillRect((box.x - cx) / (box.w * 1.2), (box.y - cy) / (box.h * 0.95), 1 / 1.2, 1 / 0.95);
  ctx.restore();
}

/**
 * The picture to send. `shot` is Viewer.snapshot's still (clear where the sky
 * shows through), or null when there is none, in which case the caption
 * stands on the sky alone.
 */
export async function composePicture(shot: HTMLCanvasElement | null, caption: Caption, look: Look = DAY): Promise<HTMLCanvasElement> {
  await fontsReady();
  const W = WIDTH;
  const pad = Math.round(W * 0.052);
  const text = W - pad * 2;

  // ── The caption's height, measured before anything is drawn ──
  const measure = document.createElement('canvas').getContext('2d')!;
  const titleSize = 62;
  const flatSize = 30;
  const lineSize = 30;
  const smallSize = 22;
  measure.font = `400 ${lineSize}px ${SANS}`;
  const lines = wrap(measure, caption.line, text).slice(0, 4);
  measure.font = `400 ${smallSize}px ${SANS}`;
  const small = [...wrap(measure, 'Computer-generated model, not a photograph.', text - 150), ...wrap(measure, caption.note, text - 150)].slice(0, 3);
  const strip = Math.round(pad * 0.85 + titleSize * 0.92 + 16 + flatSize * 1.3 + 22 + lines.length * lineSize * 1.34 + 26 + small.length * smallSize * 1.4 + pad * 0.85);

  const P = Math.round(W * PHOTO);
  const out = document.createElement('canvas');
  out.width = W;
  out.height = P + strip;
  const ctx = out.getContext('2d')!;

  // ── The photo: the sky, then the model on it ──
  const photo: Box = { x: 0, y: 0, w: W, h: P };
  paintSky(ctx, look, photo);
  if (shot && shot.width > 0 && shot.height > 0) {
    let src: Box = { x: 0, y: 0, w: shot.width, h: shot.height };
    try {
      const data = shot.getContext('2d')!.getImageData(0, 0, shot.width, shot.height).data;
      const b = alphaBounds(data, shot.width, shot.height);
      if (b) src = padBox(b, shot.width, shot.height);
    } catch {
      // An unreadable still is drawn whole.
    }
    const room: Box = { x: W * 0.05, y: P * 0.06, w: W * 0.9, h: P * 0.88 };
    const at = fitInto(src.w, src.h, room);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(shot, src.x, src.y, src.w, src.h, at.x, at.y, at.w, at.h);
  }

  // ── The caption ──
  ctx.fillStyle = rgb(look.surface);
  ctx.fillRect(0, P, W, strip);
  ctx.fillStyle = rgb(look.ink, 0.14);
  ctx.fillRect(0, P, W, 2);
  ctx.textBaseline = 'alphabetic';
  let y = P + pad * 0.85 + titleSize * 0.8;

  // The block and street, set like the number painted on a block.
  ctx.fillStyle = rgb(look.ink);
  let size = titleSize;
  ctx.font = `600 ${size}px ${MARK}`;
  const title = caption.title.toUpperCase();
  while (size > 40 && ctx.measureText(title).width > text) {
    size -= 2;
    ctx.font = `600 ${size}px ${MARK}`;
  }
  ctx.fillText(title, pad, y);
  y += titleSize * 0.12 + 16 + flatSize;
  drawRuns(ctx, caption.flat, pad, y, flatSize);

  y += 22 + lineSize * 1.02;
  ctx.font = `400 ${lineSize}px ${SANS}`;
  for (const l of lines) {
    ctx.fillText(l, pad, y);
    y += lineSize * 1.34;
  }

  y += 26 - lineSize * 0.34 + smallSize;
  ctx.fillStyle = rgb(look.ink, 0.68);
  ctx.font = `400 ${smallSize}px ${SANS}`;
  for (const l of small) {
    ctx.fillText(l, pad, y);
    y += smallSize * 1.4;
  }

  // The wordmark, bottom right, on the last line's baseline.
  ctx.fillStyle = rgb(look.ink);
  ctx.font = `700 58px ${MARK}`;
  ctx.textAlign = 'right';
  ctx.fillText('BLK', W - pad, y - smallSize * 1.4);
  ctx.textAlign = 'left';
  return out;
}

/** The picture as a JPEG file's bytes, or null if the browser will not encode it. */
export function toJpeg(canvas: HTMLCanvasElement, quality = 0.9): Promise<Blob | null> {
  return new Promise((done) => {
    try {
      canvas.toBlob((b) => done(b), 'image/jpeg', quality);
    } catch {
      done(null);
    }
  });
}
