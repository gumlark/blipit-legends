---
title: "Swings shaped by your swipe: architecture"
created: 2026-12-29
updated: 2026-12-29
status: up and down approved by the owner on 2026-12-29, being built; left and right and hard wait for the jointed bat
---

# Architecture: swings shaped by your swipe

What a player gets is in the [game design](gdd.md). Built on batting practice (pull request 677, merged on 2026-12-29) and pull request 688, which changes some of the files named here. Read at 677's commit c351bb70 and 688's change to `battingRound.ts`; check again before building.

## Decisions

| #   | Decision                                                                               | Why                                                                                             |
| --- | -------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| 1   | The touch fixes `at` for good. The finger only fills a small buffer until the crack    | Timing never gets harder, and nothing depends on the frame rate                                 |
| 2   | One `SwingShape` is frozen at the crack, and the engine answers once                   | An answer took about 68 ms on a test machine, and a flick pays for two today                    |
| 3   | The engine gets an optional `shape` in degrees and shares, not pixels                  | The app reads fingers, the engine knows bats                                                    |
| 4   | Without a `shape` the engine runs exactly today's sums and draws                       | League games and saves stay the same, seed for seed                                             |
| 5   | The bat's path is recorded for every shaped swing, also a miss                         | Picture, words and ball read one record                                                         |
| 6   | The finish follows the shape that was asked for. Around contact the recorded bat rules | A hitter who tries to lift finishes high, even if he tops it. The bat never lies about the ball |

## Data

```ts
/** What a person asked of the swing. Left out by the computer's hitters. */
interface SwingShape {
  /** Degrees added to the way the bat climbs. -10 to 5. */
  loft: number;
  /** Degrees the bat is ahead, toward the hitter's own pull side. -8 to 8. */
  pull: number;
  /** 0 for a normal swing, 1 for as hard as he can. */
  effort: number;
}
```

- `SwingAnswer` in `packages/engine/src/contract/seats.ts` gets `shape?: SwingShape` for `swing: true` and `"check"`. A held-up swing keeps it but never uses it.
- `isValid` (`steps/decide.ts`) and `isSwing` (`save/index.ts`) refuse numbers that aren't finite or are out of range. A missing `shape` stays valid. Rounded to 0.01 where `atThePlate` rounds `at` today, before it is planned and recorded.
- The `swing` event gets `bat?: { pivot, direction, angularVelocity }`, taken at the moment `at`, only when there is a `shape`. Practice always sends one, all zeros for a tap.
- The app turns "right on the screen" into the hitter's own side in one place. The camera stands behind the plate, so right on the screen is right field.

## Engine

In `planBat` (`packages/engine/src/physics/sweptSwing.ts`):

- **Loft** is added to `attack`. The aim stays on the ball. In practice the offsets of `RAISED` for lift and low go, and the one for level stays for every swing.
- **Pull** is added to `turn`. Turning about a tilted axis also changes the height, so the climb is solved again, for the requested pull only and never for the random part. With `h` the pull, `t` = 30 degrees and `a` = 10 degrees plus the loft:

  ```
  R      = hypot(cos h, sin t * sin h)
  attack = asin(sin a / R) - atan2(sin t * sin h, cos h)
  ```

- **Effort** adds up to 2.5 m/s to the bat and moves the sweet spot by two normal draws, 8 mm up or down and 20 mm to the side at full effort. The draws have keys of their own and are made only for an effort above 0, so no other draw changes. The solver still decides what is hit. The millimetres are a calibration, and the engine's docs say so.
- `sweptSwingAt` returns early when a swing is more than 0.08 s off. The bat is planned before that, or the worst misses have nothing to show.
- `swingAt`, the older way without physics, ignores the shape. Practice always has physics.
- All zeros must take the same path as no shape: same launch, to the last digit. Then `ENGINE_VERSION` stays. If a check shows any other game changing, it is an engine change like any other.
- `math.ts` has no `asin` yet. It needs one that is the same on every device, like the others there. The trial used the built-in one.

## Reading the swipe

