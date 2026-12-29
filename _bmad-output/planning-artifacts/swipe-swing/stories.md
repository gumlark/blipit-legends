---
title: "Swings shaped by your swipe: stories"
created: 2026-12-29
updated: 2026-12-29
status: up and down approved by the owner on 2026-12-29, being built; left and right and hard wait for the jointed bat
---

# Stories: swings shaped by your swipe

Part of Epic 27, play it yourself. 27.20 is built now. 27.21 and 27.22 wait for the bat as a jointed body in the shared Rapier world (18.37 and 18.48), as the owner decided on 2026-12-29. Limits are in the [test plan](test-plan.md). All of it depends on 27.14, is built on top of 27.19 (pull request 688) and 27.23 (694) and belongs to "Plan live pitching and swinging".

## 27.20: Swipe up or down for an uppercut or a chop

As a player in batting practice, I want the height of my swipe to set how steep he swings, so that the swing is mine and looks like it.

1. **Given** a pitch on its way, **when** I touch, **then** the time of the swing is fixed, and nothing I do afterwards changes it.
2. **Given** my finger is still down, **when** the bat cracks or misses, **then** the swipe ends, the line stops, and later movement changes nothing.
3. **Given** a move of less than 14 px, **then** the result is exactly that of a tap.
4. **Given** a longer swipe up or down, **then** the swing is steeper or flatter by its length, up to the limits.
5. **Given** a hit, a foul or a miss, **then** the hitter finishes high, level or low as I asked, with no jump, for right- and left-handed hitters.
6. **Given** the bat meets the ball, **then** bat and ball are in the picture where the engine recorded them.
7. **Given** any swing that wasn't plain, **then** the words say what I asked for, the timing and the result, the same on screen and for a screen reader. They never claim that the ball obeyed when it didn't.
8. **Given** a keyboard, the Swing button or only taps, **then** the same swings are there through the arrow keys, and through Up, Straight and Down under Tap, which is remembered (27.24).
9. **Given** Tap is chosen instead of Flick, **then** a finger that moves changes nothing, and the swing is the one that was picked.
10. **Given** a game without a shape, **then** every event is the same as before.
11. **Given** a swipe to the side or a very long one, **then** only its height counts, and nothing on screen promises more.

Tasks: one answer at the crack (a pull request of its own, [#705](https://github.com/gumlark/blipit-legends/pull/705)) · read the swipe · `shape.loft`, checks and the recorded bat · high and low finishes, recovery · words, keys, Tap, hint · help page and `docs/pitch.md` · measure on the owner's phone.

## 27.21: Swipe left or right to aim

As a player in batting practice, I want him to try to hit to the side I swipe to, so that I can aim.

1. **Given** a swipe to the right, **then** more balls go to the right of the screen, for a right- and a left-handed hitter.
2. **Given** a swipe only to the side, **then** the ball goes as high as with a tap, within the limit.
3. **Given** a diagonal, **then** height and side both count.
4. **Given** a swipe within 20 degrees of straight up, **then** it doesn't aim to a side.
5. **Given** Android's back gesture takes a swipe near the edge before the crack, **then** it is a tap, and practice stays open.
6. Hips and chest show the side. Words name the side the ball went to, for every hit and foul.
7. Arrow keys left and right, and a choice under Tap, do the same.

Depends on 27.20, 18.37 and a yes in 18.48. Before it is built, the amounts are measured again with the jointed bat.

## 27.22: Swipe big to swing hard

As a player in batting practice, I want a big, quick swipe to swing harder, so that I can go for the fence and risk something.

1. **Given** a swipe of more than 90 px before the crack, **then** he swings harder by its length, up to the limit.
2. **Given** a hard swing, **then** the ball leaves faster when he gets it, and he gets it cleanly less often. The timing is as forgiving as before.
3. **Given** a long but slow swipe, **then** it isn't a hard swing.
4. The body shows it: a faster finish, lower hips, a late sway, on a miss too.
5. Shift, and Hard under Tap, do the same.
6. It isn't offered in real games until the checks for them pass.

Depends on 27.20, 18.37 and a yes in 18.48. After 27.21. Whether hard still needs the added scatter of the [architecture](architecture.md#engine) is open: a bat with real weight may pay that price by itself.

## Not part of these

Anything in real games (27.4 and later), checked swings and bunts by swipe, a round for high scores (27.16).
