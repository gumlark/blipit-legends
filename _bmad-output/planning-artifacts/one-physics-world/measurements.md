---
title: "One physics world: measurements"
created: 2026-12-29
updated: 2026-12-29
status: in progress on the branch `next`
---

# Measurements, December 29, 2026

**Limits of all of these:** one cloud computer with 4 cores, Node 24 and headless Chromium, single runs or medians of three. No phone, no Firefox, no Safari. A phone may be 4 to 6 times slower; that is an assumption. Rapier 0.21.0. The scripts were throwaway ones and aren't in the repository; step 4 brings proper ones.

## A game today

- 0.4 to 0.6 s for a whole game once warm, outside the test runner, with about 300 pitches and about 65 balls hit, fouls included.
- Rapier's share is about 4%: 19 ms of shape casts and 43 ms of body profiles in a game of about 1.5 s inside the test runner (mean of 16 games).
- One batted ball in our code: 0.6 to 3.4 ms.

## Stepping one Rapier world through a 6-second play

| World                              | Steps a second | Normal build, ms | Deterministic build, ms | SIMD build, ms |
| ---------------------------------- | -------------- | ---------------- | ----------------------- | -------------- |
| Ball and park                      | 400            | 73               | 57                      | 52             |
| Plus 13 players of 14 moved shapes | 400            | 316              | 293                     | 237            |
| Plus 13 players of 14 moved shapes | 100            | 78               | 81                      | 65             |
| Plus 13 jointed bodies             | 100            | 278              | 298                     | 197            |
| Plus 13 jointed bodies             | 400            | 878              | 879                     | 754            |

A single shape cast against a world of about 240 shapes takes about 2 microseconds.

Rapier's README says that the normal build doesn't guarantee equal results on every platform, and that the deterministic one does. The deterministic build wasn't slower here.

## The same six hits, our code and Rapier's solver

Both with our air and turf loss, no wind, grass everywhere and no wall in reach. First landing / where the ball stops, in metres.

| Hit      | Ours        | 100 steps a second | 200         | 400         | 800         | 2,000       |
| -------- | ----------- | ------------------ | ----------- | ----------- | ----------- | ----------- |
| Grounder | 6.5 / 70    | 7.0 / 50           | 6.6 / 50    | 6.6 / 57    | 6.6 / 66    | 6.5 / 66    |
| Chopper  | 1.9 / 27    | 2.0 / 24           | 2.0 / 26    | 1.9 / 31    | 1.9 / 31    | 1.9 / 31    |
| Liner    | 72.5 / 98   | 66.8 / 91          | 72.9 / 98   | 72.8 / 103  | 72.8 / 103  | 72.9 / 103  |
| Gapper   | 110.8 / 125 | 99.2 / 114         | 107.5 / 124 | 111.2 / 128 | 111.2 / 129 | 111.2 / 128 |
| Fly      | 109.6 / 121 | 103.0 / 115        | 106.3 / 120 | 110.0 / 122 | 110.0 / 125 | 110.0 / 128 |
| Pop-up   | 51.5 / 58   | 59.9 / 68          | 57.7 / 66   | 52.0 / 60   | 51.8 / 59   | 51.9 / 62   |

At 800 steps a second the ball stops 2 to 5 m away from where ours does. Six made-up hits aren't a sample, and neither side is known to be the truth.

## Why the solver was slow, and what helps

Same six hits, medians of five, deterministic build, ground only. A second session on the same computer.

|                               | 800 steps, as above | 100 steps    | 100 steps, spin kept by us in the air | The same, 800 near a touch |
| ----------------------------- | ------------------- | ------------ | ------------------------------------- | -------------------------- |
| Time for one hit, ms          | 40 to 74            | 4 to 10      | 4 to 10                               | 7 to 15                    |
| First landing, away from ours | up to 0.4 m         | up to 11.6 m | up to 0.8 m                           | up to 0.7 m                |
| Grounder stops at (ours 70)   | 66                  | 50           | 47                                    | 46                         |
| Fly stops at (ours 121)       | 125                 | 115          | 122                                   | 124                        |

- After one step a spin of 260 radians a second is 39 at 50 steps a second, 79 at 100, 157 at 200, and still 260 at 400. That is a limit of an eighth of a turn per step.
- "Spin kept by us" also takes the air force in the middle of a step and corrects the position by half a step.
- Where a step's time goes: about 5 to 7 millionths of a second for Rapier with only the ground, 12 with 60 wall pieces, 52 with 182 body shapes as well. Reading and setting values takes 0.4, our air formula 0.1.
- One variant with 50 steps a second in the air lost the spin of the pop-up right at the start, so its numbers aren't used.

