import { packQuery } from '../ui/params';

/**
 * Blk inside Telegram, as a Mini App, with no script of Telegram's.
 *
 * Telegram opens a Mini App in its own web view and talks to it in plain
 * events (core.telegram.org/api/web-events): the app posts `web_app_*`
 * events to the client, the client calls back with events of its own.
 * telegram-web-app.js is only a wrapper round that, and Blk loads no
 * third-party code, so this file speaks the events directly, and does
 * nothing at all outside Telegram.
 *
 * What it does inside: says it is ready, takes the full height, stops a
 * vertical drag on the model from pulling the app closed, paints Telegram's
 * header and background in the page's own sky (Telegram's colours never
 * reach the interface), keeps the content clear of Telegram's safe areas,
 * shows Telegram's back button for Blk's own way back, and opens links the
 * way Telegram wants: t.me links in Telegram itself (its share-to-chat
 * screen needs no bot), anything else in the browser.
 *
 * With a bot (README, "Telegram"), VITE_TELEGRAM_APP names its Mini App,
 * "BotName/app", and a flat sent to Telegram becomes a link that opens it
 * inside Telegram: t.me/BotName/app?startapp=<the flat's query, packed>.
 */

type EventData = Record<string, unknown>;
type Handler = (data: EventData) => void;

interface TelegramWindow {
  TelegramWebviewProxy?: { postEvent(type: string, data: string): void };
  Telegram?: { WebView?: { receiveEvent?: (type: string, data: EventData) => void } };
  TelegramGameProxy?: { receiveEvent?: (type: string, data: EventData) => void };
  TelegramGameProxy_receiveEvent?: (type: string, data: EventData) => void;
}

/** Where Telegram's web clients live; events go to no other parent frame. */
const WEB_ORIGIN = 'https://web.telegram.org';
const KEY = 'blk.telegram';

/** The Mini App a bot serves, "BotName/app", when the owner has set one up. Empty: no bot yet. */
export const TELEGRAM_APP: string = (import.meta.env?.VITE_TELEGRAM_APP as string | undefined)?.trim() ?? '';

/** The launch parameters Blk uses: which client, and its version. Never tgWebAppData, which says who the person is. */
const KEPT = ['tgWebAppVersion', 'tgWebAppPlatform'];

/** Telegram's launch parameters, from the address (the hash, or the query on some clients) or this tab's earlier load. */
function launch(): URLSearchParams {
  const found = new URLSearchParams();
  for (const part of [location.hash.slice(1), location.search.slice(1)]) {
    for (const [k, v] of new URLSearchParams(part)) if (KEPT.includes(k)) found.set(k, v);
  }
  try {
    if (found.has('tgWebAppVersion')) sessionStorage.setItem(KEY, found.toString());
    else return new URLSearchParams(sessionStorage.getItem(KEY) ?? '');
  } catch {
    // No storage: this load's parameters are all there is.
  }
  return found;
}

const w = (typeof window !== 'undefined' ? window : {}) as Window & TelegramWindow;
const params = typeof location !== 'undefined' ? launch() : new URLSearchParams();
const framed = typeof window !== 'undefined' && window.parent !== window;

/**
 * True when Blk was opened as a Telegram Mini App: Telegram's apps inject their proxy, and its web clients frame Blk
 * (vercel.json lets only web.telegram.org frame it). The address alone never decides: a link that carries Telegram's
 * parameters, opened in a browser, is a plain page.
 */
export const inTelegram: boolean = !!w.TelegramWebviewProxy || (framed && params.has('tgWebAppVersion'));

/** The client's Mini App version, e.g. "8.0"; "6.0" when it does not say. */
const version = params.get('tgWebAppVersion') ?? '6.0';

/** Whether the client is at least this version: every event names the version it arrived in. */
export function atLeast(v: string): boolean {
  const a = version.split('.').map(Number);
  const b = v.split('.').map(Number);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] ?? 0) - (b[i] ?? 0);
    if (d) return d > 0;
  }
  return true;
}

/** Posts one event to the Telegram client, however this client takes them. Nothing outside Telegram. */
export function postEvent(type: string, data: EventData = {}): void {
  if (!inTelegram) return;
  try {
    if (w.TelegramWebviewProxy) w.TelegramWebviewProxy.postEvent(type, JSON.stringify(data));
    else if (framed) window.parent.postMessage(JSON.stringify({ eventType: type, eventData: data }), WEB_ORIGIN);
  } catch {
    // A client that refuses an event leaves the page as it was.
  }
}

const handlers = new Map<string, Set<Handler>>();

function receive(type: string, data: EventData): void {
  for (const h of handlers.get(type) ?? []) {
    try {
      h(data ?? {});
    } catch {
      // One handler's trouble is not the next one's.
    }
  }
}

/** Listens for one of the client's events; returns the way to stop. */
export function onEvent(type: string, h: Handler): () => void {
  if (!handlers.has(type)) handlers.set(type, new Set());
  handlers.get(type)!.add(h);
  return () => handlers.get(type)?.delete(h);
}

