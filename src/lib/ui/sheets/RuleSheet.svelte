<script lang="ts">
  import type { Viewer } from '../../engine/Viewer';
  import {
    CAVEAT,
    FLOOR_PLAN,
    FOR_REAL,
    TOPICS,
    findRules,
    flatAge,
    joinedNames,
    joinedSpace,
    rulesFor,
    verdictFor,
    wallLength,
    wallPlace,
    type Rule
  } from '../../sg/rules';
  import Source from '../Source.svelte';
  import type { Session } from '../session.svelte';

  /**
   * The rule in full. For the wall chosen in the Rules lens: what HDB allows,
   * why, what is particular to this flat, and the whole rule with its
   * conditions and the pages it is written on. Under it, every rule card,
   * found by typing a word ("aircon", "tiles") or by reading down the topics.
   *
   * Shown inside the shared Sheet by Sheets.svelte, which supplies the title
   * and the way to close. This file is the whole of the sheet's content.
   */
  // The viewer is not needed here: the sheet says, the panel and the model show.
  let { session }: { session: Session; viewer: Viewer | null } = $props();

  const age = $derived(flatAge(session.facts?.yearCompleted, session.template.lease));
  const rules = $derived(rulesFor(age));
  const wall = $derived(session.wall);
  const verdict = $derived(wall ? verdictFor(wall, session.plan, age) : null);
  /** The chosen wall's rule as it stands for this flat. */
  const rule = $derived(verdict ? (rules.find((r) => r.id === verdict.rule.id) ?? verdict.rule) : null);
  const down = $derived(!!wall && session.removed.includes(wall.id));
  const joined = $derived(wall && down ? joinedSpace(session.plan, session.removed, wall) : null);

  let query = $state('');
  const found = $derived(findRules(rules, query));
  const searching = $derived(query.trim().length > 0);

  /** Every card under its topic, or what a search found, best first. */
  const groups = $derived(
    searching ? [{ topic: null, rules: found }] : TOPICS.map((topic) => ({ topic, rules: rules.filter((r) => r.topic === topic) })).filter((g) => g.rules.length)
  );
</script>

