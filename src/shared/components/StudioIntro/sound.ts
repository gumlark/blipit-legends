import { createIntroSound as createSound } from "@gumlark/blipit-components/game/StudioIntro/sound";
import { getInitialMusicVolume } from "@shared/utils/musicVolume";

import soundUrl from "./big-chew.mp3";

export const createIntroSound = () => createSound(soundUrl, getInitialMusicVolume());
