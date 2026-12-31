# E2E Testing

> Part of the Ballgame reference docs. See the [docs index](README.md) or [`.github/copilot-instructions.md`](../.github/copilot-instructions.md) (Copilot-specific).

## E2E Tests (`e2e/`)

Playwright E2E tests live in `e2e/` and are separate from the Vitest unit tests in `src/`.

### Projects

`playwright.config.ts` defines **8 normal projects**:

| Project             | Browser                    | Viewport | Runs                             |
| ------------------- | -------------------------- | -------- | -------------------------------- |
| `determinism`       | Desktop Chrome             | 1280×800 | `determinism.spec.ts` only       |
| `broadcast`         | Desktop Chrome             | 1280×800 | `broadcast*.spec.ts` (3D) only   |
| `desktop`           | Desktop Chrome             | 1280×800 | all except `determinism.spec.ts` |
| `tablet`            | WebKit (iPad gen 7)        | 820×1180 | all except `determinism.spec.ts` |
| `iphone-15-pro-max` | WebKit (iPhone 15 Pro Max) | 430×739  | all except `determinism.spec.ts` |
| `iphone-15`         | WebKit (iPhone 15)         | 393×659  | all except `determinism.spec.ts` |
| `pixel-7`           | Chromium (Pixel 7)         | 412×839  | all except `determinism.spec.ts` |
| `pixel-5`           | Chromium (Pixel 5)         | 393×727  | all except `determinism.spec.ts` |

The device projects also leave out the 3D specs, which set their own viewports.

Two more exist only when asked for with an environment variable: `screenshots` (`PLAYWRIGHT_SCREENSHOTS=1`) and `record-database` (`RECORD_DATABASE=<date>`), which copies the built app's database into `src/test/safetyNet/databases/`. With both opt-in projects enabled there are 10. Each spec's header says how to run it. The `testIgnore` and `grepInvert` lists in `playwright.config.ts` are the source of truth for exactly which specs run in each project.

`startGameViaPlayBall` checks game startup across projects. `engine.spec.ts` covers whole games, save conversion and retry after interrupted startup on `desktop`.

Every test starts as if the Gumlark studio's intro had been shown, or it would cover the first page: `introSeenAt` in `e2e/utils/studioIntro.ts` fills in `storageState`. A project or test with a `storageState` of its own must use it too. Only `studio-intro.spec.ts` plays the intro.

The `determinism` project is intentionally isolated to desktop because it spawns two sequential fresh browser contexts per test — running it on all 6 device projects would multiply CI time by 6× for no additional coverage value (PRNG determinism is not viewport-dependent).

### Static project routing tags (avoid runtime `test.skip`)

Project-specific tests should use tags plus `grepInvert` in `playwright.config.ts`, not runtime `test.skip(...)` calls inside test bodies. Current tags:

- `@desktop-only`
- `@chromium-only`
- `@iphone-15-only`
- `@mobile-only` (iphone-15-pro-max, iphone-15, pixel-7, pixel-5)
- `@once-per-engine` (desktop and iphone-15, so once in Chrome and once in Safari): for a test that comes out the same on every device, because it sets its own screen size or checks saved games

This keeps CI skip counts clean and ensures project scoping is resolved at collection time.

### Key design decisions

- **`vite preview` webServer** — E2E tests run against the production build (`dist/`), not `yarn dev`. This avoids the RxDB `RxDBDevModePlugin` dynamic import hanging the DB initialisation in headless Chromium.
- **Seeded games** — `configureNewGame(page, { seed: "..." })` fills the seed input on the New Game form. The submitted seed travels in the game setup and stays out of the URL.
- **`data-log-index` on log entries** — each play-by-play `<Log>` element has `data-log-index={log.length - 1 - arrayIndex}` (0 = oldest event). `captureGameSignature` reads indices 0–4 to get a stable deterministic signature regardless of how many new entries autoplay has prepended.
- **Fresh context per determinism run** — `browser.newContext()` gives each game run its own IndexedDB, preventing the auto-save from the first run from restoring mid-game state in the second run and breaking seed reproducibility.
- **Responsive CSS assertions: always use the mobile (minimum) value** — when a styled-component overrides a CSS value inside a `${mq.mobile}` block (e.g. `::before` inset), Playwright's 6 device projects include mobile emulations (Pixel-5, Pixel-7, iPhone) where that override applies. Always assert against the smallest breakpoint value. For example, if `::before { inset: -5px }` on desktop and `-3px` on mobile, assert `top <= -3` (not `-5`) so all projects pass.

A check waits up to 20 seconds (`expect.timeout` in `playwright.config.ts`), because GitHub's machines are at times several times slower than a computer at home. It goes on the moment it holds, so don't write shorter limits to make a test faster. Something that goes away by itself, such as a decision after 10 seconds, needs its own shorter limit, or the test passes without the press having worked.

### Sound in WebKit on Linux

Playwright's WebKit for Linux plays sound with GStreamer. After `AudioContext.suspend()` its `resume()` blocks the whole page for as long as that clock had run before, so clicks hang after a pause in a game. A page with one oscillator does the same. `resetAppState` therefore calls `keepSoundClockRunning` (`e2e/utils/soundClock.ts`), which leaves the clock running there. Don't read `AudioContext.state` or `currentTime` in a WebKit test to see whether the game paused its sound; use Chromium. Safari on an iPhone or Mac doesn't use GStreamer.

### Helper functions (`e2e/utils/helpers*.ts`)

`e2e/utils/helpers.ts` is a barrel. Implementations are split by concern into `helpers.core.ts`, `helpers.flows.ts`, `helpers.saves.ts`, `helpers.teams.ts`, `helpers.broadcast.ts`, `helpers.network.ts` and `helpers.voices.ts`.

For ordinary navigation and page checks, import `pageTest as test` from `../utils/helpers.pages`. Each fresh browser context skips installing the offline copy, which would download Rapier just to open a menu. A game or simulation still loads real physics when it starts.

Use `formTest as test` when those checks also open the team editor. It adds the browser’s Save Data preference in every tab, so the editor shows its drawings until someone asks for the 3D preview. Keep the regular Playwright setup for tests of previews, batting practice, screenshots, service workers, notifications, installation, updates and offline play.

| Helper                                               | Purpose                                                                                              |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `resetAppState(page)`                                | Navigate to `/` and wait for DB loading to finish                                                    |
| `startGameViaPlayBall(page, options?)`               | Navigate to `/exhibition/new`, fill seed-input field (if provided), configure teams, click Play Ball |
| `configureNewGame(page, options?)`                   | Fill seed/team fields on `/exhibition/new` without submitting                                        |
| `loadFixture(page, fixtureName)`                     | Seed teams and a save in IndexedDB, then load it through the local Saves page                        |
| `pressPlayBall(page)`                                | Wait until the setup screen has chosen two teams, then press Play Ball                               |
| `expectGameOnScreen(page)`                           | Wait (up to 60 s) until a game that is opening shows its score                                       |
| `waitForLogLines(page, count, timeout?)`             | Expand log if collapsed, poll until ≥ count entries (default 60 s timeout)                           |
| `captureGameSignature(page, minLines?, logTimeout?)` | Wait for entries, read `data-log-index` 0–4, return joined string                                    |
| `openSavesModal(page)`                               | Click the in-game Saves button and wait for the modal                                                |
| `saveCurrentGame(page)`                              | Open the in-game Saves modal and save the current game                                               |
| `loadFirstSave(page)`                                | Open the in-game modal, load its first save and wait for the modal to close                          |
| `assertFieldAndLogVisible(page)`                     | Assert field-view + scoreboard visible with non-zero bounding boxes                                  |
| `disableAnimations(page)`                            | Inject CSS to zero all animation/transition durations (use before visual snapshots)                  |
| `importTeamsFixture(page, fixtureName)`              | Seed team and player fixture records into IndexedDB for a test                                       |
| `seedSaveFixture(page, fixtureName)`                 | Seed a save and its events into IndexedDB and return its name                                        |
| `loadLocalSaveByName(page, saveName)`                | Load a locally persisted save by name through the Saves page                                         |

**3D Broadcast** (`helpers.broadcast.ts`). Specs start with `test.use({ launchOptions: SOFTWARE_3D })` and are tagged `@desktop-only`; phones and tablets are viewport sizes in Chromium.

| Helper                                          | Purpose                                                                                                                                                               |
| ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `enter3D(page, settings?)`                      | Open the app in 3D. Call before the first page load                                                                                                                   |
| `startGameIn3D(page, options?)`                 | `startGameViaPlayBall`, then wait for the picture. `teamsFixture: "full-squad-teams.json"` gives both teams a bench and relievers                                     |
| `waitForPicture(page)`                          | Wait until the ballpark and players have loaded                                                                                                                       |
| `loadDecision(page, decision?, { editState }?)` | Load a save that is waiting on a manager decision                                                                                                                     |
| `fastForward(page, speed?)`                     | Speed up the page clock and skip drawing, to play complete games. Frames are capped at 100 ms of game time, screenshots are blank, and decision countdowns shrink too |
| `setClockSpeed(page, speed)`                    | Change the speed `fastForward` set, for example back to 1 to press buttons that hide by themselves                                                                    |

