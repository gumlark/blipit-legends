# Game balance after the first-base timing fix in #621

**Close scores remain the clearest problem.** Across both schedules and both pickoff settings, 36.7–37.9% of games ended one run apart, above the 33.5% ceiling. Only 17.5–18.0% ended at least five runs apart, below the 20% floor. Steal attempts and success stayed inside their bands. Pickoffs changed 44 winners in 2,000 pairs.

This report covers 4,000 games at [a9249c0cb](https://github.com/gumlark/blipit-legends/commit/a9249c0cbe3d7c8c79ba2b5d464cb5081ac65f28). **The measured build identifies itself as engine 9.** The Git revision distinguishes it from the [earlier #619 study](pickoff-balance-619.md) at `d5684acac`, also engine 9. Each column below represents 1,000 games or 2,000 team-games. Off and on refer to pickoffs.

## Which checks still fail?

The [app check](../src/features/gameplay/engineAdapter/majors.integration.test.ts) allows one standard error at 1,000 games. All four columns miss both margin checks. The table lists the additional misses. The [full results](#all-34-balance-measures) also flag values outside the raw bands.

| Schedule                     | Additional misses with pickoffs off                               | Additional misses with pickoffs on      |
| ---------------------------- | ----------------------------------------------------------------- | --------------------------------------- |
| Matched, seeds 1–1,000       | Low runs and triples, high double plays                           | Low runs and triples, high double plays |
| Holdout, seeds 28,001–29,000 | High errors, runners left on base, double plays and extra innings | High errors and runners left on base    |

Two holdout results with pickoffs on are especially close. Double plays at 0.8705 per team-game clear an adjusted ceiling of about 0.87086. Extra innings at 14.1% clear an adjusted ceiling of about 14.1005%. One additional two-out play or extra-inning game would fail its respective check. Neither measure is inside its raw band.

## What changed at first base?

The [first-base change](https://github.com/gumlark/blipit-legends/commit/c0f31b17a272aa9071a01baa0ad0ee6dfa194cc1) clocks a running shoe at contact with the near edge. That puts the runner's reference point 0.2836 m short of the bag center. The distance includes half the 18-inch bag and the 0.055 m shoe radius. The defense uses that distance to predict arrival. The runner finishes the stride before turning toward second.

With pickoffs on, two-out plays fell from **1,820 to 1,776** on matched teams and **1,792 to 1,741** on holdout teams. The defense had more opportunities to pivot at second but threw directly to first less often. The share of pivots followed by that throw fell from 74.3% to 71.7% and from 75.8% to 72.6%, respectively. Conversion once the throw was made changed less, from 92.2% to 91.7% and from 90.4% to 90.0%.

The table subtracts [#619](pickoff-balance-619.md) from #621 for the same schedule and pickoff setting. These are changes in counts across entire games. The pattern fits an earlier arrival forecast. Changing one call can change later opportunities, and the revisions also differ in returning-pitcher eligibility and earned-run attribution. The comparison cannot isolate the shoe change alone.

| Change from #619           | Matched off | Matched on | Holdout off | Holdout on |
| -------------------------- | ----------: | ---------: | ----------: | ---------: |
| Runs                       |         +55 |        +40 |        +212 |       +193 |
| Singles                    |        +107 |       +115 |        +198 |       +176 |
| Triples                    |          +2 |         +1 |          −3 |          0 |
| Two-out plays              |         −47 |        −44 |         −55 |        −51 |
| One-run games              |         −10 |        −10 |         −11 |        −14 |
| Wins by five or more       |          −2 |         −3 |         +12 |        +11 |
| Extra-inning games         |          −5 |         −4 |          −1 |         −2 |
| Pivot opportunities        |         +11 |        +19 |         +49 |        +50 |
| Immediate throws to first  |         −52 |        −45 |         −41 |        −35 |
| Batter out on those throws |         −52 |        −49 |         −44 |        −38 |

Matched singles now clear the adjusted check, though both values are slightly below five per team-game. Holdout scoring rose into the raw band. Matched scoring remains below it. Holdout errors moved from 0.6170 and 0.6160 per team-game to 0.6190 and 0.6225, enough to miss the adjusted check in both columns.

### Ground balls and second-base pivots

| Ground balls and pivots                   |           Matched off |            Matched on |           Holdout off |            Holdout on |
| ----------------------------------------- | --------------------: | --------------------: | --------------------: | --------------------: |
| Eligible ground balls                     |                 4,609 |                 4,576 |                 4,649 |                 4,626 |
| Two outs on those ground balls            | 1,614 / 4,609 (35.0%) | 1,601 / 4,576 (35.0%) | 1,571 / 4,649 (33.8%) | 1,563 / 4,626 (33.8%) |
| Other ground-ball pairs / remaining pairs |              18 / 156 |              17 / 158 |              22 / 156 |              22 / 156 |
| Pivots at second                          |                 2,316 |                 2,300 |                 2,298 |                 2,297 |
| Immediate throws to first / pivots        | 1,661 / 2,316 (71.7%) | 1,650 / 2,300 (71.7%) | 1,668 / 2,298 (72.6%) | 1,668 / 2,297 (72.6%) |
| Batter out at first / immediate throws    | 1,526 / 1,661 (91.9%) | 1,513 / 1,650 (91.7%) | 1,504 / 1,668 (90.2%) | 1,502 / 1,668 (90.0%) |
| Mean force to release (s)                 |                 0.579 |                 0.579 |                 0.576 |                 0.575 |
| Mean possession to release (s)            |                 0.628 |                 0.628 |                 0.632 |                 0.632 |
| Under 400 ms after force / timed          |     87 / 1,661 (5.2%) |     86 / 1,650 (5.2%) |     96 / 1,668 (5.8%) |     99 / 1,668 (5.9%) |
| Under 400 ms after possession / timed     |      0 / 1,661 (0.0%) |      0 / 1,650 (0.0%) |      0 / 1,668 (0.0%) |      0 / 1,668 (0.0%) |

An eligible play is a non-bunt ground ball with first occupied, fewer than two outs, a completed plate appearance and no catch out. A pivot requires the first out to be a force at second before the batter reaches first. The [immediate throw](../packages/engine/src/testing/turnEvidence.ts) follows the fielder credited with the putout. Both clocks run at 50 ticks per second. Some fielders already held the ball when they stepped on second. Of 3,318 immediate throws with pickoffs on, 185 came within 400 ms of the force and none came within 400 ms of gaining possession. Review throw selection and runner speed on close plays before adding a transfer delay.

### Rule 9.11 evidence

| Schedule    |   Raw | Supported | Intervening error | Unresolved | Rate bounds per team-game |
| ----------- | ----: | --------: | ----------------: | ---------: | ------------------------: |
| Matched off | 1,788 |     1,787 |                 0 |          1 |             0.8935–0.8940 |
| Matched on  | 1,776 |     1,775 |                 0 |          1 |             0.8875–0.8880 |
| Holdout off | 1,749 |     1,746 |                 1 |          2 |             0.8730–0.8740 |
| Holdout on  | 1,741 |     1,738 |                 1 |          2 |             0.8690–0.8700 |

The historical measure counts all two-out plays. The [separate scoring diagnostic](pickoff-comparison.md#rule-911-scoring-evidence) checks the order of putouts and misplays. The lower bound counts supported pairs. The upper adds unresolved pairs. All unresolved cases were ambiguous misplays, with no incomplete or missing records. Even the lower bounds exceed 0.85 in all four columns. The confirmed exclusions cannot explain the excess.

## What changed when pickoffs were enabled?

| Outcome                                |    Matched |    Holdout |
| -------------------------------------- | ---------: | ---------: |
| Games with a throw                     |        998 |        996 |
| Games with a tag out                   |         60 |         71 |
| Final scores changed                   |         49 |         62 |
| Winners changed                        |         15 |         29 |
| More runs / fewer runs                 |    20 / 26 |    21 / 31 |
| Net runs over 2,000 team-games         |        −22 |        −44 |
| Leagues with fewer / equal / more runs | 14 / 3 / 8 | 13 / 3 / 9 |
| Throws per game                        |      6.436 |      6.386 |
| Throws per opportunity                 |      4.81% |      4.67% |
| Tag outs per throw                     |      0.95% |      1.16% |

Across both schedules, enabling pickoffs changed 111 final scores. Matched scoring fell by 0.011 runs per team-game and holdout scoring by 0.022. All 1,833 pairs with only safe returns kept the same score, as did the six without a throw. The [previous study](pickoff-balance-619.md) found 105 changed scores and 45 changed winners.

| Outcome in enabled game      | Matched pairs | Scores changed | Winners changed | Holdout pairs | Scores changed | Winners changed |
| ---------------------------- | ------------: | -------------: | --------------: | ------------: | -------------: | --------------: |
| No throws                    |             2 |              0 |               0 |             4 |              0 |               0 |
| Only returns                 |           927 |              0 |               0 |           906 |              0 |               0 |
| Tags                         |            59 |             46 |              15 |            71 |             57 |              27 |
| Live advances                |             2 |              0 |               0 |            12 |              3 |               0 |
| Excess disengagements        |             9 |              2 |               0 |             7 |              2 |               2 |
| Multiple non-return outcomes |             1 |              1 |               0 |             0 |              0 |               0 |

The last four rows classify games by distinct outcomes after setting safe returns aside. A score difference includes the rest of the game. It cannot be assigned to a single throw. For replay checks, the first examples of a tag, miss, error advance and excess disengagement occurred at matched seeds 6, 52, 408 and 117, and holdout seeds 28,007, 28,026, 28,105 and 28,248, respectively.

## Where to look next

| Outcomes by situation                                |        Matched off |         Matched on |        Holdout off |         Holdout on |
| ---------------------------------------------------- | -----------------: | -----------------: | -----------------: | -----------------: |
| One-run decisions in regulation                      |  291 / 882 (33.0%) |  293 / 877 (33.4%) |  264 / 856 (30.8%) |  267 / 859 (31.1%) |
| One-run decisions in extras                          |   83 / 118 (70.3%) |   86 / 123 (69.9%) |  103 / 144 (71.5%) |  101 / 141 (71.6%) |
| Batter reached third or home, pickup before 6 s      | 116 / 3,473 (3.3%) | 113 / 3,490 (3.2%) | 130 / 3,528 (3.7%) | 135 / 3,501 (3.9%) |
| Batter reached third or home, pickup at 6 s or later |   85 / 255 (33.3%) |   84 / 253 (33.2%) |   87 / 290 (30.0%) |   90 / 289 (31.1%) |

1. **Score margins.** With pickoffs on, around seven in ten extra-inning games ended one run apart. Check ties entering the ninth, placed-runner scoring and walk-offs separately from regulation. All matchups had a team strength gap below five points. Compare uneven rosters before generalizing the shortage of large wins.
2. **Double plays and errors.** Split close relays by batter speed, feed location and estimated arrival margin. Review holdout errors by position and play type. The disabled holdout also fails the error check, and only 12 of 1,245 enabled errors came on pickoffs.
3. **Scoring and advancement.** Check why holdout teams strand more runners even as they score more. For matched triples, examine pickup times, relay paths and decisions around second. The last two rows count where the batter finished on live doubles and triples, including doubles followed by a further advance.
4. **Pickoffs.** Keep throw frequency separate from steal success. There is no project band for throws per opportunity or tags per throw. Compare equivalent opportunities in independent data before changing either.

## Counts and denominators

| Count across both teams             | Matched off | Matched on | Holdout off | Holdout on |
| ----------------------------------- | ----------: | ---------: | ----------: | ---------: |
| Pitches                             |     286,914 |    286,842 |     291,316 |    290,298 |
| Plate appearances                   |      76,162 |     76,119 |      77,032 |     76,819 |
| Opportunities with runners          |     127,446 |    133,706 |     131,089 |    136,653 |
| Occupied bases across opportunities |     176,303 |    183,534 |     183,210 |    189,445 |
| Throws without a pitch              |           0 |      6,436 |           0 |      6,386 |
| Safe returns                        |           0 |      6,363 |           0 |      6,293 |
| Tag outs                            |           0 |         61 |           0 |         74 |
| Live advances                       |           0 |          2 |           0 |         12 |
| Excess disengagements               |           0 |         10 |           0 |          7 |
| Misses including drops              |           0 |         46 |           0 |         61 |
| Pickoff errors                      |           0 |          2 |           0 |         12 |
| Bases taken on live misplays        |           0 |          2 |           0 |         12 |
| Bases awarded                       |           0 |         11 |           0 |          7 |
| All errors                          |       1,180 |      1,174 |       1,238 |      1,245 |
| Stolen bases                        |       1,183 |      1,192 |       1,172 |      1,178 |
| Caught stealing                     |         340 |        342 |         310 |        317 |
| Runs                                |       8,210 |      8,188 |       8,563 |      8,519 |
| Singles                             |       9,988 |      9,989 |      10,280 |     10,263 |
| Triples                             |         147 |        145 |         170 |        176 |
| Two-out plays                       |       1,788 |      1,776 |       1,749 |      1,741 |
| Runners left on base                |      14,534 |     14,490 |      14,984 |     14,867 |
| One-run games                       |         374 |        379 |         367 |        368 |
| Wins by five or more                |         178 |        175 |         178 |        180 |
| Extra-inning games                  |         118 |        123 |         144 |        141 |
| Mean absolute margin                |       2.746 |      2.722 |       2.785 |      2.785 |

An opportunity is a pitch or a throw with at least one runner aboard. Repeated throws count separately. No-pitch intentional walks contribute none. Occupied bases count runners at each opportunity. Returns, tags, live advances and excess disengagements partition the 12,822 throws. Misses and errors can overlap those outcomes. Bases include home and count every runner moved. A tag on a returning runner is separate from caught stealing. See the [counter definitions](pickoff-comparison.md#reading-the-counts).

## All 34 balance measures

**Bold** indicates a failure after the one-standard-error allowance. A dagger (†) marks an observation outside the raw band that clears the adjusted check. The [original limits and calculations](../packages/engine/src/testing/majors.ts) use unrounded observations. For example, the matched walk share with pickoffs off is 0.095008 before rounding. Counts per game use team-games, game shares use final scores, steal success uses attempts and speeds are in mph.

| Measure           |        Band | Matched off | Matched on | Holdout off | Holdout on |
| ----------------- | ----------: | ----------: | ---------: | ----------: | ---------: |
| runs              |     4.2–4.8 |  **4.1050** | **4.0940** |      4.2815 |     4.2595 |
| plateAppearances  |   36.5–39.2 |     38.0810 |    38.0595 |     38.5160 |    38.4095 |
| hits              |     7.8–8.6 |      8.0130 |     8.0140 |      8.2625 |     8.2375 |
| walksPerGame      |    3.05–3.7 |      3.6180 |     3.6090 |      3.6845 |     3.6775 |
| strikeoutsPerGame |   7.85–8.95 |      8.4405 |     8.4400 |      8.7115 |     8.6525 |
| average           | 0.236–0.252 |      0.2378 |     0.2380 |      0.2426 |     0.2426 |
| onBase            |  0.31–0.326 |      0.3188 |     0.3187 |      0.3237 |     0.3238 |
| slugging          |  0.385–0.42 |      0.3977 |     0.3975 |      0.4076 |     0.4075 |
| ballsInPlay       |   0.282–0.3 |      0.2824 |     0.2827 |      0.2898 |     0.2894 |
| strikeouts        |  0.21–0.235 |      0.2216 |     0.2218 |      0.2262 |     0.2253 |
| walks             | 0.082–0.095 |    0.0950 † |     0.0948 |    0.0957 † |   0.0957 † |
| hitBatters        | 0.008–0.015 |      0.0127 |     0.0127 |      0.0130 |     0.0130 |
| singles           |       5–5.9 |    4.9940 † |   4.9945 † |      5.1400 |     5.1315 |
| doubles           |     1.4–1.9 |      1.7985 |     1.8070 |      1.8305 |     1.8140 |
| triples           |   0.08–0.22 |  **0.0735** | **0.0725** |      0.0850 |     0.0880 |
| homeRuns          |   1.05–1.25 |      1.1470 |     1.1400 |      1.2070 |     1.2040 |
| errors            |    0.42–0.6 |      0.5900 |     0.5870 |  **0.6190** | **0.6225** |
| doublePlays       |   0.65–0.85 |  **0.8940** | **0.8880** |  **0.8745** |   0.8705 † |
| stealsTried       |    0.7–1.05 |      0.7615 |     0.7670 |      0.7410 |     0.7475 |
| stealsSafe        |    0.74–0.8 |      0.7768 |     0.7771 |      0.7908 |     0.7880 |
| leftOnBase        |     6.4–7.3 |      7.2670 |     7.2450 |  **7.4920** | **7.4335** |
| pitchers          |     3.7–4.9 |      4.0225 |     4.0190 |      4.1325 |     4.1100 |
| shutouts          |    0.1–0.15 |      0.1250 |     0.1260 |    0.0950 † |   0.0960 † |
| fourSeamSpeed     |   93.9–95.5 |     94.7127 |    94.7107 |     94.7757 |    94.7763 |
| exitSpeed         |       87–90 |     88.5770 |    88.5769 |     88.5996 |    88.5921 |
| groundBalls       | 0.425–0.475 |      0.4621 |     0.4620 |      0.4627 |     0.4626 |
| fourSeams         |   0.27–0.35 |      0.3133 |     0.3132 |      0.3161 |     0.3160 |
| sinkers           |    0.13–0.2 |      0.1796 |     0.1797 |      0.1706 |     0.1708 |
| cutters           |    0.06–0.1 |      0.0734 |     0.0733 |      0.0774 |     0.0774 |
| breakingBalls     |   0.28–0.34 |      0.3075 |     0.3076 |      0.3102 |     0.3102 |
| offspeed          |   0.11–0.17 |      0.1263 |     0.1262 |      0.1257 |     0.1256 |
| oneRunGames       |  0.25–0.335 |  **0.3740** | **0.3790** |  **0.3670** | **0.3680** |
| winsByFive        |    0.2–0.31 |  **0.1780** | **0.1750** |  **0.1780** | **0.1800** |
| extraInnings      |   0.07–0.13 |      0.1180 |     0.1230 |  **0.1440** |   0.1410 † |

## Reproduction and checks

- Use a clean checkout of `a9249c0cbe3d7c8c79ba2b5d464cb5081ac65f28` and the [#619 commands](pickoff-balance-619.md#reproduce-the-full-comparison) with Node 24 and installed dependencies. This revision contains the driver and merger. Set `$env:RULE_911 = "1"` before merging to include the evidence alongside the unchanged measures.
- The [schedule](../src/features/gameplay/engineAdapter/majorsSchedule.ts) used version 5 balanced full rosters, eight clubs per league, five rotation slots and no carried fatigue. Each club played at home and away in each slot. Matched leagues 0–24 and holdout leagues 700–724 are disjoint. Both schedules have been examined before. The allowance ignores clustering within leagues. Use fresh leagues to validate future tuning.
- One BelowNormal worker on Node 24.24.0 completed 50 blocks of 40 pairs. The [driver](../src/test/calibration/pickoffStudy.integration.test.ts) alternated schedules by block, cloned each setup before either game and checked that only the pickoff flag differed. Both games used the same seed, teams, lineups, weather and Rapier physics.
- The [merger](../scripts/physics/pickoffStudy.ts) checked the revision, seed coverage and scorebook totals before pooling counts within each column. An independent pass checked all 2,000 distinct seeds, scores, winners, margins, throw outcomes, team-game rates, extra innings, evidence totals and all 34 band decisions against the recorded rows and merged measurements. No acceptance limits or gameplay parameters changed for this study.
