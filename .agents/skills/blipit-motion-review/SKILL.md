---
name: blipit-motion-review
description: Diagnose Baseball Legends 3D foot sliding, double accelerations, glove snaps, tag reach, floating players, throwing transitions or motion that differs from the recorded play. Use for animation engineering and matched before and after review.
---

# Follow a baseball play through the 3D broadcast

Take the same recorded event through the baseline and candidate. Hold the camera, time range and playback rate constant. A seed can produce a different play after a simulation change. If the outcome changes, make a separate live run and label it. Use [baseball video review](../blipit-video-review/SKILL.md) for a short timecoded comparison.

After the first viewing, use [realism research](../blipit-realism-research/SKILL.md) to find a comparable real play when judging mechanics. Match handedness, direction of travel and camera angle before drawing conclusions about footwork.

## Locate the discontinuity

- Start with normal playback through the approach, contact and recovery. Use a wide view to judge speed and a low, fixed view to judge support. Slow down only after recording your first impression.
- Find the physical clock in `packages/broadcast/src/timeline/trackPlay.ts` and the matching recorded step. Align batted balls at contact, steals at their actual start and loose pitches at the receipt. A bounce can split a flight before the catcher sees it.
- Trace consecutive actor segments, path keys and reaches through `packages/scene3d/src/timeline/sampling.ts`. Compare the recorded path, sampled root, world-space pelvis, solved joint positions and rendered mesh. Identify the first layer that goes wrong.
- Sample the same time in forward and scrambled order. Compare speed over equal intervals on either side of transitions. Check the planted sole, bent knee or supporting palm against local ground height. Allow sliding along the field until momentum runs out. A diving player may legitimately have no ground contact.
- Check both hands and the ball through a transfer. Follow a deflection until retrieval. A tag needs the ball in the glove at the actual sweep. For the runner, inspect the lead limb, hip and trailing leg through touch, overslide and return.

Fix the responsible layer. Keep the recorded outcome, motion markers and camera clock aligned. Add the smallest useful regression beside the existing motion or timeline tests. Follow the [test rules](../../../docs/testing.md): search for a test that already plays that seed, use a `*.integration.test.ts` file only when real models are needed, and see the new test fail on the broken code. Retain an earlier recorded case if a new engine no longer produces it and include a new live example. Report the time window, old and new measurements and what still looks off. Send significant changes to [independent review](../blipit-realism-audit/SKILL.md).
