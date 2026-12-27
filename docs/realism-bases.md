# Close plays in the physical trial

The optional fifth argument to [tickPlay](../packages/engine/src/referee/play.ts) enables the extra timing checks. The usual path keeps its existing outcomes. Rapier handles bat contact in the trial. Base calls use arithmetic on the engine's player positions and ball path. They require no second physics world or additional random draw.

## When the runner and the throw arrive together

The normal engine advances in 20 ms ticks. At 8 m/s a runner covers 16 cm in one tick. Previously the runner could receive credit for a touch before the throw was considered, even when the ball arrived first during that tick.

[The timing calculation](../packages/engine/src/referee/timing.ts) snapshots player positions only for ticks that could contain a forward base touch or the first bounce of a batted ball. A runner's arrival fraction uses the distance still to go and the pace for this tick. For a successful reception, the code works back from the selected receiver through the straight segments of the ball path and finds when the ball entered and stayed within glove range and height. A receiver who was unavailable until the end of the tick gets no earlier credit.

For a [force play](https://www.mlb.com/glossary/rules/force-play), the fielder must have the ball and be in reach of the bag at the same instant. Securing the throw after stepping away cannot retire the runner at the bag. The fielder may also tag a forced runner. A force ends when the runner reaches the required base or a trailing runner is retired. An out requires the defense to get there **before** the runner. A tie within numerical tolerance leaves the runner safe. See the 2026 Official Baseball Rules [5.09(a)(10)](https://mktg.mlbstatic.com/mlb/official-information/2026-official-baseball-rules.pdf#page=55) and [5.09(b)(6)](https://mktg.mlbstatic.com/mlb/official-information/2026-official-baseball-rules.pdf#page=59).

A successful tag between bases counts as a force when the runner is still forced. This matters for scoring. [Rule 5.08(a)](https://mktg.mlbstatic.com/mlb/official-information/2026-official-baseball-rules.pdf#page=51) cancels a run on a third force out even if that runner crossed home earlier. The out keeps a null base location for a tag between bags.

## Tags and catches

The [tag definition](https://mktg.mlbstatic.com/mlb/official-information/2026-official-baseball-rules.pdf#page=170) requires secure possession and contact. In the trial, the existing standing glove reach of 1.05 m replaces a 1.25 m tag radius. The calculation sweeps the fielder and advancing runner up to the instant the runner reaches the bag and retains the existing four-tick tag preparation delay. A runner standing safely on the bag is protected.

The [catch definition](https://mktg.mlbstatic.com/mlb/official-information/2026-official-baseball-rules.pdf#page=160) requires the fielder to secure the ball in flight. A successful catch before the first bounce can now count even if the ball would have landed before the end of that tick. A catch at or after the bounce is a pickup. The existing drops and missed lunges give no possession and no airborne out. There is no extra error probability.

## What remains approximate

- The selected receiver still comes from the end-of-tick fielding model. Glove reach, foot reach, use of a 1.5 m reception radius on throws and tag preparation time are existing game approximations. Player centres represent the fielder and runner. Individual shoe, glove and sliding-hand poses, bag surfaces and collisions with other players are outside this calculation.
- The closer timing applies to advancing runners and the first bounce. Retreats, retouch appeals, separate runs competing with a third non-force out in one tick, fielder choice and event timestamps still use the existing tick model. Boundary awards keep their usual handling.
- [Plate calls](realism-pitch.md) preserve two values, the physical crossing and the human umpire's call. The plate umpire's miss rate and bias affect the latter. Setup also names base umpires, but the current model has no equivalent adjudication or reversal path at bases. This trial records the physical result there. It does not repurpose the plate miss rate as an estimate of tag or force errors.

## Verification

Run `yarn workspace @blipit/engine test --maxWorkers=1 --no-file-parallelism src/referee src/physics/pitchFlight3d.test.ts`. The [close-play fixtures](../packages/engine/src/referee/scenes.test.ts) put the throw in reach after 10 ms at first, second, third and home. A runner arriving at 5 ms or 10 ms is safe. A runner arriving at 15 ms is out, with no erroneous touch or run recorded. The same 15 ms fixture stays safe on the standard path. Other checks cover a late receiver, leaving the bag before receipt, a removed force, a third-out force by tag, tag range and preparation, a fly caught before the ground, first contact at or after the bounce and a drop. The focused run passed 73 tests across three files.
