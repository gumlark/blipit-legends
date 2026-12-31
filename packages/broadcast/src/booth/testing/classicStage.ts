import { repositoryPath } from "@blipit/testing/paths";
import type { PlayEvent, State } from "@feat/gameplay/context/index";
import { readFileSync } from "node:fs";
import { vi } from "vitest";

import { createClassicBooth } from "../classic/classicBooth";
import type { RecordedVoice } from "../recorded/engine";
import type { ClipLibrary } from "../recorded/library";
import { createClipLibrary } from "../recorded/library";
import { forOneGame } from "../recorded/oneVoice";
import type { BoothLine } from "../types";
import { createHistory } from "../writer/banter/history";
import { createCommentaryWriter } from "../writer/index";

/** The list of recordings as it ships. Leaves `fetch` replaced: `vi.unstubAllGlobals()` afterwards. */
export const openShippedLibrary = async (): Promise<ClipLibrary> => {
  const list = `${repositoryPath("public/broadcast/booth")}/manifest.json`;
  vi.stubGlobal("fetch", async () => new Response(readFileSync(list)));
  const library = createClipLibrary("/");
  await library.ready();
  return library;
};

/** How long the stand-in voice takes over a line. */
export const LINE_MS = 1000;
export const session = (state: State): PlayEvent => ({
  kind: "session",
  seq: 0,
  inning: 1,
  battingTeam: 0,
  before: state,
  after: state,
});

/** The real booth and writer with a voice that only notes what it is given. */
export const setUpBooth = (library: ClipLibrary) => {
  const clips = forOneGame(library);
  const heard: BoothLine[] = [];
  const cutOff: string[] = [];
  let talking = false;
  let audible = true;
  const voice: RecordedVoice = {
    has: () => true,
    prepare: async () => undefined,
    speak: (line, signal) =>
      new Promise((resolve) => {
        heard.push(line);
        const timer = setTimeout(() => resolve(true), LINE_MS);
        signal.addEventListener("abort", () => {
          clearTimeout(timer);
          cutOff.push(line.text);
          resolve(false);
        });
      }),
    warm: async () => undefined,
    setPaused: vi.fn(),
    setVolume: vi.fn(),
    dispose: vi.fn(),
  };
  const booth = createClassicBooth({
    writer: createCommentaryWriter(createHistory(), clips),
    voice,
    audible: () => audible,
    onTalking: (now) => (talking = now),
  });
  return {
    booth,
    heard,
    cutOff,
    isTalking: () => talking,
    setTalking: (now: boolean) => (talking = now),
    setAudible: (now: boolean) => (audible = now),
  };
};
