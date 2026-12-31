# First-base catches and player movement

**Ready for review after the fix.** A catch at first could look like an out with neither foot touching the bag. Both opening double plays in this game showed the gap. This is a pre-existing presentation defect in `40d6f30aa`. The animation change and the retest below are a self-check.

## How to see it

The 3D game review used the animator, major leaguer and minor leaguer checklists. Reproduce with the default exhibition teams, seed `review-1`, day, medium quality, realistic pacing. Use the [film script](../.agents/skills/blipit-game-review/scripts/film.mjs) against the Vite dev server. Times start at the beginning of each play. The script fixes the game identity as well as the seed, which matters for camera and pre-pitch timing.

```sh
node .agents/skills/blipit-game-review/scripts/film.mjs --seed review-1 --plays 15 --from 13.5 --to 14.45 --fps 12 --close 1B --out first-15
node .agents/skills/blipit-game-review/scripts/film.mjs --seed review-1 --plays 29 --from 11.91 --to 12.4 --fps 15 --shape upright --close 1B --out first-29
node .agents/skills/blipit-game-review/scripts/film.mjs --seed review-1 --plays 56 --from 14.4 --to 16 --fps 10 --close 1B --out first-56
```

The review used a temporary copy of that script to take smaller contact sheets, sample selected time ranges in one browser and export the scripts for measurement. The simulation produced 60 opening scripts. Only the selected actions below were inspected visually. Chromium drew wide and upright frames in software. The stepped clock measures presentation seconds. It cannot establish real-time performance or how the motion feels on a physical device.

## High · First baseman missed the bag

The fielding script marked a force at first while the fielder was stretching out into the infield. In the upright view of play 29 the strip of dirt between the shoe and bag is visible across the whole catch. In play 56 the batter then runs through first with that gap still visible. On play 15 the wide angle compresses the gap, so the measurement matters.

The [renderer](../packages/scene3d/src/renderer/ballpark/ground.ts) puts first base wholly inside the lines. Its outside corner is `FIRST`. Its centre is 32.33 cm to the left. The infield edge is 22.86 cm from the centre and the bag is 6.4 cm high. On master the [recorded play](../packages/broadcast/src/timeline/trackPlay.ts) uses the same fixed offset for a stationary stretch and other catches near the bag. It does not account for which foot supports the stretch, the player's height or the direction of the throw.

The fix applies only when a fielder stretches at first on a recorded play. It samples the trailing foot at the catch, mirrors it for left-handed throws and uses the player's scale and facing direction to place the cleat against the infield edge. Catches on the run, tags and pivots keep their previous paths.

### Replay after the change

The same three plays were rendered again on the working branch based on `40d6f30aa`. The gap disappeared in the close shots. Play 56 at 15.4 s shows the batter crossing the other side of the bag.

| Play                         | Catch time | Cleat on master | Cleat after fix | Minimum hip separation after fix |
| ---------------------------- | ---------: | --------------: | --------------: | -------------------------------: |
| 15, first inning double play |   13.832 s |   15.0 cm clear |  1.6 cm overlap |                           1.18 m |
| 29, first inning double play |   12.161 s |   19.4 cm clear |  0.9 cm overlap |                           1.04 m |
| 56, second inning ground out |   15.174 s |     Visible gap |  1.0 cm overlap |                           1.16 m |

For each catch, the shoe measurement uses the nearest vertex of the full-detail cleat at or below the top of the bag. The calculation applies the pose and skin weights to the shoe in `equipment-near.glb`, then projects each vertex onto the normal to the infield edge. The small overlap represents contact with a rigid model. There is no simulation of material compression. The first pass retained exact vertex measurements for the double plays only.

In the retest, the ball ended at the glove pocket on all three throws. Samples every 1/60 s from half a second before to one second after each catch found at least 0.41 m between the two players' nearest sole points. Across the first 34 scripts, the game events, release times, reveal times and durations were identical before and after. Both double plays retained all ball segment times.

[The regression test](../packages/broadcast/src/regressions/firstBase.integration.test.ts) uses engine test seed `1` and both throwing hands. Before the fix, play 33 at 11.11 s left the ball of the planted foot 22.3 cm outside the edge for a left-handed thrower and 19.2 cm for a right-handed thrower. Both tests now pass. They check foot height and offset, glove position and room for the batter. The tests use the sole point, which sits inside the shoe, so the measured clearance differs from the mesh figures above.

## Other movement observed

| Inning and play      | Presentation seconds     | Observation                                                                                                                                                                                  |
| -------------------- | ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1, pitch 3           | 9.40–10.85               | The pitcher strides, plants, releases and recovers with a trailing-leg swing. The follow camera recentres when the windup ends. World-space pelvis position stays continuous across 10.67 s. |
| 1, double play 15    | 8.65–10.60               | With a runner on, the pitcher lifts the knee from the stretch. The batter drops low on the 0.58 m pitch. The bat remains in the hands through the follow-through.                            |
| 1, double play 15    | 11.46–13.70              | The ground ball reaches the glove, followed by the turn at second and the runner sliding feet first. The shortstop's back foot leaves the bag as he throws toward first.                     |
| 1, singles 23 and 25 | 9.84–10.64 and 8.40–9.20 | The front leg braces and the rear heel rises through the swing. A two-hand grip and distinct uniform numbers, batting helmets and matching socks read clearly up close.                      |
| 2, fly out 34        | 14.20–15.75              | The outfielder raises the glove for an overhead catch. The second outfielder backs up the play and stops behind the receiver.                                                                |

This review covered selected throws, swings, strides, a slide and an outfield catch. It did not check every collision, body combination or item of equipment, real-device frame rate, sound or offline assets. The close camera follows the script's path origin, so a displaced body can leave that test frame. The normal broadcast and the pivoting shortstop's view supplied the slide evidence.
