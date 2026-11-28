import { describe, expect, it } from 'vitest';

/**
 * No real person's details in the repository. CEA's register is public, but
 * Blk has no reason to hold anyone's entry: a salesperson's registration
 * number (a letter, six digits and a letter) or an agency's licence number
 * (L, seven digits and a letter) may appear only as one of the invented ones
 * the tests and the agent check's hint use. Every invented one below was
 * looked up in the register on 28 November 2026 and belongs to no one.
 */
const files = import.meta.glob(['/src/**/*.{ts,svelte}', '/api/**/*.ts', '/scripts/**/*.{mjs,ts,py}', '/docs/**/*.md', '/README.md', '/index.html'], {
  query: '?raw',
  import: 'default',
  eager: true
}) as Record<string, string>;

const INVENTED = new Set(['R012345A', 'R900001A', 'R900002B', 'R900009Z', 'L3999901A', 'L9000001A']);

describe('the repository', () => {
  it('holds no registration or licence number but invented ones', () => {
    const found: string[] = [];
    for (const [path, text] of Object.entries(files)) {
      for (const m of text.matchAll(/\b(?:R\d{6}|L\d{7})[A-Z]\b/g)) if (!INVENTED.has(m[0])) found.push(`${path}: ${m[0]}`);
    }
    expect(Object.keys(files).length).toBeGreaterThan(100);
    expect(found).toEqual([]);
  });
});
