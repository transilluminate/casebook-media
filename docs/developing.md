# For developers

[Back to the start](../README.md)

## Commands

| Command | What it does |
| --- | --- |
| `pnpm check` | Checks every item: its shape, licence, credit, and that its files are the ones it was marked on |
| `pnpm bring` | Brings in an item from PhysioNet, Casebook or the Clip studio. Run it bare to see how |
| `pnpm give <id>` | Prints an item as YAML: the same tree as its file |
| `pnpm convert` | Rewrites items kept in an older form. Not needed to open them |
| `pnpm demo` | Builds the [demo](https://transilluminate.org/casebook-media/) into `out/demo/`: no server, no models, saving only in the browser. GitHub does this on every push to `main` |
| `pnpm schema` | Writes `format/item.schema.json`, for tools not written in TypeScript |
| `pnpm verify` | Everything GitHub runs, before you push: types, items, tests, and the demo in a browser |
| `pnpm test`, `pnpm test:e2e`, `pnpm typecheck` | Tests, browser tests, types. GitHub doesn't run most of the browser tests, as some need the models: run those here |

## An item

A folder in `items/` with an `item.json` and its files. Three kinds: `image`, `clip` and `signal`. [The format](../format/SPEC.md) is written down in full.

- **Marks are a tree**, as in an SVG: shapes, and groups of them. Either can have a label.
- **A shape is in the thing's own terms.** On a picture or clip, fractions of its width and height. On a signal, lead, seconds and millivolts. So marks survive resizing, and can be redrawn on a monitor or a 12-lead.
- **Something that moves on a clip** keeps only the frames someone set by hand (`keys`). The rest is worked out by following the picture.
- **Every item carries its licence, its credit and its file's SHA-256.** Any change to its marks clears `checked`.

Allowed: CC0, CC BY, CC BY-SA, CC BY-NC, CC BY-NC-SA and ODC-By. Not NoDerivatives, since drawing on something makes a new version of it.

## Where things are

| Folder | |
| --- | --- |
| `format/` | What an item is, and the checks. Everything else depends on this; it depends on nothing here |
| `from/` | One file per source |
| `to/` | One file per place items go |
| `draw/` | Turns items into SVG strings. Works without a browser |
| `app/` | The editor |
| `items/` | The library. Yours, and saved as you work |
| `docs/` | The guides, and the README's pictures |

Colours, type and the shared controls come from [casebook-core](https://github.com/transilluminate/casebook-core), pinned in `package.json`. `app/styles.css` has only what's particular to this app.

To add a source, write a file in `from/` that returns an item. To add a destination, write one in `to/` that reads one.
