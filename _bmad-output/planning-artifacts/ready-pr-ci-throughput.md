# Ready PR CI throughput plan

## Goal

Shorten the time a ready pull request waits for its required checks while leaving room for other
repositories and concurrent pull requests on the organization's shared runners. Do not weaken test
coverage or make required checks pass without running their intended tests.

## Evidence

- On December 28, 2026, the median time from the final commit's recorded timestamp to merge across
  30 recent merged pull requests was 20.5 minutes (25th percentile 15.1, 75th percentile 26.8).
  Commit timestamps are not necessarily push times, and merge delay includes human waiting.
- Three recent CI runs used 13 broadcast test jobs, about 131–143 runner-minutes in total, with a
  longest job of 14.6–16.2 minutes. One later run waited about 11 minutes before jobs started.
- Recent successful browser runs took about 15–16 minutes overall. Their app builds took only
  6–9 seconds per shard, so an artifact handoff is not an obvious improvement.
- In run 52254294685, the slowest long broadcast shard spent about 847 seconds in its listed test
  files. Rebalancing using that run's file timings projected 586 seconds on the same data. Timings
  vary, so that in-sample estimate is not a forecast.
- Using the rounded mean of file timings from runs 52254294685 and 52287332091 as weights and
  evaluating against run 52248559732 projected a longest shard of 815 seconds, versus 933 seconds
  with the old weights. This is a retrospective estimate, not a measured result of the changed
  workflow.

## Implementation

1. Rebalance the existing broadcast shards using the rounded mean of the two training runs'
   GitHub-hosted file timings. Preserve every test, coverage merge and threshold, artifact,
   required check, and failure path.
2. Examine contention from draft and ready PRs together. Limit excess per-run concurrency where it
   improves capacity without making a newly ready PR wait on a draft-sized plan. Keep existing
   supersession cancellation and ensure draft-to-ready transitions run all required checks.
3. Keep the existing browser projects and coverage. Avoid extra build jobs or shards unless measured
   evidence shows that the added runner usage improves the critical path.
4. Add focused automated checks for changed scheduling and selection behavior. Document the
   measurements, limits, and operating tradeoffs in the CI guidance.
5. Compare queue delay, longest required job, total check time, and runner-minutes with these
   baselines after the workflow runs on GitHub. Verify simultaneous PRs do not silently lose checks.

## Capacity boundary

A matrix `max-parallel` applies to one run, not the whole organization. GitHub Actions concurrency
groups are repository-scoped; `queue: max` can retain up to 100 pending jobs per group, but cancels
additional jobs when full. Neither guarantees an organization-wide budget or fairness across other
repositories. A hard shared capacity limit needs organization-level runner controls or a durable
external admission mechanism. Avoid global concurrency configurations that silently replace waiting
PR runs.
