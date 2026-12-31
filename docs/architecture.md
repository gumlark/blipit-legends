# BlipIt Baseball Legends — Architecture

> Part of the Ballgame reference docs. See the [docs index](README.md) or [`.github/copilot-instructions.md`](../.github/copilot-instructions.md) (Copilot-specific).

## The parts and how they fit

```mermaid
flowchart TB
  subgraph app["The app (src/)"]
    adapter["Game adapter<br/>features/gameplay/engineAdapter"]
    classic["Classic view"]
    three["3D Broadcast<br/>packages/broadcast"]
    teamEditor["Team editor<br/>features/customTeams"]
    league["League Mode<br/>features/league, features/leagues"]
    db[("RxDB<br/>src/storage")]
    store["Saved games<br/>features/engineGames"]
  end
  physics["Rapier, for the ball via @blipit/physics,<br/>for the bat via @gumlark/blipit-physics,<br/>and sampled body and arm motion"]
  adapter -- "prepare" --> physics
  physics -- "ball flight, sweeps and support measurements" --> engine
  engine["@blipit/engine<br/>packages/engine"]
  rules["@blipit/league<br/>packages/league"]
  scene["@blipit/scene3d<br/>packages/scene3d"]
  adapter -- "screen state" --> classic
  adapter -- "play events" --> three
  adapter -- "saves" --> store
  league -- "skipped games" --> adapter
  league --> db
  league --> rules
  adapter -- "orders" --> engine
  engine -- "game state" --> adapter
  three -- "play scripts" --> scene
  teamEditor -- "uniform preview" --> scene
  scene --> rules
  store -.-> db
```

