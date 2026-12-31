import type { Announcer, CommentaryStyle } from "../types";
import { loadLists } from "./lists";
import { savedClips } from "./saved";

/**
 * Lines performed ahead of time. A line on air is one or more recorded sentences, so the writer
 * is only offered words that somebody has really said. Files are fetched one by one, when a line
 * that needs them is on its way.
 */
export interface RecordedManifest {
  /** The broadcasts these announcers work on. */
  styles: CommentaryStyle[];
  /** Speaker to the words, as `keyOf` writes them, to the file's name without its extension. */
  clips: Record<Announcer, Record<string, string>>;
  /** Additional takes of exactly the same words, keyed like clips. Outside the starter set. */
  alternates?: Partial<Record<Announcer, Record<string, string[]>>>;
  /**
   * Files of which a game needs only a few: the names of players, teams and cities, the scores,
   * where a ball went, great catches, commercials, and the talk while a close pitch is shown again.
   */
  names?: string[];
}

export interface ClipLibrary {
  /** True while this broadcast style, or any if none is named, is spoken from recordings. */
  covers(style?: CommentaryStyle): boolean;
  /** Addresses of the files that make up the line, or null if any of it was never recorded. */
  find(speaker: Announcer, text: string): string[] | null;
  /** Every file there is, and the list of them. */
  all(): string[];
  /** Other available recordings of this original, in rotation order. */
  alternates?(original: string): readonly string[];
  /** Whether this file is one of those a game needs only a few of, like the players' names. */
  isName(url: string): boolean;
  /** The full list. */
  readonly list: string;
  /** The list of the common lines alone, which goes with the starter. */
  readonly starterList: string;
  /** False while only the starter's list is here. */
  isComplete(): boolean;
  /**
   * Fetches the lists the first time, or the full one if it is still owed. Resolves once known
   * whether there are recordings.
   */
  ready(): Promise<void>;
  /**
   * A file could not be had. If the site `answered` that it is not there, its line is not offered
   * again. Offline, only what is on the device is offered until the network is back.
   */
  lost(url: string, answered: boolean): Promise<void>;
}

/** With fewer files than this on the device, another voice had better begin the game. */
const ENOUGH_SAVED = 120;
export const keyOf = (text: string): string =>
  text
    .toLowerCase()
    .replace(/[’]/g, "'")
    .replace(/[^a-z0-9']+/g, " ")
    .trim();

export const sentencesOf = (text: string): string[] =>
  // "St. Louis" is one word to the ear.
  (text.replace(/\bSt\. /g, "St ").match(/[^.!?…]+[.!?…]*["”]?/g) ?? [text])
    .map((s) => s.trim())
    .filter(Boolean);

export const createClipLibrary = (baseUrl: string): ClipLibrary => {
  let manifest: RecordedManifest | null = null;
  let loading: Promise<void> | null = null;
  /** Null while the network answers. */
  let saved: ReadonlySet<string> | null = null;
  const missing = new Set<string>();
  const names = new Set<string>();
  const takes = new Map<string, string[]>();
  const extras = new Set<string>();
  let savedOriginals = 0;
  const address = (name: string) => `${baseUrl}${name}.mp3`;

  const list = `${baseUrl}manifest.json`;
  const starterList = `${baseUrl}starter.json`;
  /** The full list is here, not only the starter's. */
  let complete = false;

  const lookOnDevice = async () => {
    const found = await savedClips(library.all());
    // The network may have come back while the device was looking.
    if (navigator.onLine) return;
    if (!saved) addEventListener("online", backOnline, { once: true });
    saved = found;
    savedOriginals = [...found].filter((url) => !extras.has(url)).length;
  };
  const backOnline = () => {
    saved = null;
    if (!complete) void library.ready();
  };
  const offerSavedOnly = async () => {
    if (!saved) await lookOnDevice();
  };

  const learn = async (value: RecordedManifest) => {
    manifest = value;
    complete = true;
    value.names?.forEach((stem) => names.add(address(stem)));
    if (value.alternates) {
      const originals = new Set(library.all());
      for (const who of ["play_by_play", "color"] as const) {
        for (const [key, stems] of Object.entries(value.alternates[who] ?? {})) {
          const original = value.clips[who][key];
          if (typeof original !== "string" || !Array.isArray(stems)) continue;
          const urls: string[] = [];
          for (const stem of stems) {
            if (typeof stem !== "string" || !/^[a-zA-Z0-9_-]+$/.test(stem)) continue;
            const url = address(stem);
            if (originals.has(url) || extras.has(url)) continue;
            extras.add(url);
            urls.push(url);
          }
          if (urls.length) takes.set(address(original), urls);
        }
      }
    }
    if (!navigator.onLine) await lookOnDevice();
  };

  const load = async () => {
    const { whole } = await loadLists({
      starterList,
      list,
      begun: manifest !== null,
      onStarter: (lines) => (manifest = lines),
      onList: learn,
    });
    // Ask again next time, in case it was only the network.
    void whole.then((came) => {
      if (!came) loading = null;
    });
    if (manifest && !navigator.onLine) await offerSavedOnly();
  };

  const find = (speaker: Announcer, text: string): string[] | null => {
    const known = manifest?.clips[speaker];
    if (!known) return null;
    const clip = (words: string): string | null => {
      const name = known[keyOf(words)];
      if (!name) return null;
      const url = address(name);
      return missing.has(url) || (saved && !saved.has(url)) ? null : url;
    };
    // A line performed whole sounds better than the same words put together.
    const whole = clip(text);
    const clips = whole ? [whole] : sentencesOf(text).map(clip);
    return clips.length && clips.every((c) => c !== null) ? clips : null;
  };

  const library: ClipLibrary = {
    covers: (style) =>
      (!saved || savedOriginals >= ENOUGH_SAVED) &&
      !!manifest &&
      (style ? manifest.styles.includes(style) : manifest.styles.length > 0),
    find,
    all: () => [
      ...new Set(
        Object.values(manifest?.clips ?? {}).flatMap((c) => Object.values(c).map(address)),
      ),
      ...extras,
    ],
    alternates: (original) =>
      takes.get(original)?.filter((url) => !missing.has(url) && (!saved || saved.has(url))) ?? [],
    isName: (url) => names.has(url) || extras.has(url),
    list,
    starterList,
    isComplete: () => complete,
    ready: () => (loading ??= load()),
    async lost(url, answered) {
      if (answered) missing.add(url);
      else if (!navigator.onLine) await offerSavedOnly();
    },
  };
  return library;
};
