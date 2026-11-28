// Types for the parts of build-around.mjs the tests import, so what the script
// writes and what src/lib/data/around.ts reads are checked together.

type Feature = { properties?: Record<string, unknown>; geometry?: { type: string; coordinates: unknown } | null };

export declare const AROUND_VERSION: number;
export declare const DATASETS: Readonly<
  Record<'mrt' | 'schools' | 'care' | 'zones' | 'food' | 'parks' | 'carparks' | 'centres' | 'childcare' | 'kindergartens' | 'rail', { id: string; file: string }>
>;
/** [index into LINES, LTA's code, when LTA expects it, in LTA's words]. */
type PlannedLine = [line: number, code: string, when: string];
export declare const LINES_READ: string;
export declare const LINES: readonly { name: string; url: string }[];
export declare const PLANNED: Readonly<Record<string, PlannedLine[]>>;
export declare const NOT_LTA: readonly string[];
export declare const COMING: Readonly<Record<string, [line: number, when: string][]>>;
export declare const SAME_STATION: number;
export declare const CARPARK_WORDS: readonly string[];
export declare const LEVELS: readonly string[];

export declare function svy21ToLatLng(x: number, y: number): [number, number];
export declare function addressCase(text: string): string;
export declare function carparksOf(rows: Record<string, string>[]): {
  rows: [string, string, number, number, number, number, number, number, number, number, number, number][];
  words: Record<string, string[]>;
  skipped: string[];
};
export declare function hdbPositions(file: unknown): Map<string, [number, number]>;
export declare function levelsOf(row: Record<string, string>): number;
export declare function centreName(raw: string): string;
export declare function centreWhere(address: string, inHdb: boolean): string;
export declare function centresOf(
  rows: Record<string, string>[],
  hdb: Map<string, [number, number]>,
  ecda: Map<string, [number, number]>,
  care: Map<string, [number, number]>
): { rows: [string, number, number, number, number, number, string][]; unplaced: string[] };
export declare function pointsByPostal(features: Feature[], key: string): Map<string, [number, number]>;
export declare function stationKey(raw: unknown): string;
export declare function plannedOf(features: Feature[], exits: Feature[]): { rows: [string, number, number, [number, string][]][]; unknown: string[] };

export declare function titleCase(text: string): string;
export declare function stationName(raw: string): { name: string; line: string };
export declare function exitCode(raw: unknown): string;
export declare function parkName(raw: string): string | null;
export declare function foodName(raw: string): string;
export declare function schoolKey(name: string): string;
export declare function takesPrimaryOne(level: string): boolean;
export declare function latLng(coords: number[]): [number, number];
export declare function ringMiddle(geometry: { type: string; coordinates: unknown }): [number, number];
export declare function parseCsv(text: string): Record<string, string>[];
export declare function stationsOf(features: Feature[]): [string, string, [number, number, string][]][];
export declare function schoolsOf(
  rows: Record<string, string>[],
  care: Feature[],
  zones: Feature[]
): { rows: [string, number, number, number][]; missing: string[] };
export declare function foodOf(features: Feature[]): [string, number, number, number][];
export declare function parksOf(features: Feature[]): [string, number, number][];
