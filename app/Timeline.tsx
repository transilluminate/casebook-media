/** A clip's frames along the bottom: play, step or scrub, trim it, and see where outlines were set by hand and which frames they're on. */
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-preact';
import { useEffect, useRef } from 'preact/hooks';
import type { Clip, Span } from './clip.ts';

/** `span`: the frames on the strip. `cut`: while it's being trimmed, those to keep. `on`: the frames what's chosen is there for, and its colour. */
export function Timeline({ clip, crop, span: [first, last], cut: trim, on, frame, playing, keys, onFrame, onStep, onPlay, onCut, onOn }: {
  clip: Clip; crop: readonly number[]; span: Span; cut: Span | null; on: { span: Span; colour: string } | null; frame: number; playing: boolean; keys: number[];
  onFrame: (f: number) => void; onStep: (by: 1 | -1) => void; onPlay: () => void; onCut: (s: Span, at: number) => void; onOn: (s: Span, at: number) => void;
}) {
  const strip = useRef<HTMLCanvasElement>(null), n = last - first + 1, set = keys.includes(frame), at = (f: number) => `${(100 * (f - first)) / (n - 1)}%`;
  useEffect(() => {
    const c = strip.current!, draw = () => {
      const r = c.getBoundingClientRect(), d = devicePixelRatio; if (!r.width) return;
      c.width = r.width * d; c.height = r.height * d;
      const g = c.getContext('2d')!, [x, y, w, h] = crop as [number, number, number, number], tall = c.height, wide = (tall * w * clip.w) / (h * clip.h), m = Math.max(1, Math.round(c.width / wide));
      for (let i = 0; i < m; i++) g.drawImage(clip.picture('clip', first + Math.round(((n - 1) * (i + 0.5)) / m - 0.001)), x * clip.w, y * clip.h, w * clip.w, h * clip.h, (i * c.width) / m, 0, c.width / m + 1, tall);
    };
    const o = new ResizeObserver(draw); o.observe(c); return () => o.disconnect();
  }, [clip, first, last]);
  /** The part of the strip that's picked out: what's kept, or when what's chosen is there. It takes two frames to make a clip, but one's enough to be seen on. */
  const cut: Span | null = trim ?? (on && [Math.max(first, Math.min(last, on.span[0])), Math.max(first, Math.min(last, on.span[1]))]), least = trim ? 1 : 0, never = !trim && !!on && (on.span[0] > last || on.span[1] < first);
  /** One end moved, never past the other. An end that's off the strip stays there till it's moved. */
  const end = (which: 0 | 1, f: number) => { const s: Span = which ? [cut![0], Math.max(cut![0] + least, Math.min(last, f))] : [Math.max(first, Math.min(cut![1] - least, f)), cut![1]]; if (trim) onCut(s, s[which]); else if (s[which] !== cut![which]) onOn(which ? [on!.span[0], s[1]] : [s[0], on!.span[1]], s[which]); };
  const handle = (which: 0 | 1) => <span key={which} class={`timeline__end timeline__end--${which ? 'last' : 'first'}`} style={{ left: at(cut![which]) }} role="slider" tabIndex={0} aria-label={trim ? (which ? 'Last frame' : 'First frame') : which ? 'On show until' : 'On show from'} aria-valuemin={(which ? cut![0] + least : first) + 1} aria-valuemax={(which ? last : cut![1] - least) + 1} aria-valuenow={cut![which] + 1} aria-valuetext={`Frame ${cut![which] + 1}`}
    onKeyDown={(e) => { const by = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -5, PageUp: 5, Home: -n, End: n }[e.key]; if (!by || e.metaKey || e.ctrlKey || e.altKey) return; e.preventDefault(); end(which, cut![which] + by); }}
    onPointerDown={(e) => { if (e.button) return; e.preventDefault(); e.currentTarget.focus(); e.currentTarget.setPointerCapture(e.pointerId); end(which, cut![which]); }}
    onPointerMove={(e) => { if (!e.currentTarget.hasPointerCapture(e.pointerId)) return; const r = strip.current!.getBoundingClientRect(); end(which, first + Math.round(((e.clientX - r.left) / r.width) * (n - 1))); }} />;
  return (
    <div class="timeline">
      <button type="button" class="tool timeline__play" onClick={onPlay}>{playing ? <Pause size={18} aria-hidden="true" /> : <Play size={18} aria-hidden="true" />}{playing ? 'Pause' : 'Play'}</button>
      <button type="button" class="tool" aria-label="Previous frame" title="Previous frame (←)" onClick={() => onStep(-1)}><ChevronLeft size={18} aria-hidden="true" /></button>
      <button type="button" class="tool" aria-label="Next frame" title="Next frame (→)" onClick={() => onStep(1)}><ChevronRight size={18} aria-hidden="true" /></button>
      <div class={`timeline__strip${!trim && on ? ' timeline__strip--on' : ''}`} style={!trim && on ? { '--tone': on.colour } : undefined}>
        <canvas ref={strip} aria-hidden="true" />
        {never ? <span class="timeline__off" style={{ left: 0, right: 0 }} /> : cut && <><span class="timeline__off" style={{ left: 0, width: at(cut[0]) }} /><span class="timeline__off" style={{ left: at(cut[1]), right: 0 }} /><span class="timeline__kept" style={{ left: at(cut[0]), width: `${(100 * (cut[1] - cut[0])) / (n - 1)}%` }} /></>}
        <span class="timeline__head" style={{ left: at(frame) }} />
        <input type="range" min={first} max={last} value={frame} aria-label="Frame" aria-valuetext={`Frame ${frame - first + 1} of ${n}${set ? ', set by hand' : ''}`} onInput={(e) => onFrame(Number(e.currentTarget.value))} />
        {cut && !never && [handle(0), handle(1)]}
        {keys.filter((k) => k >= first && k <= last).map((k) => <button key={k} type="button" class="timeline__key" style={{ left: at(k) }} aria-label={`Set by hand on frame ${k - first + 1}: go there`} title={`Set by hand on frame ${k - first + 1}`} aria-current={k === frame ? 'true' : undefined} onClick={() => onFrame(k)} />)}
      </div>
      <span class="timeline__at">{frame - first + 1} / {n}</span>
    </div>
  );
}
