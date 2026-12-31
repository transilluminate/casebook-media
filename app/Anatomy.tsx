/** What the X-ray model has found is listed among the marks (Tree.tsx). This is which part of the body to look for, and how sure it must be. */
import { X } from 'lucide-preact';
import { REGIONS, type Found } from '../draw/anatomy.ts';

export function Anatomy({ all, left, region, guess, least, onRegion, onLeast, onClose }: { /** All it saw in this part of the body. */ all: Found[]; /** How many are still to add. */ left: number; region: string; guess: string; least: number; onRegion: (r: string) => void; onLeast: (n: number) => void; onClose: () => void }) {
  return (
    <section class="anatomy" aria-labelledby="anatomy-title">
      <div class="panel__head"><h2 id="anatomy-title">Detected</h2>
        <button type="button" class="tool" aria-label="Hide what was detected" title="Hide" onClick={onClose}><X size={18} aria-hidden="true" /></button></div>
      <div class="anatomy__ask">
        <label for="body-part" class="visually-hidden">Body part</label><select id="body-part" class="input input--small" value={region} onChange={(e) => onRegion(e.currentTarget.value)}>{Object.entries(REGIONS).map(([id, r]) => <option key={id} value={id}>{r.name}{id === guess && region !== guess ? ' (detected)' : ''}</option>)}</select>
        <label for="least">Confidence</label><span class="anatomy__least"><input id="least" type="range" min={50} max={95} step={5} value={least} aria-valuetext={`${least}% or more`} onInput={(e) => onLeast(Number(e.currentTarget.value))} /><span aria-hidden="true">{least}%+</span></span>
      </div>
      {!left && <p class="quiet anatomy__note">{all.length ? 'Nothing left to add.' : 'Nothing found for this body part.'}</p>}
    </section>
  );
}
