import path from "node:path";
import type { Reporter, TestModule } from "vitest/node";

import RECORDED from "./integration-seconds.json";

/**
 * How many seconds one unit test file may take on GitHub, loading included. The slowest machines
 * there need more than twice as long as the usual ones, so this is well over what a file should take.
 */
const UNIT = 45;

/** What an integration test file may take on an ordinary machine before anybody has to ask why. */
const INTEGRATION = 60;

/** A longer one may take this many times what is recorded for it in integration-seconds.json. */
const GROWTH = 2;

/** Files shorter than this say little about the machine. */
const TELLING = 10;

/** How slow a machine is taken for when too few files tell. */
const UNKNOWN = 2;

/** How many files to name after a run, so that a growing one is noticed long before the limit. */
const NAMED = 5;

const ROOT = path.resolve(__dirname, "..");
const isIntegration = (file: string) => /\.integration\.test\.tsx?$/.test(file);

type Seconds = Record<string, number>;

const secondsOf = (module: TestModule) => {
  const { collectDuration, setupDuration, duration } = module.diagnostic();
  return (collectDuration + setupDuration + duration) / 1000;
};

/**
 * How many times longer than recorded the files take on this machine. The middle one of them all,
 * so that one file that has grown doesn't excuse itself. Never less than 1.
 */
const slowness = (times: Seconds, recorded: Seconds): number => {
  const ratios = Object.keys(times)
    .filter((file) => recorded[file] >= TELLING)
    .map((file) => times[file] / recorded[file])
    .sort((a, b) => a - b);
  if (ratios.length < 3) return UNKNOWN;
  return Math.max(1, ratios[Math.floor(ratios.length / 2)]);
};

/** The files over their limit, each with the limit, and what to print about the slowest ones. */
export const judge = (times: Seconds, recorded: Seconds = RECORDED) => {
  const machine = slowness(times, recorded);
  const limitOf = (file: string) =>
    isIntegration(file) ? Math.max(INTEGRATION, GROWTH * (recorded[file] ?? 0)) * machine : UNIT;
  const slowest = Object.entries(times).sort(([, a], [, b]) => b - a);
  return {
    tooSlow: slowest
      .filter(([file, seconds]) => seconds > limitOf(file))
      .map(
        ([file, seconds]) =>
          `${file}: ${seconds.toFixed(0)} s, limit ${limitOf(file).toFixed(0)} s`,
      ),
    lines: slowest.slice(0, NAMED).map(([file, seconds]) => `${seconds.toFixed(1)} s  ${file}`),
  };
};

const ADVICE =
  "\nThese test files take too long. Mock what makes a unit test slow. Start an integration test " +
  "from a few saved plays instead of whole games, or cut it in two. Never raise a limit for it " +
  "(docs/testing.md):\n  ";

/** Names the slowest test files, and on GitHub fails a run with one over its limit. */
export default class TestTimes implements Reporter {
  onTestRunEnd(modules: readonly TestModule[]) {
    const { lines, tooSlow } = judge(
      Object.fromEntries(
        modules.map((module) => [
          path.relative(ROOT, module.moduleId).replaceAll("\\", "/"),
          secondsOf(module),
        ]),
      ),
    );
    if (lines.length > 0) {
      process.stdout.write(`\nThe slowest test files:\n  ${lines.join("\n  ")}\n`);
    }
    if (tooSlow.length === 0 || !process.env.CI) return;
    process.exitCode = 1;
    process.stdout.write(`${ADVICE}${tooSlow.join("\n  ")}\n`);
  }
}
