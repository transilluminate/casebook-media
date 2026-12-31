/** One of a few, side by side. The one that's on is in bold, and there's always room for that, so choosing one doesn't shift the rest. */
export function Segmented<T extends string | number>({ name, of, value, onChange }: { name: string; of: readonly (readonly [T, string])[]; value: T; onChange: (v: T) => void }) {
  return <div class="segmented">{of.map(([v, words]) => <label key={v}><input type="radio" name={name} checked={value === v} onChange={() => onChange(v)} /><span data-words={words}>{words}</span></label>)}</div>;
}
