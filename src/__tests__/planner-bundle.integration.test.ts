import { execFileSync } from "node:child_process";
import { expect, it } from "vitest";

it("keeps simulation and saves out of the planner and loads only the needed ball physics lazily", () => {
  // Check every chunk. Deferring the whole engine would still ship it.
  const output = execFileSync(process.execPath, ["scripts/plannerBundle.mts"], {
    encoding: "utf8",
  });
  const modules: { file: string; exports: string[]; entry: boolean }[] = JSON.parse(output);
  const files = modules.map(({ file }) => file);
  expect(files).toContain("engine/src/physics/bodyResponse.ts");
  expect(files.filter((file) => /^engine\/src\/(steps|save)\//.test(file))).toEqual([]);

  const solver = modules.filter(({ file }) => file.startsWith("physics/"));
  const operations = solver.flatMap((part) => part.exports);
  expect(operations).toContain("flyBall");
  expect(operations).not.toContain("wall");
  expect(solver.some((part) => part.entry)).toBe(false);
});
