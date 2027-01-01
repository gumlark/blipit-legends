import { readFileSync } from "node:fs";
import path from "node:path";
import { BaseSequencer, type TestSpecification } from "vitest/node";

const seconds: Record<string, number> = JSON.parse(
  readFileSync(path.join(__dirname, "integration-estimates.json"), "utf8"),
);

const secondsOf = ({ moduleId }: TestSpecification) =>
  seconds[path.relative(path.join(__dirname, ".."), moduleId).replaceAll("\\", "/")] ?? 0;

/** Starts the long test files first, so that none of them runs on alone at the end. */
export class LongestFirst extends BaseSequencer {
  override async sort(files: TestSpecification[]): Promise<TestSpecification[]> {
    const usual = await super.sort(files);
    return usual.sort((a, b) => secondsOf(b) - secondsOf(a));
  }
}

/**
 * The long files play and film whole games. A VM context makes the engine up to half as fast and
 * the movement a quarter slower, so they run in an ordinary process: the same tests, sooner.
 */
export const LONG_WITHOUT_CONTEXT = Object.keys(seconds).map((file): [string, "forks"] => [
  `**/${file}`,
  "forks",
]);
