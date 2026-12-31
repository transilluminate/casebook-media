/** An ECG's report: in English first if it's in German or Swedish, with what was written under it, marked as such for a screen reader. */
import { inEnglish } from '../from/report.ts';

export function Report({ of }: { of: string }) {
  const e = inEnglish(of); if (!e) return <>Report: {of}</>;
  return <>Report: {e.says}<br />In {e.lang === 'de' ? 'German' : 'Swedish'}: <span lang={e.lang}>{of.toLowerCase().replace(/\s+/g, ' ')}</span></>;
}
