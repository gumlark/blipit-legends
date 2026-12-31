# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

**Ballgame** is a self-playing baseball simulator PWA. Users watch auto-played games and optionally enable **Manager Mode** to make real-time strategic decisions (steal, bunt, pinch-hit, defensive shift, IBB). The app is fully installable via Web App Manifest.

**Stack:** React 19 · TypeScript · Vite v7 · Vitest · Playwright · styled-components v6 · React Router v7 · RxDB v17 (IndexedDB) · Yarn Berry v4 · Node 24

## Commands

```bash
yarn dev                    # dev server at localhost:5173
yarn build                  # production build to dist/
yarn dev:deploy             # build + vite preview
yarn dev:help               # help site (help-site/) dev server
yarn build:help             # build the help into public/help/ (yarn build does this too)

yarn test                   # run all unit and integration tests once (Vitest)
yarn test src/path/file.test.ts   # run a single test file
yarn test -- --watch src/path/file.test.ts  # watch mode
yarn test:coverage          # unit and integration tests with coverage (90% lines/functions/statements, 80% branches)

yarn test:e2e               # build + run 8 normal Playwright projects (2 more are opt-in)
yarn test:e2e:ui            # Playwright interactive UI
yarn test:e2e:update-snapshots  # regenerate visual snapshots (must run inside Playwright Docker container)

yarn lint                   # ESLint
yarn lint:fix               # ESLint with auto-fix (also sorts imports)
yarn format                 # Prettier
yarn format:check           # Prettier check only
yarn typecheck              # TypeScript check for src/
yarn typecheck:e2e          # TypeScript check for e2e/
yarn packages:check         # Type-check and test workspace packages
yarn check:circular-deps    # Madge circular dependency analysis
```

