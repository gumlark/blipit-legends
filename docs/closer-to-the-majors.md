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

The current reference is [#1000 at 166959b31](https://github.com/gumlark/blipit-legends/commit/166959b316112759a9342b801e80c8024767839b), which adds camera and commentary work on top of #860. The engine stays at 34 on the reference and 35 on the draft. Compare both builds on the original six leagues. Before play, audit the effective inputs for all 240 games. Check the first 40 exports against be07b88b8 and bba1857c2, excluding only the source revision. Inspect any difference before pooling. Repeat the comparison with one league omitted at a time. The six leagues are too few for a precise estimate of rare outcomes.

Use development seeds 1–240 for preliminary work. Check workload and recovery, recognition after actual pitches from the same arm, command, contact quality, manager decisions and running. Compare matched games with the same physics, roster inputs and measurement code. Report misses by pitch family alongside launch, exit speed, extra-base hits, scoring and margins. Keep the full-season splitter correction below in view. Preserve #860's collision and replay checks. Reserve seeds 200001–202400 exclusively for the #860 and #880 comparison.

Wait for [gameplay #880](https://github.com/gumlark/blipit-legends/pull/880) on `next` before final calibration, validation or merge. Story 18.68 requires engine swing forces in watched games, skipped games and practice. The five-swing visual trial alone is insufficient. Refresh the combined baseline and recheck engine versions, older saves and replay. Repeat matched calibration, regressions, strict checks and independent code and played-game reviews. Freeze both builds and measurement code before opening reserved games. Require owner review of the replacement comparison before promotion. Recheck differences with `master` before any later promotion there.

The branch reconstructs the unpublished experiment. The first pass failed on hard contact and scoring. The later fixes for actual trips against one arm, inning resets, manual swings, power aim and turns at second passed 24 focused checks. They have no fresh season result. The next measurement should isolate recognition from swing quality, workload, strategy and play on the bases. Preserve the strict staff walk check.

The initial independent code review identified the issues above. Revisit those findings, the reporting scripts and old saves on the integrated build. Still due are the historical and mixed comparisons, the two full `ENGINE_GAMES=1500` checks, verification of current fixtures and broadcast tests, both balance notes, independent code and played-game review and protected CI. The 11 historical failures and a missing case came from the unpublished code. No exact error list was recovered. A separate trial drop from master (game 1, event 182) gave glove alignment .791 against a requirement above .86. The four original recorded drops pass at their existing limits.

### First checks after the rebase

The first checks on #860’s merged engine passed 223 of 223 tests in one worker. The 196 engine tests covered pitching and workload, older saves, the receiver’s side of second, turns back to a bag, and the order of the shoe touching down and the runner being knocked over. Twenty broadcast and seven app tests passed, including the three live throw controls. This is a regression check. The development comparison below measures scoring separately.

The simplified bat aimed lower on a power swing but still transferred energy best at the same angle. The original strategy check measured 3.575% hard, high drives per at-bat for Power versus 3.675% for another approach. Matching the same point on the ball confirmed that changing the bat path had no effect on exit speed there. The point of best contact now follows the upward path. The original strategy check passed, including the cost in strikeouts. This check uses the simplified bat. The full-physics scoring and home run comparison remains open.

A manager also mistook a leadoff double for a new half with the automatic runner on second. The manager now checks whether the pitcher finished the previous half. An older save without that flag keeps the existing estimate. Tests cover a revision 34 save, older continuation history, workload and repeated looks at a physical slider. With the same pitch and workload, only the hitter's estimates change after previous turns.

The first run passed 85 of 88 focused checks. The two broadcast failures involved 860068/292 and 1092. Both controlled outfield returns, 1039 and 1092, now start from the original contacts on 8427ca347. Diverting their returns toward second broke both tests. One lost the strike on the runner and the other lost the advance. The outfielders, throws, impacts and runners are still simulated.

Game 860068 now has two live checks beginning at contact. In event 150, H9 steps aside and touches first at tick 222 as a run scores. In event 292, the shortstop fields at tick 99 and throws at 138. The throw hits H1 at 188 and the first baseman recovers it at 198 before the out. Every recorded position and step in the second play matched the original. The current game also runs in full to check any new strikes on runners. These checks establish the fielding response. Pitch selection and the resulting contacts can differ from the original game.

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
