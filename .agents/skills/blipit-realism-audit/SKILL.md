---
name: blipit-realism-audit
description: Independently assess a Legends baseball realism or physics change against real play, saved events, timing, statistics and runtime evidence. Use for a release or PR realism assessment, especially when a visually convincing play may be scored incorrectly.
---

# Independent realism audit

State the revision and what you personally reviewed. If you authored the change, label your findings as a self-check. Use the [game review](../blipit-game-review/SKILL.md) workflow for live play. Choose relevant perspectives from its [reviewers](../blipit-game-review/references/reviewers.md). A named perspective does not imply a separate agent ran.

1. Choose one routine play and one contested boundary. For a sliding catch, pair a clean catch with a short hop or a bobble. Record the expected order of approach, turf or glove contact, possession, ruling and call.
2. Use [video review](../blipit-video-review/SKILL.md) to inspect authorized footage at game speed before reading the implementation. Write down what you saw and when. Record the reference URL and time range or local clip identifier. Distinguish live speed from broadcast replay. Mark occlusions and cuts. Use [realism research](../blipit-realism-research/SKILL.md) to verify the source, season and denominator for any calibration claim.
3. Compare the simulation facts and rendered action. Record the seed, pitch or event, engine version, camera, elapsed time, view and build. Watch the other fielder, runner, umpire and announcer for evidence that they act before receiving information. Verify that the score and narration follow the actual ruling.
4. Challenge the proposed cause with a counterexample. Check a mirrored play, a tired player, a different body build or a second camera. Compare clean and resumed playback. Check representative desktop and phone performance. Record which measurements came from emulation.
5. Check regressions, sample size, outliers, and what the benchmark actually loaded. A game without a crash does not establish credible season rates. A contact marker does not prove the glove mesh touched the ball.

Report each finding with its severity, reproduction, timestamp, evidence, likely layer and a concrete retest. Separate verified facts, hypotheses and unobserved behavior. Send solver findings to [body physics](../blipit-body-physics/SKILL.md) and animation findings to [motion review](../blipit-motion-review/SKILL.md). Do not change a deployment as part of an audit.