Removing our two ground formulas, 800 steps a second, where the ball stops in metres. "Still rolling" means after 20 seconds.

| Hit      | Ours | Rapier with both | Without the turf loss | Without the roll formula | Without both       | Without both, damping 0.6 on the ground |
| -------- | ---- | ---------------- | --------------------- | ------------------------ | ------------------ | --------------------------------------- |
| Grounder | 70   | 66               | 91                    | 218, still rolling       | 256, still rolling | 71                                      |
| Chopper  | 27   | 31               | 71                    | 129, still rolling       | 219, still rolling | 66                                      |
| Liner    | 98   | 103              | 123                   | 209, still rolling       | 251, still rolling | 122                                     |
| Gapper   | 125  | 128              | 147                   | 188, still rolling       | 240, still rolling | 153                                     |
| Fly      | 121  | 123              | 135                   | 160, still rolling       | 199, still rolling | 143                                     |
| Pop-up   | 58   | 59               | 65                    | 76, still rolling        | 98, still rolling  | 71                                      |

## Hair and soft bodies, ms a picture

Moving heads at 60 pictures a second. A picture has 16.7 ms for everything.

| Setup                          | Soft ropes | Jointed links |
| ------------------------------ | ---------- | ------------- |
| 1 head, 10 strands of 8 points | 1.24       | 0.33          |
| 1 head, 4 of 5                 | 0.16       | 0.08          |
| 18 heads, 4 of 5               | 2.23       | 1.13          |
| 18 heads, 3 of 4               | 0.84       | 0.57          |
| 18 heads, 1 of 4               | 0.12       | 0.20          |

Those had only a ball for the skull. Jointed links with simple shapes for head, neck, shoulders and back, wind, and springs at the joints:

| Setup                              | Mean | 95th percentile |
| ---------------------------------- | ---- | --------------- |
| 3 full heads (5 chains of 4 links) | 0.42 | 0.54            |
| 2 full heads and 16 with one chain | 0.81 | 1.17            |
| 18 full heads                      | 2.53 | 3.29            |

All heads in one world against a world for each head, in a later run: 0.72 against 1.03 for 2 full heads and 16 with one chain, 2.32 against 3.08 for 18 full heads.

A soft net of 20 by 20 points took 1.2 ms, one of 40 by 40 4.2 ms. How the hair looks wasn't judged.

## The engine in a worker

Today's engine with Rapier, bundled without changes into a module worker.

| Run                                                   | Total  | Longest freeze of the page |
| ----------------------------------------------------- | ------ | -------------------------- |
| 6 games on the page, without the pauses the app makes | 3.75 s | 3.67 s                     |
| 6 games in one worker                                 | 3.38 s | 8 ms                       |
| 12 games in one worker                                | 5.22 s | 38 ms                      |
| 12 games in two workers                               | 3.95 s | 10 ms                      |
| 12 games in three workers                             | 3.78 s | 19 ms                      |

- A hash of every event was the same for the 6 games on the page, in the worker and in Node, and for all 12 games however many workers there were.
- The app itself pauses every 30 ms, so a player doesn't see a freeze of 3.67 s today. How smooth the page feels then wasn't measured.
- Rapier loaded in under 0.1 s in the worker. A game's setup is about 25 KB. The size of the result wasn't measured.

## Rapier's ball in the game

Measured on the branch for 18.41, on the same cloud computer.

- **Steps.** 50 a second in the air and while rolling, 200 when the ball is near something to hit, 1,600 right before it meets something that moves. Which step is used is part of the result, so a change to it needs a new `ENGINE_VERSION`.
- **Friction in a blow.** Rapier limits friction by the push that stops the ball and leaves out the push of the bounce. The grip is therefore multiplied by one plus the bounce of both. Hops then keep the speed that measured ones do.
- **Rolling.** Without Rapier 1071 a rolling ball sank into the ground and stopped early.
- **250 pieces of wall** took 39 ms a hit, and 15 ms once pieces far from the ball were passed over by a sphere around each. The path stayed the same to the last digit.
- **600 games against 600.** All 22 numbers were within 3 standard errors. Hits (15.87 against 16.57 a game, 2.6) and double plays (1.31 against 1.50, 2.8) were close to it, so they are counted again with the new walls and seats.
- **A skipped game** took 1.3 s before the last fixes, against 0.7 s with our formulas. A pitch in a watched game: median 1.6 ms, the worst 96 ms.
- **Worlds in one whole 3D game.** Without Rapier's ball: 7 while loading, 6 more for each different body build, none in play. With it, one more for each ball worked out, 66 in that game, each freed at once.
- **Things rarely struck.** A base in about one game of two or three; a mask, by a foul, in about one of eight.