`e2e/utils/helpers.network.ts` exports a `test` whose `cable` fixture cuts the connection to the site (`unplug`, `plugIn`). Use it with `context.setOffline(true)`, which tells the page but, in Chrome 145, soon stops applying to the service worker.

`e2e/utils/helpers.voices.ts` holds what the announcer tests need, and is imported directly:

| Helper                                                  | Purpose                                                                                                                                                     |
| ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `installVoices(page, msPerWord?, options?)`             | Stand-in for the browser's speech that records every line. Copies Chrome's habits on Android. Turns off the recorded announcers, unless `recordings` is set |
| `serveStudioVoices(context, options?)`                  | Small studio voice download; can hold, break, repair or cut off files, be too slow, or crash                                                                |
| `spokenLines`, `lineOnAir`, `timesCut`                  | What was said and by which voice, what is being said now, and how often a line was cut off                                                                  |
| `floatPicture(page)`                                    | Tells the page its picture is in a floating window (picture-in-picture)                                                                                     |
| `installAppSwitching`, `leaveForAnotherApp`, `comeBack` | Hide the page as another app would, and show it again                                                                                                       |
| `skipDrawing(page)`                                     | Runs 3D without drawing, for tests that listen rather than look                                                                                             |

### `data-testid` reference

All stable test selectors added to the app:

**App header:** The logo links to `/` as `header-home` (`back-to-home-button` in an exhibition game). Standalone help and recovery have their own Home links.

**Home screen:** `home-screen`, `home-new-game-button`, `home-resume-current-game-button`, `home-load-saves-button`, `home-manage-teams-button`, `home-practice-button`, `home-help-button`, `home-report-link`, `home-studio-link`

**Footer:** `page-footer` (every page but home, where the footer is part of `home-screen`, and pages with a bar of buttons that stays at the bottom; in a game its links open in a new tab). `site-footer.spec.ts` checks every page.

**Exhibition Setup page (`/exhibition/new`):** `exhibition-setup-page`, `new-game-custom-teams-tab`, `home-team-select`, `away-team-select`, `seed-input`, `play-ball-button`, `team-validation-error`, `starting-pitcher-select`, `save-limit-notice`, `save-limit-open-saves`, `role-hint`, `speed-hint`, `count-tip`

**Saves page (`/saves`):** `saves-page`, `saves-list`, `saves-list-item`, `saves-page-empty`, `load-save-button`, `slot-seed`, `delete-save-button`

**Home page's leagues and games in progress (`/`):** `league-play-teaser`, `home-browse-leagues-button` (Start a League), `home-leagues-button`, `home-continue-card` (what was played last), and the buttons to go on: `home-resume-current-game-button`, `home-resume-league-game`, `home-resume-exhibition`, `home-continue-season-button` (a next game or season)

**Leagues hub (`/leagues`):** `leagues-hub`, `hub-continue-card` (one for every league in play), `hub-continue-link`, `hub-start-new-season`, `hub-idle-leagues`, `play-next-season`, `abandoned-season`, `abandon-season-button`, `confirm-abandon-season`, `short-rosters` (the window before a season with short teams), `short-team`

**Season schedule (`/leagues/:seasonId/schedule`):** `season-schedule`, `game-row-<season game id>` (a link once the game is finished), `play-game-<id>`, `watch-game-<id>`

**League box score (`/leagues/:seasonId/games/:seasonGameId`):** `season-game`, `box-line-score`, `pitcher-results`, `final-score` (only without a line score), `missing-<part>`

**Help (`/help/`, a static site):** use roles and names, not test ids. In the game: `instructions-modal`, `instructions-frame` (use `page.frameLocator`), `instructions-close-button`; unknown pages: `help-not-found`

**Manage Teams (`/teams`, `/teams/new`, `/teams/:id/edit`):** `manage-teams-screen`, `manage-teams-create-button`, `custom-team-list`, `custom-team-list-item`, `team-logo` (every team logo in the app), `custom-team-edit-button`, `custom-team-delete-button` (a team that never played), `custom-team-hide-button` (one that has), `custom-team-locked`, `hidden-teams`, `hidden-team-list-item`, `bring-team-back-button`, `custom-team-fill-button` (only beside a team with fewer than 26 players), `team-filled-message`, `team-saved-message`, `team-saved-play-button`, `manage-teams-editor-shell`, `manage-teams-editor-back-button`

**Custom Team Editor (inside `/teams/new` and `/teams/:id/edit`):** `custom-team-lineup-section`, `custom-team-bench-section`, `custom-team-pitchers-section`, `custom-team-name-input`, `custom-team-abbreviation-input`, `custom-team-city-input`, `custom-team-regenerate-defaults-button`, `custom-team-kept-draft`, `custom-team-open-elsewhere`, `custom-team-lost-changes`, `custom-team-start-over-button`, `custom-team-save-button`, `custom-team-cancel-button`, `custom-team-add-lineup-player-button`, `custom-team-add-bench-player-button`, `custom-team-add-pitcher-button`, `custom-team-player-position-select`, `custom-team-player-handedness-select`, `custom-team-player-place-select`, `custom-team-player-row`, `custom-team-player-number-input`, `custom-team-editor-error-summary`, `lineup-bench-dnd-container`, `team-step-name`, `team-step-look`, `team-step-players`, `custom-team-next-step`, `custom-team-previous-step`, `team-card-look`, `team-card-lineup`, `team-card-bench`, `team-card-pitchers`, `team-card-name`, `team-editor-back`, `team-stage`, `look-tab-colors`, `look-tab-jersey`, `look-tab-mascot`, `custom-team-fill-roster-button`, `custom-team-undo-generate-button`, `custom-team-lock-warning`, `custom-team-open-player` (one for each player), `custom-team-player-screen`, `custom-team-player-name-input`, `custom-team-position-taken`, `custom-team-swap-positions`, `custom-team-remove-player-button`, `custom-team-player-done`, `custom-team-add-another`, `team-editor-said` (what screen readers are told), `previous-player`, `next-player`, `locked-contact` and the other locked ratings, `team-colors-section`, `ct-color-main`, `ct-color-accent` (radio groups), `ct-color-main-custom`, `ct-color-accent-custom`, `custom-team-colors-reset`, `team-logo-section`, `mascot-picker-toggle`, `mascot-picker` (radio group), `mascot-from-name`, `logo-on-uniforms` (checkbox), `team-jersey-section`, `ct-jersey-front` and `ct-jersey-stripes` (radio groups), `jersey-reset`, `mascot-search`, `uniform-home`, `uniform-road`, `uniform-model`

`e2e/utils/helpers.teams.ts` has `openNewTeam`, `openWholeNewTeam`, `openRoster`, `openPlayer`, `pressSave`, `saveTeam` and `editTeam`. A player's screen has "Done" and no Save, so `pressSave` presses Done first: don't press it yourself just before.

**In-game controls (GameControls / SavesModal):** `saves-button`, `saves-modal`, `saves-modal-close-button`, `save-game-button`, `back-to-home-button`, `new-game-button` (visible only after FINAL), `game-seed`

**Game view:** `new-game-dialog`, `scoreboard`, `field-view`, `play-by-play-log`, `play-lines`, `play-announcer`, `log-panel`, `game-details`, `score-table`, `errors-note`, `umpire-crew`, `plate-umpire`, `first-umpire`, `second-umpire`, `third-umpire`, `manager-mode-toggle`, `manager-decision-panel`, `decision-help` (what a steal or an intentional walk risks), `manager-call-result` (how the last of those two turned out), `data-upgrade-failed`

### Accessibility review

For every UI review, record the changes tested, what passed, any defects and what remains unverified. Use the PR's Testing section. For a change without user interface impact, state that briefly if it helps the reviewer.

- In the repository Playwright container, run `yarn build` and `yarn playwright test e2e/tests/header-accessibility.spec.ts e2e/tests/global-header.spec.ts e2e/tests/visual/global-header.visual.spec.ts --project=desktop`. Run the corresponding mobile touch tests and the suites for the affected pages. Extend coverage for new states. The desktop project includes explicit phone widths for the axe scans.
- Run axe for WCAG 2.2 A and AA on the changed views. Resolve violations or document a specific remaining issue. Check visible text against accessible names, including the brand. Inspect contrast over images manually.
- Tab through controls in both directions. Check visible focus, logical order, Enter, Space, arrow keys where appropriate, Escape, and the destination of focus after dismissing, navigating, deleting or advancing. Verify landmarks, headings, form errors and status announcements. Document which screen readers were actually used.
- Check reflow at 320 CSS pixels, 200% zoom, reduced motion, safe areas and 44px touch targets. Check the scoreboard, broadcast controls and pending decisions when navigation is open and closed.
- Inspect the full viewport on phone and desktop for a first visit, an empty library, a returning player with saved games or leagues, and long names. Include the header and outer margins when reviewing page captures. Keep a component crop for checks specific to a control.

