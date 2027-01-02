# Bringing a season closer to the majors: where it stands

## Reconstruction plan for story 18.12

The published branch began with the note below. The earlier code could not be recovered. The original reference was master 62c19f7a8 with engine 31. Earlier measurements are historical.

1. Measure identical generated eight-team leagues with five rotating starters and the app's real physics. Use `majorsSchedule()(g)` with tracks off and seed `g + 1`. Calibrate on seeds 1–240. Repeat seeds 5001–5600 for historical comparison. Neither set can qualify the result.
2. Compare batters' guesses and misses by pitch family, foul contact, chase and damage. Check pitch selection and command separately. Keep the 8.2–9.5% walk test with its existing sampling allowance for every staff. Verify that more control still helps.
3. Test a bounded pitching day keyed by game seed and pitcher, workload within a half and repeated turns through the order. Preserve the batter's limited view. Verify relief, inning changes, save continuation and replay, including older saves without the optional workload.
4. Inspect decisions at the bases, pickup and throw times, and hard-hit balls before changing leads or transfers. Compare late hitting approaches and bullpen choices in ordinary and close games. Never change a result to match a target.
5. Recheck practice and the broadcast cases listed in the original pull request against the post-audit tests. Replace brittle searches with small plays that fail on a deliberate fault. Verify the app, broadcast, league and engine with the original limits.
6. Freeze both builds before running the **152 new groups of 16 clubs** below. Keep the original 15 and 60 leagues as nested controls. Report paired differences and uncertainty by 80-game group for the primary comparison and by 40-game league for the controls, raw opportunities, run spread, margins, extras, hit types, misses and all failed limits. Keep the 2026 game log targets separate from older estimates. If validation leads to more tuning, retire this sample and name a new one before continuing.
7. Publish results here and in [MLB game balance](realism-game-balance.md). Tighten the three score bands only with independent support. Require independent code and played-game reviews, affected checks and protected CI before merging.

### Development on the solid-player engine

**#946 is a draft targeting `next`. Auto-merge stays off.** The owner authorized development on [#860](https://github.com/gumlark/blipit-legends/pull/860) before its merge. The first rebase uses [8427ca347](https://github.com/gumlark/blipit-legends/commit/8427ca347afdf0be6f12addb6d37a43107b7636d) with engine 34. [c88acf361](https://github.com/gumlark/blipit-legends/commit/c88acf361762a15e8ea9ebb07643c067eb57212b) then supplied the corrected tag test and the original ninth-inning throw. Revision 35 is provisional for this branch. All 28 commits were rebased on [be07b88b8](https://github.com/gumlark/blipit-legends/commit/be07b88b8297741993461531fb22958e5195d7f4), the verified merge of 8bc055731 into `next`. The merged engine remains at 34. It records which side of second a receiver covered and validates fielding orders. Both checks coexist with this branch’s optional pitcher workload and batter history. Coordinate version numbers, save continuation, replay and changes to movement with #1000 and #880.