A new pure function beside `words.ts`, tested without a screen: points with times in, `SwingShape` out.

- It takes the last point at or before the crack, by the events' own times (`timeStamp`), never by summing up frames. Coalesced points serve that cut and the drawn line.
- Start to end counts, not the way between, so a tremor adds nothing.
- 14 px off, even growth to 70 px, 90 to 160 px for effort, 20 degrees to snap. All in one place, since the owner's phone will change them.
- `pointercancel` before the crack is a tap; after it, nothing. A second finger is ignored, as now.
- A swipe belongs to the pitch it started on.

## The round

`BattingRound` (`src/features/practice/utils/battingRound.ts`):

1. `swing()` fixes `at` and starts the downswing in the picture. No engine yet.
2. Until the finger is lifted or 0.11 s of the viewer's time have passed, the ball waits just before the bat, as today. The hitter's body has a clock of its own and moves from the load to the slot, the pose that every swing goes through (`before(0.066)` in `clips/batting.ts`).
3. At the crack the shape is frozen, the engine answers once, and the bat goes through in about 40 ms (proposed). A tap takes the same way, when the finger is lifted.
4. The difference between the slot and the recorded swing fades over those 40 ms. Never a cut.

`steer()` no longer asks the engine. In #705 it only says that the finger has decided. `isSwinging` (688) already ends the drawn line there. If the answer takes longer than 8 ms on the owner's phone (proposed), it moves to a worker or is prepared in the wait. The frame at the crack must not stall: measure first.

## The picture

- `SwingAim` in `packages/scene3d/src/motion/clips/shared.ts` stays for games. Practice passes the shape as a second input that sets the finish.
- **Before contact:** parameters in today's clip. **After it:** new finishes for high and low, later for the other field and for hard, blended by their keys. Pulling today's finish 30 cm up would send the hands through the neck.
- `pulled()` and `underneath()` in `pitchSequence.ts` read where the ball went. They stay for games without a shape.
- Within 10 ms of contact the recorded bat rules completely, then fades out over 80 ms (proposed) instead of 45.
- `missWith()` moves the bat until there is daylight. With a recorded bat it isn't used, so a near miss may look near.
- A miss is drawn at the time of the tap, while the engine uses the forgiven time. The drawn time stays, and only the shape of the bat comes from the engine.
- `staysIn()` passes only side and style to `bat_recover`, which starts from the old finish. The shape has to go along, and later into `bat_drop_run` for real games.
- `stepAim()` rounds to halves. Shapes need quarters.
- A hitter whose habit is to let go with the top hand keeps both hands on for low swings.

## Order of merging

On top of 688. One pull request each:

1. **One answer at the crack:** the buffer, times from the events, the downswing. The three heights stay as they are. Built in [#705](https://github.com/gumlark/blipit-legends/pull/705).
2. **Up and down:** `shape.loft`, the recorded bat, the finishes, words, keys and Tap. **The owner plays this one.**

Waiting for the bat as a jointed body in the shared Rapier world (18.37 and 18.48), decided by the owner on 2026-12-29:

3. **Left and right.**
4. **Hard.**

Keys, buttons and spoken words come inside each, never after.

## Until the jointed bat is there

- The first two steps build only `shape.loft`. `pull` and `effort`, their draws, the solved climb and `asin` come with their own stories. A field that is added later may be missing, so old records stay valid.
- The formulas above for pull and effort fit today's bat, which follows a fixed path. With a jointed bat, pull and effort become targets for its joints and motors, and what comes out is measured, not solved. The formulas then serve as a comparison, or as the way to build it if 18.48 ends with a no.
- `SwingShape`, the reader of the swipe and the recorded bat are the seam: the jointed bat takes the same shape in and gives the same record out. Loft is measured again when it arrives.

## Later, in real games

The shape is part of the answer that a game records, so saving and replaying need nothing more. Missing for real games: always hard and always one side must not beat a sensible mix ([test plan](test-plan.md#before-real-games)), and the wait at the ball has to fit story 27.1.
