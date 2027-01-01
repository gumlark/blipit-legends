# 15.16 — Player preparation and first backstop contact

## Reproduction

- Local production builds of b764549 (includes the WebGPU preview) and the same source with this patch. Use Playwright Chromium 1228 on Windows with ANGLE D3D11, RTX 3060, default WebGL, High quality, TV view and Fast pacing. Viewport 1440×900 and canvas 1320×702.
- Start a day exhibition with the fixture teams, seed 1ru62ex, no manager, skip introductions, block service workers and external requests. Let it play to the final score without changing the clock. Each build uses a fresh browser.
- Temporary build probes recorded the interval between ends of render submissions from the first thrown pitch, time in actor creation and dress by detail level, and WebGL links and program queries. No CPU profiler during these games. No production probes, live analytics or gameplay changes.
- The baseline lasted 19m25s, with 22 intervals above 100 ms (16 within 0.1 seconds of a play starting). At event 301 a new on-deck player and five close-up fits landed in one 179 ms gap. The longest gap, 236 ms at event 8, contained neither fitting nor a slow WebGL program check. Its cause remains open.
- Event 112 had two new transparent vertex-alpha shader programs with shadows and opposite face settings. Each waited 53 ms in getProgramInfoLog. The moving backstop threads appear only at impact. The normal warm-up saw the sheet but missed the threads, and collected only the last program of two-sided materials.

## Change and parity

- Offer the real thread material with empty geometry to WebGL compilation while loading. Wait for both sides and keep the existing progress, cancellation and yielding logic. The sheet-only path has no thread mesh.
- Reduce allocations in player assembly, collar fitting and expression scaling. At hat construction reject whole direction cells that cannot intersect the existing bounding sphere. Preserve the precise intersection test.
- One-worker asset comparison across eight outfits and three distances matched all 656 buffers in 48 visible skinned meshes. Across 24 headgear, detail and orientation combinations, 264,742 rays returned identical distances. The number of triangle references across angular cells fell from 877,032 to 487,779.
- Regression tests for the first net hit and two-sided compilation failed on master before passing here. Separate tests exercise triangle hits at cell corners and resizing a face without changing the original expressions.

## Full game results

Both games finished 10–2. All 314 event sequences, kinds and pitch outcomes matched. The changed game lasted 19m28s. Durations are milliseconds. Counts of long intervals start at the first pitch.

| Measure                                          |             Master |            Changed |
| ------------------------------------------------ | -----------------: | -----------------: |
| Recorded submission intervals, including opening |             85,593 |             84,972 |
| Over 50 / 80 / 100 / 150 ms                      |  146 / 59 / 22 / 6 |  136 / 39 / 15 / 0 |
| Combined duration of intervals over 100 ms       |              3,034 |              1,905 |
| Longest                                          |                236 |                149 |
| Median / p95 / p99 interval                      | 13.3 / 16.4 / 22.7 | 13.3 / 17.3 / 26.0 |
| Event 112 longest interval                       |              172.8 |               79.6 |
| Close-up fit count / median / p90                |  279 / 14.4 / 20.5 |  282 / 11.2 / 16.0 |
| Total close-up fitting                           |              4,301 |              3,375 |
| Total creation time across 326 actors            |              4,467 |              4,483 |

The two matching vertex and fragment source lengths for the thread programs moved from event 112 to loading. No new program linked at that event in the changed build. A different program still linked at event 5 in both games. Loading through the start of the probe took about 13.6 and 12.8 seconds respectively, a single sample each.

A short competing worker overlapped approximately events 27–35 in the changed run (15:54:32–15:55:01 UTC, estimated from the capture end). Excluding events 18–45 in both games leaves 21 → 14 intervals over 100 ms. Five of the original gaps were at event 8 alone, including the unexplained 236 ms outlier. The entire reduction in count came before event 53. Later there were 13 such intervals each (1,664 → 1,655 ms combined). Shorter intervals worsened at p95 and p99. A single pair on one shared desktop does not establish a general speedup, mobile or GPU presentation performance, or the zero-hitch goal.

All 15 remaining large gaps began near play starts. At event 15 pitcher creation took 126 ms despite a 4 ms mid-distance fit. At 295 six close-ups landed together. Investigate player creation outside mesh assembly and how frequently the same outfits are rebuilt before changing any timing or memory budgets.
