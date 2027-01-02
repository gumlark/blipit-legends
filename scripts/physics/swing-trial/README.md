# Reproduce the two swing trials

## Anatomy and the control

The offline hitter reads anatomy version 1 from `packages/league/src/teams/anatomy.json`. The 186 cm, 95 kg neutral trial is the reference for the existing fits. Pass the roster values to `learn.py` as `--bulk` and `--softness`. Saved plans carry both values into replay, measurement and export. The aiming pass uses the same build when it removes the fingers from the chain. Default values preserve the neutral trial. The current fit files do not contain these additional measurements.

Mass moves from the waist to the upper arms and thighs using the game's formula. The hitter models the hand, forearm roll, toes and shoulder blades separately. Count all their masses exactly once. The powered torso puts 40% of the waist at the pelvis. The fall groups half there. The rear arm reverses the signs of the shoulder turn moments. Motion limits, controller gains, active speed response and the old fit's rounded inertias remain specific to the trial.

Run `python -m unittest discover -s scripts/physics/swing-trial` from the root. The integration checks build real MuJoCo models with and without fingers and compare them to the TypeScript model. They do not fit a swing, test the final mesh or approve training.

## Inputs

Use Node 24 with the repository dependencies and a separate Python 3.12 environment with MuJoCo, NumPy and SciPy. The reconstruction used 4.2.0, 2.6.0 and 1.18.1 respectively. Keep outputs outside the repository. Set `SWING_TRIAL_DIR` to a new scratch directory with empty `ref` and `chain` subdirectories. Limit BLAS to one thread per worker. The following examples use shell variables.

```sh
trial=scripts/physics/swing-trial
out="$SWING_TRIAL_DIR"
yarn tsx "$trial/reference.ts" "$out/ref/middle.json"
python "$trial/branches.py" "$out/ref/middle.json" "$out/chain/middle.pkl" 2
python -m unittest discover -s "$trial"
```

Use only the chain you just generated. A pickle file from someone else can run code when opened.

The original scratch inputs weren't committed. This reference samples the recorded right-handed swing at style 0.5 for a 186 cm hitter, every 8 ms from −400 through +280 ms. Its local middle target is (0.24, 0.72, 0.93) m. The five shipped samples, including the approved middle, stay as they were.

Use the engine's full-swing target in the batter's frame. Reflect x for a lefty. Multiply by the ratio of hitter height to 183 cm and subtract the physical reference returned by `learn.ball_at`. Pass that same difference in meters to both `posed.py` and `learn.py --shift`. The axes are toward the pitcher, up and away from the hitter.

The contact pose samples the reference at zero. To move from middle to the requested pose, the hitter rotates in world coordinates by the target rotation times the inverse middle rotation. An older fit retains its saved turn on replay. Hip speed in the objective uses the heading of the pelvis viewed from above, in line with `measure.py`. Leaning forward alone no longer counts toward the turn. These two changes affect new poses and fitting costs. They do not rewrite saved motion or the five swings in the game.

For the control, use `startEngineGame` with the default test lineup. Low outside is seed 58, event 69. High inside is seed 42, event 190. These are new reproducible cases. They cannot establish the pitch locations used for the earlier reports.

## Comparing a torso correction with the same pitch

Use `--posture` on an offline trial to add a cost for excessive tilt and twist. It accepts a JSON object with `waistDeg`, `neckDeg`, `twistDeg`, `chestDeg` and a positive `weight`. Record the chosen targets and the control swing for each comparison. These are experimental targets, not measured anatomical stops. Omit the argument for the original objective.

The first two angles compare adjacent up axes. They include forward and side bend together. The third measures absolute axial twist of the waist after removing tilt. The last measures chest inclination from world up. Each excess in radians contributes a residual multiplied by the weight on every 2 ms step. This lets the solver change its effort before and after contact while preserving the original contact time, target, grip and ground costs. Always replay the result to check what happened to reach, foot support and recovery. A lower cost alone does not qualify the motion for use.

## Check the solved torso before judging the picture

With `SWING_TRIAL_DIR` pointing to the reference rows and joint chain used to fit each trusted local plan, run the following command from the repository root. Use the paths to the two saved plans. Passing `--squeeze 550` replays the first filmed finger trials with 550 N per hand. Omit that option to use the grip saved with each plan.

