<script lang="ts">
  import { listingBook } from '../arrive/book';
  import { isListing, listedOf, placeListing, readListing, type ListedFlat, type Listing, type Place } from '../arrive/paste';
  import { searchAddress, type AddressHit } from '../data';
  import { hdbCandidates, placeName } from './candidates';
  import { roadName, searchTrouble } from './place';
  import type { Arrival } from './session.svelte';
  import Understood from './Understood.svelte';

  /**
   * The way in: one field for a block, a postal code, or a listing, and the
   * blocks that match as you type. The search runs on the device, over the
   * list of every HDB block (the data layer's address list), so what is typed
   * is sent nowhere and is not kept. Only HDB blocks are offered; a condo or a
   * house is not in the list. (Were OneMap configured with a token, places it
   * finds would be checked against HDB's list of blocks first.) Every answer
   * gets its own plain sentence: nothing yet, searching, no HDB block, or the
   * list not loading, which points to the bundled block that works without it.
   *
   * A listing pasted in, a portal's link or a chunk of its text, is read on
   * the device too (arrive/paste.ts): its block is found in the same list, and
   * what it says about the flat is set out to be checked before going
   * (Understood.svelte). Going carries its storey, flat type and asking price
   * into the arrival.
   *
   * A combobox: arrows move through the blocks, Enter takes one, Escape
   * clears. On a phone the list opens upward, clear of the keyboard.
   */
  let {
    finding,
    trouble,
    up = false,
    seeking = $bindable(false),
    showing = $bindable(false),
    onpick
  }: {
    /** The block being looked up after a pick, if any. */
    finding: string | null;
    /** What stopped the last pick, if anything. */
    trouble: string | null;
    /** Open the list above the field. */
    up?: boolean;
    seeking?: boolean;
    /** Something is open over the field: the list of blocks, or what was read from a pasted listing. */
    showing?: boolean;
    onpick: (hit: AddressHit, want: Arrival) => void;
  } = $props();

  const uid = $props.id();
  /** The most places worth listing; more than this, and the query wants a street. */
  const MAX = 6;

  type Answer =
    | { kind: 'idle' }
    /** `others`: how many addresses found were not HDB blocks, and are left out. */
    | { kind: 'hits'; hits: AddressHit[]; more: boolean; others: number }
    /** OneMap answered and nothing was a block. `places`: it matched roads or landmarks. */
    | { kind: 'none'; query: string; places: boolean }
    /** OneMap found addresses, and HDB's list of blocks has none of them: condos, houses, offices. */
    | { kind: 'not-hdb'; query: string; places: AddressHit[] }
    | { kind: 'down'; why: string };

  let query = $state('');
  let answer = $state.raw<Answer>({ kind: 'idle' });
  let busy = $state(false);
  let active = $state(-1);
  let focused = $state(false);
  let input = $state<HTMLInputElement>();

  let timer: ReturnType<typeof setTimeout> | undefined;
  let ctl: AbortController | null = null;
  /** Enter pressed before the answer came: take the first block when it does. */
  let takeFirst = false;

  // ── A pasted listing ──
  /** What was read from it, while it is being checked; null for an ordinary search. */
  let listing = $state.raw<Listing | null>(null);
  /** Text was pasted, not only a link. */
  let textual = $state(false);
  /** Where it is among HDB's blocks; null while the list loads. */
  let place = $state.raw<Place | null>(null);
  let whole = $state(true);
  /** What it says about the flat, as the person corrects it. */
  let facts = $state<ListedFlat>({ storey: null, flatType: null, model: null, typeSaid: null, areaSqm: null, sqft: null, asking: null });
  /** Typed into the field since: the search's list shows in place of what was found. */
  let typed = $state(false);
  let readCtl: AbortController | null = null;

  const hits = $derived(answer.kind === 'hits' ? answer.hits : []);
  /** The search's list is open: in the panel while a listing is read, else under or over the field. */
  const open = $derived(listing ? typed && hits.length > 0 : focused && hits.length > 0 && !finding);
  const above = $derived(up || !!listing);

  $effect(() => {
    seeking = focused || query.trim() !== '' || !!finding || !!listing;
  });
  $effect(() => {
    showing = open || !!listing;
  });

  function changed(): void {
    clearTimeout(timer);
    ctl?.abort();
    active = -1;
    takeFirst = false;
    const q = query.trim();
    // A link or a whole listing put in some way other than pasting (a keyboard's clipboard, dropped text).
    if (!listing && q.length > 12 && (/(?:https?:\/\/|www\.)\S|\.(?:com|sg|co)\/\S/i.test(q) || q.length > 120)) {
      const l = readListing(q);
      if (isListing(l)) return void read(q, l);
    }
    if (listing) typed = q !== '';
    if (!q) {
      busy = false;
      answer = { kind: 'idle' };
      return;
    }
    busy = true;
    timer = setTimeout(() => void run(q), 250);
  }

  async function run(q: string): Promise<void> {
    clearTimeout(timer);
    const c = (ctl = new AbortController());
    busy = true;
    const r = await searchAddress(q, { signal: c.signal });
    if (c.signal.aborted || r.status === 'aborted') return;
    if (r.status === 'ok') {
      // Roads and landmarks have no block number: nothing for HDB to know about. The device's answers are
      // HDB's blocks already; anything else (OneMap's, when configured) goes to the block index first.
      const addresses = r.data.hits.filter((h) => h.blk !== '');
      const sorted = r.data.hdb ? { blocks: addresses, others: [] } : await hdbCandidates(addresses, { signal: c.signal });
      if (!sorted) return;
      const { blocks, others } = sorted;
      answer = blocks.length
        ? { kind: 'hits', hits: blocks.slice(0, MAX), more: blocks.length > MAX || r.data.total > r.data.hits.length, others: others.length }
        : others.length
          ? { kind: 'not-hdb', query: q, places: others }
          : { kind: 'none', query: q, places: true };
    } else if (r.status === 'not-found') {
      answer = { kind: 'none', query: q, places: false };
    } else if (r.status === 'unavailable') {
      answer = { kind: 'down', why: r.service === 'blocks' ? 'The list of HDB blocks did not load.' : searchTrouble(r) };
    } else {
      answer = { kind: 'idle' };
    }
    busy = false;
    if (takeFirst && answer.kind === 'hits') take(answer.hits[0]);
    takeFirst = false;
  }

  /** What the arrival takes from the facts: the storey, the type, and the price asked. */
  function wantOf(f: ListedFlat): Arrival {
    return { listed: f.storey, type: f.flatType, asking: f.asking };
  }

  function take(hit: AddressHit): void {
    // A storey or a type typed with the address ("440A Clementi Ave 3 #25-123") comes along too.
    const want = wantOf(listing ? facts : listedOf(readListing(query)));
    query = `${hit.blk} ${roadName(hit.road)}`;
    active = -1;
    typed = false;
    input?.blur();
    onpick(hit, want);
  }

  /**
   * A paste that is a listing, a link or more than one line is read here
   * rather than dropped into the field, where a browser would run its lines
   * together. An address pasted on its own is typed as it is.
   */
  function pasted(e: ClipboardEvent): void {
    const text = e.clipboardData?.getData('text/plain') ?? '';
    if (!text.trim()) return;
    const l = readListing(text);
    if (isListing(l)) {
      e.preventDefault();
      void read(text, l);
    } else if (/\n/.test(text.trim()) || text.length > 120) {
      e.preventDefault();
      query = text.replace(/\s+/g, ' ').trim().slice(0, 120);
      changed();
    }
  }

  async function read(text: string, l: Listing): Promise<void> {
    clearTimeout(timer);
    ctl?.abort();
    readCtl?.abort();
    const c = (readCtl = new AbortController());
    listing = l;
    textual = !!text.replace(/\S*(?:https?:\/\/|www\.)\S*/gi, '').trim();
    facts = listedOf(l);
    place = null;
    typed = false;
    answer = { kind: 'idle' };
    active = -1;
    query = '';
    busy = true;
    const got = await listingBook(c.signal);
    if (!got || c.signal.aborted) return;
    busy = false;
    whole = got.whole;
    place = placeListing(l, got.book);
    query = place.kind === 'block' ? `${place.address.blk} ${roadName(place.address.street)}` : place.kind === 'street' ? roadName(place.street) : '';
    // With the block found there is nothing to type: the keyboard goes, and all of what was read shows.
    if (place.kind === 'block') input?.blur();
    else input?.focus();
  }

  /** Back to an ordinary search, with nothing of the listing kept. */
  function forget(): void {
    readCtl?.abort();
    listing = null;
    place = null;
    typed = false;
    facts = { storey: null, flatType: null, model: null, typeSaid: null, areaSqm: null, sqft: null, asking: null };
  }

  function key(e: KeyboardEvent): void {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (!hits.length) return;
      e.preventDefault();
      const n = hits.length;
      // On a list that opens upward, up moves away from the field just as down does on one below. The first press, either
      // way, takes the best match: the first in the list's own order, the one Enter would open.
      const away = (e.key === 'ArrowDown') !== above;
      active = active < 0 ? 0 : (active + (away ? 1 : -1) + n) % n;
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (hits[active]) take(hits[active]);
      else if (busy && !listing) {
        takeFirst = true;
        if (query.trim()) void run(query.trim());
      } else if (hits.length && (!listing || typed)) take(hits[0]);
    } else if (e.key === 'Escape') {
      if (listing) {
        forget();
        query = '';
        changed();
      } else if (query) {
        query = '';
        changed();
      } else input?.blur();
    }
  }

  function clear(): void {
    forget();
    query = '';
    changed();
    input?.focus();
  }

  /** The blocks found, said for a screen reader once they are listed. */
  const found = $derived(
    open && !busy ? `${hits.length} ${hits.length === 1 ? 'block matches' : 'blocks match'}. Use the up and down arrow keys to choose one, and Enter to open it.` : ''
  );

  /** The one sentence under the field, if there is one to say. */
  const note = $derived.by((): { text: string; tone: 'quiet' | 'warn' } | null => {
    if (finding) return { text: `Finding ${finding}`, tone: 'quiet' };
    if (trouble && !query.trim()) return { text: trouble, tone: 'warn' };
    // While a listing is read, the panel above says what there is to say.
    if (listing && !typed) return trouble ? { text: trouble, tone: 'warn' } : null;
    if (busy && !hits.length) return { text: 'Searching every HDB block on this device', tone: 'quiet' };
    if (busy) return null;
    if (answer.kind === 'none') {
      const postal = /(?:^|\D)(\d{6})(?!\d)/.exec(answer.query)?.[1];
      return answer.places
        ? { text: 'That is a road or a place, not a block. Add the block number, like 440A Clementi Ave 3.', tone: 'warn' }
        : postal
          ? { text: `No HDB block has the postal code ${postal}. Blk covers HDB blocks only, not condominiums or landed homes.`, tone: 'warn' }
          : { text: `No HDB block matches “${answer.query}”. Blk covers HDB blocks only: type a block and street, like 440A Clementi Ave 3, or a postal code.`, tone: 'warn' };
    }
    if (answer.kind === 'not-hdb') {
      const [one] = answer.places;
      return {
        text:
          answer.places.length === 1
            ? `${placeName(one)} is not an HDB block. Blk covers HDB flats only.`
            : `None of the places found for “${answer.query}” is an HDB block. Blk covers HDB flats only.`,
        tone: 'warn'
      };
    }
    if (answer.kind === 'down') return { text: `${answer.why} The block below works without it.`, tone: 'warn' };
    if (trouble) return { text: trouble, tone: 'warn' };
    // An empty field, chosen: what it takes besides an address.
    if (focused && !query.trim()) return { text: 'Or paste a listing, its link or its text: Blk reads the block, storey, flat type and price from it, on this device.', tone: 'quiet' };
    return null;
  });
