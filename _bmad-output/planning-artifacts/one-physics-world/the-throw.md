---
title: "One physics world: the real throw"
created: 2026-12-29
updated: 2026-12-30
status: fastball and curveball thrown by forces alone, both in batting practice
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
| Elbow bent at the release     | 33 degrees                                               | 33 degrees                                  | About 25                                                                                                                                                 |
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

What the elbow has to carry sideways grows with the square of the pace. The number that counts is the one from the forces while he throws, because he learned with that one as his limit: 87 N m at 91 mph is about 95 at 94.7 mph, and the strongest pitchers measured carried about 113. The finest measurement of the finished motion peaks higher, 101 at 91 mph and about 110 at 94.7, and stays under that as well. Of the 28 throws below, none asks for more than 104 N m.

Where the fingertips lie decides the spin: the same movement gave 1,280 to 1,970 rpm for tips a few millimeters apart. So the grip is learned together with the timing now.

### Result: seven pitches from four slots

What is in batting practice now. Every pitch started from another one that was close to it and had 10 to 45 minutes to learn, how he holds the ball too. The speeds are this season's averages, 3% less from the side and 7% less from below. How far the spin moves the ball to the plate comes from the usual fit for lift by spin.

| Slot          | Pitch     | Speed    | Spin      | Moved by its spin                   | Elbow, load sideways |
| ------------- | --------- | -------- | --------- | ----------------------------------- | -------------------- |
| three-quarter | fastball  | 94.7 mph | 1,941 rpm | 45 cm up, 28 cm to his arm side     | 94 N m               |
| three-quarter | sinker    | 93.8 mph | 1,810 rpm | 28 cm up, 42 cm to his arm side     | 97 N m               |
| three-quarter | cutter    | 89.9 mph | 2,097 rpm | 43 cm up, 1 cm to his arm side      | 83 N m               |
| three-quarter | slider    | 85.6 mph | 2,334 rpm | 27 cm up, 20 cm to his glove side   | 75 N m               |
| three-quarter | curveball | 79.6 mph | 2,499 rpm | 35 cm down, 34 cm to his glove side | 87 N m               |
| three-quarter | changeup  | 85.7 mph | 1,543 rpm | 21 cm up, 40 cm to his arm side     | 75 N m               |
| three-quarter | splitter  | 86.5 mph | 1,209 rpm | 10 cm up, 32 cm to his arm side     | 73 N m               |
| overhand      | fastball  | 94.7 mph | 1,941 rpm | 53 cm up, 4 cm to his glove side    | 104 N m              |
| overhand      | sinker    | 93.8 mph | 1,851 rpm | 42 cm up, 27 cm to his arm side     | 99 N m               |
| overhand      | cutter    | 89.9 mph | 2,383 rpm | 38 cm up, 16 cm to his glove side   | 93 N m               |
| overhand      | slider    | 85.6 mph | 1,951 rpm | 41 cm up, 25 cm to his glove side   | 80 N m               |
| overhand      | curveball | 79.6 mph | 2,705 rpm | 44 cm down, 14 cm to his glove side | 88 N m               |
| overhand      | changeup  | 85.7 mph | 1,815 rpm | 42 cm up, 26 cm to his arm side     | 76 N m               |
| overhand      | splitter  | 86.5 mph | 1,244 rpm | 28 cm up, 20 cm to his arm side     | 79 N m               |
| sidearm       | fastball  | 92.0 mph | 1,915 rpm | 21 cm up, 49 cm to his arm side     | 94 N m               |
| sidearm       | sinker    | 91.1 mph | 1,898 rpm | 2 cm up, 48 cm to his arm side      | 92 N m               |
| sidearm       | cutter    | 87.3 mph | 2,175 rpm | 42 cm up, 6 cm to his arm side      | 77 N m               |
| sidearm       | slider    | 83.1 mph | 2,044 rpm | 35 cm up, 2 cm to his glove side    | 73 N m               |
| sidearm       | curveball | 77.3 mph | 2,345 rpm | 6 cm up, 49 cm to his glove side    | 62 N m               |
| sidearm       | changeup  | 83.2 mph | 1,591 rpm | 9 cm down, 44 cm to his arm side    | 69 N m               |
| sidearm       | splitter  | 84.0 mph | 1,295 rpm | 5 cm down, 33 cm to his arm side    | 70 N m               |
| submarine     | fastball  | 88.0 mph | 1,876 rpm | 9 cm down, 52 cm to his arm side    | 84 N m               |
| submarine     | sinker    | 87.1 mph | 1,788 rpm | 9 cm down, 47 cm to his arm side    | 81 N m               |
| submarine     | cutter    | 83.5 mph | 1,918 rpm | 43 cm up, 15 cm to his arm side     | 76 N m               |
| submarine     | slider    | 79.5 mph | 1,823 rpm | 41 cm up, 7 cm to his glove side    | 74 N m               |
| submarine     | curveball | 74.0 mph | 1,900 rpm | 25 cm up, 41 cm to his glove side   | 52 N m               |
| submarine     | changeup  | 79.6 mph | 1,350 rpm | 26 cm down, 34 cm to his arm side   | 72 N m               |
| submarine     | splitter  | 80.4 mph | 1,073 rpm | 17 cm down, 24 cm to his arm side   | 70 N m               |

Close to real pitches: the way each one moves. Not yet: measured the finest way, which peaks about a sixth higher, the overhand fastball asks for more than the 113 N m of the strongest pitchers measured. A strong arm that throws 5% harder brings it to about 115 N m by the forces themselves. And every one of these throws goes with the second of the two recorded deliveries: learned along the first as well, a pitcher could keep his own. The fastball's spin is about 15% too low, and the slider still rides too much.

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
