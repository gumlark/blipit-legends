import * as React from "react";

import { useAuthoritativeGameContext } from "@feat/gameplay/context/index";

import { ANNOUNCERS } from "../booth/announcers";
import { type BroadcastSettings, useBroadcastSettings } from "../components/settings";
import type { DirectorListener } from "../director/Director";
import { useBroadcastSound } from "./useBroadcastSound";

interface Options {
  paused: boolean;
  announcementVolume: number;
  musicVolume: number;
}

/** Classic borrows the Radio mix without changing the saved view or restoring any muted channel. */
function classicMix(
  saved: BroadcastSettings,
  announcementVolume: number,
  musicVolume: number,
): BroadcastSettings {
  const { muted, volumes } = saved;
  // While listening to Radio its live controls supersede the choice from the last visit.
  const radioOff = saved.watching !== "radio" && saved.announcers.radio === "off";
  // A previously silent Classic game should not start making crowd and field sounds.
  const silent = announcementVolume === 0 && musicVolume === 0;
  return {
    ...saved,
    watching: "radio",
    commentary: "radio",
    muted: {
      ...muted,
      booth: muted.booth || radioOff || announcementVolume === 0,
      crowd: muted.crowd || silent,
      effects: muted.effects || silent,
      pa: muted.pa || announcementVolume === 0,
    },
    volumes: {
      ...volumes,
      booth: volumes.booth * announcementVolume,
      pa: volumes.pa * announcementVolume,
    },
  };
}

/** The Director owns timing and reveal. Only the shared booth speaks or supplies captions. */
export function useClassicRadio({ paused, announcementVolume, musicVolume }: Options): {
  listener: DirectorListener;
  whenReady: () => Promise<void>;
  caption: string | null;
} {
  const live = useAuthoritativeGameContext();
  const [saved] = useBroadcastSettings();
  const settings = React.useMemo(
    () => classicMix(saved, announcementVolume, musicVolume),
    [saved, announcementVolume, musicVolume],
  );
  const sound = useBroadcastSound({
    identity: live.teams[1],
    game: live.teams.join(" at "),
    settings,
    musicMaster: musicVolume,
    paused,
    state: () => live,
    onMusic: () => {},
  });

  // The player keeps this listener for the whole game, including pauses and voice changes.
  const latest = React.useRef(sound);
  latest.current = sound;
  const listener = React.useMemo<DirectorListener>(
    () => ({
      onScript: (script) => latest.current.onScript(script),
      onCue: (cue, script, late) => latest.current.onCue(cue, script, late),
      onTalk: (beat, script) => latest.current.onTalk(beat, script),
      onRevised: (script, time) => latest.current.onRevised(script, time),
      readsLineups: (state) => latest.current.readsLineups(state),
      onFlush: () => latest.current.onFlush(),
    }),
    [],
  );
  const line = settings.captions && settings.pacing !== "instant" ? sound.caption : null;
  const caption = line ? `${ANNOUNCERS[line.speaker].first}: ${line.text}` : null;
  return { listener, whenReady: sound.whenReady, caption };
}
