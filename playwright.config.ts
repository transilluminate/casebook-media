import { defineConfig } from '@playwright/test';
/** Drives the real app over a copy of items/, so nothing you've marked up is touched. */
export default defineConfig({
  testDir: 'test/e2e', fullyParallel: false, workers: 1, reporter: 'line',
  use: { baseURL: 'http://127.0.0.1:4790', viewport: { width: 1360, height: 860 } },
  webServer: { command: 'rm -rf .cache/e2e && mkdir -p .cache/e2e && cp -R items .cache/e2e/items && MEDIA_ROOT="$PWD/.cache/e2e/" PORT=4790 pnpm start', url: 'http://127.0.0.1:4790', reuseExistingServer: false },
});
