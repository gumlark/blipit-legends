import type { SeriesPlace } from "@feat/gameplay/context/seriesPlace";

import { recordings } from "../recorded";
import { createRecordedVoice } from "../recorded/engine";
import { forOneGame } from "../recorded/oneVoice";
import { createDeviceHistory } from "../writer/banter/history";
import { createCommentaryWriter } from "../writer/index";
import type { ClassicBooth } from "./classicBooth";
import { createClassicBooth } from "./classicBooth";

export type { ClassicBooth } from "./classicBooth";
export type { ClassicPace } from "./requests";

export interface OpenClassicBooth extends ClassicBooth {
  setVolume(volume: number): void;
}

const openContext = (): AudioContext | null => {
  const Context =
    window.AudioContext ??
    (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  try {
    return Context ? new Context() : null;
  } catch {
    return null;
  }
};

/**
 * The recorded announcers for a game in the Classic view, or null if there are no recordings to be
 * had: then the browser's own voice calls the game, from start to end.
 */
export const openClassicBooth = async (
  onTalking: (talking: boolean) => void,
  series?: () => SeriesPlace | undefined,
): Promise<OpenClassicBooth | null> => {
  await recordings().ready();
  if (!recordings().covers("radio")) return null;
  const context = openContext();
  if (!context) return null;
  const output = context.createGain();
  output.connect(context.destination);

  const clips = forOneGame(recordings());
  const voice = createRecordedVoice(clips, () => output);
  const booth = createClassicBooth({
    writer: createCommentaryWriter(createDeviceHistory(), clips, series),
    voice,
    audible: () => context.state === "running",
    onTalking,
  });

  // Browsers allow sound only once the page has been touched.
  const unlock = () => void context.resume().catch(() => undefined);
  // A phone call or another app can take the sound away in the middle of a word.
  const noticeSilence = () => {
    if (context.state !== "running") booth.hush();
  };
  const comeBack = () => {
    if (!document.hidden) unlock();
  };
  unlock();
  context.addEventListener("statechange", noticeSilence);
  document.addEventListener("visibilitychange", comeBack);
  window.addEventListener("pointerdown", unlock);
  window.addEventListener("keydown", unlock);

  return {
    ...booth,
    setVolume(volume) {
      voice.setVolume(volume);
      output.gain.setTargetAtTime(volume, context.currentTime, 0.02);
    },
    dispose() {
      context.removeEventListener("statechange", noticeSilence);
      document.removeEventListener("visibilitychange", comeBack);
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
      booth.dispose();
      // Leaves time for the last word to fade.
      setTimeout(() => void context.close().catch(() => undefined), 200);
    },
  };
};
