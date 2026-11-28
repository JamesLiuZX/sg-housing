<script lang="ts">
  import { RESALE_SOURCE, searchAddress, type AddressHit } from '../data';
  import { coverOf, firstResales, PHG_AMOUNTS, PHG_KM, phgSide, quotaDetails, readAge, readPostal, sourceDate, SOURCES, straightKm, type ReadSource as Rule } from '../sg/buying';
  import { coverWords, firstResalesWords, LOAN, OWN_MOP, phgWords } from './buyWords';
  import LeaseLine from './LeaseLine.svelte';
  import { roadName } from './place';
  import { dollars, leaseEndWords, leaseMonths, monthLong, thisMonth, typeSales, yearsMonths, type Lease } from './sales';
  import type { Session } from './session.svelte';
  import Source from './Source.svelte';

  /**
   * "Can I buy it": the rules that decide, in Singapore, whether a person can
   * buy this flat and on what terms, each as its official source states it
   * (sg/buying.ts) and set against this block's own record. The lease against
   * the youngest buyer's age; the ethnic and SPR quotas, which only HDB can
   * answer; the Proximity Housing Grant's 4 km; and, for a recent block, when
   * its first resales could begin. Two optional inputs, both kept in the
   * session for the visit only: the youngest buyer's age and the postal code
   * of the parents' or children's home. Facts and the rules' own words, never
   * advice; every one carries its source.
   */
  let { session, lease, read }: { session: Session; lease: Lease | null; read: string } = $props();

  const NOW = thisMonth();
  const hit = $derived(session.place?.hit ?? null);
  const recordOk = $derived(session.place?.resales.status === 'ok');

  // ── The lease against the youngest buyer's age ──
  // svelte-ignore state_referenced_locally
  let ageText = $state(session.buyerAge ? String(session.buyerAge) : '');
  const ageOk = $derived(!ageText.trim() || readAge(ageText) !== null);
  function typedAge(e: Event & { currentTarget: HTMLInputElement }): void {
    ageText = e.currentTarget.value;
    session.buyerAge = readAge(ageText);
  }
  const cover = $derived(lease && session.buyerAge ? coverOf(lease.left, session.buyerAge, !!lease.end) : null);
  const coverSaid = $derived(cover ? coverWords(cover) : null);

  // ── Near parents or children ──
  type Kin =
    | { state: 'idle' }
    | { state: 'looking' }
    | { state: 'found'; km: number; name: string; same: boolean }
    | { state: 'not-hdb'; postal: string }
    | { state: 'unavailable' };
  let kin = $state<Kin>({ state: 'idle' });
  let kinTouched = $state(false);
  const kinPostal = $derived(readPostal(session.kinPostal));
  const kinBad = $derived(!!session.kinPostal.trim() && !kinPostal && (kinTouched || session.kinPostal.replace(/\D/g, '').length >= 6));
  // svelte-ignore state_referenced_locally
  let open = $state(!!session.kinPostal.trim());

  $effect(() => {
    const postal = kinPostal;
    const here = hit;
    if (!postal || !here) {
      kin = { state: 'idle' };
      return;
    }
    if (postal === here.postal) {
      kin = { state: 'found', km: 0, name: blockName(here), same: true };
      return;
    }
    const ctl = new AbortController();
    kin = { state: 'looking' };
    // The same search as the address box: the device's list of HDB blocks first, and OneMap only where the site has it switched on.
    void searchAddress(postal, { signal: ctl.signal }).then((r) => {
      if (ctl.signal.aborted || r.status === 'aborted' || r.status === 'empty') return;
      if (r.status === 'unavailable') return void (kin = { state: 'unavailable' });
      const there = r.status === 'ok' ? r.data.hits.find((h) => h.postal === postal) : undefined;
      kin = there ? { state: 'found', km: straightKm(here, there), name: blockName(there), same: false } : { state: 'not-hdb', postal };
    });
    return () => ctl.abort();
  });

  function blockName(h: AddressHit): string {
    return h.blk && h.road ? `Blk ${h.blk} ${roadName(h.road)}` : h.address || h.postal;
  }
  const kinStamp = $derived(kin.state === 'found' ? (kin.same ? 'this block' : `${phgSide(kin.km) === 'line' ? 'near' : phgSide(kin.km)} ${PHG_KM} km`) : `${PHG_KM} km`);

  // ── A recent block's first resales: only from a record that loaded ──
  const first = $derived(
    recordOk && session.facts ? firstResales(session.facts.yearCompleted || null, typeSales(session.resales, null).map((s) => s.month), NOW) : null
  );
  const firstSaid = $derived(first ? firstResalesWords(first) : null);

  const quota = $derived(hit ? quotaDetails(hit.blk, hit.road) : null);
