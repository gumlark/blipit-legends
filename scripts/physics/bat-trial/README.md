# Trial: bat on ball in Rapier

Can Rapier work out the blow as well as our own code does (`packages/engine/src/physics/sweptSwing.ts` and `impact.ts`)? Nothing in the game uses this folder. The plan is in `_bmad-output/planning-artifacts/one-physics-world`, the ball's own trial in [ball-trial](../ball-trial/README.md).

```sh
yarn tsx scripts/physics/bat-trial/compare.ts [games] [steps a second] [placed|stepped] [solver iterations]
```

It plays some simulated games, keeps every full swing that the engine asked about, and gives each to both. `swings.ts` holds the swings and today's answer, `blow.ts` the Rapier world.

## How it is put together

- **The bat is a free body** with the mass, balance and inertia of `impact.ts`, so its recoil comes out of Rapier. The hands lead it along its arc until the touch and then let go: a blow is over long before hands can push back.
- **Its wood is a row of short capsules,** 1 cm each, with the bounce of that spot. `impact.ts` has the same fall away from the sweet spot.
- **Grip** is multiplied by one plus the bounce, because Rapier limits friction by the stopping push alone.
- **The leather's spring** is the one thing we add. A ball that grips the wood gets 0.3 of the sideways push back. Rapier has no setting for that.

## What came out

1,282 swings from ten games on a cloud computer with Node 24. 943 touched the ball, and 574 of those were hit solidly to the front (over 25 m/s, within 45 degrees). Rapier minus today, for the usual hit and for the middle 90 of 100:

| Rapier starts at the moment of touch | Speed, m/s         | Up, degrees        | Side, degrees     | Spin, rad/s   | Time a swing |
| ------------------------------------ | ------------------ | ------------------ | ----------------- | ------------- | ------------ |
| 10,000 steps a second                | 0.36 (-0.1 to 1.4) | -0.2 (-3.3 to 2.9) | 0.4 (-5.5 to 5.7) | 0 (-80 to 67) | 0.8 ms       |
| 50,000                               | 0.09 (-0.2 to 0.8) | -0.2 (-1.8 to 1.2) | 0.1 (-2.9 to 3.3) | 3 (-22 to 42) | 0.7 ms       |
| 100,000                              | 0.05 (-0.2 to 0.7) | -0.2 (-1.4 to 0.7) | 0.1 (-2.0 to 2.4) | 3 (-14 to 42) | 0.7 ms       |

Today's code takes 0.03 ms. With about 130 swings a game, that adds about 0.1 s to a skipped game. The steps cost little, since the blow needs only a few of them.

**Letting the bat and ball run into each other doesn't work.** The blow then starts wherever a step ends, so its direction is off. In five games, of 464 balls that touch the bat today, Rapier lost 196 at 400 steps a second and 22 at 800. It lost none from 1,600 on, but added 23 to 33 brushes. Even at 3,200 steps the middle 90 of 100 spread over 18 degrees up and down, at 9 ms a swing.

**So:** find the moment of touch with Rapier's sweep, as the game does already, put both bodies there, and let Rapier work out the blow in very short steps.

**Without the spring** the usual hit had 59 rad/s less spin, and with the spring taken out of today's code too, the difference was 3. So nearly all of that gap is the spring.

## What this doesn't show

- It says how close Rapier is to our formulas, not to real hits. Those formulas follow published wood bat measurements, see `packages/engine/docs/pitch.md`.
- The query leaves out the pitch's spin, so every swing gets one of two usual spins, for both sides alike.
- Bunts, tips and a bat that breaks aren't in it. No season was played with it yet.
- Nothing was measured on a phone.
