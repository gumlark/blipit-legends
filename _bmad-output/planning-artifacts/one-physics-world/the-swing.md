---
title: "One physics world: the real swing"
created: 2026-12-30
updated: 2026-12-31
status: in progress, awaiting corner comparisons and owner approval
---

# The real swing

Story 18.68, after the pitcher's [real throw](the-throw.md). The owner on 2026-12-30: "And the batter being legit and really hitting? Is that still fake?", then "And how tight they are holding the bat etc" and "And if they remove hand midswing etc".

## Scope and status

**In progress on [#880](https://github.com/gumlark/blipit-legends/pull/880).** As a viewer, I want to see the batter drive a full swing through the actual pitch, with both hands on the handle and weight supported by the feet. This part of [18.68](../epics.md#story-1868-batters-swing-with-their-own-strength) changes the 3D picture only. The engine owns speed, path, contact and outcome. Using muscle forces to decide gameplay remains separate work.

### Evidence at handoff

- At `8c4c0547a`, the table contains middle, high, low, inside and outside. Each has 36 poses at 60 Hz. The owner approved the middle follow-through. Neither corner has that approval.
- The recorded swing on master (`be4da6462`) is the control. Keep it when the table is unavailable. The learned part starts 320 ms before contact, hands over in 80 ms and blends back over the last 200 ms. Only a full swing with engine impact data can use it. Mirror it for left-handed hitters. Keep bunts, checks, Classic and radio unchanged.
- The previous trial reported a high-inside miss of a few millimeters with a posed start, and a low-outside miss near 14 cm with fingers. A reachable still pose does not establish a moving hit. The original reference rows, joint chain, fitted plans and exact corner commands are absent from the branch. Label reconstructed inputs and keep each target fixed across comparisons.
- The earlier account also mentions 21 cm from hands to engine bat and “14 hits against 3” while describing misses. It gives no seeds, count of opportunities, aggregation or definition of a miss. Keep these as unverified observations. Separate the uncorrected grip error, the solved hands and the visible barrel after correction.
- Four resolved review threads cover shoulder, spine and foot continuity, loading only with the 3D picture, the front toe (`toes_l`) and both grips turning with the bat. Keep those fixes and the full off-center swing. The old scripted broadcast cases do not demonstrate contact with an engine bat.

### Acceptance and remaining tasks

- [ ] **AC1. Establish the control.** Check the five swings and fallback against the same engine plays on both sides. Log seed, pitch, batter, frame clock and denominator. Separate a real engine miss from a drawn miss on a recorded contact.
- [ ] **AC2. Reach both corners.** Rebuild the recorded reference and joint chain. Compare the still pose, moving joined hands and moving fingers at each unchanged target in meters (+x toward pitcher, +y up, +z away). Test the Python fit, replay and bake. Compare the replayed barrel at contact with the trained result before any 3D correction.
- [ ] **AC3. Check the drawing.** Add integration coverage using actual engine contact and keep isolated calculations in unit tests. Measure each grip against the handle, barrel surface to ball, planted foot travel, rear toe height and changes across handover, through contact and recovery. Check both sides and protect the approved middle.
- [ ] **AC4. Stop for owner review.** Film high inside and low outside beside master using the same engine event, hitter, camera, clock and playback rate for each pair. Inspect the frames, report remaining differences and provide both clips. Wait for an explicit yes to both before training the full set.
- [ ] **AC5. After approval only.** Learn and bake roughly 27 swings, then repeat the matched measurements, game footage and review. Report file size, timing and outliers. Hold the draft for any visible regression, missing verification or open review. Run affected checks before requesting merge.

### First reconstruction on master be4da6462

The [reference commands](../../../scripts/physics/swing-trial/README.md) describe the inputs. Two still poses reached their fixed targets within 1 mm. Low outside took a 12 cm shift of the pelvis toward the plate. A 14-round fit with the hands joined to the bat and a direct replay with fingers at 550 N per hand still fell short. At the target time, the barrel was 91 mm back, 25 mm high and 156 mm short of reaching out (182 mm overall). This was before finger tuning. It does not reproduce the earlier 14 cm exactly.

The pre-fix trainer reported the barrel from one physics step before the body state. For the joined fit that changed the depth reading by 28 mm. Restarting the same plan at tick 59 also changed the residuals. Refreshing position, velocity and bias forces at the end of each control tick made the reported barrel agree with the integrated one and the restarts at ticks 0, 59 and 119 agree with continuous replay. The reach problem remains.

For the drawing, I sampled up to 240 pitches per game in seeds 58, 42 and 11 using the default test teams, all right-handed hitters. There were 121 in-play contacts with an engine bat. At the launch instant, I solved the skeleton, transformed the grip offsets from each hand bone and measured the distance from the ball center to the bat axis, clipped to the wood. This estimates separation before the renderer checks for a bat hitting a leg. It does not count gameplay outs or misses.

| At contact                                     | Recorded | Five swings |
| ---------------------------------------------- | -------: | ----------: |
| Mean lower-grip error before engine correction |        — |      183 mm |
| Mean lower-grip error after solving the arms   |    <1 mm |       59 mm |
| Mean top-hand distance from the handle axis    |     1 mm |       31 mm |
| Bat axis more than 80 mm from ball center      |    1/121 |      21/121 |
| Bat axis more than 90 mm from ball center      |    0/121 |      15/121 |
| Bat axis more than 100 mm from ball center     |    0/121 |      12/121 |

The combined barrel and ball radii are about 70 mm. The three cutoffs show how the count changes. None identifies the original denominator or cutoff. On seed 58 event 69 the five-swing barrel axis missed the ball center by 253 mm even though the requested grip was on the engine bat. The arm solver cannot extend the wrists as far as the requested position. Check the rendered grip and barrel as well as the requested pose.

### Reach at the engine contact

The arm solver and the reach calculation now use the same shoulder blades. The batter anticipates the grip offset as the hips and chest move. This changes the drawing only. The measured bat still controls the hands through impact. Mirroring keeps the handover fraction. The original five learned motions are unchanged.

Replaying the same 121 right-handed contacts after this change gave a maximum lower-grip error of 6 mm, a maximum top-hand distance from the axis of 8 mm and 0/121 over 80 mm. I also changed both lineups to left-handed hitters and sampled 124 pitches each at seeds 58 and 42. Of those 43 contacts, 1/43 exceeded 80 mm with the recorded swing and 0/43 with the adjustment. The maximum lower-grip error with the adjustment was 3 mm. The raw learned grip was still 183 mm away on average for right-handers and 198 mm for left-handers.

These checks stop before the renderer. The rear toe center was as high as 83 mm against 29 mm in the recording at contact. Check foot travel, grip through the approach, the one-hand release in the low swing, leg clearance and follow-through on film. Keep the independent physics and owner review gates open.

## Earlier trial

The original trial measured strength, grip and balance. The results below predate the corner comparison. Strength alone did not produce the observed range of bat speeds. The smaller left-hander missed a high pitch and an outside one by 3 to 4 cm. The held-up swing was tried in simulation only.

- `bake.py` writes them to `packages/scene3d/src/motion/swings/data.json`, 60 poses a second. The file is kept with 3D's own files, so nobody who stays in Classic downloads it.
- Their shape was learned from today's recorded swing (Carnegie Mellon), so the same rule holds: not to be sold on its own.
- The learning now costs any lift of the back toe over the recorded swing's. On the drawn player its ball rises at most 8 cm off the ground to its middle (3 cm is standing), from 12 cm before; the recorded swing drags it at 3.
- A picture of a swinging batter takes about 80 millionths of a second to work out, from about 50.

## What was measured

| Pitch   | Right-hander, 186 cm, 95 kg | Left-hander, 178 cm, 80 kg |
| ------- | --------------------------- | -------------------------- |
| Middle  | 72 mph, 3 mm                | 66 mph, 1 mm               |
| High    | 71 mph, 3 mm                | 61 mph, 32 mm              |
| Low     | 71 mph, 4 mm                | 65 mph, 18 mm              |
| Inside  | 72 mph, 1 mm                | 66 mph, 2 mm               |
| Outside | 68 mph, 13 mm               | 62 mph, 41 mm              |

The distance is how near the middle of the barrel passes the middle of the moving ball. The bat and ball together are 70 mm across, so all of these are hits. Outside and high swings arrive 1 to 3 milliseconds off, which starting them that much earlier or later would take up.

**Strength.** Asked to swing as hard as he can, he reaches 83 mph with muscles 0.85 times as strong, 84 with 1.0 and 85 with 1.15. With muscles also as much quicker as they are stronger: 82 and 87. Real averages run from 62 to 81 mph, so the difference between hitters does not come from strength here. The muscles' limits and how fast they can shorten are estimates.

**One hand.** Letting go with the top hand just after the hit passes 12 mm from the ball at the same 72 mph.

**Cost.** A swing takes about 3 minutes to learn on 4 cores, so a set of 30 is about an hour and a half. It was not timed on the owner's PC.

## What the recorded control does

| Part                             | Today                                                                                      |
| -------------------------------- | ------------------------------------------------------------------------------------------ |
| The bat's shape, weight, balance | Real, and the ball comes off it by physics                                                 |
| How fast the bat is              | A number: 72 mph, more for a powerful hitter, and a small spread                           |
| Where the bat goes               | Worked out from where the hitter believes the ball comes, about a fixed point at the hands |
| The body                         | Plays a recorded swing, with the hands led to the bat                                      |
| The grip                         | None. The hands are drawn round the handle                                                 |

So the crack is real and the swing isn't.

## Original trial questions

- One right-handed and one left-handed batter, at pitches high, low, inside and outside, the new swing next to today's.
- Bat speeds and their spread, beside real ones with sources.
- What a tight and a loose grip change, and a finish with one hand beside one with both.
- Whether swings worked out ahead are enough when every pitch comes somewhere else and a swing can be held up.
- What it costs in time and in file size.

## How the trial swings

A batter of bones, joints, muscles, ten fingers and a bat, in MuJoCo (offline, in Python). Nothing is placed during the swing. Muscles give at most what real ones give and fade as a joint speeds up, the bat is held by the fingers alone, and the feet only press on the ground. Learning changes what the muscles aim for, never the body.

| Part                     | Where its numbers come from                                                                                                             |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| Body weights and lengths | De Leva 1996, the drawn player's own bones                                                                                              |
| Joint ranges             | AAOS tables                                                                                                                             |
| Trunk strength           | [Trunk strength of athletes](https://pmc.ncbi.nlm.nih.gov/articles/PMC6037821/table/T2). Other joints are estimates from strength tests |
| Grip                     | A professional's hand squeezes about 640 N ([213 pitchers](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC12214383/))                     |
| Bat                      | The game's own weight and balance                                                                                                       |

Each swing is for one pitch, one hitter and one strength. It takes about 3 minutes to learn on 4 cores.

## How it compares

|                               | This trial (middle pitch) | Measured hitters                                                                                                                                  |
| ----------------------------- | ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Bat speed at the ball         | 71 mph                    | 71.5 average, 62 to 81 ([Statcast](https://global.espn.com/mlb/story/_/id/40120458/mlb-statcast-bat-tracking-data-giancarlo-stanton-luis-arraez)) |
| Front foot, times body weight | 1.7                       | 1.59 ± 0.29 ([Orishimo 2024](https://scholars.mssm.edu/en/publications/lower-extremity-kinematic-and-kinetic-factors-associated-with-bat/))       |
| Hips, degrees a second        | 730                       | 714 (Welch 1995)                                                                                                                                  |
| Shoulders                     | 660                       | 937 (Welch), 857 (Escamilla 2009)                                                                                                                 |
| Front elbow                   | 860                       | 752 (Escamilla 2009)                                                                                                                              |
| Path tilt                     | 21 degrees                | 32 average, 20 to 50 ([MLB](https://www.mlb.com/glossary/statcast/swing-path-tilt))                                                               |

The energy adds up: muscles gave 740 J, joint friction and ends took 49, the feet and hands 83, and the body and bat gained 516 (354 in the bat). The push of the ground and weight over the swing equals the change in the body's and bat's momentum.

## The grip

The game's hands are drawn round the handle. Here only friction and finger strength hold it. The bat pulls on the hands with about 850 N (190 pounds) at the hit.

| Each hand squeezes         | What happens (middle pitch)       |
| -------------------------- | --------------------------------- |
| 150 N (34 lb)              | The bat slides out before the hit |
| 200 to 250 N (45 to 56 lb) | It flies out just after the hit   |
| 300 N and up (67 lb)       | Stays in both hands               |

A tighter grip changes what happens to the ball very little here: 69 to 72 mph from 200 N to 640 N, before the hands are corrected for slipping.

**Letting go with the top hand.** At or just after the hit it changes nothing about the hit, and the bat stays in the lower hand. Letting go before the hit, the lower hand can't keep it.

## Holding up

Every muscle works to stop the bat. Decided 100 ms before the ball, he stops it 30 degrees short of straight across. At 80 ms it goes through. That is what a real hitter's clock allows.

## What isn't real

- Each swing is worked out ahead for one pitch and one hitter. Nothing reacts during it, except holding up.
- His shape is learned from today's recorded swing. The physics moves him; the recording only says where to aim.
- Joint limits are passed by up to 5 degrees at the wrists and forearms.
- The ball still comes off the bat by the engine's own physics.
