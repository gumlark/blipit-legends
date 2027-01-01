# Saved plays

A test of one slide, one catch or one home run needs that one play, not a film of a whole game. Playing a game takes a second at most; filming all of it takes twenty and more. These are the plays that tests start from instead.

- `catalog/*.ts` names them: from which games, which plays, how many, and how many plays before and after to keep with each. Use the file of your area, or add one.
- `<name>.json` holds the plays, about 7 KB each. `yarn plays:save` writes all of them. Never edit one by hand.
- `savedPlays.integration.test.ts` plays the same games again and fails when a file is not what the engine plays today. It runs whenever the engine or the catalog changes. If the change is meant, run `yarn plays:save` and look at the tests that use them.
- `savedPlays.ts` reads a file. In `packages/broadcast`, `filmSaved` films its plays. Import the JSON file itself, so that a change to it runs the test:

```ts
import homeRuns from "../../../../src/test/plays/saved/home-runs.json";

const films = filmSaved(homeRuns);
```

The lists of all earlier plays and outs are left out, unless the catalog says `history: true`.

Look first whether a file here already has the plays you need. A whole game is for a test that searches many plays for something nobody has thought of, such as a runner who passes through a fielder.

The recordings one folder up are something else: single plays from old engines, picked by eye, that are never written anew.
