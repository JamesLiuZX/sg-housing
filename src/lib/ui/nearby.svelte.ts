import {
  DEMO_POSTAL,
  demoAround,
  loadAround,
  loadDengue,
  loadLots,
  placesNear,
  type AroundFile,
  type Block,
  type Cluster,
  type LotsFeed,
  type Nearby
} from '../data';

/** What is round the block on the stage, as far as it is known. */
export type Around =
  | { status: 'idle' }
  | { status: 'loading'; postal: string }
  | { status: 'ok'; postal: string; file: AroundFile; near: Nearby }
  | { status: 'unavailable'; postal: string };

/** A live answer: not asked yet, being asked, had (with when), or not to be had just now. */
export type Live<T> = { status: 'idle' } | { status: 'loading' } | { status: 'ok'; data: T; at: number } | { status: 'unavailable' };

/** Free lots are asked again this often while the sheet is open: the feed's own pace. */
const LOTS_EVERY_MS = 60_000;

/**
 * What is round the block on the stage, shared by the Nearby sheet and the
 * pins on the map: worked out once per block, on the device, from the places
 * file (the bundled block from its own bundled slice, so it needs no
 * network). And whether the places stand on the map: opening Nearby puts
 * them there, the sheet's switch takes them off, and a new block starts
 * without them.
 *
 * What changes by the minute is read only while the sheet is open (`watch`):
 * HDB's free lots, again every minute, and NEA's dengue clusters. Neither is
 * kept past what live.ts allows, and neither is ever bundled.
 */
class NearbyStore {
  around = $state.raw<Around>({ status: 'idle' });
  /** Whether the places stand on the map as pins. */
  pins = $state(false);
  /** HDB's free lots, island-wide; the sheet picks out its car parks. */
  lots = $state.raw<Live<LotsFeed>>({ status: 'idle' });
  /** NEA's active dengue clusters, island-wide. */
  dengue = $state.raw<Live<Cluster[]>>({ status: 'idle' });

  #timer: ReturnType<typeof setInterval> | null = null;
  #watching = 0;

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

  /**
   * The live parts, read while the sheet is open: free lots now and every
   * minute after, dengue clusters now. Returns the way to stop, which the
   * sheet calls as it closes.
   */
  watch(): () => void {
    this.#watching++;
    if (this.#watching === 1) {
      void this.#readLots();
      void this.#readDengue();
      this.#timer = setInterval(() => void this.#readLots(), LOTS_EVERY_MS);
    }
    let done = false;
    return () => {
      if (done) return;
      done = true;
      this.#watching--;
      if (this.#watching === 0 && this.#timer) {
        clearInterval(this.#timer);
        this.#timer = null;
      }
    };
  }

  /** Asks again for what could not be read. */
  retryLive(): void {
    if (this.lots.status === 'unavailable') void this.#readLots();
    if (this.dengue.status === 'unavailable') void this.#readDengue();
  }

  async #readLots(): Promise<void> {
    // A reading under a minute old stays on screen while the next is asked for; an older one never shows.
    if (this.lots.status !== 'ok' || Date.now() - this.lots.at >= LOTS_EVERY_MS) this.lots = { status: 'loading' };
    const r = await loadLots();
    if (r.status === 'ok') this.lots = { status: 'ok', data: r.data, at: r.fetchedAt };
    else if (r.status === 'unavailable') this.lots = { status: 'unavailable' };
  }

  async #readDengue(): Promise<void> {
    if (this.dengue.status !== 'ok') this.dengue = { status: 'loading' };
    const r = await loadDengue();
    if (r.status === 'ok') this.dengue = { status: 'ok', data: r.data, at: r.fetchedAt };
    else if (r.status === 'unavailable' && this.dengue.status !== 'ok') this.dengue = { status: 'unavailable' };
  }
}

export const nearby = new NearbyStore();
