import { defineConfig } from '@playwright/test';
import { APP, DEMO } from './test/ports.ts';

const port = (url: string) => new URL(url).port;
/** Drives the real app over a copy of items/, so nothing you've marked up is touched. */
export default defineConfig({
  testDir: 'test/e2e', fullyParallel: false, workers: 1, reporter: 'line',
  use: { baseURL: APP, viewport: { width: 1360, height: 860 } },
  // A copy of the library, with test/items in place of the ones the tests count on: the real ones are there to be changed. Nor has the X-ray model looked at any yet.
  webServer: [{ command: `rm -rf .cache/e2e && mkdir -p .cache/e2e && cp -R items .cache/e2e/items && cp -R test/items/. .cache/e2e/items && rm -f .cache/e2e/items/*/detected.json && MEDIA_ROOT="$PWD/.cache/e2e/" PORT=${port(APP)} pnpm start`, url: APP, reuseExistingServer: false },
  // The demo, from a folder, as GitHub serves it.
  { command: `pnpm demo && pnpm exec vite preview --mode demo --base /casebook-media/ --port ${port(DEMO)} --strictPort`, url: DEMO, reuseExistingServer: false }],
});
