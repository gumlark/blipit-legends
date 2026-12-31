# Close plays in the physical game

The release engine supplies the physical flag to [tickPlay](../packages/engine/src/referee/play.ts). The plain path is retained for test comparisons. Rapier handles bat contact and moves throws into the glove. The game adapter also [solves the tag arm](../src/features/gameplay/engineAdapter/tagArm.ts) when it loads the solver. Two short-lived worlds each drive a shoulder and elbow with limited rotation and motor torque. The forearm carries a braced wrist and a loaded glove. The game reuses the resulting distances on every play and keeps no world in a save.

## When the runner and the throw arrive together

The normal engine advances in 20 ms ticks. At 8 m/s a runner covers 16 cm in one tick. Previously the runner could receive credit for a touch before the throw was considered, even when the ball arrived first during that tick.

[The timing calculation](../packages/engine/src/referee/timing.ts) snapshots player positions only for ticks that could contain a forward base touch or the first bounce of a batted ball. A runner's arrival fraction uses the distance still to go and the pace for this tick. For a successful reception, the code works back from the selected receiver through the straight segments of the ball path and finds when the ball entered and stayed within glove range and height. A receiver who was unavailable until the end of the tick gets no earlier credit.

For a [force play](https://www.mlb.com/glossary/rules/force-play), the fielder must have the ball and be in reach of the bag at the same instant. Securing the throw after stepping away cannot retire the runner at the bag. The fielder may also tag a forced runner. A force ends when the runner reaches the required base or a trailing runner is retired. An out requires the defense to get there **before** the runner. A tie within numerical tolerance leaves the runner safe. See the 2026 Official Baseball Rules [5.09(a)(10)](https://mktg.mlbstatic.com/mlb/official-information/2026-official-baseball-rules.pdf#page=55) and [5.09(b)(6)](https://mktg.mlbstatic.com/mlb/official-information/2026-official-baseball-rules.pdf#page=59).

A successful tag between bases counts as a force when the runner is still forced. This matters for scoring. [Rule 5.08(a)](https://mktg.mlbstatic.com/mlb/official-information/2026-official-baseball-rules.pdf#page=51) cancels a run on a third force out even if that runner crossed home earlier. The out keeps a null base location for a tag between bags.

## Tags and catches

The [tag definition](https://mktg.mlbstatic.com/mlb/official-information/2026-official-baseball-rules.pdf#page=170) requires secure possession and contact. The four-tick possession check still applies. A fielder may gather the glove while waiting. The arm's stroke starts with the first attempt, even if the fielder has held the ball for several seconds. The fielder aims at the last observed position. The [relative sweep](../packages/engine/src/physics/tag.ts) compares the moving glove to [the runner's body segments](../packages/engine/src/physics/runnerShapes.ts) until the runner touches the bag. Sliding off the bag can expose the runner again.

The [catch definition](https://mktg.mlbstatic.com/mlb/official-information/2026-official-baseball-rules.pdf#page=160) requires the fielder to secure the ball in flight. A successful catch before the first bounce can now count even if the ball would have landed before the end of that tick. A catch at or after the bounce is a pickup. The existing drops and missed lunges give no possession and no airborne out. There is no extra error probability.

## Field throws, conditions and fatigue

The live play [already varies](../packages/engine/src/referee/play.ts) release delay, arm speed and the chance and direction of a wild throw. The keyed draws depend on the pitch and throw ordinal. Position and fielding skill affect arm speed and mistake risk. A second release perturbation would count the same variability twice. The tests repeat an identical order over 48 seeds and verify that using the same seed reproduces the path.

[Throw flight](../packages/engine/src/physics/throwFlight.ts) integrates the **change** in horizontal aerodynamic acceleration relative to the existing 22.2 °C still-air path. Each airborne segment uses the same [air density, wind and drag equations](realism-pitch.md) as a pitch. The nominal throw already includes a distance-dependent time adjustment. The model preserves the intended downrange distance and vertical arc, changes elapsed time and allows lateral drift. It assumes no measured throw spin. The receiver faces the changed path. Loose balls and missed throws stop at the configured field boundary. These stops simplify a real collision. The fielding forecast continues to use the nominal throw time.

For a 60 m test at 34 m/s the reference throw took 1.800 s. An 8 m/s headwind increased that time to 1.839 s and the same tailwind reduced it to 1.766 s. Opposite 8 m/s crosswinds shifted the landing point by ±0.675 m. In still air the time changed from 1.816 s at 5 °C to 1.789 s at 35 °C. These are controlled simulation results.

[On-field ratings](../packages/engine/src/people/index.ts) draw from the original roster on each play. Use the largest of three overlapping estimates, capped at four points. The estimates are the existing pregame condition loss, the hitter's existing stamina-adjusted power loss from completed turns at bat, and four times the active pitcher's lost pitch-count freshness. Apply the result once to speed and fielding, respecting the rating floor. This affects running, pursuit, first reaction, arm speed and the existing fielding mistake curves. Pregame condition defaults to rested. Saved turns still matter for a player without a supplied condition.

Turns at bat are a workload proxy. The model does not measure individual throws made, steps run, heart rate or injury. It does not deduct from the team sheet or assign a new injury rate. The comparison path preserves the original movement and fielding ratings. [The focused fielding checks](../packages/engine/src/steps/physicalFielding.test.ts) cover stamina, conditioning, late innings, transfers from delivery to a live steal and restoration.

## What remains approximate

- The selected receiver still comes from the end-of-tick fielding model. Glove reach, foot reach, use of a 1.5 m reception radius on throws and tag preparation time are existing game approximations. The joint drive, masses and torso lean are tuning choices. The sampled arm limits travel toward the observed runner. It does not resolve arbitrary collisions between two whole bodies. The [movement profile](realism-body-rig.md) now reflects the runner’s build. Contact geometry still uses sampled poses.
- The closer timing applies to advancing runners and the first bounce. Retreats, retouch appeals, separate runs competing with a third non-force out in one tick, fielder choice and event timestamps still use the existing tick model. Boundary awards keep their usual handling.
- [Plate calls](realism-umpires.md) preserve two values, the physical crossing and the human umpire's call. The plate umpire's miss rate and bias affect the latter. [Base calls](../packages/engine/src/referee/judgeBase.ts) also keep physical times separately from the umpire’s ruling on close plays.

## Verification

Run `yarn workspace @blipit/engine test --maxWorkers=1 --no-file-parallelism src/referee src/physics/pitchFlight3d.test.ts src/steps/physicalFielding.test.ts`. The [close-play fixtures](../packages/engine/src/referee/scenes.test.ts) put the throw in reach after 10 ms at first, second, third and home. A runner arriving at 5 ms or 10 ms is safe. A runner arriving at 15 ms is out, with no erroneous touch or run recorded. The same 15 ms fixture stays safe in the plain comparison. Other checks cover a late receiver, leaving the bag before receipt, a removed force, a third-out force by tag, tag range and preparation, a fly caught before the ground, first contact at or after the bounce and a drop. The focused run passed 96 tests across four files.
