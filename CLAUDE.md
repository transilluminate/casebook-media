# Casebook Media

Marks up open-licence medical pictures, clips and ECGs for teaching, and puts them in Casebook (`../casebook`). TypeScript run by Node as it is, Preact, Vite's dev server. How it fits together: docs/developing.md.

## Commands

- `pnpm start`: the app, on 4748. **That's the owner's own, and often open: don't stop it, or start another on `items/`.** Try things on another port with a copy of the library: `MEDIA_ROOT=<folder with items/ in it>/ PORT=<n> pnpm start`
- **`pnpm verify`: everything CI runs. Run it before you push**: a push to `main` updates the live demo
- `pnpm test:e2e`: all the browser tests. Run it when you change `app/` or `draw/`. The ones for the models (anatomy, trace) are slow, are skipped unless `.cache/models` is there, and shouldn't run twice at once on one computer

## Rules

- `items/` is the owner's library, saved as they work. Change it only through the open page (its MCP server, `/mcp`), and never set `checked`: a clinician does that, and any change to the marks clears it.
- Tests that count on an item's marks have their own copy in `test/items/`: the real one will change.
- Work in a worktree (`git worktree add`), not the folder the app runs from: the browser tests won't start there while it's open. One thread looks after this repo: ask before pushing to `main`.
- Colours, type and shared controls come from casebook-core, pinned to a tag in package.json. To change one, change it there.
- Casebook draws an ECG's marks itself, by the rules in `draw/signal.ts` (which side arrows go, finding beats). Change those in both.
- Everything needs a licence that allows changes, a credit, and nothing that identifies a patient.
- WCAG 2.2 AA. British English, in plain words. As little text on the page as will do.
- Conventional commits: `feat:`, `fix:`, `design:`, `test:`, `docs:`, `items:`.
