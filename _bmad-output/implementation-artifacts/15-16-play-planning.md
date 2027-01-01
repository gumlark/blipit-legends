# 15.16 and 18.50 step 2 — Planning a pitch

## Scope

Master `e95b675` already plans plays and pitches in workers (#909 and #911). #979 changed loading. This slice removes repeated work in one sampled pose. It leaves the planner, worker messages, game decisions, replay clock, physics rules and renderer alone.

## Where the work went

Node's CPU profiler on master (500 μs interval, three passes after warm-up) found 936 of 2,622 planning samples in the pitcher's glove search (35.7%), 397 in play action (15.1%), 335 in handoffs (12.8%) and 298 in opening gloves (11.4%). These are inclusive stacks and can overlap. Sampling actors overall accounts for 1,842 and correcting arms accounts for 425. The two most expensive cases were the Realistic dives for outs.

| Operations in 48 scripts                       |    Master | With reuse |
| ---------------------------------------------- | --------: | ---------: |
| Two-hand samples in the pitcher's glove search |     1,370 |      1,370 |
| Arm correction passes                          |     5,955 |      5,955 |
| Torso and leg placements                       |     5,955 |      4,424 |
| Wrist-relative hand outlines                   |     8,558 |      6,139 |
| Point-in-body checks                           | 1,016,204 |  1,016,204 |

Of those savings, the glove search accounts for 1,340 placements and 2,037 outlines. Each call starts fresh. The only fields that change between passes are wrists and elbows. Any future change to grip, palm, direction, clothing, torso or legs between passes must revisit this assumption.

## Paired desktop sample

Across 288 plans per revision, median, p95 and maximum in ms were as follows.

| Pace      | Master                | With reuse            |
| --------- | --------------------- | --------------------- |
| Both      | 16.15 / 34.10 / 43.34 | 15.78 / 33.59 / 43.03 |
| Fast      | 10.59 / 21.50 / 24.26 | 10.36 / 22.14 / 23.52 |
| Realistic | 19.78 / 36.14 / 43.34 | 20.00 / 38.32 / 43.03 |

The two slowest case medians went from 41.30 to 40.13 and 34.70 to 34.25 ms. The largest median increase was the pitch before the first Realistic home run (14.44 to 15.02 ms). Neither revision had a plan above 50 ms. Both pace-specific p95s rose. No extra Node processes were present at the boundaries of the planner comparison. Two additional processes were visible at the end of the isolated correction check. A follow-up with continuous monitoring could not start on the busy machine. Across 12 alternating passes of all 2,382 corrections, median batch time fell from 98.47 to 94.30 ms but the maximum rose from 132.74 to 209.57. Treat times as directional. An earlier run with competing work at the end of the planner comparison was discarded.

Reproduce on Windows with Node 24.24.0. Bundle the same harness separately at each revision with esbuild (`--bundle --platform=node --format=esm --tsconfig=tsconfig.json --define:import.meta.env.DEV=false`). Call `loadGameRapier` and pass `currentMovement`. For walks, singles, doubles, home-runs, dives-for-outs and dropped-catches in `src/test/plays/saved`, take the first two entries with `savedPlays`. Build up to each target with `stageAfter` at realistic and fast speeds. Keep the immediate predecessor and target. Time only `buildPlayScript` on these fixed inputs. Alternate which revision goes first by case and round. Exclude setup, parity and one warm-up round. Report nearest ranks over six rounds.

Compare scripts with strict deep equality after removing the local movement rig from each actor as the worker does. Compare both pitcher hand points and the game ball at 41 equally spaced times including both ends. Check all 2,382 arm shifts from the glove searches separately. All matched exactly.

The full-game High desktop frame limit, input response, Android and iPhone measurements, and ranking of other live hitches remain open. The sample measures CPU work without drawing, worker transfer, browser scheduling or engine stepping.
