# Bringing a season closer to the majors: where it stands

## Reconstruction plan for story 18.12

The published branch began with the note below. The earlier code could not be recovered. Use master 62c19f7a8 with engine 31 as the first comparison, and check the base and next engine number again before merging.

1. Measure identical generated eight-team leagues with five rotating starters and the app's real physics. Use `majorsSchedule()(g)` with tracks off and seed `g + 1`. Calibrate on seeds 1–240. Repeat seeds 5001–5600 for historical comparison. Neither set can qualify the result.
2. Compare batters' guesses and misses by pitch family, foul contact, chase and damage. Check pitch selection and command separately. Keep the 8.2–9.5% walk test with its existing sampling allowance for every staff. Verify that more control still helps.
3. Test a bounded pitching day keyed by game seed and pitcher, workload within a half and repeated turns through the order. Preserve the batter's limited view. Verify relief, inning changes, save continuation and replay, including older saves without the optional workload.
4. Inspect decisions at the bases, pickup and throw times, and hard-hit balls before changing leads or transfers. Compare late hitting approaches and bullpen choices in ordinary and close games. Never change a result to match a target.
5. Recheck practice and the broadcast cases listed in the original pull request against the post-audit tests. Replace brittle searches with small plays that fail on a deliberate fault. Verify the app, broadcast, league and engine with the original limits.
6. Freeze the candidate before running **seeds 84001–84600** on both revisions. These 15 new leagues preserve the rotation and opponent cycle. Report paired differences and uncertainty by 40-game league, raw opportunities, run spread, margins, extras, hit types, misses and all failed limits. Keep the 2026 game log targets separate from older estimates. If validation leads to more tuning, retire this sample and name a new one before continuing.
7. Publish results here and in [MLB game balance](realism-game-balance.md). Tighten the three score bands only with independent support. Require independent code and played-game reviews, affected checks and protected CI before merging.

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

### Repeat the comparison

Use Node 24. In a checkout of each revision, use the **same** reporting scripts, copying them in from this branch for the baseline. Provide separate empty output files and scratch storage for each revision. From the repository root, run the commands below. Replace the revision and output names for the candidate.

```sh
npx --no-install esbuild scripts/engine/season.ts --bundle --platform=node '--define:import.meta.env={}' --outfile=season.cjs
node --experimental-webstorage --localstorage-file=baseline.storage season.cjs 5001 600 62c19f7a8 > baseline.jsonl
yarn tsx scripts/engine/compareSeasons.ts baseline.jsonl candidate.jsonl
```

Each line contains one final score and raw observations. For a split run, concatenate the pieces in seed order. The comparison requires complete 40-game leagues, the same seeds in order and one revision per file. It pools opportunities before computing rates. The paired standard error comes from omitting one league at a time on both sides and recomputing the difference. With 15 leagues, the variance estimate is 14/15 times the sum of squared deviations of those differences from their mean. This describes sampling variation across leagues, without allowing any extra tolerance in the tests.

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
