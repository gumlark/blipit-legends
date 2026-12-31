import * as React from "react";

import {
  setAlertVolume,
  setAnnouncementVolume,
  setMusicVolume,
} from "@feat/gameplay/utils/announce";
import { getInitialMusicVolume } from "@shared/utils/musicVolume";
import { useLocalStorage } from "usehooks-ts";

function useChannel(
  key: string,
  apply: (level: number) => void,
  initial: number | (() => number) = 1,
) {
  const [stored, save] = useLocalStorage<number>(key, initial);
  const [previous, remember] = useLocalStorage(key + "BeforeMute", 1);
  const level = Number.isFinite(stored) && stored >= 0 && stored <= 1 ? stored : 1;
  React.useEffect(() => {
    if (level !== stored) save(level);
    apply(level);
  }, [level, stored, save, apply]);

  const set = React.useCallback(
    (value: number) => {
      if (level > 0 && value === 0) remember(level);
      save(value);
    },
    [level, remember, save],
  );
  const toggle = React.useCallback(() => {
    const restore = Number.isFinite(previous) && previous > 0 && previous <= 1 ? previous : 1;
    set(level > 0 ? 0 : restore);
  }, [level, previous, set]);
  const change = React.useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const value = parseFloat(e.target.value);
      if (Number.isFinite(value)) set(Math.min(1, Math.max(0, value)));
    },
    [set],
  );
  return { level, toggle, change };
}

/** Settings and Classic use the same channels, including the level to restore after a reload. */
export const useVolumeControls = (musicScale = 1) => {
  const applyMusic = React.useCallback(
    (volume: number) => setMusicVolume(volume * musicScale),
    [musicScale],
  );
  const music = useChannel("musicVolume", applyMusic, getInitialMusicVolume);
  const alerts = useChannel("alertVolume", setAlertVolume);
  const speech = useChannel("announcementVolume", setAnnouncementVolume);
  React.useEffect(() => {
    const rereadVolume = (event: PageTransitionEvent) => {
      if (event.persisted) {
        // Help can change the music while this document is in the back/forward cache.
        window.dispatchEvent(new StorageEvent("storage", { key: "musicVolume" }));
        window.dispatchEvent(new StorageEvent("storage", { key: "musicVolumeBeforeMute" }));
      }
    };
    window.addEventListener("pageshow", rereadVolume);
    return () => window.removeEventListener("pageshow", rereadVolume);
  }, []);
  return {
    announcementVolume: speech.level,
    alertVolume: alerts.level,
    musicVolume: music.level,
    handleAnnouncementVolumeChange: speech.change,
    handleAlertVolumeChange: alerts.change,
    handleMusicVolumeChange: music.change,
    handleToggleAnnouncementMute: speech.toggle,
    handleToggleAlertMute: alerts.toggle,
    handleToggleMusicMute: music.toggle,
  };
};
