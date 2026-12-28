# Matched pickoff comparison

[Full 4,000-game comparison](pickoff-balance-619.md) · [Balance follow-up](mlb-balance-followup.md) · [Original comparison and open questions](https://github.com/gumlark/blipit-legends/pull/613)

Use the same generated matchup twice to isolate the pickoff setting. [The driver](../src/test/calibration/pickoffComparison.test.ts) clones one `majorsSchedule` fixture before either simulation. Both games use the same seed, rosters, rotation, weather and loaded game physics. Only `rules.pickoffs` differs. Later pitches and outcomes can diverge once a runner moves or is put out.

## Reproduce a pair

From the project root in PowerShell with Node 24 and installed dependencies, run a single worker.

```powershell
$env:PICKOFF_PAIRS = "1"
$env:PICKOFF_START = "0"
$env:PICKOFF_REV = git rev-parse HEAD
node node_modules/vitest/vitest.mjs run src/test/calibration/pickoffComparison.test.ts --maxWorkers=1 --minWorkers=1 --no-file-parallelism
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