let started = false;

/** The page's colour for Telegram's header and background: the sky's middle stop, as the theme-color meta carries it. */
function skyColour(): string | null {
  const c = document.querySelector('meta[name="theme-color"]')?.getAttribute('content') ?? '';
  return /^#[0-9a-f]{6}$/i.test(c) ? c : null;
}

/**
 * Fits the page to Telegram, once, at start. Outside Telegram it does
 * nothing and returns at once.
 */
export function startTelegram(): void {
  if (!inTelegram || started) return;
  started = true;
  // The client calls these with its events: the mobile apps directly, the web app by message.
  const tg = (w.Telegram ??= {});
  tg.WebView ??= {};
  tg.WebView.receiveEvent = receive;
  w.TelegramGameProxy = { receiveEvent: receive };
  w.TelegramGameProxy_receiveEvent = receive;
  if (framed) {
    window.addEventListener('message', (e) => {
      if (e.source !== window.parent || typeof e.data !== 'string') return;
      try {
        const m = JSON.parse(e.data) as { eventType?: string; eventData?: EventData };
        if (m.eventType) receive(m.eventType, m.eventData ?? {});
      } catch {
        // Not one of Telegram's.
      }
    });
  }
  document.documentElement.dataset.telegram = '';

  // Telegram's safe areas, on top of the screen's own: its controls never cover the model's.
  const root = document.documentElement.style;
  const inset = { safe: { top: 0, bottom: 0, left: 0, right: 0 }, content: { top: 0, bottom: 0, left: 0, right: 0 } };
  const paint = () => {
    for (const side of ['top', 'bottom', 'left', 'right'] as const) {
      const px = Math.max(0, Number(inset.safe[side]) || 0) + Math.max(0, Number(inset.content[side]) || 0);
      root.setProperty(`--safe-${side[0]}`, `max(env(safe-area-inset-${side}, 0px), ${px}px)`);
    }
  };
  onEvent('safe_area_changed', (d) => {
    Object.assign(inset.safe, d);
    paint();
  });
  onEvent('content_safe_area_changed', (d) => {
    Object.assign(inset.content, d);
    paint();
  });

  // The page's sky for Telegram's own chrome, following the day into the night.
  let last = '';
  const tint = () => {
    const c = skyColour();
    if (!c || c === last) return;
    last = c;
    // A header in any colour came in 6.9 (before that, only Telegram's own theme keys); the background in 6.1.
    if (atLeast('6.9')) postEvent('web_app_set_header_color', { color: c });
    if (atLeast('6.1')) postEvent('web_app_set_background_color', { color: c });
    if (atLeast('7.10')) postEvent('web_app_set_bottom_bar_color', { color: c });
  };
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) new MutationObserver(tint).observe(meta, { attributes: true, attributeFilter: ['content'] });
  tint();

  postEvent('web_app_ready');
  postEvent('web_app_expand');
  // A drag on the model is a turn of the model, not a pull to close the app.
  if (atLeast('7.7')) postEvent('web_app_setup_swipe_behavior', { allow_vertical_swipe: false });
  if (atLeast('8.0')) {
    postEvent('web_app_request_safe_area');
    postEvent('web_app_request_content_safe_area');
  }
}

let back: (() => void) | null = null;
let backListening = false;

/** Shows Telegram's back button for Blk's own way back, or hides it with null. */
export function setTelegramBack(fn: (() => void) | null): void {
  if (!inTelegram || !atLeast('6.1')) return;
  const was = !!back;
  back = fn;
  if (!backListening) {
    backListening = true;
    onEvent('back_button_pressed', () => back?.());
  }
  if (was !== !!fn) postEvent('web_app_setup_back_button', { is_visible: !!fn });
}

/**
 * Opens a link: inside Telegram, a t.me link in Telegram itself and anything
 * else in the browser, as Telegram asks; outside it, in a new tab. Returns
 * false when the link could not be opened from here.
 */
export function openLink(url: string): boolean {
  if (inTelegram) {
    const u = new URL(url);
    if (u.hostname === 't.me' && atLeast('6.1')) postEvent('web_app_open_tg_link', { path_full: u.pathname + u.search });
    else postEvent('web_app_open_link', { url });
    return true;
  }
  return !!window.open(url, '_blank', 'noopener');
}

/**
 * A link to the flat that opens inside Telegram, when the owner has set up
 * the bot's Mini App; null until then, or if the flat's query is too long
 * for Telegram's start parameter (512 characters).
 */
export function miniAppLink(query: string): string | null {
  if (!/^[A-Za-z0-9_]{5,32}\/[A-Za-z0-9_]{3,30}$/.test(TELEGRAM_APP)) return null;
  const packed = packQuery(query);
  return packed === null ? null : `https://t.me/${TELEGRAM_APP}${packed ? `?startapp=${packed}` : ''}`;
}
