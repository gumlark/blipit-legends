# Recorded plays

Each file holds one or more plays as the game recorded them, with every position on the field. The tests of the 3D playback in `packages/broadcast` show these plays and measure the bodies, the ball and the cameras.

Plays that a command writes anew when the engine changes are in [`saved`](saved/README.md). Look there first for a new test.

The ones here were picked by eye for a reason, such as a runner who brakes twice or a catch on a slide. An engine change plays the same seed differently, so a test that replays seed 145 up to pitch 33 loses its play. A saved play stays.

- `<seed>-<pitch>.json`: the example teams with that seed, from after the pitch before it up to that pitch. `42-12.json` has all twelve pitches of its game. Seeds 28006 and 28018 are games of `majorsSchedule`. 37-81, 17-241, 5-288, 15-25 and 113-112 come from the physics before bodies had weight.
- `exhibition-<pitch>.json`: the stock exhibition from `docs/qa-621.md`.
- `drops-before-34.json` preserves the three earlier drops, including two scored as errors. Both sets run through the same glove closure checks.
- `own-bag-before-34.json` keeps the packed plays 1/33, 1/63 and 2/291 from the previous unassisted outs. Use `filmSaved` for these, including the high catch before the turn in 1/63.
- `room-at-bags.json`: five pitches of seed 37 with a fielder and a runner at the same base.
- `low-catch-<seed>.json`: outfielders who catch the ball just above the grass, from games without the live physics (pitches 63, 62 and 157).
- `overthrow.json`: a throw past first, seed 5, pitch 184, in calm weather.
- `right-*.json` and `centre-charge.json`: seed 37 with runners and outs arranged. `right-dropped.json` is `right-caught.json` with the right fielder made to drop the ball.
- `over-heads-*.json`: the shortstop's throw to first right past the runner on second (seed 99, event 73), and one that gets past first where the batter runs through (seed 2026, event 55).
- `riverside-70.json` is the synthetic Riverside double in game 860 from the three-pitch phone review, engine 31. The lead runner hooks third as the batter doubles standing up. Use `recordedOnCurrentBases` to keep the recorded coordinates at third.
- `8-32.json` comes from the synthetic game 3 phone review save on engine 31. At tick 48 the first baseman dives. At tick 184 he gets the out at first himself. Compare `8-221.json`, where the third baseman throws from his knees.
- `712-252.json`: the first baseman picks up a grounder 7 m from first and runs it to the bag himself.
- `233-83.json`: the third baseman runs into the runner who comes round third, and both go down.
- `860068-278.json` preserves event 292 of the example teams at `34308d68d`. A throw from short hits H1 on his way to first. The first baseman recovers it for the force. `throwAtFirst.testHelper.ts` keeps the situation before that pitch so the live game can reproduce it independently after earlier base touches changed.
- `1018-278.json`: a line drive of 97 mph right back into the pitcher's glove.
- `ground-ball-double-plays.json` and `ground-ball-single-outs.json`: the first 18 double plays and 10 single outs on grounders from the games of `startEngineGame` with seeds 1 and up, recorded by engine 30. What all plays share of the state is under `shared`, each `after` has only what changed, and `gone` names what it no longer has. `outCalls.integration.test.ts` puts them together.
- `mix-ups.json`: four balls that drop between two fielders and one that is dropped (the last), one play each, from `startEngineGame` with seeds 12, 16, 17, 20 and 7, engine 30.
- `catcher-signs.json`: two pitches, each after the play before it, from games of `playGame` with no recorded positions: signs in a row with a runner on second, and a sign that is shaken off.
- `cap-off.json`: a fielder loses his cap on the way to a single, and the play after it (engine game, seed 4).
- `helmet-off.json`: a batter loses his helmet on the way to second, with the play before and the one after (engine game, seed 4, events 291 to 293). The lists of earlier plays are emptied.
- `mask-off.json`: the catcher throws off his mask under a pop fly (seed 13) and after a pitch that got by him (seed 1), each with the play after it.
- `opening-seven.json`: the first seven events of `playGame(42)`, without recorded positions.
- `off-the-pole.json`: four home runs off a foul pole (the steel and the screen, right and left), seed 37 with every hard fly ball sent that way by `src/test/helpers/foulPole.ts`, recorded by engine 30.
- `pitching-styles.json`: six pitches of seed 6, three kinds from each starter, with how they were thrown by forces, recorded by engine 30.
- `slides.json`: twelve steals and hits with a slide of every kind, from the games of seeds 42, 3 and 7 of `playGame`. Like the samples below they have no recorded positions.
- `dives.json`: the nine plays with a diving fielder from the games of seeds 19, 23 and 31 of `playGame`, caught and missed. No recorded positions.
- `smoothness.json`: stretches of plays that follow each other, under a name each: the first 14 of seed 42 and three short parts of seed 5, from `playGame`. No recorded positions.
- `classic-samples.json`: one play of each kind (a ball, a foul, a double, a steal, a change of pitcher and so on), each with the play after it, from games of `playGame` in `src/test/helpers/broadcast.ts`. They have no recorded positions, and the lists of earlier plays are emptied. `samples.testHelper.ts` in `packages/broadcast/src/timeline` reads them, for tests that need a kind of play and not a certain one.