```sh
python scripts/physics/swing-trial/torso_probe.py --squeeze 550 high.json low.json
```

Read one JSON object per line. Failed inputs are reported by filename and cause a failing exit. The samples use milliseconds relative to the scheduled target. No step searches for a closer approach or changes the target. `missMm` is the signed error of the sweet spot in the solver frame. It does not establish a ball collision. `distanceMm` is its magnitude. Use `--all` to keep every step, including the recovery.

The `support` object uses a fixed window from 100 ms before the scheduled target to 100 ms after it. Travel is the largest horizontal displacement of the ball of each foot from its position at the start of the window, in millimetres. The normal loads at zero are in body weights. They come from the last solver substep into that sample. `zeroLoadMs` sums intervals ending with zero measured load under both feet. These are force samples at the solver output cadence. Check them against the rendered shoe positions before drawing conclusions about sliding or lift.

The world tilt columns measure inclination from vertical. Waist and neck tilt compare the child’s up axis with its parent’s. The three signed joint angles follow the solver’s Y, X, Z order, checked against the joint coordinates by `maxHingeDisagreementDeg`. The axial twist column removes the shortest tilt, so it can differ from the first joint angle. `peakAbsMs` gives the time of each largest absolute value. Compare these samples to the export and the final posed mesh at the same times. A solver measurement alone cannot establish what the camera showed.

### Keep the starting reach and support

Add `--preserve-hit` to `resume_swing.py` with posture targets to check a proposed step before accepting it. At the scheduled time its sweet spot must be at least as close to the fixed target as in the starting plan. The front foot must still carry some load if it did before. None of the four posture excesses at that instant may increase. The total sampled time with both feet unloaded in the 200 ms window must also stay level or fall. For example, moving the sweet spot 75 mm off target when it started 23 mm away fails even if the overall cost falls. The fitter tries the other lower-cost steps when the cheapest fails. If none qualify it keeps the current plan. Check `planChanged` in the saved result.

This compares a candidate to a control that may itself be poor. It establishes neither actual ball contact nor a natural motion. Keep checking grip, direction, speed, foot travel, ground forces and the entire follow-through. Omit the option to reproduce the original unguarded comparison.

## Replaying an earlier start over the same feet

For a saved fit, shift the initial hips in metres and start the muscle pull sooner in seconds. The stance solve bends the legs to leave each foot where it started. A shift that moves a foot by more than 2 mm fails. The control targets ease into the earlier pull and back out before the finish. The pitch, contact time, grip force and muscle limits stay fixed in the comparison.

```sh
python "$trial/setup_swing.py" "$out/lo0.json" "$out/low-replay.json" \
  --hips 0.12341701827304719 -0.016992909772377093 0.13653713173935483 \
  --advance 0.007843878674638547 --squeeze 550
```

Those values belong to the reconstructed seed 58 event 69 trial. Its 14-round starting plan was learned before the simulation clock fix. Use the same starting plan to reproduce the numbers. A fresh fit can need a different shift and timing. With the same plan and fingers, the error at the fixed target went from (−90, +26, −156) to (−3, −20, −7) mm. Simulated speed was 54.9 mph and tilt was 23.6 degrees. The game uses the engine's measured bat speed and direction. Check the difference in replay before trusting a new pose.

The saved output contains the setup, plan and fresh simulation report. Learning, tuning, measuring, checking a swing and baking use the same pose and grip. Keep the original input alongside the output until review finishes.

Use `learn.py --start` to borrow just the muscle coefficients for a different lesson. To continue the **same pitch**, use `resume_swing.py`. It keeps the recorded setup, pull timing, contact target, grip, release, body and scoring weights. Only the posture objective changes. The default of zero rounds runs the original plan once without starting a worker pool. Compare its report against the input before trying a positive round count. This example uses experimental limits.

```sh
python "$trial/resume_swing.py" "$out/low-replay.json" "$out/low-control.json" \
  --posture '{"waistDeg":30,"neckDeg":25,"twistDeg":35,"chestDeg":45,"weight":2}'
```
