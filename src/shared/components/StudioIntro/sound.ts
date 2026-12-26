import { createIntroSound as createSound } from "@gumlark/blipit-components/game/StudioIntro/sound";

import soundUrl from "./big-chew.mp3";
/** The music volume from the game's own controls (`useVolumeControls`), from 0 to 1. */
const readVolume = (): number => {
  try {
    const volume: unknown = JSON.parse(localStorage.getItem("alertVolume") ?? "1");
    return typeof volume === "number" && volume >= 0 && volume <= 1 ? volume : 1;
  } catch {
    return 1;
  }
};

export const createIntroSound = () => createSound(soundUrl, readVolume());
