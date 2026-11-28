<script lang="ts">
  import { RENT_SOURCE, RESALE_SOURCE, townPrices, townRent, type Result, type TownPrices, type TownRent } from '../data';
  import { monthsTo, quartersTo } from '../sg/buying';
  import { rentWords, townPriceWords } from './buyWords';
  import { titleCase, typeWords } from './place';
  import { troubleWords } from './records';
  import { dollars, thisMonth } from './sales';
  import Source from './Source.svelte';

  /**
   * The block against its town: the median price of this flat type's resales
   * across the town in the last 12 months, from HDB's resale records, and
   * HDB's own published median rent for the type there, each one figure with
   * one sentence and its source and period. Asked of data.gov.sg when the
   * sheet shows them, and kept on the device for a day. No comparison is drawn
   * between them: a price and a rent, as published.
   */
  let { town, flatType }: { town: string; flatType: string | null } = $props();

  const NOW = thisMonth();
  const MONTHS = monthsTo(NOW);
  const QUARTERS = quartersTo(NOW);

  let prices = $state<Result<TownPrices> | null>(null);
  let rent = $state<Result<TownRent> | null>(null);
  /** Bumped to ask again after a failure. */
  let again = $state(0);

  $effect(() => {
    const t = town;
    const f = flatType;
    void again;
    prices = null;
    rent = null;
    if (!t || !f) return;
    const ctl = new AbortController();
    void townPrices(t, f, MONTHS, { signal: ctl.signal }).then((r) => {
      if (!ctl.signal.aborted && r.status !== 'aborted') prices = r;
    });
    void townRent(t, f, QUARTERS, { signal: ctl.signal }).then((r) => {
      if (!ctl.signal.aborted && r.status !== 'aborted') rent = r;
    });
    return () => ctl.abort();
  });

  const day = (ms: number) => new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  const failed = $derived(prices?.status === 'unavailable' || rent?.status === 'unavailable');
  const kind = $derived(flatType ? typeWords(flatType) : '');
</script>

{#if town && flatType}
  <section class="town" aria-labelledby="town-title" aria-busy={prices === null || rent === null}>
    <h3 class="part" id="town-title"><span class="kicker">The town</span>{titleCase(town)}</h3>

    <div class="fig">
      <p class="k">Median {kind} resale, 12 months</p>
      {#if prices === null}
        <p class="big num wait" aria-hidden="true">S$&#8202;—</p>
        <p class="sub">Reading HDB’s resale records for {titleCase(town)}.</p>
      {:else if prices.status === 'ok'}
        {#if prices.data.median !== null}<p class="big num">{dollars(prices.data.median)}</p>{/if}
        <p class="sub">{townPriceWords(prices.data)}</p>
        <Source by="HDB" via="data.gov.sg" href={RESALE_SOURCE.url} asOf="read {day(prices.fetchedAt)}" />
      {:else}
        <p class="sub">HDB’s resale records for the town did not load: {troubleWords(prices)}.</p>
      {/if}
    </div>

    {#if rent?.status !== 'not-found'}
      <div class="fig">
        <p class="k">Median {kind} rent</p>
        {#if rent === null}
          <p class="big num wait" aria-hidden="true">S$&#8202;—</p>
          <p class="sub">Reading HDB’s median rents.</p>
        {:else if rent.status === 'ok'}
          {#if rent.data.rent !== null}<p class="big num">{dollars(rent.data.rent)}<span class="per">&nbsp;a month</span></p>{/if}
          <p class="sub">{rentWords(rent.data)}</p>
          <Source by="HDB" via="data.gov.sg" href={RENT_SOURCE.url} asOf="read {day(rent.fetchedAt)}" />
        {:else}
          <p class="sub">HDB’s median rents did not load: {troubleWords(rent)}.</p>
        {/if}
      </div>
    {/if}
    {#if failed}<button class="again" onclick={() => again++}>Try again</button>{/if}
  </section>
{:else if flatType}
  <section class="town">
    <h3 class="part"><span class="kicker">The town</span>Not on record</h3>
    <p class="sub">This block has no resale on record, so HDB’s records do not name its town for Blk.</p>
  </section>
{/if}

<style>
  .town {
    margin-top: 28px;
  }
  .part {
    margin: 0;
    padding-top: 18px;
    border-top: 0.5px solid var(--line);
    font: var(--sheet-part);
    letter-spacing: 0.02em;
    text-transform: uppercase;
  }
  .kicker {
    display: block;
    margin-bottom: 4px;
    font: var(--sheet-label);
    letter-spacing: var(--sheet-label-track);
    color: var(--ink-2);
  }
  .fig {
    margin-top: 16px;
  }
  .fig + .fig {
    padding-top: 14px;
    border-top: 0.5px solid var(--line-soft);
  }
  .k {
    font: var(--sheet-label);
    letter-spacing: var(--sheet-label-track);
    text-transform: uppercase;
    color: var(--ink-2);
  }
  .big {
    margin-top: 6px;
    font-size: 23px;
    font-weight: 500;
    letter-spacing: -0.02em;
    line-height: 1.2;
    animation: fade-in 280ms var(--ease-out) both;
  }
  .big.wait {
    color: var(--ink-3);
    animation: none;
  }
  .per {
    font-family: var(--font-ui);
    font-size: 14px;
    font-weight: 400;
    letter-spacing: 0;
    color: var(--ink-2);
  }
  .num {
    font-family: var(--font-mono);
  }
  .sub {
    margin-top: 2px;
    font-size: 13px;
    line-height: 1.45;
    color: var(--ink-2);
    text-wrap: pretty;
  }
  .again {
    margin-top: 12px;
    height: 44px;
    padding: 0 18px;
    border-radius: 999px;
    font: 600 13.5px/1 var(--font-ui);
    box-shadow: inset 0 0 0 1px var(--line);
    transition: transform 180ms var(--ease-out);
  }
  .again:active {
    transform: scale(0.96);
  }
</style>
