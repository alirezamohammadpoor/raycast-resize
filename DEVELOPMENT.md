# Development

This extension is built and run locally with [Bun](https://bun.sh). `bun.lock` is the only lockfile.

## Setup

```sh
brew install oven-sh/bun/bun   # or: curl -fsSL https://bun.sh/install | bash
bun install
bun run dev                    # ray develop, loads the extension into Raycast
```

## Installing without dev mode

`bun run install-local` runs one `ray develop` build, which imports the extension into Raycast and writes it to `~/.config/raycast/extensions/chrome-viewport`, then stops the dev server. Raycast keeps the extension after the server stops ("The extension stays in Raycast", per [Create your first extension](https://developers.raycast.com/basics/create-your-first-extension)). Use `bun run dev` only while you're changing code.

## Dia helper

Dia is resized by a small Swift program, `helper/main.swift`, which `scripts/build-helper.sh` compiles to `assets/dia-resize` (not committed). `dev`, `build` and `install-local` run that script for you; it needs a Swift compiler (`xcode-select --install`). If the helper is missing or fails, the extension falls back to the slower osascript path in `src/accessibility.ts`. The two must keep the same sizing rules.

Timings and how they were taken are in `bench/`.

## Scripts

| Command                 | What it does                                                             |
| ----------------------- | ------------------------------------------------------------------------ |
| `bun run dev`           | `ray develop`, hot-reloads the extension in Raycast                      |
| `bun run build`         | `ray build -e dist`                                                      |
| `bun run lint`          | `ray lint` (manifest, icons, ESLint, Prettier)                           |
| `bun run fix-lint`      | `ray lint --fix`                                                         |
| `bun run typecheck`     | `tsc --noEmit`                                                           |
| `bun run simulate`      | Runs `scripts/simulate-cycle-devtools.ts` (Bun runs TypeScript as-is)    |
| `bun run install-local` | Builds and imports into Raycast, then stops (no dev server left running) |

Add dependencies with `bun add <pkg>` (or `bun add -d <pkg>` for dev tools) and commit `bun.lock`.
