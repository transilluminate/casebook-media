export interface Frames { w: number; h: number; frames: Uint8ClampedArray[]; /** Of each frame, in hundredths of a second. */ delays: number[] }
export function decode(reader: new (bytes: Uint8Array) => unknown, bytes: Uint8Array): Frames & { fps: number };
export function encode(writer: new (out: Uint8Array, w: number, h: number, how: { loop: number }) => unknown, clip: Frames): Uint8Array;
