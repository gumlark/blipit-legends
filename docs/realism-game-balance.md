# MLB game balance

## Season balance on the solid-player branch

**Preliminary work only.** [#946](https://github.com/gumlark/blipit-legends/pull/946) used [#1000 at 166959b31](https://github.com/gumlark/blipit-legends/commit/166959b316112759a9342b801e80c8024767839b) for a matched 240-game development comparison after #860’s merge into `next` at [be07b88b8](https://github.com/gumlark/blipit-legends/commit/be07b88b8297741993461531fb22958e5195d7f4). The [development plan](closer-to-the-majors.md#development-on-the-solid-player-engine) keeps final calibration and validation closed until the full swing physics in #880 are on `next`. No season result is available yet for that combined engine. The [refresh onto e83f3c01e](closer-to-the-majors.md#development-on-the-solid-player-engine) reproduced both season bundles after substituting revision labels. The measurement uses the same six leagues throughout.

### Current development comparison after the cutoff change

All builds used the same 240 games, 480 team-games and six development leagues. The reference is [#1000 on next](https://github.com/gumlark/blipit-legends/commit/b0cdc35cf70d829bf84eaccd260ad8762bcd7394). The other columns show the original #946 decisions, [the new start from second](closer-to-the-majors.md#initial-turn-results) and [the corrected cutoff estimate](closer-to-the-majors.md#cutoff-forecast-results) in order. MLB uses the [five Retrosheet regular seasons](closer-to-the-majors.md#five-season-comparison). For triples the MLB entry is the expected count over 480 team-games.

| Measure                                 |   next | Prior draft | Start only | With cutoff |    MLB |
| --------------------------------------- | -----: | ----------: | ---------: | ----------: | -----: |
| Triples                                 |     86 |         113 |        103 |          87 |    ~66 |
| Tags before reaching third after trying |      — |          11 |          7 |           0 |      — |
| Runs per team                           |  4.625 |       4.556 |      4.521 |       4.592 |  4.444 |
| Run SD                                  |  2.900 |       2.876 |      2.884 |       2.850 |  3.176 |
| One-run games                           | 38.75% |      32.08% |     33.33% |      33.33% | 28.25% |
| Wins by 5+                              | 19.17% |      24.58% |     24.58% |      24.58% | 28.07% |
| Extra innings                           | 10.42% |       9.58% |      9.17% |       9.17% |  8.65% |

The cutoff change reduced triples by 0.033 per team compared with the start change alone (approximate 95% interval −0.054 to −0.013). All 88 batters advancing during throws to a named fielder reached third. The absence of tags raises a question about runner caution. Scoring increased in all six leagues and the run distribution remains too narrow. Recheck the decisions with #880’s exchange and movement changes before final calibration. A dash means no comparable count is available.

The [saved play review](closer-to-the-majors.md#what-a-throw-to-third-could-change) found that all 80 early cutoff receipts led to holds on the original build. Under an experimental #880 patch, 15 of the 88 runners stayed at second. Asking for a throw to third on the 63 timely receipts among the 73 advances added one out. The full group of 88 accounts for 73 of the original 87 triples. Among the [other 14](closer-to-the-majors.md#the-other-14-triples), game 233 had a throw home followed by a throw to third with 300 ms of possession before the touch. Check reach and scoring separately when the gameplay changes land. There is no new season estimate.

### Six paired leagues after the #1000 rebase

The [full comparison and uncertainties](closer-to-the-majors.md#six-development-leagues-on-the-broadcast-follow-up) cover 240 games per build, seeds 1–240. The first 40 repeat the observations below. The MLB column uses [2022–26 Retrosheet game logs](closer-to-the-majors.md#five-season-comparison) and [2026 pitch data](closer-to-the-majors.md#complete-regular-season-pitch-files). Each game uses app physics. Both builds see the same opponents, starters and inputs.

| Measure              |  #1000 |   #946 |    MLB |
| -------------------- | -----: | -----: | -----: |
| Runs per team        |  4.625 |  4.556 |  4.444 |
| Run SD               |  2.900 |  2.876 |  3.176 |
| Home runs            |  1.090 |  1.052 |  1.143 |
| Triples              |  0.179 |  0.235 |  0.138 |
| One-run games        | 38.75% | 32.08% | 28.25% |
| Wins by 5+           | 19.17% | 24.58% | 28.07% |
| Extra innings        | 10.42% |  9.58% |  8.65% |
| Games with a shutout |  7.92% |  8.75% | 13.20% |
| BB / PA              |  8.73% |  9.03% |  8.45% |
| K / PA               | 21.45% | 20.22% | 22.42% |
| 95 mph or more       | 30.62% | 28.62% |      — |
| All misses           | 29.97% | 26.74% | 22.91% |

Scoring fell by 0.069 per team. The approximate paired 95% interval spans −0.180 to +0.042. One-run games fell from 93 to 77 and wins by five or more rose from 46 to 59. Both moved closer to MLB across every leave-one-league-out comparison. The scoring spread stayed too narrow. Strikeouts, hard contact and homers fell. Total extra-base hits fell from 1,597 to 1,537 even as triples rose from 86 to 113. See the [turns at second](closer-to-the-majors.md#the-turn-at-second) for the distinction between trying for third, touching the bag and earning a triple.

**The [one-out experiment](closer-to-the-majors.md#one-out-diagnostic) was rejected.** On the same 240 fixtures, keeping the tag allowance only with one out cut triples from 113 to 94 and runs per team from 4.556 to 4.506. Tags rose from 11 to 17. In seven matched turns the batter started for third at the same time in both builds. All seven made it on the draft. The trial produced six tags on the return and one pull-up. Separate the choice to start from the later decision to turn back before changing runner behavior.

**[The decision to leave second](closer-to-the-majors.md#initial-turn-results).** After #1000 merged into `next`, 262e29d77 kept the stricter margin only while still on second with zero or two outs. Over the same 240 development games, triples fell from 113 to 103 and tags from 11 to seven. All seven touches lost in the earlier trial were restored. One-run games rose from 77 to 80. Runs per team fell from 4.556 to 4.521 and the standard deviation rose from 2.876 to 2.884. The 103 triples still exceed the reference’s 86 and about 66 at the MLB rate. The cutoff comparison above measures the next change separately.

### First 40 paired games with the merged movement changes

The [one-league comparison](closer-to-the-majors.md#development-on-the-merged-engine) used development games 1–40. The first rebased draft cut misses from 30.09% to 23.72% but cut hard contact from 31.67% to 22.77%. Home runs fell from 82 to 47 and scoring fell from 4.54 to 3.49 runs a team. On the same fixtures, the [revised read](https://github.com/gumlark/blipit-legends/commit/bba1857c201e1cc0c930d83e7b78844763bf680a) produced 4.68 runs a team, 78 homers, 30.28% hard contact and 27.09% misses. For each club in turn, omitting its games gave a scoring difference against next between −0.25 and +0.42 runs a team. All eight subsets had more triples. Walks reached 9.89% of plate appearances, and the slider and cutter drew more misses than on either earlier build. One reused league cannot establish a trend. Keep the existing limits until the combined engine has been measured.

### Why the first reconstruction was rejected

[Calibration A](closer-to-the-majors.md#first-reconstruction-calibration-only) used the same 240 games on each build, seeds 1–240 across six generated leagues. In every league the hitters scored fewer runs and hit fewer home runs. Fewer swings missed, but hard contact fell from 30.67% to 23.60%. The spread in team scores also narrowed. [Retrosheet](https://www.retrosheet.org/gamelogs/index.html) supplied the 12,148 regular-season game logs for 2022–26. Those real teams provide a benchmark for the distribution. The paired inputs apply only to the two simulated builds.

| Measure                         | Earlier master `632fccdfd` | Rejected `951145c5d` | MLB 2022–26 |
| ------------------------------- | -------------------------: | -------------------: | ----------: |
| Runs per team                   |                      4.369 |                3.419 |       4.444 |
| Standard deviation of team runs |                      2.697 |                2.274 |       3.176 |
| Home runs per team              |                      1.094 |                0.654 |       1.143 |
| One-run games                   |                     38.75% |               38.75% |      28.25% |
| Games decided by five or more   |                     22.50% |               16.25% |      28.07% |
| Extra innings                   |                     10.83% |               13.75% |       8.65% |

The [complete SportsDataverse pitch files](closer-to-the-majors.md#complete-regular-season-pitch-files) changed the conclusion for splitters. The initial 121 games suggested a 38.51% miss rate. Counting held foul tips as contact and excluding explicit bunt strikes, hitters missed 3,848 of 11,762 splitter swings in 2026 (32.72%) and 3,967 of 12,064 in 2025 (32.88%). The MLB in-play codes may include fair bunts. The engine excludes all bunts. The earlier engine was closer at 32.73% than A at 35.65%. Compare pitch recognition and the bat path separately before changing either again.

## Engine 28, with the majors' mix of batted balls

Every setting before this one had too many grounders and pop-ups and too few line drives. Hitters now put a small misread right and stay fooled by a big one. That gives more balls that are met well, and as many misses. In return the bat is slower and aims less far below the ball. A person's bat in batting practice keeps its speed.

Engine 26 is fixtures 100 to 219 of `majorsSchedule`. Engine 28 was chosen on fixtures 100 to 339. Fixtures 520 to 759 weren't used to choose anything.

| Per team game or rate    |   MLB | Engine 26 | Engine 28, 100 to 339 | Engine 28, 520 to 759 |
| ------------------------ | ----: | --------: | --------------------: | --------------------: |
| Runs                     |  4.48 |      4.36 |                  4.36 |                  4.65 |
| Hits                     |  8.20 |      8.05 |                  8.44 |                  8.65 |
| Batting average          |  .244 |      .235 |                  .245 |                  .251 |
| Slugging                 |  .401 |      .402 |                  .403 |                  .421 |
| Average on balls in play |  .290 |      .269 |                  .292 |                  .295 |
| Strikeout rate           | 22.1% |     21.4% |                 21.9% |                 21.5% |
| Walk rate                |  8.9% |      8.9% |                  8.8% |                  8.7% |
| Doubles                  |  1.54 |      1.52 |                  1.93 |                  1.94 |
| Home runs                |  1.15 |      1.34 |                  1.09 |                  1.24 |
| Grounders, under 10°     |   44% |     51.1% |                 43.6% |                 44.1% |
| Line drives, 10° to 25°  | 24.5% |     17.8% |                 24.6% |                 24.4% |
| Flies, 25° to 50°        | 24.5% |     21.5% |                 25.2% |                 25.0% |
| Pop-ups, 50° and up      |    7% |      9.5% |                  6.6% |                  6.6% |

- `SeasonTally` now counts exit speed and grounders on balls in play and on caught fouls. It used to leave out every ball that left past a foul line and to count fouls that nobody caught.
- Still off: a quarter too many doubles, and hits by grounders look high.
- Bat speed, the aim and how a misread is corrected are model parameters. No measurement of them was found.

## Engine 24, with Rapier's ball

Rapier moves the ball since engine 17, and a team scored 4.0 runs. The share of the first location error that an AI hitter keeps goes back from 58% to 56%, the value from before engine 8.

The engine 21 columns are fixtures 0 to 399 of `majorsSchedule`. Engine 24 has the walls and throws that Rapier moves, on fixtures 0 to 239 and 400 to 519. Fixtures 400 to 519 weren't used to choose anything.

| Per team game or rate    |   MLB | Engine 21, 58% | Engine 21, 55% | Engine 24, 56% |
| ------------------------ | ----: | -------------: | -------------: | -------------: |
| Runs                     |  4.48 |           4.03 |           4.25 |           4.18 |
| Hits                     |  8.20 |           7.76 |           8.25 |           8.06 |
| Batting average          |  .244 |           .230 |           .242 |           .237 |
| Slugging                 |  .401 |           .383 |           .406 |           .402 |
| Average on balls in play |  .290 |           .273 |           .278 |           .274 |
| Strikeout rate           | 22.1% |          22.6% |          20.7% |          21.3% |
| Walk rate                |  8.9% |           9.2% |           9.0% |           9.1% |
| Home runs                |  1.15 |           1.16 |           1.24 |           1.29 |
| Double plays             |  0.75 |           0.86 |           0.84 |           0.80 |
| Shutouts                 | 12.4% |          11.0% |          10.2% |          11.4% |
| One-run games            | 27.5% |          35.8% |          34.2% |          37.2% |

- 55% scores a little more, but strikeouts drop below the accepted range. Aiming the bat lower, a narrower spread of the swing, and more swings with two strikes brought neither runs nor strikeouts.
- `majors.integration.test.ts` plays 120 fixtures instead of 60. The first 60 score less than the rest at every setting, and more games allow less luck. The accepted ranges didn't change.
- Still off: the average on balls in play is low and home runs are high. Fewer line drives leave the bat than in the majors, and more ground balls and pop-ups. Too few hits bring a run home: about 40% of runners on second scored on a single in the [earlier study](mlb-balance-followup.md).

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
- Run `yarn vitest run src/features/gameplay/engineAdapter/majors.integration.test.ts` with `ENGINE_GAMES=60`. This check now exercises the game solver on the app's generated rosters, including different player builds and rotating starters. It averaged 4.22 runs, 8.11 hits, 3.65 walks, 8.51 strikeouts and 1.18 home runs.
- The final check on engine 8 used `yarn tsx scripts/physics/benchmark.ts 500 9001`. All 1,000 games completed and passed the game and scorebook checks. Per team, the average and generated groups scored 4.32 and 4.18 runs, recorded 8.18 and 8.07 hits, walked 3.66 and 3.57 times, struck out 8.30 and 8.12 times and hit 1.17 and 1.19 home runs. Both slugged .405. The groups averaged 88.69 and 88.61 mph off the bat. One-run games accounted for 38.8% and 32.2%, and shutouts for 11.6% and 12.0%.
- A separate full-size app check used `ENGINE_GAMES=1000` with `src/features/gameplay/engineAdapter/majors.integration.test.ts`. It rotates starters in 25 generated leagues with measured players. The 1,000 games completed in about 24 minutes on one PC. The strict check **failed** for runs (4.07 per team), triples (0.071), double plays (0.92), one-run games (38.3%) and wins by five or more (17.7%). Hits averaged 7.95, walks 3.62, strikeouts 8.42 and home runs 1.14. This sample uses different rosters from the two synthetic groups above. The short CI sample is a regression check and cannot certify MLB balance.
- Close games are still too frequent. For seeds 6001–6250, 37.2% and 35.6% were decided by one run against 27.5% in MLB. Extra innings, double plays, steal success and doubles also warrant review. Scoring is low even when hits and power approach the targets. Next compare runner advancement, turn times and command across starters. Keep score margins and total runs visible when tuning individual skills.

See the [3.x threading plan](wasm-threading.md) for preserving these results while moving simulation off the UI thread.