The recordings above were made by engine 11 (commit 5761070e1), except `over-heads-*`, recorded on commit d0b90ff62, `712-252`, by engine 17 (commit 35d583347), `1018-278`, by engine 26, and `off-the-pole`, `pitching-styles`, `ground-ball-*`, `mix-ups`, `cap-off`, `helmet-off` and `mask-off`, by engine 30. The solid players branch recorded `233-83`. The files without recorded positions come from no engine version. Don't edit them. A test for how the engine plays now belongs on a live game and looks for the play it needs.

The following files preserve eight pitches from the example teams of `startEngineGame` with live physics on engine 31 (commit 62c19f7a8). Each pair below gives the game seed and event sequence number, which can differ from the pitch number. The files use [the saved play format](saved/savedPlays.ts) with history retained. Read them with `savedPlays` to keep the recorded base positions.

- `dugout-awards.json` holds a throw past first (10, 172) and a wild pitch (15, 113) that went out of play.
- `glove-drops.json` holds four fair balls that jumped out of a glove (7, 156), (11, 152), (15, 27) and (16, 249), the first four drops in the old test's schedule.
- `throws-into-runners.json` holds throws that struck a batter running to first (1, 295) and (43, 171).

The same revision with the default `startEngineGame(3)` engine gave `helmet-return.json`. The batter reached first on an uncaught third strike and drew a pickoff attempt, events 22 and 23. The helmet test places the helmet beyond the first baseman and checks that the runner goes round him.

The six unassisted outs in `own-bag-34.json` and three dropped catches in `drops-34.json` are byte-for-byte copies from [engine 34](https://github.com/gumlark/blipit-legends/tree/fda65c7237d4ca4c1f5f9eb28199ea72c1267582/src/test/plays/saved). The broadcast checks keep each of these samples alongside the current catalog and the earlier recordings. The current first-base list still reads the five original games first. Games 5–8 fill in the rest of the first nine games if needed. Weather seeds, selection rules and required counts are unchanged.

The six short chases in `short-chases-34.json` come from game 1 on engine 34 at [e83f3c01e](https://github.com/gumlark/blipit-legends/commit/e83f3c01e0446770841e18012ad8d46515365444). At event 4 the first baseman chased a loose ball. The five initial pickups were events 116, 249, 323, 349 and 351. Record each qualifying pitch once with `pack` from `saved/savedPlays.ts`. The broadcast tests check those plays and the new games 1 and 2.

Engines before 22 slid at a square around the corner where the base paths meet. All of first and third lies inside that corner, so `recordedGame.ts` moves those slides and their tags onto the real base as it reads them.
