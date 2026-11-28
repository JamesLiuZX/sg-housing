<script lang="ts">
  import { tick } from 'svelte';
  import { flip } from 'svelte/animate';
  import { fade, slide } from 'svelte/transition';
  import { readPrice } from '../../arrive/paste';
  import { RESALE_SOURCE } from '../../data';
  import type { Viewer } from '../../engine/Viewer';
  import { savedLease, shortlist, type AfternoonSun, type Saved } from '../../shortlist.svelte';
  import { dayWords } from '../format';
  import { ms } from '../motion';
  import { dollars, monthYear, roadName, storeyRange, storeyTag, typeWords } from '../place';
  import { leaseEndWords, yearsMonths } from '../sales';
  import { coverOf } from '../../sg/buying';
  import type { Session } from '../session.svelte';
  import Source from '../Source.svelte';
  import { duration, monthRanges } from '../sunText';

  /**
   * Shortlist. The flats a person has saved, set side by side the way a
   * family does at the dinner table: which costs least, which is biggest,
   * what the block's last sale of that type went for, how much lease is left,
   * and which gets the afternoon sun.
   *
   * A phone has no room for a wide table, so the table is read one column at
   * a time: pick a fact and every flat is drawn against the others as a bar,
   * in order, with the list below falling into the same order. Each flat's
   * own facts sit in the same places in every row, so the eye can run down
   * them. A row opens its flat; each can be taken off the list.
   *
   * Shown inside the shared Sheet by Sheets.svelte, which supplies the title
   * and the way to close. This file is the whole of the sheet's content.
   */
  let { session }: { session: Session; viewer: Viewer | null } = $props();

  type By = 'asking' | 'size' | 'sale' | 'lease' | 'sun';
  const FACTS: { key: By; label: string; order: string; low: boolean }[] = [
    { key: 'asking', label: 'Asking', order: 'Lowest asking price first', low: true },
    { key: 'size', label: 'Size', order: 'Largest first', low: false },
    { key: 'sale', label: 'Last sale', order: 'Lowest last sale of the type first', low: true },
    { key: 'lease', label: 'Lease', order: 'Most lease left first', low: false },
    { key: 'sun', label: 'Sun', order: 'Least afternoon sun in the living room first', low: true }
  ];
  /**
   * The fact the comparison opens on: the first that at least two flats have a figure for, so the first view compares
   * something. An asking price is known only from a pasted listing or typed here, so it is often missing.
   */
  let by = $state<By>(FACTS.find((f) => shortlist.list.filter((s) => valueOf(s, f.key) !== null).length >= 2)?.key ?? 'size');
  const fact = $derived(FACTS.find((f) => f.key === by)!);

  /** The figure a fact is compared on; null when the flat has none. */
  function valueOf(s: Saved, key: By): number | null {
    switch (key) {
      case 'asking':
        return s.asking;
      case 'size':
        return s.area;
      case 'sale':
        return s.lastSale?.price ?? null;
      case 'lease':
        return savedLease(s)?.left ?? null;
      case 'sun':
        return s.sun ? (s.sun.months.length ? s.sun.most : 0) : null;
    }
  }

  function words(s: Saved, key: By): string {
    const v = valueOf(s, key);
    if (v === null) return key === 'asking' ? 'Not given' : key === 'sun' ? 'Not yet' : 'No record';
    switch (key) {
      case 'asking':
      case 'sale':
        return dollars(v);
      case 'size':
        return `${v} m²`;
      case 'lease':
        // Months left, from the Sales sheet's count; whole years on the bar, the months in the flat's row.
        return `${Math.floor(v / 12)} years`;
      case 'sun':
        return v ? duration(v) : 'None';
    }
  }

  const list = $derived(shortlist.list);
  /**
   * Saved flats whose row could not be drawn: a damaged record. Each row stands in a boundary of its own, so one that
   * fails leaves the sheet, and is left out of both lists, instead of taking the others with it.
   */
  let unshown = $state<string[]>([]);
  function leaveOut(key: string): void {
    if (!unshown.includes(key)) unshown.push(key);
  }
  const shown = $derived(list.filter((s) => !unshown.includes(s.key)));
  /** In the chosen fact's order; flats without the figure last, in the order they were saved. */
  const ranked = $derived(
    [...shown].sort((a, b) => {
      const x = valueOf(a, by);
      const y = valueOf(b, by);
      if (x === null || y === null) return x === null ? (y === null ? 0 : 1) : -1;
      return fact.low ? x - y : y - x;
    })
  );
  const most = $derived(Math.max(1, ...shown.map((s) => valueOf(s, by) ?? 0)));

  // ── Words for one flat ──

  function name(s: Saved): string {
    return s.place ? `Blk ${s.place.blk}` : `Typical ${typeWords(s.flatType)}`;
  }
  function short(s: Saved): string {
    return s.place ? s.place.blk : 'Typical';
  }

  /** "Apr to Aug", "all year", from month numbers. */
  function months(m: number[]): string {
    return monthRanges(m).replace(/\b(January|February|March|April|June|July|August|September|October|November|December)\b/g, (w) => w.slice(0, 3));
  }

  function sunWords(sun: AfternoonSun | null): string {
    if (!sun) return 'Worked out when you next open it';
    if (!sun.months.length) return 'None at any time of year';
    const alone = sun.placed ? '' : ', not counting other blocks';
    const estimated = sun.guess ? '; a neighbour’s height is estimated' : '';
    return `${months(sun.months)}, up to ${duration(sun.most)} a day${alone}${estimated}`;
  }

  /** What the living room looks at from the saved storey (sg/outlook.ts), as the walk pin says it. */
  function viewWords(s: Saved): string {
    if (s.view === undefined) return 'Worked out when you next open it';
    if (!s.view) return s.place ? 'Not known' : 'No block';
    return `${s.view.line}${s.view.guess ? '; a neighbour’s height is estimated' : ''}`;
  }

  function saleWords(s: Saved): string | null {
    const sale = s.lastSale;
    if (!sale) return null;
    const g = storeyRange(sale.storeys);
    return `${monthYear(sale.month)} · ${g ? `${storeyTag(g[0])} to ${storeyTag(g[1])}` : sale.storeys.toLowerCase()}`;
  }

  const saved = (t: number) => dayWords(t, { year: false });
  const readOn = (t: number) => dayWords(t);

  // ── Doing ──

  function open(s: Saved): void {
    session.sheet = null;
    shortlist.open(s);
  }

  let pricing = $state<string | null>(null);
  let draft = $state('');
  let wrong = $state(false);

  function price(s: Saved): void {
    pricing = s.key;
    draft = s.asking ? s.asking.toLocaleString('en-SG') : '';
    wrong = false;
  }
  /** After the price is set or left by keyboard, focus goes back to the price's button, which takes the field's place. */
  function back(key: string | null): void {
    if (key) void tick().then(() => document.querySelector<HTMLElement>(`[data-price="${CSS.escape(key)}"]`)?.focus());
  }
  function priced(e?: KeyboardEvent): void {
    if (e && e.key === 'Escape') {
      e.stopPropagation();
      back(pricing);
      pricing = null;
      return;
    }
    if (e && e.key !== 'Enter') return;
    e?.preventDefault();
    const key = pricing;
    if (!key) return;
    const text = draft.trim();
    const n = text ? readPrice(/[a-z$]/i.test(text) ? text : `S$${text}`) : null;
    if (text && n === null) {
      if (e) wrong = true;
      else pricing = null;
      return;
    }
    shortlist.setAsking(key, n);
    pricing = null;
    if (e) back(key);
  }
  function focus(node: HTMLInputElement): void {
    node.focus();
    node.select();
  }
