---
title: "One physics world: the real swing"
created: 2026-12-30
updated: 2027-01-01
status: in progress, both first corner films rejected
---

# The real swing

Story 18.68, after the pitcher's [real throw](the-throw.md). The owner on 2026-12-30: "And the batter being legit and really hitting? Is that still fake?", then "And how tight they are holding the bat etc" and "And if they remove hand midswing etc".

## Scope and status

**January 1.** [#860 merged into `next`](https://github.com/gumlark/blipit-legends/commit/be07b88b8297741993461531fb22958e5195d7f4) with engine 34, anatomy 1 and save format 2. [#1000 also landed on `next`](https://github.com/gumlark/blipit-legends/commit/b0cdc35cf70d829bf84eaccd260ad8762bcd7394). Keep the lead runner's left knee on the hook slide and the first baseman's support as he rises open in the [body follow-up](solid-players-follow-up.md). The owner requested parallel work on both follow-ups. Complete both stages of [18.68](../epics.md#story-1868-batters-swing-with-their-own-strength) in [#880](https://github.com/gumlark/blipit-legends/pull/880) targeting `next`. The game, including batting practice, must use the hitter's body to produce the swing that meets or misses the pitch. The engine decides the play. The picture must show that play.

**Order and review.** [#946](https://github.com/gumlark/blipit-legends/pull/946) can develop alongside #1000 and #880. Final calibration, reserved validation and merge require the full gameplay swing on `next` and owner clearance. Supply its owner with the final engine version, body data revision, inputs and measured distributions. [27.21](../epics.md#story-2721-swipe-left-or-right-to-aim) follows the gameplay-complete story in a separate PR with new measurements. Keep 27.22 and 27.36 separate.

### Carrying the stance into the measured swing

Keep the [middle practice swing](https://github.com/user-attachments/assets/ff9793c2-67cb-4eeb-a78d-9efaa3b89761) from [the original drill](https://github.com/gumlark/blipit-legends/commit/116bcff38fc3b5ea119d1f234440a7e96c1561ce) as the reference. The owner liked this swing. The two corner swings still need their own films and decisions.

In the #880 draft, replay the same right-handed 183 cm, 85 kg middle fastball from `swingDrill.integration.test.ts`. Keep the pitch, swing decision, body, clock, bat and launch fixed. Change only the batter's style on each segment. Styles 1/16, 2/16 and 3/16 give a wide crouch, an open front foot and a tall hand set. Compare the height of the hands and hips, how the lead foot comes down, and whether the upper hand releases. The shared stroke begins 80 ms before the scheduled cut. The clock on the practice replay can run at a different rate from the motion during the stride.

The stance affects how the player moves into and out of the stroke. This comparison cannot establish different power or exit velocity for different styles. Keep the original corner support, grip, contact and full-body checks.

For the later #946 review, retain build `16c9107b7`, seed 233, turn 9, pitch 207, event 1225. A throw home preceded the relay. Control at tick 532 and arrival at third at 547 leave 300 ms to examine for coverage and legal tag reach. Check the scoring of the advance separately. That record lacks the spatial track and does not establish a missed tag. Keep it separate from the paired collision in `233-83.json`.

### Integrating the shared physics step

This is the integration plan for #880. The current replay cannot prove continuous body contact. In `referee/play.ts`, the engine sends upright players to `physics/src/jostle.ts` for a short solve, records a push and schedules recovery. In the picture, `scene3d/src/physics/bodyFall.ts` creates another world and `timeline/knockedDown.ts` blends into a get-up. A hand or foot placed by that blend gives no evidence of the force supporting the player.

1. Start with the runner and third baseman in `233-83.json`. H4 and A8 fall on tick 159 and have an upright deadline of 269. A8 touches third at 300 and home at 478. The recorded horizontal separation grows to 1.37 m at 190 and drops to 0.30 m by 260, before the deadline. The original engine at `5e7c5bfb6` still steered a downed runner sideways. The current engine waits until the runner is up. Preserve the old path in replay and check the return to running at 269 separately. These five-tick samples contain no normal force or joint history.
2. At the start of the approach, bind stable body, gear and park IDs to the shared world. Drive motor targets from stance, grip and stride on the engine clock. Keep the same bodies, joints and contact history through the next action. Use metres, kilograms, seconds and radians. Each pair contributes its impulse once. Capture support points and contact direction, velocities and joint transforms through the collision, slide, first push and plant. Compare the reciprocal falls on pitch 283 of game 188 separately.
3. For batting, keep the ball, two hands and bat through contact. Today `physics/src/strike.ts` returns the ball's corrected velocity and spin and frees its world. The picture continues the planned stroke. Carry the equal and opposite response through the bat and its grip constraints instead. Preserve mass and inertia, centre-of-mass velocity and spin including roll. Account for the existing rebound correction on both bodies or keep it confined to legacy play. The local tangent face identifies contact on the tapered bat and cannot replace its full shape after impact.
4. Have the baseball engine consume those observations in tick and substep order. Keep control, transfer, release, loss, touch, tag, visible evidence for the umpire and scoring distinct. The shared solver knows no baseball rules. Keep rules, intent and random draws out of rendering. A recording supplies poses and contacts for interpolation and seeking. Playback must never step another world to decide a result.
5. Before activation, compare the same build watched, skipped, recorded and unrecorded, advanced in chunks and saved and resumed in motion. Require equal ordered facts, decisions, scores, clock, next state and random streams. Persist or deterministically reconstruct everything governing the next step, including contacts, pending actions and body velocities. Verify legacy saves and recordings separately. Pin input and code revisions and report the first difference across builds. Recheck engine version and save migration requirements before adoption. Use the [matched relay controls](https://github.com/gumlark/blipit-legends/blob/2c54b6e9d4584d48ec18c5b508f32ffed46619cf/docs/closer-to-the-majors.md#what-a-throw-to-third-could-change) as diagnostics only.

#### First isolated stepper check

Use the last pre-impact sample of `233-83`, tick 155. Estimate velocity from tick 150 over 0.10 s. Convert the saved centimetres once. Neither player has a physical override, so use the default `trunkOf()` as a controlled input.

| Actor | Ground position x, z (m) | Velocity x, z (m/s) |
| ----- | ------------------------ | ------------------- |
| H4    | −19.36, −20.09           | 3.0, 2.4            |
| A8    | −18.49, −20.30           | −6.1, 6.1           |

- Build one Rapier world with the upright geometry from `jostle.ts`. Each 84 kg body moves in x and z with rotation locked, a 0.155 m solid radius, zero restitution and friction 0.3. Drive the 0.045 m soft layer with the existing compression-only spring before each substep. Its force is separate from the solver's normal impulse.
- Register the two stable IDs and their core colliders in index order with `createWorldStepper`. Use 20 substeps of 1 ms per 50 Hz tick. Repeated `read()` calls at step zero must not advance time or create a contact. Over ten ticks compare each `advance()` against an independently stepped control using the same initial conditions and host forces. Record the clock, body positions, orientations, linear and angular velocities, pair IDs, separation and impulse. Count one interaction for reciprocal observations.
- At unchanged incoming velocity the soft envelopes meet after about 51.7 ms and the cores after 61.6 ms. The latter extrapolation ignores compression. Distinguish first compression, first solver contact and first positive impulse. Check momentum, separation and no repeated shove. A parallel run with the runner displaced one metre farther across the path must stay clear.
- Check chunking and snapshot restore with persistent contacts and both actors registered again. A second read, recording or seeking must not step physics. Never require the old exact fall tick from rounded positions and estimated velocities. This first horizontal control cannot validate ground support or standing up. Require a separate articulated run with the dirt, bag and equipment before adopting recovery.

**Result on [Core #40](https://github.com/gumlark/blipit-core/pull/40) at [bce506c](https://github.com/gumlark/blipit-core/commit/bce506cbe8c1dc2d1bb018b5efaee63674d65d86).** The standalone check used Legends `91b79dde3` with fixture SHA-256 prefix `7220783f21c3`, vendored Rapier module `eedfd1fb91be`, `jostle.ts` `d55f124fda0e` and Core `world.js` `a0ac0714bb3f`. Bind host constraints by body and part IDs. The restored registry orders A8 before H4 even though the host registered H4 first.

The spring first acted in step 53. The core pair began in step 63, the only step with positive normal impulse, and ended in step 86. `touching` was null at every sampled step end. The solver can prevent overlap during a step. The episode length does not measure time under load. Keep the contact time within the step separately. Neither a lingering pair nor the absence of overlap alone establishes grip, support or a tag. Peak linear momentum drift was 0.000283 kg·m/s. The one-metre offset produced neither compression nor a core contact.

Both 200-step paths matched the independent Rapier body states exactly and ended with the positions and velocities from `jostle`. Restoring after step 63 (100 in the offset case) matched every subsequent body and contact frame, both uninterrupted and in chunks of 3, 7, 1 and the remaining steps. This checks in-memory restoration only. No new package pin, game run or save format was needed for this control.

#### Balance before recovery

**Both players fell even when they missed each other.** The isolated test on Legends `4e68fe316` and [Core #40 at `c9b2f2a32`](https://github.com/gumlark/blipit-core/commit/c9b2f2a324df38becf4caa9d932f011a563835bd) took the same approach through tick 320. A single clock advanced 22 dynamic links, the dirt and third base in 3,300 steps of 1 ms. The game and its saves are unchanged. Keep three observations separate.

- The old replay records the falls and the later touch at tick 300. [The replay correction](https://github.com/user-attachments/assets/a7c2a722-8dbe-44f3-925f-cbce81f41f9a) combines [#1037](https://github.com/gumlark/blipit-legends/pull/1037) at `d0f694ce7` with [#1035](https://github.com/gumlark/blipit-legends/pull/1035) at `4eac5ae09`. The close view at 18.43 s shows the shoe at third. The old sideways reversal and upper-body overlap are still visible.
- The physical reconstruction estimates the starting links from poses at ticks 154 and 155. At the recorded spacing the first opposing impulse arrives on step 33. The controllers detect it on 34. The runner's shoe proxy hits the edge of third during the tumble on step 108. That contact cannot establish a legal touch in the old recording. With the runner displaced one metre along z, neither player touches the other, braces or gets up. Both still fall.
- Contact reports need a geometric check. A reported 56.5 mm pelvis overlap had inconsistent witness points. On the original controlled pair, the revised collector flags 12 unreliable readings against the dirt. Body states and loaded contacts match the earlier run. Keep the impulse even if the step ends with no verified overlap.

**Moving start.** Both sides of each joint agreed on position within 1.8 µm, but the runner's right shoulder had a relative point speed of 1.281 m/s. Keep the angular rates allowed by each joint, propagate the shared point velocity down the limbs and correct whole-body velocity and spin to preserve momentum. Rotation about each individual limb's long axis is unknown. Its initial estimate was zero. The maximum remaining mismatch was 0.0000092 m/s, with changes below 0.000005 N·s in linear momentum and 0.000002 N·m·s in angular momentum about each player's center.

The third baseman (H4) started with his shoes 18 and 48 mm above the ground. The runner (A8) started with his left shoe sliding at 1.69 m/s and descending at 0.025 m/s. No foot was pinned. The first normal impulse on that shoe dropped from 0.731 to 0.087 N·s. After subtracting gravity, the sum of the magnitudes of individual link momentum changes went from 0.994 to 0.411 N·s for H4 and 13.429 to 2.129 N·s for A8. This includes motor and surface effects. With the correction the first brace efforts occurred at steps 92 and 150 for A8 and H4. At both spacings a restart reproduced all 3,300 steps and each later 60-step check exactly, including the controller state.

**Standing from rest.** To isolate balance, put the players eight metres apart on dirt, clear of the bag. Start the neutral pose with zero linear and angular velocity. Give each foot its own ankle joint and take its mass from the lower leg. Keep the 84 kg total. Move the joints only with bounded internal motors. For each lean, rotate above the ankles at initialization and keep the shoes and the controller reference fixed.

The original capsule ended beneath the ankle, leaving H4's center of mass 11.5 mm behind the back of the support area and A8's 12.4 mm behind. The offline swing model places heel pads 45 mm back. The lowest heel vertices on the posed shoes reach 32.65 and 35.21 mm back. Sample the lowest vertex in each inner and outer heel and forefoot region on both feet. Put a 20 mm radius pad tangent to each of the 16 points. The greatest initial discrepancy was 0.0021 mm. Switch only collision masks between those pads and the original capsules to keep mass, center and inertia identical. The two neutral starting margins become +22.0 and +23.7 mm. This verifies the initial pose only.

**Why the players tipped.** Even after combining posture and pressure before limiting the ankle command, the spring pulling the ankle toward neutral canceled the pressure correction. Track the command at the start of each step and the observed impulses at its end. For each foot, form the convex hull of points carrying positive upward normal impulse. Weight the two regions by their observed shares of the load. The achieved center of pressure is the impulse-weighted mean. Compare it with the projection of the command onto that region.

- At 100 ms H4's right ankle requested −19.34 N·m around the lateral axis. Posture added +19.42 N·m, leaving +0.09 N·m before and after the force limit. Ground normals about the ankle gave −1.65 N·m in the same frame. That last quantity excludes friction, joint reactions and inertia. The pressure center led the body center by 13.1 mm while the body was moving backward at 16.4 mm/s.
- At 500 ms, limiting pressure first and then adding posture gave A8 a requested forward coordinate of −178.69 mm, a feasible value of −5.58 mm and an actual value of +18.67 mm. Combining both commands before limiting them gave +10.39, +10.39 and +10.40 mm. Coordinates are relative to the initial stance origin. Both feet still carried weight when the players began to lose balance. At 1 s H4 moved at −18.3 mm/s laterally and −16.4 mm/s forward. At 1.75 s A8 moved at +29.2 and −0.6 mm/s. The projected point, center of mass plus horizontal velocity times the square root of height divided by gravity, stayed outside even the full support region for at least 50 ms starting at 1.032 s for H4 and 1.899 s for A8. This is a balance diagnostic. It cannot prove a step would have prevented the fall.
- Fading both ankle springs under load caused sideways roll. Fade only the pitch spring with measured foot load, keep roll stiffness and damping, compensate for the pressure shift already supplied by the two feet, then use internal hip and knee moments to redistribute weight. Keep the same geometry, strength and speed limits. Compare solver iterations separately.

| Neutral stand for 3.3 s                                                              |           H4 |           A8 |
| ------------------------------------------------------------------------------------ | -----------: | -----------: |
| Combined command alone, 12 iterations, final body center margin over loaded contacts |      −5.2 mm |      +8.1 mm |
| Revised leg control, 4 iterations, horizontal drift                                  |       297 mm |        69 mm |
| Same control, 12 iterations, horizontal drift                                        |       6.3 mm |       6.9 mm |
| Same 12 iterations, final horizontal speed                                           |     3.2 mm/s |     5.1 mm/s |
| Final projected margin at the measured left and right shares                         |     +19.5 mm |     +22.0 mm |
| Final requested and measured share on the left                                       | 38.8%, 41.6% | 37.6%, 41.8% |

Both players remained upright in the revised 12-iteration check. The iteration count comes from [the existing fall solver](../../../packages/scene3d/src/physics/bodyFall.ts). At each step the test used a 1 ms clock and one internal solver pass per iteration. Peak horizontal pad drift was 6.0 and 3.9 mm. Peak pad penetration reached 7.53 mm. Restoring the midpoint reproduced all 1,650 remaining frames and controller states. A separate pressure audit reproduced the full trace digest `b8b7533cf994`. Only internal motors drive the body. No external lift, recorded root path or trained controller assists it.

**Ten seconds from rest.** The first 3,300 steps matched the earlier digest. Restarting at five seconds reproduced the remaining 5,000 steps exactly. After the first 25 milliseconds both players loaded both feet continuously. Their centers of mass moved 8.6 and 7.3 mm horizontally between the first and last sample. Individual pads moved up to 15.6 and 10.5 mm from their starting positions.

| Final second, all 1,000 samples                    |         H4 |         A8 |
| -------------------------------------------------- | ---------: | ---------: |
| Upward impulse from both feet                      | 824.03 N·s | 824.06 N·s |
| Minimum projected margin at measured shares        |   +15.1 mm |   +16.8 mm |
| Peak horizontal speed                              |   4.3 mm/s |   5.1 mm/s |
| Deepest pad below the dirt                         |    6.67 mm |    6.93 mm |
| Minimum angle reserve to a model stop              |  0.119 rad |  0.118 rad |
| Minimum motor demand reserve at the observed speed |   18.1 N·m |   19.4 N·m |

Compute the signed gap from the sphere center minus its radius and the dirt height. All 16,000 distances agreed with the direct collider query within 0.37 µm. The penetration is real in this model. The heels carried about 88% of the load. A8’s left outer forefoot carried impulse on 532 steps but ended below the surface on 409. Keep the impact history separate from the final overlap.

The margins are relative to the model’s angle and motor limits. Hip and knee moments still use neutral lever origins. The solver receives symmetric force caps chosen from the pre-step direction. These checks cannot establish achieved directional torque or anatomical range throughout a step.

The instrumented ten-second run took 13.57 s locally, including 4.87 s for the controllers, 5.31 s for physics and contact collection, and 3.38 s for observation and hashing. The separate five-second restart took 6.47 s. This includes two actors in an offline diagnostic. Phone and skipped-game costs remain unknown.

**Leaning from the same footprint.** Rotate the body above the ankle axis before the first step. All 16 initial pad positions matched exactly. Positive margin here means the initial center projects inside the outline of all pad centers, including unloaded pads. All three 3.3 s checks reproduced the 1,650 steps after restart.

| Initial lean  | H4 margin | A8 margin | Result with the feet in place                    |
| ------------- | --------: | --------: | ------------------------------------------------ |
| Forward 4°    |  +70.0 mm |  +75.5 mm | Both settled over their feet                     |
| Backward 0.5° |  +14.3 mm |  +15.5 mm | Both settled over their feet                     |
| Backward 4°   |  −39.4 mm |  −42.4 mm | Chest first loaded the dirt at 1.359 and 1.407 s |

**A single backward step.** Keep the leg limits, solver and geometry fixed. Choose the foot from the observed loads once the projected balance point remains behind the heels. The half-degree control triggered no step. Its sampled motion, load history summaries and joint limits matched the original test.

At −4° both players selected the left foot at 35 ms. The right foot took their weight. The left foot spent 313 ms clear of the dirt. The controller reached its rearward target within 8 mm but could not stop the sideways motion.

| First attempt                                               |                   H4 |                      A8 |
| ----------------------------------------------------------- | -------------------: | ----------------------: |
| Peak clearance of lowest pad                                |              66.5 mm |                 72.2 mm |
| First upward impulse on the returning foot                  |               426 ms |                  429 ms |
| Shoe pitch at that impulse, toe down                        |                 2.8° |                    3.0° |
| Rearward displacement at start of braking                   |               217 mm |                  230 mm |
| Lateral speed at start of braking                           |            0.423 m/s |               0.425 m/s |
| Projected margin across all loaded pads at start of braking |               −34 mm |                  −75 mm |
| Left load requested and achieved at 500 ms                  |         98.7%, 69.7% |            95.4%, 59.7% |
| First other support on the dirt                             | Left shin at 1.598 s | Left forearm at 1.766 s |

By 650 ms the right foot had unloaded. Through the braking phase the left foot accumulated about 13 and 14 mm of slip and penetrated the dirt up to 16.7 and 17.1 mm. Slip integrates the tangential speed of the loaded material points, weighted by their normal impulse. At transfer, clearance, swing, first load and braking, each checkpoint reproduced the next 100 steps. Restoring from the midpoint reproduced all 1,650 remaining steps. This verifies repeatability of the failed step.

**Changing only the lateral target.** At clearance, project the moving center sideways over the supporting foot for 0.30 s. Limit the new target to a reachable two-leg stance. Keep the same rearward target, motors and solver. At the start of braking the left feet were 151 and 143 mm farther out than at rest. The projected balance point was 3 and 10 mm inside the full loaded area but still 13 and 24 mm outside what the measured load split allowed.

| Time   | H4 left load, requested → measured | A8 left load, requested → measured |
| ------ | ---------------------------------: | ---------------------------------: |
| 500 ms |                         100% → 49% |                         100% → 46% |
| 750 ms |                        43% → 99.7% |                        43% → 99.9% |

The sideways motion reversed by one second. The players were still moving backward at 0.267 and 0.208 m/s. Right foot slip accumulated to 186 and 179 mm through braking. The chests loaded the ground at 1.938 and 2.065 s. The same checkpoint checks passed. Both attempts ended in a fall.

**Pressure and sliding are different measurements.** Repeat the lateral test with an observer that uses the velocity of the shoe material at each contact. The full state and controller digest matched. In the braking phase 88% and 89% of the right shoe slip occurred below 10% of body weight. These lightly loaded contacts accounted for just 6.2% and 5.2% of the right foot's upward impulse.

From 500 to 750 ms, on steps with at least 10% of body weight on the right foot, its pressure center traveled 37.8 and 43.7 mm between consecutive loaded samples. Material slip totaled 2.4 and 2.0 mm. Pressure can move between pads even when the foot hardly slides. With lighter load the material slipped 46.4 and 35.6 mm. Its net motion was toward the left foot and backward. The speed integral counts travel in both directions. Exclude intervals without a positive impulse from the slip measurement.

**Reject the measured braking trial.** Keep lateral and rear placement, gravity, friction, mass, strength and solver settings fixed. After the landing, use the observed loads, speed and projected balance to decide when to settle. Aim both legs at their measured landing positions relative to the moving pelvis. Adjust the requested load split by the error in the filtered split. No foot is fixed to the dirt. The first 455 frames matched the lateral test, including both landings. All 12 phase and contact restarts and the midpoint restart matched.

| During braking                                     |                      H4 |                      A8 |
| -------------------------------------------------- | ----------------------: | ----------------------: |
| Right foot slip from 500 to 750 ms, previous → new |           48.8 → 7.5 mm |           37.6 → 2.9 mm |
| Left load at 500 ms, requested → measured          |              100% → 48% |              100% → 45% |
| Left load at 750 ms, requested → measured          |              100% → 92% |              100% → 80% |
| Projected margin across all loaded pads at 750 ms  |                 −105 mm |                 −103 mm |
| Backward speed at 750 ms                           |               0.375 m/s |               0.354 m/s |
| First contact elsewhere on the body                | Left forearm at 1.608 s | Left forearm at 1.650 s |

**The feet slipped less early on, but both players fell sooner.** At 500 ms the projected balance point was inside the full loaded region by 6 and 10 mm. The legs could not transfer enough weight to use that region in time. By one second the point was about 29 cm beyond all loaded pads for each player. Redistributing the same load across those pads could no longer put pressure at that point. This is a simplified balance estimate. A different landing, coordinated upper-body movement or another support step could change the result. The test cannot establish that a second step is necessary.

Require a controlled landing and sustained balance before testing alternating strides at approach speed. Repeat the approach without contact before attributing a fall to the collision. This remains an isolated trial. It establishes neither a working get-up nor a legal call.

### Parallel work before gameplay adoption

Work from the same engine 34 revision. Each part must be testable from a saved play. Keep scoring and decisions independent of presentation, including when no scene exists.

- The receiving and throwing work follows the ball into the glove, through the transfer and on to its destination. Keep failed catches and off-line throws in the sample. Include pitchers in the field and catchers throwing from a crouch.
- The running work follows each runner's own foot or hand to the bag. Show which contacts support the body through the slide and recovery, including the leg behind the runner. Preserve #946's separate decisions about when to advance.
- The collision work follows runner and fielder contacts with one another and the park. Match impact, possession, loss of support, missed touches and recovery to the same clock. Check interference and obstruction against what the umpire could see.
- The batting work prepares the same input and comparison tests for a game and practice. Compare identical inputs from watched and skipped play, resume and replay. Keep the live swing unchanged during the trial.
- The swing integrator owns the shared rig, offline trials, film, public interfaces, engine revision and live adoption. Recheck the latest revision on `next` and coordinate with #946 before changing it. Run the joint checks again after the separate renderer sync.

Record time relative to the same named event, joint positions in metres, the actual support point and its normal force where available. Distinguish joint markers from ground contact. Keep the raw play and its clock intact when inspecting the rendered rig.

### Stage 1. Validate the physical swing against the current game

The owner rejected both first corner movies because the torso folds unnaturally. Preserve the approved middle, the recorded fallback and the four review fixes. Compare the solver, exported poses and final mesh using #860's versioned anatomical measurements. Distinguish active muscle torque from impact bracing and surface motion. Keep the existing game result fixed during this trial. Verify the same ordered pitches, contacts, scores and replay with the display on, off and its optional data unavailable.

### January 1 corner replay

Both attempts at reducing the torso bend failed. With the same 186 cm, 95 kg right-handed hitter and a grip setting of 550 N per hand, two rounds reduced the total cost while moving the sweet spot farther from its fixed target. In the high control the late rear-foot penalty accounted for about 97% of the cost. Improving that number alone can hide a worse hit.

| Pitch               | Sweet spot error at zero | Waist tilt at zero | Further evidence                                  |
| ------------------- | ------------------------ | ------------------ | ------------------------------------------------- |
| High inside, 42/190 | 22.64 → 75.28 mm         | 41.93° → 48.80°    | The lead side lost its load at zero.              |
| Low outside, 58/69  | 21.00 → 87.84 mm         | 47.45° → 48.95°    | Peak lead forefoot travel rose from 86 to 231 mm. |

Zero is the planned time of contact. Error is the three-dimensional distance to a fixed target. Forefoot travel is the largest horizontal displacement from the marker at −100 ms through +100 ms. These four saved plans compare the physics solver before export. They supply no collision verdict, game outcome or film approval. Preserve the two controls, the joint limits and the unaltered target. Check the difference between the solved middle pose and the path that receives the offset before adjusting the next fit.

### Evidence at handoff

- At `8c4c0547a`, the table contains middle, high, low, inside and outside. Each has 36 poses at 60 Hz. The owner approved the middle follow-through. Neither corner has that approval.
- The recorded swing on master (`be4da6462`) is the control. Keep it when the table is unavailable. The learned part starts 320 ms before contact, hands over in 80 ms and blends back over the last 200 ms. Only a full swing with engine impact data can use it. Mirror it for left-handed hitters. Keep bunts, checks, Classic and radio unchanged.
- The previous trial reported a high-inside miss of a few millimeters with a posed start, and a low-outside miss near 14 cm with fingers. A reachable still pose does not establish a moving hit. The original reference rows, joint chain, fitted plans and exact corner commands are absent from the branch. Label reconstructed inputs and keep each target fixed across comparisons.
- The earlier account also mentions 21 cm from hands to engine bat and “14 hits against 3” while describing misses. It gives no seeds, count of opportunities, aggregation or definition of a miss. Keep these as unverified observations. Separate the uncorrected grip error, the solved hands and the visible barrel after correction.
- Four resolved review threads cover shoulder, spine and foot continuity, loading only with the 3D picture, the front toe (`toes_l`) and both grips turning with the bat. Keep those fixes and the full off-center swing. The old scripted broadcast cases do not demonstrate contact with an engine bat.

### Stage 1 acceptance and remaining tasks

- [ ] **AC1. Establish the control.** Check the five swings and fallback against the same engine plays on both sides. Log seed, pitch, batter, frame clock and denominator. Separate a real engine miss from a drawn miss on a recorded contact.
- [ ] **AC2. Reach both corners.** Rebuild the recorded reference and joint chain. Compare the still pose, moving joined hands and moving fingers at each unchanged target in meters (+x toward pitcher, +y up, +z away). Test the Python fit, replay and bake. Compare the replayed barrel at contact with the trained result before any 3D correction.
- [ ] **AC3. Check the drawing.** Add integration coverage using actual engine contact and keep isolated calculations in unit tests. Measure each grip against the handle, barrel surface to ball, planted foot travel, rear toe height and changes across handover, through contact and recovery. Check both sides and protect the approved middle.
- [ ] **AC4. Stop for owner review.** Film high inside and low outside beside the matching `next` baseline and keep the earlier master comparison using the same engine event, hitter, camera, clock and playback rate for each pair. Inspect the frames, report remaining differences and provide both clips. Wait for an explicit yes to both before training the full set.
- [ ] **AC5. After approval only.** Learn and bake roughly 27 swings, then repeat the matched measurements, game footage and review. Report file size, timing and outliers. Hold the draft for any visible regression, missing verification or open review. Finish stage 2 and run affected checks before requesting merge.

### Stage 2. Make the body determine the hit in #880

Start gameplay adoption only after the owner approves both revised corner comparisons. Approval to train allows the next experiment. It cannot close the story. On a rejection, preserve the evidence, stop training and report the dependency for an owner decision.

- [ ] **AC6. Physical inputs.** Derive segment masses and inertias, lever arms, joint frames, motion limits and force-speed capacity from the shared body and roster. Link power and contact ratings to strength and precision. Vary timing, stance, leg drive, torso coupling, balance and two-hand grip. Check light, middle and heavy hitters of both hands and vary height independently. Test late, fooled, checked, defensive and full swings, deliberate misses, bunts and a top hand released after contact.
- [ ] **AC7. Engine adoption.** Train offline. Version the deterministic gameplay data and its units separately from optional 3D poses. Bound interpolation and test edges and out-of-range inputs. Both a played game and practice must pass the actual bat trajectory, orientation and velocity at the correct instant into the existing ball and bat physics. Derive contact, miss and exit from those inputs without extra luck or a cosmetic hit correction. Test identical pitches and controls with and without a renderer. Verify that a changed physical input can change the result. Keep the recorded picture fallback independent of gameplay.
- [ ] **AC8. Save and replay.** Confirm the next free engine version on integrated `next`, checking provisional versions with #946, document the change and retain supported old saves and recorded outcomes. With identical seeds, rosters and decisions compare ordered pitches, bat paths, impact ticks, ball launches, resulting plays, runner advances, scores and final state across watched, skipped, replay, save and resume. Check practice, Classic, radio and 3D. Compare modes within one engine revision. Measure intentional changes against the previous revision separately.
- [ ] **AC9. Evidence and review.** Freeze reference games and independent validation games before tuning. Compare mean and spread of bat speed by hitter, exit speed, hits, home runs and strikeouts with sourced baseball data, using the project balance limits and denominators. Check grip, both planted feet, head path, torso, reach and handoff to running against actual engine contacts and misses. Repeat owner review and matched phone checks on the combined build, including required data size, startup, input delay, per-play cost, skipped week time and steady frame pacing.
- [ ] **AC10. Verification.** Isolate calculations with typed mocks. Compare Python solver and baked samples with TypeScript, cover real contacts, misses, deterministic replay and old saves in integration, and exercise game and practice controls in browsers. Require independent game and code review, mobile evidence, CI and owner approval before readiness. Report missing hardware as unverified.

### Complete plays after contact in #880

Carry the [body and recovery checks in #1000](https://github.com/gumlark/blipit-legends/pull/1000) into the integrated game. Test the ball, every defender and each runner from the same recorded play. Start this work alongside #1000. Coordinate engine changes with #946 before allocating a version. Keep the two swing approvals and full training gate in place.

- [ ] **AC11. All nine defenders.** Exercise P, C, 1B, 2B, SS, 3B, LF, CF and RF as receivers and throwers. Follow what each can see, their last visible read, turn, route, plant, reachable glove pocket, give under impact, possession, transfer and release. Include the pitcher coming off the mound, covering first and fielding a comebacker, and the catcher blocking and throwing from a crouch to the pitcher and second. Test both throwing hands, body sizes, relays, barehand pickups, dives, jumps, fence catches and collisions. Measure arrival, release, flight and subsequent reception using footing, momentum and arm capacity.
- [ ] **AC12. Failures and scoring.** Pair clean plays with short hops, bad reads, bobbles, misses, hurried transfers, off-line throws and failed stretches. Show where possession was gained or lost, where the loose ball went and how the defense recovered. A throwing or fielding error, hit or extra advance must agree with the scorer's judgment of ordinary effort. Do not score every miss as an error. Verify the call, credit, scorebook, replay and commentary.
- [ ] **AC13. Every runner.** Track the batter out of the box and runners on first, second and third together. Check leads, jumps, steals, reads, tag-ups, pickoffs, rundowns, acceleration, rounded turns, hesitation, braking, reversal, return and running through first. Follow headfirst, feet-first and hook slides, dives back, overslides, tags, collisions and recovery. Check legal hand or shoe support on the bag, the touch order, force removals and scoring of the run. Show supporting limbs, surface clearance, weight shift and continuity through the next step.
- [ ] **AC14. Evidence.** Match watched, skipped, replay and resumed event order, calls, possession, throws, errors and runner states. No decision uses a camera, animation frame or hidden ball update. Keep Classic and Radio free of 3D pose work. For each visible correction inspect the normal game and synchronized rig at full speed and frame by frame. Document unresolved differences and include comparable real baseball footage and measured results in the owner review. Recheck phone frame pacing on close-ups with multiple players.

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

### Rejected first corner films

On December 31 the owner rejected both trial swings because the waist bend looked unnatural. Keep the five-swing table and the approved middle. The two experimental rows were loaded only for local comparison. Neither is cleared for the larger set.

The [trial commands](../../../scripts/physics/swing-trial/README.md) keep the pitch and clock fixed. The first low-outside start left the hips too far from the pitch. Changing the stance over the same feet and starting the pull about 8 ms earlier took the moving barrel error to 21 mm with fingers. The high-inside trial used the measured direction for the still pose and missed by 23 mm with fingers. Simulated speeds of 54.9 and 63.2 mph were below the engine's 68.4 and 71.8 mph. The engine still supplied the rendered contact.

The comparison used right-handed hitters, seed 58 event 69 and seed 42 event 190, with the same event, camera and game time across the recorded, five-swing and temporary two-corner variants. Across the 200 ms on either side of impact the maximum angle from vertical of the line from pelvis to head was 42°, 44° and 74° respectively for low outside. For high inside it was 37°, 31° and 35°. The head line alone misses the high-inside arch.

| Observation at the indicated game time        | Baked corner | Final game skeleton |
| --------------------------------------------- | -----------: | ------------------: |
| High inside, chest against pelvis at impact   |          42° |                 42° |
| High inside, chest against pelvis 50 ms later |          56° |                 56° |
| Low outside, chest from vertical at impact    |          63° |                 64° |
| Low outside, chest from vertical 100 ms later |          91° |                 87° |

Compare the 3D up axes, excluding twist around the same axis. The baked angles interpolate the two adjacent 60 Hz samples. Final angles use the game bones after blending and reach. The bend is visible in the rotations before skinning. The 100 ms row is already in the return to the recorded swing.

**January 1, same trials in MuJoCo.** Replayed the two saved 186 cm, 95 kg plans with 550 N per hand and the original target and clock. The high-inside chest was 41.9° from the pelvis at zero, matching the 42° in the export and game. The low-outside chest was 62.6° from vertical at zero and 90.8° at +100 ms. Those match the 63° and 91° baked poses within rounding. The excessive bend starts before export. Check what the mesh and return blend add separately.

| Trial       | Sweet spot error at zero | Tilt of chest relative to pelvis at zero | Largest tilt and time | Neck tilt relative to chest at zero | Largest absolute waist twist |
| ----------- | -----------------------: | ---------------------------------------: | --------------------: | ----------------------------------: | ---------------------------: |
| High inside |                  22.6 mm |                                    41.9° |       57.0° at +34 ms |                               31.9° |                        53.2° |
| Low outside |                  21.0 mm |                                    47.5° |       48.3° at −18 ms |                               49.5° |                        53.0° |

Sampled every 2 ms. Relative tilt compares the two up axes. Twist removes the shortest tilt. The decomposition into three hinge angles reproduced the solver coordinates to within a millionth of a degree. The sweet spot error measures distance from the scheduled target. It does not establish a ball collision. Test coupled trunk support, grip, foot loading and recovery in the solver before revisiting either corner. Keep the five-swing table unchanged pending the new comparisons.

From 100 ms before to 100 ms after impact the high-inside rear toe moved up to 5 mm from its starting point horizontally on master, 188 mm with five and 304 mm with the trial. The trial lost support under both feet in the simulation after contact. Low outside the peak head step across the 60 Hz clip was 80, 73 and 157 mm respectively. The low trial loses front-foot support and rolls farther over the plate through the finish. Contact is insufficient if the body cannot recover.

The owner received local quarter-speed comparisons with one clock for the MLB reference, actual game frame and skeleton from that frame. Game contact is frame 37 of 67. The MLB field views show left-handed batters from behind, against the front of the right-handed game hitter. [Masataka Yoshida](https://www.mlb.com/video/field-view-masataka-yoshida-s-home-run) at 4.07 s (±42 ms) braces the front leg and turns through the high pitch. [George Valera](https://www.mlb.com/video/field-view-george-valera-s-two-run-homer) at 2.70 s (±33 ms) lowers the rear knee and extends his arms through the low pitch. Neither camera measures their joint angles or loads. Only the offline model supplies the displayed foot loads. See the PR log for the other views.

Repeat both films with a side view, normal speed and slow motion after correcting the motion. Keep all three panels synchronized to contact. Check the full body on both sides and seek fresh owner approval for each corner before starting the full set.

### Integration order and shared body measurements

[Story 18.68](../epics.md#story-1868-batters-swing-with-their-own-strength) lists 18.37, 18.47 and 18.57 as prerequisites. The #860 integration supplies the [shared anatomical reference](../../../packages/league/src/teams/anatomy.json). Verify the remaining 18.47 work with #1000 and the pitching handoff in 18.57 before adopting gameplay changes. Continue the isolated picture trial on recorded engine contacts. Owner review of the picture cannot close the broader gameplay story.

At `b9bea5e50` the Rapier fall in #860 and the MuJoCo swing both start from the game skeleton. Both cite de Leva for segment masses. The fall uses rounded shares, divides the waist equally and groups the hands with the forearms and feet with the shins. The swing separates hands, feet and shoulder blades, assigns 40% of the waist to the pelvis and 60% to the chest, and takes the two blades' 4% from the chest. Its two corner trials used 186 cm and 95 kg. The fall's 84 kg reference and ±40° waist limits relative to the knockdown pose serve a different purpose from active muscle torques and per-axis limits in the swing.

Keep one versioned reference for segment fractions, landmark locations, units, neutral frames and axes. Derive each solver's groupings explicitly and check total mass, left/right symmetry and unit conversions across Python and TypeScript. Keep passive fall limits and active swing constraints separate. Changes to training geometry, mass distribution, ranges or bat targets require revalidation of the fitted poses before reuse.

First connect the offline hitter to anatomy version 1. Keep the 186 cm, 95 kg trial as a reproducible control. Map the swinging shoulders and 40/60 waist split explicitly, conserve the mass of both hands with and without fingers and check shared torque signs and speed limits. Verify the grouped masses against the game for light, medium and heavy builds. Compare the existing MuJoCo model before and after at neutral build. No retraining during this check.

For every follow-up with visible changes, inspect the approach, action and recovery on film, check the actual game rig and record defects and missing angles. Keep independent review and the two owner approvals separate. Repeat these checks on the integrated revision.

- [ ] Sample light, average and heavy hitters at different heights, both hands, with the same pitches and timing. Compare stance width, hip hinge, grip, ground support, head path, bat speed and the close-up soft tissue response.
- [ ] Replay the archived engine contacts at the exact recorded ticks. Re-run the seeds separately because changing how players move can change later plays. Check bat path, ball separation, leg clearance, outcome and deterministic replay in games and batting practice.
- [ ] Follow the swing into the first running steps. Check the planted foot, pelvis and handoff to gait, bat release, body clearance, acceleration and foot loads. Repeat the rendering cost and download checks.
- [ ] Keep 27.21 in a separate change after the swing dependency is met. Remeasure aiming against the accepted swing.

### Shared body proposal for 18.47, 18.57 and 18.68

The owner suggested giving a player who braces or falls the same kind of active resistance as the pitching arm. Start with measurements that have the same meaning. Keep these three controllers independent.

| Model                                                                                                                                            | What the code does now                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Pitch](../../../scripts/physics/throw-trial/throw.mjs)                                                                                          | Rapier moves a partial body. The hips and chest carry effective masses of 0.27 and 0.44 times body mass. Legs supply a bounded push and brace at the hips. The trunk has limits of 200, 320 and 280 N·m before the strength multiplier. The driving torque falls with shortening speed, with a 1.15 allowance while resisting. The wrist combines bend and sideways reach.                                                                            |
| [Swing body](../../../scripts/physics/swing-trial/body.py) and [control](../../../scripts/physics/swing-trial/swing.py)                          | MuJoCo models both feet, legs, hands and the bat. `MUSCLE` gives positive and negative torque capacity and fade rate. Strength scales with mass, stature and a strength factor. `RANGE` gives individual joint stops. `FIRM` supplies position and velocity gains. The controller adds bias and stance support, responds over 12 ms and allows up to 1.2 times the holding torque while resisting. Ground reactions come from the simulated contacts. |
| [Fall at #860](https://github.com/gumlark/blipit-legends/blob/b9bea5e509d314d07efa00fec9333042668b2847/packages/scene3d/src/physics/bodyFall.ts) | Rapier motors resist departure from the impact pose. Waist stiffness starts at 160 N·m/rad, with ±40° stops per axis. The holding share decays to 30% over 450 ms. Stiffness is a gain. It does not specify an athlete's maximum torque.                                                                                                                                                                                                              |

**Proposed first experiment for the owner of #860.** Compare the current fall with one that caps the resisting motor torque at a measured or explicitly estimated capacity per joint and direction. Scale capacity by the player's strength and lever length, reduce it with relative angular speed, and preserve the release of tension after impact. Apply equal and opposite joint torques. Bracing can push against the ground only via a supported foot. Keep the incoming engine impulse fixed and compare recovery, falls, joint excursions and energy after the blow. A separate picture effect may show soft tissue or muscle shape. Its displacement must never stand in for torque, ground force or muscle activation.

**Shared inputs.** Use a versioned, unit-labelled data file outside the runtime motion table. Include height, mass, limb lengths, segment fractions, centers of mass, inertias, joint axes, neutral orientations and directional capacity curves with provenance and uncertainty. Apply a player's build and strength once. Validate that a whole-body model sums to body mass, a partial model accounts for each included segment exactly once and mirrored limbs reflect the intended axes. Test Python and TypeScript against the same small input and expected grouped values. Keep each model's contact geometry, torque gains, fatigue or release schedule and limits relative to its own pose. Changing the reference requires a recorded version and replay of the old fixtures.

#### Small diagnostic before another fit

1. Replay each saved plan at its original 186 cm and 95 kg with fingers at 550 N, fixed ball and engine clock. Run a sensitivity check with the same strength factor at 75, 95 and 115 kg at fixed height, then vary height at fixed mass. These are test inputs, not proposed roster defaults. Keep every failed setup visible. Compare each size to its own recorded control.
2. Sample from load through recovery. At −100, 0, +50, +100, +150 and +200 ms record the physics pelvis and chest up axes from the body matrices, the waist marker, head, both foot sites, support averaged over 17 ms, hand slip and barrel error. Compare with the unrounded export at the same tick, the 60 Hz bake, the solved skeleton and visible mesh. At 0 and +100 ms also inspect the neighboring frames. Transform every position to the same frame and scale. Compare rotations using axes, so axial twist is distinct from tilt.
3. Hold the physical trajectory fixed. Compare the pose before and after engine reach, then before and after the return to the recorded motion. If the matrices already tip too far while the body loses support, investigate the controller and its objective. Check combined trunk bend and side tilt, pelvis orientation in space, ground support and recovery together. If the discrepancy first appears at export, blending or skinning, fix that conversion and replay the same plan before any learning. Never compensate by moving the ball or pinning an airborne leg.
4. Only after locating the error, compare a single controlled change against the same two plans. Require the original grip, contact and handover checks, no added foot slide or jump and a credible return to stance. Inspect both hands, all three builds and real-time plus slow-motion views. Do not use the passive fall's 40° as a batting threshold. The owner must review both revised films.

**Initial comparison, original size only.** At +50 ms high inside the baked relative angles combine about 36° backward bend and 46° side tilt. At +100 ms low outside the pelvis itself tilts 45° while the chest tilts another 46° relative to it. The resulting world tilt is about 91°. These observations justify testing the coupled motion. Direct solver-to-export parity and the other body sizes remain open.

### Phone performance gate for #860 and #880

Both PRs use [the mobile comparison](../mobile-performance.md#first-comparison) and the [physics test plan](test-plan.md). #860 should establish collision, fall and running costs before integration. #880 must establish swing costs separately. Repeat the combined case after 18.47 lands. Physical phone results are pending. Use only devices and test profiles the owner authorizes.

1. Record the exact master, #860 alone, #880 alone and combined revisions when available. Use a fixed public matchup and an identical play within each build, with matching workload, lighting, crowd, captions and 1× speed across builds. Start cool and unplugged. Note device, OS, browser, refresh, brightness, battery state, power saving and available temperature readings. Stop at a device warning.
2. Run Chromium, Firefox and WebKit correctness checks first. On real iPhone Safari, Pixel Chrome, budget Android Chrome and the plan's 4 GB Chromebook compare cold and warm starts. Test Auto and its actual tier, Auto at Medium then Low, Low from launch, Classic and radio. Use watched play and batting practice with light and heavy hitters on both sides. Include the first swing, contact through running, crowded cuts, collision and fall. Pause for 60 seconds, background and return, resume from offline, test fullscreen and picture in picture where available. Check for reloads and lost state.
3. Keep learning offline. Measure compressed table transfer, parse, pose preparation, first swing and memory once per load. Separate setup such as computing a reach once per impact or preparing a fall once per play from sampling, blending, solving, skinning and drawing each frame. Classic and radio must skip 3D assets and presentation work. Keep engine work and its timing identical across views.
4. Run two innings and equal elapsed intervals, then a full game only if stable. Compare 30, 60 and uncapped draws where supported. Record submitted frames, frame intervals and input-to-paint p50/p95/p99, tasks over 50 ms, stalls over 200 ms, GPU time if exposed, peak and retained memory, heat and battery drain. Mark missing counters unavailable. Aim for sustained 30 fps with stable pacing. Keep short local traces of regressions.
5. Verify camera, bat and ball visibility, timing, input deadlines, Bluetooth controls, keyboard focus, reduced motion, 200% text, audio, captions, outcomes and replay. Preserve every simulation tick. No silent quality reductions. Record the results by device, revision, mode and cold/warm run. A local trace or software browser is a proxy and cannot sign off physical phones.

#### Early Android check

Before physical review, use the installed Android Studio emulator in a dedicated local window with a disposable device and a synthetic game. Keep the existing device, snapshots, accounts and saves untouched. Record the emulator version, system image and API, resolution, actual renderer and acceleration, browser version and build SHA. A read-only check found emulator 37.3.10 and an Android 37.0 Google Play x86_64 image. Acceleration and browser availability still need verification.

- [ ] Cold-start the app, open 3D and watch the first swing, then repeat warm. Check touch timing in a game and in batting practice, contact into running, player collisions and a fall. Inspect grip, waist, feet, bat, ball and camera cuts.
- [ ] Rotate in both directions, pause and resume, background and return. Check that the same count, event and replay survive, controls remain usable and audio resumes without duplication. Check Classic and radio avoid the 3D download.
- [ ] Log visible faults and functional results separately. Host CPU, virtual graphics and emulated input cannot establish phone frame pacing, heat, battery or input latency. Keep real iPhone Safari and Android Chrome checks open.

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

## Limitations of the earlier trial

- Each swing is worked out ahead for one pitch and one hitter. Nothing reacts during it, except holding up.
- His shape is learned from today's recorded swing. The physics moves him; the recording only says where to aim.
- Joint limits are passed by up to 5 degrees at the wrists and forearms.
- The ball still comes off the bat by the engine's own physics.
