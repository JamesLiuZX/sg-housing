import { describe, expect, it } from 'vitest';
import source from './MethodSheet.svelte?raw';

describe('the method sheet on the sun', () => {
  // The sheet's own sentences, as it sets them (comments dropped, lines joined).
  const copy = source.replace(/<!--[\s\S]*?-->/g, '').replace(/\s+/g, ' ');

  it('counts the corridor above only over a window on the common corridor, and runs it on only along the side the flat is on (sg/shade.ts runAlong)', () => {
    expect(copy).toContain('Where a window of the layout opens onto the common corridor, the corridor of the storey above, or on the top storey the roof, shades it too');
    expect(copy).toContain('in a block, a corridor along the side the flat is on is taken to run the length of that side.');
    // A layout whose corridor is behind the flat (open-4room-93's kitchen window) keeps the corridor as drawn: no sentence says every corridor runs on.
    expect(copy).not.toContain('in a block the corridor is taken to run');
  });
});
