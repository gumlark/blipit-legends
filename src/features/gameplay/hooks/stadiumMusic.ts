import type { BroadcastSettings } from "@blipit/broadcast/components/settings";

/** Fold the former music multiplier into the stadium fader once, including a saved mute. */
export function separateMusic(
  settings: BroadcastSettings,
  level: number,
  beforeMute: number,
): Partial<BroadcastSettings> | null {
  if (settings.independentMusic) return null;
  return {
    independentMusic: true,
    volumes: { ...settings.volumes, music: settings.volumes.music * (level || beforeMute) },
    muted: { ...settings.muted, music: settings.muted.music || level === 0 },
  };
}
