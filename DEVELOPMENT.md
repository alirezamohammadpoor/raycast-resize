# Development

Local development uses [Bun](https://bun.sh) as the package manager and script runner. The Raycast Store still builds with npm, so `package-lock.json` stays in the repo and is kept in sync with `bun.lock`.

## Setup

```sh
brew install oven-sh/bun/bun   # or: curl -fsSL https://bun.sh/install | bash
bun install
bun run dev                    # ray develop
```

## Scripts

| Command                | What it does                                                          |
| ---------------------- | --------------------------------------------------------------------- |
| `bun run dev`          | `ray develop`, hot-reloads the extension in Raycast                   |
| `bun run build`        | `ray build -e dist`, the same distribution build the store runs       |
| `bun run lint`         | `ray lint` (manifest, icons, ESLint, Prettier)                        |
| `bun run fix-lint`     | `ray lint --fix`                                                      |
| `bun run typecheck`    | `tsc --noEmit`                                                        |
| `bun run simulate`     | Runs `scripts/simulate-cycle-devtools.ts` (Bun runs TypeScript as-is) |
| `bun run lockfile:npm` | Regenerates `package-lock.json` from `package.json` for the store     |

## Adding or upgrading dependencies

1. `bun add <pkg>` (or `bun add -d <pkg>`), which updates `bun.lock`.
2. `bun run lockfile:npm`, which updates `package-lock.json` without touching `node_modules`. This needs npm, which comes with Node.
3. Commit both lockfiles.

## Why npm is still around

Raycast's store guidelines ask for npm: "Please use `npm` for installing dependencies and include `package-lock.json` in your pull request", and their CI builds and publishes with npm ([Prepare an extension for store](https://developers.raycast.com/basics/prepare-an-extension-for-store)). So:

- `store-pr-chrome-viewport.patch` carries `package-lock.json` and never `bun.lock`. `scripts/sync-store-pr.sh` refuses to run if a Bun lockfile ends up in the patch.
- `bun run publish` still calls `npx @raycast/api@latest publish`, so a direct publish matches what the store expects.
