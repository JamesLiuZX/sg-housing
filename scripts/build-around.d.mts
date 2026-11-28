// Types for the parts of build-around.mjs the tests import, so what the script
// writes and what src/lib/data/around.ts reads are checked together.

type Feature = { properties?: Record<string, unknown>; geometry?: { type: string; coordinates: unknown } | null };

export declare const AROUND_VERSION: number;
export declare const DATASETS: Readonly<Record<'mrt' | 'schools' | 'care' | 'zones' | 'food' | 'parks', { id: string; file: string }>>;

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
