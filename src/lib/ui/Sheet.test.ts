import { compile } from 'svelte/compiler';
import { render } from 'svelte/server';
import { createRawSnippet } from 'svelte';
import { describe, expect, it } from 'vitest';
import Sheet from './Sheet.svelte';
import source from './Sheet.svelte?raw';

describe('the sheet', () => {
  it('compiles with no accessibility warning: the grip that drags it is presentational, not a control', () => {
    const { warnings } = compile(source, { filename: 'Sheet.svelte', generate: 'client' });
    expect(warnings.map((w) => w.code)).toEqual([]);
  });

  it('keeps its title and its Close button inside the grip, each with its own role', () => {
    const children = createRawSnippet(() => ({ render: () => '<p>Body</p>' }));
    const html = render(Sheet, { props: { open: true, title: 'Sales', children } }).body;
    expect(html).toMatch(/<div class="grip[^"]*" role="presentation">/);
    expect(html).toMatch(/role="presentation">[\s\S]*<h2[^>]*>Sales<\/h2>[\s\S]*<button[^>]*aria-label="Close"/);
    expect(html).toContain('role="dialog"');
  });
});
