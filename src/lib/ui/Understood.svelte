<script lang="ts">
  import { tick, type Snippet } from 'svelte';
  import { demoHit, type Address, type AddressHit } from '../data';
  import { hitOf } from '../data/addresses';
  import { askingWords, flatWords, readFlat, readPrice, readStorey, type ListedFlat, type Listing, type Place, type Storey } from '../arrive/paste';
  import { roadName } from './place';

  /**
   * What Blk read from a pasted listing, set out before anything is used,
   * because text pasted from anywhere can be read wrong. Where the flat is,
   * among HDB's blocks; then what the listing says about it (the storey, the
   * flat and its size, the asking price), each there to correct with a tap.
   * Going to the block carries the storey, the type and the price with it.
   *
   * Where is one of three things: the block (go to it), a street with no
   * block number (pick the block on it), or nothing to go on (type the block
   * and street in the field below; the search's own list then shows here).
   */
  let {
    listing,
    textual,
    place,
    whole,
    typed,
    up,
    finding,
    results,
    facts = $bindable(),
    onpick
  }: {
    listing: Listing;
    /** Text was pasted, not only a link. */
    textual: boolean;
    /** Null while the list of blocks loads. */
    place: Place | null;
    /** The whole list of HDB blocks loaded; false when only the bundled block could be. */
    whole: boolean;
    /** The person has typed into the field since: the search's list stands in for the place. */
    typed: boolean;
    up: boolean;
    finding: string | null;
    /** The search's list for what was typed. */
    results: Snippet;
    facts: ListedFlat;
    onpick: (hit: AddressHit) => void;
  } = $props();

  const FROM: Record<string, string> = {
    hdb: 'From an HDB Flat Portal link',
    propertyguru: 'From a PropertyGuru link',
    '99co': 'From a 99.co link',
    edgeprop: 'From an EdgeProp link',
    ohmyhome: 'From an Ohmyhome link',
    srx: 'From an SRX link'
  };
  const from = $derived(
    textual || !listing.link ? 'From the listing you pasted' : (FROM[listing.link.portal ?? ''] ?? `From a link to ${listing.link.site}`)
  );

  /** Why there is no block to go to, and what to do. */
  const why = $derived.by(() => {
    if (!whole) {
      const demo = demoHit();
      return `The list of HDB blocks did not load, so only Blk ${demo.blk} ${roadName(demo.road)}, which comes with Blk, can be found. Type the block and street below.`;
    }
    const link = listing.link;
    if (link && !textual && link.portal === 'hdb') return 'The link holds a listing number, not the address. Type the block and street the listing shows, below.';
    if (link && !textual && !link.addressed) return 'The link does not say which block. Type the block and street the listing shows, below.';
    return 'No HDB block is named in it that Blk can find. Type the block and street the listing shows, below.';
  });

  const blocks = $derived(place?.kind === 'street' ? place.blocks : []);

  // ── The facts ──
  type Key = 'storey' | 'flat' | 'asking';

  function storeyValue(s: Storey): string {
    switch (s.kind) {
      case 'exact':
        return `#${String(s.storey).padStart(2, '0')}`;
      case 'range':
        return `${s.from} to ${s.to}`;
      case 'above':
        return `Above ${s.from}`;
      case 'band':
        return `${s.band[0].toUpperCase()}${s.band.slice(1)} floor`;
    }
  }
  function storeyDraft(s: Storey): string {
    return s.kind === 'exact' ? String(s.storey) : s.kind === 'range' ? `${s.from} to ${s.to}` : s.kind === 'above' ? `more than ${s.from}` : `${s.band} floor`;
  }

  const rows = $derived([
    { key: 'storey' as Key, label: 'Storey', value: facts.storey ? storeyValue(facts.storey) : null, figure: facts.storey?.kind !== 'band', draft: facts.storey ? storeyDraft(facts.storey) : '', hint: 'Like 12, 11 to 15, or high floor' },
    { key: 'flat' as Key, label: 'Flat', value: flatWords(facts), figure: false, draft: flatWords(facts)?.replace(' · ', ', ') ?? '', hint: 'Like 4-room Model A, 93' },
    { key: 'asking' as Key, label: 'Asking', value: facts.asking ? askingWords(facts.asking) : null, figure: true, draft: facts.asking ? facts.asking.toLocaleString('en-SG') : '', hint: 'Like 828,000 or 828k' }
  ]);

  let editing = $state<Key | null>(null);
  let draft = $state('');
  let wrong = $state(false);

  function edit(key: Key, value: string): void {
    editing = key;
    draft = value;
    wrong = false;
  }

  /** Takes what was typed, if it reads; an empty field takes the fact away. */
  function commit(): boolean {
    const key = editing;
    if (!key) return true;
    const text = draft.trim();
    if (key === 'storey') {
      const s = text ? readStorey(text) : null;
      if (text && !s) return false;
      facts.storey = s;
    } else if (key === 'flat') {
      const f = text ? readFlat(text) : null;
      if (text && !f) return false;
      Object.assign(facts, f ?? { flatType: null, model: null, typeSaid: null, areaSqm: null, sqft: null });
    } else {
      const n = text ? readPrice(/[a-z$]/i.test(text) ? text : `S$${text}`) : null;
      if (text && n === null) return false;
      facts.asking = n;
    }
    editing = null;
    return true;
  }

  function key(e: KeyboardEvent): void {
    const was = editing;
    if (e.key === 'Enter') {
      e.preventDefault();
      wrong = !commit();
      if (!wrong) back(was);
    } else if (e.key === 'Escape') {
      e.stopPropagation();
      editing = null;
      back(was);
    }
  }

  /** After an edit by keyboard, focus goes back to the fact's button, which takes the field's place. */
  function back(k: Key | null): void {
    if (k) void tick().then(() => document.querySelector<HTMLElement>(`[data-fact="${k}"]`)?.focus());
  }

  /** Leaving a field keeps what reads and lets go of what does not. */
  function left(): void {
    if (!commit()) editing = null;
  }

  function focus(node: HTMLInputElement): void {
    node.focus();
    node.select();
  }

  const go = (a: Address) => onpick(hitOf(a));
