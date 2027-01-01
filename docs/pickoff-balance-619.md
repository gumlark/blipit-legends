# Pickoffs and game balance in #619

**Pickoffs changed 45 winners in 2,000 pairs. The main balance problems persisted with either setting.** Both schedules had too many double plays and one-run decisions, and too few wins by five or more. Steal attempts and success stayed inside the existing bands. Prioritize double-play opportunities and late-inning scoring before changing how often pitchers throw over.

## What changed within a pair

One game with pickoffs off and one with them on shared the seed, teams, batting order, rotation, weather and Rapier setup. Off and on each have 1,000 games in each schedule. Changes below compare on against off.

| Pair or throw outcome  | Matched | Holdout |
| ---------------------- | ------: | ------: |
| Games with a throw     |     997 |     996 |
| Games with a tag out   |      62 |      68 |
| Final score changed    |      50 |      55 |
| Winner changed         |      15 |      30 |
| More total runs        |      19 |      21 |
| Fewer total runs       |      26 |      27 |
| Throws per game        |   6.354 |   6.302 |
| Throws per opportunity |   4.80% |   4.67% |
| Tag outs per throw     |   0.99% |   1.13% |

The matched schedule lost 7 runs across 2,000 team-games (−0.0035 per team-game). The holdout lost 25 (−0.0125). Individual leagues moved both ways. Total runs fell, stayed level or rose in 13, 3 and 9 matched leagues and in 10, 6 and 9 holdout leagues respectively. A score can change without changing total runs.

| Outcomes in the enabled game   | Matched pairs | Scores changed | Winners changed | Holdout pairs | Scores changed | Winners changed |
| ------------------------------ | ------------: | -------------: | --------------: | ------------: | -------------: | --------------: |
| No throws                      |             3 |              0 |               0 |             4 |              0 |               0 |
| Only safe returns              |           919 |              0 |               0 |           911 |              0 |               0 |
| Tags                           |            60 |             44 |              15 |            68 |             51 |              28 |
| Live advances                  |             5 |              0 |               0 |            10 |              2 |               0 |
| Excess disengagements          |            11 |              4 |               0 |             7 |              2 |               2 |
| Multiple types besides returns |             2 |              2 |               0 |             0 |              0 |               0 |

For the last four rows, ignore safe returns and classify by the distinct remaining outcomes. A tag can erase a runner or end an inning. The difference in final score includes every subsequent change in play. It cannot be attributed to one play alone.

## What to investigate next

### 1. Double plays

With pickoffs enabled, double plays exceeded the upper band by 120 in the matched schedule and 92 in the holdout. Even excluding all plays with ambiguous or intervening misplays leaves 1,819 and 1,789, above the 1,700 ceiling. Check how often a grounder creates a force, when the defense commits to the second throw, and the batter's arrival time relative to that throw. Split by batter speed and feed location before adjusting transfers.

| Recorded play evidence                                         |           Matched off |            Matched on |           Holdout off |            Holdout on |
| -------------------------------------------------------------- | --------------------: | --------------------: | --------------------: | --------------------: |
| Two-out plays with matching putouts and no intervening misplay |                 1,834 |                 1,819 |                 1,801 |                 1,789 |
| Intervening error / ambiguous misplay / incomplete             |             0 / 1 / 0 |             0 / 1 / 0 |             1 / 2 / 0 |             1 / 2 / 0 |
| Pivots at second                                               |                 2,305 |                 2,281 |                 2,249 |                 2,247 |
| Immediate throws to first                                      |                 1,713 |                 1,695 |                 1,709 |                 1,703 |
| Batter out at first / immediate throws                         | 1,578 / 1,713 (92.1%) | 1,562 / 1,695 (92.2%) | 1,548 / 1,709 (90.6%) | 1,540 / 1,703 (90.4%) |
| Mean force to release (s)                                      |                 0.581 |                 0.580 |                 0.580 |                 0.579 |
| Mean possession to release (s)                                 |                 0.629 |                 0.629 |                 0.630 |                 0.630 |
| Force to release under 400 ms / timed                          |     87 / 1,713 (5.1%) |     87 / 1,695 (5.1%) |     89 / 1,709 (5.2%) |     91 / 1,703 (5.3%) |
| Possession under 400 ms / timed                                |      0 / 1,713 (0.0%) |      0 / 1,695 (0.0%) |      0 / 1,709 (0.0%) |      0 / 1,703 (0.0%) |

The pivot count covers ground-ball opportunities with a force at second before the batter reached first. The throw count follows the putout fielder's immediate release to first. The fielder may already hold the ball before stepping on second. Across the two enabled schedules, 178 releases came within 400 ms of the force. **None of the 3,398 timed releases came within 400 ms of gaining possession.** A blanket delay based on the force clock lacks support here. Both clocks use 50 ticks per second. See [how the engine records pivot evidence](mlb-balance-followup.md#two-outs-and-the-pivot-at-second).

