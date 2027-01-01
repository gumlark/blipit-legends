/** Vitest's own note of the file it runs. Scripts that play games run without it. */
type Runner = { __vitest_worker__?: { filepath?: string } };

/** Whether that file may play whole games. A helper or script outside Vitest has no test file. */
export const mayPlayGames = (testPath?: string): boolean =>
  !testPath || /\.integration\.test\.tsx?$/.test(testPath);

/** Fails a unit test that plays a whole game. Every helper that plays one calls it first. */
export const onlyInIntegration = (): void => {
  const file = (globalThis as Runner).__vitest_worker__?.filepath;
  if (mayPlayGames(file)) return;
  throw new Error(
    "This unit test plays a whole game. Mock the game or start from a few hand-made plays, or name " +
      "the file *.integration.test.ts if searching a real game is the test: docs/testing.md.",
  );
};
