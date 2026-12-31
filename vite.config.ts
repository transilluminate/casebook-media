import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { items } from './app/server.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
export default defineConfig(({ mode }) => ({
  root: 'app',
  base: './', // so the demo works from any folder of any site
  publicDir: false,
  server: { host: '127.0.0.1', port: Number(process.env.PORT ?? 4748), strictPort: true, open: false,
    // Lets the tracing model use more than one processor core, where there's no graphics chip for it.
    headers: { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp' } },
  build: { outDir: '../out/demo', emptyOutDir: true },
  // Built from its source, with the one copy of Preact.
  optimizeDeps: { exclude: ['casebook-core'] },
  resolve: { dedupe: ['preact', 'lucide-preact'] },
  oxc: { jsx: { runtime: 'automatic', importSource: 'preact' } },
  plugins: [items(process.env.MEDIA_ROOT ?? here, fileURLToPath(new URL('.cache/', import.meta.url)), mode === 'demo')],
}));
