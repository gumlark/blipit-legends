import { repositoryPath } from "@blipit/testing/paths";
import { appendFileSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { afterAll, beforeAll, expect, it, vi } from "vitest";

import type { Gap } from "../testing/written";
import { findGaps, gapTable } from "../testing/written";
import { createClipLibrary } from "./library";

/**
 * Counts what is written but not recorded. New lines may go in before anybody has said them, so a
 * growing number is no failure. It is shown with the checks instead, where a reviewer can see it.
 */
let gaps: Gap[];
beforeAll(async () => {
  const list = readFileSync(repositoryPath("public/broadcast/booth/manifest.json"));
  vi.stubGlobal("fetch", async () => new Response(list));
  const library = createClipLibrary("/");
  await library.ready();
  gaps = findGaps(library);
});
afterAll(() => {
  vi.unstubAllGlobals();
  const { GITHUB_STEP_SUMMARY: summary, UNRECORDED_LIST: list } = process.env;
  if (summary) appendFileSync(summary, gapTable(gaps));
  if (!list) return;
  const lines = gaps.flatMap(({ file, unrecorded }) =>
    unrecorded.map(({ where, text }) => `${file} ${where}: ${text}`),
  );
  const file = repositoryPath(list);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${gapTable(gaps)}\n${lines.join("\n")}\n`);
  console.info(`${gapTable(gaps)}\nEvery line: ${file}`);
});

const of = (file: string) => gaps.find((gap) => gap.file === file)!;

it("looks at every file of lines, and at the conversations", () => {
  const files = readdirSync(repositoryPath("packages/broadcast/src/booth/writer/phrases"));
  expect(gaps.map(({ file }) => `${file}.ts`).sort()).toEqual(
    [...files, "conversations.ts"].sort(),
  );
  expect(gaps.filter(({ written }) => !written).map(({ file }) => file)).toEqual([]);
});

it("counts what is recorded as recorded", () => {
  expect(of("closePitches").unrecorded).toEqual([]);
  const commercials = of("commercials").unrecorded.filter(({ where }) =>
    /^COMMERCIALS/.test(where),
  );
  expect(commercials).toEqual([]);
  for (const { written, unrecorded, silent } of gaps) {
    expect(unrecorded.length).toBeLessThanOrEqual(written);
    expect(silent.length).toBeLessThanOrEqual(unrecorded.length);
  }
});

it("finds a line that nobody has said, and the moment it belongs to", () => {
  const nobody = findGaps({ find: () => null } as never);
  const pitches = nobody.find(({ file }) => file === "pitches")!;
  expect(pitches.unrecorded).toContainEqual({ where: "FULL_COUNT", text: "Three and two." });
  expect(pitches.silent).toContain("FULL_COUNT");
  // The name and the count are filled in, so there is nothing here to record.
  expect(pitches.unrecorded.map(({ text }) => text)).not.toContain("{countDash} to {batter}.");
  expect(gapTable(nobody)).toContain(`| pitches | ${pitches.written} | ${pitches.written} |`);
});
