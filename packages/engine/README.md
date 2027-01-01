# `@blipit/engine`

Batting practice can supply a measured middle swing for one session. The provider builds a timed stroke from the lower grip and barrel. Only the collision solver sees the ball in flight. A measured miss stays a miss. Games and standard practice keep their usual swing.

One baseball game, pitch by pitch. Every player decides and moves, and the result follows from that. It never rolls "single" and then makes up a play to match.

> The app uses this engine for watched and skipped games. See [how the app connects it](../../docs/architecture.md#the-engine-plugged-in) and the [original requirements](../../_bmad-output/planning-artifacts/new-engine/prd.md).

- [How a pitch works](docs/pitch.md) and [pickoffs before delivery](docs/pitch.md#pickoffs)
- [How a play works](docs/play.md)
- [Who decides](docs/decisions.md): managers, players, questions, and orders

## What it is for

It takes two team sheets, the rules, and a seed, and plays the game: pitches, swings, calls, the ball in flight, nine fielders, the runners, the rulings, the box score, and the decisions of both managers. The same setup and the same answers give the same game on every device.

It knows nothing about seasons. A league's schedule, standings, and rest between games are in [`@blipit/league`](../league/README.md).

## What it must not do

ESLint checks these rules (`eslint.config.mjs`):

- **Import nothing from outside `packages/engine/src`.** No app code, no other package, no library.
- **Use no page, storage, clock, or network.** Times and IDs come in with the setup.
- **Never call `Math.random()`.** Chance comes from `draw()` in `src/random`.
- **Never use `Math.sin`, `Math.exp`, `**`, and the like.** Browsers can differ in the last digit, and then the same seed gives two different games. Use `src/math`.

Two more rules that no tool checks:

- **No wording.** Events hold facts. The app writes the play-by-play.
- **Nothing beside the events.** The box score, the screens, and the 3D picture read the event list, so a new fact has to become an event.

## How to use it

```ts
import { advance, createGame, keepUp, startRunning } from "@blipit/engine";
import { testSetup } from "@blipit/engine/testing";

// A ready-made game between two average teams. The app makes its own `Setup`.
let running = startRunning(createGame(testSetup(42)));

// Move the game on by one pitch.
running = keepUp(running, advance(running.game, { until: "pitch" }));
console.log(running.current.map((event) => event.type));

// Play the rest. Nobody holds a seat, so the computer decides everything.
running = keepUp(running, advance(running.game, { until: "final" }));
console.log(running.book.teams[0].runs, running.book.teams[1].runs);
```

| Function                                          | What it does                                                                                                                                                                                                |
| ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `createGame(setup)`                               | A game before its first pitch. Throws when a team sheet or the plate umpire is wrong, or a player is on both teams.                                                                                         |
| `advance(game, { answer, orders, until })`        | Moves the game on and returns `{ game, events }`. It stops at `until`, or sooner when a person has to answer. It never changes the game passed in.                                                          |
| `startRunning(game)`, `keepUp(running, advanced)` | Keeps the game, its box score, and the events of the current half inning together. `closed` has the half innings that ended in that step, for the app to file away. Adding the same step twice is harmless. |
| `saveGame(running)`, `openSaved(saved)`           | See [Saving](#saving).                                                                                                                                                                                      |
| `openBook(setup)`, `writeBook(book, events)`      | The box score alone, made from events and nothing else.                                                                                                                                                     |
| `workloads(book)`                                 | Who pitched, how many pitches and outs, and who started. A season uses it for rest.                                                                                                                         |
| `readySpots(game)`                                | Where the fielders wait for the next pitch, in metres, shifted or not. For a picture between two pitches; everything that happens during one is in the events.                                              |
| `sheetProblem(sheet)`                             | What is wrong with a team sheet, or `null`.                                                                                                                                                                 |
| `seatKey(seat)`                                   | A seat as text, as listed in `game.held`.                                                                                                                                                                   |

`until` is `"now"` (take the answer and orders, don't move), `"tick"`, `"phase"`, `"pitch"`, `"half"`, or `"final"`.

**Ratings** run from -20 to 20 around an average player at 0. The team editor uses 0 to 100, so whoever makes the team sheet converts them. The app does that in `src/features/gameplay/engineAdapter/teams.ts`.

**Units** are metric: metres, seconds, metres a second. On the field, `x` grows toward first base and `z` is negative toward center field. At the plate, the strike zone runs from -1 to 1 both ways.

### Fielding measurements under test

The fielding trial measures standing and kneeling release height in metres at peak forward hand speed on the recorded rig. It uses the same response for either throwing side because the rig is mirrored. With no usable frame, keep the old standing or kneeling height.

The glove trial keeps the leather and padding fixed. Only the effective mass and inertia behind them vary with player weight and height. The 84 kg, 183 cm reference preserves the current glove. This is an estimate for comparing the same impact in Rapier. Neither measurement changes decisions or the live simulation yet.

### Rapier in the game

The app loads the shared Rapier solver and passes its synchronous `sweepSphereCapsule` method, `flyBall`, which [moves a batted ball](../physics/README.md), `strike`, the blow of bat on ball, `flyInto`, the ball in a glove, `meet`, whether a glove touches a runner, two sampled `tagArm` motion curves and a [movement profile](../../docs/realism-body-rig.md) with a `bodyFor` lookup for measured players through `advance(game, { until, physics })`. Supply that port on every call, including watched games, skipped games and after reopening. The engine stores only baseball data. Only comparisons and unit fixtures may omit `physics`. A production startup failure leaves the game available for retry. See [pitch and bat](docs/pitch.md#moving-bat) and [flight after contact](docs/play.md#when-the-launch-has-spin).

Use `loadGamePhysics()` from the app adapter for the same joint motion as live games. The testing helpers accept this option too. Use `playGame(setup, { physics })` for a whole game or `tally.play(setup, physics)` for each seed in a `SeasonTally`.

For 3.0, [engine revision 8](../../docs/realism-game-balance.md) adjusts the aim of computer batters before contact. The simulation keeps the same random draws for that read. Compare team-game rates and plate-appearance rates separately when tuning.

Revision 10 records the batter’s first shoe contact with the near edge of first base. This can turn a close double play into a fielder’s choice. Games started or last played on revision 9 keep their recorded plays. The first resume adds revision 10 to the engine history. The save format is unchanged.

Revision 12 narrows how much an outfielder’s turn before a throw differs from play to play (`turnSpread`). Before, one throw in ten after a run left the hand two seconds or more after the catch. Outfielders also start about 11 feet deeper, at the 305 feet the majors average, runners count the thrower's windup after his turn, and batters go for three with less time to spare. An outfielder also takes an angle that leaves him a moment to spare on a ball that has come down: he used to run for the first spot he could only just reach, and it rolled by him.

Revision 13 adds checked swings and foul tips. A batter who has started may see late that the pitch is off the plate and answer `{ swing: "check" }`. How far the bat came around, `check.reach`, is luck, with less of it for a better contact hitter, and the umpire rules whether he went (`ruleOnCheck`). The plate umpire rules on the offer and, if the batter held up, the pitch. Only after a ball can the catcher or manager ask through home. The call records the request in `check.appeal` and the answer in `check.by` and `check.went`. The answer settles the count once, with runners still live. The reach and each observer’s keyed estimate stand in for a view of the bat. A ball that only brushes the bat and goes straight back is a foul tip: the `call` event says `swingingStrike` with `tip: true` when the catcher holds it, and the ball is live. If he drops it, it is a foul. Every foul now has a launch, in `playOver` or in `deflection`. Batters swing a little more to make up for those they hold back, and fielders make about 6% fewer mistakes, because runners on more bases had raised the number of errors over the majors.

`PitchPlan.forced` names a pitch from `physics/forcedThrow.ts` that muscles and fingers threw, worked out offline. Speed and spin are the throw's own. The pitcher aims it by which way he faces and how far he bends over his front foot. Batting practice asks for one; in a game with physics every pitcher throws his own.

Revision 14 lets Rapier move every batted ball: air, hops, rolling and walls. See [`@blipit/physics`](../physics/README.md).

Revision 17 lets Rapier work out the blow of bat on ball. A struck bat now also tips along its own length, so mishits leave with up to a sixth more sidespin. Off the side of the wood, nine in ten balls leave within 0.2 m/s and half a degree up or down of the formula it replaces; off the round tip the two differ more. The formula is still there for ports without `strike`.

Revision 18 lets Rapier move throws and dived-for balls into [the glove](docs/play.md#the-glove). A weak or late hand lets a hard ball jump out. About 5 throws in 1,000 are dropped; before, hardly any were. Errors come to 0.50 a team and game, against 0.51 in the majors.

Revision 19 lets flies and line drives land in the same glove. A ball that jumps out stays in the air, so a teammate can still catch it.

Revision 20 puts the pitcher in the way of [a ball hit back at him](docs/play.md). Before, it went through him.

Revision 21 tags a runner with the glove itself, shut around the ball, instead of a ball of its size. About 3 tags in 100 come out differently.

Revision 22 lets the ball hit everything that stands in the park: the wall and what is behind it, the foul poles, the backstop and the net.

Revision 23 gives a hand time to get back to a ball that jumped out of its glove: 0.2 seconds to see it, then 4 metres a second, for as far as an arm can go. Before, a first baseman could have it again 0.6 seconds later on the ground two metres away.

Revision 24 has a sliding or running player touch the base where it lies in the ballpark. All of first and third is in fair ground, so their near side is 9 inches nearer than it was, and home plate has its real five sides.

Revision 25 has the catcher drop to his knees for a pitch in the dirt and block it with his body, so fewer get away.

Revision 26 lets Rapier move [throws, pickoffs and loose balls](docs/play.md), where a formula without spin or drag did before. A throw can bounce off a runner now, so fielders throw past him or step aside first. Batters also track a pitch a little better, see [the balance notes](../../docs/realism-game-balance.md).

Revision 27 has a ball that jumps out of a glove on its own from where and when it leaves the leather, about 0.05 seconds after the touch.

Revision 28 has the computer's hitters put a small misread right and stay fooled by a big one, and swing a little slower. Grounders, line drives, flies and pop-ups come in the shares of the majors, see [the balance notes](../../docs/realism-game-balance.md). A person's bat is as fast as before.

Revision 29 has every pitcher in a game throw his pitches by the forces worked out in `physics/forcedThrow.ts`, picked by his arm slot. His own grip, one of up to five in `physics/otherGrips.ts`, comes from who he is and his movement rating. Release, speed and spin come from that throw, and the flight follows from them. His ratings and how tired he is say how strong the arm is and how far he misses his aim. A throw, a pitch or a loose ball that ends up in a dugout or among the seats is dead (`ballOver`, `outOfPlay`), and the runners get the bases that the rules give.

Revision 30 settles the bases of everybody on a dead ball before the first runner moves, holds each behind the one ahead of him, and lets a runner keep a bag that he reached by the rules before a bobbled fly was held. A runner who crossed the plate too soon on a caught fly scores again when the throw home is lost in a dugout, and a wild throw that would have beaten the batter to first is an error, not a hit, wherever it ends up. It also has the catcher and the plate umpire in a new mask. The helmet under it is up to 2 cm bigger and has a short bill at the back, and `physics/headgearPoints.ts` follows its shape, so a foul tip can meet it a little earlier or come off it another way. A foul tip that the catcher gets to and drops has `unheld` on its `call`. `offTheMitt` then gives the way of the ball for the picture: into the mitt where the pitch was going, out of it again as the leather sends it, and down off his chest or his mask. It is a foul the moment he doesn't have it, so the game goes on exactly the same without that.

Revision 31 has a batting helmet that fits: 2 cm narrower and closer behind the head, and so is the one under the catcher's and the plate umpire's regular mask. `physics/headgearPoints.ts` follows its shape, so a ball that only just met it can miss it, or come off it another way.

Revision 33 records the checked-swing change in #989. Only a ball can lead to a request for help. The same seed can now produce a different call, count or runner outcome. A game saved in format 2 keeps its starting revision and records the new one in `continuedBy` when play resumes.

The experimental `physics/measuredSwing.ts` consumes a fixed plan in field coordinates. Each interval moves the pivot in metres per second and turns the bat in radians per second. The solver sweeps the ball relative to the moving pivot, then restores world velocity for impact. The flight is available only after the plan is chosen. Only the voluntary batting drill supplies a plan. Normal games and standard practice keep their existing contact solver.

In this experiment `physics/batProfile.ts` uses the same radii and cupped end as the 3D mesh. A test checks every station against `turnedBat.ts`. The unscaled mesh runs from −75 to +775.5 mm relative to the lower hand. The sweep puts those stations on the 860 mm physics bat by multiplying distance from the knob by 860/850.5. The drill fixes the mesh at 860 mm and aligns the lower hand 70 mm from the knob. Other bats follow player scale. The first 200 mm are excluded from scoring a blow. At a confirmed closing contact, Rapier solves the impulse using the whole bat’s mass, centre and inertia. The current live capsule approximation and the offline hand and grip model are unchanged.

Revision 34 on `next` adds player weight, footing and collisions to live plays. A change in the path to a base or the time a fielder gets there can change an out. Format 2 keeps the original plays and starting revision. Resuming a game adds 34 to `continuedBy` once, including for games from the earlier preview on revision 31.

### Saving

`saveGame(running)` gives plain data that can be written after every pitch, or in the middle of a play. The positions kept for the picture (`tracks`) are left out, because they are far bigger than the rest. Once the game is over, `snapshot` is `null` and the box score remains.

`openSaved` never throws. It returns `{ ok: true, running }`, or `{ ok: false, why }`:

| `why`        | Meaning                                         |
| ------------ | ----------------------------------------------- |
| `"newer"`    | Saved by a newer app, in a layout it can't read |
| `"finished"` | Nothing left to play                            |
| `"damaged"`  | Something the game needs is missing             |

- Raise `ENGINE_VERSION` when a release can change how a seed plays. A compatible save resumes under the installed version and records it in `continuedBy`.
- Raise `SAVE_FORMAT` when a saved field changes its meaning, and upgrade the older layout in `openSaved`.

See [saved games and conversion](../../docs/rxdb-persistence.md#saved-games-and-conversion) for the app’s storage and recovery rules.

## How it is built

Each folder in `src/` may use only the ones below it:

| Folder                 | What it holds                                                                                                        |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `save`                 | Stores and reopens a game. ESLint doesn't check its place                                                            |
| `steps`                | What happens when: `advance`, questions, orders, one pitch, one play                                                 |
| `brains` and `referee` | What players and managers try, and what the rules say happened. Neither may use the other, and brains have no dice   |
| `physics`              | The flight of the ball, running, throwing, the swing, the umpire's eye                                               |
| `people`, `random`     | What ratings mean on the field; numbers looked up by seed and purpose. `people` rolls only for what a pitcher throws |
| `math`                 | Sines, roots, and logs that come out the same everywhere                                                             |
| `contract`             | The shared types. Start here: `game.ts`, `seats.ts`, `events.ts`                                                     |

`physics/hand.ts` is the one hand for whoever holds a ball, a bat or the inside of a glove: bone lengths by body height, a grip as bent joints and newtons at the fingertip, `closeAround` something round, and the shapes a ball can touch. A right hand's thumb is toward -x, its palm looks toward -z. It knows no baseball words, so names of pitches and gloves stay with whoever calls it. Nothing in a game uses it yet.

`book` (the box score) uses only `contract`. `testing` is for tests and may use everything.

**Chance is looked up, not drawn in order.** `draw(seed, [pitchNo, "glove", "SS"])` always gives the same number. A new kind of draw therefore leaves every other number alone, and there is no random state to save.

## Tests

```bash
yarn workspace @blipit/engine test                      # tests and coverage limits
yarn workspace @blipit/engine typecheck
yarn workspace @blipit/engine run -T vitest run src/referee    # some of them, without coverage
ENGINE_GAMES=1000 yarn workspace @blipit/engine test    # many more whole games, for tuning
yarn packages:check                                     # every package; CI runs those a change affects
```

`@blipit/engine/testing` helps to test code that uses the engine:

- `testSetup(seed, options)` and `testTeam(...)` make teams, and `TEAM_KINDS` has the kinds the app has.
- `playGame(setup, script)` plays a whole game. The script can hold seats, answer questions, give orders, and save and reopen after every step.
- `problemsIn(game, book)` lists what doesn't add up in a finished game. It should be empty.

`majors.integration.test.ts` compares whole seasons with the 2026 major leagues, from runs to pitch speeds, and `ENGINE_GAMES=1500` prints the table. The app has the same test for teams from its league generator. Run both in full before a change that can move a number is merged. A change to a number in `physics`, `people`, or `brains` can fail there. Measure with more games before moving a range.
