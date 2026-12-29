import * as React from "react";

import { useAuthoritativeGameContext } from "@feat/gameplay/context/index";

import { ANNOUNCERS } from "../booth/announcers";
import { settingsForPresentation, useBroadcastSettings } from "../components/settings";
import type { DirectorListener } from "../director/Director";
import { radioMix } from "./radioMix";
import { useBroadcastSound } from "./useBroadcastSound";

interface Options {
  paused: boolean;
  announcementVolume: number;
  musicVolume: number;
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
    () => radioMix(settingsForPresentation(saved, "field"), announcementVolume, musicVolume),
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