### 2. Score margins and extra innings

The one-run share rose by 0.5 percentage points in matched games and 0.4 in the holdout. The five-plus share moved in opposite directions. With pickoffs enabled, roughly 72% of extra-inning games ended one run apart. Regulation also produced many close finishes. Follow ties entering the ninth, scoring with the placed runner, relief usage and walk-offs. A separate uneven-roster test would help explain the shortage of large margins. None of these balanced matchups reached a five-point team strength gap.

| One-run decisions / games |       Matched off |        Matched on |       Holdout off |        Holdout on |
| ------------------------- | ----------------: | ----------------: | ----------------: | ----------------: |
| Regulation                | 296 / 877 (33.8%) | 298 / 873 (34.1%) | 275 / 855 (32.2%) | 279 / 857 (32.6%) |
| Extra innings             |  88 / 123 (71.5%) |  91 / 127 (71.7%) | 103 / 145 (71.0%) | 103 / 143 (72.0%) |

### 3. Scoring and advancing to third

Runs, singles and triples failed the matched check in both settings. The holdout cleared all three with the uncertainty allowance, though runs were below the raw band. The holdout missed extra innings with both settings. Runners left on base fell from 7.3925 to 7.3575 there, clearing the check only with the allowance. Compare pickup and relay timing, runner speed and decisions around second before increasing aggression. Keep a fresh set of leagues for validation after tuning.

| Batter safe at third or beyond / live doubles and triples |        Matched off |         Matched on |        Holdout off |         Holdout on |
| --------------------------------------------------------- | -----------------: | -----------------: | -----------------: | -----------------: |
| Pickup before 6 s                                         | 109 / 3,447 (3.2%) | 109 / 3,468 (3.1%) | 129 / 3,502 (3.7%) | 132 / 3,482 (3.8%) |
| Pickup at 6 s or later                                    |   89 / 260 (34.2%) |   87 / 259 (33.6%) |   90 / 289 (31.1%) |   91 / 288 (31.6%) |

This records where the batter finished on live doubles and triples. It includes runners reaching third or home even when the official hit was a double. Late pickups are a small subset of these hits. These rates alone do not establish how many more triples are warranted.

### 4. Pickoffs and steals

The enabled games had 12,656 throws, 134 tag outs, 16 live advances and 19 excess disengagements. The project has no acceptance band for throw frequency or tag rate. Before tuning either, compare against an independent sample using the same definition of runner opportunities. For the rare events, start with matched seeds 6 (tag), 52 (miss), 79 (error advance) and 117 (excess disengagement). The corresponding holdout seeds are 28,007, 28,026, 28,105 and 28,248.

## Counts and denominators

| Count across both teams                    | Matched off | Matched on | Holdout off | Holdout on |
| ------------------------------------------ | ----------: | ---------: | ----------: | ---------: |
| Pitches                                    |     286,066 |    286,029 |     289,550 |    288,887 |
| Plate appearances                          |      75,900 |     75,862 |      76,580 |     76,446 |
| Opportunities with runners                 |     126,224 |    132,418 |     129,284 |    135,069 |
| Occupied bases summed across opportunities |     174,018 |    181,136 |     180,320 |    187,081 |
| Throws without a pitch                     |           0 |      6,354 |           0 |      6,302 |
| Safe returns                               |           0 |      6,273 |           0 |      6,214 |
| Tag outs                                   |           0 |         63 |           0 |         71 |
| Live advances                              |           0 |          6 |           0 |         10 |
| Excess disengagements                      |           0 |         12 |           0 |          7 |
| Misses including drops                     |           0 |         46 |           0 |         58 |
| Errors on pickoffs                         |           0 |          6 |           0 |         10 |
| Bases taken on live misplays               |           0 |          6 |           0 |         10 |
| Bases awarded                              |           0 |         13 |           0 |          7 |
| All errors                                 |       1,167 |      1,167 |       1,234 |      1,232 |
| Stolen bases                               |       1,173 |      1,178 |       1,176 |      1,183 |
| Caught stealing                            |         347 |        345 |         316 |        321 |
| Runs                                       |       8,155 |      8,148 |       8,351 |      8,326 |
| Double plays                               |       1,835 |      1,820 |       1,804 |      1,792 |
| Triples                                    |         145 |        144 |         173 |        176 |
| One-run games                              |         384 |        389 |         378 |        382 |
| Games decided by 5+                        |         180 |        178 |         166 |        169 |
| Mean absolute margin                       |       2.749 |      2.720 |       2.735 |      2.738 |

