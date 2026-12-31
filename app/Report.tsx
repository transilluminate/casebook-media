/** An ECG's report. If it's in German or Swedish, our guess at the English comes first, and says that's all it is; what was written is marked as such for a screen reader. */
import { inEnglish } from '../from/report.ts';

export function Report({ of }: { of: string }) {
  const e = inEnglish(of); if (!e) return <>Original report: {of}</>;
  return <>Our best guess in English: {e.says}<br />Original report: <span lang={e.lang}>{of.toLowerCase().replace(/\s+/g, ' ')}</span></>;
}
