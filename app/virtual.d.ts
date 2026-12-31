declare module 'virtual:items' {
  import type { Item } from '../format/schema.ts';
  /** null when a server has them. files: "<id>/<file>" to a data: address. */
  const items: { items: Item[]; files: Record<string, string> } | null;
  export default items;
}
declare module 'omggif' { export class GifReader { constructor(bytes: Uint8Array); width: number; height: number; numFrames(): number; frameInfo(i: number): { delay: number }; decodeAndBlitFrameRGBA(i: number, into: Uint8ClampedArray): void } export class GifWriter { constructor(buf: Uint8Array, w: number, h: number, how: { loop?: number; palette?: number[] }); addFrame(x: number, y: number, w: number, h: number, pixels: number[], how: { delay?: number }): number; end(): number } }
declare module '*.css';