The pre-commit hook (lint-staged) runs ESLint fix, Prettier, a type check and every unit test that the staged files can reach. It names the integration tests it leaves to GitHub ([details](CONTRIBUTING.md#what-runs-on-every-commit)).

A pull request that changes what players get needs a note in `.changes/`, and never edits the version. Merges go to staging, releases to blipit.net: "Versioning" in `CONTRIBUTING.md`.

Keep releases small and frequent: "Small releases" in [`AGENTS.md`](AGENTS.md#small-releases). The owner decides when one goes live. Read it before you open or merge a pull request.

## Detailed Reference Docs

| Doc                                           | Contents                                                                                                                                                                                  |
| --------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `docs/repo-layout.md`                         | Full directory tree, path aliases, feature ownership                                                                                                                                      |
| `docs/architecture.md`                        | Route architecture, auto-play scheduler, Manager Mode, notifications                                                                                                                      |
| `docs/rxdb-persistence.md`                    | RxDB setup, schema versioning/migrations, SaveStore/CustomTeamStore APIs                                                                                                                  |
| `docs/testing.md`                             | **Read before writing a test**: unit, integration or browser test, and the rules that keep the checks fast                                                                                |
| `docs/e2e-testing.md`                         | Playwright projects, helpers, `data-testid` reference, visual snapshots, CI                                                                                                               |
| `docs/style-guide.md`                         | **Consult before any new color, font size, or component** — owned by Sally (`bmad-agent-ux-designer`); color palette, typography, breakpoints, all button variants, forms, modals, tables |
| `packages/*/README.md`, `help-site/README.md` | **Read before changing that package** and keep up to date with it; deeper docs in `packages/*/docs/`                                                                                      |
| `docs/project-context.md`                     | **bmad persistent facts** — loaded by all bmad agents; routing table, critical code rules                                                                                                 |
| `.github/copilot-instructions.md`             | Technical gotchas, code conventions, full agent routing table                                                                                                                             |
| `.github/agents/README.md`                    | Agent routing guide — bmad agents + 3 operational specialists                                                                                                                             |
| `AGENTS.md`                                   | Thin routing pointer to all canonical agent sources                                                                                                                                       |

## Architecture

### Route Structure

Routes are defined in `src/router.tsx` using `createBrowserRouter`. `AppShell` is a pure layout component that passes navigation callbacks via outlet context — it does **not** mount the game persistently. The game lives at `/game` and mounts/unmounts with the route.

| Route                                        | Component                                                |
| -------------------------------------------- | -------------------------------------------------------- |
| `/`                                          | `HomeScreen`                                             |
| `/exhibition/new`                            | `ExhibitionSetupPage` — new game entry point             |
| `/game`                                      | `GamePage` — mounts on entry, unmounts on navigate-away  |
| `/game/league/:seasonGameId`                 | `LeagueGamePage` — one league game, back to its schedule |
| `/saves`                                     | `SavesPage`                                              |
| `/teams`, `/teams/new`, `/teams/:id/edit`    | `ManageTeamsScreen`                                      |
| `/help/…`                                    | Static Starlight site in `help-site/` (not React)        |
| `/stats/:teamId`, `/stats/players/:playerId` | Career stats pages                                       |

`InstructionsModal`, `SavesModal`, and `DecisionPanel` are lazy-loaded via `React.lazy()` in `GameControls/index.tsx`.

### Game engine and screens

`packages/engine` (`@blipit/engine`) plays every game, including skipped league games. It handles rules, player decisions and ball movement. Follow the layer boundaries in [the package README](packages/engine/README.md).

`src/features/gameplay/engineAdapter/` connects the engine to the app. `src/features/gameplay/context/` holds the screens’ state in React Context. A separate `logReducer` tracks play-by-play announcements. If the game cannot start, preserve progress and allow a retry.

Auto-play is driven by `useAutoPlayScheduler` — a speech-gated `setTimeout` loop that calls `handlePitch()` and pauses for Manager Mode decisions.

### Persistence

| What                                                  | Where                                                                       |
| ----------------------------------------------------- | --------------------------------------------------------------------------- |
| Previous save format + event log                      | RxDB (`saves` + `events` collections)                                       |
| Games + events                                        | RxDB (`engineGames` + `engineEvents` collections)                           |
| Custom teams                                          | RxDB (`teams` + `players` collections)                                      |
| Career stats                                          | RxDB (`completedGames`, `batterGameStats` + `pitcherGameStats` collections) |
| League seasons                                        | RxDB (`seasons`, `seasonTeams`, `seasonGames`, `seasonPlayerState`)         |
| UI preferences (speed, volume, managerMode, strategy) | `localStorage`                                                              |

The game keeper saves progress through `EngineGameStore`. See [saved games and conversion](docs/rxdb-persistence.md#saved-games-and-conversion) before changing how the app opens a previous save format. **RxDB schema changes MUST bump `version` and add a migration strategy** — same-version schema changes cause a DB6 hash mismatch for all existing users.

### Seeded Randomness

The engine stores the seed with the game. `draw(seed, key)` in `packages/engine/src/random/` returns the same number for a given seed and purpose. Never use `Math.random()` for simulation.

## Critical Code Conventions

- **Never import `GameContext` directly** — use the `useGameContext()` hook from `@feat/gameplay/context/index`.
- **Always import from `@feat/gameplay/utils/announce`** — `announce.ts` is a barrel re-export over `tts.ts` and `audio.ts`.
- **`Function` type is banned** — use explicit signatures: `(action: GameAction) => void`.
- **Options-hash for new functions with >2 non-`state`/`log` params** — use a named options interface with destructured defaults, not positional magic numbers.
- **Never write raw `@media` strings** — use `mq` helpers from `@shared/utils/mediaQueries`: `${mq.mobile}`, `${mq.desktop}`, `${mq.tablet}`, `${mq.notMobile}`. Breakpoints: mobile ≤768px, desktop ≥1024px.
- **Always use `dvh` not `vh`** for modal `max-height` — `vh` ignores browser chrome on mobile.
- **No IIFEs in JSX** — compute values as `const` before `return`; extract non-trivial blocks into named sub-components.
- **`React.FunctionComponent` with no type param** for zero-prop components (not `React.FunctionComponent<{}>`).
- **`import * as React from "react"`** — not the default import.
- **Styled-components transient props** — non-HTML props must use `$propName` prefix and be typed via generics: `styled.div<{ $active: boolean }>`.
- **Always use `mq` helpers** — before adding new visual tokens, consult `docs/style-guide.md`.
- **`@storage/*` alias** — import from `@storage/db`, `@storage/types`, `@storage/hash`, `@storage/generateId`, `@storage/saveIO`; never relative paths across directories.
- **`generateId.ts` is the only source of DB IDs** — use `generateTeamId()`, `generatePlayerId()`, `generateSaveId()`. Never `Date.now()` or `Math.random()` for IDs.
- **`fnv1a` hash from `@storage/hash`** (in `packages/league`, from its `base`) — never reimplement it.
- **Every package has its own README and docs** (`packages/*/README.md`, `packages/*/docs/`, `help-site/README.md`). Read them before you change the package, and update them in the same pull request. A new package gets a README; `yarn lint` fails without one. What goes in it: `CONTRIBUTING.md`, "Package docs".
- **Team, stat and season rules live in `packages/league`** (`@blipit/league`); the old paths in `src/` pass them on. See `docs/project-context.md`.
- **3D drawing code lives in `packages/scene3d`** (`@blipit/scene3d`): models, movements, ballpark, cameras. It imports nothing from the app; `packages/broadcast/src` reads the game and tells it what to draw. For future package moves, use `docs/repo-layout.md` and the package README in the checked-out branch.
- Run `yarn lint:fix` after adding imports to auto-sort them.

## Visits by Claude don't count

- Open `blipit.net` and `staging.blipit.net` with `?count=off`, in every new browser tab, so that the visit stays out of the players' numbers. Only to check the counting itself, use `?count=test&utm_source=setup_<word>`, in as few visits as that takes. How it works: `docs/analytics.md`, "Tests and AI visits".

## Testing Notes

For real-world rules, rates, equipment, movement or audio, use [realism research](.agents/skills/blipit-realism-research/SKILL.md) to search public sources and cite the evidence.

For gameplay footage, movement, body physics or an independent baseball audit, use the [baseball realism skills](docs/baseball-realism-review.md).

- Start with a unit test. Mock 3D, Rapier, whole games, the database and sound.
- A test that needs real parts is named `*.integration.test.ts`. Don't use the name to get past the guard. Draw 3D only in browser tests.
- Search for an existing test before you add one, and share played games.
- Never add a longer wait or a looser limit.
- Break the code once and see the new test fail. All the rules: [`docs/testing.md`](docs/testing.md).
- Tests sit next to their source files; `@test/testHelpers` for shared setup.
- E2E tests in `e2e/tests/` use `@playwright/test` against a `vite preview` build (production, not dev server).
- A test that opens a real database is an integration test. In it, import `fake-indexeddb/auto` at top of file, use `makeSaveStore(_createTestDb(getRxStorageMemory()))`.
- Visual regression snapshots must be regenerated inside the Playwright Docker container only.
- Do not use `@vitest/browser` for E2E tests — use Playwright in `e2e/`.
