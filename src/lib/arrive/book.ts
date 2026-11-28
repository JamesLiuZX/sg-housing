import { DEMO_POSTAL, hdbStreet, loadAddresses, lookupDemo, type AddressBook } from '../data';
import { bookOf } from '../data/addresses';

let bundled: AddressBook | null = null;

/** The bundled block alone, as a list of one: what can still be found with no connection. */
function bundledBook(): AddressBook {
  if (!bundled) {
    const { hit, block } = lookupDemo();
    bundled = bookOf([{ postal: DEMO_POSTAL, blk: hit.blk, street: hdbStreet(hit.road), lat: block.data.lat, lng: block.data.lng }]);
  }
  return bundled;
}

/**
 * The list of HDB blocks a pasted listing is read against (paste.ts
 * placeListing): the whole list, fetched once a visit from Blk's own files
 * (data/addresses.ts), or, when it cannot be had, the bundled block alone, so
 * its address still reads from a listing with no connection. `whole` says
 * which. Null when `signal` fires first.
 */
export async function listingBook(signal?: AbortSignal): Promise<{ book: AddressBook; whole: boolean } | null> {
  const r = await loadAddresses(signal);
  if (r.status === 'aborted') return null;
  return r.status === 'ok' ? { book: r.data, whole: true } : { book: bundledBook(), whole: false };
}
