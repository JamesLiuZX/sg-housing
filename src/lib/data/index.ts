/**
 * Blk's data layer: from a typed address to a block's footprint, facades,
 * facts and resale history, using open government data only. Addresses are
 * searched on the device, in the address list built from HDB's datasets.
 *
 *   const found = await searchAddress('440A Clementi Ave 3', { signal });
 *   if (found.status === 'ok') {
 *     const { block, facts, resales } = await lookupBlock(found.data.hits[0]);
 *     if (block.status === 'ok') facades(block.data.footprint);   // sides to tap
 *     // Neighbours' heights: what is known at once, then the rest as it arrives.
 *     if (block.status === 'ok') void lookupNeighbourHeights(block.data, { signal, onProgress });
 *   }
 *
 * Every async function resolves to a `Result` (ok, not-found, unavailable,
 * aborted) and never rejects, including offline and in the single-file
 * preview, where every request fails as `unavailable` with reason `network`.
 */

export type * from './types';

export { searchAddress, readQuery, findBlocks, PAGE_SIZE, type Query } from './search';
export { addressOfPostal, loadAddresses, type Address, type AddressBook } from './addresses';
export { configureOneMap, cleanQuery, type OneMapConfig } from './onemap';
export { loadBlock, loadBlockIndexInfo, configureBlocks, cleanPostal, toBlockFrame, type LoadBlockOptions } from './blocks';
export { facades, facadeFacing, bearingOf, outwardBearing, bearingDiff, type FacadeOptions } from './facades';
export {
  blockFacts,
  blockResales,
  configureDataGov,
  PROPERTY_SOURCE,
  RESALE_SOURCE,
  type DataGovConfig
} from './datagov';
export { townPrices, townRent, RENT_SOURCE, type TownPrices, type TownRent } from './datagov';
export { lookupBlock } from './lookup';
export { lookupAgent, readAgentQuery, registerLink, isCurrent, dateWords, configureCea, CEA_SOURCE, CEA_REGISTER, CEA_CHECK_ADVICE, type Salesperson, type AgentFound, type AgentQuery, type CeaConfig } from './cea';
export { knownNeighbourHeights, lookupNeighbourHeights, type NeighbourLookupOptions } from './neighbours';
export { lookupDemo, demoHit, isDemoHit, demoAround, DEMO_POSTAL, DEMO_TAKEN, type DemoLookup } from './demo';
export {
  loadAround,
  placesNear,
  bearingWords,
  distanceWords,
  configureAround,
  SCHOOL_BANDS,
  PIN_REACH,
  type AroundFile,
  type AroundSource,
  type Nearby,
  type Place,
  type PlaceKind
} from './around';
export {
  carParkWords,
  levelWords,
  CARPARK_REACH,
  CENTRE_REACH,
  PLANNED_REACH,
  type CarPark,
  type Centre,
  type LineToCome,
  type RailLine
} from './around';
export {
  loadLots,
  lotsNow,
  loadForecast,
  forecastAt,
  weatherWords,
  loadDengue,
  dengueAt,
  DENGUE_REACH,
  LIVE_SOURCES,
  sgClock,
  sgDay,
  sgNow,
  type LotsFeed,
  type LotsNow,
  type ForecastFeed,
  type Cluster,
  type DengueHere
} from './live';
export { hdbStreet, streetKey, hdbBlock } from './street';
export { MAX_ZOOM, TILE_PX, bundledMap, coverSquare, frameToPixel, fromWorldPixel, loadTile, loadTiles, pixelToFrame, rangeBounds, rangeRect, rectBounds, tileAt, tileUrl, tilesIn, toWorldPixel, type BundledMap, type MapStyle, type PixelRect, type TileId, type TileImage, type TileRange } from './tiles';
export { cacheClear as clearDataCache } from './cache';
export type { Manifest, ManifestSector } from './shard';