</script>

{#snippet rule(s: Rule, note?: string)}
  <Source by={s.by} href={s.url} asOf={sourceDate(s)} {note} />
{/snippet}

<section class="buy" aria-labelledby="buy-title">
  <h3 class="part" id="buy-title">Can I buy it</h3>

  <!-- The lease, and how far it lasts the youngest buyer. -->
  {#if recordOk}
    <div class="row">
      <h4>Lease</h4>
      {#if lease}
        <p class="big num">{yearsMonths(lease.left)} left</p>
        <p class="sub">
          {#if lease.end && lease.from}
            The 99-year lease began in {lease.start} and ends in {monthLong(lease.end)}: HDB recorded {yearsMonths(leaseMonths(lease.from.remainingLease) ?? 0)}
            left at the sale in {monthLong(lease.from.month)}.
          {:else}
            The 99-year lease began in {lease.start}, so it ends in {lease.endYear}.
          {/if}
        </p>
        <Source by="HDB" via="data.gov.sg" href={RESALE_SOURCE.url} asOf="read {read}" />

        <label class="field" class:bad={!ageOk}>
          <span class="lab">Youngest buyer’s age</span>
          <span class="box">
            <input
              type="text"
              inputmode="numeric"
              autocomplete="off"
              spellcheck="false"
              maxlength="3"
              placeholder="Optional"
              value={ageText}
              oninput={typedAge}
              aria-invalid={!ageOk}
              aria-describedby="age-said"
            />
          </span>
        </label>
        <div class="said-block" id="age-said" aria-live="polite">
          {#if !ageOk}
            <p class="said">Type an age in whole years, as 34.</p>
          {:else if cover && coverSaid}
            {#key cover.age}
              <div class="arrive">
                <LeaseLine {cover} endWords={lease.end ? monthLong(lease.end).replace(/^(\w{3})\w*/, '$1') : String(lease.endYear)} nowYear={NOW.year} />
                <p class="said strong">{coverSaid.lasts}</p>
                <p class="said">{coverSaid.rule.text}</p>
                {#each coverSaid.rule.sources as s (s.url)}{@render rule(s)}{/each}
                <p class="said">{LOAN.text}</p>
                {@render rule(LOAN.sources[0])}
              </div>
            {/key}
          {:else}
            <p class="hint">CPF Board measures a lease against the youngest buyer reaching 95. Kept on this device, for this visit.</p>
          {/if}
        </div>
      {:else}
        <p class="sub">This block has no resale on record, so HDB’s resale record does not give the year its lease began.</p>
      {/if}
      <p class="links">
        <a href={SOURCES.cpfCalculator.url} target="_blank" rel="noopener noreferrer">CPF’s housing usage calculator</a>
        <span aria-hidden="true">·</span>
        <a href={SOURCES.cpfUse.url} target="_blank" rel="noopener noreferrer">CPF Board on the lease</a>
        <span aria-hidden="true">·</span>
        <a href={SOURCES.hdbLoan.url} target="_blank" rel="noopener noreferrer">HDB housing loan</a>
      </p>
    </div>
  {/if}

  <!-- The quotas: the one that stops a purchase late, and only HDB can answer. The first sentence is clause 5.3 of HDB's
       resale terms; the enquiry is said only by its own title, as Blk could not read what it asks or answers. -->
  {#if quota}
    <div class="row">
      <h4>Ethnic and SPR quotas</h4>
      <p class="said">
        Whether you can buy here depends on HDB’s ethnic and SPR quotas for this block and its neighbourhood, as they stand on the day the resale application goes in.
        Blk cannot know them. HDB has an enquiry on a buyer’s eligibility under them.
      </p>
      <div class="enquiry">
        <a class="go" href={SOURCES.eipCheck.url} target="_blank" rel="noopener noreferrer">Check with HDB<span class="arrow" aria-hidden="true">↗</span><span class="visually-hidden"> (opens HDB’s quota enquiry)</span></a>
        <dl class="type" aria-label="This block, as HDB writes it">
          <div><dt>Block</dt><dd class="num">{quota.blk}</dd></div>
          {#if quota.street}<div><dt>Street</dt><dd class="num">{quota.street}</dd></div>{/if}
        </dl>
      </div>
      {@render rule(SOURCES.resaleTerms, 'resale terms, clause 5.3')}
    </div>
  {/if}

  <!-- The Proximity Housing Grant's 4 km: secondary, so folded until asked for. -->
  {#if hit}
    <details class="row fold" bind:open>
      <summary>
        <h4>Near parents or children</h4>
        <span class="stamp num">{kinStamp}</span>
        <svg class="chev" width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="m3.5 5.5 3.5 3.5 3.5-3.5" /></svg>
      </summary>
      <div class="open">
        <label class="field" class:bad={kinBad}>
          <span class="lab">Their home’s postal code</span>
          <span class="box">
            <input
              type="text"
              inputmode="numeric"
              autocomplete="off"
              spellcheck="false"
              maxlength="8"
              placeholder="Optional"
              bind:value={session.kinPostal}
              onblur={() => (kinTouched = true)}
              aria-invalid={kinBad}
              aria-describedby="kin-said"
            />
          </span>
        </label>
        <div class="said-block" id="kin-said" aria-live="polite">
          {#if kinBad}
            <p class="said">Type the six digits of a postal code, as 270019.</p>
          {:else if kin.state === 'looking'}
            <p class="hint">Finding it in Blk’s list of HDB blocks.</p>
          {:else if kin.state === 'found'}
            {#key kin.name}<p class="said strong arrive">{phgWords(kin.km, kin.name, kin.same)}</p>{/key}
          {:else if kin.state === 'not-hdb'}
            <p class="said">{kin.postal} is not an HDB block in Blk’s list, so Blk cannot measure from it.</p>
          {:else if kin.state === 'unavailable'}
            <p class="said">Blk’s list of HDB blocks did not load, so it cannot measure.</p>
          {:else}
            <p class="hint">Kept on this device, for this visit. Blk measures the straight line between the two blocks.</p>
          {/if}
        </div>

        <table class="grant">
          <caption>The Proximity Housing Grant, for a resale flat</caption>
          <thead><tr><th scope="col"><span class="visually-hidden">Buyer</span></th><th scope="col">To live with them</th><th scope="col">Within {PHG_KM} km</th></tr></thead>
          <tbody>
            <tr><th scope="row">Family</th><td class="num">{dollars(PHG_AMOUNTS.families.with)}</td><td class="num">{dollars(PHG_AMOUNTS.families.near)}</td></tr>
            <tr><th scope="row">Single</th><td class="num">{dollars(PHG_AMOUNTS.singles.with)}</td><td class="num">{dollars(PHG_AMOUNTS.singles.near)}</td></tr>
          </tbody>
        </table>
        {@render rule(SOURCES.phg)}
        <!-- No page Blk read says how the 4 km is measured, and Blk could not read HDB's enquiry: it is named by its title only. -->
        <p class="said">HDB has its own distance enquiry for the grant.</p>
        <p class="links">
          <a href={SOURCES.phgDistance.url} target="_blank" rel="noopener noreferrer">HDB’s distance enquiry</a>
          <span aria-hidden="true">·</span>
          <a href={SOURCES.phgFamilies.url} target="_blank" rel="noopener noreferrer">The grant for families</a>
          <span aria-hidden="true">·</span>
          <a href={SOURCES.phgSingles.url} target="_blank" rel="noopener noreferrer">for singles</a>
        </p>
      </div>
    </details>
  {/if}

  <!-- A recent block: when its first resales could begin, against the record. Nothing for an older block. -->
  {#if first && firstSaid}
    <div class="row">
      <h4>Minimum occupation period</h4>
      <p class="said">{firstSaid.rule}</p>
      <p class="said">{firstSaid.record}</p>
      <p class="said">{OWN_MOP}</p>
      <!-- Clauses 29 and 30 of HDB's resale terms; MyNiceHome for Plus and Prime. -->
      {@render rule(SOURCES.resaleTerms)}
      {@render rule(SOURCES.classes)}
    </div>
  {/if}
</section>

<style>
  .buy {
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
  .row {
    margin-top: 18px;
  }
  .row + .row {
    padding-top: 14px;
    border-top: 0.5px solid var(--line-soft);
  }
  h4 {
    margin: 0 0 6px;
    font: var(--sheet-label);
    letter-spacing: var(--sheet-label-track);
    text-transform: uppercase;
    color: var(--ink-2);
  }
  .big {
    font-size: 23px;
    font-weight: 500;
    letter-spacing: -0.02em;
    line-height: 1.2;
  }
  .num {
    font-family: var(--font-mono);
  }
  .sub,
  .hint {
    margin-top: 2px;
    font-size: 13px;
    line-height: 1.45;
    color: var(--ink-2);
    text-wrap: pretty;
  }
  .said {
    margin-top: 8px;
    font-size: 14px;
    line-height: 1.45;
    text-wrap: pretty;
  }
  .said.strong {
    font-weight: 600;
  }
  .said-block {
    min-height: 1.45em;
  }
  .said-block .hint {
    margin-top: 8px;
  }
  .arrive {
    animation: rise-in 320ms var(--ease-out) both;
  }

  /* ── The two inputs, as the asking price's ── */
  .field {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-top: 14px;
  }
  .lab {
    font-size: 14px;
    font-weight: 600;
  }
  .box {
    display: inline-flex;
    align-items: center;
    width: min(42%, 150px);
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
  input {
    flex: 1;
    min-width: 0;
    height: 100%;
    border: 0;
    padding: 0;
    background: none;
    color: var(--ink);
    font: 500 15px/1 var(--font-mono);
    outline: none;
    -webkit-user-select: text;
    user-select: text;
  }
  input::placeholder {
    font-family: var(--font-ui);
    font-size: 13px;
    color: var(--ink-2);
  }

  /* ── The quota enquiry ── */
  .enquiry {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px 18px;
    margin-top: 12px;
  }
  .go {
    display: inline-flex;
    align-items: center;
    height: 44px;
    padding: 0 18px;
    border-radius: 999px;
    background: var(--ink);
    color: var(--surface);
    font: 600 13.5px/1 var(--font-ui);
    text-decoration: none;
    transition: transform 180ms var(--ease-out);
  }
  .arrow {
    margin-left: 8px;
    font-size: 14px;
  }
  .go:active {
    transform: scale(0.96);
  }
  .type {
    display: flex;
    gap: 16px;
    margin: 0;
  }
  .type dt {
    font: var(--sheet-label);
    letter-spacing: var(--sheet-label-track);
    text-transform: uppercase;
    color: var(--ink-2);
  }
  .type dd {
    margin: 4px 0 0;
    font-size: 14px;
    font-weight: 500;
    -webkit-user-select: all;
    user-select: all;
  }

  /* ── Folded rows, as the rule sheet's ── */
  .fold summary {
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 44px;
    list-style: none;
    cursor: pointer;
  }
  .fold summary::-webkit-details-marker {
    display: none;
  }
  .fold summary h4 {
    flex: 1;
    margin: 0;
  }
  .stamp {
    font-size: 12px;
    color: var(--ink-2);
    white-space: nowrap;
  }
  .chev {
    flex: none;
    fill: none;
    stroke: var(--ink-3);
    stroke-width: 1.5;
    transition: transform 260ms var(--spring-snappy);
  }
  details[open] .chev {
    transform: rotate(180deg);
  }
  .open {
    padding-bottom: 6px;
    animation: fade-in 240ms var(--ease-out) both;
  }
  .open > .field:first-child {
    margin-top: 4px;
  }

  /* ── The grant's amounts ── */
  .grant {
    width: 100%;
    margin-top: 14px;
    border-collapse: collapse;
    font-size: 13px;
  }
  .grant caption {
    margin-bottom: 6px;
    text-align: left;
    font-size: 13px;
    font-weight: 600;
  }
  .grant th,
  .grant td {
    padding: 7px 0;
    border-top: 0.5px solid var(--line-soft);
    text-align: right;
    font-weight: 400;
  }
  .grant thead th {
    border-top: 0;
    padding-top: 0;
    font-size: 12px;
    color: var(--ink-2);
  }
  .grant tbody th {
    text-align: left;
    color: var(--ink-2);
  }
  .grant td {
    font-size: 14px;
    font-weight: 500;
  }

  .links {
    margin-top: 12px;
    font-size: 13px;
    line-height: 1.7;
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
