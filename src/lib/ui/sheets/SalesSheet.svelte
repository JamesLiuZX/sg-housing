<script lang="ts">
  import { RESALE_SOURCE, type Resale } from '../../data';
  import type { Viewer } from '../../engine/Viewer';
  import { monthYear, roadName, sqmText, storeyRange, storeyTag, typeWords } from '../place';
  import {
    askingSentence,
    axisMoney,
    dollars,
    lastMonths,
    leaseMonths,
    leaseOf,
    monthIndex,
    monthLong,
    niceTicks,
    onStorey,
    parsePrice,
    perSqm,
    rangeWords,
    spread,
    thisMonth,
    typeSales,
    yearsMonths
  } from '../sales';
  import { askAgain, troubleWords } from '../records';
  import type { Session } from '../session.svelte';
  import Source from '../Source.svelte';

  /**
   * Sales in this block: the block's resale record for one flat type, so a
   * buyer can hold a listing against it. The last 24 months in three figures;
   * every sale since HDB's published record begins (January 2017) on a
   * drawing of price against time, the chosen storeys' in the sun's orange as
   * they are on the block; the asking price, if given, set against them in one
   * sentence; every sale in a list; and the lease, with HDB's and CPF's own
   * pages on what it means for a loan and for CPF. Facts and sources only: no
   * valuation, no advice.
   */
  let { session }: { session: Session; viewer: Viewer | null } = $props();

  /** HDB's and CPF's own pages on what the lease left means. */
  const HDB_LOAN = 'https://www.hdb.gov.sg/buying-a-flat/flat-grant-and-loan-eligibility/housing-loan/housing-loan-from-hdb';
  const CPF_LEASE = 'https://www.cpf.gov.sg/service/article/how-much-cpf-savings-can-i-use-to-buy-a-property-if-its-lease-does-not-cover-the-youngest-buyer-to-age-95';
  /** HDB's published resale record begins here. */
  const FIRST = '2017-01';
  /** Sales listed before "every sale". */
  const SHOWN = 10;
  const NOW = thisMonth();

  const result = $derived(session.place?.resales ?? null);
  const resales = $derived(session.resales);
  const hit = $derived(session.place?.hit ?? null);
  const all = $derived(typeSales(resales, null));

  // The sheet's own choice of type, which starts at the one chosen on the block and changes nothing there.
  let picked = $state<string | null>(null);
  const types = $derived(session.options.map((o) => ({ type: o.flatType, n: typeSales(resales, o.flatType).length })));
  const flatType = $derived(picked ?? session.option?.flatType ?? types[0]?.type ?? null);
  const kind = $derived(flatType ? typeWords(flatType) : 'flat');
  const sales = $derived(typeSales(resales, flatType));
  /** The flat's size for comparing like with like: the chosen type's usual area in the block, as the block stage chose it; else the sale's own most common. */
  const area = $derived(flatType && flatType === session.option?.flatType ? (session.option?.areaSqm ?? null) : null);

  const storey = $derived(session.storey);
  /** The published range of storeys the chosen storey is in: from the record where a sale was on it, else HDB's threes. */
  const band = $derived.by((): [number, number] => {
    const g = storeyRange(all.find((s) => onStorey(s, storey))?.storeyRange ?? '');
    if (g) return g;
    const a = Math.floor((storey - 1) / 3) * 3 + 1;
    return [a, a + 2];
  });
  const bandWords = $derived(`${storeyTag(band[0])} to ${storeyTag(band[1])}`);
  const here = (s: Resale) => onStorey(s, storey);

  const recent = $derived(spread(lastMonths(sales, 24, NOW)));
  const lease = $derived(leaseOf(resales, NOW));
  const read = $derived(result?.status === 'ok' ? new Date(result.fetchedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '');

  let showAll = $state(false);
  const listed = $derived(showAll ? sales : sales.slice(0, SHOWN));

  // ── The drawing ──
  let width = $state(0);
  const H = 156;
  const LEFT = 46;
  const RIGHT = 10;
  const TOP = 20;
  const BOTTOM = 22;
  const i0 = monthIndex(FIRST);
  const i1 = monthIndex(NOW);
  const ticks = $derived.by(() => {
    if (!sales.length) return [];
    const p = sales.map((s) => s.price);
    return niceTicks(Math.min(...p), Math.max(...p), 3);
  });
  const tickWords = $derived(axisMoney(ticks));
  const xOf = (i: number) => LEFT + ((i - i0) / Math.max(1, i1 - i0)) * Math.max(1, width - LEFT - RIGHT);
  const yOf = (p: number) => {
    const lo = ticks[0] ?? 0;
    const hi = ticks[ticks.length - 1] ?? 1;
    return TOP + (1 - (p - lo) / Math.max(1, hi - lo)) * (H - TOP - BOTTOM);
  };
  const years = $derived.by(() => {
    const step = width < 420 ? 3 : 2;
    const out: number[] = [];
    for (let y = Number(FIRST.slice(0, 4)); y <= NOW.year; y += step) out.push(y);
    return out;
  });
  /** Where the last 24 months begin, on the drawing. */
  const since24 = $derived(xOf(i1 - 23));
  const summary = $derived.by(() => {
    if (!sales.length) return '';
    const p = sales.map((s) => s.price);
    const latest = sales[0];
    const onBand = sales.filter(here).length;
    return (
      `${sales.length} ${kind} ${sales.length === 1 ? 'resale' : 'resales'} from ${monthLong(sales[sales.length - 1].month)} to ${monthLong(latest.month)}, ` +
      `between ${dollars(Math.min(...p))} and ${dollars(Math.max(...p))}; the latest ${dollars(latest.price)} in ${monthLong(latest.month)}. ` +
      `${onBand} on storeys ${band[0]} to ${band[1]}.`
    );
  });

  /** The sale under the pointer or the last tap, read out under the drawing. */
  let hot = $state<Resale | null>(null);
  function point(e: PointerEvent): void {
    if (e.type === 'pointermove' && e.pointerType !== 'mouse') return;
    const box = (e.currentTarget as SVGElement).getBoundingClientRect();
    const px = e.clientX - box.left;
    const py = e.clientY - box.top;
    let best: Resale | null = null;
    // Nearest within 24 px of the finger: a dot is 8 px, a target needs more.
    let reach = 24 * 24;
    for (const s of sales) {
      const d = (xOf(monthIndex(s.month)) - px) ** 2 + (yOf(s.price) - py) ** 2;
      if (d < reach) [best, reach] = [s, d];
    }
    hot = best;
  }

  // ── The asking price ──
  const grouped = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  // svelte-ignore state_referenced_locally
  let askText = $state(session.asking ? grouped(session.asking) : '');
  const askOk = $derived(!askText.trim() || parsePrice(askText) !== null);
  function typed(e: Event & { currentTarget: HTMLInputElement }): void {
    askText = e.currentTarget.value;
    session.asking = askText.trim() ? parsePrice(askText) : null;
  }
  function settle(): void {
    const n = parsePrice(askText);
    if (n) askText = grouped(n);
  }

  // ── When the record did not load ──
  let retrying = $state(false);
  /** Asks again for what failed (this record, and the block's own if it failed too), keeping the flat chosen. */
  async function retry(): Promise<void> {
    const p = session.place;
    if (!p || retrying) return;
    retrying = true;
    const again = await askAgain(p);
    retrying = false;
    session.refresh(again);
  }
</script>

<div class="sales">
  {#if hit}
    <p class="where">Blk {hit.blk} {roadName(hit.road)}</p>
  {/if}

  {#if !result || result.status === 'unavailable' || result.status === 'aborted'}
    <p class="said">HDB's resale record for this block did not load: {troubleWords(result)}.</p>
    <button class="again" onclick={retry} disabled={retrying}>{retrying ? 'Asking data.gov.sg' : 'Try again'}</button>
  {:else if result.status === 'not-found'}
    <p class="said">HDB's resale record has no block at this address.</p>
  {:else}
    {#if types.length > 1}
      <div class="types" role="radiogroup" aria-label="Flat type">
        {#each types as t (t.type)}
          {@const on = t.type === flatType}
          <button role="radio" aria-checked={on} class:on onclick={() => ((picked = t.type), (hot = null), (showAll = false))}>
            {typeWords(t.type)}<span class="n num">{t.n}</span>
          </button>
        {/each}
      </div>
    {/if}

    {#if !sales.length}
      <p class="said">
        No {kind} flat in this block has been resold since January 2017, when HDB's published record begins.
        {#if all.length}Its {all.length} {all.length === 1 ? 'resale' : 'resales'} since then {all.length === 1 ? 'was' : 'were'} of other types.{/if}
      </p>
      <Source by="HDB" via="data.gov.sg" href={RESALE_SOURCE.url} asOf="read {read}" />
    {:else}
      <!-- The last two years in three figures. -->
      <section class="spread" aria-label="Last 24 months">
        <h3>Last 24 months</h3>
        {#if recent}
          <p class="range num">
            {#if recent.low === recent.high}{dollars(recent.low)}{:else}{dollars(recent.low)}<span class="to" aria-label="to"> – </span>{dollars(recent.high)}{/if}
          </p>
          <p class="sub">
            {#if recent.count > 1}Median <span class="num">{dollars(recent.median)}</span>{' · '}{/if}{`${recent.count} ${kind} ${recent.count === 1 ? 'resale' : 'resales'}`}
          </p>
        {:else}
          <p class="sub">No {kind} resale in the last 24 months. The latest was in {monthLong(sales[0].month)}, at <span class="num">{dollars(sales[0].price)}</span>.</p>
        {/if}
        <Source by="HDB" via="data.gov.sg" href={RESALE_SOURCE.url} asOf="read {read}" />
      </section>

      <!-- Price against time, every sale of the type since the record begins. -->
      <figure class="chart" bind:clientWidth={width}>
        {#if width > 0}
          <svg width={width} height={H} viewBox="0 0 {width} {H}" role="img" aria-label={summary} onpointermove={point} onpointerdown={point} onpointerleave={(e) => e.pointerType === 'mouse' && (hot = null)}>
            <rect class="last" x={since24} y={TOP - 14} width={Math.max(0, xOf(i1) + RIGHT - since24)} height={H - BOTTOM - TOP + 14} />
            <text class="last-k" x={xOf(i1) + RIGHT - 4} y={TOP - 4} text-anchor="end">24 months</text>
            {#each ticks as t, i (t)}
              <line class="grid" x1={LEFT} x2={width - RIGHT} y1={yOf(t)} y2={yOf(t)} />
              <text class="tick" x={LEFT - 8} y={yOf(t) + 3.5} text-anchor="end">{tickWords[i]}</text>
            {/each}
            {#each years as y, k (y)}
              {@const x = xOf(y * 12)}
              <text class="tick" {x} y={H - 6} text-anchor={k === 0 ? 'start' : 'middle'}>{y}</text>
            {/each}
            {#each sales as s, i (i)}
              {#if !here(s)}<circle class="dot" cx={xOf(monthIndex(s.month))} cy={yOf(s.price)} r="4" />{/if}
            {/each}
            {#each sales as s, i (i)}
              {#if here(s)}<circle class="dot here" cx={xOf(monthIndex(s.month))} cy={yOf(s.price)} r="4.5" />{/if}
            {/each}
            {#if hot}
              <circle class="hot" cx={xOf(monthIndex(hot.month))} cy={yOf(hot.price)} r="7" />
            {/if}
          </svg>
        {/if}
        <figcaption class="key" aria-live="polite">
          {#if hot}
            <span class="num strong">{dollars(hot.price)}</span>
            <span>{monthYear(hot.month)} · {rangeWords(hot)} · {sqmText(hot.floorArea)}</span>
          {:else}
            <span class="k"><span class="sw here" aria-hidden="true"></span>On {bandWords}</span>
            <span class="k"><span class="sw" aria-hidden="true"></span>Other storeys</span>
          {/if}
        </figcaption>
      </figure>

      <!-- The asking price, against the record, in one sentence. -->
      <section class="ask">
        <label class="field" class:bad={!askOk}>
          <span class="lab">Asking price</span>
          <span class="box">
            <span class="cur" aria-hidden="true">S$</span>
            <input
              type="text"
              inputmode="decimal"
              autocomplete="off"
              spellcheck="false"
              placeholder="As in the listing"
              value={askText}
              oninput={typed}
              onblur={settle}
              aria-invalid={!askOk}
              aria-describedby="ask-said"
            />
          </span>
        </label>
        <p class="said" id="ask-said" aria-live="polite">
          {#if !askOk}
            Type the price in dollars, as 448,000 or 448k.
          {:else if session.asking && flatType}
            {askingSentence(session.asking, sales, storey, flatType, area)}
          {/if}
        </p>
      </section>

      <!-- Every sale, newest first: the record itself. -->
      <section class="every">
        <h3>Every {kind} resale since January 2017 <span class="num count">{sales.length}</span></h3>
        <ol class="list">
          {#each listed as s, i (i)}
            {@const sqm = perSqm(s)}
            <li class:here={here(s)}>
              <span class="price num">{dollars(s.price)}</span>
              <span class="month num">{monthYear(s.month)}</span>
              <span class="meta">
                {rangeWords(s)}{#if here(s)}<span class="visually-hidden">, on these storeys</span>{/if}{` · ${sqmText(s.floorArea)} · ${s.flatModel}`}{#if sqm}{' · '}<span
                    class="num">{dollars(sqm)}</span
                  >/m²{/if}
              </span>
            </li>
          {/each}
        </ol>
        {#if sales.length > SHOWN}
          <button class="more" aria-expanded={showAll} onclick={() => (showAll = !showAll)}>
            {showAll ? `The latest ${SHOWN}` : `All ${sales.length} resales`}
          </button>
        {/if}
        <Source by="HDB" via="data.gov.sg" href={RESALE_SOURCE.url} asOf="read {read}" note="storeys are published in ranges, not the floor" />
      </section>
    {/if}

    <!-- The lease, as a plain fact, and where to read what it means. -->
    <section class="lease">
      <h3>Lease</h3>
      {#if lease}
        <p class="left num">{yearsMonths(lease.left)} left</p>
        <p class="sub">
          {#if lease.end && lease.from}
            The 99-year lease began in {lease.start} and ends in {monthLong(lease.end)}: HDB recorded {yearsMonths(leaseMonths(lease.from.remainingLease) ?? 0)}
            left at the sale in {monthLong(lease.from.month)}.
          {:else}
            The 99-year lease began in {lease.start}, so it ends in {lease.endYear}.
          {/if}
        </p>
        <Source by="HDB" via="data.gov.sg" href={RESALE_SOURCE.url} asOf="read {read}" />
      {:else}
        <p class="sub">This block has no resale on record, so HDB's resale record does not give the year its lease began.</p>
      {/if}
      <p class="links">
        What the lease left means for a loan and for CPF, in HDB's and CPF's own words:
        <a href={HDB_LOAN} target="_blank" rel="noopener noreferrer">HDB housing loan</a>
        ·
        <a href={CPF_LEASE} target="_blank" rel="noopener noreferrer">CPF and the remaining lease</a>
      </p>
    </section>
  {/if}
</div>

<style>
  .sales {
    padding-bottom: 4px;
  }
  .where {
    margin: 0 0 12px;
    font-size: 13px;
    color: var(--ink-2);
  }
  h3 {
    margin: 0 0 6px;
    font: 600 17px/1.1 var(--font-mark);
    letter-spacing: 0.02em;
    text-transform: uppercase;
  }
  .said {
    font-size: 14px;
    line-height: 1.45;
    text-wrap: pretty;
  }
  .sub {
    margin-top: 2px;
    font-size: 13px;
    line-height: 1.45;
    color: var(--ink-2);
    text-wrap: pretty;
  }
  .num {
    font-family: var(--font-mono);
  }
  .again,
  .more {
    margin-top: 12px;
    height: 44px;
    padding: 0 18px;
    border-radius: 999px;
    font: 600 13.5px/1 var(--font-ui);
    box-shadow: inset 0 0 0 1px var(--line);
    transition: transform 180ms var(--ease-out);
  }
  .again:active,
  .more:active {
    transform: scale(0.96);
  }

  /* ── The type ── */
  .types {
    display: flex;
    gap: 6px;
    margin: 0 -20px 16px;
    padding: 0 20px;
    overflow-x: auto;
    scrollbar-width: none;
  }
  .types::-webkit-scrollbar {
    display: none;
  }
  .types button {
    flex: none;
    display: inline-flex;
    align-items: baseline;
    gap: 6px;
    height: 44px;
    padding: 0 16px;
    border-radius: 999px;
    font: 600 13px/44px var(--font-ui);
    color: var(--ink-2);
    box-shadow: inset 0 0 0 1px var(--line);
    transition:
      background-color 220ms,
      color 220ms,
      transform 200ms var(--ease-out);
  }
  .types button:active {
    transform: scale(0.96);
  }
  .types button.on {
    background: var(--ink);
    color: var(--surface);
    box-shadow: none;
  }
  .types .n {
    font-size: 11.5px;
    font-weight: 400;
    opacity: 0.72;
  }

  /* ── The last 24 months ── */
  .range {
    font-size: 23px;
    font-weight: 500;
    letter-spacing: -0.02em;
    line-height: 1.2;
  }
  .to {
    color: var(--ink-2);
  }

  /* ── The drawing ── */
  .chart {
    margin: 18px 0 0;
  }
  svg {
    display: block;
    overflow: visible;
    touch-action: pan-y;
  }
  .last {
    fill: rgb(var(--ink-rgb) / 0.045);
  }
  .last-k {
    font: 500 9.5px/1 var(--font-mono);
    letter-spacing: 0.08em;
    text-transform: uppercase;
    fill: var(--ink-2);
  }
  .grid {
    stroke: var(--line-soft);
    stroke-width: 1;
  }
  .tick {
    font: 500 10px/1 var(--font-mono);
    font-variant-numeric: tabular-nums;
    fill: var(--ink-2);
  }
  .dot {
    fill: rgb(var(--ink-rgb) / 0.38);
    stroke: var(--surface);
    stroke-width: 2;
  }
  .dot.here {
    fill: var(--sun);
  }
  .hot {
    fill: none;
    stroke: var(--ink);
    stroke-width: 1.5;
  }
  .key {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 4px 16px;
    min-height: 22px;
    margin-top: 6px;
    font-size: 12.5px;
    color: var(--ink-2);
  }
  .key .strong {
    color: var(--ink);
    font-size: 13.5px;
    font-weight: 500;
  }
  .k {
    display: inline-flex;
    align-items: center;
    gap: 7px;
  }
  .sw {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: rgb(var(--ink-rgb) / 0.38);
  }
  .sw.here {
    background: var(--sun);
  }

  /* ── The asking price ── */
  .ask {
    margin-top: 20px;
    padding-top: 16px;
    border-top: 0.5px solid var(--line-soft);
  }
  .field {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }
  .lab {
    font-size: 14px;
    font-weight: 600;
  }
  .box {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    width: min(60%, 220px);
    height: 44px;
    padding: 0 14px;
    border-radius: 12px;
    box-shadow: inset 0 0 0 1px var(--line);
    transition: box-shadow 180ms;
  }
  .box:focus-within {
    box-shadow: inset 0 0 0 1.5px var(--ink);
  }
  .bad .box {
    box-shadow: inset 0 0 0 1.5px var(--no);
  }
  .cur {
    font: 500 14px/1 var(--font-mono);
    color: var(--ink-2);
  }
  input {
    flex: 1;
    min-width: 0;
    height: 100%;
    border: 0;
    padding: 0;
    background: none;
    color: var(--ink);
    font: 500 15px/1 var(--font-mono);
    letter-spacing: -0.01em;
    outline: none;
    -webkit-user-select: text;
    user-select: text;
  }
  input::placeholder {
    font-family: var(--font-ui);
    font-size: 13px;
    color: var(--ink-2);
  }
  .ask .said {
    min-height: 1.45em;
    margin-top: 10px;
  }

  /* ── Every sale ── */
  .every {
    margin-top: 22px;
  }
  .count {
    margin-left: 4px;
    font-size: 13px;
    font-weight: 400;
    color: var(--ink-2);
    letter-spacing: 0;
  }
  .list {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .list li {
    position: relative;
    display: grid;
    grid-template-columns: 1fr auto;
    align-items: baseline;
    column-gap: 12px;
    padding: 9px 0 9px 12px;
    border-top: 0.5px solid var(--line-soft);
  }
  /* The chosen storeys, marked as they are on the block. */
  .list li.here::before {
    content: '';
    position: absolute;
    left: 0;
    top: 12px;
    bottom: 12px;
    width: 3px;
    border-radius: 1.5px;
    background: var(--sun);
  }
  .price {
    font-size: 15px;
    font-weight: 500;
  }
  .month {
    font-size: 12.5px;
    color: var(--ink-2);
  }
  .meta {
    grid-column: 1 / -1;
    margin-top: 2px;
    font-size: 12.5px;
    color: var(--ink-2);
  }

  /* ── The lease ── */
  .lease {
    margin-top: 24px;
    padding-top: 16px;
    border-top: 0.5px solid var(--line-soft);
  }
  .left {
    font-size: 23px;
    font-weight: 500;
    letter-spacing: -0.02em;
    line-height: 1.2;
  }
  .links {
    margin-top: 12px;
    font-size: 13px;
    line-height: 1.6;
    color: var(--ink-2);
  }
  .links a {
    color: var(--ink);
    font-weight: 600;
    text-decoration: underline;
    text-decoration-color: var(--ink-3);
    text-underline-offset: 3px;
  }
</style>
