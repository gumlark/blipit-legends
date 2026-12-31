# Recorded plays

Each file holds the events of one play as the game recorded them, with every position on the field. The tests of the 3D playback in `packages/broadcast` show these plays and measure the bodies, the ball and the cameras.

They were picked by eye for a reason, such as a runner who brakes twice or a catch on a slide. An engine change plays the same seed differently, so a test that replays seed 145 up to pitch 33 loses its play. A saved play stays.

- `<seed>-<pitch>.json`: the example teams with that seed, from after the pitch before it up to that pitch. `42-12.json` has all twelve pitches of its game. Seeds 28006 and 28018 are games of `majorsSchedule`. 37-81, 17-241, 5-288, 15-25 and 113-112 come from the physics before bodies had weight.
- `exhibition-<pitch>.json`: the stock exhibition from `docs/qa-621.md`.
- `room-at-bags.json`: five pitches of seed 37 with a fielder and a runner at the same base.
- `low-catch-<seed>.json`: outfielders who catch the ball just above the grass, from games without the live physics (pitches 63, 62 and 157).
- `overthrow.json`: a throw past first, seed 5, pitch 184, in calm weather.
- `right-*.json` and `centre-charge.json`: seed 37 with runners and outs arranged. `right-dropped.json` is `right-caught.json` with the right fielder made to drop the ball.
- `over-heads-*.json`: the shortstop's throw to first right past the runner on second (seed 99, event 73), and one that gets past first where the batter runs through (seed 2026, event 55).
- `712-252.json`: the first baseman picks up a grounder 7 m from first and runs it to the bag himself.
- `1018-278.json`: a line drive of 97 mph right back into the pitcher's glove.

- `classic-samples.json`: one play of each kind (a ball, a foul, a double, a steal, a change of pitcher and so on), each with the play after it, from games of `playGame` in `src/test/helpers/broadcast.ts`. They have no recorded positions, and the lists of earlier plays are emptied. `samples.testHelper.ts` in `packages/broadcast/src/timeline` reads them, for tests that need a kind of play and not a certain one.

All of them were recorded by engine 11 (commit 5761070e1), except `over-heads-*`, recorded on commit d0b90ff62, `712-252`, by engine 17 (commit 35d583347), and `1018-278`, by engine 26. `classic-samples.json` comes from no engine version. Don't edit them. A test for how the engine plays now belongs on a live game and looks for the play it needs.

Engines before 22 slid at a square around the corner where the base paths meet. All of first and third lies inside that corner, so `recordedGame.ts` moves those slides and their tags onto the real base as it reads them.