### Visual snapshots

Committed baseline PNGs live beside the visual specs in `e2e/tests/visual/*.spec.ts-snapshots/`, named `<screen>-<project>-linux.png`. These baselines are rendered inside the `mcr.microsoft.com/playwright:v1.58.2-noble` container (the same image used by `playwright-e2e.yml`), so they must **always** be regenerated inside that same container to guarantee pixel-identical rendering.

Run `yarn test:e2e:update-snapshots` inside the matching Docker container; the script refuses a normal host run because local OS fonts and rendering differ from CI.

When an intentional UI change requires new baselines, you have two options:

**Option 1 — Use the `e2e-test-runner` agent (preferred for Copilot sessions):** The agent runs `--update-snapshots` inside the same Docker container and commits the updated PNGs directly to the branch in the same session. No workflow wait required. See `.github/agents/e2e-test-runner.md` for the exact `docker run` commands.

**Option 2 — Use the `update-visual-snapshots` GitHub Actions workflow:**

- It fires **automatically** on every push to a pull request into `master` that changes screens, styles, the help site or the visual tests (the list is `paths` in the workflow). Not without a pull request, and not while it has a merge conflict.
- A screen can also change through other code, such as a rule of the game or a text in a plain `.ts` file. `playwright-e2e` then fails on the picture. If the new look is right, start the workflow by hand.
- For manual control: **Actions → "Update Visual Snapshots" → Run workflow → select your branch → Run workflow**.
- The workflow runs inside the same Playwright container as CI, regenerates all snapshot PNGs, and commits them back to your branch (without `[skip ci]`), so `playwright-e2e.yml` runs against the updated baselines on that commit.

Do **not** regenerate snapshots unless you are intentionally changing a visual.

### Workflow sequencing for snapshot changes

When you push a commit that changes how the app looks, **two things happen**:

1. `update-visual-snapshots` fires (auto-trigger), regenerates PNGs in the CI container, and commits them back to the branch.
2. `playwright-e2e` fires against the _original_ commit — this run may fail if the new test has no baseline yet.

Once `update-visual-snapshots` commits the new baselines, a _second_ `playwright-e2e` run is triggered against that commit. That run uses the fresh baselines and should pass. The initial failure on the original commit is expected and self-correcting.

### CI

`.github/workflows/playwright-e2e.yml` — pure test runner; does **not** regenerate or commit snapshots:

1. `yarn build` — produces `dist/` for `vite preview`
2. `node scripts/browser-tests.mjs 1/3 …` — runs a part (Chromium has four, WebKit five) of all projects except `broadcast` headlessly (browser binaries pre-installed in the container). It deals the tests out one by one, because Playwright's own `--shard` puts all the slow ones together
3. Uploads a blob report for the shard and raw `test-results/` when the shard fails; the merge job builds the HTML `playwright-report-merged` artifact

A pull request leaves out the projects `pixel-5` and `iphone-15-pro-max`, whose screens are nearly the same size as those of `pixel-7` and `iphone-15`. They run on `master` after the merge, in the pull request of a release (a `release/` branch), and when the workflow is started by hand, so look at that run on `master` too.

A video is recorded only when a failed test runs again: recording them all took a third of the time. The first failure leaves a screenshot, the second try a trace and a video.

`.github/workflows/ci.yml` runs the app's unit tests in four parts at once (`scripts/unit-tests.mjs`). The part `counted` holds the total to the coverage limits. The other three share the long files, which play and film complete games in 3D: counting coverage makes those take nearly twice as long, and the limits hold without them. `yarn test:coverage` counts the whole app suite.

The broadcast package runs its counted tests and six parts of its long tests in parallel (`scripts/broadcast-tests.mjs`). Only `counted` collects coverage, and holds the package to its usual limits. The required `build` waits for every part. Each part runs four test files at a time, one per processor.

`scripts/long-unit-tests.json` lists both app and broadcast files with their seconds. Add a new test file there once it takes 30 seconds or more on GitHub, and correct the numbers when one of the parts takes much longer than the others. Take those seconds from the timestamps in a GitHub log, not from the milliseconds that Vitest prints for a file: those leave out what a file does while it loads. `booth/onAir.test.ts` printed 263 ms and took 211 seconds, because it films its games inside `describe`. Forgetting a file does no harm: one that isn't listed runs in `counted`.

#### What sets the length of a round

