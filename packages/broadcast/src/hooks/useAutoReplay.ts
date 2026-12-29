import * as React from "react";

import type { Director, DirectorSnapshot } from "../director/Director";

/** Longest a press lasts from the finger going down to the click. */
const ONE_PRESS_MS = 1000;

interface Options {
  director: Director;
  show: DirectorSnapshot;
  stage: React.RefObject<HTMLElement | null>;
  /** False as soon as something matters more: a decision, the viewer's own camera, nobody looking. */
  wanted: boolean;
  /** A play was skipped, not just a replay. */
  onSkip: () => void;
}

/**
 * Replays the broadcast shows by itself. They never hold up a manager, and nobody has to sit
 * through one they did not ask for: any press takes the picture back to live.
 */
export const useAutoReplay = ({
  director,
  show,
  stage,
  wanted,
  onSkip,
}: Options): { autoReplay: boolean; skip: () => void } => {
  const autoReplay = show.clip?.kind === "auto";
  const showingAgain = autoReplay || show.replayComing;
  React.useEffect(() => {
    if (!wanted) director.dropAutoReplay();
  }, [director, wanted, showingAgain]);

  /** When a press last took the picture back to live. */
  const ended = React.useRef(-Infinity);
  React.useEffect(() => {
    const element = stage.current;
    if (!element) return;
    /** Where the press began that ended the replay. */
    let began: Node | null = null;
    const press = ({ target }: Event) => {
      began = null;
      if (!director.dropAutoReplay()) return;
      ended.current = performance.now();
      if (target instanceof Node) began = target;
    };
    // What comes up as the replay goes, like the final card, may stand right under the finger. The
    // rest of that press is not meant for it.
    const click = (event: Event) => {
      const isSame = began && performance.now() - ended.current < ONE_PRESS_MS;
      if (isSame && !(event.target as Node).contains(began)) {
        event.stopPropagation();
        event.preventDefault();
      }
      began = null;
    };
    element.addEventListener("click", click, true);
    element.addEventListener("pointerdown", press, true);
    window.addEventListener("keydown", press, true);
    return () => {
      element.removeEventListener("click", click, true);
      element.removeEventListener("pointerdown", press, true);
      window.removeEventListener("keydown", press, true);
    };
  }, [director, stage]);

  // "Next play" during a replay means the next play, not the one after it.
  const skip = () => {
    const samePress = performance.now() - ended.current < ONE_PRESS_MS;
    ended.current = -Infinity;
    if (samePress || director.dropAutoReplay()) return;
    director.skip();
    onSkip();
  };
  return { autoReplay, skip };
};