Each column contains 2,000 team-games and 1,000 final scores, including extra innings. A pitch or throw with at least one runner aboard counts as one opportunity. A repeat throw can add another at the same pitch number. A no-pitch intentional walk contributes none. Occupied bases count each runner separately at each opportunity. Return, tag out, live advance and excess disengagement partition throws. Misses and charged errors overlap these outcomes. Bases include home and count each runner moved. Tags on returning runners are separate from caught stealing. See [the counter definitions](pickoff-comparison.md#reading-the-counts).

## All 34 balance measures

**Bold** marks failures of the [1,000-game app check](../src/features/gameplay/engineAdapter/majors.integration.test.ts) using the original one-standard-error allowance. A dagger (†) marks results outside the raw band that clear that check. Decisions use unrounded values. Rates use the [existing denominators and limits](../packages/engine/src/testing/majors.ts). Counts per game use team-games, game shares use final scores, steal success uses attempts and speeds are in mph.

| SeasonTally measure |        Band | Matched off | Matched on | Holdout off | Holdout on |
| ------------------- | ----------: | ----------: | ---------: | ----------: | ---------: |
| runs                |     4.2–4.8 |  **4.0775** | **4.0740** |    4.1755 † |   4.1630 † |
| plateAppearances    |   36.5–39.2 |     37.9500 |    37.9310 |     38.2900 |    38.2230 |
| hits                |     7.8–8.6 |      7.9490 |     7.9505 |      8.1200 |     8.1130 |
| walksPerGame        |    3.05–3.7 |      3.6180 |     3.6185 |      3.6620 |     3.6590 |
| strikeoutsPerGame   |   7.85–8.95 |      8.4125 |     8.4095 |      8.6145 |     8.5730 |
| average             | 0.236–0.252 |      0.2368 |     0.2370 |      0.2397 |     0.2400 |
| onBase              |  0.31–0.326 |      0.3181 |     0.3183 |      0.3210 |     0.3214 |
| slugging            |  0.385–0.42 |      0.3968 |     0.3970 |      0.4026 |     0.4030 |
| ballsInPlay         |   0.282–0.3 |    0.2809 † |   0.2813 † |      0.2860 |     0.2860 |
| strikeouts          |  0.21–0.235 |      0.2217 |     0.2217 |      0.2250 |     0.2243 |
| walks               | 0.082–0.095 |    0.0953 † |   0.0954 † |    0.0956 † |   0.0957 † |
| hitBatters          | 0.008–0.015 |      0.0127 |     0.0126 |      0.0127 |     0.0128 |
| singles             |       5–5.9 |  **4.9405** | **4.9370** |      5.0410 |     5.0435 |
| doubles             |     1.4–1.9 |      1.7900 |     1.8005 |      1.8155 |     1.8040 |
| triples             |   0.08–0.22 |  **0.0725** | **0.0720** |      0.0865 |     0.0880 |
| homeRuns            |   1.05–1.25 |      1.1460 |     1.1410 |      1.1770 |     1.1775 |
| errors              |    0.42–0.6 |      0.5835 |     0.5835 |    0.6170 † |   0.6160 † |
| doublePlays         |   0.65–0.85 |  **0.9175** | **0.9100** |  **0.9020** | **0.8960** |
| stealsTried         |    0.7–1.05 |      0.7600 |     0.7615 |      0.7460 |     0.7520 |
| stealsSafe          |    0.74–0.8 |      0.7717 |     0.7735 |      0.7882 |     0.7866 |
| leftOnBase          |     6.4–7.3 |      7.1865 |     7.1655 |  **7.3925** |   7.3575 † |
| pitchers            |     3.7–4.9 |      3.9990 |     3.9960 |      4.0745 |     4.0585 |
| shutouts            |    0.1–0.15 |      0.1240 |     0.1230 |    0.0990 † |     0.1000 |
| fourSeamSpeed       |   93.9–95.5 |     94.7144 |    94.7112 |     94.7758 |    94.7786 |
| exitSpeed           |       87–90 |     88.6062 |    88.6003 |     88.5967 |    88.5973 |
| groundBalls         | 0.425–0.475 |      0.4624 |     0.4621 |      0.4622 |     0.4622 |
| fourSeams           |   0.27–0.35 |      0.3136 |     0.3136 |      0.3158 |     0.3158 |
| sinkers             |    0.13–0.2 |      0.1795 |     0.1795 |      0.1705 |     0.1708 |
| cutters             |    0.06–0.1 |      0.0729 |     0.0728 |      0.0777 |     0.0776 |
| breakingBalls       |   0.28–0.34 |      0.3072 |     0.3074 |      0.3106 |     0.3105 |
| offspeed            |   0.11–0.17 |      0.1267 |     0.1266 |      0.1255 |     0.1254 |
| oneRunGames         |  0.25–0.335 |  **0.3840** | **0.3890** |  **0.3780** | **0.3820** |
| winsByFive          |    0.2–0.31 |  **0.1800** | **0.1780** |  **0.1660** | **0.1690** |
| extraInnings        |   0.07–0.13 |      0.1230 |     0.1270 |  **0.1450** | **0.1430** |

## Scope and verification

- The study used [engine 9 at d5684acac](https://github.com/gumlark/blipit-legends/commit/d5684acac8800e6f474e72281d18e83cf9882238) with the measurement code described below. [The schedule](../src/features/gameplay/engineAdapter/majorsSchedule.ts) used version 5 balanced full rosters, eight clubs per league and five starting slots. Each club appeared at home and away for each slot. Games carried no fatigue forward.
- Matched seeds 1–1,000 used leagues 0–24. Holdout seeds 28,001–29,000 used leagues 700–724. These are the [earlier schedules](mlb-balance-followup.md) evaluated separately. The disabled controls reproduced the earlier runs, triples, double plays, one-run games and five-plus margins exactly. The holdout is independent of the matched clubs but has been examined before. The standard error calculation does not account for repeated clubs within leagues.
- All 50 blocks finished on one worker. The driver cloned each setup before either game and checked that only `rules.pickoffs` differed. It checked events against the scorebook. A second count verified all seed ranges, final scores, margins, pitches, plate appearances, runs, steals, errors, double plays and throw outcomes. Reversing four input blocks gave identical pooled results. The merger rejected 11 altered samples including missing and repeated blocks, mixed builds, incorrect scores and missing counters.
- This is a fixed-revision measurement. It excludes subsequent #619 changes including [the earned-run fix](https://github.com/gumlark/blipit-legends/commit/4678ec02de0191bdc1881b8c6c806bed904a096f). That fix preserves a runner's eligibility for a later earned run after an error advance. This study counts runs regardless of earned status. It did not test later replay changes. No gameplay or acceptance limits changed in this study.

## Reproduce the full comparison

Run the [study driver](../src/test/calibration/pickoffStudy.integration.test.ts) with Node 24 and installed dependencies. The ordinary test run skips the study. Use an empty output folder outside the checkout. The following PowerShell commands use one worker and resume only missing blocks. Keep the source, dependencies and revision fixed through a resume. Use a different folder for another comparison.

```powershell
$env:PICKOFF_STUDY_DIR = (Resolve-Path (Read-Host "Existing study output folder")).Path
$env:PICKOFF_REV = git rev-parse HEAD
try {
  for ($start = 0; $start -lt 50; $start += 5) {
    $todo = @($start..($start+4) | Where-Object {
      !(Test-Path -LiteralPath (Join-Path $env:PICKOFF_STUDY_DIR "block-$_.json"))
    })
    if (!$todo.Count) { continue }
    $env:PICKOFF_BLOCKS = $todo -join ","
    node node_modules/vitest/vitest.mjs run --pool=forks --maxWorkers=1 --minWorkers=1 --no-file-parallelism src/test/calibration/pickoffStudy.integration.test.ts
    if ($LASTEXITCODE) { throw "Study stopped at batch $start" }
  }
  node --import tsx scripts/physics/mergePickoffStudy.ts $env:PICKOFF_STUDY_DIR
  if ($LASTEXITCODE) { throw "Check the blocks before interpreting the data" }
} finally {
  Remove-Item Env:PICKOFF_BLOCKS, Env:PICKOFF_REV, Env:PICKOFF_STUDY_DIR -ErrorAction SilentlyContinue
}
```

For this report the working tree at `d5684acac` included only the added measurement code. To recreate it on that base, copy [the driver](../src/test/calibration/pickoffStudy.integration.test.ts), [counters](../scripts/physics/pickoffPairs.ts), [analysis](../scripts/physics/pickoffStudy.ts) and [merge command](../scripts/physics/mergePickoffStudy.ts) from this report's revision. The revision label records the base supplied by the caller. It cannot detect uncommitted engine changes.

Even blocks cover the matched schedule and odd blocks the holdout. Each block contains 40 pairs. A file named `pause` in the output folder stops progress between pairs until removed. Before resuming an interrupted batch, inspect any partial `.tmp` file and set it aside outside the folder. The [merger](../scripts/physics/pickoffStudy.ts) checks revisions, contiguous coverage, seed order, counts, score pairs and margins. It combines raw observations within each group and setting, then computes rates. A successful merge validates data consistency independently of the statistical checks.
