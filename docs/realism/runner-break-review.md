# Measured starts on the pitch

This experiment runs only in the broadcast tests. The live director does not use it. The successful standing stop alone would give away information before the pitch. Keep it out of the game until all comparable committed attempts share the same visible start.

## Reproduce

Use the CPU fixture from `startEngineGame(8)` with the transient measurements in `35ec6557d`, based on `0146c5334`. In `packages/broadcast`, run `yarn vitest run src/timeline/runnerBreak.test.ts --maxWorkers=1 --minWorkers=1`. The test carries the director from the first play through sequence 155 at realistic speed. It checks the preceding field, a fresh mid-appearance join, a short fast cut and missing or inconsistent measurements. These are sampled script positions and solved joints. They have not had a rendered video review.

## What changed in the experiment

In sequence 150 (pitch 143), H3 reaches the 3.4 m waiting position at 0.3166 s. The experiment fits a lateral step at 6.4802–8.2002 s, then waits at the recorded 5.5 m lead. Only the destination of that preparatory step is measured. The timing of the step is animation. At the pitcher's set (8.3576 s) the two presentations are **2.1022741193 m apart**. The signed break starts at 9.2191 s, 38.5 ms before the stretch animation and 1.05847 s before release. The pitcher, release, camera cuts and calls are unchanged.

Measured positions end at 10.673966 s. The picture's existing contact cue is 10.673618 s. The experiment carries terminal velocity into a fitted deceleration and preserves the original touch at tick 90 (12.473618 s) and another 0.18 s of hip travel. The approach after contact is interpolated animation. The recording fixes the landing time.

The maximum speed of the hips sampled at 100 Hz was 11.0203 m/s. Maximum loss of root speed divided by 0.2 s was 9.4548 m/s², down from 19.4122. The solved shoe landed at 64 mm and stayed within 5 mm of that point over the next second. The test checks the cue list, shots, reveal time, duration and every other actor.

## Why the result stays test-only

| Sequence  | Recorded action                                                                                    | Difference at set |
| --------- | -------------------------------------------------------------------------------------------------- | ----------------- |
| 56 / 57   | A5 goes from first through second to third on a loose throw. Only 57 owns the break.               | 0 m               |
| 150       | H3 goes from first to second on contact. H4 is out at first.                                       | 2.1022741193 m    |
| 153       | H3 commits from second and the pitch goes foul. The break is projected and there is no live track. | 0 m               |
| 154 / 155 | H3 goes from second to third on a ball and slides. Only 155 owns the break.                        | 0 m               |

The 0 m entries retain their existing presentation in full. The camera may hide a lead in one angle, but a spectator can watch the bases. If only 150 changed, the lead itself would distinguish a supported hit in play from the foul and steal cases. The test checks that adding the measurements to the **live** script still changes no actor, shot, cue, reveal time or duration in these examples.

## Conditions for integration

- Decide whether to show a lead and break using only the pre-pitch commitment, runner identity, observed timing and available stance. Avoid choosing it from a later outcome, presence of a fielding track, slide or destination. Compare identical commitments across contact, foul, take and miss.
- Give each split pitch and steal one visible launch and one call. Keep release-relative times even when the staged second delivery uses a different crossing clock. For a slide, join the original takeoff position, speed, heading and tag. For a loose ball, preserve all intervening touches.
- On a dead foul, continue until the play is known, then slow and return. Carry the visible position into the following assembly when the existing shot is too short. Do not race back across the diamond, snap to a prior stance or extend a pitch to fit.
- Keep the same pre-contact policy on short cuts. If the necessary input is missing or unsafe, fall back uniformly across comparable starts. Clear transient motion at a new session, skip or restored plate appearance. Replays must reuse the same script. Verify normal-speed footage, cuts, seated views and repeated attempts before enabling.
