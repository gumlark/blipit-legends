# Can one Rapier world keep the whole play in sync?

**Decision under review.** Try a single field shared by the ball, relevant player shapes and stadium surfaces for one game. First run it beside the current simulation, with no influence on the score. Use the same recorded events for TV, Radio and replay. Keep each renderer independent of the solver.

## What the current game does

The game loads Rapier once through the physics adapter. A cold tag profile runs a standing and a sliding sweep. Each new body profile solves running, sliding, fielding, throwing and throwing from the knees in succession. The worlds are short lived. The adapter caches the results and can regenerate evicted poses. These rigs measure movement against a local floor at short time steps. They do not contain a live ballpark.

The game already uses Rapier for moving shape checks at the [bat](../../../packages/engine/src/physics/sweptSwing.ts), [glove](../../../packages/engine/src/physics/glove.ts), [tag](../../../packages/engine/src/physics/tag.ts) and [base](../../../packages/engine/src/physics/slide.ts). The engine also has its own field, flight, spin, ground and rule calculations. The broadcast reconstructs poses and hands from that record. A ruling and a pose can disagree even if the contact query is exact.

## Reproduce

Use the repository's Node 24 setup and existing dependencies. Run from the repository root.

```sh
yarn vitest run --config scripts/physics/stadium/vitest.config.mjs --maxWorkers=1
```

The diagnostic uses engine seed 5 in the stock test setup, with the 186th advance producing event 194. The second baseman throws past first. The batter rounds first and reaches second while the other runner moves from second to third. The script spans 391 poses at 50 Hz. It checks the event for mutation. No user storage, rendering, audio or network is required.

The separate opt-in `REQUIRE_FIRST_TOUCH=1` assertion requires first-base contact at the recorded tick. On fd2c35869 it should fail. To reproduce the comparison in a disposable worktree, apply just the stride change from 31ee2d697 in #631 and rerun the identical diagnostic with that flag. Do not adjust the expected tick.

## One recorded play

The shared world includes default field geometry, home plate, a simplified mound, the three raised bags, 45 sections of fair fence and 41 actors including coaches, umpires and dugout figures. Each actor has a coarse torso, two sole samples and two hand or glove samples. The ball and a bat sweet-spot marker complete the 258 colliders. The sensor locations come from actual poses. They cannot push the runners or generate a ruling.

| Comparison                                          | Master fd2c35869 | With stride fix 1c45f5928 |
| --------------------------------------------------- | ---------------: | ------------------------: |
| Sole height at first on tick 207, bag top 64 mm     |       133.516 mm |                 63.968 mm |
| First overlap sampled at 50 Hz                      |              209 |                       207 |
| Third and second at ticks 347 and 372               |             Both |                      Both |
| Pair vs world disagreements on 2,346 shoe checks    |                0 |                         0 |
| Pair vs world disagreements on 54 swept shoe checks |                0 |                         0 |

Only the first overlap of the 50 Hz samples is reported here. The continuous crossing may fall between ticks. The pair and world checks use identical diagnostic shapes, distinct from the engine's horizontal contact model. This test establishes what the same visible poses do under each query. It does not assert that every game or rule will agree.

The timing of sampling matters. With this build and position-based kinematics, asking for overlap after setting only the next pose and advancing can return the preceding sensor state. A controlled test demonstrates the delay in both directions. The observation pass sets the current and next position together. Do not teleport physical actors in a live solver. Drive the next pose and sweep the interval with relative motion.

## Where shared geometry helps

In a synthetic 20 ms crossing, a ball travels 0.8 m. Both endpoints clear the arm. Checking only the intended receiver misses the arm. A [shape cast through the world](https://rapier.rs/docs/user_guides/javascript/scene_queries/) and a separate sweep that explicitly includes the arm both find contact at 7.955 ms. With the arm present, the controlled dynamic ball reverses. Without it the ball travels onward. Both tested CCD settings caught this particular dynamic collision. This is a diagnostic of collision coverage, not proof of a shipped missed deflection.

## Proposed next step

1. Give one game a single field in metres with stable entity IDs, agreed bag reference points and radius conventions. Include foul lines and boundaries as sensors. Set contact groups for fair fences, backstop, rails, foul poles, mound, plate, gloves, hands, bat, player volumes, ground and ball. Exclude decorative detail and crowd meshes. Do not enable player impulses without corresponding rules.
2. Start with loose throws. Query all plausible intervening bodies and surfaces. Use swept checks for moving pairs, order equal-time candidates by stable IDs, and separate the first contact from control, transfer, a tag and the umpire's call. Trace candidate disagreements with the existing result. Feed no proposed outcome into play yet.
3. Keep one fixed game clock independent of GPU, screen refresh, playback pace and camera. Both renderers read the same recording. Compare live, skipped, replayed and save-resumed games. A shadow run must not change RNG calls, saves, event payloads or final scores. Validate at least 1,000 mirrored seeds before changing decisions, with explicit checks of foul balls, deflections, missed throws, close tags, runner contact and extreme player sizes. Re-evaluate balance before accepting intentional rule changes.
4. Measure actual device startup, frame time, solver time, memory and cleanup on phones and desktop. The step timings printed here exclude pose generation, rendering, UI and sound. Compare identical work before choosing the production design. Keep the existing engine available until the new one meets these checks.

No gameplay, save version, engine version or dependency change is proposed in this draft. The test leaves out detailed bodies, foul-territory structures, actual weather, live collision responses among actors and the rest of the schedule. A single positive test cannot support a cutover.
