# MLB game balance in engine 8

## What changed

An AI hitter keeps 58% of the initial location error after tracking the early flight, up from 56%. This is a model parameter. It affects where the batter aims before the collision. The quality of the first read still varies with contact skill, the pitcher's movement and fatigue, the grip and handedness. The change uses no extra random draw. Rapier still determines contact. There is no correction for the score or the outcome. An already recorded pitch retains its saved read. Future pitches use the new revision.

## Season reference

The [2026 regular-season logs](https://www.retrosheet.org/gamelogs/index.html) in `gl2026.zip` were checked on December 27, 2026. The information used here was obtained free of charge from and is copyrighted by Retrosheet, www.retrosheet.org.

Use both teams' offensive lines in [fields 22–38 and 50–66](https://www.retrosheet.org/gamelogs/glfields.txt). Count an appearance for each at-bat, walk (including intentional), hit batter, sacrifice hit, sacrifice fly or catcher's interference. The 2,429 games contain 4,858 team lines, 183,849 plate appearances, 39,849 hits, 16,337 walks, 40,700 strikeouts and 5,575 home runs. Divide counts per team game by 4,858. Calculate walk and strikeout rates using the total appearances. For shutouts, one-run games and extra innings the denominator is 2,429. The acceptance bands in `testing/majors.ts` are game design tolerances. No previous limits were relaxed.

## Same games before and after

Run `yarn tsx scripts/physics/benchmark.ts 250 3001` with the original 0.56 tracking value and with this change. Every column covers 250 completed games. The average teams use an eight-point rating spread. Generated teams share a player rating budget. Both use the same game seeds. These are synthetic teams with the reference build.

| Per team game or rate |   MLB | Average before | Average after | Generated before | Generated after |
| --------------------- | ----: | -------------: | ------------: | ---------------: | --------------: |
| Runs                  |  4.48 |           4.56 |          4.40 |             4.51 |            4.17 |
| Hits                  |  8.20 |           8.55 |          8.32 |             8.46 |            8.10 |
| Walks                 |  3.36 |           3.63 |          3.70 |             3.64 |            3.63 |
| Strikeouts            |  8.38 |           7.76 |          8.37 |             7.87 |            8.13 |
| Home runs             |  1.15 |           1.30 |          1.22 |             1.33 |            1.16 |
| Batting average       |  .244 |           .250 |          .244 |             .247 |            .240 |
| On-base percentage    |  .318 |           .328 |          .325 |             .326 |            .320 |
| Slugging              |  .401 |           .424 |          .412 |             .425 |            .400 |
| Strikeout rate        | 22.1% |          20.1% |         21.8% |            20.4% |           21.4% |

A larger 59% residual also brought strikeout rates close, but generated clubs scored only 4.17 runs and averaged fewer than five singles. A second experiment that also tightened pitch scatter left both rosters below 4.20 runs. Keep delivery unchanged.

## Independent checks and limits

- Change the first seed to 6001 for 500 more games. The two groups struck out 8.29 and 8.50 times per team game (21.6% and 22.1%, up from 20.5% and 20.8%). Hits averaged 8.30 and 8.13. Home runs averaged 1.23 and 1.20. Walks stayed high at 3.58 and 3.60. Scoring went from 4.44 and 4.19 to 4.22 in each group.
- Run `yarn vitest run src/features/gameplay/engineAdapter/majors.test.ts` with `ENGINE_GAMES=60`. This check now exercises the game solver on the app's generated rosters, including different player builds and rotating starters. It averaged 4.22 runs, 8.11 hits, 3.65 walks, 8.51 strikeouts and 1.18 home runs.
- The final check on engine 8 used `yarn tsx scripts/physics/benchmark.ts 500 9001`. All 1,000 games completed and passed the game and scorebook checks. Per team, the average and generated groups scored 4.32 and 4.18 runs, recorded 8.18 and 8.07 hits, walked 3.66 and 3.57 times, struck out 8.30 and 8.12 times and hit 1.17 and 1.19 home runs. Both slugged .405. The groups averaged 88.69 and 88.61 mph off the bat. One-run games accounted for 38.8% and 32.2%, and shutouts for 11.6% and 12.0%.
- A separate full-size app check used `ENGINE_GAMES=1000` with `src/features/gameplay/engineAdapter/majors.test.ts`. It rotates starters in 25 generated leagues with measured players. The 1,000 games completed in about 24 minutes on one PC. The strict check **failed** for runs (4.07 per team), triples (0.071), double plays (0.92), one-run games (38.3%) and wins by five or more (17.7%). Hits averaged 7.95, walks 3.62, strikeouts 8.42 and home runs 1.14. This sample uses different rosters from the two synthetic groups above. The short CI sample is a regression check and cannot certify MLB balance.
- Close games are still too frequent. For seeds 6001–6250, 37.2% and 35.6% were decided by one run against 27.5% in MLB. Extra innings, double plays, steal success and doubles also warrant review. Scoring is low even when hits and power approach the targets. Next compare runner advancement, turn times and command across starters. Keep score margins and total runs visible when tuning individual skills.

See the [3.x threading plan](wasm-threading.md) for preserving these results while moving simulation off the UI thread.
