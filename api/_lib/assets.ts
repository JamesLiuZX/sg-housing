/**
 * The site's own data files, for the link-preview functions: the address
 * list (public/blocks/addresses.json) and the block index's sector files
 * (public/blocks/<sector>.json), decoded with the app's own code.
 *
 * Read from the function's own files first: vercel.json's `includeFiles`
 * puts them beside the function, at the same paths under the working
 * directory as in this repository. Where a host does not, they are fetched
 * from the same deployment, as the browser fetches them. Each is decoded
 * once per warm instance; a failure is not kept, so the next request tries
 * again.
 */

import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { bookOf, decodeAddresses, isAddressFile, type AddressBook } from '../../src/lib/data/addresses';
import { prepareSector, type LoadedSector } from '../../src/lib/data/blocks';
import { isShard } from '../../src/lib/data/shard';
import type { Deps } from './respond';

/** How long to wait for the deployment's own copy of a file. */
const SELF_TIMEOUT_MS = 4000;

/** A public file by its path under public/ (and on the site): "blocks/addresses.json", "blocks/27.json". */
const PUBLIC_PATH = /^blocks\/(?:addresses|\d{2})\.json$/;

/**
 * A file of the site's public data, parsed, or null when it cannot be had.
 * `origin` is the deployment's own address, for the fallback.
 */
export async function readPublic(path: string, origin: string | null, deps: Deps = {}): Promise<unknown | null> {
  if (!PUBLIC_PATH.test(path)) return null;
  try {
    return JSON.parse(await readFile(join(process.cwd(), 'public', path), 'utf8')) as unknown;
  } catch {
    // Not beside the function: ask the deployment for it.
  }
  if (!origin) return null;
  try {
    const res = await (deps.fetch ?? fetch)(`${origin}/${path}`, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(SELF_TIMEOUT_MS) });
    return res.ok ? ((await res.json()) as unknown) : null;
  } catch {
    return null;
  }
}

let book: Promise<AddressBook | null> | null = null;
const sectors = new Map<string, Promise<LoadedSector | null>>();

/** For tests: forget what was loaded. */
export function resetAssets(): void {
  book = null;
  sectors.clear();
}

/** Keeps `p` in `set` only if it succeeds. */
function keepIfFound<T>(p: Promise<T | null>, forget: () => void): Promise<T | null> {
  void p.then((v) => {
    if (v === null) forget();
  });
  return p;
}

/** Every HDB block's postal code, number and street, as the app's search has them. */
export function addressBook(origin: string | null, deps: Deps = {}): Promise<AddressBook | null> {
  if (!book) {
    const mine = readPublic('blocks/addresses.json', origin, deps).then((file) => {
      if (!isAddressFile(file)) return null;
      const list = decodeAddresses(file);
      return list ? bookOf(list, file.built ?? null, file.streets) : null;
    });
    book = keepIfFound(mine, () => {
      if (book === mine) book = null;
    });
  }
  return book;
}

/** A postal sector's footprints, decoded as the app decodes them. */
export function sectorOf(sector: string, origin: string | null, deps: Deps = {}): Promise<LoadedSector | null> {
  let p = sectors.get(sector);
  if (!p) {
    const mine = readPublic(`blocks/${sector}.json`, origin, deps).then((file) => (isShard(file) ? prepareSector(file) : null));
    p = keepIfFound(mine, () => {
      if (sectors.get(sector) === mine) sectors.delete(sector);
    });
    sectors.set(sector, p);
  }
  return p;
}
