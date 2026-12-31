import * as React from "react";

import {
  BROADCAST_SETTINGS_KEY,
  type BroadcastSettings,
  channelVolume,
  DEFAULT_BROADCAST_SETTINGS,
  overallVolume,
  useBroadcastSettings,
} from "@blipit/broadcast/components/settings";
import {
  setAlertVolume,
  setAnnouncementVolume,
  setMusicVolume,
} from "@feat/gameplay/utils/announce";
import { getInitialMusicVolume, getMusicVolumeBeforeMute } from "@shared/utils/musicVolume";
import { useLocalStorage } from "usehooks-ts";

import { separateMusic } from "./stadiumMusic";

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
export const useVolumeControls = (musicScale = 1, inGame = false) => {
  const [settings, update] = useBroadcastSettings();
  const [, saveRaw] = useLocalStorage<Partial<BroadcastSettings> | null>(
    BROADCAST_SETTINGS_KEY,
    null,
  );
  const stadium = channelVolume(settings, "music");
  const gameLevel = inGame ? stadium * overallVolume(settings) : null;
  const applyMusic = React.useCallback(
    (volume: number) => setMusicVolume(gameLevel ?? volume * musicScale),
    [musicScale, gameLevel],
  );
  const speech = useChannel("announcementVolume", setAnnouncementVolume);
  const music = useChannel("musicVolume", applyMusic, getInitialMusicVolume);
  React.useEffect(() => {
    if (settings.independentMusic) return;
    const patch = separateMusic(
      settings,
      music.level,
      getMusicVolumeBeforeMute(),
      speech.level === 0,
    );
    // Don't persist device defaults or overwrite a game that was just resumed.
    saveRaw((previous) => (previous?.independentMusic ? previous : { ...previous, ...patch }));
  }, [settings, music.level, speech.level, saveRaw]);
  const setStadium = (level: number) =>
    update({
      volumes: { ...settings.volumes, music: level },
      muted: { ...settings.muted, music: false },
    });
  const changeStadium = (event: React.ChangeEvent<HTMLInputElement>) =>
    setStadium(Number(event.target.value));
  const toggleStadium = () => {
    if (!settings.volumes.music) setStadium(DEFAULT_BROADCAST_SETTINGS.volumes.music);
    else update({ muted: { ...settings.muted, music: !settings.muted.music } });
  };
  const alerts = useChannel("alertVolume", setAlertVolume);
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
    menuMusic: { volume: music.level, onVolumeChange: music.change, onToggleMute: music.toggle },
    announcementVolume: speech.level,
    alertVolume: alerts.level,
    musicVolume: inGame ? stadium : music.level,
    handleAnnouncementVolumeChange: speech.change,
    handleAlertVolumeChange: alerts.change,
    handleMusicVolumeChange: inGame ? changeStadium : music.change,
    handleToggleAnnouncementMute: speech.toggle,
    handleToggleAlertMute: alerts.toggle,
    handleToggleMusicMute: inGame ? toggleStadium : music.toggle,
  };
};
