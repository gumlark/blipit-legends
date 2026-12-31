# Keeping 3.x responsive during simulation

**The first step is built:** a single dedicated Web Worker plays the games the user skips. The rest is a proposal. Keep the shipping path available throughout. Test player decisions in a later experiment. Consider threaded WebAssembly only if profiling still finds enough independent work to pay for synchronization and memory.

## What to measure first

[Headless play](../src/features/gameplay/engineAdapter/headless.ts) loads the game engine, starts it with isolated randomness, advances one pitch at a time and yields via MessageChannel after 30 ms of work. A single pitch can run longer. Skipped league games do this [in a worker](../src/features/league/sim/skippedGameWorker.ts), and on the page only if that fails. The caller owns the write. [Body measurements](realism-body-rig.md) show why cold and warm results matter. Preparing nine different builds took 189 ms on one PC and 648 ms with 4× CPU throttling. A hundred repeated groups took 0.5 and 2 ms. These measurements cover body preparation only.

1. Compare the current cache with the worker using identical recorded inputs. Include first pitch with a new roster, advancing a day, skipping to the playoffs and managing a live game with a busy infield. Measure cold start and warm reuse separately.
2. Time loading, shape construction, perception and decisions, Rapier, recording, message transfer and applying results separately. Track p50/p95 tap latency, tasks over 50 ms, frame intervals, elapsed time per game, peak memory and retained memory after cancellation. Record sample counts, browser, device, build and warm-up. Use local test fixtures and keep measurements local.
3. Test desktop and real midrange Android and iPhone devices on battery, including a background/foreground cycle. Compare a throttled desktop only as a diagnostic. Include offline installed play, keyboard and screen reader checks.

## First change — skip a game off the UI thread

- Create a [dedicated module worker](https://developer.mozilla.org/en-US/docs/Web/API/Web_Workers_API/Using_web_workers) via [Vite](https://vite.dev/guide/features.html#web-workers) on the first skip. Load the same engine and Rapier once there. Audit imports for DOM, preferences and storage access. Reuse one worker across a batch, then release it when idle. Keep React, audio, the renderer, manager prompts, league scheduling and RxDB writes on the page.
- Define a typed, versioned start/cancel/result/error protocol. Send plain setup data, choices, the exact game seed, engine revision, job ID and the season/day/game IDs and input revisions. No Rapier objects or callbacks cross the boundary. Initially accept only games starting from pitch one. Keep pending decisions and in-progress resumes on the existing path.
- Return the same final state as the serial game. Validate the protocol, job, current record versions and game eligibility immediately before committing once through the existing writer. A duplicate, late or stale reply cannot write. Resolve rest, injuries, standings and playoff dependencies in the existing order before starting the next job.
- Yield between pitches for cancellation, terminate a stuck worker and invalidate its outstanding job. A user cancellation stops work. On startup failure, crash or version mismatch, retry serially only after checking that no result was committed and the original input is still current. Never replay a partially applied write. Preserve progress announcements without moving focus.
- [Vite configuration](../vite.config.ts) excludes worker assets by pattern and the [broadcast download list](../scripts/broadcast/offlineList.ts) collects worker chunks. Separate the simulation entry and its transitive JS/WASM dependencies from optional voice files. Verify the built precache, a cold offline skip after installation, an update with an old tab open and recovery from a missing asset.

## Second experiment — player perception and decisions

Profile a watched game independently. If decisions are expensive, batch one observation tick of independent players into one message. Each player can see only observations available at that time, including latency, fatigue and visibility. Hide the future ball path, final catch, tag and call. The engine owns the clock, collision resolution, umpire decisions and recorded outcomes.

Evaluate the same intents in stable player order with the same random draws. Split only independent work. Keep dependent decisions serial. Reject results for a superseded tick. Buffer out-of-order replies and compare with the serial trace before applying anything. Never use host timing to choose a different play. If the round trip causes frame stalls, keep the entire simulation together and send render snapshots instead of waiting on individual fielders.

## When to test shared-memory WASM

A worker can run the existing WASM on its own. A shared-memory pool needs a compatible build, thread-safe kernels and measured benefit. Check the actual Rapier build and [determinism guarantees](https://rapier.rs/docs/user_guides/javascript/determinism/). Begin with read-only perception inputs and separate output slots, one or two helpers at most. Keep reductions in a fixed order. Never block the UI thread waiting on Atomics.

Require a secure, cross-origin-isolated context and feature-test [shared memory](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/SharedArrayBuffer). Audit [COOP and COEP](https://web.dev/articles/coop-coep), sign-in and popup flows, protected previews, audio, third-party resources, cached responses and service worker upgrades on an isolated test deployment first. Keep the single-worker and serial paths for unsupported or constrained devices. No site header change in this proposal.

## Decision criteria

- Require identical per-pitch events, random state, final scores, player statistics, rest, standings and champion for a fixed engine revision. Compare seeded runs with serial execution, reversed game order, mid-season reopen, duplicate delivery, cancellation, crash and a conflicting tab. Reuse `sameSeason.realGames.integration.test.ts`, `managedSeason.integration.test.ts` and `tagResume.integration.test.ts` and add real browser worker coverage.
- Proposed targets for the first worker are p95 input response under 100 ms while advancing a season, at least 50% less main-thread time in long tasks on constrained devices and at most 10% additional warm game time. Require no unbounded memory growth, tab reloads or loss of offline play. Report memory costs on each device.
- Compare a threaded build against the best single-worker result on the same devices. Only ship it if it improves the measured bottleneck by at least 20% end to end, keeps the responsiveness targets and passes the same replay, accessibility, upgrade and memory checks. Otherwise stop at the simpler implementation.
