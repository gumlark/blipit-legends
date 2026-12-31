# Five seasons of baseball

The 3.0 sample produces too few triples and too many double plays. It also compresses the score margins. Treat the three observations as hypotheses to investigate together. Runs alone cannot distinguish conservative baserunning, defensive range, lineup strength and run clustering.

For the separate [matched pickoff comparison](pickoff-comparison.md), run the same generated teams with the rule disabled and enabled.

## Reference

[Retrosheet regular-season logs](https://www.retrosheet.org/gamelogs/index.html) provide 12,148 games, 24,296 team lines and 915,380 plate appearances. The information used here was obtained free of charge from and is copyrighted by Retrosheet, www.retrosheet.org.

| Season | Games | Runs  | Triples | Defensive double plays | One-run games | Wins by 5+ | PA     |
| ------ | ----- | ----- | ------- | ---------------------- | ------------- | ---------- | ------ |
| 2022   | 2430  | 20817 | 643     | 3922                   | 700           | 652        | 182052 |
| 2023   | 2430  | 22432 | 712     | 3968                   | 675           | 662        | 184104 |
| 2024   | 2429  | 21343 | 697     | 3687                   | 675           | 702        | 182449 |
| 2025   | 2430  | 21614 | 628     | 3630                   | 714           | 699        | 182926 |
| 2026   | 2429  | 21769 | 671     | 3632                   | 668           | 695        | 183849 |

Download gl2022.zip through gl2026.zip into a temporary folder. Run `python3 scripts/physics/retrosheet.py <folder>` from the root and compare the final totals to `pooled` in `packages/engine/src/testing/majors.ts`. The two team lines start at fields 22 and 50. Count defensive double plays, including plays without a ground-ball double play charged to a hitter. Pool totals before division. Extra innings use more than 54 recorded outs as a proxy. PA includes sacrifices, walks, hit batters and interference. The game logs do not provide pitch mix or speeds. A dash leaves those rows unavailable. The 2026 limits still determine the test outcome.

## First comparison

On the #605 full-roster simulation, 1,000 games used 25 independently generated eight-team leagues, rotating five starters. The five rows outside the strict ranges follow. The league run failed its statistical check. The additional column is descriptive and changes no outcome or acceptance limit.

| Measure                              | 2022–26 | 2026  | Legends |
| ------------------------------------ | ------- | ----- | ------- |
| Runs per team game                   | 4.44    | 4.48  | 4.07    |
| Triples per team game                | 0.138   | 0.140 | 0.071   |
| Defensive double plays per team game | 0.78    | 0.75  | 0.92    |
| One-run games                        | 28.3%   | 27.5% | 38.3%   |
| Wins by at least five                | 28.1%   | 28.6% | 17.7%   |

For context, home runs (1.14), strikeouts (8.42) and walks (3.62) per team game were inside their current limits. Use the app test because it passes actual league rosters to Rapier. From the repo root run `ENGINE_GAMES=1000 yarn vitest run src/features/gameplay/engineAdapter/majors.integration.test.ts --maxWorkers=1` in a POSIX shell. Record the revision and seeds because subsequent changes can alter results.

## Next controlled comparisons

- On the same seeds, count extra-base opportunities, holds, sends, retreats and outs by gap distance, fielder pickup and relay time. Separate a genuine attempt from the presentation of a run through first.
- Split double-play chances by force state, outs, hitter speed, first throw and pivot time. Check how often a second out was available and attempted. Compare ground-ball and other double plays separately.
- Compare score margins by starter, bullpen load, runner advancement, game length and team strength. Repeat the same design on fresh leagues held out of tuning. Keep runner and fielder observations causal and verify replay and save continuation before changing gameplay.

## Engine 9 diagnostic sample

The three-batter minimum is active at `6e98fdcc0`. This baseline predates the follow-up to outfield return throws. The diagnostic driver and the existing app balance check use the same fixture builder. Both use Rapier, full rosters, measured body profiles, balanced team generation version 5 and five rotating starters. The driver observes the completed play stream before tracks are discarded. It checks each game's scorebook and never writes back to the engine.

From the root with Node 24, run `BALANCE_GAMES=80 node node_modules/vitest/vitest.mjs run src/features/gameplay/engineAdapter/balanceReport.test.ts --maxWorkers=1`. In PowerShell set `$env:BALANCE_GAMES="80"` before the Node command. The variable selects games **per group**. Without it the diagnostic is skipped. The output includes elapsed milliseconds, rates, standard errors from `SeasonTally`, rows outside the raw bands, and per-group counts. To repeat the original 1,000-game acceptance check use `ENGINE_GAMES` as above. Passing the diagnostic checks data consistency only.

- The matched group reuses games 1–80 of the earlier run, with leagues `majors-0` and `majors-1`. The holdout uses seeds 28,001–28,080 and leagues `majors-700` and `majors-701`. The seed offset preserves the five starter slots and seven opponent offsets. Within a slot each club plays at home once and away once. Each 40-game block uses eight new clubs. Neither group carries fatigue between games.
- Each group has 160 team lines for runs, triples and defensive double plays, and 80 final scores for one-run decisions and margins of at least five. All innings count. Compare these small samples descriptively. Teams repeat within a block and these are only two leagues per group. The 1,000-game result remains the larger comparison.

| Measure                              | Raw acceptance band | Matched           | Holdout           | Pooled |
| ------------------------------------ | ------------------- | ----------------- | ----------------- | ------ |
| Runs per team game                   | 4.20–4.80           | 671 / 160 = 4.194 | 659 / 160 = 4.119 | 4.156  |
| Triples per team game                | 0.080–0.220         | 19 / 160 = 0.119  | 18 / 160 = 0.113  | 0.116  |
| Defensive double plays per team game | 0.650–0.850         | 147 / 160 = 0.919 | 167 / 160 = 1.044 | 0.981  |
| One-run games                        | 25.0–33.5%          | 38 / 80 = 47.5%   | 31 / 80 = 38.8%   | 43.1%  |
| Wins by at least five                | 20.0–31.0%          | 10 / 80 = 12.5%   | 14 / 80 = 17.5%   | 15.0%  |

The two samples agree on the direction of four raw misses. Triples land inside the band, with only 37 observed. This sample cannot establish a recovery from the earlier 1,000-game result. The runs and double-play uncertainty alone is large in a single 80-game block. The job took 278.53 seconds on one worker, including 121.87 and 140.93 seconds of games. No gameplay values or acceptance bands were tuned.

### Taking an extra base

A chance here means that a runner was in the indicated position when a single or double was hit, or that the batter hit a live double or triple. Exclude automatic awards over a fence. These are opportunities to review, even when another runner blocked the next base. A runner is safe if the final ruling puts them at the target or beyond it, including home. A return requires a touch of the preceding base, movement more than two metres along the next basepath in the sampled track, then a finish at the preceding base. An out requires either a recorded out at the target or that movement followed by an out. Other covers runners who never reached the preceding bag or whose attempt cannot be resolved. The separate `sent` counter records an explicit extra-base decision after the preceding touch. It can miss continued running, so the table uses the track and ruling. No presentation-only run through first counts as a send.

| Pooled opportunity                    | Chances | Held | Returned | Safe | Out | Other |
| ------------------------------------- | ------- | ---- | -------- | ---- | --- | ----- |
| Batter to third on a double or triple | 599     | 547  | 2        | 49   | 1   | 0     |
| First to third or beyond on a single  | 523     | 354  | 7        | 145  | 17  | 0     |
| Second to home on a single            | 372     | 190  | 2        | 139  | 11  | 30    |
| First to home on a double             | 174     | 102  | 3        | 57   | 9   | 3     |

Of the 599 doubles or triples, 21 of 46 with a pickup at six seconds or later ended with the batter at third or home, compared with 28 of 553 on quicker pickups. The corresponding counts were 33 of 365 when the first fielder covered at least 25 metres and 16 of 234 at shorter distances. Distance is straight-line displacement from the start to the nearest track sample at pickup. Throw counts were 4 with none, 581 with one and 14 with a second release, all those releases before ten seconds. These are observed throws, including returns to the infield. They do not identify what a relay would have beaten. The gap between 49 safe finishes and 37 credited triples warrants checking errors, other throws and walk-offs before changing the runner's decision.

### Turning two

The headline counts all plays with exactly two outs, consistent with `SeasonTally`. A potential force is a completed, uncaught, non-bunt contact below 10° with first occupied and fewer than two outs. Of 776 such plays, 282 were double plays. Another five low-angle double plays and 27 other double plays bring the total to 314. There were 125 double plays on 325 chances with nobody out and 157 on 451 with one out. The first throw went to second on 384 chances, yielding 264 double plays. The remaining 392, including no throw, yielded 18.

The first out was a force at second before a recorded touch at first, or without one, in 377 cases. There was a throw to first from that point on 291 plays and a second out at first on 272. By elapsed time between the first out and the release, 9 of 10 attempts under 400 ms and 263 of 281 longer attempts succeeded. The engine uses 50 ticks per second. Of the 776 chances, 747 had batter speed ratings between −3 and +3 inclusive. The fast and slow tails are too thin to explain the difference. Check which force and cover assignments were available on the 86 plays without the throw before tuning pivot speed.

### Pitching and score margins

| Pooled group                                                            | Games | Combined runs | One-run games | Wins by 5+ |
| ----------------------------------------------------------------------- | ----- | ------------- | ------------- | ---------- |
| Regulation                                                              | 131   | 1,080         | 46            | 24         |
| Extras                                                                  | 29    | 250           | 23            | 0          |
| Starters combined for at least 36 outs                                  | 55    | 337           | 26            | 4          |
| Starters combined for fewer than 36 outs                                | 105   | 993           | 43            | 20         |
| Both bullpens combined for at least 100 pitches                         | 94    | 964           | 40            | 16         |
| Both bullpens combined for fewer than 100 pitches                       | 66    | 366           | 29            | 8          |
| At least two successful advances by existing runners in the table above | 95    | 881           | 43            | 15         |
| Fewer than two                                                          | 65    | 449           | 26            | 9          |

Each adjacent pair partitions the same 160 games. Starters recorded 5,318 outs, 28,720 pitches and 767 charged runs across 320 starts. Relievers recorded 3,349 outs, 17,421 pitches and 563 charged runs across 988 appearances. Games with more scoring also tend to use more relief, so these splits cannot identify an effect of fatigue. Even in regulation 46 of 131 games (35.1%) ended one run apart. All 160 games had a strength difference below five points, measured by mean lineup contact and power plus the starter's mean control, velocity and movement. A separate comparison of uneven clubs would be needed to test that effect.

### Larger runs and independent batches

The opt-in driver accepts a zero-based `BALANCE_START` and calculates each lineup and starter from its absolute game index. In a single run, `BALANCE_GAMES=1000` means 1,000 matched games and 1,000 holdout games. Set `BALANCE_DIR` to an existing, empty scratch directory for independent 40-game files. Use the same `BALANCE_REV` for every process and never combine different source trees. Only scores, margins and aggregate counters are written. The writer refuses to overwrite an existing file.

On Node 24, run the following POSIX commands from the repo root with `scratch` set to that directory. Each of the three jobs has one Vitest worker. The time limit is two minutes plus eight seconds per game across both groups. The largest job has 98 minutes for 720 games.

```sh
export BALANCE_DIR="$scratch"
export BALANCE_REV="$(git rev-parse HEAD)"
driver=src/features/gameplay/engineAdapter/balanceReport.test.ts
BALANCE_START=0   BALANCE_GAMES=320 node node_modules/vitest/vitest.mjs run "$driver" --maxWorkers=1 &
a=$!
BALANCE_START=320 BALANCE_GAMES=320 node node_modules/vitest/vitest.mjs run "$driver" --maxWorkers=1 &
b=$!
BALANCE_START=640 BALANCE_GAMES=360 node node_modules/vitest/vitest.mjs run "$driver" --maxWorkers=1 &
c=$!
wait "$a" && wait "$b" && wait "$c" &&
  node --import tsx scripts/physics/mergeBalance.ts "$scratch" 1000
```

For machine-readable output append `--json` to the merge command. The merge checks source and engine revisions, range coverage, score pairs and margins separately in the two groups. It combines raw observations before deriving rates and standard errors. The printed table marks every raw-band miss. The separate check applies the same uncertainty allowance as `majors.integration.test.ts`, one standard error for 1,000 or more games and three for smaller samples. A completed measurement can report a failed statistical check. The existing acceptance test remains independent.

For an interrupted run inspect the completed files, then set `BALANCE_START` and `BALANCE_GAMES` to each missing range. Set `BALANCE_ONLY=matched` or `BALANCE_ONLY=holdout` if only one group is missing it. Leave that variable unset for the normal paired run. Keep the seed array and source unchanged. Files are named `balance-<offset>-<start>.json`, with offsets 0 and 28000 respectively.

The additional `touched` counters follow the live-contact filter in `scripts/physics/benchmark.ts`. Count a batter's actual touch of second or third on completed non-bunt contacts within 45° of center, excluding automatic awards over the wall. The out count needs a recorded out at third. Separately count official triples on those contacts. These counters cover more plays than the narrower doubles-and-triples review.

## Full paired report after outfield returns

**The existing 1,000-game balance check failed in both groups.** The run used engine 9 as committed in `89eeae10a`. The report identifier `6e98fdcc0+referee-8cdf1f695` records the base revision and the outfield return change present during the run. The matched sample used seeds 1–1,000 and leagues `majors-0` to `majors-24`. The holdout used seeds 28,001–29,000 and leagues `majors-700` to `majors-724`. Each group contains 25 eight-team leagues, 2,000 team lines and 1,000 final scores. The three workers completed in 24 min 59 s from the first start to the last finish.

The 80-game pilot overlaps the first 80 seeds in each group. Do not add it to these totals. In the first 80 matched games alone the outfield return change moved runs from 671 to 663 and double plays from 147 to 144. For the first 80 holdout games, runs stayed at 659 while double plays rose from 167 to 168. Use the larger groups to judge balance.

| Measure                            | Current band | Matched                  | Holdout                  |
| ---------------------------------- | ------------ | ------------------------ | ------------------------ |
| Runs per team game                 | 4.20–4.80    | 8,155 / 2,000 = 4.0775   | 8,351 / 2,000 = 4.1755   |
| Singles per team game              | 5.00–5.90    | 9,881 / 2,000 = 4.9405   | 10,082 / 2,000 = 5.0410  |
| Triples per team game              | 0.080–0.220  | 145 / 2,000 = 0.0725     | 173 / 2,000 = 0.0865     |
| Double plays per team game         | 0.650–0.850  | 1,835 / 2,000 = 0.9175   | 1,804 / 2,000 = 0.9020   |
| One-run games                      | 25.0–33.5%   | 384 / 1,000 = 38.4%      | 378 / 1,000 = 37.8%      |
| Wins by 5+                         | 20.0–31.0%   | 180 / 1,000 = 18.0%      | 166 / 1,000 = 16.6%      |
| Extra innings                      | 7.0–13.0%    | 123 / 1,000 = 12.3%      | 145 / 1,000 = 14.5%      |
| Batting average on balls in play   | 0.282–0.300  | 13,606 / 48,439 = 0.2809 | 13,886 / 48,560 = 0.2860 |
| Walks per plate appearance         | 0.082–0.095  | 7,236 / 75,900 = 0.0953  | 7,324 / 76,580 = 0.0956  |
| Errors per team game               | 0.420–0.600  | 1,167 / 2,000 = 0.5835   | 1,234 / 2,000 = 0.6170   |
| Runners left on base per team game | 6.40–7.30    | 14,373 / 2,000 = 7.1865  | 14,785 / 2,000 = 7.3925  |
| Shutouts                           | 10.0–15.0%   | 124 / 1,000 = 12.4%      | 99 / 1,000 = 9.9%        |

The existing check allows one standard error and compares unrounded rates. Both groups still missed the double-play, one-run and five-run margin targets. The matched group also missed runs, singles and triples. The holdout also missed runners left on base and extra innings. Holdout runs cleared only with the uncertainty allowance. The calculation does not model correlations among 40 games with the same eight clubs.

### Who tried the extra base

The final ruling determines safe finishes. A recorded send is a separate signal that can overlap these outcomes. Holds and returns use the track definitions above.

| Opportunity                                | Group   | Chances | Held  | Returned | Safe  | Out | Other | Recorded sends |
| ------------------------------------------ | ------- | ------- | ----- | -------- | ----- | --- | ----- | -------------- |
| Batter to third on a live double or triple | Matched | 3,707   | 3,487 | 14       | 198   | 8   | 0     | 74             |
| Batter to third on a live double or triple | Holdout | 3,791   | 3,543 | 14       | 219   | 14  | 1     | 71             |
| First to third or beyond on a single       | Matched | 3,186   | 2,071 | 39       | 1,004 | 72  | 0     | 1,131          |
| First to third or beyond on a single       | Holdout | 3,285   | 2,205 | 45       | 936   | 99  | 0     | 1,092          |
| Second to home on a single                 | Matched | 2,102   | 1,013 | 14       | 842   | 56  | 177   | 669            |
| Second to home on a single                 | Holdout | 2,151   | 1,067 | 16       | 808   | 60  | 200   | 658            |
| First to home on a double                  | Matched | 932     | 523   | 13       | 340   | 38  | 18    | 30             |
| First to home on a double                  | Holdout | 992     | 614   | 16       | 320   | 33  | 9     | 33             |

| Batter finished at third or home on a live double or triple | Matched     | Holdout     |
| ----------------------------------------------------------- | ----------- | ----------- |
| First pickup before six seconds                             | 109 / 3,447 | 129 / 3,502 |
| Pickup at six seconds or later                              | 89 / 260    | 90 / 289    |
| First fielder moved under 25 m                              | 67 / 1,312  | 77 / 1,403  |
| First fielder moved 25 m or more                            | 131 / 2,395 | 142 / 2,388 |
| No throw                                                    | 0 / 3       | 0 / 5       |
| One throw                                                   | 194 / 3,613 | 217 / 3,714 |
| Second release before ten seconds                           | 4 / 90      | 1 / 66      |
| Second release after at least ten seconds                   | 0 / 1       | 1 / 6       |

Of 549 balls first fielded after at least six seconds, 179 (32.6%) left the batter safe at third or home, compared with 238 of 6,949 (3.4%) fielded earlier. That is a better starting point for a replay review than the 25-metre displacement split. Check the batter’s view of the pickup, runners ahead, and relay timing before changing a decision threshold.

The wider live-contact filter counted 4,510 batters touching second and 256 touching third in matched games, with 145 official triples. It counted 4,644 and 269 in holdout games, with 173 triples. Neither group recorded an explicit batter out at third. A tag between bases has no bag number. The narrower double and triple analysis above includes 22 outs after rounding second across the two groups.

### Force and pivot checks

| Defensive opportunities              | Matched       | Holdout       |
| ------------------------------------ | ------------- | ------------- |
| Double plays per potential force     | 1,670 / 4,549 | 1,625 / 4,572 |
| With nobody out                      | 765 / 2,014   | 724 / 1,986   |
| With one out                         | 905 / 2,535   | 901 / 2,586   |
| First throw to second                | 1,495 / 2,308 | 1,452 / 2,268 |
| Other first throw or none            | 175 / 2,241   | 173 / 2,304   |
| Slow batter (speed below −3)         | 72 / 175      | 55 / 128      |
| Batter speed −3 to +3                | 1,555 / 4,247 | 1,545 / 4,346 |
| Fast batter (speed above +3)         | 43 / 127      | 25 / 98       |
| Throw to first after the force       | 1,713 / 2,305 | 1,709 / 2,249 |
| Second out at first per attempt      | 1,578 / 1,713 | 1,548 / 1,709 |
| Released under 400 ms after force    | 82 / 87       | 86 / 89       |
| Released at least 400 ms after force | 1,496 / 1,626 | 1,462 / 1,620 |
| Other low-angle double plays         | 16            | 23            |
| All remaining double plays           | 149           | 156           |

The potential force category accounts for 3,295 of 3,639 double plays (90.5%). After a force at second, the defense completed the second out at first on 3,126 of 3,422 attempts (91.4%). Only 176 attempts took less than 400 ms to release. Review the larger group first, especially the throw decision, batter arrival, runner speed, first baseman’s coverage and how close the play was. The reference game logs provide totals and cannot establish a target conversion rate per attempt.

### Staff usage and margins

| Appearances / pitches / batters faced / outs / charged runs | Matched                                   | Holdout                                   |
| ----------------------------------------------------------- | ----------------------------------------- | ----------------------------------------- |
| Starters                                                    | 2,000 / 180,221 / 47,525 / 33,858 / 4,814 | 2,000 / 179,852 / 47,330 / 33,393 / 4,897 |
| Relievers                                                   | 5,998 / 105,845 / 28,375 / 19,882 / 3,341 | 6,149 / 109,698 / 29,250 / 20,483 / 3,454 |

| Games / total runs / one-run games / wins by 5+ | Matched                   | Holdout                   |
| ----------------------------------------------- | ------------------------- | ------------------------- |
| Regulation                                      | 877 / 7,005 / 296 / 178   | 855 / 7,021 / 275 / 165   |
| Extra innings                                   | 123 / 1,150 / 88 / 2      | 145 / 1,330 / 103 / 1     |
| At least 36 starter outs                        | 382 / 2,254 / 161 / 45    | 364 / 2,114 / 149 / 46    |
| Fewer than 36 starter outs                      | 618 / 5,901 / 223 / 135   | 636 / 6,237 / 229 / 120   |
| At least 100 pitches in relief                  | 545 / 5,576 / 187 / 132   | 587 / 6,034 / 223 / 117   |
| Fewer than 100 pitches in relief                | 455 / 2,579 / 197 / 48    | 413 / 2,317 / 155 / 49    |
| At least two successful extra advances          | 605 / 5,669 / 220 / 133   | 563 / 5,384 / 201 / 109   |
| Fewer than two                                  | 395 / 2,486 / 164 / 47    | 437 / 2,967 / 177 / 57    |
| Team strength difference below five             | 1,000 / 8,155 / 384 / 180 | 1,000 / 8,351 / 378 / 166 |
| Team strength difference of five or more        | No cases                  | No cases                  |

Both clubs contribute to the starter and relief counts. Of 1,732 regulation finishes, 571 (33.0%) were one-run games. Extras are especially concentrated, with 191 of 268 (71.3%) ending one run apart and only three wins by five or more. Check tied games entering the ninth and the outcomes with a runner placed on second. No fixture reached a team strength difference of five points. Uneven rosters require a separate experiment before drawing conclusions about the effect of team balance.

### Two outs and the pivot at second

The public double-play rate still counts every play with two outs. New diagnostic chunks add two rows to `turns`. Missing rows in earlier reports mean unmeasured. No threshold or historical result changes.

- `twoOutEvidence.n` counts the same two-out plays. Under [MLB Official Baseball Rules 2026, Rule 9.11 and comment, PDF page 139](https://mktg.mlbstatic.com/mlb/official-information/2026-official-baseball-rules.pdf#page=139), check for a mistake **between** putouts. `supported` means the two recorded putouts match the ruling on the same pitch with no intervening misplay in the stream. It is evidence within the simulator, not independent official scoring. `interveningError` means at least one charged error must fall inside the interval because there are fewer outside misplays than charged errors. `ambiguousMisplay` means an intervening glove or throw incident needs scorer review. A difficult chance may go uncharged. `incomplete` covers unmatched evidence. The four counts partition n. Event order resolves same-tick ties. See `referee/play.ts` (putOut and receiveThrow) and `referee/ruling.ts` (errorsIn). A receiver can log the misplay while the thrower gets the error.
- `pivotEvidence.n` uses the existing force-at-second pivot subset, including pivots without a throw. Count only the putout fielder's immediate release to first before the batter arrives or another out occurs. The other outcomes are `elsewhere`, `noRelease` before the opportunity closed, `uncertain` possession and `incomplete` attribution. `batterOutAtFirst` describes the subsequent ruling, not necessarily a clean assist. Divide `forceTicks` by `attempts` and `possessionTicks` by `timed`, then divide by 50 for seconds. Among timed attempts, `fromThrow` counts preceding feeds and `shortAfterForce` and `shortPossession` count intervals strictly under 400 ms. Missing possession evidence never contributes a zero-duration sample.
- The fielder can hold the ball before stepping on second. A short force-to-release interval alone cannot establish a rushed transfer. Compare the possession clock with the windup, movement and support constraints in `referee/play.ts` before proposing a physics change. Aggregated old chunks cannot recover those facts.
