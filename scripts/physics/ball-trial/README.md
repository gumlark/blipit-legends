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

On a cloud computer with Node 24, 671 balls from ten games, 459 of them without a home run, a ball over the fence or a foul out of play:

- **Speed.** 8 ms a ball at 50 steps a second, 13 at 100, 25 at 200 and 94 at 800. Today's code takes 0.4 ms. With about 67 balls in a game, that adds about half a second to a skipped game that takes about as long today. Most of a path is worked out for nothing, since fielders pick the ball up long before it stops.
- **Steps.** 50 a second land within half a meter of 800, once the ball may spin freely.
- **In the air** both agree: landing within 0.7 m and 0.03 s for the usual ball of each kind.
- **On the ground** the usual ball stops within 2.5 m of today's. Hard, low ground balls differ most: 5 in 100 stop at least 23 m shorter, because Rapier lets a ball slide until it grips, while our code sets it rolling at once for free.
- **Bounce, friction and damping alone aren't enough.** A ball can't lose more than about a third of its speed on hard ground, but real grass takes more than half. Balls then stop 7 to 15 m too far.
- **Soft grass** can take the measured share, but the result changes with the length of a step up to 4,000 a second, and one hop costs 4 to 90 ms or more. Good for a close-up, not for deciding a play.
- **So:** Rapier for the flight, touches, bounce, friction and spin, and one property of each surface for the speed that yielding ground takes.

No measured roll of a baseball on grass was found, so 4.2 m/s each second stays a guess in both.