- **Watched and skipped games run on [`packages/engine`](#the-engine-plugged-in).** Classic and 3D show the same result. The app converts compatible saves from the previous format before resuming play.
- **3D Broadcast is a second view of the same game.** It never decides a result. See [3D Broadcast](#3d-broadcast).
- **`packages/engine` holds the rules and the players' decisions,** and knows nothing of the app. See [Packages](#packages).

## Packages

The repository is a Yarn workspace. `packages/*` holds code that runs without the app, and [Turborepo](https://turborepo.com) runs each package's checks: `yarn packages:typecheck` runs only package type-checks, `yarn packages:test` runs only package tests, and `yarn packages:check` runs both. `yarn packages:test:coverage` runs package coverage when needed. CI narrows package runs with `--filter=@blipit/...` for only the packages a pull request changes and those that use them ([which checks run when](e2e-testing.md#ci)).

Each package describes itself, and its README is the place for details:

| Package                                                | What it is                                                                                  | More                                                                                                                                        |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| [`@blipit/broadcast`](../packages/broadcast/README.md) | Broadcast presentation: timeline scripts, director, announcers, stadium audio, UI overlays  | [Broadcast architecture](broadcast/architecture.md), [regressions](broadcast/regressions.md)                                                |
| [`@blipit/engine`](../packages/engine/README.md)       | One game, pitch by pitch. Players decide and move, and the result follows                   | [A pitch](../packages/engine/docs/pitch.md), [a play](../packages/engine/docs/play.md), [who decides](../packages/engine/docs/decisions.md) |
| [`@blipit/league`](../packages/league/README.md)       | The rules between games: teams, stats and seasons. The app uses it                          | [Seasons](../packages/league/docs/seasons.md), [teams and stats](../packages/league/docs/teams-and-stats.md)                                |
| [`@blipit/physics`](../packages/physics/README.md)     | A ball in a Rapier world: flight, bounces, walls and roll, for any kind of ball             |                                                                                                                                             |
| [`@blipit/scene3d`](../packages/scene3d/README.md)     | Draws 3D Broadcast: players, movements, ballpark and cameras. Knows no rules and no screens |                                                                                                                                             |
| [`@blipit/testing`](../packages/testing/README.md)     | Shared Vitest setup modules used by root app tests and package tests                        |                                                                                                                                             |

None of them imports from the app, which ESLint enforces. The engine and the league also use no database, page or clock, and keep an order between their folders. See [how the app runs a game](#the-engine-plugged-in) and [how it saves and converts games](rxdb-persistence.md#saved-games-and-conversion).

**A new package needs a README,** which `yarn lint` checks. [CONTRIBUTING.md](../CONTRIBUTING.md#package-docs) says what goes in it.

## 3D Broadcast

3D Broadcast (`packages/broadcast/src/`, drawn by [`packages/scene3d`](../packages/scene3d/README.md)) shows a game like a TV broadcast. With no saved preference, `gameView` starts as `"broadcast"` and captions start on. Setup and in-game controls share this setting. Unsupported graphics or a failed load let the player continue in Classic without erasing the stored choice. [broadcast/architecture.md](broadcast/architecture.md) covers how it is built. Where it meets the rest of the app:

- **It reads, and never decides.** The [adapter](../src/features/gameplay/engineAdapter/playEvents.ts) maps recorded facts into typed events without drawing from the simulation's random stream. 3D acts those out. Seeds, saves and results are the same in both views.
- **Two states, one game.** `PresentationProvider` (`context/presentation.tsx`) holds back what the page shows until the play has been seen, so nothing gives it away. Saving, career stats and league results run in `GameInner`, above the provider, so they see the real state. Code below the provider that needs it uses `useAuthoritativeGameContext`. In Classic there is nothing to wait for.
- **It holds the next pitch.** Auto-play waits until everything simulated has been shown (`usePresentationGate`).
- **It loads only when asked for.** `BroadcastGate` downloads it on first use, so Classic games never fetch three.js. (The team editor's uniform preview fetches it when opened.) If it can't load or crashes, the game goes on in Classic. The service worker leaves it out of the first install and keeps it after that.

## Route Architecture

The app uses **React Router v7** (`react-router` package — not `react-router-dom`) with the data router API (`createBrowserRouter` + `RouterProvider`) defined in `src/router.tsx`. `AppShell` keeps one [shared header](identity.md#shared-components) and an `<Outlet context={outletContext} />`. It owns audio settings, home music and resume availability. During play, Saves and Help register the live dialogs with the header. League games save themselves, so they have no Saves. Opening a header panel temporarily pauses play. `Game` lives at the `/game` route as a real route element (`GamePage`) that mounts on entry and unmounts on navigation away. League games have their own route, described below.

| Route                                                      | Component                         | Notes                                                                                                              |
| ---------------------------------------------------------- | --------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `/`                                                        | `HomeScreen`                      | League and exhibition actions, games in progress, shortcuts and footer                                             |
| `/exhibition/new`                                          | `ExhibitionSetupPage`             | Primary new-game entry point; defaults to Custom Teams tab                                                         |
| `/game`                                                    | `GamePage`                        | Mounts on entry, unmounts on navigate-away; state persisted to RxDB on unmount                                     |
| `/game/league/:seasonGameId`                               | `LeagueGamePage`                  | One league game; see [League games](#league-games)                                                                 |
| `/teams`                                                   | `ManageTeamsScreen`               | Custom team list                                                                                                   |
| `/teams/new`                                               | `ManageTeamsScreen` (create view) | URL-routed editor; browser-back returns to list                                                                    |
| `/teams/:id/edit`                                          | `ManageTeamsScreen` (edit view)   | Loader redirects to `/teams` if team ID missing; shows loading/not-found states on deep-link                       |
| `/saves`                                                   | `SavesPage`                       | Standalone saves list; navigates to `/game` only after a save is loaded                                            |
| `/leagues`                                                 | `LeaguesHubPage`                  | Active and past seasons                                                                                            |
| `/leagues/new`                                             | `LeagueSetupWizard`               | Creates a season                                                                                                   |
| `/leagues/:seasonId`                                       | `SeasonHomePage`                  | Standings and advancing the season; `/schedule` and `/teams/:seasonTeamId` below it                                |
| `/leagues/:seasonId/teams/:seasonTeamId/players/:playerId` | `SeasonPlayerPage`                | A league player's stats, this season first. Link with `seasonPlayerPath` (`features/leagues/utils/leaguePaths.ts`) |
| `/stats`, `/stats/:teamId`                                 | `CareerStatsPage`                 | Career stats; one player at `/stats/players/:playerId` or `/stats/:teamId/players/:playerId`                       |
| `/credits`, `/contact`                                     | `CreditsPage`, `ContactPage`      | Credits for work by others; bug reports and messages                                                               |
| `/help/…`                                                  | static pages from `help-site/`    | How to Play. Not part of the app: see [The help site](#the-help-site)                                              |

### League games

`LeagueGamePage` gives each league game an address. The address only says which game: `loadLeagueGame` (`features/leagues/utils/leagueGame.ts`) reads from the season whether it can be played.

- The season pages open it with `{ choice: "manage" | "watch" }` in `location.state`, which starts the game. Each choice is followed once (`LeagueGamePage/followedChoices.ts`), so a reload continues the game instead.
- Without a choice, the game that was left continues if it is this one (`features/leagues/storage/keptLeagueGame.ts`). Otherwise the page asks, so a bookmark never starts a game.
- A game that is finished, on a later day, in a season that ended, or not on this device is never played. The page says why.
- `/game` with nothing to start hands over to the league page when a league game was played last.
- The page tells the buttons inside the game where they lead through `GamePlaceProvider` (`features/gameplay/context/gamePlace.ts`). A save loaded there opens at `/game`.
- Code that asks "is a game on this page?" uses `isGamePath` (`shared/utils/gamePath.ts`), never `pathname === "/game"`.

The schedule offers Watch and Simulate, plus Play for the managed team, for each unfinished game of the current day. Simulate plays only that game (`simulateGame`), and settling its result moves the day or ends the season when it was the last one. A game that was left partway is only simulated after a question, as on the season page (`features/leagues/utils/leftGames.ts`).

A finished game has a box score at `/leagues/:seasonId/games/:seasonGameId` (`SeasonGamePage`), opened from the schedule and from a team's results. `features/leagues/storage/gameBreakdown.ts` is the only place that knows where its parts are saved. Older games have fewer parts, and the page names what is missing instead of filling it in. The winning and losing pitcher aren't saved: `features/leagues/utils/pitchersOfRecord.ts` works them out from the line score and the pitchers' outs and runs.

**AppShellOutletContext** — all navigation callbacks and session state passed through outlet context to child routes:

- `onStartGame(setup: ExhibitionGameSetup)` — navigates to `/game` with `pendingGameSetup` in `location.state`
- `onLoadSave(slot: SaveDoc)` — navigates to `/game` with `pendingLoadSave` in `location.state`
- `onGameSessionStarted()` — called by `GamePage` once a session is active (gates the way back to it on the saves page)
- `onSaveDeleted()` — called by `SavesPage`; takes that way back away when the deleted save was the game to go on with
- `hasActiveSession` — `true` while there is a game to go back to: one that was started or loaded on this page, or, after a reload, the one `/game` would continue (`hasGameToResume` in `features/gameplay/utils/gameToResume.ts`)

---

## Auto-play

Auto-play is implemented in `src/features/gameplay/hooks/useAutoPlayScheduler.ts`:

> **Note:** The game is always auto-play unless paused. There is **no step-by-step pitch mode**. The scheduler runs continuously, in Classic at the selected speed and in 3D at that view's own pace. It only pauses when: (a) the user presses the pause button, (b) a Manager Mode decision is pending, (c) the tab or app is in the background (`useAway`; Picture-in-Picture, or announcers with a recorded voice in 3D, keep it going), (d) 3D Broadcast is still showing the last play or holding the game, (e) the help, or Decision Tuning on a phone, is open, or (f) `GamePage` unmounts.

- Speech-gated `setTimeout` scheduler (`tick`) that calls `handlePitch()`. Receives `inning` and `atBat` as direct values for proper React dependency tracking.
- **Who talks in Classic** — `useClassicBooth` loads the recorded announcers (`packages/broadcast/src/booth/classic`) once a game is on and the announcer's volume is up. They say all there is to say about a play in one go; `setBoothTalking` makes `isSpeechPending()` true until the last word, so the next pitch waits, 20 seconds at most. If the list of recordings can't be had, the Web Speech voice in `utils/tts.ts` calls that whole game. The two never mix.
- **Route-aware pause** — `GamePage` unmounts when the user navigates away from `/game`, which cancels the scheduler's cleanup function. No `isRouteActive` flag needed — the component lifecycle handles it.
- Manager Mode pausing — when `pendingDecision` is set, the scheduler returns early and restarts once the decision resolves.
- All settings are persisted in `localStorage` (`speed`, `announcementVolume`, `alertVolume`, `managerMode`, `strategy`, `managedTeam`, `managerDecisionValues`, `decisionSeconds`, `gameView`) and restored on page load.

**Persistence split:**

| What                                                               | Where                                                       |
| ------------------------------------------------------------------ | ----------------------------------------------------------- |
| Game save state + events                                           | RxDB (`engineGames` + `engineEvents` via `EngineGameStore`) |
| UI preferences (speed, volume, managerMode, strategy, managedTeam) | `localStorage`                                              |

---

## Manager Mode & Decision System

- `packages/engine/src/steps/decide.ts` determines when to ask the manager for a decision. Each side controls its own choices, such as a steal for the batting team or an intentional walk for the fielding team. `brains/manager.ts` handles computer decisions.
- `src/features/gameplay/engineAdapter/prompts.ts` translates a question for the panel and maps button and notification actions back to an answer.
- `DecisionPanel/index.tsx` renders the panel, plays a chime, shows a browser notification via service worker, and runs a countdown bar: 10 or 30 seconds, or none (`answerTime.ts`, stored as `decisionSeconds`; opening Decision Tuning stops it for the question that is waiting).

### The engine plugged in

`packages/engine` plays exhibitions and league games. `Game/index.tsx` loads the adapter and Rapier before play. If loading fails, the player can retry without losing progress. `engineAdapter/headless.ts` simulates skipped league games with the same physics, in workers (`features/league/sim/skippedGameWorker.ts`). The games of one day are played side by side, up to eight at once on a big computer and two on a phone or tablet. If a worker fails, the page plays the game itself from the same seed. A startup failure there leaves the scheduled game open for retry.

- `src/features/gameplay/context/engine.ts` defines the interface between the screens and the adapter. Keep the implementation behind the dynamic import.
- `engineAdapter/` is imported dynamically as `@feat/gameplay/engineAdapter` by `Game/index.tsx`. It translates actions into orders and answers, and shows the engine's game as the screens' `State`, play-by-play lines and play events. The service worker keeps that chunk for offline play.
- `engineAdapter/lineups.ts` gives the engine the nine fielders it needs when a roster has gaps or two players at one position.
- `engineAdapter/teams.ts` makes a small, bounded power/speed tradeoff from rostered players' height and weight when building the team sheet. Each measurement works independently; a missing weight is estimated from height, and a player without a look stays neutral. The saved engine setup contains the adjusted ratings, so changing a roster later cannot change a game already in progress; no extra random draws are made. New games made from older teams with generated heights can differ from earlier versions.
- `State.atBatPitches` carries the pitch kind and speed in `reading`. `readingText()` formats them for `LineScore` and the 3D score box (for example, “94 mph Fastball”). Omit the reading if the saved pitch has no measurement.
- See [saved games and conversion](rxdb-persistence.md#saved-games-and-conversion) for checkpoints, interrupted writes and resuming from a previous save format.

To inspect a pitch during development, open an app page with `?pitchNotes=on`. The “Last pitch” card (`components/PitchNoteCard`) shows what the batter saw, how they swung and what came of it. Use `?pitchNotes=off` to hide the card.

#### What 3.0 calculates

The app version and `ENGINE_VERSION` are separate. Revision 7 introduced the connected movement model and revision 8 changes tracked batting aim. The [pitch step](../packages/engine/src/steps/pitch.ts) adjusts the computer hitter’s estimate from early observations. The actual sweep still determines contact. Use the [per-game comparison](realism-game-balance.md) to evaluate changes across rosters. A recorded result stays fixed when a compatible game resumes. Future pitches use the installed revision.

1. [Player setup](../src/features/gameplay/engineAdapter/teams.ts) builds team sheets. Season snapshots carry measurements for starters, reserves and pitchers. Preserve missing fields on older records. Ratings, fatigue and build have different roles.
2. The [physics adapter](../src/features/gameplay/engineAdapter/physics.ts) loads the shared sweep solver, drives the tag arm and samples [connected body movements](realism-body-rig.md). It prepares players between frames while the game can already save. A first use can solve synchronously. Cache keys use bounded dimensions rather than identity. Keep up to 2,048 compact movement responses and 64 animation clips. A discarded clip can be rebuilt. Neither a Rapier world nor a cache belongs in a save.
3. The [field clock](../packages/engine/src/referee/timing.ts) orders possession, contact and arrival within a tick. The [base umpire](realism-umpires.md) can make a close call while preserving the underlying contact times. Broadcast samples those plays against its own presentation clock. A camera change cannot change the call.
4. A [same-address upgrade](rxdb-persistence.md#saved-games-and-conversion) reopens the existing database. A [copy between addresses](portable-progress.md) needs a separate verified handoff. Installing a new worker does not move origin storage.

#### Profiling player decisions

A watched game belongs to the page, and a worker plays along with it (`engineAdapter/ahead.ts`, `playAhead.ts`). While a pitch is being watched, the worker works out the next one, as if nobody stepped in. When the page then does just that, it takes the finished step. After any other action, or when the worker isn't done, the page works the step out itself. Both ways give the same step, so nothing waits for the worker or depends on it. It gets the whole game once and only actions after that. It sends back what changed (`shared/utils/patch.ts`, about 10 KB instead of 400), and whatever a step left alone stays the page's own object. A device that says it has little memory or two cores has no such worker, and one that fails is closed for good.

Phones and tablets all follow the same rule, whatever browser they have. Module workers are a normal part of Safari since iOS 15 and of Firefox for Android since 114, but [neither tells a page its memory](https://developer.mozilla.org/en-US/docs/Web/API/Navigator/deviceMemory), and [Safari only ever says 4 or 8 cores](https://bugs.webkit.org/show_bug.cgi?id=233381). So a device goes without a worker only when it says that it is too small (`packages/broadcast/src/roomForWorker.ts`). WebKit's bug reports speak of [about 1.5 GB for a page on an iPhone](https://bugs.webkit.org/show_bug.cgi?id=277848). At an iPhone's size the page with a 3D game and both workers takes 1.0 to 1.25 GB in Chrome, of which the workers are 50 to 100 MB. The graphics take about 300 MB more, which count for another process there. No iPhone was measured.

The page and workers use named imports from `@blipit/engine` so the 3D planner can keep pitching form and body response without simulation or save code. [The loader](../src/features/gameplay/engineAdapter/physics.ts) still fetches Rapier, the released `@gumlark/blipit-physics` sweep solver and the [ball operations](../src/features/gameplay/engineAdapter/physicsBindings.ts) on demand. Keep that last module limited to named exports from `@blipit/physics`. Adding engine helpers there ties the chunk to each worker and makes the offline install cache separate copies.

A skipped league game runs in a worker, which gets the game's setup and the manager settings and sends back its final state. The page claims, stores and counts each game. The workers close ten seconds after a batch. Where the page has to play a skipped game itself, the headless adapter yields through a MessageChannel. `simulation.ts`, `sim/setUpGame.ts` and what they import must stay free of React, the database and other parts of the page. The build gives the worker and the page the same Rapier file, and fails when there are two.

The [3.x proposal](wasm-threading.md) started with one such worker. Live player decisions and shared-memory WebAssembly need separate measurements. Both are deferred.

### `managerModeAllowed` semantics

`GameInner` holds `leagueTeam` state: the side the season gives the player in a league game, `null` when that game is only watched, and `undefined` in every other game. `managerModeAllowed` (`leagueTeam !== null`) gates the manager-mode toggle in `GameControls`. The rule is:

| Game type                       | `managedTeam`    | `seasonGameId` | `managerModeAllowed` |
| ------------------------------- | ---------------- | -------------- | -------------------- |
| Exhibition (any matchup mode)   | `null` or `0\|1` | `undefined`    | **always `true`**    |
| League — managed game           | `0\|1`           | set            | **`true`**           |
| League — spectator / watch game | `null`           | set            | **`false`**          |

Formula applied in all four paths in `GameInner` (fresh start, auto-restore, load save, modal-load):

```ts
setLeagueTeam(seasonGameId == null ? undefined : managedTeam);
```

In a league game, `leagueTeam` wins over the `managedTeam` in `localStorage` (`useGameControls`), and the team menu gives way to the team's name. `LeagueGamePage` asks the season which side it is (`playersSide`) each time it starts or continues a game, so nothing that was stored can hand the player the other team.

**Do NOT change this to `managedTeam !== null` alone** — that would hide the manager-mode toggle for all exhibition games (regression introduced in PR #260 and fixed in the same branch).

### Handedness/Platoon Methodology

`batSide` in `packages/engine/src/people/index.ts` chooses the batting side. A switch hitter bats opposite the pitcher’s throwing hand. `steps/pitch.ts` passes the matchup into the pitch calculation. `brains/manager.ts` considers handedness when choosing hitters and pitchers.

---

## Balls in play

`packages/engine/src/steps/play.ts` advances the play. Runners and fielders choose actions in `brains/`, the ball and players move according to `physics/`, and `referee/` resolves outs, scoring and errors. The adapter sends the resulting events to the views. See [how a play works](../packages/engine/docs/play.md).

- Use purpose-keyed draws from `packages/engine/src/random/` so an additional draw leaves unrelated outcomes alone.
- Raise `ENGINE_VERSION` for a release that can change how the same seed plays. See the [engine README](../packages/engine/README.md) for rate checks with the test rosters and teams generated by the app.

`State.lastBattedBall` describes the latest ball in play for anything that shows it. `State.errorLog` holds every error, and `State.weather` the game's temperature and wind.

## Notification System (Service Worker)

[`src/sw.ts`](../src/sw.ts) uses imports in source. [Vite](../vite.config.ts) bundles those imports into one classic script with `injectManifest.rollupFormat: "iife"`. [The update hook](../src/shared/hooks/useServiceWorkerUpdate.ts) registers `sw.js` under the app scope with the default classic worker type. Keep the format and registration together. The ES output path in vite-plugin-pwa 1.2 uses the deprecated `inlineDynamicImports` option to force a single file.

Workbox injects the precache list at `self.__WB_MANIFEST`. The worker handles navigation, cached assets and notification clicks. An update waits for the page to send `SKIP_WAITING`. Verify a production build with [the offline installation tests](../e2e/tests/offline-physics.spec.ts) and [the update tests](../e2e/tests/offline-sw.spec.ts), including exactly one reload when the new worker takes control.

Rapier is our own build in [`vendor/rapier`](../vendor/rapier/README.md). `resolutions` in `package.json` puts it in place of `@dimforge/rapier3d-compat` for every package. The build follows the static imports needed by the game and Rapier for offline play. Code shared with Classic, including people and studio voice helpers, must remain in the first install. **Optional 3D Broadcast** files stay outside this list. The worker keeps them once they have been used, the recordings in Classic too: code and announcer recordings cache-first; models, other sounds and the list of recordings network-first.

**Logging**: imports `createLogger` from `@shared/utils/logger` and creates its own `log` singleton, tagged `SW`.

**Updates**: `src/shared/utils/quickPrecache.ts` saves up to six files of a new version at a time, because one after the other took a phone up to a minute. Chrome itself allows three at once while a version installs. The version in use stays until every file is saved. What arrived before a lost connection is not fetched again. Chrome lets the version in use go only once it has nothing left to do, for up to five minutes: one request that hangs, from any window, is enough, and a reload doesn't end it. So `useServiceWorkerUpdate` waits four seconds after **Update now**, then removes the registration and reloads, which gets the new version from the server. Without a connection it stays with the version in use and the notice says so.

**Service worker must NOT initialize or use RxDB** — RxDB is window-only.

---

## Shared Logger (`src/shared/utils/logger.ts`)

- **`appLog`** — singleton for the main-app context. Import this directly; do not call `createLogger("app")` again.
- **SW logger** — `sw.ts` creates its own: `const log = createLogger("SW")`.

## The help site

`/help/` is a separate [Starlight](https://starlight.astro.build) site in `help-site/`, built before the app and copied into it. The game's `?` button frames the same pages, so that the game isn't left. [help-site/README.md](../help-site/README.md) covers writing pages, how they behave inside a game, music, and offline use.
