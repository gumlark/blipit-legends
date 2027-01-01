# Matched pickoff comparison

[Full 4,000-game comparison](pickoff-balance-619.md) · [Balance follow-up](mlb-balance-followup.md) · [Original comparison and open questions](https://github.com/gumlark/blipit-legends/pull/613)

Use the same generated matchup twice to isolate the pickoff setting. [The driver](../src/test/calibration/pickoffComparison.integration.test.ts) clones one `majorsSchedule` fixture before either simulation. Both games use the same seed, rosters, rotation, weather and loaded game physics. Only `rules.pickoffs` differs. Later pitches and outcomes can diverge once a runner moves or is put out.

## Reproduce a pair

From the project root in PowerShell with Node 24 and installed dependencies, run a single worker.

```powershell
$env:PICKOFF_PAIRS = "1"
$env:PICKOFF_START = "0"
$env:PICKOFF_REV = git rev-parse HEAD
node node_modules/vitest/vitest.mjs run src/test/calibration/pickoffComparison.integration.test.ts --maxWorkers=1 --minWorkers=1 --no-file-parallelism
Remove-Item Env:PICKOFF_PAIRS, Env:PICKOFF_START, Env:PICKOFF_REV
```

The test skips when `PICKOFF_PAIRS` is unset. A run accepts 1–40 pairs. The zero-based start defaults to 0. Use 28000 for the first holdout pair. The range must stay within one group of 28,000. The JSON line contains each seed, both scores, per-game counts, and changes in total runs and absolute margin with pickoffs enabled minus disabled. Keep revisions and groups separate.

## Reading the counts

- One opportunity is a pitch or pickoff with at least one runner on. A second throw counts again even at the same pitch number. Count all occupied bases separately in `runnersPresent`. A no-pitch intentional walk contributes neither.
- A throw counts once when its result arrives. Its outcome is a return, tag out, live advance or excess disengagement. Misses and errors can overlap those outcomes. `extraBases` counts bases taken on live misplays, including home. `awardedBases` counts every runner moved by a penalty. Steals and caught stealing come from the scored steal event.
- [The counters](../scripts/physics/pickoffPairs.ts) reconcile the pitch number, pitching lines, errors, steals and runs with the scorebook. They pool counts before dividing. Each game contributes two team-games for run and steal rates, one margin for game shares, and its own number of opportunities for the throw rate. Zero denominators yield `null`.
- [Unit tests](../src/test/calibration/pickoffPairs.test.ts) also reopen generated snapshots and compare the same half inning with the pickoff flag absent and explicitly disabled.

## Smoke check

On engine 9 at game revision `3d199f2a4`, seed 1 finished 4–5 with 300 pitches in both games. Each side of the comparison had two team-games. The disabled game had 133 opportunities. The enabled game had 137, including four throws and four safe returns. This one pair checks bookkeeping only. The original balance limits and earlier results remain unchanged.

## Regulation margins

Set `REGULATION_MARGINS=1` when [recording and merging paired blocks](pickoff-balance-619.md#reproduce-the-full-comparison). The [reader](../scripts/physics/regulationMargins.ts) uses the same games and draws no randomness. With the flag off, the study writes its usual rows and report. For a check of just one matched pair, set `REGULATION_SMOKE=1` and run the [study test](../src/test/calibration/pickoffStudy.integration.test.ts) with one worker. This mode writes no blocks and takes precedence over the study directory. Clear the flag before collecting blocks.

Each schedule and pickoff setting has its own `margins` table. Regulation and extra-inning finishes are divided by final margin into one run, two to four runs and five or more. Within each group, use `games - unknown` as the observed denominator. A historical or truncated line contributes to the final group only. When no complete lines remain, `observed` is null. Inconsistent complete scores stop the merge.

- The three histograms count games by home runs scored minus visiting runs scored through eight, after the top of the ninth and through nine. An unplayed home ninth is `skipped`. Walk-offs come from the scorebook.
- Each inning counts played team halves and those with at least three runs. A partial walk-off half counts once.
- Each extra half contributes one outcome for the placed runner on that side. Follow pinch runners through substitutions and count official runs, outs or runners left. `none` means no runner was placed.

## Rule 9.11 scoring evidence

Set `RULE_911=1` for [benchmark](../scripts/physics/benchmark.ts), [mergeBalance](../scripts/physics/mergeBalance.ts) or [mergePickoffStudy](../scripts/physics/mergePickoffStudy.ts) to include `rule911`. The historical `doublePlays` total still counts plays with two outs. The separate evidence uses the same sample as each total. Benchmark angle groups include only completed non-bunt contact within 45° of center. The season includes all plays.

[MLB Rule 9.11 and comment](https://mktg.mlbstatic.com/mlb/official-information/2026-official-baseball-rules.pdf#page=139), checked 2026-12-28, excludes a play when an error or misplay intervenes between putouts. The [diagnostic](../packages/engine/src/testing/turnEvidence.ts) uses event order even on a shared tick. A charged error localized between outs is excluded. An uncharged glove incident can be a difficult chance. Ambiguous incidents, incomplete records and plays missing evidence in older balance chunks remain unresolved. The lower rate counts supported pairs and the upper adds unresolved pairs. Both divide by team-games. These bounds describe recorded evidence and cannot adjudicate appeals across separate plays.

| [Study at d5684acac](pickoff-balance-619.md) |   Raw | Supported | Intervening error | Unresolved | Rate per team-game |
| -------------------------------------------- | ----: | --------: | ----------------: | ---------: | -----------------: |
| Matched, off                                 | 1,835 |     1,834 |                 0 |          1 |      0.9170–0.9175 |
| Matched, on                                  | 1,820 |     1,819 |                 0 |          1 |      0.9095–0.9100 |
| Holdout, off                                 | 1,804 |     1,801 |                 1 |          2 |      0.9005–0.9015 |
| Holdout, on                                  | 1,792 |     1,789 |                 1 |          2 |      0.8945–0.8955 |

Each row has 2,000 team-games. All unresolved pairs here were ambiguous. Each holdout arm had one confirmed exclusion in seeds 28,681–28,720. Even the lower rates exceed 0.85. The original limits and historical verdicts stand.
