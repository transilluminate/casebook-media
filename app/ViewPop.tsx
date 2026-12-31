/** How it's looked at: how big, and for a clip, a few other ways. A trackpad or a wheel does the first without it. */
import { Pop } from 'casebook-core';
import { ChevronDown, Minus, Plus } from 'lucide-preact';
import { CLOSEST, FURTHEST } from './Stage.tsx';
import { VIEWS, type View } from './clip.ts';

export function ViewPop({ zoom, onZoom, onCloser, clip }: {
  zoom: number; onZoom: (z: number) => void; onCloser: (yes: boolean) => void;
  clip: { view: View; gain: number; mix: number; ghost: boolean; onView: (v: View) => void; onGain: (g: number) => void; onMix: (m: number) => void; onGhost: (on: boolean) => void } | null;
}) {
  const size = `${Math.round(zoom * 100)}%`;
  return (
    <Pop name={`View, ${size}`} label={<><span class="bar__size">{size}</span><ChevronDown size={14} aria-hidden="true" /></>}>
      <div class="ops ops--fill" role="group" aria-label="Zoom">
        <button type="button" class="tool" aria-label="Smaller" title="Smaller (−)" disabled={zoom <= FURTHEST} onClick={() => onCloser(false)}><Minus size={18} aria-hidden="true" /></button>
        <button type="button" class="tool" title="0" onClick={() => onZoom(1)}>Fit</button>
        <button type="button" class="tool" aria-label="Bigger" title="Bigger (+)" disabled={zoom >= CLOSEST} onClick={() => onCloser(true)}><Plus size={18} aria-hidden="true" /></button>
      </div>
      {clip && <>
        <label class="option"><input type="checkbox" checked={clip.ghost} onChange={(e) => clip.onGhost(e.currentTarget.checked)} />Ghost of last frame</label>
        <label class="label" for="look">Look at</label><select id="look" class="input input--small" value={clip.view} onChange={(e) => clip.onView(e.currentTarget.value as View)}>{VIEWS.map(([v, name]) => <option key={v} value={v}>{name}</option>)}</select>
        <label class="label" for="gain">Brighten</label><input id="gain" type="range" min={0} max={1} step={0.05} value={clip.gain} onInput={(e) => clip.onGain(Number(e.currentTarget.value))} />
        <label class="label" for="mix">Drawn anatomy</label><input id="mix" type="range" min={0} max={1} step={0.02} value={clip.mix} onInput={(e) => clip.onMix(Number(e.currentTarget.value))} />
      </>}
    </Pop>
  );
}
