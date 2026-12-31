type P = [number, number];
export interface Level { g: Float32Array; w: number; h: number }
/** What the tracker needs to know of an outline: the format's own fields. */
export interface Followed { closed: boolean; moves: 'bend' | 'whole' | 'still'; keys: Record<string, P[]>; hidden?: number[] | undefined }
/** The frames that are kept, and whether the last leads back into the first. */
export interface Loop { first: number; last: number; round: boolean }
export const PER: number;
export function curve(points: P[], closed: boolean): P[];
export function resample(path: P[], n: number, closed: boolean): P[];
export function matchTo(drawn: P[], old: P[], closed: boolean): P[];
export function pyramid(rgba: Uint8ClampedArray, w: number, h: number, levels?: number): Level[];
export function track(pyr: Level[][], mark: Followed, loop?: Loop | null): P[][];
export function controls(curve: P[], closed: boolean): P[];
export function size(path: P[]): [long: number, across: number];
