import { describe, expect, it } from 'vitest';
import { alphaBounds, fitInto, padBox, pictureName } from './picture';

/** A w × h RGBA image, clear, with the given pixels opaque. */
function image(w: number, h: number, opaque: [number, number, number?][]): Uint8ClampedArray {
  const d = new Uint8ClampedArray(w * h * 4);
  for (const [x, y, a = 255] of opaque) d[(y * w + x) * 4 + 3] = a;
  return d;
}

describe('finding what is drawn', () => {
  it('is the box round every pixel that is drawn', () => {
    expect(alphaBounds(image(10, 8, [[2, 3], [7, 5], [4, 1]]), 10, 8)).toEqual({ x: 2, y: 1, w: 6, h: 5 });
  });

  it('ignores the faintest haze, and is nothing on a clear canvas', () => {
    expect(alphaBounds(image(10, 8, [[1, 1, 8], [5, 5]]), 10, 8)).toEqual({ x: 5, y: 5, w: 1, h: 1 });
    expect(alphaBounds(image(10, 8, []), 10, 8)).toBeNull();
  });

  it('reaches the edges', () => {
    expect(alphaBounds(image(4, 3, [[0, 0], [3, 2]]), 4, 3)).toEqual({ x: 0, y: 0, w: 4, h: 3 });
  });
});

describe('framing it', () => {
  it('grows the box by a share of its larger side, inside the image', () => {
    expect(padBox({ x: 100, y: 100, w: 200, h: 100 }, 1000, 1000, 0.05)).toEqual({ x: 90, y: 90, w: 220, h: 120 });
    expect(padBox({ x: 5, y: 5, w: 200, h: 100 }, 210, 1000, 0.05)).toEqual({ x: 0, y: 0, w: 210, h: 115 });
  });

  it('fits a picture in a room, as large as it goes, centred', () => {
    expect(fitInto(200, 100, { x: 0, y: 0, w: 100, h: 100 })).toEqual({ x: 0, y: 25, w: 100, h: 50 });
    expect(fitInto(100, 200, { x: 10, y: 0, w: 100, h: 100 })).toEqual({ x: 35, y: 0, w: 50, h: 100 });
  });
});

describe('the file name', () => {
  it('is the flat in plain letters', () => {
    expect(
      pictureName({
        title: 'Blk 440A Clementi Ave 3',
        flat: [{ text: 'Storey ' }, { text: '25', mono: true }, { text: ' · 3-room · ' }, { text: '69 m²', mono: true }],
        line: '',
        note: ''
      })
    ).toBe('blk-440a-clementi-ave-3-storey-25-3-room-69-sqm.jpg');
    expect(pictureName({ title: '', flat: [], line: '', note: '' })).toBe('blk.jpg');
  });
});
