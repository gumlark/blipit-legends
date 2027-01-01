# Which kind of test to write

Follows the [test pyramid](https://martinfowler.com/bliki/TestPyramid.html): many small tests, fewer that join real parts, and only a few that drive a browser. The higher a test stands, the longer it takes and the less it says about where the fault is.

| Level       | File name                  | What it does                                                                                                        | When it runs on GitHub                                                                                |
| ----------- | -------------------------- | ------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Unit        | `*.test.ts(x)`             | Tests one thing. Everything heavy that it isn't about is replaced by a mock, a spy or a small object. Takes seconds | Every pull request that can affect it, drafts too                                                     |
| Integration | `*.integration.test.ts(x)` | Needs several real parts together                                                                                   | Only when a file it imports has changed, once the pull request leaves draft; all of them for `master` |
| Browser     | `e2e/tests/*.spec.ts`      | Uses the app as a player does. Loading 3D and drawing it belong here                                                | See [e2e-testing.md](e2e-testing.md#ci)                                                               |

## Rules

1. **Start with a unit test.** Go up a level only for what a lower one can't show.
2. **A unit test checks one unit.** Mock everything outside it that is slow, random, keeps state, runs later or reaches outside: the engine, 3D, physics, storage, network, sound and the clock. Mock our own parts with behavior of their own too (components, hooks, stores, services, larger logic) where the unit only uses them. Our own quick calculations and fixed data stay real. Never copy a calculation into a mock: it would then agree with itself and not with the code.
   - **A mocked part has unit tests of its own.** If it has none yet, write them in the same commit.
   - **Mocks are typed** (`vi.mocked(...)`, `satisfies`, or `Pick<typeof import("..."), ...>`), so that a part whose shape changes no longer compiles in the test.
   - A guard fails a unit test that loads Three.js or Rapier. `makeIdleEngine` stands in for a game.
3. **A test whose point is that parts agree is an integration test.** It uses the real parts, says so in its name, and is as small as it can be. So is one where a mock would leave nothing to test: real physics, movement measured on real models, a rate over many games, an upgrade of a real old database. Give it the file ending. Don't use the ending to get round the guard or the time limit.
4. **Cut a mixed file in two.** The sums and the screens go in `thing.test.ts`, and the few cases that need the real parts in `thing.integration.test.ts`.
5. **Play and film as little as you can.** Look for a test that already plays that seed before you play another. Use one hand-made play first, then a [saved play](../src/test/plays/saved/README.md). A whole game is only for a test that searches many plays for something nobody has thought of. Look only at the moments you measure.
6. **Check a thing once.** What a unit test proves, no integration or browser test repeats for its own sake. Before you add a test, search for one that has it.
7. **Never mend a slow or unsteady test with a longer wait or a looser limit.** Wait for what the next step needs, or make the test do less for the same answer.
8. **A new test has to fail when the code is broken.** Break the code by hand once and see it. That goes for a test you have just given a mock, too.

## What is still slow

The 97 slowest integration tests and all browser tests are listed one by one, each with its fix and how far it is: [slow-integration-tests.md](test-audit/slow-integration-tests.md) and [browser-tests.md](test-audit/browser-tests.md).

## What holds these rules

- `src/test/no3D.ts` fails a unit test of the app or the broadcast package that loads Three.js or Rapier. `scripts/unit-tests-with-3d.json` lists the older files that still do. The list may only get shorter: a test fails when a file on it no longer needs to be there.
- The helpers that play a whole game (`playGame`, `playOut`, `playEngineGame`, `simulateGame`) refuse to in a unit test. A new helper that plays one calls `onlyInIntegration` too.
- `scripts/testTimes.ts` prints the slowest test files after every run, and fails the run on GitHub when a file goes over its limit, with its name. A unit test file may take 45 seconds. An integration test file may take a minute, or twice what `scripts/integration-seconds.json` has for it, and more on a machine where all of them are slower. Mock what makes a unit test slow. Start an integration test from saved plays, or cut it in two. Never raise the limit for one file.
- The jobs on GitHub stop after 10 minutes of unit tests and 25 of a part of the integration tests, about twice what they need.
- The commit hook runs every unit test that a change can reach, and names the integration tests it leaves to GitHub.
- Coverage counts the unit tests only. Integration tests pass or fail, and have no part in it. The limits in each `vitest.config.ts` (the app's are in `vite.config.ts`) hold on every pull request. Each starts at what the unit tests really reach and only goes up, when a change adds tests. The app's goal is 85% of lines.
- `scripts/what-to-check.mjs` decides which tests a pull request runs, and `scripts/integration-tests.mjs` deals the integration tests out over several machines. `src/__tests__/test-parts.test.ts` checks that each of them runs exactly once.

The packages have the same two endings. In `scene3d` a unit test may use Three.js for sums with vectors, but builds no whole player, park or crowd.

## Running them

```bash
yarn test                                             # the app's unit and integration tests
yarn test:unit                                        # every unit test, of the packages too
yarn test src/path/thing.integration.test.ts          # one file
node scripts/integration-tests.mjs 1/9                # a ninth of all integration tests
node scripts/integration-tests.mjs 1/1 --changed=origin/master   # those that your branch can affect
```

Draft pull requests don't run integration tests, so run the ones your change can affect with the last command before you leave draft.