</script>

<section class="read glass" class:up aria-label="What Blk read from the listing">
  <p class="from num">{from}</p>

  <!-- Where the flat is. -->
  <div class="where" aria-live="polite">
    {#if typed}
      {@render results()}
    {:else if !place}
      <p class="say">Reading it on this device</p>
    {:else if place.kind === 'block'}
      <p class="blk">Blk {place.address.blk}</p>
      <p class="road">{roadName(place.address.street)} · <span class="num">{place.address.postal}</span></p>
    {:else if place.kind === 'street'}
      <p class="blk">{roadName(place.street)}</p>
      <p class="ask">Which block? The listing does not say.</p>
      <div class="chips" role="group" aria-label="Blocks on {roadName(place.street)}">
        {#each blocks as a, i (a.postal)}
          <button class="chip" style="--i:{Math.min(i, 24)}" onclick={() => go(a)} disabled={!!finding} aria-label="Blk {a.blk} {roadName(a.street)}">{a.blk}</button>
        {/each}
      </div>
    {:else}
      <p class="ask">Which block?</p>
      <p class="say">{why}</p>
    {/if}
  </div>

  <!-- What the listing says about the flat, each correctable. -->
  <dl class="facts">
    {#each rows as r (r.key)}
      <div class="fact" class:editing={editing === r.key}>
        <dt>{r.label}</dt>
        <dd>
          {#if editing === r.key}
            <input
              class:wrong
              class:num={r.figure}
              use:focus
              bind:value={draft}
              onkeydown={key}
              onblur={left}
              oninput={() => (wrong = false)}
              enterkeyhint="done"
              autocomplete="off"
              spellcheck="false"
              aria-label={r.label}
              aria-invalid={wrong}
              aria-describedby="hint-{r.key}"
              placeholder={r.hint}
            />
            <span class="hint" id="hint-{r.key}">{wrong ? `Blk could not read that. ${r.hint}.` : r.hint}</span>
          {:else}
            <button class="value" data-fact={r.key} onclick={() => edit(r.key, r.draft)} aria-label="{r.label}: {r.value ?? 'not given'}. Change">
              <span class:num={r.figure && !!r.value} class:none={!r.value}>{r.value ?? 'Add'}</span>
              <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M2.5 11.5 3 9l6.2-6.2a1.2 1.2 0 0 1 1.7 0l.3.3a1.2 1.2 0 0 1 0 1.7L5 11l-2.5.5Z" /></svg>
            </button>
          {/if}
        </dd>
      </div>
    {/each}
  </dl>

  <p class="kept">Read on this device. What you pasted is not sent anywhere or kept.</p>
  {#if !typed && place?.kind === 'block'}
    {@const a = place.address}
    <button class="btn btn-primary go" onclick={() => go(a)} disabled={!!finding}>
      Go to Blk {a.blk}
      <svg class="nudge" width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
        <path d="M3 9h12M10 4l5 5-5 5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
    </button>
  {/if}
</section>

<style>
  .read {
    position: absolute;
    left: 0;
    right: 0;
    top: calc(100% + 8px);
    z-index: 2;
    display: flex;
    flex-direction: column;
    max-height: min(560px, calc(100dvh - 300px));
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: 16px 18px 16px;
    border-radius: 24px;
    /* Paper, not glass: it is read line by line, so nothing of the drawing shows through. */
    background: var(--surface);
    animation: read-in 360ms var(--ease-out) both;
  }
  .read.up {
    top: auto;
    bottom: calc(100% + 8px);
    transform-origin: 50% 100%;
  }
  @keyframes read-in {
    from {
      opacity: 0;
      transform: translateY(8px) scale(0.985);
    }
  }

  .from {
    font-size: 11px;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--ink-2);
  }

  /* ── Where ── */
  .where {
    margin-top: 10px;
    min-height: 40px;
  }
  .blk {
    font: 700 34px/0.9 var(--font-mark);
    letter-spacing: 0.005em;
    text-transform: uppercase;
    animation: rise-in 420ms var(--ease-out) both;
  }
  .road {
    margin-top: 6px;
    font-size: 15px;
    font-weight: 600;
    letter-spacing: -0.01em;
    animation: rise-in 420ms var(--ease-out) 60ms both;
  }
  .road .num {
    font-weight: 400;
    font-size: 13px;
    color: var(--ink-2);
  }
  .ask {
    margin-top: 6px;
    font-size: 15px;
    font-weight: 600;
    letter-spacing: -0.01em;
  }
  .say {
    margin-top: 4px;
    font-size: 13px;
    line-height: 1.4;
    color: var(--ink-2);
    text-wrap: pretty;
  }
  /* The street's blocks in their order, on an even grid, three rows showing and the rest a scroll away. */
  .chips {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(62px, 1fr));
    gap: 6px;
    margin-top: 10px;
    max-height: 150px;
    overflow-y: auto;
    overscroll-behavior: contain;
  }
  .chip {
    height: 44px;
    padding: 0 6px;
    border-radius: 12px;
    border: 0.5px solid var(--line);
    font: 700 20px/1 var(--font-mark);
    letter-spacing: 0.01em;
    animation: rise-in 320ms var(--ease-out) both;
    animation-delay: calc(var(--i) * 18ms);
    transition:
      background-color 140ms,
      transform 160ms var(--ease-out);
  }
  .chip:active {
    transform: scale(0.95);
  }
  @media (hover: hover) {
    .chip:hover {
      background: rgb(var(--ink-rgb) / 0.07);
    }
  }

  /* ── The facts ── */
  .facts {
    margin: 12px 0 0;
    border-top: 0.5px solid var(--line-soft);
  }
  .fact {
    display: grid;
    grid-template-columns: 62px minmax(0, 1fr);
    align-items: center;
    column-gap: 8px;
    min-height: 46px;
    border-bottom: 0.5px solid var(--line-soft);
  }
  dt {
    font-size: 12.5px;
    color: var(--ink-2);
  }
  dd {
    margin: 0;
    min-width: 0;
  }
  .value {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    width: 100%;
    min-height: 44px;
    text-align: left;
    font-size: 15px;
    font-weight: 500;
    letter-spacing: -0.005em;
  }
  .value .num {
    font-size: 14.5px;
  }
  .value span {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .value .none {
    color: var(--ink-2);
    font-weight: 400;
  }
  .value svg {
    flex: none;
    fill: none;
    stroke: var(--ink-2);
    stroke-width: 1.3;
    stroke-linejoin: round;
    transition: stroke 140ms;
  }
  @media (hover: hover) {
    .value:hover svg {
      stroke: var(--ink);
    }
  }
  .fact.editing {
    padding: 6px 0 8px;
  }
  input {
    width: 100%;
    height: 40px;
    margin: 0;
    padding: 0 12px;
    border: 0.5px solid var(--line);
    border-radius: 10px;
    background: var(--surface);
    color: var(--ink);
    font: 500 16px/1 var(--font-ui);
    outline: none;
    user-select: text;
    -webkit-user-select: text;
  }
  input.num {
    font-family: var(--font-mono);
  }
  input:focus {
    border-color: rgb(var(--ink-rgb) / 0.5);
    box-shadow: 0 0 0 3px rgb(var(--ink-rgb) / 0.06);
  }
  input.wrong {
    border-color: var(--no);
    animation: nope 300ms var(--ease-out);
  }
  @keyframes nope {
    25% {
      transform: translateX(-4px);
    }
    60% {
      transform: translateX(3px);
    }
  }
  .hint {
    display: block;
    margin-top: 4px;
    font-size: 11.5px;
    color: var(--ink-2);
  }

  /* ── Going ── */
  .kept {
    margin-top: 10px;
    font-size: 11.5px;
    line-height: 1.4;
    color: var(--ink-2);
  }
  .go {
    margin-top: 12px;
    width: 100%;
  }
  .go:disabled {
    opacity: 0.6;
  }
</style>
