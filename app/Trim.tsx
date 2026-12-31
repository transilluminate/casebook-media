/** Which frames of a clip play: the best ways to go round it, and how well the ends meet. */
import { useEffect, useRef } from 'preact/hooks';
import { SLIGHT, SMOOTH } from '../draw/loop.ts';
import type { Clip, Span } from './clip.ts';

/** A heart rate, so what comes round is a beat. */
const isBeat = (s: number) => s > 0.35 && s < 1.6;
/** The ways to offer, best known by how many beats they are. */
export const waysOf = (clip: Clip): { name: string; span: Span }[] => {
  const { rounds } = clip.loops, what = rounds[0] && isBeat((rounds[0][1] - rounds[0][0] + 1) / clip.fps) ? 'beat' : 'cycle';
  return [...rounds.map((span, i) => ({ name: `${i + 1} ${what}${i ? 's' : ''}`, span })), { name: 'Whole clip', span: [0, clip.frames.length - 1] as Span }];
};
export const joinOf = (clip: Clip, span: Span) => { const j = clip.loops.jump(...span); return j <= SMOOTH ? 'Loops smoothly' : j <= SLIGHT ? 'Slight jump' : 'Jumps'; };
export const lengthOf = (clip: Clip, [a, b]: Span) => `${b - a + 1} frames, ${((b - a + 1) / clip.fps).toFixed(1)} s`;

export function Trim({ clip, span, crop: [x, y, w, h], onSpan, onDone, onCancel }: { clip: Clip; span: Span; crop: readonly number[]; onSpan: (s: Span) => void; onDone: () => void; onCancel: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null), ways = waysOf(clip), join = joinOf(clip, span), W = Math.round(w! * clip.w), H = Math.round(h! * clip.h);
  // One end in orange and the other in blue, on top of each other: what's the same in both comes out grey.
  useEffect(() => {
    const g = canvas.current!.getContext('2d')!, [p, q] = clip.ends(span).map((f) => clip.picture('clip', f).getContext('2d')!.getImageData(Math.round(x! * clip.w), Math.round(y! * clip.h), W, H).data) as [Uint8ClampedArray, Uint8ClampedArray], im = g.createImageData(W, H);
    for (let i = 0; i < im.data.length; i += 4) { const a = (p[i]! + p[i + 1]! + p[i + 2]!) / 3, b = (q[i]! + q[i + 1]! + q[i + 2]!) / 3; im.data[i] = a; im.data[i + 1] = (a + b) / 2; im.data[i + 2] = b; im.data[i + 3] = 255; }
    g.putImageData(im, 0, 0);
  }, [span.join()]);
  return (
    <section class="details" aria-labelledby="trim-title">
      <div class="panel__head"><h2 id="trim-title">Trim</h2><span class="quiet trim__long">{lengthOf(clip, span)}</span></div>
      <div class="trim__ways" role="group" aria-label="Loops found">{ways.map((o) => <button key={o.name} type="button" class="tool" aria-pressed={o.span.join() === span.join()} onClick={() => onSpan(o.span)}>{o.name}</button>)}</div>
      {ways.length === 1 && <p class="quiet">Nothing in it repeats.</p>}
      <figure class="trim__join"><canvas ref={canvas} width={W} height={H} aria-hidden="true" /><figcaption><strong role="status">{join}</strong><span class="quiet"><span class="trim__key trim__key--first" />First <span class="trim__key trim__key--last" />Last. Grey where they match.</span></figcaption></figure>
      <div class="panel__go"><button type="button" class="button" onClick={onDone}>Done</button><button type="button" class="button button--quiet" onClick={onCancel}>Cancel</button></div>
    </section>
  );
}
