---
name: blipit-body-physics
description: Implement or diagnose physical movement in BlipIt Baseball Legends. Use for Rapier joints, athlete dimensions, ground reactions, slides, braking, throws and replay determinism. Use blipit-motion-review for visual artifacts and blipit-realism-audit for independent validation.
---

# Baseball body physics

Start with one reproducible baseball question. For a throw after a diving stop, ask when the player has possession, first has support and can release. Record the setup, engine revision, seed, pitch and expected observable before tuning.

Use [realism research](../blipit-realism-research/SKILL.md) to check dimensions, inertia, joint loads and test conditions against published measurements. Keep legal limits, measured inputs and chosen model parameters distinct.

## Trace the physical inputs

1. Follow player data from the roster through `src/features/gameplay/engineAdapter/teams.ts`, then `packages/engine/src/people` and `steps/play.ts`. Check both teams, substitutions and pitcher fielding. Use team and player identity together. An edited appearance is not a measurement of athletic ability.
2. Read [Rapier here](../blipit-rapier-physics/SKILL.md) before calling or changing the solver. Read the actual solver port in `src/features/gameplay/engineAdapter/physics.ts`. Check that the live game, simulator and benchmark supply the same capabilities. Keep Rapier initialization and cleanup in the adapter. Keep saved snapshots numeric and serializable.
3. Trace the decision in `packages/engine/src/brains`, motion and contact in `physics`, then the ruling in `referee/play.ts`. A player can react to prior observations and physical state. A completed flight path or future ruling cannot be an input to that decision.

## Test the mechanism

Follow the [test rules](../../../docs/testing.md). A test that needs real Rapier is named `*.integration.test.ts`. Search for an existing test first, and never loosen a limit to make one pass.

- Write down units, axis directions, joint limits, mass fractions and load assumptions. Check that total segment mass plus gear matches the intended load. Equipment mass stays fixed when stature changes. Verify the actual solver's contacts and joint travel independently of rendered markers.
- Vary one factor at a time. Try two builds at equal ratings, two conditions at equal build, opposing hands, grass and dirt, dry and wet, a clean plant and a lateral miss. Check an airborne interval for impossible ground forces. Verify that a strong braking impulse cannot become an extra burst of forward speed on a turn.
- For a relay, compare the forecast and the release at the last kneeling tick, the standing tick and just beyond the throw range. Preserve possession through a save and reload during the transfer. Compare the same input twice and identify intentional engine revision changes.
- Run focused repository tests, then `yarn tsx scripts/physics/benchmark.ts 20 3001` from the root for a small smoke sample. Report sample size, both roster groups, invariant failures and outliers. Use the repository's larger calibration runs for distribution claims. Measure cold startup and a repeated play separately.

Give the motion reviewer the exact event, timing markers, assumptions and any unchanged approximations. For a rule interpretation use the umpire reviewer listed in [game reviewers](../blipit-game-review/references/reviewers.md).
