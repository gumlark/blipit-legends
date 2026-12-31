import path from "node:path";
import type { Reporter, TestModule } from "vitest/node";

/**
 * How long one unit test file may take on GitHub, loading included. The slowest machines there need
 * more than twice as long as the usual ones, so this is well over what a file should take.
 */
const LIMIT = 45;

/** How many files to name after a run, so that a growing one is noticed long before the limit. */
const NAMED = 5;

const ROOT = path.resolve(__dirname, "..");
const isIntegration = (file: string) => /\.integration\.test\.tsx?$/.test(file);

const secondsOf = (module: TestModule) => {
  const { collectDuration, setupDuration, duration } = module.diagnostic();
  return (collectDuration + setupDuration + duration) / 1000;
};

/** The files over the limit, and what to print about the slowest ones. */
export const judge = (times: Record<string, number>) => {
  const slowest = Object.entries(times)
    .filter(([file]) => !isIntegration(file))
    .sort(([, a], [, b]) => b - a);
  return {
    tooSlow: slowest.filter(([, seconds]) => seconds > LIMIT).map(([file]) => file),
    lines: slowest.slice(0, NAMED).map(([file, seconds]) => `${seconds.toFixed(1)} s  ${file}`),
  };
};

/** Names the slowest unit test files, and on GitHub fails a run with one over the limit. */
export default class SlowUnitTests implements Reporter {
  onTestRunEnd(modules: readonly TestModule[]) {
    const { lines, tooSlow } = judge(
      Object.fromEntries(
        modules.map((module) => [path.relative(ROOT, module.moduleId), secondsOf(module)]),
      ),
    );
    if (lines.length > 0) {
      process.stdout.write(`\nThe slowest unit test files:\n  ${lines.join("\n  ")}\n`);
    }
    if (tooSlow.length === 0 || !process.env.CI) return;
    process.exitCode = 1;
    process.stdout.write(
      `\nOver ${LIMIT} seconds, which a unit test file may not take. Mock what makes it slow, or cut ` +
        `it in two (docs/testing.md):\n  ${tooSlow.join("\n  ")}\n`,
    );
  }
}
