import { track } from "../../analytics/events";
import { createRecordedVoice } from "../recorded/engine";
import type { GameRecordings } from "../recorded/oneVoice";
import type { BoothLine, VoiceEngine, VoiceEngineKind } from "../types";
import { createDeviceEngine, hasDeviceVoice } from "./deviceEngine";
import { createNeuralEngine, TOO_SLOW } from "./neuralEngine";
import type { VoicePack } from "./pack";
import { createSilentEngine } from "./silentEngine";
import { isSlowDevice, rememberSlowDevice } from "./slowDevice";

export interface VoiceEngineOptions {
  /** Booth channel of the stadium mixer. Null until audio is unlocked. */
  output: () => AudioNode | null;
  /** Studio voices are used only when this pack is downloaded. */
  pack?: VoicePack;
  /** Lines performed ahead of time, for the broadcast styles that have them. */
  recordings?: GameRecordings;
  /** Automatic commentary uses recordings or a downloaded studio pack. Device speech is opt-in. */
  prefer?: "auto" | "device" | "silent";
  /** The booth changed voices by itself, with a sentence the settings panel can show. */
  onKindChange?: (kind: VoiceEngineKind, reason: string) => void;
  /** Runs `takeOver` at a moment when a change of voice does not cut a play in two. */
  betweenPlays?: (takeOver: () => void) => void;
}

// Keep captions timed while recordings load or the studio voices prove they can keep up.
export const createVoiceEngine = (options: VoiceEngineOptions): VoiceEngine => {
  const { output, pack, recordings, prefer = "auto" } = options;
  const { onKindChange, betweenPlays = (go) => go() } = options;
  const recorded = recordings && prefer === "auto" ? createRecordedVoice(recordings, output) : null;
  let muted = false;
  let gone = false;
  let studio: VoiceEngine | null = null;
  const backup =
    prefer === "device" && hasDeviceVoice() ? createDeviceEngine() : createSilentEngine();
  let onStudio = false;
  const current = () => (onStudio && studio ? studio : backup);
  let onRecordings = false;
  /** The list of recordings is on its way, for announcers turned on during a game. */
  let arriving = false;
  /** The recordings are here and will be used, though nobody has said anything yet. */
  let expected = false;
  /** This game is called by the recordings, or will be as soon as they are here. */
  const isRecorded = () =>
    !!recordings && (onRecordings || (arriving && !recordings.settled()) || recordings.due());
  /** Times the caption of a line that nobody recorded. */
  const captions = createSilentEngine();
  const kindNow = () => (onRecordings || expected ? "recorded" : current().kind);
  const switchKind = (next: boolean) => {
    const before = onRecordings || expected;
    expected = false;
    onRecordings = next;
    if (next !== before) onKindChange?.(kindNow(), "");
  };
  // A game that is continued may be silent for a long time. The page has to know before then
  // whether its announcers can go on behind another app.
  const expectRecordings = () => {
    if (gone || muted || onRecordings || expected || !recordings?.covers()) return;
    expected = true;
    onKindChange?.("recorded", "");
  };

  const demote = (reason: string, hopeless?: boolean) => {
    if (!studio) return;
    const old = studio;
    studio = null;
    onStudio = false;
    if (hopeless) rememberSlowDevice();
    track("broadcast_voices_failed", { reason: hopeless === undefined ? "broken" : "slow" });
    onKindChange?.(kindNow(), reason);
    old.dispose();
  };

  // Loading the studio voices takes much of a phone's memory, so not before a line needs them.
  let opened = false;
  const openStudio = () => {
    if (opened) return;
    opened = true;
    if (prefer !== "auto" || pack?.getState().status !== "ready") return;
    if (isSlowDevice()) {
      queueMicrotask(() => onKindChange?.(kindNow(), TOO_SLOW));
    } else {
      studio = createNeuralEngine({
        pack,
        output,
        onUnusable: demote,
        onProven: () =>
          betweenPlays(() => {
            if (onStudio || !studio) return;
            onStudio = true;
            onKindChange?.(kindNow(), "");
          }),
      });
    }
  };
  if (!recorded) openStudio();

  return {
    get kind() {
      return kindNow();
    },
    async whenReady(signal: AbortSignal) {
      // With the announcers off there is nothing to fetch for.
      if (!muted) await recordings?.ready();
      if (recordings?.covers()) return expectRecordings();
      await current().whenReady(signal);
    },
    prepare(line: BoothLine, signal: AbortSignal) {
      if (recorded?.has(line)) return muted ? Promise.resolve() : recorded.prepare(line);
      if (line.unrecorded && isRecorded()) return Promise.resolve();
      openStudio();
      // Before it is in use, this puts the studio voice to the test. Nobody waits for the result.
      const trial = studio?.prepare(line, signal).catch(() => undefined);
      return onStudio && trial ? trial : backup.prepare(line, signal).catch(() => undefined);
    },
    speak(line: BoothLine, signal: AbortSignal) {
      // A muted booth keeps time in the other engines, which know how long a line takes.
      const voice = recorded?.has(line) && !muted ? recorded : null;
      if (!muted && !voice && recordings) {
        // One quiet line is better than two voices. A play that nobody recorded can still be read,
        // but it was not heard, so nobody answers it.
        if (isRecorded())
          return line.unrecorded
            ? captions.speak(line, signal).then(() => false)
            : Promise.resolve(false);
        // Silent captions can give way to recordings when the connection returns.
        if (current().kind !== "silent") recordings.settleForAnother();
      }
      if (!muted) switchKind(voice !== null);
      return (voice ?? current()).speak(line, signal).catch(() => false);
    },
    setPaused(next) {
      recorded?.setPaused(next);
      backup.setPaused(next);
      captions.setPaused(next);
      studio?.setPaused(next);
    },
    setVolume(next) {
      muted = next === 0;
      if (!muted && recorded && !arriving) {
        arriving = true;
        void recorded.warm().finally(() => {
          arriving = false;
          expectRecordings();
        });
      }
      recorded?.setVolume(next);
      backup.setVolume(next);
      // Studio voices run through the mixer, which already applies the volume.
      studio?.setVolume(Math.sign(next));
    },
    dispose() {
      gone = true;
      recorded?.dispose();
      studio?.dispose();
      studio = null;
      backup.dispose();
      captions.dispose();
    },
  };
};
