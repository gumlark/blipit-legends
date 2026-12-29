import * as React from "react";

import type { BackgroundPlayer } from "./backgroundPlayer";
import { createBackgroundPlayer } from "./backgroundPlayer";
import type { LockScreenText } from "./lockScreenText";

const ARTWORK = [192, 512].map((size) => ({
  src: `/images/icon-${size}.png`,
  sizes: `${size}x${size}`,
  type: "image/png",
}));

interface Options {
  /** The game goes on while nobody can see the page. */
  playsUnseen: boolean;
  /** A floating window is open. Its play and pause button is this same one. */
  floating: boolean;
  /** The browser may open that window when the viewer leaves the page. */
  floatsOnLeaving?: boolean;
  paused: boolean;
  onPausedChange: (paused: boolean) => void;
  text: LockScreenText;
}

/**
 * Keeps the announcers going with the phone locked, and puts the score, play and pause wherever the
 * browser shows what is playing: a lock screen, the notifications, a floating window.
 */
export const useLockScreen = (options: Options): void => {
  const { playsUnseen, floating, floatsOnLeaving = false, paused, onPausedChange, text } = options;
  // Once the silent recording has played, Chrome takes its end for the end of all sound here, and
  // no longer opens the window. So it goes on for as long as the window might be wanted.
  const recording = React.useRef(false);
  recording.current = playsUnseen || (recording.current && floatsOnLeaving);
  const playsOn = recording.current;
  const active = playsOn || floating;
  const latest = React.useRef(onPausedChange);
  latest.current = onPausedChange;
  const player = React.useRef<BackgroundPlayer | null>(null);

  React.useEffect(() => {
    if (!playsOn) return;
    const created = createBackgroundPlayer((playing) => latest.current(!playing));
    player.current = created;
    return () => {
      player.current = null;
      created.dispose();
    };
  }, [playsOn]);

  React.useEffect(() => player.current?.setPlaying(!paused), [playsOn, paused]);

  React.useEffect(() => {
    const media = navigator.mediaSession;
    if (!active || !media) return;
    media.setActionHandler("play", () => latest.current(false));
    media.setActionHandler("pause", () => latest.current(true));
    return () => {
      media.setActionHandler("play", null);
      media.setActionHandler("pause", null);
      media.playbackState = "none";
    };
  }, [active]);

  React.useEffect(() => {
    const media = navigator.mediaSession;
    if (!active || !media) return;
    media.playbackState = paused ? "paused" : "playing";
    try {
      // Live, so without the progress bar of a ten-second song.
      media.setPositionState({ duration: Infinity });
    } catch {
      // Not a browser that knows live sound.
    }
  }, [active, paused]);

  const { title, detail } = text;
  React.useEffect(() => {
    const media = navigator.mediaSession;
    if (!active || !media || typeof MediaMetadata === "undefined") return;
    media.metadata = new MediaMetadata({
      title,
      artist: detail,
      album: "BlipIt Legends",
      artwork: ARTWORK,
    });
  }, [active, title, detail]);

  React.useEffect(() => {
    if (!active) return;
    return () => {
      if (navigator.mediaSession) navigator.mediaSession.metadata = null;
    };
  }, [active]);
};