The measured reference was [#1000 at 166959b31](https://github.com/gumlark/blipit-legends/commit/166959b316112759a9342b801e80c8024767839b), with camera and commentary changes on top of #860. Engine 34 is the reference, and 35 is provisional on this draft. The [six-league comparison](#six-development-leagues-on-the-broadcast-follow-up) covers the input audit, the first 40 repeats and the effect of omitting each league. Six leagues give limited precision for rare outcomes.

The [second rebase](https://github.com/gumlark/blipit-legends/compare/e83f3c01e0446770841e18012ad8d46515365444...0a6afffa49bca744385039b8335aef1bcea04104) replayed all 36 patches unchanged on [#1000 at e83f3c01e](https://github.com/gumlark/blipit-legends/commit/e83f3c01e0446770841e18012ad8d46515365444). The rebuilt season bundles for the reference and draft each matched their measured counterparts byte for byte after replacing the source revision labels. The season results carry over to this rebase. We checked the new broadcast work separately.

The current game 1 provided two of the five required first pickups. At [98c933d8b](https://github.com/gumlark/blipit-legends/commit/98c933d8b8f708a016aefbdaa7f25ef6b2604891), the [short-chase checks](../packages/broadcast/src/regressions/shortChase.loose.integration.test.ts) also exercise the first baseman’s loose-ball recovery at event 4 and the five first pickups at 116, 249, 323, 349 and 351 from engine 34. All six packed plays retained the original recorded fields and tracks. Both live games still run. Raising the sampled soles made the first recovery fail with 1.20 seconds airborne against the 0.18-second limit. Removing that fault gave 15 passes across the two chase files, helmet and diving calls, including the winning run. The motion limits and timeouts are unchanged.

Use development seeds 1–240 for preliminary work. Check workload and recovery, recognition after actual pitches from the same arm, command, contact quality, manager decisions and running. Compare matched games with the same physics, roster inputs and measurement code. Report misses by pitch family alongside launch, exit speed, extra-base hits, scoring and margins. Keep the full-season splitter correction below in view. Preserve #860's collision and replay checks. Reserve seeds 200001–202400 exclusively for the #860 and #880 comparison.

Wait for [gameplay #880](https://github.com/gumlark/blipit-legends/pull/880) on `next` before final calibration, validation or merge. Story 18.68 requires engine swing forces in watched games, skipped games and practice. The five-swing visual trial alone is insufficient. Refresh the combined baseline and recheck engine versions, older saves and replay. Repeat matched calibration, regressions, strict checks and independent code and played-game reviews. Freeze both builds and measurement code before opening reserved games. Require owner review of the replacement comparison before promotion. Recheck differences with `master` before any later promotion there.

The branch reconstructs the unpublished experiment. The first pass failed on hard contact and scoring. The later fixes for actual trips against one arm, inning resets, manual swings, power aim and turns at second passed 24 focused checks. See the six development leagues below for the combined result. Continue to isolate recognition from swing quality, workload, strategy and play on the bases. Preserve the strict staff walk check.

The initial independent code review identified the issues above. Revisit those findings, the reporting scripts and old saves on the integrated build. Still due are the historical and mixed comparisons, the two full `ENGINE_GAMES=1500` checks, verification of current fixtures and broadcast tests, both balance notes, independent code and played-game review and protected CI. The 11 historical failures and a missing case came from the unpublished code. No exact error list was recovered. A separate trial drop from master (game 1, event 182) gave glove alignment .791 against a requirement above .86. The four original recorded drops pass at their existing limits.

### First checks after the rebase

The first checks on #860’s merged engine passed 223 of 223 tests in one worker. The 196 engine tests covered pitching and workload, older saves, the receiver’s side of second, turns back to a bag, and the order of the shoe touching down and the runner being knocked over. Twenty broadcast and seven app tests passed, including the three live throw controls. This is a regression check. The development comparison below measures scoring separately.

The simplified bat aimed lower on a power swing but still transferred energy best at the same angle. The original strategy check measured 3.575% hard, high drives per at-bat for Power versus 3.675% for another approach. Matching the same point on the ball confirmed that changing the bat path had no effect on exit speed there. The point of best contact now follows the upward path. The original strategy check passed, including the cost in strikeouts. This check uses the simplified bat. The full-physics scoring and home run comparison remains open.

A manager also mistook a leadoff double for a new half with the automatic runner on second. The manager now checks whether the pitcher finished the previous half. An older save without that flag keeps the existing estimate. Tests cover a revision 34 save, older continuation history, workload and repeated looks at a physical slider. With the same pitch and workload, only the hitter's estimates change after previous turns.

The first run passed 85 of 88 focused checks. The two broadcast failures involved 860068/292 and 1092. Both controlled outfield returns, 1039 and 1092, now start from the original contacts on 8427ca347. Diverting their returns toward second broke both tests. One lost the strike on the runner and the other lost the advance. The outfielders, throws, impacts and runners are still simulated.

Game 860068 now has two live checks beginning at contact. In event 150, H9 steps aside and touches first at tick 222 as a run scores. In event 292, the shortstop fields at tick 99 and throws at 138. The throw hits H1 at 188 and the first baseman recovers it at 198 before the out. Every recorded position and step in the second play matched the original. The current game also runs in full to check any new strikes on runners. These checks establish the fielding response. Pitch selection and the resulting contacts can differ from the original game.

### Six development leagues on the broadcast follow-up

Compare [#1000 at 166959b31](https://github.com/gumlark/blipit-legends/commit/166959b316112759a9342b801e80c8024767839b) with [#946 at ec4702073](https://github.com/gumlark/blipit-legends/commit/ec4702073e15c9328d32b99edc5dea5b950a2d88). The former adds camera and commentary work to #860. The rebase at [2649d6da6](https://github.com/gumlark/blipit-legends/commit/2649d6da6edfb7d0f7f132d0c2ae8a57ada88c97) replayed the 34 balance commits without changing the engine, adapter or physics sources. The two conflicts were in Story 18.12. The [comparison](https://github.com/gumlark/blipit-legends/compare/166959b316112759a9342b801e80c8024767839b...ec4702073e15c9328d32b99edc5dea5b950a2d88) excludes the inherited changes.

Use the [export commands](#repeat-the-comparison) with these revisions and `1 240 original` on each build. The setup audits agreed on digest `528636fd824c640603a1e1c9bb514b9ce7497c656fb00461a3ce64131ee707bd`. The six balanced pools had 48 distinct rosters even after rounding, 48 batting orders, 48 defenses and 240 starters. Each club played five games at home and five away, with every starter at home and away once. All 240 game seeds, ordered matchups and effective fixtures differed within each build. There were 152 unordered pairs and 88 reverse fixtures, including 16 with the same starters. Both builds used the same rotation slots on each side, 48 games per slot, under one set of park rules. The separate validation schedule avoids rematches.

Run each 40-game block separately with full app physics and tracks off. Concatenate by seed. For 1–40 every exported field except the source revision matched the earlier be07b88b8 and bba1857c2 files respectively. These exports cover counts and scores. They cannot establish identity of every pitch path, camera cut or replay frame. The 40 repeated games are included once in the 240 games on each side.

Use [Retrosheet regular seasons](#five-season-comparison) for box scores and [all 2026 pitches](#complete-regular-season-pitch-files) for misses. Retrosheet supplied 12,148 games from 2022–26. Held tips count as contact and bunt swings are excluded from miss rates. The all-pitch MLB denominator includes additional pitch families. A dash leaves the comparison open where definitions or data differ.

Counts are per team-game unless labeled otherwise. Percent changes are in percentage points. Changes subtract #1000 from #946. The paired interval uses 1.96 times the jackknife standard error over six whole leagues. The last column gives the range of the six differences after dropping one league at a time. Both are descriptive with only six reused leagues. They cannot establish acceptance, especially for rare events.

The revision recovered much of the scoring lost in the rejected draft. Across 480 team-games, scoring was 0.069 runs lower than #1000. The interval includes zero. All six omissions still showed fewer one-run games and more wins by five or more. The distribution of team runs stayed narrow, and both builds produced too few shutouts against the five-season reference. Compare these results to the [earlier single league](#development-on-the-merged-engine) below. Its scoring change had the opposite sign.

Hard contact fell by 2.00 percentage points. The 60 fewer extra-base hits combine 69 fewer doubles, 27 more triples and 18 fewer homers. Triples increased in four leagues. Omitting any one league leaves more triples per team, although the approximate interval includes zero. More successful steals per attempt came with fewer attempts. An improvement in one count can hide a worse decision elsewhere.

Miss rates moved closer to 2026 on five pitch families. Sliders and splitters moved farther away. Four-seam and sinker misses still exceed MLB by about five percentage points each. Strikeouts fell by 236 on 43 fewer PA. Recheck which pitches make a two-strike count and which finish it before adjusting recognition. The separate strict walk check passed with its existing allowance. A pooled walk rate cannot substitute for that check.

Point estimates outside the existing engine bands were hits, strikeouts per team, AVG, OBP, SLG, average on balls in play, K/PA, doubles, triples, steal success, runners stranded and shutout games. These are comparisons with the raw limits before sampling allowances. They do not settle either full season test. No acceptance limits changed.

| Measure              |  #1000 |   #946 |    MLB | Paired change | Approx. 95% interval | Leave one league out |
| -------------------- | -----: | -----: | -----: | ------------: | -------------------: | -------------------: |
| Runs per team        |  4.625 |  4.556 |  4.444 |        -0.069 |     -0.180 to +0.042 |     -0.110 to -0.032 |
| Run SD               |  2.900 |  2.876 |  3.176 |        -0.024 |     -0.333 to +0.285 |     -0.121 to +0.102 |
| One-run games        | 38.75% | 32.08% | 28.25% |         -6.67 |      -16.68 to +3.35 |       -9.50 to -3.50 |
| Wins by 5+           | 19.17% | 24.58% | 28.07% |         +5.42 |      -2.92 to +13.75 |       +2.50 to +8.50 |
| Extra innings        | 10.42% |  9.58% |  8.65% |         -0.83 |       -8.80 to +7.13 |       -3.00 to +1.50 |
| Games with a shutout |  7.92% |  8.75% | 13.20% |         +0.83 |       -5.32 to +6.99 |       -1.50 to +2.50 |
| Margin               |  2.892 |  3.271 |  3.540 |        +0.379 |     -0.065 to +0.824 |     +0.220 to +0.505 |
| AVG                  |  0.256 |  0.258 |  0.245 |        +0.002 |     -0.006 to +0.009 |     -0.001 to +0.004 |
| OBP                  |  0.329 |  0.332 |  0.316 |        +0.003 |     -0.004 to +0.010 |     +0.001 to +0.006 |
| SLG                  |  0.422 |  0.420 |  0.403 |        -0.002 |     -0.012 to +0.008 |     -0.006 to +0.001 |
| Hits                 |  8.783 |  8.796 |  8.245 |        +0.012 |     -0.267 to +0.292 |     -0.077 to +0.095 |
| Singles              |  5.456 |  5.594 |  5.352 |        +0.138 |     -0.156 to +0.431 |     +0.043 to +0.242 |
| Doubles              |  2.058 |  1.915 |  1.613 |        -0.144 |     -0.215 to -0.072 |     -0.165 to -0.117 |
| Triples              |  0.179 |  0.235 |  0.138 |        +0.056 |     -0.010 to +0.122 |     +0.038 to +0.080 |
| Home runs            |  1.090 |  1.052 |  1.143 |        -0.038 |     -0.106 to +0.031 |     -0.057 to -0.015 |
| K / PA               | 21.45% | 20.22% | 22.42% |         -1.23 |       -1.83 to -0.62 |       -1.42 to -1.05 |
| BB / PA              |  8.73% |  9.03% |  8.45% |         +0.30 |       -0.05 to +0.64 |       +0.20 to +0.43 |
| Steal attempts       |  0.802 |  0.704 |  0.862 |        -0.098 |     -0.215 to +0.019 |     -0.142 to -0.068 |
| SB / attempts        | 81.82% | 85.50% | 77.99% |         +3.68 |      -3.66 to +11.03 |       +1.88 to +6.65 |
| Double plays         |  0.692 |  0.715 |  0.775 |        +0.023 |     -0.089 to +0.134 |     -0.027 to +0.047 |
| Pitchers             |  4.002 |  3.960 |  4.275 |        -0.042 |     -0.171 to +0.088 |     -0.085 to +0.008 |
| Left on base         |  7.423 |  7.504 |  6.752 |        +0.081 |     -0.272 to +0.435 |     -0.025 to +0.192 |
| Exit speed, mph      | 87.644 | 87.139 |      — |        -0.505 |     -0.801 to -0.209 |     -0.614 to -0.420 |
| 95 mph or more       | 30.62% | 28.62% |      — |         -2.00 |       -2.64 to -1.37 |       -2.16 to -1.74 |
| Below 10 degrees     | 45.19% | 46.18% |      — |         +0.99 |       +0.30 to +1.68 |       +0.72 to +1.23 |
| Chases               | 28.19% | 27.24% |      — |         -0.95 |       -1.50 to -0.40 |       -1.18 to -0.79 |
| Starter innings      |  5.588 |  5.623 |      — |        +0.035 |     -0.057 to +0.127 |     +0.008 to +0.069 |
| Starter pitches      | 88.063 | 88.992 |      — |        +0.929 |     +0.004 to +1.855 |     +0.660 to +1.260 |
| Errors               |  0.554 |  0.481 |  0.520 |        -0.073 |     -0.147 to +0.001 |     -0.093 to -0.042 |
| PA                   | 38.654 | 38.565 | 37.676 |        -0.090 |     -0.653 to +0.474 |     -0.242 to +0.168 |

#### Contact and pitch selection

| Measure                     |  #1000 |   #946 |    MLB | Paired change | Approx. 95% interval | Leave one league out |
| --------------------------- | -----: | -----: | -----: | ------------: | -------------------: | -------------------: |
| All misses                  | 29.97% | 26.74% | 22.91% |         -3.24 |       -3.64 to -2.84 |       -3.37 to -3.10 |
| Four-seam                   | 29.09% | 23.68% | 18.73% |         -5.40 |       -6.31 to -4.50 |       -5.68 to -5.14 |
| Sinker                      | 24.64% | 17.32% | 11.66% |         -7.32 |       -8.11 to -6.53 |       -7.67 to -7.13 |
| Cutter                      | 29.09% | 25.65% | 20.63% |         -3.45 |       -6.15 to -0.74 |       -4.34 to -2.59 |
| Slider                      | 33.93% | 34.45% | 31.72% |         +0.52 |       -0.58 to +1.61 |       +0.21 to +0.83 |
| Curveball                   | 31.64% | 30.41% | 29.10% |         -1.22 |       -2.24 to -0.21 |       -1.57 to -0.89 |
| Changeup                    | 32.28% | 32.23% | 29.72% |         -0.06 |       -2.56 to +2.45 |       -0.86 to +0.57 |
| Splitter                    | 32.53% | 33.46% | 32.72% |         +0.93 |       -2.06 to +3.91 |       -0.12 to +1.97 |
| Four-seam share             | 31.14% | 31.34% |      — |         +0.19 |       -0.02 to +0.40 |       +0.13 to +0.26 |
| Sinker share                | 18.00% | 17.75% |      — |         -0.24 |       -0.64 to +0.15 |       -0.34 to -0.08 |
| Cutter share                |  7.96% |  7.99% |      — |         +0.03 |       -0.28 to +0.34 |       -0.08 to +0.12 |
| Slider and curve share      | 30.38% | 30.47% |      — |         +0.10 |       -0.52 to +0.71 |       -0.13 to +0.27 |
| Changeup and splitter share | 12.52% | 12.45% |      — |         -0.07 |       -0.43 to +0.29 |       -0.16 to +0.08 |

#### Scoring and margins

| Measure          |  #1000 |   #946 |    MLB | Paired change | Approx. 95% interval | Leave one league out |
| ---------------- | -----: | -----: | -----: | ------------: | -------------------: | -------------------: |
| Tied after eight | 12.08% | 10.00% |      — |         -2.08 |       -8.83 to +4.66 |       -4.00 to +1.00 |
| Walk-offs        |  8.75% |  7.08% |      — |         -1.67 |       -5.39 to +2.06 |        -2.50 to 0.00 |
| 0 runs           |  3.96% |  4.38% |  6.60% |         +0.42 |       -2.66 to +3.49 |       -0.75 to +1.25 |
| 1 run            |  6.88% | 11.04% | 10.86% |         +4.17 |       +1.92 to +6.42 |       +3.75 to +5.00 |
| 2 runs           | 13.13% | 11.04% | 13.23% |         -2.08 |       -5.10 to +0.93 |       -3.00 to -0.75 |
| 3 runs           | 16.04% | 13.33% | 14.13% |         -2.71 |       -5.03 to -0.39 |       -3.50 to -1.75 |
| 4 runs           | 16.25% | 11.88% | 12.60% |         -4.38 |       -9.01 to +0.26 |       -6.25 to -2.75 |
| 5 runs           | 10.63% | 14.79% | 10.98% |         +4.17 |       -0.38 to +8.71 |       +2.25 to +5.50 |
| 6 runs           | 10.83% | 10.83% |  9.00% |          0.00 |       -4.29 to +4.29 |       -1.25 to +1.00 |
| 7 runs           |  7.08% |  9.17% |  6.73% |         +2.08 |       -0.99 to +5.16 |       +1.25 to +3.25 |
| 8 runs           |  5.21% |  4.79% |  4.99% |         -0.42 |       -2.38 to +1.55 |       -1.00 to +0.25 |
| 9 runs           |  3.54% |  2.71% |  3.57% |         -0.83 |       -2.20 to +0.53 |       -1.25 to -0.25 |
| 10 runs          |  2.50% |  1.88% |  2.60% |         -0.63 |       -2.14 to +0.89 |       -1.25 to -0.25 |
| 11+ runs         |  3.96% |  4.17% |  4.71% |         +0.21 |       -1.26 to +1.68 |       -0.25 to +0.75 |
| Margin 1         | 38.75% | 32.08% | 28.25% |         -6.67 |      -16.68 to +3.35 |       -9.50 to -3.50 |
| Margin 2         | 17.50% | 17.50% | 18.07% |          0.00 |       -5.93 to +5.93 |       -2.50 to +2.00 |
| Margin 3         | 12.08% | 17.08% | 13.97% |         +5.00 |       +1.00 to +9.00 |       +3.50 to +6.50 |
| Margin 4         | 12.50% |  8.75% | 11.64% |         -3.75 |       -9.65 to +2.15 |       -5.50 to -2.00 |
| Margin 5         |  7.08% |  7.50% |  8.26% |         +0.42 |       -4.55 to +5.38 |       -1.00 to +2.50 |
| Margin 6+        | 12.08% | 17.08% | 19.81% |         +5.00 |       +0.80 to +9.20 |       +3.50 to +6.00 |

#### Opportunities and league totals

| Counts                                   |                 #1000 |                   #946 |
| ---------------------------------------- | --------------------: | ---------------------: |
| Team runs                                |                  2220 |                   2187 |
| One-run / 5+ / extras                    |          93 / 46 / 25 |           77 / 59 / 23 |
| Hits / 2B / 3B / HR                      | 4216 / 988 / 86 / 523 | 4222 / 919 / 113 / 505 |
| Extra-base hits                          |                  1597 |                   1537 |
| K / BB / PA                              |   3979 / 1620 / 18554 |    3743 / 1671 / 18511 |
| Steals / caught                          |              315 / 70 |               289 / 49 |
| Grounders / hard hits / batted balls     |   5720 / 3876 / 12657 |    5917 / 3667 / 12813 |
| Pitches / starter pitches / starter outs |  67617 / 42270 / 8047 |   67592 / 42716 / 8097 |
| Tied after eight / walk-offs             |               29 / 21 |                24 / 17 |
| Total misses / swings                    |          9428 / 31454 |           8238 / 30813 |
| Four-seam misses / swings                |           2872 / 9874 |            2314 / 9771 |
| Sinker misses / swings                   |           1387 / 5628 |             946 / 5461 |
| Cutter misses / swings                   |            709 / 2437 |             614 / 2394 |
| Slider misses / swings                   |           2307 / 6799 |            2309 / 6703 |
| Curveball misses / swings                |            876 / 2769 |             798 / 2624 |
| Changeup misses / swings                 |            911 / 2822 |             902 / 2799 |
| Splitter misses / swings                 |            366 / 1125 |             355 / 1061 |

| Seeds   | #1000 runs per team | #946 runs per team |  Change |
| ------- | ------------------: | -----------------: | ------: |
| 1–40    |              4.5375 |             4.6750 | +0.1375 |
| 41–80   |              4.6250 |             4.5625 | -0.0625 |
| 81–120  |              4.3750 |             4.3875 | +0.0125 |
| 121–160 |              4.5125 |             4.4500 | -0.0625 |
| 161–200 |              4.7500 |             4.5625 | -0.1875 |
| 201–240 |              4.9500 |             4.7000 | -0.2500 |

#### The turn at second

A runner who has already started toward third can turn back. The broadcast only announces a change of intent. To include continuing runs, observe every live decision, then count each play once. For each batter-runner who has touched second and is still running, record the outs in the first field view at second. Ignore home runs automatically awarded at the fence. In [runnerBrain](../packages/engine/src/brains/run.ts), flag an open chance when the route to third is unblocked at the margin check. Flag a fast turn if the batter also qualifies for the rounding allowance. In [think](../packages/engine/src/steps/play.ts), record the first advance intent after touching second and the farthest position observed between the two bags. Count a committed attempt when the runner reaches the second half of the path or touches third.

At the [official ruling](../packages/engine/src/referee/ruling.ts), check the actual touches and the result after scoring adjustments. Split tags before a touch by the runner’s position relative to halfway. The tag can have no bag listed. A pull-up is an advance decision with neither a touch of third nor a batter out. A runner reaching third on an error may still get credit only for a double. A hit to the fence can end in an inside-the-park home run. A triple requires three credited bases. An infielder handling the ball first limits the hit to a single, and a routine error can cut off credit for the later bases.

The observation added no decisions or draws. The first attempt to read the reduced play summary stopped before a game was recorded. Observing the live ruling instead preserved every field in all 240 game exports, including the setup hashes, scores and counts. No extra game contributes to the season sample.

| Build | Outs | At second | Open | Fast turn |  Go | Past halfway | Touch third | Triple | Out near second | Out near third | Pull up |
| ----- | ---: | --------: | ---: | --------: | --: | -----------: | ----------: | -----: | --------------: | -------------: | ------: |
| #946  |    0 |       406 |  339 |       228 |  66 |           59 |          59 |     40 |               2 |              0 |       5 |
| #946  |    1 |       411 |  324 |       220 |  65 |           55 |          54 |     35 |               6 |              1 |       4 |
| #946  |    2 |       396 |  317 |       241 |  55 |           48 |          47 |     38 |               2 |              0 |       6 |

In 980 unblocked opportunities, the batter chose to go 186 times and reached third 160 times. The scorer awarded 113 triples, 16 doubles, nine singles, 20 errors and two home runs on those plays. In 44 cases third came at or after the scorer’s cutoff for a routine mistake. All 113 triples had three credited bases before any such cutoff. The right fielder handled 77 first, the center fielder 21 and the left fielder 15. Ten tags came on returns near second and one near third. The out records for those tags carried no bag. Using only the bag field would miss all eleven.

On a fast turn the batter currently subtracts 0.20 seconds from the required margin. Count an allowance-dependent start only when the first unblocked fast read is on the bag, the runner immediately goes, and the time to spare would have failed the original margin. With zero or two outs, 31 such starts produced 21 touches, 12 triples and four tags on the return. Those starts occurred in every league. With one out, 16 starts produced five touches, three triples and seven tags. This subset indicates where the allowance influenced the initial decision. It does not tell us what the runner would choose a moment later.

#### One-out diagnostic

A fly can score a runner from third with one out. The draft already asks a batter turning for third for a smaller safety margin with one out than with zero or two. Does it make sense to add the tag allowance only with one out?

For this diagnostic, start from [ec4702073](https://github.com/gumlark/blipit-legends/commit/ec4702073e15c9328d32b99edc5dea5b950a2d88) and replace `rounding ? TAG : 0` with `rounding && view.outs === 1 ? TAG : 0` in the `need` calculation in [runnerBrain](../packages/engine/src/brains/run.ts). This changes the margin both on the bag and on later reads during the turn. It leaves the throw, tag, scoring and other decisions alone. The local trial used the same observers as the passive repeat and kept the parent revision label. It is a separate experiment, outside the PR’s gameplay code.

**Decision. Keep the draft rule for now.** Applying the allowance only with one out reduced triples in all six leagues but increased tag outs from 11 to 17. The higher safety margin could make a runner turn back into a tag after already getting a good start. Test the decision to leave second separately from the decision to keep going before considering a replacement.

All 240 seeds and effective fixture hashes matched both measured builds. The trial reused the same six development leagues and did not add any independent games. In 215 games every exported field matched the draft. The game summaries omit individual turns, so a change of mind can leave the export unchanged. Compare the first changed turn in each game to isolate the local effect before later lineups, pitches and outs can diverge.

| Build | Outs | At second | Open | Fast turn |  Go | Past halfway | Touch third | Triple | Out near second | Out near third | Pull up |
| ----- | ---: | --------: | ---: | --------: | --: | -----------: | ----------: | -----: | --------------: | -------------: | ------: |
| Draft |    0 |       406 |  339 |       228 |  66 |           59 |          59 |     40 |               2 |              0 |       5 |
| Draft |    1 |       411 |  324 |       220 |  65 |           55 |          54 |     35 |               6 |              1 |       4 |
| Draft |    2 |       396 |  317 |       241 |  55 |           48 |          47 |     38 |               2 |              0 |       6 |
| Trial |    0 |       410 |  344 |       230 |  50 |           41 |          41 |     28 |               5 |              0 |       4 |
| Trial |    1 |       411 |  329 |       223 |  62 |           51 |          50 |     34 |               7 |              1 |       4 |
| Trial |    2 |       391 |  315 |       239 |  45 |           41 |          39 |     32 |               4 |              0 |       2 |

The trial had 988 unblocked chances, 157 attempts to go, 133 committed attempts and 130 touches of third. Of those touches the scorer credited 94 triples, 15 doubles, five singles and 16 errors. Third came at or after the cutoff for a routine mistake on 35 plays. Every triple earned three bases. Right field handled 66 first, center 17 and left 11. Sixteen of the 17 tags came near second. The one-out rule itself stayed the same, but the games produced different opportunities.

In 35 games the turn records differed after excluding only the required margin. Compare the first such record in order. The game, outs, tick at second, first fielder, tick of the first fast read, position on or off the bag and predicted time to spare all matched in those 35 pairs. These are matched observations, with no claim about every movement in the earlier plays.

- On 28 of those first changes, the draft’s margin allowed an immediate start that the trial declined. The trial stayed at second 27 times and broke later once. This avoided three tags and turned ten triples into doubles.
- On the other seven, both left on the same tick. All seven reached third on the draft. The trial runners went 29–39% of the way, then six were tagged back near second and one pulled up. Six triples became doubles and one error remained an error. For example, in game 7 the batter went on tick 364 with 0.266 seconds to spare against margins of 0.05 and 0.25. At tick 523 the draft runner touched third while the trial runner was tagged on the return. The margin still mattered after the initial turn.

The table below includes all plays, even after the first change. Tags count outs before touching third after trying to advance. Run change subtracts the draft from the trial.

| Seeds   | #1000 triples | Draft triples | Trial triples | Run change per team | Draft tags | Trial tags |
| ------- | ------------: | ------------: | ------------: | ------------------: | ---------: | ---------: |
| 1–40    |             9 |            21 |            15 |              0.0000 |          1 |          2 |
| 41–80   |            10 |            17 |            16 |             -0.1750 |          5 |          6 |
| 81–120  |            16 |            22 |            18 |             -0.0125 |          1 |          1 |
| 121–160 |            15 |            24 |            20 |              0.0750 |          3 |          5 |
| 161–200 |            21 |            16 |            13 |             -0.0375 |          0 |          1 |
| 201–240 |            15 |            13 |            12 |             -0.1500 |          1 |          2 |

The following comparison uses the same paired league jackknife as above. All changes and omission ranges here compare the trial to the draft. Rate differences are percentage points. Only six leagues contribute, all previously used for development.

| Measure        |  #1000 |  Draft | One out | Change from draft | Approx. 95% interval |    Omit one league |
| -------------- | -----: | -----: | ------: | ----------------: | -------------------: | -----------------: |
| Runs / team    |  4.625 |  4.556 |   4.506 |            -0.050 |     -0.126 to +0.026 |   -0.075 to -0.025 |
| Triples / team |  0.179 |  0.235 |   0.196 |            -0.040 |     -0.059 to -0.020 |   -0.045 to -0.033 |
| Doubles / team |  2.058 |  1.915 |   1.950 |            +0.035 |     +0.003 to +0.068 |   +0.025 to +0.043 |
| HR / team      |  1.090 |  1.052 |   1.052 |             0.000 |     -0.026 to +0.026 |   -0.005 to +0.012 |
| XBH / team     |  3.327 |  3.202 |   3.198 |            -0.004 |     -0.041 to +0.033 |   -0.018 to +0.010 |
| Run SD         |  2.900 |  2.876 |   2.872 |            -0.004 |     -0.013 to +0.006 |   -0.006 to +0.001 |
| One-run games  | 38.75% | 32.08% |  32.50% |             +0.42 |       -0.40 to +1.23 |      0.00 to +0.50 |
| Wins by 5+     | 19.17% | 24.58% |  24.17% |             -0.42 |       -1.23 to +0.40 |      -0.50 to 0.00 |
| Extra innings  | 10.42% |  9.58% |   8.75% |             -0.83 |       -1.87 to +0.20 |     -1.00 to -0.50 |
| Hard contact   | 30.62% | 28.62% |  28.64% |             +0.02 |       -0.17 to +0.22 |     -0.04 to +0.08 |
| K / PA         | 21.45% | 20.22% |  20.26% |             +0.04 |       -0.08 to +0.16 |     +0.01 to +0.09 |
| BB / PA        |  8.73% |  9.03% |   8.91% |             -0.12 |       -0.18 to -0.05 |     -0.13 to -0.09 |
| SLG            | 0.4220 | 0.4201 |  0.4187 |           -0.0014 |   -0.0039 to +0.0011 | -0.0021 to -0.0003 |

The trial replaced 113 triples with 94, still well above the roughly 66 expected from the five-season MLB rate over 480 team-games. Doubles rose from 919 to 936. Both builds hit 505 homers, leaving 1,537 and 1,535 extra-base hits. Scoring moved closer to MLB, from 2,187 to 2,163 runs in total, but the already narrow distribution narrowed slightly. One-run games rose from 77 to 78, wins by five or more fell from 59 to 58 and extras fell from 23 to 21. The interval for the scoring change includes zero.

The trial had 18,470 plate appearances and 8,208 misses on 30,715 non-bunt swings (26.72%). Misses by pitch were 2,305/9,724 four-seamers, 948/5,440 sinkers, 613/2,391 cutters, 791/2,620 curves, 2,307/6,701 sliders, 891/2,779 changeups and 353/1,060 splitters. Hits, strikeouts per team, AVG, OBP, average on balls in play, K/PA, doubles, steal success, runners stranded and shutout games still missed the raw bands. No limit changed. The trial leaves final calibration and validation closed.

#### The decision to leave second

All 38 patches from [f34fdacd0](https://github.com/gumlark/blipit-legends/commit/f34fdacd0dc4431e0e45e67b15e37077ca468465) replayed unchanged at [a27e66719](https://github.com/gumlark/blipit-legends/commit/a27e667191bc1a3c60769611518fee731c6669ce) on [#1000’s merge into next](https://github.com/gumlark/blipit-legends/commit/b0cdc35cf70d829bf84eaccd260ad8762bcd7394). The reference uses engine 34. This branch still uses provisional 35. The changes since e83f3c01e concern the broadcast and 3D movement. Verify both season bundles against 166959b31 and ec4702073 after removing only the revision labels. Check setup fingerprints and repeat the affected broadcast cases.

Test a single distinction on the same six development leagues. The hitter can still safely stop on second. With zero or two outs, require a clear margin there before starting for third. With one out a fly can bring the runner home, so keep the existing aggressive read. Once off the bag, keep credit for the time a tag takes on a fast turn. A faster relay can still make the runner retreat. Use only what the runner can see. Leave physical movement, throws, scoring, random draws and manager control unchanged.

Check both decisions with fixed situations. Include an occupied third base, a stopped hitter, a genuinely late throw and a change in the play after departure. Reproduce the earlier faults against those cases. Compare the new build to the published draft, the rejected experiment and the measured reference. Verify each seed and setup hash, and record the first changed turn and later consequences separately. Inspect starts, advances, tags and triple credit by outs. Reject an apparent improvement if it depends on new turnbacks into tags. Report scoring, margins, extra-base hits and uncertainty across all six leagues. No new outcomes beyond seeds 1–240. Final calibration, validation and merging wait for #880 and owner clearance.

#### Initial turn results

**Keep the change for development.** [262e29d77](https://github.com/gumlark/blipit-legends/commit/262e29d7713de21e4a116ec861f0894334d85bd8) protects the double with zero or two outs while the hitter is still at second. A fast runner who has left second keeps the tag allowance. This prevents a needless reversal when a throw is close. It leaves the one-out decision unchanged. Both the original start and the [rejected continuation rule](#one-out-diagnostic) failed three checks each, including a right-field relay with about 0.085 seconds to spare. The new decision passed all 19 checks, 110 engine regressions and 35 broadcast cases. The [draft workflow](https://github.com/gumlark/blipit-legends/actions/runs/53156088505) passed types, build and 8,511 unit tests.

The two rebuilt season bundles matched the earlier measured builds byte for byte after replacing the revision labels. The new bundle changed only the decision and source label. Audit digest `528636fd824c…` and all 240 effective matchup hashes matched. We reused 166959b31 for the reference and ec4702073 for the prior draft. The new full-physics run covers the same six leagues. In 222 games, all summary fields other than the revision matched the prior draft.

To check decisions, observe each unblocked read at second, each change of intent, the first fielder and the final ruling, as in [the turn audit](#the-turn-at-second). Also record distance past second, ball state, visible target or holder and the time to spare when possession or intent changes. Keep these observations separate from simulation state. Check every game’s official triples against the trace. For the first changed turn per game, compare the same fields as in the rejected trial, excluding only the required margin.

| Build    | Outs | At second | Open | Fast turn |  Go | Past halfway | Touch third | Triple | Out near second | Out near third | Pull up |
| -------- | ---: | --------: | ---: | --------: | --: | -----------: | ----------: | -----: | --------------: | -------------: | ------: |
| Draft    |    0 |       406 |  339 |       228 |  66 |           59 |          59 |     40 |               2 |              0 |       5 |
| Draft    |    1 |       411 |  324 |       220 |  65 |           55 |          54 |     35 |               6 |              1 |       4 |
| Draft    |    2 |       396 |  317 |       241 |  55 |           48 |          47 |     38 |               2 |              0 |       6 |
| Rejected |    0 |       410 |  344 |       230 |  50 |           41 |          41 |     28 |               5 |              0 |       4 |
| Rejected |    1 |       411 |  329 |       223 |  62 |           51 |          50 |     34 |               7 |              1 |       4 |
| Rejected |    2 |       391 |  315 |       239 |  45 |           41 |          39 |     32 |               4 |              0 |       2 |
| New      |    0 |       408 |  343 |       231 |  47 |           44 |          44 |     32 |               0 |              0 |       3 |
| New      |    1 |       407 |  322 |       220 |  63 |           53 |          52 |     35 |               6 |              1 |       4 |
| New      |    2 |       395 |  319 |       242 |  46 |           45 |          44 |     36 |               0 |              0 |       2 |

In 29 games the first different turn matched on the input observations. Nineteen came with nobody out and ten with two outs. In every case the old rule started immediately and the new rule declined. Twenty-eight stayed at second and one went later. Ten triples became doubles and four tags were avoided. The seven earlier failed attempts with matching starts all reproduced the original touches and rulings, including the error. These are first differences only. Later plays can still change.

Across 984 unblocked opportunities, hitters went 156 times, got at least halfway 142 times and reached third 140 times. The 103 triples include 70 first fielded in right, 19 in center and 14 in left. The other 37 touches were 16 doubles, 16 errors and five singles. Every triple earned three bases. Thirty-six touches came at or after the scoring cutoff for a routine mistake.

| Seeds   | #1000 triples | Draft triples | New triples | Run change per team | Draft tags | New tags |
| ------- | ------------: | ------------: | ----------: | ------------------: | ---------: | -------: |
| 1–40    |             9 |            21 |          19 |              0.0125 |          1 |        0 |
| 41–80   |            10 |            17 |          19 |             -0.1125 |          5 |        2 |
| 81–120  |            16 |            22 |          18 |             -0.0125 |          1 |        1 |
| 121–160 |            15 |            24 |          21 |              0.0250 |          3 |        3 |
| 161–200 |            21 |            16 |          14 |             -0.0500 |          0 |        0 |
| 201–240 |            15 |            13 |          12 |             -0.0750 |          1 |        1 |

The change in each table subtracts the previous draft from the new decision. The paired intervals and omission ranges use the same six whole leagues as above. Rate differences are in percentage points. With this few leagues, the interval for triples nearly reaches zero. The identical five-run counts in each pair of leagues do not imply zero uncertainty in other games.

| Measure        |  #1000 |  Draft | Start only | Change from draft | Approx. 95% interval |    Omit one league |
| -------------- | -----: | -----: | ---------: | ----------------: | -------------------: | -----------------: |
| Runs / team    |  4.625 |  4.556 |      4.521 |            -0.035 |     -0.078 to +0.007 |   -0.047 to -0.020 |
| Triples / team | 0.1792 | 0.2354 |     0.2146 |           -0.0208 |   -0.0415 to -0.0002 | -0.0300 to -0.0150 |
| Doubles / team |  2.058 |  1.915 |      1.931 |            +0.017 |     -0.004 to +0.037 |   +0.010 to +0.023 |
| HR / team      |  1.090 |  1.052 |      1.054 |            +0.002 |     -0.011 to +0.015 |   -0.002 to +0.007 |
| XBH / team     |  3.327 |  3.202 |      3.200 |            -0.002 |     -0.021 to +0.017 |   -0.008 to +0.005 |
| Run SD         |  2.900 |  2.876 |      2.884 |            +0.008 |     -0.006 to +0.021 |   +0.004 to +0.013 |
| One-run games  | 38.75% | 32.08% |     33.33% |             +1.25 |       +0.15 to +2.35 |     +1.00 to +1.50 |
| Wins by 5+     | 19.17% | 24.58% |     24.58% |              0.00 |         0.00 to 0.00 |       0.00 to 0.00 |
| Extra innings  | 10.42% |  9.58% |      9.17% |             -0.42 |       -1.23 to +0.40 |      -0.50 to 0.00 |
| Hard contact   | 30.62% | 28.62% |     28.67% |             +0.05 |       -0.12 to +0.21 |     -0.02 to +0.10 |
| K / PA         | 21.45% | 20.22% |     20.23% |             +0.01 |       -0.07 to +0.10 |     -0.01 to +0.05 |
| BB / PA        |  8.73% |  9.03% |      8.97% |             -0.06 |       -0.09 to -0.03 |     -0.07 to -0.05 |
| SLG            | 0.4220 | 0.4201 |     0.4192 |           -0.0009 |   -0.0022 to +0.0003 | -0.0014 to -0.0006 |

Triples fell from 113 to 103, down in five leagues and up by two in one. The new rate is still above the 86 on the reference and the roughly 66 implied by the five-season MLB rate. Against the reference the change was +0.035 per team (approximate paired 95% interval −0.033 to +0.103). The 927 doubles and 506 homers brought extra-base hits to 1,536, down one. The 2,170 runs bring the average closer to MLB. Scoring spread remains too narrow, and one-run games worsened from 77 to 80. Wins by five or more remained at 59 and extra innings fell from 23 to 22.

There were 18,469 plate appearances, 3,737 strikeouts and 1,656 walks. Non-bunt misses were 8,194/30,722, including 2,306/9,744 four-seamers, 942/5,432 sinkers, 612/2,392 cutters, 802/2,629 curves, 2,292/6,690 sliders, 890/2,780 changeups and 350/1,055 splitters. Hits, strikeouts per team, AVG, OBP, average on balls in play, K/PA, doubles, steal success, runners stranded and games with a shutout still missed the raw bands.

#### The cutoff throw

All seven remaining tags started with one out on a throw from right to the second baseman. Six runners reversed as he received it, between 1.66 and 6.01 metres past second. One kept going and was tagged near third. The observers recorded changes of intent and possession, so they cannot reconstruct the last frame before each catch.

A separate fixed example isolates the forecast. Use a stationary cutoff man at (18, −68) metres, arm 34 m/s, and a 42 m throw at 35 m/s reaching him at chest height. With a runner at 7.5 m/s six metres beyond second, the old projection leaves 2.856 seconds for the ball to reach third on tick 57. On tick 58 the cutoff man has it and the estimate drops to 2.449 seconds. Only 0.020 seconds elapsed. The unexplained 0.387 seconds change the intent from advance to retreat. The estimate had charged the throw until projected ground contact. We also checked runners two, four, eight and ten metres off second. Only the six-metre decision flipped on these views.

Test a projection to the receiving glove using the observed flight and the named cutoff man’s position, reach and readiness. Check an overthrow, a receiver who cannot make the catch and identical visible paths with different futures. Do not read a future catch from the simulation. Keep the first decision change separate. Verify the setup and rerun only the candidate on the same six development leagues. Report the costs alongside any gain before deciding whether to keep the forecast.

#### Cutoff forecast results

**Development only.** [16c9107b7](https://github.com/gumlark/blipit-legends/commit/16c9107b71e35952c87f873791b5c5ceace55fe1) estimates when a throw can reach a named receiver’s glove. The [runner’s read](../packages/engine/src/brains/view.ts) uses the projected flight from the visible part of the throw. It looks for the first future tick before ground contact when the ready fielder can make a standing catch at his current position. No early credit for a ball beyond his reach or a skidding receiver. Throws directly to a base, the actual catch, transfer, throw speed, umpire and scorer are unchanged.

The [fixed relay test](../packages/engine/src/brains/tracking.integration.test.ts) failed on the prior code. On tick 57 the new projection left 2.489 seconds to third. With the ball held on tick 58 it left 2.449 seconds. The residual shift in the margin fell from 0.387 seconds to 0.020 seconds, one tick. At two, four and six metres past second the runner chose to retreat on both reads. At eight and ten metres the runner continued on both. A high throw and a busy fielder did not get the early catch. Changing the unseen future, including the actual arrival time, left the read and decision unchanged.

The compiled difference from 262e29d77 was limited to the forecast and the revision label. The digest and all effective matchup hashes matched again. Compare the six complete blocks from 262e29d77 and 16c9107b7 with [the same reporter](#repeat-the-comparison). Both had the same provisional engine number. The 204 identical summaries exclude only the revision. Read the turns separately because the summaries omit changes in intent.

| Build      | Outs | At second | Open | Fast turn |  Go | Past halfway | Touch third | Triple | Out near second | Out near third | Pull up |
| ---------- | ---: | --------: | ---: | --------: | --: | -----------: | ----------: | -----: | --------------: | -------------: | ------: |
| Start only |    0 |       408 |  343 |       231 |  47 |           44 |          44 |     32 |               0 |              0 |       3 |
| Start only |    1 |       407 |  322 |       220 |  63 |           53 |          52 |     35 |               6 |              1 |       4 |
| Start only |    2 |       395 |  319 |       242 |  46 |           45 |          44 |     36 |               0 |              0 |       2 |
| Relay      |    0 |       412 |  347 |       232 |  37 |           36 |          36 |     22 |               0 |              0 |       1 |
| Relay      |    1 |       408 |  323 |       217 |  52 |           52 |          52 |     33 |               0 |              0 |       0 |
| Relay      |    2 |       400 |  306 |       230 |  41 |           41 |          40 |     32 |               0 |              0 |       1 |

The first differing turn record in each game, ignoring the forecast margin itself, gave 48 cases. For 29 of them the batter changed from going to holding. Each matched on the first fielder, outs, second-base touch tick, fast read tick, position on the bag and required margin. The old time to spare cleared that margin and the revised one did not. The ball was heading to the second baseman in 27 cases and the shortstop in two. There were 11 with nobody out, 12 with one out and six with two outs. The other 19 first differences showed no change from holding. One of those did not match on the observed setup at second. Later plays can diverge for reasons other than the batter’s choice.

Among the 29 changed starts, 16 triples became doubles, six runners who had pulled up stayed put, and the seven who had been tagged now held their doubles. In the seven tag cases the estimate of time to spare fell by 0.181 to 0.451 seconds. This fixes the sudden reversal in the examples, but the new willingness to take a risk needs review.

**No batter was tagged between second and third after deciding to go.** Across the 976 unblocked chances, 130 hitters tried, 129 reached halfway and 128 touched third. Of the touches, 87 were triples, 18 doubles, 17 errors and six singles. The official triples matched the observed three credited bases. Of those, 59 were fielded first in right, 14 in center and 14 in left. All 88 who advanced while a throw was en route to a named fielder reached third, compared with 104 of 118 before the change. These are selected attempts. The sample cannot tell us that runners are making realistic mistakes. Check whether they are now too cautious. The two remaining pull-ups included one runner who traveled almost to third.

| Seeds   | #1000 triples | Start only triples | Relay triples | Run change per team | Start only tags | Relay tags |
| ------- | ------------: | -----------------: | ------------: | ------------------: | --------------: | ---------: |
| 1–40    |             9 |                 19 |            16 |              0.0250 |               0 |          0 |
| 41–80   |            10 |                 19 |            13 |              0.1000 |               2 |          0 |
| 81–120  |            16 |                 18 |            15 |              0.0250 |               1 |          0 |
| 121–160 |            15 |                 21 |            18 |              0.1250 |               3 |          0 |
| 161–200 |            21 |                 14 |            13 |              0.1000 |               0 |          0 |
| 201–240 |            15 |                 12 |            12 |              0.0500 |               1 |          0 |

The relay column includes the initial decision change. The difference subtracts 262e29d77 from 16c9107b7, with the same six-league jackknife and omission ranges. The reference is still the verified #1000 build. Rate differences are in percentage points.

| Measure        |  #1000 | Start only |  Relay | Change from start only | Approx. 95% interval |    Omit one league |
| -------------- | -----: | ---------: | -----: | ---------------------: | -------------------: | -----------------: |
| Runs / team    |  4.625 |      4.521 |  4.592 |                 +0.071 |     +0.036 to +0.105 |   +0.060 to +0.080 |
| Triples / team | 0.1792 |     0.2146 | 0.1812 |                -0.0333 |   -0.0540 to -0.0127 | -0.0400 to -0.0250 |
| Doubles / team |  2.058 |      1.931 |  1.971 |                 +0.040 |     +0.001 to +0.078 |   +0.022 to +0.050 |
| HR / team      |  1.090 |      1.054 |  1.060 |                 +0.006 |     -0.010 to +0.023 |    0.000 to +0.012 |
| XBH / team     |  3.327 |      3.200 |  3.212 |                 +0.012 |     -0.043 to +0.068 |   -0.015 to +0.022 |
| Run SD         |  2.900 |      2.884 |  2.850 |                 -0.034 |     -0.164 to +0.095 |   -0.070 to +0.025 |
| One-run games  | 38.75% |     33.33% | 33.33% |                   0.00 |       -1.27 to +1.27 |     -0.50 to +0.50 |
| Wins by 5+     | 19.17% |     24.58% | 24.58% |                   0.00 |       -1.27 to +1.27 |     -0.50 to +0.50 |
| Extra innings  | 10.42% |      9.17% |  9.17% |                   0.00 |       -1.79 to +1.79 |     -0.50 to +0.50 |
| Hard contact   | 30.62% |     28.67% | 28.66% |                 -0.005 |       -0.14 to +0.13 |     -0.05 to +0.04 |
| K / PA         | 21.45% |     20.23% | 20.15% |                  -0.09 |       -0.20 to +0.03 |     -0.14 to -0.06 |
| BB / PA        |  8.73% |      8.97% |  9.02% |                  +0.05 |       -0.04 to +0.15 |     +0.03 to +0.08 |
| SLG            | 0.4220 |     0.4192 | 0.4196 |                +0.0004 |   -0.0025 to +0.0033 | -0.0009 to +0.0012 |

Across 480 team-games there were 87 triples, down from 103 and close to the 86 on the reference. The paired difference from the reference was +0.002 per team (approximate 95% interval −0.051 to +0.055). The 2022–26 Retrosheet rate still implies only about 66. The drop from 103 came with 19 more doubles and three more homers. The resulting 946 doubles, 87 triples and 509 homers total 1,542 extra-base hits. The 2,204 runs increased scoring in every league from the previous draft, farther from MLB’s 4.444 per team, and narrowed the overall spread. One-run games, wins by five or more and extras held at 80, 59 and 22. League counts moved in both directions.

The 18,534 plate appearances included 3,734 strikeouts and 1,672 walks. The 8,192 misses in 30,845 non-bunt swings included 2,308/9,744 four-seamers, 940/5,469 sinkers, 611/2,405 cutters, 798/2,654 curves, 2,282/6,695 sliders, 896/2,795 changeups and 357/1,083 splitters. The same raw bands still missed as in the initial turn result. No threshold changed.

The combined branch passed 132 focused engine checks, 35 broadcast checks and seven adapter checks. [Draft CI](https://github.com/gumlark/blipit-legends/actions/runs/53157453678) passed build, types and 8,511 unit tests. [Lint](https://github.com/gumlark/blipit-legends/actions/runs/53157453694) passed too. Full integration, visual and played-game review remain open. After gameplay #880 lands on `next`, recheck the timing of glove contact and exchange, actual turns and collisions, rating variation and manager aggression. Compare tag risk and holds separately from triple credit before freezing anything. Keep all reserved outcomes sealed.

#### Pitcher form in practice

The [4.9.1 backmerge](https://github.com/gumlark/blipit-legends/commit/35c85f4804f472f6aee45b5a5100cfe328ccc00f) includes Pitching Practice Beta. Both practice modes [start an independent game for each throw](../src/features/gameplay/engineAdapter/practice.ts). This resets the count, workload and previous looks. The pitch seed is the session seed plus the pitch number. Before the fix, this seed also changed the pitcher's form on every throw.

1. Keep the session seed for form, keyed by pitcher, while using the existing delivery seed for command, velocity variation and contact. Keep the ordinary game setup and the default for saves without a session seed. Do not store practice as a game.
2. Exercise both kinds of matchup. Compare two throws to first deliveries with the same arm and matching pitch inputs. Compare different sessions that share a delivery seed. Check seed zero, a repeat after another throw, counts, answer order, duplicate team IDs, called pitches and access to the controls. Verify the checks fail with the original per-pitch redraw.
3. Verify unmodified setups, replay and saves. Rerun the affected practice, adapter and playback checks including the loaded force at second and repeat impact. Keep all previous samples, versions and limits. Do not start another season or open validation.

The [practice change](https://github.com/gumlark/blipit-legends/commit/fac085ece5a75562aa876fc1a033287da43ec98f) keeps one form seed per session. The engine still keys form by pitcher. Only practice supplies the optional setup value. Regular games and older saves continue to use the game seed. Format 2 and provisional engine 35 are unchanged.

Before the fix, the two [practice cases](../src/features/practice/utils/pitcherForm.integration.test.ts) gave identical flights for different outings with the same delivery seed. The engine also ignored an outing seed of zero. All three checks now pass. The two practice modes match independent first deliveries on the same outing, with different flight paths across throws and an identical flight on repetition. The 117 focused checks covered 77 app, 32 engine and eight broadcast cases, including the loaded force and repeat impact. Engine type checking, ESLint and Prettier passed. [Draft CI](https://github.com/gumlark/blipit-legends/actions/runs/53181701016) passed 8,681 unit tests, types and build. The hosted integration and browser suites are still pending for a ready PR.

The original setup audit on `35c85f480` and `fac085ece` matched the 240 ordered fingerprints from `16c9107b7` (SHA-256 `528636fd824c640603a1e1c9bb514b9ce7497c656fb00461a3ce64131ee707bd`). No season was replayed. The earlier comparisons still describe their original builds.

#### Combining pitcher form with the experimental swing

[The batting drill](https://github.com/gumlark/blipit-legends/pull/1032) added an optional bat path and a first-pitch comparison with a seated game. The drill and ordinary practice should see the same incoming pitch. The player can answer it more than once. Only the experimental batting round adds the measured provider to its copy of the physics.

- First run the unmodified seated comparison. Session 7, pitch 1 uses delivery seed 8 and form seed 7. The seated control defaults to form 8. Supply the same outing before taking seats and keep every flight, impact, miss, fallback, save and replay assertion.
- Check both practice modes, the four grip and height cases, early and late swings, and isolation when the drill is off. Keep the existing contact and position limits.
- Compare the ordered setup fingerprints with the original 240 development rows. Do not replay the season. The drill leaves the [gameplay dependency](https://github.com/gumlark/blipit-legends/pull/880) and validation hold in place.

#### Review after the v4.8.0 sync

The [new reference](https://github.com/gumlark/blipit-legends/commit/fda65c7237d4ca4c1f5f9eb28199ea72c1267582) includes the [slide replay](https://github.com/gumlark/blipit-legends/pull/1019), [arm and glove measurements](https://github.com/gumlark/blipit-legends/pull/1022) and [v4.8.0 sync](https://github.com/gumlark/blipit-legends/pull/1018). All 43 patches replayed unchanged at [3bdac4fbb](https://github.com/gumlark/blipit-legends/commit/3bdac4fbbd61713f8fbe39b75f983148cadbe9c9). Engine 34 remains the reference and 35 is provisional here. Playback now keeps a runner’s first slide and reach back. The new release height and arm response functions have no live callers. The search for playable points on the ball path now declares its step outside the loop. Each iteration assigns the step before use. This leaves the [cutoff forecast](../packages/engine/src/brains/view.ts) intact. The lockfile, TypeScript and lint settings changed. Keep the original builds and measurements identified separately.

**Setup check only.** The ordered input digest `528636fd824c640603a1e1c9bb514b9ce7497c656fb00461a3ce64131ee707bd` matched on both refreshed reporters and all four prior development series. All 240 inputs from the 48 clubs agreed. The candidate bundle included 758 inputs. The 21 external packages and esbuild retained their resolved versions and checksums. The only changed source inputs were the two unused helpers, the loop and two redundant initializers in the app save store. The save paths still assign the values before use. No change requiring a new development season was identified. No outcomes have been rerun for this comparison. The earlier scores describe the original builds.

The refreshed branch passed 218 engine and 60 broadcast checks. The app run passed 109 of 111 checks. The saved play catalog found four of six unassisted ground outs at first and different dropped catches. Verify both lists on the reference, keep the original examples, regenerate current examples with the catalog and rerun the consumers. Retain all counts and checks.

**Catalog follow-up.** The same 10 catalog checks passed on unmodified fda65c723. The new branch still uses the original five games first for unassisted ground outs. The catalog then completes games 1–9 if necessary. Game 7 supplied the two remaining outs at events 93 and 158. Use `yarn plays:save` to generate all six current ground outs and all three drops. The [earlier controls](../src/test/plays/README.md) retain all nine plays in two byte-identical copies of the engine-34 recordings. The [first-base check](../packages/broadcast/src/regressions/onTheirFeet.integration.test.ts) applies the same thresholds separately to the two six-play samples with the same common plays, so one sample cannot hide a higher median in the other. The [glove test](../packages/broadcast/src/regressions/grip.integration.test.ts) runs each set of drops separately. All 21 consumer checks passed.

**What the 88 advances mean.** In the [cutoff results](#cutoff-forecast-results), count the batter once if he was advancing from second at any point during a throw to a named player. The 88 plays span 71 games. Only 25 runners started during that throw. The other 63 were already advancing. The receiver was the second baseman 74 times and the shortstop 14 times. The throw count at the first qualifying observation equaled the final count in every case. No further throw went to third. These plays produced 73 triples, four doubles, ten errors and a single.

In 80 cases the next observation after the throw showed the intended receiver holding the ball. Four balls went loose and four were still in flight at the last observation. For a runner continuing to an unobstructed third without a force, [the infielder](https://github.com/gumlark/blipit-legends/blob/16c9107b71e35952c87f873791b5c5ceace55fe1/packages/engine/src/brains/field.ts#L50-L77) needs a 0.120 s ball lead to clear the 30% minimum after allowing 0.200 s for a tag. Under those assumptions the [runner’s estimate](https://github.com/gumlark/blipit-legends/blob/16c9107b71e35952c87f873791b5c5ceace55fe1/packages/engine/src/brains/run.ts#L99-L140) put the runner ahead in 75 of the 80. The largest ball lead was 0.1126 s (28.15%, seed 88, turn index 0). At the start of 20 of the 25 advances during a named throw, the runner’s required margin already excluded a play meeting that minimum on the same estimate. The estimate can change during the play. The records contain changes of runner state and intent. They cannot establish what the defense decided on every tick or whether an actual tag was possible.

**Plan for the integrated glove.** After #880’s glove changes integrate and the shared run is cleared, recover just those 88 turns on [16c9107b7](https://github.com/gumlark/blipit-legends/commit/16c9107b71e35952c87f873791b5c5ceace55fe1) and the seven tags on [262e29d77](https://github.com/gumlark/blipit-legends/commit/262e29d7713de21e4a116ec861f0894334d85bd8). That means 78 original game replays across 75 distinct development seeds. Identify each turn by revision, seed and zero-based within-game turn index. All 95 records agreed across 31 saved fields in the two case lists. The lists do not contain inning, batter or pitch IDs.

1. Recover those IDs on the original builds. Verify the matchup, game totals, observed turn, outcome and ordered pitch identity before pairing. Save the original advancing intent for the seven tags. Preserve the state and random stream at first cutoff possession. Report missing receipts and unmatched cases separately.
2. Compare the original decision with the earliest legal throw to third from the same state, with identical runner motion inputs, receiver coverage, possession, exchange and draws. Record defensive intent, other targets, holds and reasons, estimated chance and arrival times, release, receipt, runner protection, lost contact and actual tag. Include direct tags. A throw beating a runner to the bag alone cannot establish an out.
3. Report fresh decisions separately from fixed decisions. Share one replay with the runner and fielding reviews. Keep all of these development cases out of validation. Final calibration and promotion remain on hold for full gameplay #880 on `next` and owner clearance.

For the three closest measurable plays, keep the original, integrated and earliest legal throw recordings distinct. Rank by the absolute time between controlled tag contact and legal base protection, with safe and out examples if available. A miss with no tag belongs in a separate list. Capture the full pitch and track, actors, ordered steps and calls with [the saved play format](../src/test/plays/saved/savedPlays.ts) and history retained. Verify that each unpacked event matches. Align both views at contact. Record tick rate and available fractional ticks for glove touch, secure possession, exchange readiness, release, receipt at third, controlled tag, first base contact at third, loss of contact and retouch. Mark projected times separately from observed events.

### What a throw to third could change

This is a replay of selected development plays, with no new season or validation games. The [88 original advances](https://github.com/gumlark/blipit-legends/commit/16c9107b71e35952c87f873791b5c5ceace55fe1) and [seven earlier tags](https://github.com/gumlark/blipit-legends/commit/262e29d7713de21e4a116ec861f0894334d85bd8) were selected for different reasons. Do not pool them to estimate tag frequency.

- All 78 original game rows matched their setup hashes, totals, turns and recorded decision changes. All 95 plays matched by revision, seed and turn index. Each replay started at live contact with the recovered batter, pitcher, inning, side and pitch number. Recording added tracks, throw paths and glove samples including [deflections on drops](https://github.com/gumlark/blipit-legends/blob/16c9107b71e35952c87f873791b5c5ceace55fe1/packages/engine/src/referee/play.ts#L1360-L1373). The ordered events through the ruling matched after separating recording fields. Each packed pitch round-tripped with its history.
- Replay the same contact on the rebased [cutoff forecast](https://github.com/gumlark/blipit-legends/commit/638fafaa18ceceaf977ad40911727e86939b90b9) or [earlier turn decision](https://github.com/gumlark/blipit-legends/commit/542fc83154a4f9bf444ec991e04257f4e1c189f0) with the local #880 glove and body response experiment (`ad3d3d1a1` on `fda65c723`) applied. Its patch SHA-256 was `72924766451efce71251b00bd6551e9fbec607ff899e5b9e8dcbda0d7c501b33`. The experiment is outside this branch and includes more than exchange timing.
- For each matching throw number and cutoff position, request third at the first decision in possession and maintain that request until release. The [engine](../packages/engine/src/referee/play.ts) still controls transfer, arm, lane, flight, catch and tag. Check identical state hashes before changing the instruction. The game seed and pitch number keep the same [draw keys](../packages/engine/src/random/index.ts) for like actions. Runners can react. For a separate sensitivity check, replay the recorded runner choices from second through the original touch or out where available. This keeps retreats and lets motion and later decisions change. The 95 original recordings, 95 free decisions and 95 runner choice checks yielded 84 matching receipts in each experimental set. The two sets of 84 throw requests had identical starting states to their controls. That gave 453 recordings, all from the same 95 plays.

**Where the runner stopped.** Of the 88 original advances, 83 reached the intended cutoff and five went loose. Three receipts were on or after the tick of the runner's touch. The defense held in all 80 earlier cases. The largest estimated chance of a tag at third over all those decisions was 28.15%, below the 30% minimum. Of the seven separate tag outs, six were at **second on the return**. Only seed 132, turn 5 was a tag at third.

With the glove experiment, 70 runners made the same decisions at the same ticks from second. Three changed timing and still reached third. Fifteen stayed at second. In 12 of those 15 the outfielder secured a ball at the tick of the original drop. Two other drops were recovered faster. On the last play the right fielder recovered a loose ball 22 ticks sooner. Applying the earlier choices while the original play was still live led to 14 outs among those 15. Ten came at third. Four came on late returns to second after those instructions ended. Earlier fielding changed which plays were worth attempting. Of the original seven tag plays, the free decisions retained five tags at second and one at third. The other runner held at second. Replaying the earlier choices restored all seven.

**Reaching third and earning a triple are different.** The 73 runners who reached third with the experiment earned 58 triples, five doubles and ten reaches on error. Fourteen original triples and one single became doubles when runners stopped. On seed 88, turn 0, one further triple became a double on a bad throw even though the runner reached third. These selected plays cannot predict the new season total.

**Was there a play at third?** Among those 73 advances, six named throws went loose, four were secured too late and 63 reached the cutoff before third. The defense held all 63. Requesting third from the same state in those 63 cases produced these results.

| Result of the request                                    | Plays |
| -------------------------------------------------------- | ----: |
| No release before the end of the play                    |     9 |
| Throw got away and the catcher recovered it              |     1 |
| Third baseman secured the ball after the runner was safe |    46 |
| Third baseman got it first but made no legal tag         |     6 |
| Controlled tag before projected base contact             |     1 |

The sole extra out was seed 19, turn 0, pitch 78. The estimate was 6.61%. At 50 ticks per second from contact, the cutoff secured the ball at 425, the exchange clock started at 425.207 and the throw left at 454. The third baseman held it at 544 and tagged the runner at 550.142. The projected touch at 550.592 was 9 ms later. There was no observed base touch after the out. The defense expected delivery in 2.521 seconds. The actual transfer and flight took 2.380 seconds.

On seeds 67 and 115, turn 4 and turn 0 respectively, the ball arrived 1.04 and 4.26 ticks before the foot. Neither play had a controlled tag or loss of base contact. These are safe plays with no measurable tag margin. On seed 105, turn 0, the third baseman had control for 133 ms before a hook slide reached the bag. There was no legal tag, even with longer possession than the 123 ms needed on seed 19. A throw request at every opportunity would also replace five successful throws back to second among the seven controls.

**Decision.** Keep the throw threshold unchanged. Review fielding and recovery on the combined build before changing the runner's judgment. Review the one missed tag and the six safe early catches with #880. The experiment cannot separate the effect of glove response from other changes in that patch. Repeat the matched development check on actual gameplay #880 before final calibration or validation.

### The other 14 triples

The [cutoff build](https://github.com/gumlark/blipit-legends/commit/16c9107b71e35952c87f873791b5c5ceace55fe1) had 87 triples. The turn records matched the triple count in each of the 240 development games. Of those 87, 73 were among the 88 advances during a throw to a named receiver. The remaining 14 fall outside the 95-play replay study. For each of these 14, the batter decided to go on the tick of the touch at second.

| Ball at that decision | Triples | Detail                                          |
| --------------------- | ------: | ----------------------------------------------- |
| Loose                 |       7 | Five after a throw and two before any throw     |
| In flight to a base   |       5 | Three to second and two home                    |
| Held                  |       2 | One by the pitcher and one by the right fielder |

There were two with nobody out, eight with one out and four with two outs. Only games 140 and 233 also have full event logs among these 14. In game 140, pitch 113, the left fielder dropped a diving attempt at tick 326 and recovered at 435. The batter touched third at 552. The throw arrived at 629.

**A play at home.** Game 233, turn 9, pitch 207, event 1225 had one out. The left fielder threw home at tick 353. The batter touched second at 380 and the lead runner scored at 446. The catcher secured the ball at 468 and threw to third at 498. The third baseman secured it at 532 and the batter touched third at 547. Those 15 ticks amount to 300 ms. The events show no tag or error. Without a position track we cannot tell whether the glove could reach the runner.

The [scorer](../packages/engine/src/referee/ruling.ts) credited three bases. [MLB Rule 9.06(b)](https://mktg.mlbstatic.com/mlb/official-information/2026-official-baseball-rules.pdf#page=130) calls for judgment when the defense tries for a lead runner. The current outfield hit calculation counts bases reached before a routine mistake. It does not separately assess whether the throw home allowed the batter to take third. Keep this play for a controlled comparison after #880. Check receiver coverage and glove contact, then whether a direct throw to third was feasible when the outfielder chose home. A throw home alone cannot settle the scoring decision. Keep all measured totals and thresholds unchanged.

### Development on the merged engine

The first 40 games on [next](https://github.com/gumlark/blipit-legends/commit/be07b88b8297741993461531fb22958e5195d7f4), [the initial rebase](https://github.com/gumlark/blipit-legends/commit/6b07db2ca0bef37feacde92b676e0b25b4b5ff3c) and [the revised read](https://github.com/gumlark/blipit-legends/commit/bba1857c201e1cc0c930d83e7b78844763bf680a) used full app physics with tracks off. Use the export commands below with the corresponding revision and `1 40 original`. The input digest was `ad112c552191…` on all three. For the third run, the first two exports were reused after verifying their revisions, sums and game inputs. The same eight distinct rosters supplied different batting orders and defenses and 40 distinct starters. The original schedule has 40 distinct seeds and ordered fixtures, 28 pairs, 12 reverse fixtures and four repeat starter matchups. The exports agreed on every seed and setup hash. Counts below cover 40 games, 80 team scores and the displayed opportunities. With one league there is no independent league-level interval. Keep these results out of validation.

| Measure                                   |      next, be07b88b8 |   Initial, 6b07db2ca |   Revised, bba1857c2 |
| ----------------------------------------- | -------------------: | -------------------: | -------------------: |
| Runs / team                               |    363 / 80 = 4.5375 |    279 / 80 = 3.4875 |     374 / 80 = 4.675 |
| SD of team runs                           |                2.979 |                2.465 |                3.165 |
| One run / five or more / extras           |           16 / 7 / 3 |          12 / 11 / 9 |          12 / 12 / 2 |
| Mean margin / shutouts                    |            2.725 / 5 |            2.925 / 4 |            3.500 / 3 |
| AVG / OBP / SLG                           |   .259 / .335 / .420 |   .234 / .315 / .339 |   .265 / .345 / .425 |
| Hits / doubles / triples / homers         |   697 / 169 / 9 / 82 |  636 / 119 / 12 / 47 |  724 / 162 / 21 / 78 |
| Extra-base hits                           |                  260 |                  178 |                  261 |
| Strikeouts / PA                           |  662 / 3060 (21.63%) |  601 / 3067 (19.60%) |  622 / 3114 (19.97%) |
| Walks / PA                                |   280 / 3060 (9.15%) |   295 / 3067 (9.62%) |   308 / 3114 (9.89%) |
| Steals / caught / double plays            |         57 / 14 / 59 |          54 / 9 / 53 |          52 / 4 / 63 |
| Pitchers / starter outs / starter pitches |    318 / 1322 / 7116 |    302 / 1409 / 7365 |    332 / 1289 / 7058 |
| Exit speed (mph)                          |                87.76 |                85.97 |                87.55 |
| At least 95 mph                           |  655 / 2068 (31.67%) |  485 / 2130 (22.77%) |  648 / 2140 (30.28%) |
| Below 10°                                 |  957 / 2068 (46.28%) | 1142 / 2130 (53.62%) | 1004 / 2140 (46.92%) |
| Misses / non-bunt swings                  | 1563 / 5194 (30.09%) | 1218 / 5135 (23.72%) | 1401 / 5172 (27.09%) |
| Four-seam                                 |  478 / 1671 (28.61%) |  317 / 1666 (19.03%) |  374 / 1703 (21.96%) |
| Sinker                                    |   220 / 840 (26.19%) |   102 / 785 (12.99%) |   135 / 758 (17.81%) |
| Cutter                                    |   115 / 464 (24.78%) |    95 / 474 (20.04%) |   112 / 446 (25.11%) |
| Slider                                    |  405 / 1144 (35.40%) |  387 / 1144 (33.83%) |  443 / 1189 (37.26%) |
| Curveball                                 |   149 / 456 (32.68%) |   120 / 442 (27.15%) |   135 / 431 (31.32%) |
| Changeup                                  |   169 / 543 (31.12%) |   158 / 538 (29.37%) |   169 / 549 (30.78%) |
| Splitter                                  |     27 / 76 (35.53%) |     39 / 86 (45.35%) |     33 / 96 (34.38%) |

The first draft lost 1.050 runs per team relative to next. The revised read added 1.188 relative to that draft and 0.138 relative to next. As a sensitivity check, drop all ten games involving one club on every build, in turn. For those eight sets of 30 remaining games, the revised change in runs per team ranged from +0.650 to +1.650 against the first draft and −0.250 to +0.417 against next. Triples rose by 0.100–0.217 per team against next in those sets. The sets overlap. The ranges cannot serve as confidence intervals.

The revised read recovered much of the hard contact and scoring lost in the first draft, but gave back part of the reduction in misses. Slider and cutter miss rates exceeded both earlier builds. Walks, OBP and triples rose, and 52 of 56 steal attempts succeeded. The nine extra-inning games in the first draft fell to two. Check ball and strike counts, strikeouts by pitch family and the runner’s decision at second against the actual return throw before changing any more behavior. Do not set a target from this sample.

#### Isolating the late read

Repeat the same 3,360 committed swings for each rule. Use `diceFor(seed, pitchNo)` for 1–40 and 1–84 respectively. Cycle through four-seam, sinker, cutter, slider, curveball, changeup and splitter. Use right-handed hitters on odd seeds and right-handed pitchers when the seed modulo four is zero or one. Use zero ratings, a fresh arm, center target, no prior pitches, `guessArrival`, a balanced unprotected swing with no strikes, and `sweptSwingAt` with app physics. Only the residual location error after the second look changes. Verify the flight apart from `tracked` and the swing time are identical. Count launches classed as `ball` before fielding. Hard means at least 95 mph. The last column adds a 10–35° angle requirement.

| Late error multiplier                                        | Misses | Launches | Hard | Hard at 10–35° |
| ------------------------------------------------------------ | -----: | -------: | ---: | -------------: |
| Original error alone                                         |    997 |     1730 |  460 |            247 |
| Initial draft, 18% of individual error                       |    833 |     1729 |  347 |            144 |
| Smaller of those two multipliers                             |    785 |     1873 |  478 |            256 |
| Original error times pitch factor                            |    951 |     1762 |  480 |            254 |
| Revised, 82% of individual error and neutral splitter factor |    928 |     1780 |  464 |            238 |

For the 2,159 swings where `stillWrong` was below one, the initial draft lost 124 hard launches (447 to 323). The other 1,201 gained only 11 (13 to 24). Capping the error removes pitch differences on accurate reads. Simple scaling removes the softening of both extremes. The revised rule keeps more of the initial read and a small adjustment toward the typical error. It also removes the extra splitter penalty in light of the full-season data. Hard launches in the two groups came to 448 and 16. The gain cost 95 additional misses versus the initial draft. These are controlled swings with equal pitch counts, so they cannot establish the strikeout rate, home runs or scoring in games.

### Release hold and larger comparison

**The release hold remains in effect.** Show a replacement comparison to the owner before lifting it. Calibration A is unsuitable for release.

The contact comparison above isolates the late read. Next isolate workload, runner decisions, throws and strategy. Check actual misses and launch quality for corresponding pitches and counts. Keep only changes with demonstrated gains. No tuning on reserved games. No threshold changes.

**Revised before any validation play to avoid rematches.** The new primary uses **100801–112948** (12,148 games per build). Complete **100801–112960** (12,160 games, 24,320 simulations). The same inputs are paired across builds, with no reused seed within either sample. Team generation uses `majors-2520` through `majors-2823` (304 different numeric seeds for 2,432 teams). Retire the old proposed extension 86401–96160 without opening it. Group neighboring eight-club pools into 152 isolated 16-club groups. In each group, interleave the pools around a ring. Each club plays its five neighbors in each direction, once apiece. Split each distance into two rounds five days apart, one home and one away per club. Rotate the starter by day with a fixed club and group offset. Verify five home, five away, ten opponents, two starts per rotation slot and zero unordered repeats in a complete group. The 12,148-game primary uses 151 groups and 68 games of the last. Report all 12,160 games as sensitivity. Use **80-game groups** for paired uncertainty. Report new subsets 100801–101400 and 100801–103200 within this run. Retain the original eight-team schedule on 84001–84600 and 84001–86400 as separate, overlapping controls with 40-game clusters.

The original 240 games contained 152 unordered pairs and 88 returns. The same starters could meet again on 16 returns, including seeds 25 and 29. Under the original design the primary would have had 7,816 pairs and 4,332 returns, including 868 same-slot repeats. The new schedule arithmetic gives 12,160 distinct pairs. Verify the generated players before play. The separate historical and mixed controls retain their original design.

Freeze both builds and reporting code first. Checkpoint by league without inspecting outcomes. Retire the entire cohort if used to tune. Use actual game, team, pitch, swing and plate appearance denominators, with paired delete-one-group uncertainty (approximate 95% intervals), leave-one-group-out sensitivity, rare outcomes and MLB yearly ranges. Historical repeats and both 1,500 checks are separate. The 240-game pairs are diagnostic only.

**Mixed-strength sensitivity, separate from acceptance.** Generate 15 new mixed leagues on 120001–120600 with pools 3000–3014. Compare both builds on these games and contrast their club strength, margins and runs with the balanced historical schedule on 5001–5600. This compares populations with different rosters. It cannot isolate the effect of parity alone.

Target all 2026 regular-season pitches through an allowed bulk source. Reconcile the original 121-game sample with the same held-tip, bunt and pitch-type rules before using a larger source. Report coverage, discrepancies and adjacent-season sensitivity where available. Keep the [2022–26 game logs](https://www.retrosheet.org/gamelogs/index.html) and 2026 separately.

Replayed setup only on the two fixed calibration bundles. The 240 complete setups match in order (sequence digest begins `528636fd824c`). Ignoring names, IDs and looks, 48 distinct rosters, 48 batting orders, 240 distinct starter ratings, five starters per club and 240 ordered matchups. Club averages for contact range from −0.19 to 1.37 and power from −0.66 to 0.76. Different clubs, with little separation in hitting strength.

**Bounded CPU replay on calibration only.** Node 24, full Rapier, no tracks, 40-game blocks, one process and isolated storage per block. Per-game scores, pitch counts, opportunities and all other exported fields matched the serial saved rows exactly. CPU is machine-wide utilization during each group. Time includes worker startup and up to one second of polling. Wall times on a shared six-core machine vary.

| Build     | Workers | Games | Seconds | Games/min |   CPU | Combined private peak MiB | Min free RAM / commit GiB |
| --------- | ------: | ----: | ------: | --------: | ----: | ------------------------: | ------------------------: |
| 632fccdfd |       1 |    40 |   35.03 |      68.5 |   22% |                       302 |             11.49 / 13.91 |
| 632fccdfd |       2 |    80 |   38.02 |     126.3 | 32.8% |                       601 |             12.62 / 14.99 |
| 632fccdfd |       4 |   160 |   47.06 |       204 | 52.9% |                      1121 |             12.19 / 14.49 |
| 632fccdfd |       5 |   200 |   53.09 |       226 |   64% |                      1519 |              11.92 / 14.2 |
| 951145c5d |       4 |   160 |   48.06 |     199.7 | 57.4% |                      1180 |              12.1 / 14.46 |

Use four routinely and at most five when idle after checking resources. Deferred six after two busy preflight checks. Four workers averaged 204.0 and 199.7 games per minute respectively, implying about 121 active minutes for 24,320 games at those sample rates. The runs reuse the same initial blocks and add no independent observations. Recheck throughput and memory on settled builds.

## Engine 31 baseline

On master `62c19f7a8`, 600 full games with the app's Rapier physics gave 1,200 team lines and 46,028 plate appearances. These are the historical comparison leagues, not independent validation. The initial counter ran in batches of 3 and 597 games. Each game used the same tally and event definitions as the script below. The unpublished code is unavailable.

| Measure                    | Engine 31 |                 MLB 2026 |
| -------------------------- | --------: | -----------------------: |
| Runs per team game         |     4.399 |                    4.481 |
| Population SD of team runs |     2.726 |                    3.208 |
| One-run games              | 250 / 600 |              668 / 2,429 |
| Margin at least five       | 103 / 600 |              695 / 2,429 |
| Extra innings              |  75 / 600 |              209 / 2,429 |
| Shutouts                   |      7.5% | 12.4% (engine reference) |
| Hits per team game         |     8.497 |                    8.203 |
| Walks per team game        |     3.370 |                    3.363 |
| Strikeouts per team game   |     8.385 |                    8.378 |
| Doubles                    |     1.988 |                    1.542 |
| Triples                    |     0.090 |                    0.138 |
| Home runs                  |     1.094 |                    1.148 |
| Batting average            |      .249 |                     .244 |

There were 23,739 misses in 78,173 non-bunt swings (30.37%). Include a checked swing only if the umpire says the batter went. A held tip is contact. Counting all 1,236 held tips as swinging strikes gives 31.95% instead. With tips separate, the counts were 7,269/24,841 four-seamers, 3,501/14,202 sinkers, 1,542/5,217 cutters, 5,898/17,293 sliders, 2,120/6,484 curves, 2,392/7,207 changeups and 1,017/2,929 splitters. The earlier pitch estimates lack raw swing counts. [Statcast's pitch arsenal leaderboard](https://baseballsavant.mlb.com/leaderboard/pitch-arsenal-stats) has player qualification filters. Averaging its player percentages would give small samples too much weight.

On December 31, 2026, we checked the [Retrosheet regular-season logs](https://www.retrosheet.org/gamelogs/index.html) for 2022–26. The information used here was obtained free of charge from and is copyrighted by Retrosheet, www.retrosheet.org. The MLB column uses only the 2,429 games of 2026. Use [fields 10 and 11](https://www.retrosheet.org/gamelogs/glfields.txt) for the final scores. Use field 12 above 54 outs as the same proxy for extras as [the five-season comparison](mlb-balance-followup.md). Count each club once per game for batting totals and once per at-bat for batting average. The earlier note combined margins from other seasons with 2026 batting data.

### First reconstruction, calibration only

Seeds 1–240, full physics. Compared master [632fccdfd](https://github.com/gumlark/blipit-legends/commit/632fccdfd3e3ef31223768cd95238ba225ace266) and [951145c5d](https://github.com/gumlark/blipit-legends/commit/951145c5d8ebc9f7f4a1f624a47199ee5a15e354) on identical schedules. Six 40-game leagues give rough paired standard errors (percentage points for rates). These games are for tuning only. The first reconstruction lost too much hard contact and scoring.

| Metric            |      Master | Reconstruction A | SE of change |
| ----------------- | ----------: | ---------------: | -----------: |
| Runs per team     |       4.369 |            3.419 |         .093 |
| Run SD            |       2.697 |            2.274 |         .122 |
| HR per team       | 1.094 (525) |       .654 (314) |         .046 |
| Doubles per team  |       1.838 |            1.440 |         .131 |
| Triples per team  |        .123 |             .113 |         .035 |
| Grounders         |      45.29% |           51.31% |          .97 |
| Hard hit          |      30.67% |           23.60% |          .39 |
| Misses per swing  |      29.83% |           23.47% |          .22 |
| Strikeouts per PA |      21.59% |           19.45% |          .28 |
| Walks per PA      |       8.74% |            9.12% |          .28 |
| One run           |      93/240 |           93/240 |         4.92 |
| Margin 5+         |      54/240 |           39/240 |         2.12 |
| Extras            |      26/240 |           33/240 |         3.12 |

Misses per swing on four-seamers fell from 28.89% to 20.46% and sinkers from 24.31% to 11.91%. Splitters went from 32.73% to 35.65%. More contact came with fewer hard hits and more fouls (28.67% to 33.17% of swings). Investigate pitch location and bat contact before changing reads again.

The driver at `951145c5d` checked the seeds but accepted a revision label at run time. The reference bundle loaded the changed engine inputs from Git at `632fccdfd`. The reporting script and unchanged inputs came from the candidate checkout. A three-game replay of the baseline agreed on every existing counter. These files predate the stricter comparison below.

### Five-season comparison

**Decision on A.** Reject this calibration. Against [2022–26 Retrosheet regular seasons](https://www.retrosheet.org/gamelogs/index.html) (12,148 games), doubles and shutouts moved closer among the 11 headline outcomes. One-run games tied. Eight others moved farther away. Pooled figures are 4.444 runs per team, SD 3.176, 1.143 HR, 28.25% one-run games, 28.07% margins of at least five, 8.65% extras and 4.71% of teams scoring 11+. That last share fell from 2.29% to 0.63% here. All six leagues lost runs and HR. Dropping one league at a time leaves −0.988 to −0.873 runs per team and −0.473 to −0.413 HR. All seven pitch-family miss rates moved closer to the separate [MLB sample](https://github.com/gumlark/blipit-legends/blob/ba7c41061/docs/closer-to-the-majors.md#pitch-comparisons). That does not offset the scoring regression.

The same 12,148 games supply the pooled 2022–26 figures and the individual years. Sum events and opportunities across seasons before dividing. Counts are per team-game except for margins and game outcomes. The yearly range is the minimum to maximum across the five annual estimates. It is not a confidence interval. The [Retrosheet logs](https://www.retrosheet.org/gamelogs/index.html) supply the batting lines and final scores. The information used here was obtained free of charge from and is copyrighted by Retrosheet, www.retrosheet.org.

| Measure          | Master |      A | MLB pooled | MLB 2026 |  Yearly range |
| ---------------- | -----: | -----: | ---------: | -------: | ------------: |
| Runs             |  4.369 |  3.419 |      4.444 |    4.481 |   4.283–4.616 |
| Run SD           |  2.697 |  2.274 |      3.176 |    3.208 |   3.086–3.246 |
| One-run wins (%) | 38.750 | 38.750 |     28.252 |   27.501 | 27.501–29.383 |
| Margin 5+ (%)    | 22.500 | 16.250 |     28.070 |   28.613 | 26.831–28.901 |
| Extras (%)       | 10.833 | 13.750 |      8.652 |    8.604 |   8.272–8.893 |
| Shutouts (%)     |  8.750 | 15.417 |     13.196 |   12.392 | 12.392–14.033 |
| AVG              |  0.253 |  0.231 |      0.245 |    0.244 |   0.243–0.248 |
| OBP              |  0.326 |  0.310 |      0.315 |    0.318 |   0.312–0.320 |
| SLG              |  0.410 |  0.339 |      0.403 |    0.400 |   0.395–0.414 |
| Hits             |  8.656 |  7.713 |      8.245 |    8.203 |   8.164–8.403 |
| Singles          |  5.602 |  5.506 |      5.352 |    5.375 |   5.324–5.375 |
| Doubles          |  1.837 |  1.440 |      1.612 |    1.542 |   1.542–1.693 |
| Triples          |  0.123 |  0.113 |      0.138 |    0.138 |   0.129–0.147 |
| Home runs        |  1.094 |  0.654 |      1.143 |    1.148 |   1.073–1.207 |
| K/PA (%)         | 21.588 | 19.452 |     22.417 |   22.138 | 22.138–22.728 |
| BB/PA (%)        |  8.743 |  9.123 |      8.446 |    8.886 |   8.159–8.886 |
| Double plays     |  0.690 |  0.873 |      0.775 |    0.748 |   0.747–0.816 |
| Steals           |  0.660 |  0.635 |      0.672 |    0.677 |   0.512–0.745 |
| Caught           |  0.146 |  0.158 |      0.190 |    0.203 |   0.167–0.203 |
| Attempted steals |  0.806 |  0.794 |      0.862 |    0.880 |   0.678–0.942 |
| Safe (%)         | 81.912 | 80.052 |     77.986 |   76.972 | 75.402–80.179 |
| Errors           |  0.537 |  0.550 |      0.520 |    0.514 |   0.504–0.534 |
| Stranded         |  7.479 |  7.521 |      6.752 |    6.878 |   6.661–6.878 |
| Pitchers         |  3.954 |  3.633 |      4.275 |    4.282 |   4.245–4.296 |

<details>
<summary>Runs per team and margin per game</summary>

| Measure       | Master |      A | MLB pooled | MLB 2026 |  Yearly range |
| ------------- | -----: | -----: | ---------: | -------: | ------------: |
| 0 runs (%)    |  4.375 |  7.708 |      6.598 |    6.196 |   6.196–7.016 |
| 1 runs (%)    |  7.708 | 13.333 |     10.862 |   11.013 |  9.650–11.523 |
| 2 runs (%)    | 14.792 | 17.083 |     13.229 |   13.936 | 12.634–13.936 |
| 3 runs (%)    | 15.000 | 19.167 |     14.134 |   13.606 | 13.606–14.918 |
| 4 runs (%)    | 16.250 | 14.792 |     12.599 |   11.980 | 11.980–13.333 |
| 5 runs (%)    | 12.500 | 10.208 |     10.977 |   10.580 | 10.535–11.527 |
| 6 runs (%)    | 10.208 |  8.125 |      8.997 |    9.716 |  7.963–10.021 |
| 7 runs (%)    |  5.833 |  3.958 |      6.734 |    6.731 |   6.258–7.428 |
| 8 runs (%)    |  5.000 |  2.292 |      4.993 |    5.105 |   4.568–5.391 |
| 9 runs (%)    |  3.750 |  2.083 |      3.568 |    3.973 |   3.066–4.055 |
| 10 runs (%)   |  2.292 |  0.625 |      2.597 |    2.532 |   2.408–2.757 |
| 11+ runs (%)  |  2.292 |  0.625 |      4.713 |    4.632 |   4.136–5.370 |
| Margin 1 (%)  | 38.750 | 38.750 |     28.252 |   27.501 | 27.501–29.383 |
| Margin 2 (%)  | 18.750 | 24.167 |     18.069 |   19.267 | 16.996–19.267 |
| Margin 3 (%)  | 10.833 | 13.333 |     13.969 |   14.039 | 12.840–14.733 |
| Margin 4 (%)  |  9.167 |  7.500 |     11.640 |   10.580 | 10.580–12.757 |
| Margin 5 (%)  |  7.500 |  8.333 |      8.265 |    8.481 |   7.449–9.181 |
| Margin 6+ (%) | 15.000 |  7.917 |     19.806 |   20.132 | 18.848–20.947 |

</details>

### Identity and home advantage checks

**Setup-only preflight, no game outcomes.** Both fixed builds gave the same ordered digest `2404df65811e…` for all 12,160 complete setups. Distinct effective game seeds 12,160, team pool seeds 304, rosters 2,432 even rounding ratings to whole points, batting orders 2,432, defenses 2,432, unordered opponents 12,160, starter ratings 12,160 and opposite-side repeats zero. Every club had five home and five away, every rotation slot once on each side. Hitters R/L/S 14,179/5,533/2,176. Starters R/L 8,536/3,624. All 25 slot pairings appear, 341–569 times. A deliberate repeated round cut unique matchups from 80 to 40 and failed the new test. Recheck the eventual frozen builds.

**Home and away are distinct.** On the original 240 games there are 88 reversed pairs. Master repeated a score by club twice and by away/home twice, A once each. None repeated the full exported totals or pitch breakdown. The rows store runs per side and shared game totals, without a full event log. These originals use different game seeds.

Replayed **seed 25** with real physics, then exchanged the complete team sheets only, then replayed the first direction. The sheets, starters and roles in the exchange match the original fixture 29, but the seed stays 25. Checked first batter and pitcher in both halves. Keeping clubs in the original order, master went from 1–5 to 2–0 (1,670 to 1,234 events), A from 2–3 to 1–5 (1,342 to 1,446). Pitch counts went from 305 to 218 on master and 244 to 261 on A. The ordered pitch flights alone differed, as did the event types. Replaying the same direction reproduced the full event digest. Three games ended after the top of the ninth with the home club ahead. Only the reversed game on A needed the bottom half. None ended in a walk-off. A repeated score alone cannot establish an identical game.

A reverse game is a separate, legitimate fixture. The [first half starts with the visitors](../packages/engine/src/steps/advance.ts) and the [last half can be unnecessary](../packages/engine/src/referee/rules.ts). Holding the [game seed and pitch number](../packages/engine/src/steps/work.ts) still gives different players the same draws. No park, weather or rule change was applied. The no-rematch design is to cover more opponents.

### Repeat the comparison

Use Node 24 and the same reporting scripts and `majorsSchedule.ts` test fixture from this branch for both builds. From the repository root, choose fresh paths on the scratch drive. Substitute the two commit IDs and repeat the first two commands for the candidate. The builder reads differing TypeScript sources from the specified commit and records its full SHA. If dependencies or paths changed, use separate clean checkouts with the same reporting scripts.

```sh
node scripts/engine/buildSeason.mjs 632fccdfd baseline.cjs
node --experimental-webstorage --localstorage-file=baseline.storage baseline.cjs 5001 600 > baseline.jsonl
yarn tsx scripts/engine/compareSeasons.ts baseline.jsonl candidate.jsonl
# To inspect setup without playing, use each build with the same arguments.
node --experimental-webstorage --localstorage-file=baseline.storage baseline.cjs 1 240 original --audit
```

The setup audit never loads the physics solver. Repeat it on the new schedule with `100801 12160 unique --audit`, compare the full input digests across builds and check the rating distributions. Do not use the setup audit to select teams. Only after freezing both models, repeat the game export on all 12,160 seeds. Use the two complete files for the full-block sensitivity. Supply a third argument of `12148`, `600` or `2400` to the comparison for the primary result and prespecified subsets. Report the paired difference plus or minus 1.96 standard errors as an approximate 95% interval. The primary uses the actual counts in its last 68-game block. Interpret intervals on rare events with care and check the range of the estimates that drop a single league.

Each line contains one final score and raw observations. For a split run, concatenate the pieces in seed order. The comparison requires complete 40-game leagues, the same seeds in order, matching fingerprints of the full game setups and two distinct revisions. Use seeds 5001–5600 for 15 whole leagues. For the literal zero-based fixture indices 5001–5600, omit the first seed and append 5601. These samples overlap by 599 games. Report this second reading descriptively, since the first and last leagues are partial. It pools opportunities before computing rates. The paired standard error comes from omitting one league at a time on both sides and recomputing the difference. With 15 leagues, the variance estimate is 14/15 times the sum of squared deviations of those differences from their mean. This describes sampling variation across leagues, without allowing any extra tolerance in the tests.

### Complete regular-season pitch files

Use SportsDataverse [pitches](https://github.com/sportsdataverse/sportsdataverse-data/releases/tag/mlb_pitches) and [schedules](https://github.com/sportsdataverse/sportsdataverse-data/releases/tag/mlb_schedules), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). These are our grouped calculations from their [MLB pitch fields](https://py.sportsdataverse.org/docs/0.2.0/mlb/reference/loaders/other#load_mlb_pitches), accessed December 31, 2026. The December 27 pitch exports and October schedules cover all 2,429 final game IDs of 2026 and all 2,430 of 2025. Select distinct `game_pk` for `game_type='R'`, `abstract_state='Final'` and both scores present. Use a semi-join so a resumed game counts once. There are no placeholders or duplicate (game, plate appearance index, pitch number) keys in these rows. Use the same `call_code` and `pitch_type` definitions as in the original comparison below. Unclassified pitches count in the overall result only (370 in 2026, 175 in 2025).

Checking the original 121 IDs first gave all 35,716 pitches, 413 held tips and **3,931 misses in 17,063 swings** versus 3,930 in 17,062 in the original files. Matching counts by game, pitch type and call leaves 103 unmatched on each side across 31 games. This is a difference in the published classifications or calls, not 103 missing pitches. The original summaries cannot identify individual pitches. Do not splice the two snapshots together.

| Pitch     | 2026 misses / swings |   2026 | 2025 misses / swings |   2025 |
| --------- | -------------------: | -----: | -------------------: | -----: |
| Four-seam |     20,079 / 107,225 | 18.73% |     20,436 / 110,021 | 18.57% |
| Sinker    |       6,301 / 54,042 | 11.66% |       5,991 / 49,695 | 12.06% |
| Cutter    |       5,796 / 28,100 | 20.63% |       5,344 / 26,294 | 20.32% |
| Slider    |      14,343 / 45,224 | 31.72% |      15,775 / 50,021 | 31.54% |
| Curve     |       5,376 / 18,472 | 29.10% |       5,750 / 19,545 | 29.42% |
| Changeup  |      11,877 / 39,959 | 29.72% |      10,767 / 36,753 | 29.30% |
| Splitter  |       3,848 / 11,762 | 32.72% |       3,967 / 12,064 | 32.88% |
| All types |     77,648 / 338,906 | 22.91% |     78,116 / 337,689 | 23.13% |

There were 714,483 pitches in 2026 and 710,084 in 2025. Held tips (7,514 and 7,303) count as contact. **Reverse the earlier splitter recommendation.** The 121-game sample suggested 38.51%. Both full seasons favor master’s 32.73% over A’s 35.65%. The new late read removes that extra difficulty. Verify its effect over a fresh season. Six other types are closer on A in this calibration.

Of 124,620 in-play calls in 2026, 124,052 had known exit speed (88.03 mph average, 38.71% at least 95 mph). Of 124,122 with angle recorded, 43.54% were below 10 degrees. These field definitions can include bunts and omit caught fouls. The engine excludes bunts and includes caught fouls. Use these numbers as diagnostics.

### Pitch comparisons

For an independent check on the earlier estimates we sampled [MLB regular-season games](https://statsapi.mlb.com/api/v1/schedule?sportId=1&season=2026&gameType=R) on December 31, 2026. Sort the distinct final games by official date and gamePk, excluding cancellations. Take the tenth game and every twentieth after that, through the end of the season. Count only play events marked `isPitch` from each game's `game/{gamePk}/playByPlay` on the same service. Use the exact [pitch type](https://statsapi.mlb.com/api/v1/pitchTypes), leaving sweepers separate from sliders and knuckle curves separate from curves.

Use [calls](https://statsapi.mlb.com/api/v1/pitchCodes) S, W and Q as misses. Add F, R, T, X, E, D, Y, J and Z for the swing denominator. A held tip (T) counts as contact. Exclude explicit bunt strikes, including missed bunts. The in-play codes can include a fair bunt. The engine excludes all bunts. The standard errors below cannot account for that difference or a systematic bias in the schedule sample.

There were 2,429 distinct completed game IDs and 121 sampled games, from [March 26](https://statsapi.mlb.com/api/v1/game/824541/playByPlay) to [September 26](https://statsapi.mlb.com/api/v1/game/823733/playByPlay). These are pooled misses per swing, with a jackknife standard error in percentage points from leaving out one game at a time. Pitch share is out of 35,716 pitches. The all-types row includes uncommon pitches omitted here.

| Pitch              | MLB share | MLB misses / swings | Held tips | MLB miss rate |   SE | Engine 31 |
| ------------------ | --------: | ------------------: | --------: | ------------: | ---: | --------: |
| Four-seam (FF)     |    31.17% |         999 / 5,448 |       186 |        18.34% | 0.68 |    29.26% |
| Sinker (SI)        |    16.45% |         337 / 2,687 |        62 |        12.54% | 0.67 |    24.65% |
| Cutter (FC)        |     8.64% |         326 / 1,536 |        35 |        21.22% | 1.12 |    29.56% |
| Slider (SL)        |    12.52% |         689 / 2,173 |        40 |        31.71% | 1.19 |    34.11% |
| Curve (CU)         |     6.43% |           255 / 912 |        12 |        27.96% | 1.56 |    32.70% |
| Changeup (CH)      |    11.23% |         605 / 2,046 |        44 |        29.57% | 1.20 |    33.19% |
| Splitter (FS)      |     3.25% |           228 / 592 |         8 |        38.51% | 2.20 |    34.72% |
| Sweeper (ST)       |     7.71% |         371 / 1,246 |        17 |        29.78% | 1.54 |         — |
| Knuckle curve (KC) |     1.71% |            86 / 265 |         7 |        32.45% | 2.73 |         — |
| All types          |   100.00% |      3,930 / 17,062 |       413 |        23.03% | 0.44 |    30.37% |

Counting held tips as misses raises the MLB sample rate to 25.45%. The four-seam and sinker gaps persist either way. The sample also suggests too few misses on splitters, with much greater uncertainty than for fastballs. The engine groups seven types. A direct comparison of the slider's usage with SL alone would leave out sweepers. Keep testing the shares of hard, breaking and offspeed pitches as families.

The same engine 31 leagues threw 31.95% four-seamers, 18.02% sinkers, 6.80% cutters, 30.46% breaking balls and 12.76% offspeed pitches. All five shares are inside the existing mix limits. Keep the pitcher's repertoire, count, handedness and prior swings in control of pitch choice. The main discrepancy is what the batter does with those pitches.

### What to look for in close games

Of the 600 games on engine 31, 525 ended in nine innings. The 186 decided by one run in regulation (35.4%) included 115 home wins. Of the 75 that went to extra innings, 64 were decided by one run (85.3%), including 44 home wins. Extra innings account for about one quarter of the one-run games. The regulation share alone exceeds the engine's 33.5% upper bound for all games.

In new comparisons the counter also reports ties after eight innings and walk-offs. A team's first pitcher supplies the outs, pitches and games with at least ten strikeouts for the starter figures. Count a chase when the simulated pitch location is beyond one normalized zone unit in either direction and the call records a swing. Exclude bunts from both sides of that fraction. Count a hard-hit ball at [95 mph or higher](https://www.mlb.com/glossary/statcast/hard-hit-rate) among the non-bunt balls tracked for exit speed. The historical export predates these additional counters. The comparison reports them only if both samples have them.

## Historical report from the unpublished patch

The following observations belong to the previous experiment. They do not measure this reconstruction.

## The numbers

Fixtures 5001 to 5600 of `majorsSchedule`, which were not used for tuning, against release 4.0.0. The majors' misses by pitch come from secondhand summaries.

| 600 games each      | Majors | 4.0.0 | Unpublished patch |
| ------------------- | -----: | ----: | ----------------: |
| Runs per team       |   4.48 |  4.44 |              4.04 |
| Spread of runs (sd) |   3.17 |  2.76 |              2.64 |
| One-run games       |  28.4% | 38.5% |             35.3% |
| Won by five or more |  27.9% | 20.7% |             18.2% |
| Extra innings       |   8.7% | 13.8% |              9.8% |
| Batting average     |   .244 |  .249 |              .236 |
| Doubles             |   1.54 |  1.93 |              1.53 |
| Triples             |    .14 |  .106 |              .064 |
| Home runs           |   1.15 |  1.08 |              1.09 |
| Misses per swing    |        | 31.2% |             26.4% |
| on four-seamers     |  21.8% | 30.2% |             24.3% |
| on sinkers          |  13.6% | 25.5% |             16.1% |
| on sliders          |    33% | 35.5% |             33.9% |
| on curveballs       |  30.6% | 33.6% |             29.8% |
| on changeups        |  31.4% | 33.4% |             32.4% |

On the 240 games used for tuning, runs were 4.33 and one-run games 32%. Part of that was luck, so judge every step on games it was not tuned on.

## What the original draft tried

- Batters: a misread is no longer mostly right and now and then far off, so more swings end in fouls and fewer in misses. Bending pitches fool them more than straight ones. Reaching past the edge of the zone makes the barrel less steady.
- Pitchers: good and bad days, tiring in a long half inning, easier to read each time through the order.
- Runners wait on their lead for a hit to be fielded. Outfielders turn and throw faster.
- Managers: "Power" adds less and misses more, "Patient" helps from the seventh inning on when behind, and a good reliever holds leads of up to five.

## Original open questions

- Runs are too few and games still too close. Triples are too few.
- `pitching.test.ts` was given a looser limit: the strongest staff walks fewer batters than any team of the majors, because control counts for more by the simple rule. Mend the rule and put the limit back.
- Eleven tests of the app and the broadcast look for a certain play in games with set seeds, and those games come out differently now. They need new seeds, or a play set up by hand.
- Tighten the accepted ranges for one-run games, big wins and extra innings once they are met.
- The draft raises the engine's version. The number has to be the next free one when it merges.
