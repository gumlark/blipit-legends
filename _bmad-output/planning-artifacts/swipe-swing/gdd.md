---
title: "Swings shaped by your swipe: game design"
game_type: sports
platforms: phone and computer browsers
created: 2026-12-29
updated: 2026-12-29
status: up and down approved by the owner on 2026-12-29, being built; left and right and hard wait for the jointed bat
---

# Game design: swings shaped by your swipe

An addition to batting practice (story 27.14, pull request 677). How it is built is in the [architecture](architecture.md), the work in the [stories](stories.md), the checks in the [test plan](test-plan.md), the reasons in the [decision log](decision-log.md) and the numbers in the [measurements](measurements.md).

"Proposed" marks numbers that nobody has tried with a real thumb.

## Why

The owner on 2026-12-29: the player always looks as if he swings the same way, and the swipe should affect everything about the swing. Today a swipe says only up or down, in one step each. Its length, its speed and its left or right do nothing, and the body hardly shows any of it.

**What the player should feel:** I did that with my thumb.

## Pillars

1. **Timing decides whether you hit it, the swipe decides what you tried.** Nothing in the swipe changes when the bat gets there.
2. **Every swing shows what you asked for,** on a hit, a foul and a miss.
3. **A tap is a good swing.** Nobody has to swipe, and nobody loses anything by not swiping.
4. **The same swings for everyone,** whatever they play with.

## The loop

Watch the pitch, touch on time, swipe the swing you want, see him swing that way, see what the ball does, and try the next pitch differently. Practice has no win or loss.

## The swings

| The finger                    | The swing                                                | Largest amount         | What it brings                                                            | What it costs                |
| ----------------------------- | -------------------------------------------------------- | ---------------------- | ------------------------------------------------------------------------- | ---------------------------- |
| Tap, or moves less than 14 px | Today's level swing                                      |                        | The cleanest contact                                                      | Nothing                      |
| Up                            | An uppercut                                              | 5 degrees steeper      | Level 1: fly balls from 28 to 57% of fair balls, home runs from 27 to 40% | Fouls from 6 to 10%          |
| Down                          | A chop                                                   | 10 degrees flatter     | Level 1: ground balls from 5 to 41% of fair balls                         | Home runs from 27 to 3%      |
| Left or right                 | Toward that side of the screen, for both kinds of hitter | 8 degrees of turn      | Level 1: about twice as many balls to that side                           | Fouls from 7 to 10 or 12%    |
| Far within the time there is  | Harder                                                   | 2.5 m/s more bat speed | Level 1: the ball leaves about 5 mph faster, home runs from 26 to 31%     | Solid contact from 89 to 73% |

- **Smooth amounts.** The first 14 px don't count. The amount then grows evenly up to 70 px (proposed). Harder starts at 90 px and is full at 160 px (proposed), so an ordinary flick is never a hard swing by accident. Pixels are CSS pixels.
- **Forgiving directions.** Within 20 degrees (proposed) of straight up, down, left or right counts as straight, because thumbs move in arcs. Diagonals mix height and side.
- **Length and speed are one thing.** The time is fixed, so far means fast.
- **Height and side don't mix by themselves.** Turning a tilted bat also lifts or lowers the ball. The swing takes that out again, so left means only left.
- **The same rule at every level.** Easy levels are easier because of slower pitches and more forgiving timing, as today.

## When the swipe counts

