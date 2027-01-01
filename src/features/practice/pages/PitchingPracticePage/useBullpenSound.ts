import * as React from "react";

import { createStadiumAudio } from "@blipit/broadcast/audio";
import type { StadiumAudio } from "@blipit/broadcast/audio/types";
import { effectiveVolume, useBroadcastSettings } from "@blipit/broadcast/components/settings";

export function useBullpenSound(identity: string) {
  const [settings] = useBroadcastSettings();
  const audio = React.useRef<StadiumAudio | null>(null);
  React.useEffect(() => {
    const park = createStadiumAudio({ identity });
    audio.current = park;
    const unlock = () => void park.unlock();
    const pause = () => park.setPaused(document.hidden);
    window.addEventListener("keydown", unlock);
    window.addEventListener("pointerdown", unlock);
    document.addEventListener("visibilitychange", pause);
    unlock();
    return () => {
      window.removeEventListener("keydown", unlock);
      window.removeEventListener("pointerdown", unlock);
      document.removeEventListener("visibilitychange", pause);
      park.dispose();
      audio.current = null;
    };
  }, [identity]);
  React.useEffect(() => {
    const park = audio.current;
    park?.setVolume("effects", effectiveVolume(settings, "effects"));
    park?.setVolume("crowd", effectiveVolume(settings, "crowd") * 0.22);
    for (const channel of ["music", "booth", "pa"] as const) park?.setVolume(channel, 0);
    park?.setExcitement(0);
  }, [settings, identity]);
  return audio;
}
