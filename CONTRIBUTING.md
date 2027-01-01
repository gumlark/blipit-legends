# Contributing to Ballgame

Thanks for your interest in contributing! This guide covers everything you need to get started.

> **Note:** `.github/copilot-instructions.md` is a Copilot/AI-agent-specific index. This file (`CONTRIBUTING.md`) is the human contribution guide.

---

## Project overview

**Ballgame** is a self-playing baseball simulator — a React/TypeScript PWA that auto-plays a full 9-inning game pitch by pitch, with optional Manager Mode for strategic decisions. It runs entirely in the browser with no backend.

---

## Prerequisites

- **Node 24.x** (see `.nvmrc`)
- **Yarn Berry v4** (`corepack enable` or install via npm)

---

## Install, run, and build

```bash
# Install dependencies
yarn

# Start the dev server (http://localhost:5173)
yarn dev

# Production build → dist/
yarn build
```

---

## Validation

Run all of the following before opening a PR. CI enforces each step that your changes call for ([which ones](docs/e2e-testing.md#ci)):

```bash
# Lint workflow (lint.yml)
yarn lint                          # ESLint — zero errors/warnings required
yarn format:check                  # Prettier format check
yarn typecheck:e2e                 # Type-check Playwright E2E suite
node scripts/check-spec-sizes.mjs  # Enforce per-spec file size limits

# CI workflow (ci.yml)
yarn test:coverage  # the app's unit tests with coverage, held to the limits in vite.config.ts
yarn packages:typecheck # Turborepo package type-checks only (packages/*)
yarn packages:test      # Turborepo package tests only (packages/*)
yarn packages:check # Type-check and test packages/ (the game engine, the league rules, 3D)
yarn packages:test:coverage # Optional package coverage pass when package-level coverage output is needed
yarn build          # TypeScript compile + Vite bundle

# E2E workflow (playwright-e2e.yml)
yarn test:e2e       # Playwright E2E tests across 8 projects
```

Run `yarn lint:fix && yarn format` to auto-fix import order and Prettier issues before checking lint.

## Writing tests

- Start with a unit test. Mock 3D, Rapier, whole games, the database and sound.
- A test that needs real parts is named `*.integration.test.ts`. Don't use the name to get past the guard. Draw 3D only in browser tests.
- Search for an existing test before you add one. Start from a saved play (`src/test/plays/saved`) instead of filming a whole game.
- Never add a longer wait or a looser limit.
- Break the code once and see the new test fail. All the rules: [`docs/testing.md`](docs/testing.md).

---

## Code organization

The app uses a **feature-first** layout:

```
src/
  features/          ← domain code (gameplay, saves, careerStats, customTeams, …)
  shared/            ← utilities used by 2+ unrelated features
  storage/           ← DB wiring, shared types, file I/O utilities
packages/
  broadcast/         ← broadcast presentation: timeline, director, booth, audio, overlays
  engine/            ← the engine for watched and skipped games
  league/            ← the rules between games: teams, stats and seasons
  scene3d/           ← draws 3D: players, movements, ballpark and cameras
  testing/           ← shared test setup modules used by Vitest configs
```

See [`docs/repo-layout.md`](docs/repo-layout.md) for the full directory tree and path aliases.

### Package docs

Every package in `packages/` has its own README, and `yarn lint` fails without one. **A change to a package updates its README and docs in the same pull request.** The same goes for `help-site/`. The README covers:

- what the package is for, and how it fits with the rest
- what it must not do
- how to use its public functions, with a short example that runs
- how to run its tests

What needs more room, such as how a rule is worked out, goes into a `docs/` folder in the package. Describe the package there and link to it from `docs/`, instead of telling the same thing twice.

---

## Docs map

| Doc                                                                                                                                                                                                                                    | When to read it                                                                                                           |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| [`docs/style-guide.md`](docs/style-guide.md)                                                                                                                                                                                           | Before adding or changing any UI element, color, font size, or button variant                                             |
| [`docs/architecture.md`](docs/architecture.md)                                                                                                                                                                                         | For how the parts fit together, and before touching routes, auto-play, Manager Mode, packages, or the notification system |
| [`docs/rxdb-persistence.md`](docs/rxdb-persistence.md)                                                                                                                                                                                 | Before changing any RxDB schema, collection, or persistence logic                                                         |
| [`docs/testing.md`](docs/testing.md)                                                                                                                                                                                                   | Before writing or changing any test                                                                                       |
| [`docs/e2e-testing.md`](docs/e2e-testing.md)                                                                                                                                                                                           | Before writing or changing E2E tests, fixtures, or visual snapshots                                                       |
| [`packages/engine`](packages/engine/README.md), [`packages/league`](packages/league/README.md), [`packages/physics`](packages/physics/README.md), [`packages/scene3d`](packages/scene3d/README.md), [`help-site`](help-site/README.md) | Before changing or using that part                                                                                        |
| [`docs/repo-layout.md`](docs/repo-layout.md)                                                                                                                                                                                           | For a full directory tour and path aliases                                                                                |

---

## Identifying a deployed build

For QA, record the hostname, UTC time and the four `blipit-*` meta tags in the loaded game document. Compare these with the `build` object of a fresh `/version.json` from the same host. The document can be older than the host, especially after offline use. A different deployment ID can indicate a rebuild of the same commit. A missing field, null or unknown value is insufficient to establish equality.

- `build.commit` is the full commit used to build the app, including the wrapper on production. `build.deployment` identifies the individual Vercel deployment when available.
- `build.branch` identifies the hosting ref for master, production and numbered previews. `build.channel` distinguishes staging on master from production, PR preview, local and unknown builds. An alias can be moved. Check the loaded identity before reporting a result.
- The existing top-level `version`, `sha` and `releases` remain release fields. In particular a production commit named `Live: abc1234` still reports `abc1234` as the release source. A preview reports the pull request's own commit there and its number in `pullRequest`, and the home page says both. Staging may share that version while running a newer commit.

## Versioning

The game has one version, `major.minor.patch`, in `package.json`. Everything else reads it from there: `/version.json`, analytics events, exported saves. The packages in `packages/` are private and keep their own.

**Where a change goes.** A merge to `master` shows up on `staging.blipit.net`, which has its own saves. Players on `blipit.net` get only releases.

**To try a branch before it is merged**, add the `preview` label to its pull request. The Preview workflow then has Vercel build it, and builds it again on every push while the label stays; a comment on the pull request has the link, and so does its "Preview" status. Without the label, Vercel builds only `master` and `production` (`git.deploymentEnabled` in `vercel.json`), because every build costs money. A pull request from a fork gets no preview.

**Larger work that belongs together grows on the branch `next`** first; today that is one Rapier world for the game's physics. Its pull requests start from `next` and target it, and get the same checks there as on `master`. GitHub doesn't hold a merge back there, so look at the checks before merging. `master` is merged into `next` after every merge to `master`. A draft pull request from `next` to `master` carries the preview, and only the owner decides when that one is merged.

**Every pull request that changes what players get** adds a note in `.changes/` with a level and a line for players, and leaves the version alone. [.changes/README.md](.changes/README.md) shows how, and `yarn release:check` tells whether one is missing.

**Release small and often.** Each release holds a few changes, so that a fault is easy to find and players aren't handed fifty changes at once: "Small releases" in [`AGENTS.md`](AGENTS.md#small-releases). The owner decides when one goes live.

**To release** what is on `master`:

1. Try it on staging.
2. Run the Cut release workflow (Actions, "Run workflow", on `master`). It takes `master` as it is at that moment, cuts and builds the release, and waits until the required checks have passed on that commit of `master`. Then it opens the pull request. If one of those checks fails or is cancelled, no release is made: run the failed jobs again if the fault wasn't in the code, or merge the fix, and start Cut release again. By hand: on a new branch from `master`, run `yarn release`. It takes any number of notes, so one release can hold several batches. It raises the version by the highest level among the waiting notes, moves their lines into `CHANGELOG.md` and deletes them. For a milestone, name the version: `yarn release 2.0.0`.
3. Read the new lines and put the three that matter most to players first, because the update notice shows only those. Change only their order here. To change their words, edit the notes in `.changes/` before the cut. By hand, name the branch `release/<version>`, commit and open the pull request. Nothing else goes into it.
4. Merge it. Its checks take a minute or two, and so do those of the merge: they compare the files with the commit it was cut from, and when that one has passed everything and only the version and the notes differ, they pass without running a test again. Anything else, even one changed word, runs everything, which takes most of an hour. The 3D browser tests are the exception: they don't start by themselves on a pull request, so after such an edit start "3D Browser Tests" by hand on the release branch and wait for them. So merge nothing into `master` from the start of Cut release until this merge, not even documents. Nobody is asked again after that: it tags the commit `v<version>`, publishes the GitHub release, puts it live and waits until `blipit.net/version.json` says so. If that run turns red, `blipit.net` may still have the old release.

**Players who come back after a release** start in the version saved on their device, and get the new one when they choose "Update now" or close every BlipIt window. So that 3D still opens for them, a build for `blipit.net` copies the 3D code of the 20 builds before it from the site it replaces (`scripts/broadcast/keepOldCode.ts`). Staging asks for a sign-in, so its builds hand that code on in Vercel's build cache instead; a build without the cache starts over. `/broadcast/older.json` lists what is kept, and the download for offline play doesn't include it. If the site can't be read, the build goes on without the old code and its log on Vercel says "Earlier 3D code". Models and sounds keep their names, so an old version gets the new ones: don't change such a file in a way that the last releases can't read; give it a new name.

Have one release open at a time. Cut release stops when the number is out already, when its branch exists, when another release is under way, or when a hotfix isn't back on `master` yet. A hotfix is urgent, so only the first two stop it. If a pull request with a note is merged before it, merge `master` into the release and run `yarn release` again: it adds the new lines to the same release. Once the release is merged, the workflow refuses to put it live while a note is waiting; the way out is the same, on a new `release/` branch.

Don't revert a release pull request, since its number is used. Revert the change that caused the trouble and release that.

**To release a single fix (a hotfix)** while `master` holds work that isn't ready. Do it when players are hurt now and the fix can stand alone. Otherwise use a normal release.

1. Merge the fix and its note to `master` first, like any change. The note's level is `patch`.
2. Run Cut release on `master` and name the commits in "fixes", the oldest first. It puts only those on what is live, makes `release/<version>` and starts the checks on that very commit. Its summary lists what it took, what players will read and a link to the whole difference. It refuses a commit that isn't on `master`, a merge commit, and anything that changes how saves are stored.
3. Someone who didn't write the fix reviews that commit, and opens a save from the live version in it.
4. Run Release on `master` with the branch's name. It goes live once the checks have passed.
5. Release opens the pull request `release/<version>-back`. Close and reopen it to start its checks, then merge it. It brings the version and the changelog, and deletes the notes that players have read. The next release is refused until then.

A second hotfix can go live before the first is back, but its way back fails until the first one's is merged; then run that job again. A normal release that was open meanwhile has to take `master` in after that merge.

Cut release stops when a commit doesn't fit what is live, and names the files. Then a person or a thread does step 2:

- On a branch from the live tag, `git cherry-pick -x` each commit and solve the conflict without weakening a test.
- If the live release is 3.4.1 or older, its checks can't be started on a branch. Take `.github` and `scripts/ci` from `master` in a commit of their own.
- Run `yarn release`, commit exactly as `Release <version>`, and push it as `release/<version>`.
- Start CI, Lint and Playwright E2E on it (Actions, "Run workflow").

Do the same when GitHub doesn't let the workflow push, which can happen when `master`'s workflows have changed since the live release.

**To put an older release back**, run Release on `master` with its tag, such as `v1.2.0`. It goes live right away. It refuses when a release since then changed how saves are stored (a schema `version`), because older code can't open newer saves. Release a fix instead.

**The owner decides** when players get something, by starting Cut release or by asking for that very release. No other approval comes after it, so a tool that works with the owner's account never starts Cut release or Release, and never merges a release pull request, without being asked for that one. GitHub can't enforce this. Always run Release from `master`, and never commit to `production` by hand.

A released number is never used again. Open and installed copies of the game stay on an old release for days, so compare analytics by `version`, never by date.

### What runs on every commit

On a branch from before [#942](https://github.com/gumlark/blipit-legends/pull/942), also in a worktree, Git skips the hook and only prints a hint: join master there before you commit.

The commit hook (`.husky/pre-commit`, which `yarn install` switches on, and lint-staged) works on the files you staged:

1. ESLint and Prettier, which fix what they can.
2. A type check of the app and of every package that can notice the change. TypeScript remembers the last run in `.cache/types`, so it takes seconds after the first time.
3. The unit tests that import a changed file, directly or not, in the app and in those packages.
4. For a workflow, a script or `package.json`: every test of the workflows and scripts.

That is every unit test the change can reach. The hook names the integration tests it leaves out. GitHub runs those once the pull request leaves draft, in checks that block a merge. To run one yourself:

```bash
yarn test src/recover/restoreSeason.integration.test.ts                          # in the app
yarn workspace @blipit/scene3d test src/timeline/poseBlend.integration.test.ts  # in a package
```

The hook is `scripts/commit-checks.mjs`. What makes a test one or the other: [docs/testing.md](docs/testing.md).

---

## Pull request guidelines

- **Small, focused PRs.** One concern per PR — easier to review and revert.
- **No duplication.** Before building anything, check whether the logic or UI already exists. If it does, import it rather than re-implementing it.
- **UI changes** — consult [`docs/style-guide.md`](docs/style-guide.md) before introducing any new color, font size, or component shape.
- **Persistence/schema changes** — read [`docs/rxdb-persistence.md`](docs/rxdb-persistence.md) before touching any RxDB schema. Every schema change must bump `version` and include a migration strategy.
- **E2E changes** — read [`docs/e2e-testing.md`](docs/e2e-testing.md). Visual snapshot baselines must be regenerated inside the CI Docker container — do not commit locally generated snapshots.
- **All validation steps must pass** (see above) before requesting review.
- **American English** in all user-facing copy, comments, and docs.

---

## Code style

- ESLint 10 and Prettier 3 use the [shared BlipIt settings](docs/shared-config.md). Run `yarn lint:fix && yarn format` before committing.
- Import order is enforced by `eslint-plugin-simple-import-sort`.
- Target file length: ≤ 200 lines (≤ 100 lines ideal). Split larger files.
- Seeded randomness: in `src/`, all `random()` calls go through `src/shared/utils/rng.ts`. `packages/engine` has its own `draw()`. Never call `Math.random()` in simulation code.

---

## Further reading

- [docs/](docs/) — full documentation index
- [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md)