A pull request waits for the longest of its jobs, and all jobs together set how long others wait for a machine. On 2026-12-30 the round of [#777](https://github.com/gumlark/blipit-legends/actions/runs/52711727869) took 38 minutes. Waiting for machines was seconds of that and setup less than a minute per job. These made it long:

- The broadcast tests ran one file at a time, so three of the four processors of 13 machines did nothing. They now run four at a time, on 7 machines.
- Broadcast's long tests counted coverage, which makes them take over half as long again.
- Whole seasons and databases of older versions, over 20 minutes of tests in all, sat in the app's `counted` part, and 18 long files in broadcast's.
- WebKit and Chromium ran in three parts each. WebKit has five now and Chromium four.

When a round gets long again, look at the two `counted` parts first. The browser tests print each test with its seconds, slow ones included.

The rules for `master` name `E2E (chromium-shard-1)` to `3` and `E2E (webkit-shard-1)` to `3`. A small job answers to those names and fails unless every browser part has passed. When the rules ask for other names, that job can go.

#### Ready-PR throughput and queue time

On PR #627, the 89 broadcast weights of that time were set to `Math.round((first + second) / 2)` seconds from GitHub runs `52254294685` and `52287332091`; no file was added or removed, and app weights are unchanged. The samples contain 205 and 206 individual file durations. Run `52248559732` (203 durations) is held out from estimation; all 89 listed files appear in all three samples. `scripts/ci/fixtures/broadcast-timings.json` records those files as tuples of previous estimate, first sample, second sample, and held-out sample.

The fixture is historical evidence, not a permanent specification of the live timing list. Projection tests derive historical proposed weights solely from its two training samples. Separately, current CLI selection tests compare the shards and counted exclusions to the current listed files. Future retuning and adding long files remain supported without rewriting historical measurements.

Applying the unchanged longest-first split to these observed file durations projects the following longest long-shard totals:

| Sample              | Previous weights | Two-run rounded averages |
| ------------------- | ---------------: | -----------------------: |
| First training run  |             847s |                     755s |
| Second training run |             865s |                     726s |
| Third run, held out |             933s |                     815s |

These are retrospective sums of test-file durations, **not measured job times or guaranteed speedups**. Rounded averages and deterministic filename tie-breaking matter: unrounded weights can produce a different allocation. The counted files still run unchanged; their summed durations in these samples are about 224s, 239s, and 232s. Total test work and coverage stay unchanged, with no added runner jobs or build-artifact dependency. Builds measured only 6–9 seconds per E2E job, too little to justify a new dependency/download path.

Broadcast runs up to six parts in parallel and Playwright up to eleven: four of Chromium, five of WebKit and two of the leagues. A league skips four games at once, so each of its parts runs only two tests at a time. A newer push to a PR replaces its stale run. Separate PRs and master can use available runners independently. GitHub's shared runner capacity can still queue jobs.

GitHub's machines differ by more than two times, and a slow one can fail tests that pass on any other. A part tries a test twice. When at most 15 tests of a part have failed both times, the part hands them over with a warning, and the job `E2E (failed tests again)` runs only those, once each, on another machine. They decide whether the required checks pass, so a test still gets three tries in all. With more failures, or when something besides a test failed, the part fails at once. To rerun by hand after that job failed, choose "Re-run failed jobs": it repeats only those tests.

On [#627](https://github.com/gumlark/blipit-legends/actions/runs/52365259443), WebKit shard 3 waited about 72 minutes and ran for 21 minutes. On [the merge](https://github.com/gumlark/blipit-legends/actions/runs/52382458785), that shard started within a minute and ran for 44. The earlier repository-wide lock made every run wait for the same numbered shard to finish elsewhere. Removing that lock addresses queue time. Track test retries and job duration separately, especially on master where the extra device profiles run.

The required `build` keeps `if: !cancelled()`: GitHub's [expressions reference](https://docs.github.com/en/actions/reference/workflows-and-actions/expressions#cancelled) defines `cancelled()` as **workflow** cancellation, not an isolated dependency's `cancelled` result. The explicit status function also overrides the implicit `success()` guard. Thus, under the documented model, a dependency cancellation in an otherwise active workflow still runs the gate, and its existing shell checks fail on the cancelled result or missing selection. This distinction matters because [required checks accept skipped conclusions](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches#require-status-checks-before-merging).

Full-run cancellation intentionally makes the gate condition false, preserving stale-run supersession rather than using `always()` to keep an obsolete gate alive. GitHub's [workflow cancellation reference](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-cancellation) says running job conditions are re-evaluated during cancellation. Local tests exercise the extracted condition with the documented cancellation model and separately execute the shell against cancelled dependency results; they **do not emulate GitHub's scheduler**. Live runs must confirm isolated-overflow versus full-run cancellation behavior before claiming observed enforcement.

Validate locally with `node --test scripts/ci/broadcast-gating.test.mjs scripts/ci/coverage-reports.test.mjs scripts/ci/stop-old-runs.test.mjs`; existing `src/__tests__/test-parts.test.ts` also checks selection and balancing. Local tests can verify shard allocation, per-run bounds and trigger rules, not GitHub's scheduler or actual end-to-end performance. On subsequent ready-PR runs compare queue delay, setup/cache time, test-step durations, required CI completion, E2E completion, retries/failures, and total runner minutes across both isolated and concurrent PRs. Successful E2E runs measured about 15–16 minutes (WebKit test steps 10–15 minutes), so they may remain the overall critical path even after broadcast improves. CI's observed 16–27 minutes and an 11-minute queue illustrate why projections alone are insufficient. A merge fails if any report is missing or invalid. The recent last-commit-to-merge median of 20.47 minutes is context, not an execution-time metric: commit timestamps need not equal push or ready-for-review time.

The Engine package's coverage tests run in three Vitest shards when the package selection is unrestricted or includes `@blipit/engine`. Each shard uploads a blob report; `scripts/merge-engine-coverage.mjs` merges them and checks the combined results against the unchanged thresholds in `packages/engine/vitest.config.ts` (94% lines, functions and statements; 85% branches). Per-shard thresholds are disabled so a shard isn't judged as if it were the whole suite. The remaining package coverage command excludes Engine and broadcast, avoiding duplicate coverage runs. The required `build` waits for merged Engine coverage when selected and verifies the job is skipped otherwise.

`.github/workflows/playwright-3d.yml` — runs the 3D Broadcast specs (`broadcast*.spec.ts`, project `broadcast`) apart from the other tests; not a required check. No pull request starts them by itself: most merged before they were done, and `master` ran them again. They run on `master` after a merge. For a batch, start the workflow by hand on its branch in the last round, once it has all of `master` (Actions → "3D Browser Tests" → Run workflow, or `gh workflow run playwright-3d.yml --ref <branch>`), and merge when it has passed. The merge then leaves them out. Do the same for a change that is likely to break them. `broadcast.spec.ts` draws the full picture and runs on one of GitHub's Macs, which have graphics; the rest run on Linux in six groups, three at a time, the long ones first. The organization shares 60 machines, and a pull request's required checks already use about half of them. When one group takes much longer than the others, move files or games between them in the workflow's `matrix`. See `e2e/README.md`.

`.github/workflows/photo-booth.yml` — on a pull request that can change how 3D looks, draws twelve fixed pictures (players in poses, bat, glove, ballpark, logos on the grass, scoreboard, fans) before and after it, and links them in one comment for a person to compare. Not a required check. It fails only when a picture is blank, its player or the park is missing, or a file or shader doesn't load, never because something looks different.

`.github/workflows/daily-page.yml` — tests nothing. Every morning, with a second try 90 minutes later if GitHub skipped the first, and when somebody presses its button, `scripts/daily-page.ts` makes one page: open pull requests with their checks, the next stories, the rest of the backlog by epic, and what was released and merged in the last 24 hours. The page is the run’s summary and its artifact. It reads `sprint-status.yaml`, `epics.md` and the ranked list in `legends-3x-handoff.md`; when `sprint-status.yaml` is written in a way it can’t read, it fails instead of leaving stories out.

- Run it yourself with `node scripts/broadcast/booth/shoot.mjs` (compares with where the branch left `origin/master`; about two minutes without a graphics card). Set `CHROMIUM_PATH` to use another Chromium. Add names, such as `batter hands`, for only those pictures.
- No pictures are stored. Two machines never draw quite the same picture, so both versions are drawn on the same one.
- Both versions use the installed packages, so an upgrade of `three` shows no change here. The cartoons on the big screen aren't in the pictures either.
- A new picture is one more entry in `PICTURES` in `scripts/broadcast/booth/main.ts`.

`.github/workflows/update-visual-snapshots.yml` — snapshot regeneration workflow (auto-triggers on pull requests into `master`):

- Runs inside the **same** `mcr.microsoft.com/playwright:v1.58.2-noble` container as `playwright-e2e.yml`.
- **Auto-trigger:** every push to a pull request into `master` that can change how a screen looks (`paths` in the workflow); not without a pull request, and not while it has a merge conflict.
- **Manual trigger:** Actions → "Update Visual Snapshots" → Run workflow → select branch.
- Commits updated PNGs back to the branch; the commit triggers `playwright-e2e` to validate them.
- Concurrency group: cancels stale queued runs when a newer push arrives. `playwright-e2e`, `ci` and `lint` do the same per pull request. On `master`, a running `ci`, `lint` or `playwright-3d` run finishes and only the newest waiting one follows it, so a commit merged in between has no result of its own.

Pull requests start these workflows only while they point at `master`. A pull request stacked on another branch runs nothing until its base is `master` and it then gets a push, or is closed and reopened. Changing the base alone starts nothing, and the pull request stays blocked until the required checks have run. The workflows must not listen for `edited`: a title or description edit then adds an empty run for the same commit, and GitHub blocks the merge although every required check has passed.

A draft runs only `lint` and a short `ci`: types, the build, and the unit tests without the long files of `scripts/long-unit-tests.json`, which film or play whole games. Those run once, when it leaves draft, so run the ones that your change touches yourself first. On a draft the last job is called `build (draft, without the long tests)`: a pull request can't merge until the real `build` has reported. The browser tests, the photo booth and the snapshot updates start when it leaves draft, and stop when it goes back to draft, closes or merges. While they are skipped, the required browser tests don't report, so the pull request can't merge on a run that tested nothing. That relies on the test groups being a matrix: GitHub counts a skipped job with a fixed name as passed. So don't add this rule to `lint`, `ci` or any other required job with a fixed name. For the same reason `stop-closed.yml` stops the `ci` run of a pull request that closes or merges: it takes the run's place in its concurrency group and has nothing to do. `scripts/ci/stop-old-runs.test.mjs` checks that the groups match.

A pull request runs only the checks that its changes call for. `scripts/what-to-check.mjs` decides, over the whole pull request:

| What changed                                     | Package tests                      | The app's unit tests                             | Browser tests |
| ------------------------------------------------ | ---------------------------------- | ------------------------------------------------ | ------------- |
| Code in `packages/*/src`                         | That package and those that use it | Those that import, directly or not, what changed | Yes           |
| Another file of a package                        | That package and those that use it | All                                              | Yes           |
| Only a package's `*.testHelper.ts`               | That package and those that use it | Those that import, directly or not, what changed | No            |
| Only the unit tests of a package                 | That package                       | None                                             | No            |
| `src/`, `public/`                                | None                               | All                                              | Yes           |
| Only unit tests in `src/`                        | None                               | All                                              | No            |
| `e2e/tests/`, `e2e/utils/`, `help-site/`         | None                               | None                                             | Yes           |
| `.github/ISSUE_TEMPLATE/`                        | None                               | All                                              | No            |
| Only documents                                   | None                               | None                                             | No            |
| Anything else, such as `yarn.lock` or a workflow | All                                | All                                              | Yes           |

A pull request that changes several of these gets the checks of each. `lint` always runs all of it, and `build` always builds the app, except for documents. The photo booth has its own list, the `paths` in its workflow. `master` runs everything, with two exceptions.

The first is a merge of files that have just been tested. `node scripts/release.ts tested-in` looks at the pull request: when its branch had all of `master` in it, so that the merge has exactly the files that its required checks passed on, `ci` and `playwright-e2e` on `master` run only what it left out. That is always the Pixel 5 and the iPhone 15 Pro Max, and any package tests, unit tests or browser tests from the table that it had no need for. Together the two rounds are everything, so a green `master` means the same as before. Merge `master` into a branch just before its last round, and its merge gets the short one. A pull request that pointed at another branch first needs a round that started at least a minute after it was pointed at `master`. `lint` runs in full. The 3D tests are left out when a run of them that somebody started by hand passed on the last commit of the branch. In any other case, also when a check wasn't green or GitHub doesn't answer, everything runs. To run everything on `master` all the same, start the workflow by hand.

The second is a release, in its pull request and once merged. `node scripts/release.ts passed-on` compares it with the commit before it on `master`. When it does exactly what `yarn release` does, apart from the order of the new lines in the changelog, and every required check has passed on that commit in a run on `master`, the checks pass without testing anything again, and their log names the commit. In any other case, also when GitHub doesn't answer, everything runs. The version and the changelog reach players only through the build (`version.json`, the help and the start page), so Cut release builds the release before it opens the pull request. The 3D tests are left out in the same way, although nothing waits for how they ended on `master`.

The required `build` and browser jobs still start and pass when there is nothing for them to do, because GitHub blocks a merge while a required check hasn't reported. When only the tests that import a change run, the app's coverage isn't counted, because neither its code nor its tests changed. A package can still move it a little; `master` counts it.

A new package needs nothing here: who uses it is read from each `package.json`. Unit tests in `src/__tests__/what-to-check.test.ts`, which `lint` runs too, guard what the table relies on: the code of a package uses nothing from outside its folder and names the packages it imports, and the app's tests don't read package code, browser tests or the help site as files.

Markdown inside `src/`, `packages/`, `public/` and `help-site/` doesn't count as a document, except for a README and a `docs/` folder at the top of a package or of `help-site/`. Nor does `docs/broadcast/assets.md`, which a unit test reads.

---

## Save Fixtures for E2E Testing

Pre-crafted save files in `e2e/fixtures/` let E2E tests jump straight into a specific game situation without waiting for autoplay to reach it. This slashes test time from 90–150 s (waiting for decisions or scoring plays) to under 15 s.

### When to use a fixture instead of `startGameViaPlayBall`

| Situation                                                            | Use fixture?                            |
| -------------------------------------------------------------------- | --------------------------------------- |
| Need a manager decision panel visible immediately                    | ✅ `pending-decision.json`              |
| Need specific pending decision (pinch hitter, shift, etc.)           | ✅ craft a new fixture                  |
| Need RBI / stats already on the board                                | ✅ `mid-game-with-rbi.json`             |
| Testing visual snapshot of a mid-game UI element                     | ✅ craft a fixture for that state       |
| Testing correctness of the simulation (seed regression, determinism) | ❌ must use real `startGameViaPlayBall` |
| Testing the full game-completion flow (FINAL banner)                 | ❌ must use real autoplay               |

### The `loadFixture` helper

```typescript
import { loadFixture } from "../utils/helpers";

await loadFixture(page, "pending-decision.json");
// Game is now active with the fixture's stateSnapshot applied.
// No startGameViaPlayBall, no waitForLogLines, no long timeouts needed.
```

`loadFixture` seeds the fixture's teams, players, save and events into the browser's local IndexedDB, then loads the save through **Home → Load Saved Game → `/saves`** and waits for the scoreboard. This is test setup, not a player-facing file import.

### Available fixtures

| File                                       | State summary                                                   | Covers                                                |
| ------------------------------------------ | --------------------------------------------------------------- | ----------------------------------------------------- |
| `sample-save.json`                         | Inning 2, Visitors vs Locals, no pending decision               | Local save/load tests with bundled custom teams       |
| `pending-decision.json`                    | Inning 4 bottom, defensive_shift pending, managerMode on        | Manager decision UI with bundled custom teams         |
| `pending-decision-pinch-hitter.json`       | Inning 7 top, pinch_hitter pending + 2 candidates               | Pinch-hitter dropdown visual snapshot                 |
| `pending-decision-pinch-hitter-teams.json` | Same as above but with custom teams + player sigs in the bundle | Signed custom-team fixture with player fingerprints   |
| `mid-game-with-rbi.json`                   | Inning 5 top, Visitors vs Locals, 3-2, playLog has RBI entries  | RBI display and save/reload with bundled custom teams |
| `finished-game.json`                       | Completed game, FINAL banner shown                              | Game-over state regression tests                      |
| `legacy-teams-no-fingerprints.json`        | Pre-v2 teams bundle (no player or team fingerprints)            | Historical fixture data                               |

### Authoring a new fixture

Save fixtures retain their historical JSON bundle shape. The test helper reads the `header` and `events` fields and seeds those records directly; it does not validate the historical signature.

**Key fields in `header.stateSnapshot.state`:**

| Field                      | Purpose                          | Notes                                                                                                                                                        |
| -------------------------- | -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `pendingDecision`          | Decision panel state             | `null` = no panel; `{ kind: "defensive_shift" }` = shift panel; `{ kind: "pinch_hitter", candidates: [...], teamIdx: 0, lineupIdx: N }` = dropdown           |
| `managerMode` (in `setup`) | Shows the DecisionPanel          | Must be `true` for any pending-decision fixture                                                                                                              |
| `managedTeam` (in `setup`) | Which team is managed            | `0` = away, `1` = home                                                                                                                                       |
| `playLog`                  | RBI / hit stats                  | Each entry needs `{ inning, half, batterNum, team, event, runs, rbi }` where `event` is the Hit enum value (Single=0, Double=1, Triple=2, Homerun=3, Walk=4) |
| `inningRuns`               | Line-score display               | `inningRuns[team][inning-1]` = runs that team scored in that inning                                                                                          |
| `lineupOrder`              | Player IDs in batting order      | Always populated for custom-team games                                                                                                                       |
| `playerOverrides`          | Custom names/positions/stat mods | Use player IDs as keys                                                                                                                                       |
| `resolvedMods`             | Pre-computed stat mods           | Needed for `pinch_hitter` candidates' `contactMod`/`powerMod` to be accurate                                                                                 |
| `rosterBench`              | Bench player IDs                 | Required for `pinch_hitter` decisions to show candidates                                                                                                     |

**Minimal fixture checklist:**

1. Build `header` object with `id`, `name`, `seed`, `homeTeamId`, `awayTeamId`, `schemaVersion: 1`, `setup`, and `stateSnapshot`
2. Start from `BASE_STATE` (all array/object fields present with safe defaults) and override only what you need
3. Place the header and events in `e2e/fixtures/<name>.json`
4. Use `await loadFixture(page, "<name>.json")` in the test

### State restoration mechanics

The Saves page opens the seeded local record through the normal restoration path. For a fixture in a previous save format, verify the restored position after conversion. For an unsupported save, verify that the original remains available.

---

## Simulation Metrics Baseline

There are **three complementary ways** to collect aggregate simulation metrics. The right choice depends on the context:

| Method                         | Speed      | Sample size    | Environment            | Authoritative?      | Best for                                |
| ------------------------------ | ---------- | -------------- | ---------------------- | ------------------- | --------------------------------------- |
| Vitest in-process harness      | ~30 s      | 100 games      | Node.js only           | ❌ Directional      | Rapid iteration inside an agent session |
| **MCP browser (agent method)** | **~2 min** | **200+ games** | **Full Chrome + RxDB** | **✅ Ground truth** | **Agent-driven tuning rounds**          |
| Playwright spec runner         | ~20–25 min | 200 games      | Full Chrome + RxDB     | ✅ Ground truth     | CI / human-driven full runs             |

> **For agents (Copilot sessions): use the MCP browser batch-loop method.**
> The Playwright spec (`e2e/tests/metrics-baseline.spec.ts`) is a **reference implementation** that documents the full automated flow. For agent-driven tuning it is far faster to run games directly through the MCP browser using the single-tab batch-loop evaluate — you get results in real time, can interleave with code changes, and can collect 200 games in **under 2 minutes** of wall-clock time (vs ~20–25 minutes for the sequential spec runner).

### Canonical team fixture

All browser metric runs use the **5 teams committed to `e2e/fixtures/metrics-teams.json`**:

- Charlotte Bears (CHB)
- Denver Raiders (DRD)
- San Antonio Giants (SAG)
- Portland Foxes (PTF)
- Nashville Comets (NSC)

**This fixture is the single source of truth for all tuning passes.** Never recreate teams by clicking "Generate Random" — each run produces different random rosters, making cross-pass comparisons meaningless. The 10 canonical matchup combos are:

```
s1:  Charlotte Bears  @ Denver Raiders
s2:  Denver Raiders   @ Charlotte Bears
s3:  San Antonio Giants @ Portland Foxes
s4:  Portland Foxes   @ Nashville Comets
s5:  Nashville Comets @ San Antonio Giants
s6:  Charlotte Bears  @ San Antonio Giants
s7:  Denver Raiders   @ Portland Foxes
s8:  San Antonio Giants @ Nashville Comets
s9:  Portland Foxes   @ Charlotte Bears
s10: Nashville Comets @ Denver Raiders
```

Seeds are strings: `s1g1`, `s1g2`, … `s1g20` for matchup block s1 with 20 seeds (200 games total = 10 matchups × 20 seeds).

### Starting the preview server for MCP browser automation

The `playwright-isolated-browser_*` MCP tools (Chrome controlled by the `playwright-isolated` MCP server) can reach `http://127.0.0.1:5173/` directly — the Playwright `webServer` handshake is **not the only path**; a plain `nohup` server also works. The one prerequisite is:

1. **Vite bound to `0.0.0.0`**, not the default `::1` loopback.

**Recommended bootstrap — direct `nohup` approach:**

```bash
# Build first (required — preview serves dist/)
# Run from the repo root
yarn build

# Start vite preview bound to all interfaces, detached from the shell
nohup npx vite preview --port 5173 --host 0.0.0.0 >> vite-preview.log 2>&1 &
disown

# Wait for the server to come up, then verify
sleep 4
curl -s -o /dev/null -w "HTTP %{http_code}" http://127.0.0.1:5173/
```

Once the server is up, navigate the MCP browser to `http://127.0.0.1:5173` using `playwright-isolated-browser_navigate`.

**Alternative — let Playwright own the server (also works):**

```bash
# Build first (required — preview serves dist/)
yarn build

# Start the Playwright metrics test in the background.
# Its webServer config starts `npx vite preview --port 5173` as a child process.
# Run from the repo root
npx playwright test --config=playwright-metrics.config.ts --project=desktop >> playwright-bg.log 2>&1 &
disown

# Wait ~12 seconds for vite preview to boot, then verify
sleep 12 && ss -tlnp | grep 5173
curl -s -o /dev/null -w "HTTP %{http_code}" http://127.0.0.1:5173/
```

With this approach the Playwright process owns the server. It has a 60-minute timeout; if it exits mid-session, restart it with the same command.

**Key requirement — bind address:**

Vite's default `--host` resolves to `::1` (IPv6 loopback). MCP Chrome connects over IPv4, so it cannot reach `::1`. Always pass `--host 0.0.0.0` when starting preview manually.

If you encounter connection problems, see § "Troubleshooting: MCP browser not working" below.

### Troubleshooting: MCP browser not working

If a `playwright-isolated-browser_*` call fails or the browser won't start, first confirm the `playwright-isolated` process is running with the correct flags:

```bash
ps -ef | grep "@playwright/mcp" | grep -- "--isolated" | grep -v grep
```

If the process is missing, the `playwright-isolated` MCP server was not spawned. Verify the GitHub repo settings under **Settings → Copilot → MCP servers** contain a `"playwright-isolated"` key (not `"playwright"`) with `command: "npx"` and `args: ["@playwright/mcp@latest", "--no-sandbox", "--isolated"]` — `@playwright/mcp@latest` is the npx package name; `--no-sandbox` and `--isolated` are the Playwright MCP server flags. The key name must **not** be `"playwright"` — that name collides with the default pre-started systemd service and the repo config will be silently ignored.

### Agent method: MCP browser with batch-loop evaluate (preferred for tuning rounds)

This is the **fastest way for an agent to collect 200+ browser game metrics**. In Instant mode, game simulation completes in essentially **zero wall-clock time** — a 9-inning game renders in <100ms on the active tab. The only real timing cost is MCP tool-call overhead (~2–3 seconds per `playwright-isolated-browser_*` call).

> **Key insight: use a single `evaluate` call that loops over many games.** A single `playwright-isolated-browser_evaluate` call can start a game, `await waitForFinal()`, collect stats, and immediately start the next game — all inside the JS context, with zero MCP round-trips between games. 10 games per tab = 1 evaluate call ≈ 2–3 seconds of wall-clock time. For a 200-game run, change the loop to `g<=20` (20 games per tab, one evaluate call per tab across 10 tabs) = ~10 evaluate calls + ~10 tab-switch calls ≈ **under 2 minutes of total wall-clock time**.

> **Background tabs DO NOT advance.** Browsers throttle background-tab JS timers to a minimum of ~1000ms. In Instant mode, a game that completes in <100ms on the active tab takes several minutes frozen in a background tab. **Do not rely on background tabs finishing games while you are on another tab.** The batch-loop approach below handles this correctly by running all games for a tab sequentially within a single active-tab evaluate call.

#### One-time setup per session

1. Build the app and start the preview server (see above).
2. Navigate the MCP browser to `http://127.0.0.1:5173`.
3. Set localStorage for Instant mode + no-manager — **this applies to all tabs on the same origin**:
   ```js
   localStorage.setItem("speed", "0"); // SPEED_INSTANT
   localStorage.setItem("announcementVolume", "0"); // mute TTS
   localStorage.setItem("alertVolume", "0"); // mute alerts
   localStorage.setItem("_e2eNoInningPause", "1"); // skip half-inning pause
   localStorage.setItem("managerMode", "false"); // fully unmanaged
   ```
   > **Speed note:** The Speed choice on `/exhibition/new` writes `broadcastSettings.pacing`. Without it, the game falls back to `localStorage.speed`. The `"speed": "0"` set here (SPEED_INSTANT) is shared across all same-origin tabs in Chromium, so you only need to set it once, and the form then shows Instant selected. If you are unsure whether Instant mode is active, confirm via the game controls dropdown on any running game tab.
4. Seed `e2e/fixtures/metrics-teams.json` using the Playwright `importTeamsFixture` helper before collecting metrics. The app has no player-facing file import. Teams persist in RxDB for the entire browser session.
5. Clear any previous results and console error log:
   ```js
   localStorage.removeItem("metricsResults");
   localStorage.removeItem("metricsConsoleErrors");
   // Install a persistent console-error capture shim on the current page.
   // Re-run this after each navigation (it survives within a page context only).
   // Restore any previous shim first to avoid double-wrapping on re-run.
   if (window.__metricsOrig) {
     console.error = window.__metricsOrig.error;
     console.warn = window.__metricsOrig.warn;
   }
   const _orig = (window.__metricsOrig = { error: console.error, warn: console.warn });
   console.error = (...a) => {
     _orig.error(...a);
     const msgs = JSON.parse(localStorage.getItem("metricsConsoleErrors") || "[]");
     msgs.push("[E] " + a.join(" "));
     localStorage.setItem("metricsConsoleErrors", JSON.stringify(msgs));
   };
   console.warn = (...a) => {
     _orig.warn(...a);
     const msgs = JSON.parse(localStorage.getItem("metricsConsoleErrors") || "[]");
     msgs.push("[W] " + a.join(" "));
     localStorage.setItem("metricsConsoleErrors", JSON.stringify(msgs));
   };
   ```
   > **Note:** The shim captures errors from the current page context only. When you navigate between pages the shim is reset — reinstall it after each page load, or use `playwright-isolated-browser_console_messages` at the end to see all accumulated messages for the session.

#### Running a single game and collecting stats

```js
// ── 1. Navigate to the new game form ──────────────────────────────────────
// (use playwright-isolated-browser_navigate to go to http://127.0.0.1:5173/exhibition/new)
// (use playwright-isolated-browser_wait_for to wait for "Play Ball" to appear)

// ── 2. Set teams + seed via JS injection ──────────────────────────────────
// Speed does NOT need to be set here — it is already Instant via localStorage.
// (use playwright-isolated-browser_evaluate with the snippet below)
(async function (away, home, seed) {
  await new Promise((r) => {
    const c = () =>
      document.querySelector('[data-testid="new-game-custom-away-team-select"]')
        ? r()
        : setTimeout(c, 100);
    c();
  });
  function setSelect(testId, label) {
    const el = document.querySelector(`[data-testid="${testId}"]`);
    const opt = [...el.options].find((o) => o.text.includes(label));
    const ns = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value").set;
    ns.call(el, opt.value);
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }
  function setSeed(val) {
    const el = document.querySelector('[data-testid="seed-input"]');
    const ns = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
    ns.call(el, val);
    const fk = Object.keys(el).find((k) => k.startsWith("__reactFiber"));
    if (fk) el[fk]?.memoizedProps?.onChange?.({ target: el });
    else el.dispatchEvent(new Event("input", { bubbles: true }));
  }
  setSelect("new-game-custom-away-team-select", away);
  setSelect("new-game-custom-home-team-select", home);
  setSeed(seed);
  await new Promise((r) => setTimeout(r, 300));
  document.querySelector('[data-testid="play-ball-button"]').click();
  return `${away} @ ${home} seed=${seed} started`;
})("Charlotte Bears", "Denver Raiders", "s1g1");

// ── 3. Wait for FINAL ─────────────────────────────────────────────────────
// (use playwright-isolated-browser_wait_for with text="FINAL", timeout ~30s)

// ── 4. Collect stats and accumulate in localStorage ───────────────────────
// (use playwright-isolated-browser_evaluate with the snippet below)
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  // Ensure "This game" tab is active
  const thisGame = document.querySelector('[data-testid="stats-tab-this-game"]');
  if (thisGame) {
    thisGame.click();
    await sleep(150);
  }
  function readTable() {
    let ab = 0,
      h = 0,
      bb = 0,
      k = 0;
    for (const row of document.querySelectorAll("table tbody tr")) {
      if (row.closest('[data-testid="scoreboard"]')) continue;
      const cells = [...row.querySelectorAll("td")];
      if (cells.length < 6) continue;
      const n = (i) => {
        const t = cells[i]?.textContent?.trim();
        return t && t !== "–" ? parseInt(t, 10) || 0 : 0;
      };
      ab += n(2);
      h += n(3);
      bb += n(4);
      k += n(5);
    }
    return { ab, h, bb, k };
  }
  const tabs = document.querySelectorAll('[role="tab"]');
  tabs[0].click();
  await sleep(200);
  const away = readTable();
  tabs[1].click();
  await sleep(200);
  const home = readTable();
  const sb = document.querySelector('[data-testid="scoreboard"]');
  const hdrs = [...(sb?.querySelectorAll("thead tr th,thead tr td") || [])];
  const rIdx = hdrs.findIndex((c) => c.textContent?.trim() === "R");
  const scores = [...(sb?.querySelectorAll("tbody tr") || [])]
    .filter((r) => r.querySelectorAll("td").length > 3)
    .slice(0, 2)
    .map((row) => {
      const cells = [...row.querySelectorAll("td")];
      return rIdx >= 0 ? parseInt(cells[rIdx]?.textContent?.trim() || "0") || 0 : 0;
    });
  const result = {
    ab: away.ab + home.ab,
    h: away.h + home.h,
    bb: away.bb + home.bb,
    k: away.k + home.k,
    awayScore: scores[0] ?? 0,
    homeScore: scores[1] ?? 0,
  };
  const results = JSON.parse(localStorage.getItem("metricsResults") || "[]");
  results.push(result);
  localStorage.setItem("metricsResults", JSON.stringify(results));
  return { count: results.length, lastResult: result };
})();
```

#### Combined collect + start next game (preferred — halves MCP tool-call count)

Instead of 4 tool calls per game (switch tab → collect evaluate → navigate → inject+start evaluate), use a single `playwright-isolated-browser_evaluate` that collects stats **and** clicks "New Game" then injects the next matchup — reducing to 2 calls per game (switch tab → combined evaluate):

```js
// After a game reaches FINAL, use this single evaluate to collect AND start the next game.
// This halves MCP tool-call overhead vs the separate collect → navigate → inject flow.
(async function (nextAway, nextHome, nextSeed) {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // ── Collect stats from completed game ─────────────────────────────────────
  const thisGame = document.querySelector('[data-testid="stats-tab-this-game"]');
  if (thisGame) {
    thisGame.click();
    await sleep(150);
  }
  function readTable() {
    let ab = 0,
      h = 0,
      bb = 0,
      k = 0;
    for (const row of document.querySelectorAll("table tbody tr")) {
      if (row.closest('[data-testid="scoreboard"]')) continue;
      const cells = [...row.querySelectorAll("td")];
      if (cells.length < 6) continue;
      const n = (i) => {
        const t = cells[i]?.textContent?.trim();
        return t && t !== "–" ? parseInt(t, 10) || 0 : 0;
      };
      ab += n(2);
      h += n(3);
      bb += n(4);
      k += n(5);
    }
    return { ab, h, bb, k };
  }
  const tabs = document.querySelectorAll('[role="tab"]');
  tabs[0].click();
  await sleep(200);
  const awayStats = readTable();
  tabs[1].click();
  await sleep(200);
  const homeStats = readTable();
  const sb = document.querySelector('[data-testid="scoreboard"]');
  const hdrs = [...(sb?.querySelectorAll("thead tr th,thead tr td") || [])];
  const rIdx = hdrs.findIndex((c) => c.textContent?.trim() === "R");
  const scores = [...(sb?.querySelectorAll("tbody tr") || [])]
    .filter((r) => r.querySelectorAll("td").length > 3)
    .slice(0, 2)
    .map((row) => {
      const cells = [...row.querySelectorAll("td")];
      return rIdx >= 0 ? parseInt(cells[rIdx]?.textContent?.trim() || "0") || 0 : 0;
    });
  const result = {
    ab: awayStats.ab + homeStats.ab,
    h: awayStats.h + homeStats.h,
    bb: awayStats.bb + homeStats.bb,
    k: awayStats.k + homeStats.k,
    awayScore: scores[0] ?? 0,
    homeScore: scores[1] ?? 0,
  };
  const results = JSON.parse(localStorage.getItem("metricsResults") || "[]");
  results.push(result);
  localStorage.setItem("metricsResults", JSON.stringify(results));

  // ── Navigate to new game form and start next game ─────────────────────────
  // "New Game" button appears after FINAL — click it to navigate (SPA push-state).
  const newGameBtn = document.querySelector('[data-testid="new-game-button"]');
  if (newGameBtn) {
    newGameBtn.click();
  } else {
    // Fallback: push state directly into React Router
    window.history.pushState({}, "", "/exhibition/new");
    window.dispatchEvent(new PopStateEvent("popstate"));
  }
  await sleep(500);
  // Wait for the form to be ready
  await new Promise((r) => {
    const c = () =>
      document.querySelector('[data-testid="new-game-custom-away-team-select"]')
        ? r()
        : setTimeout(c, 100);
    c();
  });
  function setSelect(testId, label) {
    const el = document.querySelector(`[data-testid="${testId}"]`);
    const opt = [...el.options].find((o) => o.text.includes(label));
    const ns = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value").set;
    ns.call(el, opt.value);
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }
  function setSeed(val) {
    const el = document.querySelector('[data-testid="seed-input"]');
    const ns = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
    ns.call(el, val);
    const fk = Object.keys(el).find((k) => k.startsWith("__reactFiber"));
    if (fk) el[fk]?.memoizedProps?.onChange?.({ target: el });
    else el.dispatchEvent(new Event("input", { bubbles: true }));
  }
  setSelect("new-game-custom-away-team-select", nextAway);
  setSelect("new-game-custom-home-team-select", nextHome);
  setSeed(nextSeed);
  await sleep(300);
  document.querySelector('[data-testid="play-ball-button"]').click();
  return {
    collected: result.awayScore + "-" + result.homeScore,
    started: `${nextAway} @ ${nextHome} ${nextSeed}`,
    total: results.length,
  };
})("Charlotte Bears", "Denver Raiders", "s1g2");
```

> **Why this works:** After FINAL the app shows a "New Game" button that navigates to `/exhibition/new` via React Router's SPA push-state (no full page reload). The evaluate continues executing in the same JavaScript context, so you can collect stats and start the next game within a single tool call. If the "New Game" button's `data-testid` is not found, the snippet falls back to `history.pushState`.

#### Reading aggregate results

After any number of games, evaluate this snippet to see running totals:

```js
const r = JSON.parse(localStorage.getItem("metricsResults") || "[]");
const PA = r.reduce((s, g) => s + g.ab + g.bb, 0);
const BB = r.reduce((s, g) => s + g.bb, 0);
const K = r.reduce((s, g) => s + g.k, 0);
const H = r.reduce((s, g) => s + g.h, 0);
const runs = r.reduce((s, g) => s + g.awayScore + g.homeScore, 0);
`${r.length} games | BB%=${((BB / PA) * 100).toFixed(1)}% | K%=${((K / PA) * 100).toFixed(1)}% | H/PA=${(H / PA).toFixed(3)} | R/game=${(runs / r.length).toFixed(1)} | BB/game=${(BB / r.length).toFixed(1)}`;
```

#### Reading console errors and warnings

After a batch of games, use the **`playwright-isolated-browser_console_messages`** tool to retrieve all console messages accumulated since the browser session started. This is the most reliable way to see errors across page navigations.

For a quick summary filtered to actionable errors only (excludes known noise like the RxDB premium banner and blocked GTM):

```js
// Evaluate this on any page after the batch to see filtered errors
const KNOWN_NOISE = ["ERR_BLOCKED_BY_CLIENT", "RxDB Open Core RxStorage", "AudioContext"];
const msgs = JSON.parse(localStorage.getItem("metricsConsoleErrors") || "[]");
const filtered = msgs.filter((m) => !KNOWN_NOISE.some((n) => m.includes(n)));
filtered.length ? filtered.slice(0, 20).join("\n") : "No unexpected errors";
```

Common expected errors during Instant-mode batch runs:

| Error                         | Cause                       | Impact |
| ----------------------------- | --------------------------- | ------ |
| `ERR_BLOCKED_BY_CLIENT` (GTM) | Ad-blocker in browser       | None   |
| RxDB premium upsell banner    | Expected on every RxDB init | None   |

If you see errors outside this table — especially React render errors, unhandled rejections, or `TypeError` — investigate before accepting the metrics.

#### Efficiency: single-tab batch loop (recommended approach)

**⚠️ Background tabs do NOT advance.** Browsers throttle background-tab JavaScript timers to a minimum of ~1000ms. In Instant mode, a game that completes in <100ms on the active tab would take several minutes frozen in a background tab. Do not rely on pipelining across tabs.

The recommended approach is the **single-tab batch-loop evaluate**: a single `playwright-isolated-browser_evaluate` call that loops over multiple games sequentially on the active tab. Simulation in Instant mode takes <100ms per game; the only overhead is the polling sleep calls inside the evaluate. 10 games complete inside a single evaluate call in ~2–3 seconds of wall-clock time.

```js
// Single batch-loop evaluate: runs N games on the current tab in one MCP call.
// ⬇ Edit these three values before calling:
const away = "Charlotte Bears"; // away team name — must exactly match a seeded team name
const home = "Denver Raiders"; // home team name — valid names: Charlotte Bears, Denver Raiders, San Antonio Giants, Portland Foxes, Nashville Comets
const prefix = "s1"; // seed prefix, e.g. 's1' → s1g1, s1g2, …
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  function collectGame() {
    let ab = 0,
      h = 0,
      bb = 0,
      k = 0;
    const tabs = document.querySelectorAll('[role="tab"]');
    [0, 1].forEach((i) => {
      if (tabs[i]) {
        tabs[i].click();
        for (const row of document.querySelectorAll("table tbody tr")) {
          const cells = [...row.querySelectorAll("td")];
          if (cells.length < 6) continue;
          const n = (j) => {
            const t = cells[j]?.textContent?.trim();
            return t && t !== "–" ? parseInt(t) || 0 : 0;
          };
          ab += n(2);
          h += n(3);
          bb += n(4);
          k += n(5);
        }
      }
    });
    const sb = document.querySelector('[data-testid="scoreboard"]');
    const hdrs = sb
      ? [...sb.querySelectorAll("thead tr th,thead tr td")].map((c) => c.textContent.trim())
      : [];
    const rIdx = hdrs.indexOf("R");
    const scores = [...(sb?.querySelectorAll("tbody tr") || [])].slice(0, 2).map((r) => {
      const cells = [...r.querySelectorAll("td")];
      return rIdx >= 0 ? parseInt(cells[rIdx]?.textContent?.trim() || "0") || 0 : 0;
    });
    return { ab, h, bb, k, awayScore: scores[0] ?? 0, homeScore: scores[1] ?? 0 };
  }
  function setSelect(testid, val) {
    const el = document.querySelector('[data-testid="' + testid + '"]');
    if (!el) return false;
    const opt = [...el.options].find((o) => o.text.includes(val) || o.value === val);
    if (!opt) return false;
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value").set.call(el, opt.value);
    el.dispatchEvent(new Event("change", { bubbles: true }));
    return true;
  }
  function setInput(testid, val) {
    const el = document.querySelector('[data-testid="' + testid + '"]');
    if (!el) return false;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, val);
    const fk = Object.keys(el).find((k) => k.startsWith("__reactFiber"));
    if (fk) el[fk]?.memoizedProps?.onChange?.({ target: el });
    else el.dispatchEvent(new Event("input", { bubbles: true }));
    return true;
  }
  async function waitFor(sel, t = 5000) {
    const e = Date.now() + t;
    while (Date.now() < e) {
      if (document.querySelector(sel)) return true;
      await sleep(50);
    }
    return false;
  }
  async function waitForFinal(t = 30000) {
    const e = Date.now() + t;
    while (Date.now() < e) {
      if (document.body.textContent.includes("FINAL")) return true;
      await sleep(100);
    }
    return false;
  }

  const arr = JSON.parse(localStorage.getItem("metricsResults") || "[]");
  const results = [];
  // ⬇ away, home, prefix are defined above — change them before calling

  // Optionally collect an already-FINAL game first
  if (document.body.textContent.includes("FINAL")) {
    const r = collectGame();
    arr.push(r);
    results.push({
      seed: "existing",
      score: `${r.awayScore}-${r.homeScore}`,
      runs: r.awayScore + r.homeScore,
    });
    document.querySelector('[data-testid="new-game-button"]')?.click();
    await sleep(400);
  }

  for (let g = 1; g <= 10; g++) {
    await waitFor('[data-testid="new-game-custom-away-team-select"]');
    setSelect("new-game-custom-away-team-select", away);
    setSelect("new-game-custom-home-team-select", home);
    setInput("seed-input", `${prefix}g${g}`);
    await sleep(200);
    document.querySelector('[data-testid="play-ball-button"]')?.click();
    await waitForFinal(30000);
    const r = collectGame();
    arr.push(r);
    results.push({
      seed: `${prefix}g${g}`,
      score: `${r.awayScore}-${r.homeScore}`,
      runs: r.awayScore + r.homeScore,
    });
    document.querySelector('[data-testid="new-game-button"]')?.click();
    await sleep(400);
  }
  localStorage.setItem("metricsResults", JSON.stringify(arr));
  return { total: arr.length, thisRun: results };
})();
```

**Quick smoke check (100 games, ~50–60 s):** Open 10 tabs, run the snippet above on each (10 games/tab × 10 tabs = 100 games). Useful for direction-checking, not for policy-compliant tuning rounds.

**Minimum tuning round (200 games, ~90–120 s):** Change `g<=10` to `g<=20` in the loop above to collect 20 games per tab. Run across 10 tabs for 200 games total. **200 games is the minimum required before drawing any tuning conclusions.**

**Workflow (applies to both):**

1. Open 10 browser tabs (one per matchup block) — they only need to be on any valid app page.
2. On each tab, run the batch-loop evaluate with the appropriate `away`, `home`, and `prefix` for that matchup block.
3. After all tabs complete, collect aggregate results with the summary snippet below.

**Timing breakdown (verified from actual 108-game run on 2026-03-09):**

- Simulation time per game: **<100ms** (essentially zero in Instant mode on active tab)
- Time per batch-loop evaluate (10 games): **~2–3 seconds** (MCP tool-call overhead only)
- Tab-switch calls: **~2 seconds each**
- Total for 100 games (10 tabs × 10 games, loop `g<=10`): **~10 evaluate calls + 10 tab-switch calls ≈ 50–60 seconds**
- Total for 200 games (10 tabs × 20 games, loop `g<=20`): **~10 evaluate calls + 10 tab-switch calls ≈ 90–120 seconds**

The game simulation in Instant mode is never the bottleneck. The only overhead is MCP tool-call round-trips.

### Playwright spec runner: reference implementation for automated runs

`e2e/tests/metrics-baseline.spec.ts` is the **canonical automated implementation** of the above MCP workflow. It is:

- A faithful, self-contained reference showing exactly what a correct 200-game metrics run looks like
- Useful for running metrics in CI or in a human terminal session without MCP
- Configured via `playwright-metrics.config.ts` (60-minute timeout, desktop Chromium)
- **Captures all console errors and warnings** via a `page.on('console', ...)` listener and prints a filtered summary (excluding known noise) after the metrics box
- **Not the fastest option for agent sessions** — it runs games sequentially (one at a time), taking ~20–25 minutes for 200 games. The single-tab batch-loop approach above can collect 200 games in under 2 minutes of wall-clock time via MCP.

```bash
# Build first, then run the spec
yarn build
npx playwright test --config=playwright-metrics.config.ts --project=desktop
```

The spec runs `GAMES_PER_BLOCK` games per matchup block. `GAMES_PER_BLOCK = 20` gives 200 games (the minimum per tuning-round policy). Change it to `30` for a 300-game final validation run.

### Vitest in-process harness vs browser run

The project has three ways to measure simulation metrics at scale:

|                    | Stock-team harness                        | Custom-team harness                              | Browser run (MCP or spec)                           |
| ------------------ | ----------------------------------------- | ------------------------------------------------ | --------------------------------------------------- |
| **File**           | `src/test/calibration/simHarness.test.ts` | `src/test/calibration/customTeamMetrics.test.ts` | MCP browser / `metrics-baseline.spec.ts`            |
| **Speed**          | ~5 s                                      | ~30 s                                            | ~2 min (MCP batch-loop) / ~20–25 min (spec)         |
| **Teams**          | All-balanced stock players                | `metrics-teams.json` fixture                     | `metrics-teams.json` fixture                        |
| **Environment**    | Node.js only                              | Node.js only                                     | Full Chrome + RxDB + React                          |
| **RNG sequence**   | Pure game logic                           | Pure game logic                                  | Extra `random()` calls from React, RxDB, audio, TTS |
| **Authoritative?** | ❌ Directional only                       | ❌ Directional only                              | ✅ Ground truth                                     |
| **Use for**        | Fastest iteration signal                  | Better fixture match                             | Required final validation                           |

**Key rule:** Never claim a tuning success based solely on the in-process harness. The harness provides a fast directional signal (seconds), but the browser run is the only valid apple-to-apple comparison against prior browser baselines. The harness BB% is typically **~1–2 pp lower** than browser BB% due to PRNG sequence differences.

If the harness and browser results move in opposite directions, the browser result is correct.
