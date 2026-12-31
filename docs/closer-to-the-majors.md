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
