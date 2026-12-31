import type { BroadcastSettings } from "@blipit/broadcast/components/settings";

/** Fold the former music multiplier into the stadium fader once, including a saved mute. */
export function separateMusic(
  settings: BroadcastSettings,
  level: number,
  beforeMute: number,
  announcementsMuted = false,
): Partial<BroadcastSettings> | null {
  if (settings.independentMusic) return null;
  // With both former masters down, Classic and Radio silenced the park too.
  const silent = announcementsMuted && level === 0;
  return {
    independentMusic: true,
    volumes: { ...settings.volumes, music: settings.volumes.music * (level || beforeMute) },
    muted: {
      ...settings.muted,
      ...(silent && { crowd: true, effects: true }),
      music: settings.muted.music || level === 0,
    },
  };
}
