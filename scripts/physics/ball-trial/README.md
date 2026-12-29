# Trial: a batted ball in Rapier

Can Rapier move the ball as well as our own code does (`packages/engine/src/physics/spinningPath.ts`)? Nothing in the game uses this folder. The plan is in `_bmad-output/planning-artifacts/one-physics-world`.

Build Rapier first, see `../rapier-build/README.md`. Then:

| Command                                                  | What it shows                                                                                         |
| -------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `yarn tsx scripts/physics/ball-trial/compare.ts [games]` | Every ball hit in some simulated games: today's path against Rapier's at 50 to 800 steps a second     |
| `yarn tsx scripts/physics/ball-trial/grass.ts`           | One hop on a soft patch of grass, against the measured speed                                          |
| `yarn tsx scripts/physics/ball-trial/others.ts`          | A kickball and a bowling ball in the same world                                                       |
| `clips/paths.ts`, then `clips/film.mjs`                  | Films of six balls in the game's park, today's path above and Rapier's below. Steps are in the script |

## How it is put together

- `things.ts`: what a ball or a surface is made of. A new kind of ball is one more entry.
- `flight.ts`: one ball in a Rapier world. Rapier moves it, finds each touch and works out bounce, friction and spin. We add the air's push at every step, and the speed that yielding ground takes.
- `park.ts`: the engine's own park as surfaces and wall pieces.
- `launches.ts` and `hits.ts`: balls that were really hit in simulated games.

## What came out

On a cloud computer with Node 24, 671 balls from ten games, 457 of them without a home run, a ball over the fence, a foul out of play or a fly off the wall:

- **Speed.** 14 ms a ball with 50 steps a second in the air and 200 on the ground; 78 ms with 800 all the way. Today's code takes 0.4 ms. With about 67 balls in a game, that adds almost a second to a skipped game that takes about half a second today. Much of a path is worked out for nothing, since fielders pick the ball up long before it stops.
- **Steps in the air.** 50 a second land within half a meter of 800, once the ball may spin freely.
- **Steps on the ground.** A rolling ball turns by several radians in a 50th of a second. Rapier then lets it sink into the ground by up to 3 cm and settle at the wrong speed. With 200 steps a second it ends its slide within 5% of the right speed.
- **The steps are part of the rules.** The ground isn't settled at 200 steps: with 800 the usual ground ball stops 3.8 m shorter than today's instead of 2.5, and 5 in 100 at least 25 m instead of 18. So the number of steps is fixed like any other number of the engine, and changing it needs a new engine revision.
- **In the air** both agree: landing within 0.7 m and 0.03 s for the usual ball of each kind.
- **On the ground** the usual ground ball stops 2.5 m shorter than today's, others within 1 m. 5 in 100 ground balls stop at least 18 m shorter, because Rapier lets a ball slide until it grips, while our code sets it rolling at once for free.
- **Infield plays** should hardly change: ground balls reach 35 m, about where infielders stand, at the same time as today (median 0.02 s apart, 90 in 100 within 0.1 s). The difference is in how far they roll after that.
- **Against real games: open.** No published measurement of how far a baseball rolls was found, only of a single hop. Three hard, low hits were timed by frame in a video of a real season, with the fielder's place estimated within about 6 m: 116 mph, 3.45 s to 79 m; 118 mph, 3.35 s to 87 m; 117 mph, 2.65 s to 82 m. Their launch angles and spins aren't known, and the answer depends on them. At 117 mph without spin, today's path takes 2.5 s to 84 m when hit 3 degrees downward and 3.0 s at 6 degrees upward, Rapier's 3.2 s and 3.1 s. So two of the three look more like Rapier's, but that proves nothing.
- **Not in the trial: wind.** `flight.ts` has none, and `compare.ts` gives both balls calm air. The game's ball needs it.
- **Bounce, friction and damping alone aren't enough.** A ball can't lose more than about a third of its speed on hard ground, but real grass takes more than half. Balls then stop 7 to 15 m farther than today's.
- **Soft grass** can take the measured share, but the result changes with the length of a step up to 4,000 a second, and one hop costs 4 to 90 ms or more. Good for a close-up, not for deciding a play.
- **So:** Rapier for the flight, touches, bounce, friction and spin, and one property of each surface for the speed that yielding ground takes.

How fast a rolling ball slows down, 4.2 m/s each second, stays a guess in both.
