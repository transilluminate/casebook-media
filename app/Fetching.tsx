/** A model on its way: what it's doing, and the one button that matters. */
import { Download } from 'lucide-preact';
import type { Status, Stage } from './tracer.ts';

const MB = (n: number) => Math.round(n / 1e6);
/** What to say while it isn't ready. `why`: what it's for, before anyone has said yes to it. */
export const saying = (s: Status, why: string): string => (({
  unasked: 'Getting ready…', waking: 'Getting ready…', ready: '',
  absent: s.error ? `Not downloaded: ${s.error}.` : why,
  getting: `Downloading: ${MB(s.got)} of ${MB(s.total)} MB`,
  failed: 'Couldn’t start.',
}) satisfies Record<Stage, string>)[s.stage];
export function Fetching({ status, onDownload, onStart }: { status: Status; onDownload: () => void; onStart: () => void }) {
  return (
    <div class="offer">
      {status.stage === 'absent' && <button type="button" class="button button--small" onClick={onDownload}><Download size={16} aria-hidden="true" />Download ({MB(status.total)} MB)</button>}
      {status.stage === 'getting' && <progress max={status.total} value={status.got} aria-label="Downloading" />}
      {status.stage === 'failed' && <button type="button" class="button button--quiet button--small" onClick={onStart}>Try again</button>}
    </div>
  );
}
