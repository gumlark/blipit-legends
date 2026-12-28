# Five seasons of baseball

The 3.0 sample produces too few triples and too many double plays. It also compresses the score margins. Treat the three observations as hypotheses to investigate together. Runs alone cannot distinguish conservative baserunning, defensive range, lineup strength and run clustering.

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

For context, home runs (1.14), strikeouts (8.42) and walks (3.62) per team game were inside their current limits. Use the app test because it passes actual league rosters to Rapier. From the repo root run `ENGINE_GAMES=1000 yarn vitest run src/features/gameplay/engineAdapter/majors.test.ts --maxWorkers=1` in a POSIX shell. Record the revision and seeds because subsequent changes can alter results.

## Next controlled comparisons

- On the same seeds, count extra-base opportunities, holds, sends, retreats and outs by gap distance, fielder pickup and relay time. Separate a genuine attempt from the presentation of a run through first.
- Split double-play chances by force state, outs, hitter speed, first throw and pivot time. Check how often a second out was available and attempted. Compare ground-ball and other double plays separately.
- Compare score margins by starter, bullpen load, runner advancement, game length and team strength. Repeat the same design on fresh leagues held out of tuning. Keep runner and fielder observations causal and verify replay and save continuation before changing gameplay.
