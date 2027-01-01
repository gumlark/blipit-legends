# 15.16 — Fitting players at the start of a play

The zero-hitch target stays open. On Windows with a desktop RTX 3060, Chromium 1228 (ANGLE D3D11), High TV at Fast speed, the changed game still had 10 submission gaps over 100 ms in 77,481 intervals. Eight came at play starts. The worst took 228 ms at event 4.

## Finding the work

Local production build at 3a7689c, day exhibition 1ru62ex with fixture teams, no manager, intro skipped, announcements muted, external requests blocked. Viewport 1440×900, canvas 1320×702. Temporary local probes timed the end of each render submission from the first thrown pitch and bracketed scene preparation. These are CPU-side submission intervals, with no measurement of screen presentation, touch latency or phones.

In the original 19m26s game, V8 sampled every 2.5 ms. Of 78 gaps over 100 ms, 38 coincided with 30-second profiler restarts and had poor sampling coverage. Of the other 40, 34 came within 100 ms of play start. Character dressing appeared in 37 (852 of 2,170 inclusive samples), distance changes in 36 and actor preparation or creation in 30. These overlap. HatLining.cast led application self time in these gaps with 200 samples.

The largest single gap (1,144 ms, event 7) had 356 of 407 samples idle and did not recur. Event 112 showed shader program checks in the original and still had a 174 ms gap after the change. Neither case is explained by the hat fix.

## Checks

- Reuse immutable hat geometry by orientation, reject triangles outside the ray using a conservative sphere and share original shading calculations. One near head went from 470,193 to 106,505 precise helmet tests and 137,196 to 35,873 cap tests.
- Local old/new comparison using shipped models at three detail levels and both orientations matched 231,910 ray results and 40,840 positions across 48 fits. Body and head positions and normals also matched. Ten alternating batches after two warmups gave median 157.5 → 74.3 ms per 48 fits.
- With CPU sampling off on both builds, opening events 3–40 had 7 → 4 gaps over 100 ms (1,063 → 605 ms combined, worst 249 → 228 ms). Gaps over 50 ms rose from 17 to 19. One paired opening cannot establish a general rate.
- The changed full game without sampling finished 10–2 in 19m19s. All 314 events matched in sequence, kind and outcome. Profiling overhead prevents a controlled full-game speedup estimate. Next investigate remaining player preparation and shader stalls separately.