</script>

{#snippet list(inPanel: boolean)}
  <ul class="list" class:glass={!inPanel} class:inpanel={inPanel} id="{uid}-list" role="listbox" aria-label="Blocks" hidden={!open} class:stale={busy}>
    {#each hits as hit, i (hit.postal + hit.blk + hit.road)}
      <!-- Pointer down would take focus from the field and close the list before the click lands.
           Keys reach these options through the field, as in any combobox. -->
      <!-- svelte-ignore a11y_click_events_have_key_events -->
      <li
        id="{uid}-{i}"
        role="option"
        aria-selected={i === active}
        class:on={i === active}
        style="--i:{i}"
        onpointerdown={(e) => e.preventDefault()}
        onclick={() => take(hit)}
        onpointermove={() => (active = i)}
      >
        <span class="blk">Blk {hit.blk}</span>
        <span class="road">{roadName(hit.road)}</span>
        {#if hit.postal}<span class="postal num">{hit.postal}</span>{/if}
      </li>
    {/each}
    {#if answer.kind === 'hits' && (answer.more || answer.others)}
      <li class="more" role="presentation">
        {#if answer.others}Only HDB blocks are listed.{/if}
        {#if answer.more}More blocks match. Type more to narrow them down.{/if}
      </li>
    {/if}
  </ul>
  {#if inPanel && !hits.length}
    <p class="wait">{busy ? 'Searching every HDB block on this device' : (note?.text ?? '')}</p>
  {/if}
{/snippet}

{#snippet results()}{@render list(true)}{/snippet}

<div class="search" class:up={above} class:open>
  <div class="field glass" class:busy={busy || !!finding}>
    <svg class="glyph" width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
      <circle cx="7.8" cy="7.8" r="5.3" />
      <path d="m11.8 11.8 4 4" />
    </svg>
    <input
      bind:this={input}
      bind:value={query}
      oninput={changed}
      onpaste={pasted}
      onkeydown={key}
      onfocus={() => (focused = true)}
      onblur={() => (focused = false)}
      type="search"
      inputmode="search"
      enterkeyhint="search"
      autocomplete="off"
      autocapitalize="characters"
      spellcheck="false"
      placeholder={listing && place?.kind === 'none' ? 'Block and street from the listing' : 'Block, postal code or listing'}
      aria-label="Block and street, postal code, or a listing's link or text, for example 440A Clementi Ave 3"
      role="combobox"
      aria-expanded={open}
      aria-controls="{uid}-list"
      aria-autocomplete="list"
      aria-activedescendant={open && active >= 0 ? `${uid}-${active}` : undefined}
      aria-describedby="{uid}-note"
    />
    {#if query || listing}
      <button class="clear" onclick={clear} aria-label={listing ? 'Clear the listing' : 'Clear'}>
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="m4.5 4.5 7 7m0-7-7 7" /></svg>
      </button>
    {/if}
    <span class="progress" aria-hidden="true"></span>
  </div>

  {#if listing}
    <Understood {listing} {textual} {place} {whole} {typed} up={above} {finding} {results} bind:facts onpick={take} />
  {:else}
    {@render list(false)}
  {/if}

  <p class="note" class:empty={!note || (listing && typed)} id="{uid}-note" aria-live="polite" data-tone={note?.tone}>
    {#if note && !(listing && typed)}
      {#key note.text}<span class="say">{note.text}</span>{/key}
    {/if}
  </p>
  <!-- What a screen reader hears when blocks are found: how many, and how to choose one. The list itself says it to the eye. -->
  <p class="visually-hidden" aria-live="polite">{found}</p>
</div>

<style>
  .search {
    position: relative;
    width: 100%;
    max-width: 460px;
  }

  /* ── The field ── */
  .field {
    position: relative;
    display: flex;
    align-items: center;
    height: 54px;
    padding: 0 6px 0 18px;
    border-radius: 999px;
    overflow: hidden;
    transition:
      box-shadow 240ms var(--ease-out),
      border-color 240ms;
  }
  .field:focus-within {
    border-color: rgb(var(--ink-rgb) / 0.42);
    box-shadow:
      0 0 0 4px rgb(var(--ink-rgb) / 0.06),
      0 14px 34px -20px rgb(0 0 0 / var(--shade));
  }
  .glyph {
    flex: none;
    margin-right: 10px;
    color: var(--ink-2);
  }
  .glyph circle,
  .glyph path,
  .clear path {
    fill: none;
    stroke: currentColor;
    stroke-width: 1.7;
    stroke-linecap: round;
  }
  input {
    flex: 1;
    min-width: 0;
    height: 100%;
    margin: 0;
    padding: 0;
    border: 0;
    background: none;
    outline: none;
    color: var(--ink);
    font: 500 16px/1 var(--font-ui);
    letter-spacing: -0.005em;
    /* Typing is the one place the page lets text be selected. */
    user-select: text;
    -webkit-user-select: text;
  }
  input::placeholder {
    color: var(--ink-2);
    font-weight: 400;
  }
  input::-webkit-search-cancel-button,
  input::-webkit-search-decoration {
    -webkit-appearance: none;
    appearance: none;
  }
  .clear {
    flex: none;
    width: 44px;
    height: 44px;
    border-radius: 50%;
    display: grid;
    place-items: center;
    color: var(--ink-2);
    animation: fade-in 160ms var(--ease-out) both;
  }
  @media (hover: hover) {
    .clear:hover {
      color: var(--ink);
      background: rgb(var(--ink-rgb) / 0.06);
    }
  }

  /* A thin line runs along the bottom of the field while the search or the block index is at work. */
  .progress {
    position: absolute;
    left: 22px;
    right: 22px;
    bottom: 0;
    height: 1.5px;
    overflow: hidden;
    opacity: 0;
    transition: opacity 200ms;
  }
  .progress::after {
    content: '';
    position: absolute;
    inset: 0;
    width: 36%;
    border-radius: 2px;
    background: var(--ink-2);
    animation: run 1100ms var(--ease-move) infinite;
  }
  .busy .progress {
    opacity: 1;
  }
  @keyframes run {
    from {
      transform: translateX(-100%);
    }
    to {
      transform: translateX(280%);
    }
  }
  /* With less motion asked for, the line stands still the width of the field: still at work, not running. */
  @media (prefers-reduced-motion: reduce) {
    .progress::after {
      animation: none;
      width: 100%;
      opacity: 0.5;
    }
  }

  /* ── The blocks ── */
  .list {
    position: absolute;
    left: 0;
    right: 0;
    top: calc(100% + 8px);
    z-index: 2;
    /* Six rows of 48 px and the line that says more match, with the padding: 335 px. 52vh keeps all of it on a 700 px screen. */
    max-height: min(340px, 52vh);
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: 6px;
    border-radius: 22px;
    /* Nearly paper: it is read row by row over whatever is behind it. */
    background: rgb(var(--surface-rgb) / 0.95);
    animation: list-in 300ms var(--ease-out) both;
    transition: opacity 200ms;
  }
  .list[hidden] {
    display: none;
  }
  .up .list:not(.inpanel) {
    top: auto;
    bottom: calc(100% + 8px);
    display: flex;
    flex-direction: column-reverse;
  }
  .up .list[hidden] {
    display: none;
  }
  /* Inside the panel of a pasted listing, the list is part of it, in reading order. */
  .list.inpanel {
    position: static;
    max-height: none;
    margin: 0 -10px;
    padding: 0;
    animation: none;
  }
  .list.stale {
    opacity: 0.6;
  }
  @keyframes list-in {
    from {
      opacity: 0;
      transform: translateY(-6px) scale(0.985);
    }
  }
  .up .list {
    transform-origin: 50% 100%;
  }
  li[role='option'] {
    display: grid;
    grid-template-columns: auto 1fr auto;
    align-items: baseline;
    column-gap: 10px;
    min-height: 48px;
    padding: 13px 14px 10px;
    border-radius: 16px;
    cursor: pointer;
    animation: rise-in 360ms var(--ease-out) both;
    animation-delay: calc(var(--i) * 32ms);
    transition: background-color 140ms;
  }
  li.on {
    background: rgb(var(--ink-rgb) / 0.07);
  }
  .blk {
    font: 700 22px/0.9 var(--font-mark);
    letter-spacing: 0.005em;
    text-transform: uppercase;
    white-space: nowrap;
  }
  .road {
    min-width: 0;
    font-size: 14.5px;
    font-weight: 500;
    letter-spacing: -0.005em;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .postal {
    font-size: 12px;
    color: var(--ink-2);
  }
  .more {
    padding: 10px 14px 8px;
    font-size: 12px;
    color: var(--ink-2);
  }
  .wait {
    font-size: 13px;
    line-height: 1.4;
    color: var(--ink-2);
  }

  /* ── What happened ── */
  .note {
    min-height: 0;
    margin-top: 8px;
    padding: 0 18px;
    font-size: 13px;
    line-height: 1.38;
    color: var(--ink-2);
    text-wrap: pretty;
  }
  .note.empty {
    margin: 0;
  }
  .note[data-tone='warn'] {
    color: var(--ink);
  }
  .say {
    display: block;
    animation: fade-in 260ms var(--ease-out) both;
  }
</style>
