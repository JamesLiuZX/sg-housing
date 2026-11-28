import { blockFacts, blockResales, type BlockLookup, type Result } from '../data';

/**
 * A block's records from data.gov.sg when a part of them did not load: why,
 * in words, and asking again for just the parts that failed.
 */

/** Whether a part of a lookup failed in a way that asking again can mend. */
export function failed(r: Result<unknown> | null | undefined): boolean {
  return !r || r.status === 'unavailable' || r.status === 'aborted';
}

/** Why a record did not load, as a clause: "HDB's resale record did not load: {this}." */
export function troubleWords(r: Result<unknown> | null | undefined): string {
  if (!r || r.status !== 'unavailable') return 'data.gov.sg did not answer';
  switch (r.reason) {
    case 'rate-limited':
      return 'data.gov.sg is limiting how often it is asked, so wait a minute';
    case 'timeout':
      return 'data.gov.sg did not answer in time';
    case 'network':
      return 'there is no connection to data.gov.sg';
    case 'auth':
      return 'data.gov.sg turned the request away';
    default:
      return 'data.gov.sg answered with an error';
  }
}

/** The lookup with the parts that had failed asked for again; a part that fails again stays as it was. */
export async function askAgain(p: BlockLookup): Promise<BlockLookup> {
  const { blk, road } = p.hit;
  const [facts, resales] = await Promise.all([failed(p.facts) ? blockFacts(blk, road) : p.facts, failed(p.resales) ? blockResales(blk, road) : p.resales]);
  return { ...p, facts: facts.status === 'aborted' ? p.facts : facts, resales: resales.status === 'aborted' ? p.resales : resales };
}
