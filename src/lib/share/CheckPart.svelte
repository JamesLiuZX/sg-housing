<script lang="ts">
  import { onDestroy } from 'svelte';
  import { CEA_CHECK_ADVICE, CEA_REGISTER, CEA_SOURCE, dateWords, isCurrent, lookupAgent, readAgentQuery, registerLink, type AgentFound } from '../data';
  import Source from '../ui/Source.svelte';

  /**
   * Check an agent: a registration number or a name, looked up in CEA's
   * register as CEA publishes it on data.gov.sg. The answer says whether the
   * registration is in force, until when, and with which agency; where it
   * came from; and what it cannot say: that the person on the phone is the
   * person registered.
   */

  let text = $state('');
  let busy = $state(false);
  let found = $state.raw<AgentFound | null>(null);
  /** What stopped an answer: a phone number, input that is neither name nor number, or a register that did not answer. */
  let trouble = $state<'phone' | 'unclear' | 'down' | null>(null);
  let ctl: AbortController | null = null;

  const one = $derived(found && found.query.kind === 'number' ? found.query.registration : null);
  const checked = $derived(
    found ? new Date(found.checkedAt).toLocaleString('en-SG', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Singapore' }) : ''
  );

  async function check(e: SubmitEvent): Promise<void> {
    e.preventDefault();
    const q = readAgentQuery(text);
    found = null;
    trouble = null;
    if (q.kind === 'empty') return;
    if (q.kind === 'phone' || q.kind === 'unclear') {
      trouble = q.kind;
      return;
    }
    ctl?.abort();
    const mine = (ctl = new AbortController());
    busy = true;
    const r = await lookupAgent(text, { signal: mine.signal });
    if (mine !== ctl) return;
    busy = false;
    if (r.status === 'ok') found = r.data;
    else if (r.status === 'unavailable') trouble = 'down';
  }

  onDestroy(() => ctl?.abort());
</script>

<div class="check">
  <p class="lead">Every property agent in Singapore must be registered with the Council for Estate Agencies (CEA). Check one before you deal with them.</p>

  <form onsubmit={check} role="search">
    <label for="agent-q">Registration number or name</label>
    <div class="field">
      <input
        id="agent-q"
        type="text"
        bind:value={text}
        placeholder="R012345A"
        autocomplete="off"
        autocapitalize="characters"
        spellcheck="false"
        enterkeyhint="search"
        aria-describedby="agent-kept"
      />
      <button class="btn btn-primary go" type="submit" disabled={busy || !text.trim()}>{busy ? 'Checking' : 'Check'}</button>
    </div>
  </form>

  <div class="answer" aria-live="polite">
    {#if trouble === 'phone'}
      <p class="say">
        The register on data.gov.sg has no phone numbers. <a href={CEA_REGISTER} target="_blank" rel="noopener noreferrer">CEA's own register</a> can search by phone number, and CEA advises
        doing so.
      </p>
    {:else if trouble === 'unclear'}
      <p class="say">Type a registration number (a letter, six digits and a letter, like R012345A) or the agent's name as registered.</p>
    {:else if trouble === 'down'}
      <p class="say">
        CEA's register on data.gov.sg did not answer. <a href={registerLink(readAgentQuery(text).kind === 'number' ? text.trim().toUpperCase().replace(/[\s.-]+/g, '') : null)} target="_blank" rel="noopener noreferrer"
          >Check on CEA's own register</a
        >.
      </p>
    {:else if found}
      {#if !found.people.length}
        <p class="say">
          {#if found.query.kind === 'number'}
            No salesperson with registration number <span class="num">{found.query.registration}</span> is in CEA's register as published on data.gov.sg, which lists
            registrations in force. Check the number with the agent, or on CEA's own register.
          {:else if found.query.kind === 'name'}
            No registered salesperson's name has all of “{found.query.words}”. Try fewer words, or the registration number.
          {/if}
        </p>
      {:else}
        <ul class="people">
          {#each found.people as p (p.registration)}
            {@const on = isCurrent(p)}
            <li class="agent">
              <p class="who">{p.name}</p>
              <p class="state" class:on>
                <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
                  {#if on}<path d="m3 7.3 2.6 2.6L11 4.4" />{:else}<path d="m3.8 3.8 6.4 6.4m0-6.4-6.4 6.4" />{/if}
                </svg>
                {#if on}Registered until <span class="num">{dateWords(p.end)}</span>{:else}Registration ended <span class="num">{dateWords(p.end)}</span>{/if}
              </p>
              <dl>
                <div><dt>Registration</dt><dd class="num">{p.registration}</dd></div>
                <div><dt>Agency</dt><dd>{p.agency}{#if p.licence}<span class="lic num">{p.licence}</span>{/if}</dd></div>
                {#if p.start}<div><dt>Registered since</dt><dd class="num">{dateWords(p.start)}</dd></div>{/if}
              </dl>
            </li>
          {/each}
        </ul>
        {#if found.total > found.people.length}
          <p class="more"><span class="num">{found.total.toLocaleString('en-SG')}</span> registered names match. Type more of the name, or the registration number.</p>
        {/if}
      {/if}
      <Source by="CEA" via="data.gov.sg" href={CEA_SOURCE.url} asOf="checked {checked}" />
      <p class="caution">
        A registration is not a person: scammers use real agents' names and numbers. <a href={CEA_CHECK_ADVICE} target="_blank" rel="noopener noreferrer">CEA advises</a> searching its register by
        the phone number you were given.
      </p>
      <a class="register" href={registerLink(one)} target="_blank" rel="noopener noreferrer">
        Open CEA's public register
        <svg width="11" height="11" viewBox="0 0 11 11" aria-hidden="true"><path d="M3.5 2.5h5v5M8.5 2.5l-6 6" /></svg>
        <span class="visually-hidden">(opens in a new tab)</span>
      </a>
    {/if}
  </div>

  <p class="kept" id="agent-kept">What you type goes to data.gov.sg to be looked up, and is kept nowhere.</p>
</div>

<style>
  .check {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding-top: 4px;
  }
  .lead {
    font-size: 13.5px;
    line-height: 1.42;
    color: var(--ink-2);
    text-wrap: pretty;
  }
  form {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  label {
    font-size: 12.5px;
    font-weight: 600;
  }
  .field {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: 8px;
  }
  input {
    min-width: 0;
    height: 48px;
    padding: 0 16px;
    border-radius: 999px;
    border: 0.5px solid var(--line);
    background: rgb(var(--ink-rgb) / 0.04);
    color: var(--ink);
    font: 500 16px/1 var(--font-mono);
    letter-spacing: 0.02em;
    user-select: text;
    -webkit-user-select: text;
    transition: border-color 180ms;
  }
  input::placeholder {
    color: var(--ink-3);
  }
  input:focus-visible {
    outline: 2px solid var(--ink);
    outline-offset: 2px;
  }
  .go {
    min-width: 96px;
  }
  .go:disabled {
    opacity: 0.55;
    cursor: default;
  }

  .answer {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .answer:empty {
    display: none;
  }
  .say {
    font-size: 14px;
    line-height: 1.42;
    text-wrap: pretty;
  }
  .say a,
  .caution a {
    text-decoration-color: var(--ink-3);
    text-underline-offset: 2px;
  }
  .people {
    display: flex;
    flex-direction: column;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .agent {
    padding: 12px 0;
    border-top: 0.5px solid var(--line-soft);
    animation: rise-in 360ms var(--ease-out) both;
  }
  .agent:last-child {
    border-bottom: 0.5px solid var(--line-soft);
  }
  .who {
    font-weight: 600;
    font-size: 15px;
    letter-spacing: -0.005em;
    overflow-wrap: anywhere;
  }
  /* The answer: ink words, the mark in its meaning's colour. */
  .state {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    margin-top: 4px;
    font-size: 13.5px;
    font-weight: 600;
  }
  .state svg {
    flex: none;
    color: var(--no);
  }
  .state.on svg {
    color: var(--ok);
  }
  .state path {
    fill: none;
    stroke: currentColor;
    stroke-width: 2.2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  dl {
    display: grid;
    gap: 3px;
    margin: 8px 0 0;
  }
  dl div {
    display: grid;
    grid-template-columns: 118px 1fr;
    gap: 8px;
    font-size: 13px;
    line-height: 1.35;
  }
  dt {
    color: var(--ink-2);
  }
  dd {
    margin: 0;
    overflow-wrap: anywhere;
  }
  .lic {
    margin-left: 8px;
    color: var(--ink-2);
    font-size: 12px;
  }
  .more {
    font-size: 12.5px;
    color: var(--ink-2);
  }
  .caution {
    font-size: 12.5px;
    line-height: 1.4;
    color: var(--ink-2);
    text-wrap: pretty;
  }
  .register {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    align-self: flex-start;
    min-height: 44px;
    margin: -6px 0;
    font-size: 13px;
    font-weight: 600;
    text-decoration: underline;
    text-decoration-color: var(--line);
    text-underline-offset: 3px;
  }
  .register path {
    fill: none;
    stroke: currentColor;
    stroke-width: 1.4;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .kept {
    font-size: 12px;
    color: var(--ink-2);
  }
</style>
