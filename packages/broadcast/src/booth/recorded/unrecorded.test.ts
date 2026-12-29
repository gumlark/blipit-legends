import { repositoryPath } from "@blipit/testing/paths";
import { appendFileSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { afterAll, expect, it } from "vitest";

import { findGaps, gapTable } from "../testing/written";
import { BANTER } from "../writer/banter/index";
import type { RecordedManifest } from "./library";

/**
 * Counts what is written but not recorded. New lines may go in before anybody has said them, so a
 * growing number is no failure. It is shown with the checks instead, where a reviewer can see it.
 */
const manifest = JSON.parse(
  readFileSync(repositoryPath("public/broadcast/booth/manifest.json"), "utf8"),
) as RecordedManifest;
const gaps = findGaps(manifest.clips);

afterAll(() => {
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
  const nobody = findGaps({ play_by_play: {}, color: {} });
  const pitches = nobody.find(({ file }) => file === "pitches")!;
  expect(pitches.unrecorded).toContainEqual({ where: "FULL_COUNT", text: "Three and two." });
  expect(pitches.silent).toContain("FULL_COUNT");
  expect(pitches.unrecorded).toHaveLength(pitches.written);
  expect(gapTable(nobody)).toContain(`| pitches | ${pitches.written} | ${pitches.written} |`);
});

it("needs a recording for every sentence, by whoever says it, whatever name is filled in", () => {
  const listed = (play_by_play: string[], color: string[] = []) => {
    const clips = (keys: string[]) => Object.fromEntries(keys.map((key) => [key, key]));
    return findGaps({ play_by_play: clips(play_by_play), color: clips(color) }).flatMap(
      ({ unrecorded }) => unrecorded.map(({ text }) => text),
    );
  };
  const line = "{batter} finds some grass. Base hit.";
  expect(listed(["base hit"])).toContain(line);
  expect(listed(["alvarez finds some grass"])).toContain(line);
  expect(listed(["alvarez finds some grass", "base hit"])).not.toContain(line);
  const answers = BANTER.flatMap(({ lines }) => lines).filter(({ text }) => text === "Yeah.");
  const jims = answers.filter(({ speaker }) => speaker === "color").length;
  expect(jims).toBeGreaterThan(0);
  expect(listed(["yeah"]).filter((text) => text === "Yeah.")).toHaveLength(jims);
});
