import type { ClipLibrary } from "../recorded/library";
import { sentencesOf } from "../recorded/library";
import { BANTER } from "../writer/banter/index";

/**
 * Every line written for the booth, and which of them nobody has recorded. A broadcast with the
 * recorded voices leaves those out without a word, so players hear less than what is written.
 */
export interface Moment {
  /** Where the lines are, such as `hits FELL_BETWEEN.dropped`, or the conversation's name. */
  where: string;
  /** Any of the lines will do. A conversation needs them all. */
  choice: boolean;
  lines: string[];
}

export interface Gap {
  file: string;
  written: number;
  unrecorded: { where: string; text: string }[];
  /** Moments that pass in silence, because not one way of saying it is recorded. */
  silent: string[];
}

const BANKS = import.meta.glob<object>("../writer/phrases/*.ts", { eager: true });

/** Lists of words, positions and the like are not lines. */
const isLine = (text: string): boolean => /^["{A-Z].*[.!?]["”]?$/s.test(text);

const momentsIn = (value: unknown, where: string): Moment[] => {
  if (typeof value === "string")
    return isLine(value) ? [{ where, choice: true, lines: [value] }] : [];
  if (typeof value !== "object" || value === null) return [];
  if (Array.isArray(value) && value.every((item) => typeof item === "string")) {
    const lines = value.filter(isLine);
    return lines.length ? [{ where, choice: true, lines }] : [];
  }
  return Object.entries(value).flatMap(([key, item]) => momentsIn(item, `${where}.${key}`));
};

/** By file, for everything outside the conversations. */
const phrases = (): Map<string, Moment[]> =>
  new Map(
    Object.entries(BANKS).map(([path, bank]) => [
      path.replace(/^.*\/|\.ts$/g, ""),
      Object.entries(bank).flatMap(([name, value]) => momentsIn(value, name)),
    ]),
  );

const conversations = (): Moment[] =>
  BANTER.map(({ id, lines }) => ({
    where: id,
    choice: false,
    lines: lines.map(({ text }) => text),
  }));

/** What a line needs before it may be used. It isn't heard. */
const IF = /\{if\w+\}/g;

/** What can be recorded of a line: whole sentences without a name or a number to fill in. */
const fixed = (line: string): string[] =>
  sentencesOf(line.replace(IF, "")).filter((sentence) => !sentence.includes("{"));

const gapIn = (file: string, moments: Moment[], library: ClipLibrary): Gap => {
  const said = (text: string) =>
    (["play_by_play", "color"] as const).some((who) => library.find(who, text) !== null);
  // Some lines are recorded in one piece, others a sentence at a time.
  const isRecorded = (line: string) =>
    said(line.replace(IF, "")) || fixed(line).every((sentence) => said(sentence));
  const spoken = moments
    // Lines that are nothing but names and numbers are put together from other recordings.
    .map((moment) => ({ ...moment, lines: moment.lines.filter((line) => fixed(line).length) }))
    .filter(({ lines }) => lines.length);
  const missing = spoken.map((moment) => ({
    ...moment,
    without: moment.lines.filter((line) => !isRecorded(line)),
  }));
  return {
    file,
    written: spoken.reduce((sum, { lines }) => sum + lines.length, 0),
    unrecorded: missing.flatMap(({ where, without }) => without.map((text) => ({ where, text }))),
    silent: missing
      .filter(({ choice, lines, without }) =>
        choice ? without.length === lines.length : without.length > 0,
      )
      .map(({ where }) => where),
  };
};

export const findGaps = (library: ClipLibrary): Gap[] => [
  ...[...phrases()].map(([file, moments]) => gapIn(file, moments, library)),
  gapIn("conversations", conversations(), library),
];

/** A table for the summary of the checks on GitHub. */
export const gapTable = (gaps: Gap[]): string => {
  const rows = gaps
    .filter(({ unrecorded }) => unrecorded.length)
    .sort((a, b) => b.unrecorded.length - a.unrecorded.length)
    .map(
      ({ file, written, unrecorded, silent }) =>
        `| ${file} | ${written} | ${unrecorded.length} | ${silent.length} |`,
    );
  const total = gaps.reduce((sum, { unrecorded }) => sum + unrecorded.length, 0);
  return [
    `### ${total} written lines have no recording`,
    "",
    "The recorded announcers never say them. `yarn booth:unrecorded` lists them.",
    "",
    "| Lines | Written | Not recorded | Moments or conversations never heard |",
    "| --- | ---: | ---: | ---: |",
    ...rows,
    "",
  ].join("\n");
};
