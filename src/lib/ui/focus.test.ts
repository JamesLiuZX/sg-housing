import { describe, expect, it } from 'vitest';
import { firstTab, followStage, START, type FocusPage } from './focus';

interface Fake {
  name: string;
  tabIndex: number;
  /** Fading out: Svelte has made it inert. */
  inert?: boolean;
}

/**
 * A page whose stages mark their starting points `starts`, in page order (a heading at tabindex -1, a control at 0),
 * with focus on the body, on a node no longer on the page, on one still there, or on one fading out.
 */
function page(starts: Fake[], active: 'body' | 'gone' | 'here' | 'leaving' = 'body') {
  const body = { isConnected: true, closest: () => null };
  const focused: string[] = [];
  const node = (f: Fake) => ({ isConnected: true, tabIndex: f.tabIndex, closest: (s: string) => (s === '[inert]' && f.inert ? {} : null), focus: () => void focused.push(f.name) });
  const p: FocusPage = {
    body,
    activeElement:
      active === 'body' ? body : { isConnected: active !== 'gone', closest: (s: string) => (s === '[inert]' && active === 'leaving' ? {} : null) },
    querySelectorAll: (s) => (s === START ? starts.map(node) : [])
  };
  return { p, focused };
}

const HEADING: Fake = { name: 'heading', tabIndex: -1 };
const WAY_OUT: Fake = { name: 'way out', tabIndex: 0 };

describe('focus following the stage', () => {
  it('goes to the stage’s heading, before anything is pressed and after', () => {
    for (const pressed of [false, true]) {
      const { p, focused } = page([HEADING]);
      expect(followStage(p, pressed)).toBe(true);
      expect(focused).toEqual(['heading']);
    }
  });

  it('opened by a link straight into the walk, leaves the way out unfocused, so no ring shows before a key is used', () => {
    const { p, focused } = page([WAY_OUT]);
    expect(followStage(p, false)).toBe(false);
    expect(focused).toEqual([]);
  });

  it('once a key or a tap has been used, takes the way out when the control that had focus went with the last stage', () => {
    const { p, focused } = page([WAY_OUT], 'gone');
    expect(followStage(p, true)).toBe(true);
    expect(focused).toEqual(['way out']);
  });

  it('counts a control fading out as gone, and passes over the leaving stage’s own starting point', () => {
    // Out of the walk by a key: the way out still fades as the flat's heading comes back.
    const { p, focused } = page([{ name: 'leaving heading', tabIndex: -1, inert: true }, HEADING, { ...WAY_OUT, inert: true }], 'leaving');
    expect(followStage(p, true)).toBe(true);
    expect(focused).toEqual(['heading']);
  });

  it('opened by a link, sends the first Tab to the way out, where focus would have been', () => {
    const TAB = { key: 'Tab', shiftKey: false };
    const { p, focused } = page([WAY_OUT]);
    expect(firstTab(p, TAB, false)).toBe(true);
    expect(focused).toEqual(['way out']);
    // Only the first key of the visit, only Tab forwards, and only while nothing holds focus.
    expect(firstTab(page([WAY_OUT]).p, TAB, true)).toBe(false);
    expect(firstTab(page([WAY_OUT]).p, { key: 'Tab', shiftKey: true }, false)).toBe(false);
    expect(firstTab(page([WAY_OUT]).p, { key: 'w', shiftKey: false }, false)).toBe(false);
    expect(firstTab(page([HEADING], 'here').p, TAB, false)).toBe(false);
  });

  it('leaves focus alone where something on the page still holds it, or the stage has no starting point', () => {
    const held = page([WAY_OUT], 'here');
    expect(followStage(held.p, true)).toBe(false);
    expect(held.focused).toEqual([]);
    expect(followStage(page([]).p, true)).toBe(false);
  });
});
