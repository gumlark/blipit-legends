# Saved games

Whole games as the game recorded them, with the physics that real games have: every event with every position on the field. `playGame(seed)` in `src/test/helpers/broadcast.ts` reads the file `<seed>.json.br` where there is one and plays the seed live where there is none. The tests in `packages/broadcast` film these games and measure bodies, the ball and the cameras.

They are saved because an engine change plays every seed differently. A list of known faults, such as "#74 at the wall in game 11", would then be about other plays, and a new fault could hide behind an old one.

- The example teams, the computer manages both sides. Recorded by engine 13.
- Compressed with Brotli. `before` is left out where it equals `after` of the event before it (`src/test/helpers/savedGames.ts`).
- To record games again, for example when events hold something new to show: `RECORD_GAMES=2,42 npx vitest run src/test/helpers/savedGames.test.ts`. Then go through the known faults of those games (`packages/broadcast/src/regressions/knownFaults.testHelper.ts`).
- How the engine plays now is not tested here. `BROADCAST_SEED=1000` in front of the broadcast tests plays other games live.
