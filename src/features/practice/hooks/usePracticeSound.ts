import * as React from "react";

import { createStadiumAudio } from "@blipit/broadcast/audio";
import type { StadiumAudio } from "@blipit/broadcast/audio/types";
import { effectiveVolume, useBroadcastSettings } from "@blipit/broadcast/components/settings";
import type { PlayScript } from "@blipit/broadcast/timeline/playScript";

/** An almost empty park still hums a little. */
const HUM = 0.15;

/** Bat, ball and glove, as loud as they are in the 3D broadcast. No announcers and no music. */
export const usePracticeSound = (identity: string, paused: boolean) => {
  const audio = React.useRef<StadiumAudio | null>(null);
  const [settings] = useBroadcastSettings();
  React.useEffect(() => {
    const created = createStadiumAudio({ identity });
    audio.current = created;
    const unlock = () => void created.unlock();
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
    unlock();
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
      audio.current = null;
      created.dispose();
    };
  }, [identity]);
  React.useEffect(() => {
    const now = audio.current;
    now?.setVolume("effects", effectiveVolume(settings, "effects"));
    now?.setVolume("crowd", effectiveVolume(settings, "crowd") * HUM);
    for (const channel of ["booth", "music", "pa"] as const) now?.setVolume(channel, 0);
    now?.setExcitement(0);
  }, [identity, settings]);
  React.useEffect(() => audio.current?.setPaused(paused), [identity, paused]);

  /** Plays what is heard between two moments. Nobody catches, so no mitt pops at the plate. */
  return React.useCallback(
    (script: PlayScript, { from, to, plate }: { from: number; to: number; plate: number }) => {
      for (const cue of script.cues) {
        if (cue.kind !== "sound" || cue.t <= from || cue.t > to) continue;
        const inMitt = cue.sound.startsWith("glove") && cue.t < plate + 0.5;
        if (!inMitt) audio.current?.playSound(cue.sound, cue.at, cue.gain);
      }
    },
    [],
  );
};
