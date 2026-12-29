# Base running against five MLB seasons

How far runners go on singles and doubles, in every regular-season game from 2022 to 2026 (12,148 games) and in the engine. `python3 scripts/physics/retrosheet_advances.py <folder>` counts MLB's from Retrosheet's event files, `2022eve.zip` to `2026eve.zip`.

The information used here was obtained free of charge from and is copyrighted by Retrosheet. Interested parties may contact Retrosheet at "www.retrosheet.org".

## What came out

The share of runners who took the extra base, by outs when the ball was hit. Ours are 560 games between generated teams.

| Chance                     | MLB, 0 / 1 / 2 out | Ours, 0 / 1 / 2 out | Ours before, all outs |
| -------------------------- | ------------------ | ------------------- | --------------------- |
| Second to home on a single | .403 / .532 / .786 | .380 / .544 / .702  | .47 (MLB .608)        |
| First to third on a single | .250 / .275 / .402 | .282 / .322 / .443  | .45 (MLB .316)        |
| First to home on a double  | .292 / .345 / .570 | .191 / .269 / .473  | .20 (MLB .418)        |

By where the single went, the runner on second scores on .640 to left (MLB .637), .831 to center (.768) and .612 to right (.669).

Runners thrown out: 1 to 3% in MLB on each kind of chance. Ours are the same on singles. With two out on a double from first, 8.7% of ours are out at the plate, which is still too many.

## Why ours stayed put

1. On a grounder, the runner on second headed back to the bag. When it went through he started for home two seconds late. He now holds his ground.
2. He wanted the same time to spare whatever the number of outs. In MLB, a runner on second scores on 40% of singles with nobody out and on 79% with two out.
3. Outfielders threw too well: at an average of 34 metres a second, almost never off the mark, and a relay man let go in 0.6 seconds however far he had to throw. More daring runners were only thrown out more often. Outfield arms are now 7 to 10% slower, their throws to a bag stray with distance, and a long relay throw takes a step first.

## Watched on video

MLB's own uploads, played at normal speed or slower in steps of 0.35 to 0.5 seconds. Contact is zero. A small sample, used to check that the times are plausible and never to fit a number.

- World Series 2026, [game 1](https://www.youtube.com/watch?v=sSAk4hyqnUQ) and [game 2](https://www.youtube.com/watch?v=UmfmgsZBw2w), 13 plays. Outfielders had singles in the glove after 2.5 to 3.3 seconds, doubles after 3.8 to 5.1 and balls off the wall after 6 to 7.4. They let go 0.6 to 1.1 seconds later. The engine's outfielders take about 1.3.
- Second to home took 6.4 seconds (out, on a throw that was 1.9 seconds in the air and bounced twice) and 7.1. First to third took 5.8, first to home on a double about 9.4, and batters reached second after 7.3, 7.3 and 8.3 seconds. The engine's medians are about 6.7, 6.8 and 10.2 for the first three.

## Still open

- Runners from first go home on a double less often than in MLB with nobody out and one out.
- Infield throws imply a release of 92 to 96 mph, the top of the range for a strong arm. Outs at first are fitted to them, so slower arms need quicker hands and a check of their own.
- One-run games are too common, wins by five or more too rare, and there are slightly too many double plays: see [the balance follow-up](../mlb-balance-followup.md).
- "Ours" in the table was counted before the last settings (batter's margins, pivot time, chase limits and bat speed). It has to be counted again, and those settings checked over 1,520 games.
- Shutouts: .075 a team game in 400 games, below the majors. Known, not fixed here.
