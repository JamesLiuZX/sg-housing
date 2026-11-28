<script lang="ts">
  import { onMount, type Component } from 'svelte';
  import type { Viewer } from '../engine/Viewer';
  import Sheet from './Sheet.svelte';
  import type { Session, SheetName } from './session.svelte';

  /**
   * The switchboard for everything that opens in the sheet. One sheet at a
   * time, named by session.sheet; set it to open one, clear it to close.
   * Each sheet's content lives in its own file under ./sheets, and is its
   * own piece of the build: fetched once the page is up and idle, or when
   * first opened if that comes sooner, so the first screen does not wait
   * for eight sheets it may never show.
   */
  let { session, viewer }: { session: Session; viewer: Viewer | null } = $props();

  type Content = Component<{ session: Session; viewer: Viewer | null }>;
  const SHEETS: Record<SheetName, { title: string; load: () => Promise<{ default: Content }> }> = {
    share: { title: 'Share', load: () => import('./sheets/ShareSheet.svelte') },
    sales: { title: 'Sales in this block', load: () => import('./sheets/SalesSheet.svelte') },
    nearby: { title: 'Nearby', load: () => import('./sheets/NearbySheet.svelte') },
    year: { title: 'Sun through the year', load: () => import('./sheets/YearSheet.svelte') },
    rule: { title: 'The rule in full', load: () => import('./sheets/RuleSheet.svelte') },
    shortlist: { title: 'Shortlist', load: () => import('./sheets/ShortlistSheet.svelte') },
    method: { title: 'How Blk works', load: () => import('./sheets/MethodSheet.svelte') },
    view: { title: 'View and facing', load: () => import('./sheets/ViewSheet.svelte') }
  };

  let loaded = $state.raw<Partial<Record<SheetName, Content>>>({});
  function load(name: SheetName): void {
    if (loaded[name]) return;
    // A failed fetch leaves the sheet empty; the next opening tries again.
    SHEETS[name].load().then((m) => (loaded = { ...loaded, [name]: m.default }), () => {});
  }
  onMount(() => {
    const all = () => (Object.keys(SHEETS) as SheetName[]).forEach(load);
    const t = setTimeout(() => (window.requestIdleCallback ? window.requestIdleCallback(all, { timeout: 4000 }) : all()), 2500);
    return () => clearTimeout(t);
  });

  // The sheet keeps its content while it slides away, so it does not empty on the way out.
  let last = $state<SheetName>('share');
  $effect(() => {
    if (session.sheet) last = session.sheet;
  });
  const name = $derived(session.sheet ?? last);
  $effect(() => load(name));
  const shown = $derived(SHEETS[name]);
  const Content = $derived(loaded[name]);
</script>

<Sheet open={session.sheet !== null} title={shown.title} onclose={() => (session.sheet = null)}>
  {#if Content}
    <Content {session} {viewer} />
  {/if}
</Sheet>
