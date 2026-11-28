import { DEMO_POSTAL, demoAround, loadAround, placesNear, type AroundFile, type Block, type Nearby } from '../data';

/** What is round the block on the stage, as far as it is known. */
export type Around =
  | { status: 'idle' }
  | { status: 'loading'; postal: string }
  | { status: 'ok'; postal: string; file: AroundFile; near: Nearby }
  | { status: 'unavailable'; postal: string };

/**
 * What is round the block on the stage, shared by the Nearby sheet and the
 * pins on the map: worked out once per block, on the device, from the places
 * file (the bundled block from its own bundled slice, so it needs no
 * network). And whether the places stand on the map: opening Nearby puts
 * them there, the sheet's switch takes them off, and a new block starts
 * without them.
 */
class NearbyStore {
  around = $state.raw<Around>({ status: 'idle' });
  /** Whether the places stand on the map as pins. */
  pins = $state(false);

  /** Works out what is round `block`, unless it already has; a block it could not do is tried again. */
  async want(block: Block): Promise<void> {
    const a = this.around;
    if (a.status !== 'idle' && a.status !== 'unavailable' && a.postal === block.postal) return;
    this.around = { status: 'loading', postal: block.postal };
    const r = block.postal === DEMO_POSTAL ? { status: 'ok' as const, data: demoAround() } : await loadAround();
    // Another block may have come in the meantime.
    if (this.around.status !== 'loading' || this.around.postal !== block.postal) return;
    this.around = r.status === 'ok' ? { status: 'ok', postal: block.postal, file: r.data, near: placesNear(r.data, block) } : { status: 'unavailable', postal: block.postal };
  }

  /** The places on the map, for `block`, as they become known. */
  show(block: Block): void {
    this.pins = true;
    void this.want(block);
  }

  /** A block other than the one known: forget it, and its pins. Writes only what changes. */
  forget(postal: string | null): void {
    const a = this.around;
    if (a.status !== 'idle' && a.postal === postal) return;
    if (a.status !== 'idle') this.around = { status: 'idle' };
    if (this.pins) this.pins = false;
  }
}

export const nearby = new NearbyStore();
