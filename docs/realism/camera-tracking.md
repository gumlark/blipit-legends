# Automatic camera tracking in #621

## Repeat the review

At `a9249c0cb`, follow [the staging walkthrough](../qa-621.md). Use the original Lakewood visitors at Riverside, Watch, Day, Realistic and literal `37`. The test initializes the app seed (115), including weather, umpire crew, handedness and physical engine. Passing only the numeric engine seed changed the third pitch from a lineout to a double. Check the safe throws back to first at 27 and second at 43 before comparing.

From `packages/broadcast` run `yarn vitest run --maxWorkers=1 src/regressions/autoTracking.test.ts src/timeline/firstBaseRace.test.ts src/timeline/pickoff.test.ts`. The projection test builds individual live scripts with the Director. It starts a fresh CameraRig per script at zero, stepping at 1× in 1/60 s increments. Times below are seconds from contact, rounded to the nearest sampled frame. The numbered deliveries are the engine pitch counter. Throws over do not advance it.

## Baseline before the correction

The four columns measure how long the ball centre left the picture in each interval. The embedded canvases came from 390×844 and 1280×800 pages. The other two are fullscreen aspect checks.

| Action                                                                              | 390×488 | 1168×624 | 390×844 |   16:9 |
| ----------------------------------------------------------------------------------- | ------: | -------: | ------: | -----: |
| Pitch 7, cut to CF at +2.400 before pickup at +3.360                                |  350 ms |   367 ms |  500 ms | 367 ms |
| Pitch 10, pickup +2.380 through throw to first +3.860                               |       0 |        0 |       0 |      0 |
| Pitch 25, cut to second at +2.200 through receipt +3.200, flight alone after +2.820 |  267 ms |   167 ms |  317 ms | 183 ms |
| Pitch 39, Alex Patel double, cut to CF at +3.734 through pickup +5.520              |       0 |        0 |  383 ms |      0 |
| Patel, throw +6.440 through reception +7.720 after cutting to the runner at +7.450  |  267 ms |   267 ms |  267 ms | 267 ms |

Patel touches second at +7.680. The lead runner scores at +9.500 and the result appears at +9.650. A close-up after the exchange can leave the held ball out of shot. The first 320 ms after contact stay with the pitching camera for the follow-through. For Patel the ball exits that view about 50 ms before the embedded phone cut and 100 ms before the desktop cut.

Separate projections kept all three scheduled relays in the [first-base review](../qa-621.md#race-to-first-on-a-relay) visible from pickup through receipt. The stock pickoff attempts at 27, 43, 46 and both at 87 stayed framed through the result. The arranged pickoff tests include seed 178 (wild throw) and 1461 (drop). Their recovery times from release were +4.404 and +1.656.

These are geometric checks of live pictures. They exclude replay angles, pauses, graphics coverage, obstruction by bodies, user camera overrides and hardware frame pacing. A 60 Hz sample cannot settle a 1.4 ms race. The recorded call remains authoritative.