</script>

{#if !list.length}
  <div class="empty" in:fade={{ duration: ms(200) }}>
    <p class="lead">Nothing saved yet.</p>
    <p class="say">
      Inside a flat, the
      <svg width="14" height="14" viewBox="0 0 18 18" aria-hidden="true"><path d="M4.5 2.5h9v13L9 12l-4.5 3.5v-13Z" /></svg>
      at the top saves it here, to set beside the others you look at. The list stays on this device.
    </p>
  </div>
{:else}
  <!-- One column of the table at a time. -->
  <div class="by" role="group" aria-label="Compare by">
    {#each FACTS as f (f.key)}
      <button class="pill" class:on={by === f.key} aria-pressed={by === f.key} onclick={() => (by = f.key)}>{f.label}</button>
    {/each}
  </div>
  <p class="order">{fact.order}</p>
  <ol class="bars" aria-label="{fact.label}, {fact.order.toLowerCase()}">
    {#each ranked as s (s.key)}
      <li animate:flip={{ duration: ms(420) }}>
        <svelte:boundary onerror={() => leaveOut(s.key)}>
          {@const v = valueOf(s, by)}
          <span class="who"><span class="b">{short(s)}</span>{#if s.storey}<span class="num">{storeyTag(s.storey)}</span>{/if}</span>
          <span class="track" aria-hidden="true"><span class="fill" class:sun={by === 'sun'} style:--w={v === null ? 0 : v / most}></span></span>
          <span class="val num" class:none={v === null}>{words(s, by)}</span>
          {#snippet failed()}{/snippet}
        </svelte:boundary>
      </li>
    {/each}
  </ol>
  {#if by === 'size' || by === 'sale' || by === 'lease'}
    <Source by="HDB" via="data.gov.sg" href={RESALE_SOURCE.url} asOf="read on the date under each flat" />
  {:else if by === 'sun'}
    <p class="aside">
      Worked out by Blk from the sun’s path and the typical layout on that side and storey, with the HDB blocks round it and the corridor above any window on the
      common corridor.
    </p>
  {:else}
    <p class="aside">As you gave them, from the listing or typed here.</p>
  {/if}

  <!-- Each flat, its facts in the same places in every row. A row that cannot be drawn renders nothing, and leaves. -->
  <ul class="flats">
    {#each ranked as s (s.key)}
      <li class="flat" animate:flip={{ duration: ms(420) }} out:slide={{ duration: ms(260) }}>
        <svelte:boundary onerror={() => leaveOut(s.key)}>
          <div class="head">
            <button class="open" onclick={() => open(s)} aria-label="Open {name(s)}{s.storey ? `, storey ${s.storey}` : ''}">
              <span class="blk">{name(s)}{#if s.storey}<span class="num storey">{storeyTag(s.storey)}</span>{/if}</span>
              <span class="where"
                >{#if s.place}{roadName(s.place.road)}{' · '}{/if}{typeWords(s.flatType)}{#if s.model}{' '}{s.model}{/if}{' · '}<span class="num">{s.area}</span>&nbsp;m²{#if !s.recorded}{' typical'}{/if}</span
              >
              <svg class="go" width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="M3 9h12M10 4l5 5-5 5" /></svg>
            </button>
            <button class="drop" onclick={() => shortlist.remove(s.key)} aria-label="Take {name(s)}{s.storey ? ` ${storeyTag(s.storey)}` : ''} off the shortlist">
              <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="m4.5 4.5 7 7m0-7-7 7" /></svg>
            </button>
          </div>
          <dl class="facts">
            <div>
              <dt>Asking</dt>
              <dd>
                {#if pricing === s.key}
                  <input
                    class="num"
                    class:wrong
                    use:focus
                    bind:value={draft}
                    onkeydown={priced}
                    onblur={() => priced()}
                    oninput={() => (wrong = false)}
                    enterkeyhint="done"
                    autocomplete="off"
                    aria-label="Asking price for {name(s)}"
                    placeholder="828,000"
                  />
                {:else}
                  <button class="price" data-price={s.key} onclick={() => price(s)} aria-label="Asking price for {name(s)}: {s.asking ? dollars(s.asking) : 'not given'}. Change">
                    {#if s.asking}<span class="num">{dollars(s.asking)}</span>{:else}<span class="none">Add</span>{/if}
                  </button>
                {/if}
              </dd>
            </div>
            <div>
              <dt>Last {typeWords(s.flatType)} sale</dt>
              <dd>
                {#if s.lastSale}<span class="num">{dollars(s.lastSale.price)}</span><span class="sub">{saleWords(s)}</span>{:else}<span class="none">{s.place ? 'None since 2017' : 'No block'}</span>{/if}
              </dd>
            </div>
            <div>
              <dt>Lease</dt>
              <dd>
                {#if s.leaseStart}{@const lease = savedLease(s)!}<span class="num">{yearsMonths(lease.left)}</span> left<span class="sub"
                    >ends {leaseEndWords(lease)}{#if session.buyerAge}{@const cover = coverOf(lease.left, session.buyerAge, !!lease.end)}; a buyer of {cover.age} to about {cover.toAge}{/if}</span
                  >
                {:else if s.completed}<span class="none">Not on record</span><span class="sub">completed {s.completed}</span>
                {:else}<span class="none">{s.place ? 'Not on record' : 'No block'}</span>{/if}
              </dd>
            </div>
            <div>
              <dt>Living room faces</dt>
              <dd>{s.facing.point}<span class="sub num">{s.facing.deg}°</span></dd>
            </div>
            <div class="wide">
              <dt>Living room view</dt>
              <dd class:none={!s.view}>{viewWords(s)}</dd>
            </div>
            <div class="wide">
              <dt>Living room, afternoon sun</dt>
              <dd class:none={!s.sun}>{sunWords(s.sun)}</dd>
            </div>
          </dl>
          <p class="when">Saved {saved(s.savedAt)}{#if s.place}{' · '}records read {readOn(s.seenAt)}{/if}{#if s.mirrored}{' · '}mirrored layout{/if}</p>
          {#snippet failed()}{/snippet}
        </svelte:boundary>
      </li>
    {/each}
  </ul>
  <p class="foot">
    Kept on this device only. Records are as Blk read them when you last looked at each flat; open one to bring it up to date. Lease left is counted as in Sales: from the lease HDB recorded as left at the block’s latest sale.
  </p>
{/if}

<style>
  /* ── Nothing yet ── */
  .empty {
    padding: 4px 0 12px;
  }
  .lead {
    font-size: 17px;
    font-weight: 600;
    letter-spacing: -0.01em;
  }
  .say {
    margin-top: 6px;
    max-width: 40ch;
    font-size: 14px;
    line-height: 1.45;
    color: var(--ink-2);
  }
  .say svg {
    vertical-align: -2px;
    fill: none;
    stroke: var(--ink);
    stroke-width: 1.6;
    stroke-linejoin: round;
  }

  /* ── One column at a time ── */
  .by {
    display: flex;
    gap: 6px;
    overflow-x: auto;
    scrollbar-width: none;
    margin: 0 -2px;
    padding: 2px;
  }
  .by::-webkit-scrollbar {
    display: none;
  }
  /* The pills every sheet chooses with (Sales' flat types, View's rooms): 44 px, a hairline ring, ink when chosen. */
  .pill {
    flex: none;
    height: 44px;
    padding: 0 14px;
    border-radius: 999px;
    font: 600 13px/1 var(--font-ui);
    color: var(--ink-2);
    box-shadow: inset 0 0 0 1px var(--line);
    transition:
      background-color 220ms,
      color 220ms,
      transform 200ms var(--ease-out);
  }
  .pill:active {
    transform: scale(0.96);
  }
  .pill.on {
    background: var(--ink);
    color: var(--surface);
    box-shadow: none;
  }
  .order {
    margin-top: 10px;
    font-size: 12px;
    color: var(--ink-2);
  }
  .bars {
    margin: 6px 0 0;
    padding: 0;
    list-style: none;
  }
  .bars li {
    display: grid;
    grid-template-columns: 84px minmax(0, 1fr) 92px;
    align-items: center;
    column-gap: 10px;
    min-height: 34px;
  }
  .who {
    display: flex;
    align-items: baseline;
    gap: 5px;
    min-width: 0;
    white-space: nowrap;
  }
  .who .b {
    font: 700 19px/1 var(--font-mark);
    letter-spacing: 0.01em;
    text-transform: uppercase;
  }
  .who .num {
    font-size: 11.5px;
    color: var(--ink-2);
  }
  .track {
    position: relative;
    height: 8px;
    border-radius: 4px;
    background: var(--line-soft);
    overflow: hidden;
  }
  .fill {
    position: absolute;
    inset: 0 auto 0 0;
    width: calc(var(--w) * 100%);
    border-radius: 4px;
    background: var(--ink);
    transition:
      width 520ms var(--spring-snappy),
      background-color 240ms;
  }
  .fill.sun {
    background: var(--sun);
  }
  .val {
    text-align: right;
    font-size: 13.5px;
    white-space: nowrap;
  }
  .val.none {
    color: var(--ink-2);
    font-family: var(--font-ui);
    font-size: 12.5px;
  }
  .aside {
    margin-top: 6px;
    font-size: 11.5px;
    line-height: 1.45;
    color: var(--ink-2);
  }

  /* ── Each flat ── */
  .flats {
    margin: 18px 0 0;
    padding: 0;
    list-style: none;
    border-top: 0.5px solid var(--line);
  }
  .flat {
    padding: 4px 0 14px;
    border-bottom: 0.5px solid var(--line-soft);
  }
  .head {
    display: flex;
    align-items: flex-start;
    gap: 4px;
  }
  .open {
    flex: 1;
    min-width: 0;
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    column-gap: 10px;
    padding: 10px 8px 8px 0;
    border-radius: 12px;
    text-align: left;
  }
  .blk {
    font: 700 26px/0.95 var(--font-mark);
    letter-spacing: 0.005em;
    text-transform: uppercase;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .storey {
    margin-left: 8px;
    font-size: 14px;
    font-weight: 500;
    letter-spacing: -0.01em;
    text-transform: none;
    color: var(--ink-2);
  }
  .where {
    grid-column: 1;
    margin-top: 4px;
    font-size: 13.5px;
    font-weight: 500;
    color: var(--ink);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .where .num {
    font-size: 12.5px;
  }
  .go {
    grid-column: 2;
    grid-row: 1 / span 2;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.7;
    stroke-linecap: round;
    stroke-linejoin: round;
    transition: transform 260ms var(--spring-snappy);
  }
  @media (hover: hover) {
    .open:hover .go {
      transform: translateX(3px);
    }
  }
  .drop {
    flex: none;
    display: grid;
    place-items: center;
    width: 44px;
    height: 44px;
    margin: 6px -10px 0 0;
    border-radius: 50%;
    color: var(--ink-2);
  }
  .drop path {
    fill: none;
    stroke: currentColor;
    stroke-width: 1.7;
    stroke-linecap: round;
  }
  @media (hover: hover) {
    .drop:hover {
      color: var(--ink);
      background: rgb(var(--ink-rgb) / 0.06);
    }
  }

  .facts {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px 14px;
    margin: 6px 0 0;
  }
  .facts .wide {
    grid-column: 1 / -1;
  }
  dt {
    font: var(--sheet-label);
    letter-spacing: var(--sheet-label-track);
    text-transform: uppercase;
    color: var(--ink-2);
  }
  dd {
    margin: 3px 0 0;
    font-size: 14px;
    line-height: 1.35;
  }
  dd .num {
    font-size: 14px;
  }
  .sub {
    display: block;
    font-size: 12px;
    color: var(--ink-2);
  }
  .sub.num {
    font-size: 11.5px;
  }
  .none,
  dd.none {
    color: var(--ink-2);
  }
  .price {
    min-height: 32px;
    margin: -6px 0;
    padding: 6px 0;
    text-align: left;
  }
  .price .none {
    text-decoration: underline;
    text-decoration-color: var(--ink-3);
    text-underline-offset: 3px;
  }
  .facts input {
    width: 100%;
    max-width: 150px;
    height: 34px;
    margin: -4px 0 -2px;
    padding: 0 10px;
    border: 0.5px solid var(--line);
    border-radius: 9px;
    background: var(--surface);
    color: var(--ink);
    font-size: 15px;
    outline: none;
    user-select: text;
    -webkit-user-select: text;
  }
  .facts input:focus {
    border-color: rgb(var(--ink-rgb) / 0.5);
    box-shadow: 0 0 0 3px rgb(var(--ink-rgb) / 0.06);
  }
  .facts input.wrong {
    border-color: var(--no);
  }
  .when {
    margin-top: 10px;
    font-size: 11.5px;
    color: var(--ink-2);
  }
  .foot {
    margin-top: 14px;
    font-size: 11.5px;
    line-height: 1.45;
    color: var(--ink-2);
  }
</style>
