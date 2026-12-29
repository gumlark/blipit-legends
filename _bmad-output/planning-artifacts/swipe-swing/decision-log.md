---
title: "Swings shaped by your swipe: decision log"
created: 2026-12-29
updated: 2026-12-29
status: up and down approved by the owner on 2026-12-29, being built; left and right and hard wait for the jointed bat
---

# Decision log: swings shaped by your swipe

## From the owner, 2026-12-29

- **Asked:** Whether length and direction of the swipe affect power and angle, because the player always looks as if he swings the same way.
- **Wants:** The swipe affects everything about the swing. It is built on top of batting practice and doesn't hold it up.
- **Wants:** The swipe ends at the crack of the bat.
- **Decided:** In steps, up and down first, not all at once.
- **Asked:** Whether the swipe should wait for the Rapier world. **Decided:** Up and down now. Left and right, and hard, wait for the bat as a jointed body in that world.

- **Asked, that evening:** What "Lift, Level, Low" in the pause menu means. **Wants:** A switch between tap and flick, and those choices with explanations only for tap. So "How you swing: Flick or Tap" (27.24) replaces two switches of this design, "My usual swing" and "Swipe shapes my swing". The words are Up, Straight and Down, because "level" is also the difficulty.

### Why this split

- The swipe is the wish, the bat's body carries it out. The gesture, the timing, the words and the keys stay the same with any bat.
- The bat already meets the ball in Rapier, so up and down needs nothing from the new world.
- Side and hard depend most on how heavy the bat is and how it is moved. Tuned now, they would be tuned again.
- The whole swing could have waited too. Then the owner's complaint, that he always swings the same, would stay until a research story is finished.
- The jointed bat is a question so far (18.48), not a promise. If the answer is no, the owner decides again.

## The discussion

Six review roles from the repository's BMAD and GDS skills worked separately, without seeing each other's answers: a game designer, a UX designer, an accessibility reviewer, a simulation engine developer, an animator and a developer in the tester's chair. Then each answered the others. These roles are AI reviewers. Their numbers for thumbs are guesses.

**Agreed at once by all or nearly all:** The touch alone sets the timing. A tap is today's swing. In a fixed time, length and speed are the same thing. Right on the screen is right field. Extra power needs a price. A miss has to show the swing too.

| Question                                   | Sides                                                                                     | Decided, and why                                                                                                                                                                               |
| ------------------------------------------ | ----------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Smooth amounts or a few steps?             | Accessibility wanted steps, so that swipers get no edge. The others wanted smooth amounts | Smooth, with a check that keys and menu lose nothing. Steps would again look like the same few swings                                                                                          |
| Pulling the ball also lifts it. Keep that? | The game designer called it mastery, the engine developer a wrong label                   | Taken out. Somebody who swipes sideways and sees a grounder thinks the control is broken                                                                                                       |
| Is hard different at easy levels?          | The game designer wanted no price there                                                   | One rule everywhere. Free power teaches always swinging hard, and then takes it away                                                                                                           |
| May the body show what the ball didn't do? | The developer refused, the animator insisted                                              | The body shows the ask, the bat and the ball the truth, and words join them. A real hitter who tries to lift and tops it finishes high too. Never a finish for something the engine didn't get |
| What may a swipe cost?                     | The developer's first limits forbade every real uppercut                                  | A sloppy swipe costs nothing, a full one has a price with limits                                                                                                                               |
| The phone takes the finger away            | UX wanted to use what was read so far                                                     | It counts as a tap. Half a gesture isn't a request. Accessibility wanted the usual swing, which is what a tap gives                                                                            |
| What does the owner play first?            | New finishes without the engine, or the engine first                                      | Both in one. Finishes alone would be a costume, physics alone would still look the same                                                                                                        |
| How strong are the keys?                   | Two wanted 70%                                                                            | Full strength. 70% was a handicap that nobody asked for                                                                                                                                        |

**Turned down:** a shorter time window for hard swings, because timing must never get harder; the current way of moving the aim for lift and low; a power meter, arrows, vibration and a slider; hard by holding longer; a comic stumble on every miss.

## Changed by measuring

- **Uppercut:** the engine developer signed 7 degrees. At level 3 that cost 11 to 12 points of fouls and 15 of solid hits, more than the agreed limits. 5 degrees costs 8 and 10.
- **Side:** 12 and 10 degrees cost too much at level 3. 8 degrees stays within the limits.
- **Corrected in the independent review:** The game design said 59% fly balls and 26% home runs where the [measurements](measurements.md) have 57% and 27%.
- **Not solved:** hard swings pay a little too well at level 9.