- **The touch starts the swing** and alone sets the timing.
- **The swipe ends at the crack of the bat** (the owner's rule), or at the whoosh of a miss. That comes when the finger is lifted, or after 0.11 seconds at the latest, as today.
- **Whatever comes later does nothing.** The drawn line ends at the crack too. A long, slow swipe is therefore not a hard swing.
- **If the phone takes the finger away,** for example for its own back gesture, before the crack, it counts as a tap.
- **A touch that asks for the next pitch** never shapes a swing.

## What you see

- **The body shows what you asked for, the bat what the engine did, the ball what came of it.**
- **Up** finishes with the hands high and the chest leaning back, **down** with the hands low around the front hip, **level** as today. Hands end at about 1.75, 1.10 and 1.48 m (proposed). In between is in between, but a clear swipe goes most of the way.
- **Left or right** shows in how far hips and chest come round. **Hard** shows in a faster finish, lower hips and a late sway.
- **Before contact** there is too little time to show much: only the tilt of the shoulders and the path of the bat. The bat no longer stands still at the ball while the finger decides. He comes down into the swing instead.
- **Misses show the swing you asked for,** with the bat where the engine had it.

## What you read and hear

What you asked for, then the timing, then what happened, in the same words on the screen and for a screen reader:

- "Lifted. Perfect. Fly ball to left, 312 feet."
- "Hard swing. Late. Foul, right side."
- "Lifted. Early, so it stayed low."
- A plain tap adds nothing: "Perfect. Line drive to center, 240 feet."

If the ball does something else, the words never claim that it obeyed.

## Other ways to swing

| With            | Height and side                                        | Hard                     |
| --------------- | ------------------------------------------------------ | ------------------------ |
| Finger or mouse | Swipe                                                  | A longer swipe           |
| Keyboard        | Hold the arrow keys, two for a diagonal                | Hold Shift               |
| Swing button    | The swing picked for Tap, or a swipe that starts on it | The same                 |
| Only taps       | The swing picked for Tap                               | The swing picked for Tap |

- **"How you swing: Flick or Tap",** under Pause and remembered (story 27.24). The game calls the swipe a flick.
  - **Flick** is what you start with. A flick shapes the swing, and a plain tap is the straight, normal swing.
  - **Tap** is for a shaky hand or for a player who only taps. You pick Up, Straight or Down, each with a short explanation, and every tap and the Swing button use it. A finger that slips changes nothing. Side (27.21) and hard (27.22) add their choices here.
- **The arrow keys work with both,** and go before the swing picked for Tap. A direction that isn't given stays neutral.
- **Keys and buttons use the full amounts.** No amount in between may give better results than those, beyond chance.
- **Keys pressed just after Space** count within the same 0.11 seconds.
- **With less motion** in the device's settings, the words carry the whole difference.

## Learning it

The first pitches teach tapping only, as today. After that, one hint at a time between pitches: "Flick up as you swing for a fly ball, or down for a grounder", later one for the side and one for hard. A hint goes once it was done, or after two showings.

## Difficulty

At level 1 a swipe does clearly what it says. At level 9, with a thumb that is off by 25 ms, timing moves the ball more than the swipe does. With exact timing the swipe works there too, so it becomes a reward for timing.

Hard is a little too good at level 9: as many solid hits as a tap and home runs from 3 to 5%, for misses from 35 to 40%. That is accepted in practice only. Real games need a mix that beats always swinging hard first.

## In this order

The owner decided on 2026-12-29:

1. **Now: up and down** (27.20), with the three finishes, the words, the keys and Tap's three choices for height. Until the rest is built, left, right and a longer swipe do nothing, no key, menu or hint offers them, and a diagonal counts by its height only.
2. **Later: left and right** (27.21), **then hard** (27.22). Both wait until the bat is a jointed body in the shared Rapier world (stories 18.37 and 18.48).

**Why these two wait:** The swipe says how he tries to swing. A jointed body decides how the bat then moves, with its own weight, joints and muscles. Side and hard depend on that the most, so their numbers would have to be tuned twice. The bat already meets the ball in Rapier today, so up and down needs nothing new there. Its limits are measured again once the jointed bat is in.

What is written here about side and hard is the plan for then. The rules stay, the numbers are starting points. If the trial in 18.48 ends with a no, the owner decides again whether to build them on today's bat.

## Out of scope

- Real games, leagues and stats. Practice only.
- A power meter, arrows on the field, numbers for angles, vibration, a slider for sensitivity, curved swipes, two fingers.
- A softer swing for a short swipe, checked swings and bunts by swipe.
- Changing how forgiving the timing is.

## How we know it works

- The ball is hidden after contact. Five people name the swing from the body in 8 of 10 swings.
- With a real thumb: at most 2% of taps read as a swipe, at least 90% of directions right, at most 5% hard swings by accident (all proposed).
- The owner says the swings look different.
