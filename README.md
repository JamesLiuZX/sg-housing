# Blk

**A showflat for every flat.** Type a Singapore block address or drop in a floor plan, and walk through a true-to-scale model of that HDB flat: where the real sun falls, which walls HDB would let you remove, and a link you can send to the family chat.

Status, 28 November 2026: live at [blk-sg.vercel.app](https://blk-sg.vercel.app). Any HDB block found by address or postal code, on the device; the block in 3D on OneMap's street map among its real neighbours; nine typical layouts of Blk's own drawing; three lenses (Space; Sun, with the shade of the neighbouring blocks and, over windows on a common corridor, of the corridor above; Rules, with walls that come down); the block's resales, lease, buying rules and what is near it, each with its source; a flat sent as a link, questions for the agent, a shortlist on the device. What is not built yet is in the [product plan](docs/02-product-plan.md), section 10.

- [Research brief](docs/01-research.md): where buyers, sellers and agents get stuck, what already exists, and which government data is usable today.
- [Product plan](docs/02-product-plan.md): what gets built, what does not, design direction, architecture and roadmap.

## Run it

```
npm install
npm run dev          # app at http://localhost:5173, engine harness at /dev.html
npm run build        # static site in dist/, and the site's functions bundled into build/server/
npm run build:single # one self-contained HTML file in dist-single/
```

## Hosting

Blk is hosted on Vercel at [blk-sg.vercel.app](https://blk-sg.vercel.app): a static site and a few small functions.

**Deploying.** The Vercel project `blk-sg` is linked to this repository, so every push to `main` deploys itself, and every other branch gets a preview address of its own. To deploy by hand from a clean copy of the repository, with a Vercel token: `npx vercel@latest deploy --prod --token <token>`. `vercel.json` holds the rest: the build (`npm run build` on Node 22), the security headers and how long each kind of file is kept.

What the site runs:

| Address | What it is | Code |
| --- | --- | --- |
| `/` | The app, a static page. | `src/` |
| `/?postal=…` | The same page, with that flat's title, description and picture written in for the preview WhatsApp, Telegram and iMessage show of a link. | `middleware.js`, `api/_lib/page.ts` |
| `/api/og?postal=…` | That picture: 1200 × 630, drawn from the block's footprint, not a screenshot. | `api/_lib/og.ts`, `card.ts` |
| `/api/gov?ep=…` | A gateway to the data.gov.sg endpoints Blk reads and no others (`src/lib/data/gateway.ts`). It keeps each answer at Vercel's edge as long as that data allows, so one person's lookup serves the next and a busy day stays under data.gov.sg's limits. Wherever it is missing or cannot answer, the browser asks data.gov.sg directly, as it does in development and in the preview. | `api/_lib/gov.ts` |
| `/api/onemap` | OneMap search with the site's own OneMap account, only when one is set. | `api/_lib/onemap.ts` |

Settings, in the Vercel project's Environment Variables. Each takes effect at the next deployment.

| Variable | What it turns on |
| --- | --- |
| `DATAGOV_API_KEY` | Higher limits at data.gov.sg for the gateway (a key from data.gov.sg's developer portal). Without it the gateway asks as anyone does. |
| `ONEMAP_EMAIL`, `ONEMAP_PASSWORD` | Search for places that are not HDB blocks, such as a condominium, through OneMap (an account registered with OneMap). Both are needed. The site renews OneMap's three-day token itself and never sends it to the browser. A query the address list cannot answer then goes to OneMap, so the method sheet's "Your data" (`src/lib/ui/sheets/MethodSheet.svelte`) must say so before this is turned on. |
| `VITE_TELEGRAM_APP` | A flat sent to Telegram opens inside Telegram, as the Mini App (see Telegram below). |

With none of them set, everything works except search for places that are not HDB blocks.

Each function is a plain module in `api/_lib/` with its tests beside it. The files Vercel runs, `api/*.js` and `middleware.js`, are one-line wrappers over the bundle `npm run build` makes of those modules in `build/server/`: Vercel compiles functions but does not bundle them, and the app's own modules need a bundler.

## Data and services

Blk needs no account, key or login with anyone. What it uses:

| What | From | When |
| --- | --- | --- |
| Every HDB block's footprint, postal code and SLA street code | data.gov.sg, HDB Existing Building | bundled: `npm run blocks` writes `public/blocks/` |
| Every block's street name | data.gov.sg, HDB Property Information, joined to the footprints (below) | bundled: `public/blocks/addresses.json` |
| Address search | the bundled address list, searched on the device | each keystroke; nothing typed is sent anywhere |
| A block's storeys, year and flats; its neighbours' heights | data.gov.sg, HDB Property Information | live, no key |
| Resale prices, in the block and across its town | data.gov.sg, Resale flat prices | live, no key |
| The town's median rent | data.gov.sg, HDB's Median Rent by Town and Flat Type | live, no key |
| An agent's registration, when the person checks one | data.gov.sg, CEA Salesperson Information | live, no key |
| What is near: MRT stations and planned ones, schools, pre-schools, hawker centres, parks, car parks | data.gov.sg datasets of LTA, MOE, MSF, ECDA, NEA, NParks, HDB and URA (credited in the method sheet) | bundled: `npm run around` writes `public/around/` |
| Car park lots free now, the two-hour forecast, dengue clusters | data.gov.sg, HDB and NEA's real-time data | live, no key |
| The street map under the block | OneMap map tiles (credited on screen) | live, no key |

On Blk's own site every data.gov.sg request goes through its gateway (`/api/gov`, Hosting above), which allows only the endpoints in `src/lib/data/gateway.ts`; elsewhere the browser asks data.gov.sg directly.

**What broke on 28 November 2026.** OneMap's search API began answering `401 Unauthorized` to every request without a token. Blk used it to turn typed text and `?postal=` links into addresses, and to find the streets of a block's neighbours, so every block except the bundled demo stopped being reachable. Tokens are personal to a OneMap account and last three days, so a static site cannot hold one.

**How Blk was made independent of it.** HDB Existing Building gives each block a postal code and SLA's street code but no street name; HDB Property Information gives block numbers and street names but no postal code. Within one street code every block is on one street, and the code's letters spell that street (CLA... is CLEMENTI AVE, BUM... is JLN BT MERAH), so `npm run blocks` takes, for each street code, the street with those letters whose block numbers are the code's, and only where that is clear. Measured on 28 November 2026: 13,393 of the 13,509 blocks have a street (650 of 660 street codes match one street's block numbers exactly), none is claimed twice, and all 65 addresses known from elsewhere (the nine listings in our test set, the demo, and OneMap's own answers saved before the change) come out right. The other 116, four street codes of small houses in Pasir Ris with no record in HDB's list, have no street and are found by postal code. The list weighs 114 KB, 47 KB gzipped, loaded on the first keystroke.

**What a OneMap token would add, if it is ever wanted.** Nothing the product needs. A small proxy holding a token (`configureOneMap({ baseUrl })` in `src/lib/data/onemap.ts`, off by default) would let search name places that are not HDB blocks, such as a condominium or a school, instead of saying that no HDB block matches, and give estate names such as Clementi Cascadia.

## Telegram

Blk already runs as a Telegram Mini App, with no script of Telegram's: `src/lib/share/telegram.ts` speaks Telegram's web events directly and does nothing outside Telegram. Opened inside Telegram, Blk takes the full height, keeps a drag on the model from pulling the app closed, paints Telegram's header in its own sky, keeps clear of Telegram's safe areas, gives Telegram's back button its own way back, and sends a flat with Telegram's own chat picker. What needs a bot has to be set up by you, in Telegram, once:

1. **Make the bot.** In Telegram open [@BotFather](https://t.me/BotFather), send `/newbot`, name it `Blk`, and give it a username that ends in `bot`, for example `BlkFlatBot`. BotFather replies with a token. Blk never needs it: keep it out of this repository.
2. **Give the bot the Mini App.** Send `/newapp` to @BotFather and pick the bot. When asked, give the title `Blk`; a one-line description (`Any HDB block in 3D, with its real sun and the walls you can take down.`); the 640 × 360 picture `public/telegram-app.jpg`; `/empty` for the GIF; the web app address `https://blk-sg.vercel.app/`; and a short name, for example `flat`. The app opens at `https://t.me/BlkFlatBot/flat`.
3. **Tell Blk the app's name**, so a flat sent to Telegram opens inside Telegram instead of the browser. In the Vercel project's Environment Variables, add `VITE_TELEGRAM_APP` with the value `BlkFlatBot/flat`, for Production and Preview, and deploy again.

   From the next deploy, the Telegram button sends `https://t.me/BlkFlatBot/flat?startapp=…`, the flat's link packed into Telegram's start parameter (`packQuery` in `src/lib/ui/params.ts`), and Blk opens on that same view.
4. **A menu button, if you want one.** In @BotFather: `/mybots`, the bot, Bot Settings, Menu Button, then the same address and a label such as `Open Blk`.

Not built, because each needs the bot's token on a server: the bot answering messages, inline mode (typing `@BlkFlatBot 440A Clementi` in any chat), and sending the share picture into a chat through the bot. A link to a flat already shows that flat in its preview, in Telegram as everywhere else (Hosting, above).

Built on open data from data.gov.sg and OneMap. Not affiliated with HDB, CEA or any government agency.
