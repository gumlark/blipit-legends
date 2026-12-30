import type { BroadcastSettings } from "../components/settings";

/** Both Radio displays share the game's masters. Never write their effect to the saved faders. */
export function radioMix(
  settings: BroadcastSettings,
  announcementMaster: number,
  musicMaster: number,
): BroadcastSettings {
  if (settings.watching !== "radio") return settings;
  const { muted, volumes } = settings;
  // A game with both masters down stays silent, including the park and crowd.
  const silent = announcementMaster === 0 && musicMaster === 0;
  return {
    ...settings,
    muted: {
      booth: muted.booth || announcementMaster === 0,
      pa: muted.pa || announcementMaster === 0,
      crowd: muted.crowd || silent,
      effects: muted.effects || silent,
      music: muted.music || musicMaster === 0,
    },
    // useBroadcastSound applies the music master once, for all views.
    volumes: {
      ...volumes,
      booth: volumes.booth * announcementMaster,
      pa: volumes.pa * announcementMaster,
    },
  };
}