{#snippet stamp(answer: string, tone: string)}
  <span class="stamp" data-tone={tone}><span class="dot" aria-hidden="true"></span>{answer}</span>
{/snippet}

{#snippet full(r: Rule)}
  <p class="what">{r.what}</p>
  <ul class="conditions">
    {#each r.conditions as c (c)}<li>{c}</li>{/each}
  </ul>
  {#each r.sources as s (s.url)}
    <Source by={s.by} href={s.url} asOf={`read ${s.read}`} />
  {/each}
{/snippet}

{#if wall && verdict && rule}
  <section class="wall" aria-label="This wall">
    <p class="label">This wall</p>
    <h3>{verdict.title}</h3>
    <p class="where">
      {#if joined}
        Taken down: {joinedNames(joined)} are one space of <span class="num">{joined.areaSqm.toFixed(1)}</span>&nbsp;m²
      {:else}
        {wallPlace(session.plan, wall)}{wallPlace(session.plan, wall) ? ' · ' : ''}<span class="num">{wallLength(wall)}</span>
      {/if}
    </p>
    <p class="answer" data-tone={verdict.tone}>{verdict.answer}</p>
    <p class="why">{verdict.why}</p>
    {#each verdict.notes as n (n)}<p class="note">{n}</p>{/each}
    {#if verdict.canTry}<p class="real">{FOR_REAL}</p>{/if}

    <div class="rule">
      <h4>{rule.title}</h4>
      {@render full(rule)}
    </div>
    <p class="caveat">{CAVEAT} {FLOOR_PLAN}</p>
  </section>
{/if}

<section class="every" aria-label="Every rule">
  <div class="head">
    <p class="label">{wall ? 'Every rule' : 'What HDB allows'}</p>
    {#if age.completed}<p class="for">For a block completed in <span class="num">{age.completed}</span></p>{/if}
  </div>
  <label class="find">
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><circle cx="8" cy="8" r="5" /><path d="m12 12 3.5 3.5" /></svg>
    <span class="visually-hidden">Find a rule</span>
    <input type="search" bind:value={query} placeholder="Find a rule: aircon, tiles, grilles" autocomplete="off" spellcheck="false" />
  </label>

  {#each groups as g (g.topic ?? 'found')}
    {#if g.topic}<p class="topic">{g.topic}</p>{/if}
    <ul class="cards">
      {#each g.rules as r (r.id)}
        <li>
          <details open={searching && found.length === 1 ? true : undefined}>
            <summary>
              <span class="title">{r.title}</span>
              {@render stamp(r.answer, r.tone)}
              <svg class="chev" width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="m3.5 5.5 3.5 3.5 3.5-3.5" /></svg>
            </summary>
            <div class="open">{@render full(r)}</div>
          </details>
        </li>
      {/each}
    </ul>
  {/each}
  {#if searching && !found.length}
    <p class="none">No rule here matches “{query.trim()}”. Try aircon, tiles, windows, door or contractor.</p>
  {/if}
  {#if !wall}<p class="caveat">{CAVEAT} {FLOOR_PLAN}</p>{/if}
</section>

<style>
  [data-tone='no'] {
    --tone: var(--no);
    --tone-deep: #c0392f;
  }
  [data-tone='shelter'] {
    --tone: var(--shelter);
    --tone-deep: #9c2a2a;
  }
  [data-tone='yes'] {
    --tone: var(--ok);
    --tone-deep: #1f7a50;
  }
  [data-tone='wet'] {
    --tone: var(--amber);
    --tone-deep: #d99a1e;
  }

  .label,
  .topic {
    margin: 0;
    font: var(--sheet-label);
    letter-spacing: var(--sheet-label-track);
    text-transform: uppercase;
    color: var(--ink-2);
  }

  /* ── The wall ── */
  .wall {
    padding-bottom: 18px;
    margin-bottom: 18px;
    border-bottom: 0.5px solid var(--line);
  }
  h3 {
    margin: 8px 0 0;
    font-size: 19px;
    font-weight: 600;
    letter-spacing: -0.015em;
  }
  .where {
    margin: 3px 0 0;
    font-size: 13px;
    color: var(--ink-2);
  }
  .answer {
    display: inline-block;
    margin: 12px 0 0;
    padding: 5px 12px;
    border-radius: 999px;
    background: var(--tone-deep);
    color: #fff;
    font-size: 14px;
    font-weight: 600;
  }
  .answer[data-tone='wet'] {
    color: #1e1f22;
  }
  .why {
    margin: 10px 0 0;
    font-size: 15px;
    line-height: 1.45;
  }
  .note {
    margin: 8px 0 0;
    padding-left: 12px;
    border-left: 2px solid var(--line);
    font-size: 14px;
    line-height: 1.45;
  }
  .real {
    margin: 10px 0 0;
    font-size: 14px;
    font-weight: 600;
  }
  .rule {
    margin-top: 16px;
    padding: 14px 16px 12px;
    border-radius: 16px;
    background: rgb(var(--ink-rgb) / 0.04);
  }
  h4 {
    margin: 0;
    font-size: 15px;
    font-weight: 600;
  }
  .what {
    margin: 6px 0 0;
    font-size: 14px;
    line-height: 1.45;
  }
  .conditions {
    margin: 8px 0 6px;
    display: grid;
    gap: 6px;
  }
  .conditions li {
    position: relative;
    padding-left: 14px;
    font-size: 13.5px;
    line-height: 1.42;
  }
  /* A short rule for a bullet, as on a drawing's schedule. */
  .conditions li::before {
    content: '';
    position: absolute;
    left: 0;
    top: 0.7em;
    width: 7px;
    height: 1.5px;
    background: var(--ink-3);
  }
  .caveat {
    margin: 14px 0 0;
    font-size: 12.5px;
    line-height: 1.4;
    color: var(--ink-2);
  }

  /* ── Every rule ── */
  .head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 10px;
  }
  .for {
    margin: 0;
    font-size: 12px;
    color: var(--ink-2);
  }
  .find {
    display: flex;
    align-items: center;
    gap: 8px;
    height: 46px;
    margin: 10px 0 4px;
    padding: 0 14px;
    border-radius: 999px;
    background: rgb(var(--ink-rgb) / 0.06);
    color: var(--ink-2);
  }
  .find:focus-within {
    box-shadow: 0 0 0 2px var(--ink);
  }
  .find circle,
  .find path,
  .chev path {
    fill: none;
    stroke: currentColor;
    stroke-width: 1.6;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  input {
    flex: 1;
    min-width: 0;
    height: 100%;
    border: 0;
    background: none;
    outline: none;
    color: var(--ink);
    /* 16 px, so a phone does not zoom in when it takes focus. */
    font: 500 16px/1 var(--font-ui);
    user-select: text;
    -webkit-user-select: text;
  }
  input::placeholder {
    color: var(--ink-2);
    font-weight: 400;
  }
  input::-webkit-search-decoration {
    -webkit-appearance: none;
    appearance: none;
  }
  .topic {
    margin-top: 16px;
  }
  .cards {
    margin: 4px 0 0;
  }
  .cards > li + li {
    border-top: 0.5px solid var(--line-soft);
  }
  summary {
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 48px;
    padding: 6px 0;
    list-style: none;
    cursor: pointer;
  }
  summary::-webkit-details-marker {
    display: none;
  }
  .title {
    flex: 1;
    font-size: 15px;
    font-weight: 500;
    line-height: 1.25;
  }
  .stamp {
    display: inline-flex;
    flex: none;
    align-items: center;
    gap: 6px;
    font-size: 12px;
    color: var(--ink-2);
    white-space: nowrap;
  }
  .dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--tone);
  }
  .chev {
    flex: none;
    color: var(--ink-3);
    transition: transform 260ms var(--spring-snappy);
  }
  details[open] .chev {
    transform: rotate(180deg);
  }
  .open {
    padding: 0 0 14px;
    animation: fade-in 240ms var(--ease-out) both;
  }
  .none {
    margin: 12px 0 0;
    font-size: 14px;
    color: var(--ink-2);
  }
</style>
