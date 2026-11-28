# Blk

**A showflat for every flat.** Type a Singapore block address or drop in a floor plan, and walk through a true-to-scale model of that HDB flat: where the real sun falls, which walls HDB would let you remove, and a link you can send to the family chat.

Status: milestone 1 built. One hero flat (a typical 4-room BTO layout), walls that rise from the plan, three lenses (Space, Sun, Rules), walk mode and the real Singapore sun. Address lookup and other flat types come next.

- [Research brief](docs/01-research.md): where buyers, sellers and agents get stuck, what already exists, and which government data is usable today.
- [Product plan](docs/02-product-plan.md): what gets built, what does not, design direction, architecture and roadmap.

## Run it

```
npm install
npm run dev          # app at http://localhost:5173, engine harness at /dev.html
npm run build        # static site in dist/
npm run build:single # one self-contained HTML file in dist-single/
```

## Data and services

Blk needs no account, key or login with anyone. What it uses:

| What | From | When |
| --- | --- | --- |
| Every HDB block's footprint, postal code and SLA street code | data.gov.sg, HDB Existing Building | bundled: `npm run blocks` writes `public/blocks/` |
| Every block's street name | data.gov.sg, HDB Property Information, joined to the footprints (below) | bundled: `public/blocks/addresses.json` |
| Address search | the bundled address list, searched on the device | each keystroke; nothing typed is sent anywhere |
| A block's storeys, year and flats; its neighbours' heights | data.gov.sg, HDB Property Information | live, no key |
| Resale prices | data.gov.sg, Resale flat prices | live, no key |
| The street map under the block | OneMap map tiles (credited on screen) | live, no key |

**What broke on 28 November 2026.** OneMap's search API began answering `401 Unauthorized` to every request without a token. Blk used it to turn typed text and `?postal=` links into addresses, and to find the streets of a block's neighbours, so every block except the bundled demo stopped being reachable. Tokens are personal to a OneMap account and last three days, so a static site cannot hold one.

**How Blk was made independent of it.** HDB Existing Building gives each block a postal code and SLA's street code but no street name; HDB Property Information gives block numbers and street names but no postal code. Within one street code every block is on one street, and the code's letters spell that street (CLA... is CLEMENTI AVE, BUM... is JLN BT MERAH), so `npm run blocks` takes, for each street code, the street with those letters whose block numbers are the code's, and only where that is clear. Measured on 28 November 2026: 13,393 of the 13,509 blocks have a street (650 of 660 street codes match one street's block numbers exactly), none is claimed twice, and all 65 addresses known from elsewhere (the nine listings in our test set, the demo, and OneMap's own answers saved before the change) come out right. The other 116, four street codes of small houses in Pasir Ris with no record in HDB's list, have no street and are found by postal code. The list weighs 114 KB, 47 KB gzipped, loaded on the first keystroke.

**What a OneMap token would add, if it is ever wanted.** Nothing the product needs. A small proxy holding a token (`configureOneMap({ baseUrl })` in `src/lib/data/onemap.ts`, off by default) would let search name places that are not HDB blocks, such as a condominium or a school, instead of saying that no HDB block matches, and give estate names such as Clementi Cascadia.

Built on open data from data.gov.sg and OneMap. Not affiliated with HDB, CEA or any government agency.
