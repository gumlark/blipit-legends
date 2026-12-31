import type { RecordedManifest } from "../recorded/library";
import { keyOf, sentencesOf } from "../recorded/library";
import type { Announcer } from "../types";
import { BANTER } from "../writer/banter/index";

/**
 * Every line written for the booth, and which of them nobody has recorded. A broadcast with the
 * recorded voices does without those, so players hear less than what is written.
 */
interface Line {
  text: string;
  /** Known only for the conversations. */
  speaker?: Announcer;
}

interface Moment {
  /** Where the lines are, such as `hits FELL_BETWEEN.dropped`, or the conversation's name. */
  where: string;
  /** Any of the lines will do. A conversation needs them all. */
  choice: boolean;
  lines: Line[];
}

export interface Gap {
  file: string;
  written: number;
  unrecorded: { where: string; text: string }[];
  /** Moments without one recorded way of saying it, and conversations that can't be aired. */
  silent: string[];
}

type Clips = RecordedManifest["clips"];

const BANKS = import.meta.glob<object>("../writer/phrases/*.ts", { eager: true });

/** Lists of words, positions and the like are not lines. */
const isLine = (text: string): boolean => /^["{A-Z].*[.!?]["”]?$/s.test(text);

const momentsIn = (value: unknown, where: string): Moment[] => {
  const texts = typeof value === "string" ? [value] : value;
  if (typeof texts !== "object" || texts === null) return [];
  if (Array.isArray(texts) && texts.every((item) => typeof item === "string")) {
    const lines = texts.filter(isLine).map((text) => ({ text }));
    return lines.length ? [{ where, choice: true, lines }] : [];
  }
  return Object.entries(texts).flatMap(([key, item]) => momentsIn(item, `${where}.${key}`));
};

/** Stands for a name, a count or a base while the words around it are looked up. */
const BLANK = "zqz";

/**
 * Whether a recording has these words, with anything at all where a word is filled in. A line
 * passes with one name recorded in it: `coverage.names.integration.test.ts` checks whole lists of names.
 */
const matcher = ({ play_by_play, color }: Clips) => {
  const keys = { play_by_play: Object.keys(play_by_play), color: Object.keys(color) };
  const has = (who: Announcer, words: string): boolean => {
    const key = keyOf(words.replace(/\{[^}]+\}/g, BLANK));
    if (!key.includes(BLANK)) return key in (who === "color" ? color : play_by_play);
    const pattern = new RegExp(`^${key.replaceAll(` ${BLANK}`, " ?.*").replaceAll(BLANK, ".*")}$`);
    return keys[who].some((known) => pattern.test(known));
  };
  return ({ text, speaker }: Line): boolean => {
    // What a line needs before it may be used isn't heard.
    const heard = text.replace(/\{if\w+\}/g, "");
    // Some lines are recorded in one piece, others a sentence at a time.
    return (["play_by_play", "color"] as const)
      .filter((who) => !speaker || who === speaker)
      .some((who) => has(who, heard) || sentencesOf(heard).every((part) => has(who, part)));
  };
};

const gapIn = (file: string, moments: Moment[], isRecorded: (line: Line) => boolean): Gap => {
  const looked = moments.map(({ where, choice, lines }) => {
    const missing = lines.filter((line) => !isRecorded(line));
    const silent = choice ? missing.length === lines.length : missing.length > 0;
    return { where, missing, silent };
  });
  return {
    file,
    written: moments.reduce((sum, { lines }) => sum + lines.length, 0),
    unrecorded: looked.flatMap(({ where, missing }) =>
      missing.map(({ text }) => ({ where, text })),
    ),
    silent: looked.filter(({ silent }) => silent).map(({ where }) => where),
  };
};

export const findGaps = (clips: Clips): Gap[] => {
  const isRecorded = matcher(clips);
  const talk = BANTER.map(({ id, lines }) => ({ where: id, choice: false, lines }));
  return [
    ...Object.entries(BANKS).map(([path, bank]) =>
      gapIn(
        path.replace(/^.*\/|\.ts$/g, ""),
        Object.entries(bank).flatMap(([name, value]) => momentsIn(value, name)),
        isRecorded,
      ),
    ),
    gapIn("conversations", talk, isRecorded),
  ];
};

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
    "The recorded announcers leave them out or say something else. `yarn booth:unrecorded` lists them.",
    "",
    "| Lines | Written | Not recorded | Moments and conversations with no recording to choose |",
    "| --- | ---: | ---: | ---: |",
    ...rows,
    "",
  ].join("\n");
};
