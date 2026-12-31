# Live cameras, manual replay and the step onto second in #622

## Repeat the review

At `a9249c0cb`, follow [the staging walkthrough](https://github.com/gumlark/blipit-legends/blob/feaaef15c/docs/qa-621.md). Use the original Lakewood visitors at Riverside, Watch, Day, Realistic and literal `37`. The test initializes the app seed (115), including weather, umpire crew, handedness and physical engine. Passing only the numeric engine seed changed the third pitch from a lineout to a double. Check the safe throws back to first at 27 and second at 43 before comparing.

From `packages/broadcast` run `yarn vitest run --maxWorkers=1 src/regressions/autoTracking.integration.test.ts src/timeline/secondBasePlant.integration.test.ts src/timeline/returnThrow.integration.test.ts src/timeline/pickoff.integration.test.ts`. The projection test builds individual live scripts with the Director. It starts a fresh CameraRig per script at zero, stepping at 1× in 1/60 s increments. Times below are seconds from contact, rounded to the nearest sampled frame. The numbered deliveries are the engine pitch counter. Throws over do not advance it.

## Baseline before the correction

The four columns measure how long the ball centre left the picture in each interval. The embedded canvases came from 390×844 and 1280×800 pages. The other two are fullscreen aspect checks.

| Action                                                                              | 390×488 | 1168×624 | 390×844 |   16:9 |
| ----------------------------------------------------------------------------------- | ------: | -------: | ------: | -----: |
| Pitch 7, cut to CF at +2.400 before pickup at +3.360                                |  350 ms |   367 ms |  500 ms | 367 ms |
| Pitch 10, pickup +2.380 through throw to first +3.860                               |       0 |        0 |       0 |      0 |
| Pitch 25, cut to second at +2.200 through receipt +3.200, flight alone after +2.820 |  267 ms |   167 ms |  317 ms | 183 ms |
| Pitch 39, Alex Patel double, cut to CF at +3.734 through pickup +5.520              |       0 |        0 |  383 ms |      0 |
| Patel, throw +6.440 through reception +7.720 after cutting to the runner at +7.450  |  267 ms |   267 ms |  267 ms | 267 ms |

The engine records Patel touching second at +7.680 (tick 384). The lead runner scores at +9.500 and the result appears at +9.650. A close-up after the exchange can leave the held ball out of shot. The first 320 ms after contact stay with the pitching camera for the follow-through. For Patel the ball exits that view about 50 ms before the embedded phone cut and 100 ms before the desktop cut.

Separate projections kept all three scheduled relays in the [first-base review](https://github.com/gumlark/blipit-legends/blob/feaaef15c/docs/qa-621.md#race-to-first-on-a-relay) visible from pickup through receipt. The stock pickoff attempts at 27, 43, 46 and both at 87 stayed framed through the result. The arranged pickoff tests include seed 178 (wild throw) and 1461 (drop). Their recovery times from release were +4.404 and +1.656.

These are geometric checks of live pictures. They exclude replay angles, pauses, graphics coverage, obstruction by bodies, user camera overrides and hardware frame pacing. A 60 Hz sample cannot settle a 1.4 ms race. The recorded call remains authoritative.

## Camera correction

At the four aspect ratios above, every sampled ball centre was in frame from the contact cut (+0.320) through +6.050 on pitch 7, +3.920 on pitch 10, +4.500 on pitch 25 and +7.800 on Patel's double. The test checks the existing pan and lens speed limits within each shot. It projects active runners at ground level and two metres up whenever the wide camera includes them.

- Pitch 7 stays on the bouncing ball until +2.960, then cuts to the center fielder for the pickup at +3.360.
- Pitch 25 keeps the sliding runner and batter with the feed through the catch at +3.200. The bag camera takes over at +3.740 for the umpire's signal at +3.940. An intermediate attempt that cut at +3.600 kept the ball but cropped the sliding runner on phones.
- Patel's double cuts to the center fielder at +4.484, shows the throw and both runners from +6.500 through +8.020, then returns to Patel. The relay arrives at +7.720. A separate phone rendering at 390×488 with the saved looks confirmed that the wide view makes the players smaller but shows both advances. These times concern the live script. No scoring, physics, replay selection or game clocks changed.

## Standing arrival at second

The synchronized 15 fps review starts at +5.900. Both views use the same play and saved player looks. The left uses the previous shot cues and the right uses the revised cues. At clip time 1.800 (frame 27, counting from zero) the shoe is visibly short. Frame 30 is still short and frame 31 at 2.067 first shows overlap.

Sampling the solved forefeet with `solePoint` at 1 ms intervals puts the nearer point 0.919 m short of the rotated bag edge at the recorded touch. The first horizontal overlap is at +7.945, 265 ms late, and the sole is already below the bag top.

The separate motion comparison keeps the original close-up on both halves. At tick 384 the corrected right forefoot is on the 64 mm top of second. Frame 26 at 1.733 shows the cleat above the bag and frame 27 at 1.800 shows the plant. The hips continue braking and the trailing shoe steps down on the dirt. The contact target applies only to recorded standing stops at second. Turns, slides, first-base races and pickoffs keep their own paths. `timeline/secondBasePlant.integration.test.ts` samples solved positions on three doubles and a runner advancing from first, including both batting sides at the height limits.

For future phone coverage, evaluate a tighter oblique view of second, the runner and the cutoff man. The current wide shot covers both runners but the ball is hard to distinguish near the glove.

## Manual replay

On the automatic camera, play the double again using Replay. In the original replay the camera stayed with the ball and cropped the lead runner on the 390 × 488 canvas at +6.508. The replay now uses the live wide shot during the throw. Check both runners through the cutoff catch at +7.720 and the turn of the camera back to Patel at +8.020. Dedicated replay shots and manually selected viewpoints still take priority.

Two other tests use arranged states in the top of the seventh, two outs, with the engine test roster and seed 37. These are separate plays. They do not recreate a particular saved game.

- At pitch counter 122, put a runner on first and force a drop in right. Check that the runner reaches second and stays in view with the batter and ball during the return.
- At pitch counter 29, put a runner on second. The single to right scores that runner. Verify the run in the play record and keep the return in view through reception.

Run `src/timeline/returnThrow.integration.test.ts` to check the two plays at 30 Hz in portrait and landscape. The test starts a real manual replay and seeks back to its beginning between screen sizes. The stock double check in `src/regressions/autoTracking.integration.test.ts` covers all four shapes at 60 Hz. These checks measure the camera projection. They cannot detect a player obscured by another player or a caption.

## A long bounce without tracked positions

On event 218 of `playGame(11)`, the first camera update kept the ball in view but left the portrait picture without a player for 1.517 s. The revised high view includes the runner until 0.6 s before pickup and then shows the center fielder. The four-shape regression checks the ball and runner together during the wide shot. The original whole-game check in `src/regressions/reported.integration.test.ts` retains its 1.4 s maximum without a player.
