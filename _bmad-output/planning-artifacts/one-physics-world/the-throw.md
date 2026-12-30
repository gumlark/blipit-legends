---
title: "One physics world: the real throw"
created: 2026-12-29
updated: 2026-12-29
status: outline, trial running
---

# The real throw

Story 18.57, with 18.58 (one hand) and 18.59 (pitching forms). Today a pitch is worked out first, from measured averages, and the pitcher is drawn so that his hand agrees with it. The owner wants it the other way round: "I want him to push for real! ... I want every pitch to be as not simulated as possible." And for everybody else on the field: "Also real throwing from players."

So a body with weight pushes off the rubber, its joints turn by torques that real pitchers have, the fingers press the ball, and speed and spin are what is left when the ball rolls off. Nobody sets them.

## Who said what

A round of game design, architecture, physics and pitching biomechanics.

- **Physics (Joss).** Recorded motion can only be the aim. If a joint is moved to where the recording says, its force is whatever it takes, and a weak arm throws as hard as a strong one. Every joint gets a torque with a limit, and the limit is the pitcher's strength.
- **Biomechanics.** The arm alone can't do it. Trunk motion accounts for most of the energy that passes through the elbow ([induced power study](https://pubmed.ncbi.nlm.nih.gov/32022646/)). Order matters: hips, trunk, shoulder, elbow, wrist, fingers. A pitch that needs more than a real joint gives is a wrong pitch, not a strong pitcher.
- **Architecture.** One pitch must come out the same on every device, watched or skipped. So it is worked out in Rapier with fixed steps, in a world of its own, and from the engine's inputs only.
- **Performance.** About 300 pitches are thrown in a skipped game. Whatever one costs is paid 300 times, so the trial measures it before anything is built on it.
- **Game design.** Players choose pitchers by ratings. A harder thrower must throw harder, a tired one softer, and a pitcher in a begun league must stay himself.

## What is in it

