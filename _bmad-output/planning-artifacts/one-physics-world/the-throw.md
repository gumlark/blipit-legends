---
title: "One physics world: the real throw"
created: 2026-12-29
updated: 2026-12-30
status: seven pitches from four slots, thrown by forces alone and within what joints can do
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

`packages/engine/src/physics/hand.ts`, plain numbers without Rapier. Origin in the middle of the palm, fingers along +y, the palm looks toward -z and so the thumb is toward -x, metres, right hand; the left one is its mirror. Joints have the names and order of the drawn hand: `thumb_1` to `thumb_3`, then index, middle, ring and pinky. A grip is a set of joint angles and one firmness, in newtons at the fingertip. Pitches, throws, the bat and the inside of a glove (0 open, 1 shut around a baseball) are grips of this one hand.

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

### Result: both pitches

A 95 kg pitcher whose joints turn by limited torques, and a ball that only touches his fingers. He learned each pitch in about an hour and a half by trying small changes of timing and keeping what threw better.

| What                          | Fastball                                                 | Curveball                                   | Real pitchers                                                                                                                                            |
| ----------------------------- | -------------------------------------------------------- | ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Speed                         | 91 mph. Another try reached 93, but too low at the plate | 79 mph                                      | Fastball 90 to 97, curveball 75 to 82                                                                                                                    |
| Spin                          | 1,860 to 1,940 rpm. **Too little**                       | 2,390 to 2,520 rpm                          | Fastball 2,200 to 2,300, curveball 2,300 to 2,800                                                                                                        |
| When the ball starts to turn  | In the last 10 ms                                        | Slowly from 30 ms, most of it in the last 8 | Just before release                                                                                                                                      |
| Elbow, load sideways          | 86 N m, up to 101 in the finest measurement              | 87 N m, up to 101                           | 64 N m, and 73 ± 20 N m in another study. Nobody set this at first; the learning was then told to stay near 85                                           |
| Elbow bent at the release     | 33 degrees                                               | 33 degrees                                  | 29 to 57                                                                                                                                                 |
| Elbow straightens             | 2,780 degrees a second                                   | 2,410 degrees a second                      | About 2,300 to 2,450 ([review](https://pmc.ncbi.nlm.nih.gov/articles/PMC3445126/)). A little too fast                                                    |
| Shoulder turns in             | 2,340 degrees a second                                   | 3,890 degrees a second                      | About 7,500. **Far too slow**                                                                                                                            |
| Moved by spin                 | 44 cm up, 27 cm to his arm side                          | 36 cm down, 31 cm to his glove side         | Worked out with the usual fit for lift by spin                                                                                                           |
| Longer or shorter time steps  | 90.6 to 91.1 mph                                         | 79.4 to 79.8 mph                            | 4,000 to 8,000 steps a second give the same pitch                                                                                                        |
| Cost of one pitch, once known | About half a second                                      | The same                                    | A skipped game has about 300, so **working out every pitch is out of the question**. It has to be worked out once (question 2), in watched games as well |

What brought the fastball from 86 to more than 90 mph: his elbow was still bent 50 degrees when the ball left. He now has more knots of timing in the last 45 ms and is told how straight a real elbow is by then. No joint got stronger.

How high the ball comes had to be learned too: the first good curveball landed in front of the plate.

The two recorded movements they aim at, windup and stretch, are the same to a few centimeters over the last quarter second. So one windup serves both pitches, and nobody can tell them apart early.

Not tried to the end: a shoulder blade that swings forward round the ribs. Thorax, then shoulder blade, then arm is the order found in 72 pitchers (2023), and the trial can carry it, but its strength in pitchers was found nowhere.

How far a small error goes, at the plate: one degree at one joint moves the ball 5 to 25 cm. Opening the fingers a millisecond earlier or later changes nothing: by then the ball is already leaving them. So misses by a real pitcher's size need errors of a degree or two, and no luck.

The code is in `scripts/physics/throw-trial`. The recorded motion he aims at is too big for the repository.

### Result: four arm slots, and a rule instead of tables

Overhand, three-quarter, sidearm and submarine: the upper arm stays square to the trunk, and the trunk leans 0.7 radians farther away from the arm for overhand, 0.6 toward it for sidearm and 1.15 for submarine. Each threw 86 to 89 mph after an hour of learning, with the ball leaving 2.0, 1.75, 1.4 and 0.9 m up. The overhand pitch only rises, the sidearm one runs about 50 cm to the arm side, and the submarine one sinks. Nobody asked for that; it follows from the way the hand comes round. The owner has seen them side by side and likes them.

A fastball averages 94.7 mph in 2026 ([AP](https://www.nbcsports.com/mlb/news/the-heat-is-on-the-average-mlb-fastball-velocity-is-up-for-the-6th-straight-year-to-94-7-mph)). The pitchers whose torques were measured threw about 85 to 87.

Two rules replace most of the tables planned below, both checked against the full throw:

| Rule                                                                                                                        | Why it holds                                 | Off by                                        |
| --------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- | --------------------------------------------- |
| Somebody who does the same movement `pace` times as fast needs the square of it in strength; ball speed and spin grow along | Every force grows alike, only weight doesn't | Speed up to 2%, spin up to 8% from 0.9 to 1.1 |
| Bending the whole body by a degree or two aims higher or lower                                                              | Weight pulls almost the same way             | Speed under 1%, up to 0.03 radians            |

So ratings, tiredness and big league speed set the pace, the way he faces and bends sets the aim, and one throw for each slot and pitch is enough. Height scales places, as before. 20 random bodies are still to be compared.

What the elbow has to carry sideways grows with the square of the pace. The number that counts is the one from the forces while he throws, because he learned with that one as his limit: 87 N m at 91 mph is about 95 at 94.7 mph, and the strongest pitchers measured carried about 113. The finest measurement of the finished motion peaks higher, 101 at 91 mph and about 110 at 94.7, and stays under that as well.

Where the fingertips lie decides the spin: the same movement gave 1,280 to 1,970 rpm for tips a few millimeters apart. So the grip is learned together with the timing now.

### Result: what a joint can do

The owner looked at the bones of the first throws in slow motion and asked whether a hand can make that motion, above all at the end. Measured in every frame, it couldn't: 20 ms after the release the wrist leaned 84 degrees toward the thumb and the forearm was rolled about 120, the first finger's middle joint bent 43 degrees backward, and the shoulder lay 219 to 226 degrees back. Nothing had told the body where its joints end, and what happened after the release had never counted.

So the joints have ends now, and all throws were learned again from there:

| Joint                             | Farthest                                                              | Where that comes from                                                                                                                                  |
| --------------------------------- | --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Wrist                             | 80 degrees forward, 70 back, 30 to the little finger, 20 to the thumb | [Usual ranges](https://pmc.ncbi.nlm.nih.gov/articles/PMC10867568/table/tbl3). Bending and leaning at once share one ellipse                            |
| Forearm                           | Rolls 80 degrees either way                                           | The usual textbook range                                                                                                                               |
| Shoulder, with its blade          | Laid back 185 degrees, drawn 45 behind the shoulders                  | [178 ± 7 degrees](https://pmc.ncbi.nlm.nih.gov/articles/PMC5435152) in pitchers                                                                        |
| Middle joint of first two fingers | 5 degrees backward to 110 forward                                     | A straight finger hardly bends back                                                                                                                    |
| How fast the wrist bends          | 55 radians a second before it costs                                   | [2,600 to 3,000 degrees a second](https://www.academia.edu/111243449/Kinematic_Analysis_of_the_Wrist_and_Forearm_during_Baseball_Pitching) at the most |

They aren't walls. Tendons and the capsule of a joint pull it back harder the farther it goes, from about 80% of its reach on, and they take speed out of it. At the release the pitcher lets go of what he learned: within 20 ms his muscles only follow the recorded finish and brake, and his fingers go loose. Nothing is drawn over it. `REACH` in `throw.mjs` holds the numbers.

Fingers also pull now: they may bend a little more while the ball rolls off them, as pitchers say they do.

The ring and little finger are not in the trial, because they never push the ball. The drawn hand once made them lie on it, which tipped and twisted them up to 32 degrees at the knuckle, opposite ways. A knuckle can't do that ([it hardly goes sideways once it is bent](https://en.wikipedia.org/wiki/Collateral_ligaments_of_metacarpophalangeal_joints)), so they fold side by side under the ball now, as pitchers hold them. `fold` in `grip.py` has the limits, and a test holds the drawn hand to them.

### Investigate the snap at pitch release

Story 18.57 remains open for this motion. On December 31, 2026, the owner noticed the pitching arm snap forward just as the ball left the hand. The [#860 replay comparison](https://github.com/gumlark/blipit-legends/pull/860) reproduced it from the [4.4.0 source](https://github.com/gumlark/blipit-legends/tree/23a19e71dd35a973eadc39f0e38d809525473924). No cause or fix has been established.

**Reproduce the older delivery.** Replay [1018/278](../../../src/test/plays/1018-278.json), a changeup. Set zero at glove contact. Watch from −917 to −830 ms, with release at −834.3 ms. From −850 to −833 ms the elbow angle opened from 62.8° to 141.8° and the wrist traveled 36.6 cm. The hand turned 91° in the world and 36° relative to its parent joint. These are different measurements. The speed of that movement alone cannot establish that a joint exceeded its range.

**Compare both paths.** The saved changeup lacks the newer arm motion. Follow [the delivery selection](https://github.com/gumlark/blipit-legends/blob/23a19e71dd35a973eadc39f0e38d809525473924/packages/broadcast/src/timeline/pitchSequence.ts#L237-L250) into [the reconstructed release](https://github.com/gumlark/blipit-legends/blob/23a19e71dd35a973eadc39f0e38d809525473924/packages/broadcast/src/timeline/pitchRelease.ts#L88). Compare it with the six right-handed pitches in [pitching-styles](../../../src/test/plays/pitching-styles.json) and the [engine's force-based throw](https://github.com/gumlark/blipit-legends/blob/23a19e71dd35a973eadc39f0e38d809525473924/packages/engine/src/steps/pitch.ts#L148). Sample every millisecond from 83 ms before each release to 4 ms after. The shoulder, elbow and wrist positions and both hand rotations matched between 4.4.0 and [the tested #860 commit](https://github.com/gumlark/blipit-legends/commit/a5c517e0518fa0230ae20d38333997157c1a2276) on all seven pitches. The newer pitches also show rapid rotation. The sample does not establish that both paths share a cause.

**Before closing this item**

1. Compare the input motion, the solved arm and the drawn hand and ball frame by frame. Identify where the jump first appears. Show normal speed and slow motion from the throwing side and behind the plate, with the visible joints and the ball synchronized at release. Compare against real deliveries from matching angles.
2. Keep a failing example for each affected path. Check hand and ball continuity, elbow and wrist motion and follow-through across frame boundaries at 30 and 60 fps. Include both hands, all seven pitches and the four arm slots in games and batting practice. Record the evidence for any proposed limit. Story 18.73 covers the grip and elbow angle at release separately.
3. Compare identical seeds before and after. Preserve release time and position, velocity, spin, flight, pitch results, replay and agreement between watched and skipped games. Check frame times on a phone against the same scene on the baseline build. Escalate any required change to game outcomes for separate review.

### Result: spin like the majors'

Speed used to count for more than spin, and what the learning aimed at came from guesses. It now aims at the season's averages for right-handers ([spin by pitch](https://www.pitch-ai.app/)): turns a minute at that speed, the share of them that moves the ball, and which way. That is only the goal while he learns. The speed and spin of a throw are still whatever the fingers gave the ball.

| Slot          | Pitch     | Speed    | Spin      | The majors at that speed | Moved by its spin                   | Elbow, load sideways | Shoulder laid back, degrees | Wrist or forearm |
| ------------- | --------- | -------- | --------- | ------------------------ | ----------------------------------- | -------------------- | --------------------------- | ---------------- |
| three-quarter | fastball  | 94.7 mph | 2,318 rpm | 2,307 rpm                | 50 cm up, 24 cm to his arm side     | 100 N m              | 187                         | 91%              |
| three-quarter | sinker    | 93.8 mph | 2,179 rpm | 2,211 rpm                | 28 cm up, 47 cm to his arm side     | 93 N m               | 179                         | 92%              |
| three-quarter | cutter    | 89.9 mph | 2,376 rpm | 2,387 rpm                | 39 cm up, 14 cm to his glove side   | 107 N m              | 189                         | 96%              |
| three-quarter | slider    | 85.6 mph | 2,199 rpm | 2,411 rpm                | 17 cm up, 31 cm to his glove side   | 94 N m               | 189                         | 95%              |
| three-quarter | curveball | 79.6 mph | 2,270 rpm | 2,531 rpm                | 35 cm down, 37 cm to his glove side | 83 N m               | 189                         | 100%             |
| three-quarter | changeup  | 85.7 mph | 1,772 rpm | 1,768 rpm                | 20 cm up, 46 cm to his arm side     | 80 N m               | 181                         | 95%              |
| three-quarter | splitter  | 86.5 mph | 1,377 rpm | 1,359 rpm                | 10 cm up, 38 cm to his arm side     | 87 N m               | 184                         | 91%              |
| overhand      | fastball  | 94.7 mph | 2,317 rpm | 2,307 rpm                | 53 cm up, 14 cm to his glove side   | 97 N m               | 185                         | 86%              |
| overhand      | sinker    | 93.8 mph | 2,279 rpm | 2,211 rpm                | 51 cm up, 19 cm to his arm side     | 95 N m               | 184                         | 88%              |
| overhand      | cutter    | 89.9 mph | 2,277 rpm | 2,387 rpm                | 21 cm up, 35 cm to his glove side   | 110 N m              | 184                         | 93%              |
| overhand      | slider    | 85.6 mph | 2,222 rpm | 2,411 rpm                | 14 cm down, 35 cm to his glove side | 94 N m               | 185                         | 96%              |
| overhand      | curveball | 79.6 mph | 2,509 rpm | 2,531 rpm                | 52 cm down, 12 cm to his glove side | 101 N m              | 185                         | 97%              |
| overhand      | changeup  | 85.7 mph | 1,851 rpm | 1,768 rpm                | 47 cm up, 22 cm to his arm side     | 88 N m               | 187                         | 98%              |
| overhand      | splitter  | 86.5 mph | 1,395 rpm | 1,359 rpm                | 32 cm up, 24 cm to his arm side     | 91 N m               | 181                         | 95%              |
| sidearm       | fastball  | 92.0 mph | 2,323 rpm | 2,241 rpm                | 29 cm up, 46 cm to his arm side     | 91 N m               | 186                         | 93%              |
| sidearm       | sinker    | 91.1 mph | 2,140 rpm | 2,147 rpm                | 5 cm down, 52 cm to his arm side    | 106 N m              | 185                         | 88%              |
| sidearm       | cutter    | 87.3 mph | 2,323 rpm | 2,318 rpm                | 39 cm up, 14 cm to his arm side     | 94 N m               | 187                         | 94%              |
| sidearm       | slider    | 83.1 mph | 2,254 rpm | 2,341 rpm                | 26 cm up, 25 cm to his glove side   | 78 N m               | 188                         | 89%              |
| sidearm       | curveball | 77.3 mph | 2,348 rpm | 2,458 rpm                | 6 cm down, 59 cm to his glove side  | 91 N m               | 178                         | 98%              |
| sidearm       | changeup  | 83.2 mph | 1,588 rpm | 1,716 rpm                | 7 cm down, 48 cm to his arm side    | 78 N m               | 180                         | 96%              |
| sidearm       | splitter  | 84.0 mph | 1,293 rpm | 1,320 rpm                | 14 cm down, 36 cm to his arm side   | 82 N m               | 183                         | 93%              |
| submarine     | fastball  | 88.0 mph | 2,167 rpm | 2,144 rpm                | 2 cm down, 55 cm to his arm side    | 87 N m               | 179                         | 95%              |
| submarine     | sinker    | 87.1 mph | 2,052 rpm | 2,053 rpm                | 31 cm down, 44 cm to his arm side   | 86 N m               | 177                         | 89%              |
| submarine     | cutter    | 83.5 mph | 2,208 rpm | 2,217 rpm                | 26 cm up, 25 cm to his arm side     | 91 N m               | 177                         | 96%              |
| submarine     | slider    | 79.5 mph | 2,178 rpm | 2,239 rpm                | 33 cm up, 4 cm to his glove side    | 72 N m               | 181                         | 87%              |
| submarine     | curveball | 74.0 mph | 2,311 rpm | 2,353 rpm                | 26 cm up, 50 cm to his glove side   | 73 N m               | 182                         | 97%              |
| submarine     | changeup  | 79.6 mph | 1,578 rpm | 1,642 rpm                | 33 cm down, 34 cm to his arm side   | 80 N m               | 175                         | 95%              |
| submarine     | splitter  | 80.4 mph | 1,225 rpm | 1,263 rpm                | 30 cm down, 20 cm to his arm side   | 83 N m               | 188                         | 96%              |

What is still short: sliders spin 3 to 9% less than the majors', and the three-quarter curveball 10%. Of the fastballs' spin, 88 to 92% moves the ball. The rest turns along its flight.

The elbow is still bent 29 to 47 degrees when the ball leaves. Averages of measured groups lie [between 29 and 57 degrees](https://pmc.ncbi.nlm.nih.gov/articles/PMC5435152), so that is no longer one of the things to mend.

Pitches of one slot leave the hand close to where its fastball does (`FASTBALL`), or the hitter could tell them apart before they fly. Eight that didn't, or that laid the shoulder back farther than real ones go, were learned once more: the overhand curveball and cutter, the sidearm sinker, curveball and changeup, and the submarine cutter, curveball and changeup. From the side, the lowest and the highest pitch now leave the hand 20 cm apart, before it was 51. From below, 18 cm instead of 48.

"The majors at that speed" is their average spin for this pitch, changed in step with the speed. "Wrist or forearm" is how near the one that goes farthest comes to its end. Pitchers in games laid the shoulder back 178 ± 7 degrees on average; a throw past 185 is pulled back harder, and none goes past 189.

A test measures the wrist and the forearm of the **drawn** pitcher in every throw. Of the 28 throws before, 27 fail it. A drawn arm is a little longer than the thrower's, so before the arm comes forward the hand and its ball turn with the drawn forearm by a few degrees; from 15 ms before the release on they are as the forces had them.

### Not everybody's fastball

One throw for each slot and pitch means that every pitcher of a slot would spin the ball alike. `vary.mjs` moves the fingers a few millimetres and lets them press a little more or less, throws again by the same forces, and keeps the ones that are still a good pitch: as fast, no harder on the elbow, within the joints' reach. From one learned fastball come others between about 1,880 and 2,240 turns a minute, each moving in its own way.

### What follows from the cost

Agreed with the lead of the physics world:

- **Not on the device.** Ten pitchers with five pitches and three stages of tiredness would take over a minute before one game. Each form and pitch is worked out once, offline, and shipped as data: the release, and how it changes with height, arm length, strength, tiredness, aim and timing.
- **What the shortcut costs gets measured.** 20 random bodies, shortcut against a full throw: speed, spin and place at the plate. A body that is too far off is worked out once in the worker when the player is made, and kept with the engine's number.
- **Aim.** One degree already moves the ball up to 25 cm, so high and tight and low and away may need targets of their own with a blend between them.
- **Where it lives.** The body in `packages/physics`, the hand in the engine, names of pitches and ratings in the engine's baseball code. The flight after the release stays as it is and starts from place, velocity and spin.
- Fielders' throws fly in Rapier with one guessed backspin of 1,800 rpm. The hand replaces that guess later.

## Then

1. The hand (18.58), as a pull request of its own.
2. The throw for the pitcher, beside today's pitches, off by default.
3. Very different pitchers: overhand, sidearm, short, tall, left-handed.
4. New forms (18.59). The owner sees them side by side first.
5. Batting practice, watched games, then skipped games.
6. Fielders.

## What isn't known yet

- The shares of body weight are quoted from de Leva's table as commonly reprinted. The paper itself couldn't be opened from here and has to be compared.
- Nobody measured the torques of hips and trunk in a source found so far. The trial's limits for them (380 and 200 to 320 N m) are estimates.
- Ring and little finger don't hold the ball in the trial, and the legs are one push at the hips, not joints.
- How much each muscle works in each phase was measured by DiGiovine (1992), but only parts of the table were found. The muscles in the clip show the torque of their joint, not a measurement of the muscle.