| Part   | What it is                                                                                              | Where its numbers come from                                                                                                                                      |
| ------ | ------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Body   | Hips, trunk, upper arm, forearm, hand and fingers as solid parts with weight                            | Shares of body weight (de Leva 1996), scaled by the player's height and weight                                                                                   |
| Push   | The back foot pushes off the rubber, the front leg stops the hips                                       | About 0.35 of body weight from the back leg and 0.72 against the front one ([ground forces in pitching](https://www.bisp-surf.de/Record/PU199809304108))         |
| Joints | A torque that follows the aim, never more than his strength and less the faster the joint already turns | Peaks of 26 adult pitchers: 67 N m turning the shoulder in, 64 N m holding the elbow ([1995 study](https://journals.sagepub.com/doi/10.1177/036354659502300218)) |
| Hand   | [One hand](#one-hand) with a palm, a thumb and four fingers                                             | The drawn hand's joints                                                                                                                                          |
| Ball   | Held by the push and friction of the fingers only                                                       | Index and middle finger 90 N and above, about half as much along the skin ([ball with sensors](https://ojs.ub.uni-konstanz.de/cpa/article/view/6039))            |

**What goes in:** height, weight and arm length, strength (from the velocity rating), skill, tiredness, form (slot, stride, turn, arm action), grip, where he aims and how hard he wants to throw. **What comes out:** how the whole body moves, the torque in each joint over time, and the ball's place, speed and spin as the last finger leaves it.

The measured averages used today stay as the check, never as an input.

## Not only the pitcher

The same throw takes how the feet stand and how fast the body already moves. A fielder on the run, one on his knees, a short flip and the catcher's throw to second are then other aims and other starts, not other code. The pitcher comes first. "Bats and gloves" joins it to the fielders afterwards, and arm ratings go on deciding strength and accuracy.

## One hand

`packages/engine/src/physics/hand.ts`, plain numbers without Rapier. Origin in the middle of the palm, fingers along +y, the thumb along +x, the palm looks toward -z, metres, right hand; the left one is its mirror. Joints have the names and order of the drawn hand: `thumb_1` to `thumb_3`, then index, middle, ring and pinky. A grip is a set of joint angles and one firmness, in newtons at the fingertip. Pitches, throws, the bat and the inside of a glove (0 open, 1 shut around a baseball) are grips of this one hand.

## Two layers

Decided with the owner: TypeScript, not Rust, and the body kept apart from baseball. Rust comes up again only if measurements show that the hand's own code is slow on phones.

| Layer        | Knows                                                                      | Doesn't know                             |
| ------------ | -------------------------------------------------------------------------- | ---------------------------------------- |
| **Body**     | Bones, joints, muscles, forces, fingers and what they hold                 | Pitches, bases, ratings, rules           |
| **Baseball** | Grips by name, forms, ratings turned into strength and skill, where to aim | How a joint or a finger works out a push |

Baseball hands the body plain numbers (a build, strengths, an aim, a grip as finger places and firmness) and gets plain numbers back (motion, torques, the ball's place, speed and spin). The body never imports baseball code.

## Five questions

1. **Without added luck, where do misses come from?** From the pitcher. His control and tiredness already decide, with the game's seed, how far a pitch goes astray. That stays, but it moves from the ball to the body: he aims a little off, or starts his arm a little early. Same seed, same pitch, watched or skipped. How big those errors are gets measured, not guessed: the trial moves aim and timing a little and sees where the ball goes, and the errors are then set so that misses at the plate, and with them walks, stay as they are today.
2. **What does a pitch cost in a skipped game?** The trial says. If one takes more than about 2 ms, it is worked out fully once for each pitcher, pitch and stage of tiredness, together with how a small change of aim and timing changes the ball. Every pitch then comes from that, **in watched games too**, because a skipped and a watched game must end the same. The body on screen is driven to that very ball. The owner sees the numbers before that is chosen.
3. **What about pitchers in begun leagues?** Their ratings stay, and so does who throws hard and who throws a good curveball: strength is fitted to the velocity they have. A small pitcher who throws hard first gets better timing, then more strength, up to the strongest real pitchers measured (elbow 73 ± 20 N m, so about 113). If some still fall short, they are listed and shown to the owner. Neither their velocity nor the limit is changed quietly. Their form may look different, as the owner wants. Finished games keep what was recorded.
4. **How do ratings, tiredness and the pitches he can throw go in?** Velocity is strength, control is how well he repeats his aim, movement is how firmly and how far from the middle his fingers press, tiredness takes strength and repeatability away. The pitches he can throw (18.24, 18.34) are the grips he has learned.
5. **What if pitches don't come out like real ones?** The engine's version decides which way a game is thrown, so today's pitches stay beside the new ones until the check below passes. If only part of it passes, the part that does goes in and the rest is said openly.

## Trial

One pitcher, one fastball and one curveball, by forces alone.

| Check        | Real pitchers                                                                                                      |
| ------------ | ------------------------------------------------------------------------------------------------------------------ |
| Fastball     | 90 to 97 mph, 2,200 to 2,300 rpm ([Nathan](https://blogs.fangraphs.com/qa-alan-nathan-on-the-physics-of-pitching)) |
| Curveball    | 75 to 82 mph, 2,300 to 2,800 rpm, spinning the other way                                                           |
| Peak torques | Around the 67 and 64 N m above                                                                                     |
| Spin         | Nothing until shortly before the release, then builds up in the fingers                                            |
| Release      | Height, side and stretch toward home within a few centimeters of the recorded pitch                                |
| Break        | The flight the game already uses, fed with this speed and spin, against the measured averages                      |
| Cost         | Milliseconds for one pitch on the server, and steps a second                                                       |

The result, good or bad, goes into this page, with the joint forces over time. The clip with bones and muscles is made from those.

## Then

1. The hand (18.58), as a pull request of its own.
2. The throw for the pitcher, beside today's pitches, off by default.
3. Very different pitchers: overhand, sidearm, short, tall, left-handed.
4. New forms (18.59). The owner sees them side by side first.
5. Batting practice, watched games, then skipped games.
6. Fielders.

## What isn't known yet

- The shares of body weight are quoted from de Leva's table as commonly reprinted. The paper itself couldn't be opened from here and has to be compared.
- Nobody measured the torques of hips and trunk in a source found so far.
- How much each muscle works in each phase was measured by DiGiovine (1992), but only parts of the table were found. The muscles in the clip show the torque of their joint, not a measurement of the muscle.
