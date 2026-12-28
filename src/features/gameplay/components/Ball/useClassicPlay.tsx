import * as React from "react";

import { type PlayEvent, usePlayEvents } from "@feat/gameplay/context/index";
import { usePresentationGate } from "@feat/gameplay/context/presentation";
import { useOutOfView } from "@feat/gameplay/hooks/useAway";
import { useMediaQuery } from "@shared/hooks/useMediaQuery";

import { TICKS_PER_SECOND } from "./constants";
import { classicClip, sampleClassic } from "./motion";
import { usePlayback } from "./Playback";
import type { Projected } from "./project";

interface Frame {
  event: PlayEvent | undefined;
  tick: number | null;
  ball?: [number, number, number];
  actors?: Projected[];
}

const idle: Frame = { event: undefined, tick: null };
export const Current = React.createContext(idle);
const LiveField = React.lazy(() => import("./LiveField"));

export const useClassicPlay = () => React.useContext(Current);

/** One clock for the ball and every player. Only paint new plays, never the tape on entry. */
export const ClassicPlay: React.FunctionComponent<React.PropsWithChildren> = ({ children }) => {
  const gate = usePresentationGate();
  if (gate?.classic)
    return (
      <React.Suspense fallback={children}>
        <LiveField gate={gate}>{children}</LiveField>
      </React.Suspense>
    );
  return <RecordedField>{children}</RecordedField>;
};

/** Older games and recordings can have no broadcast timeline. */
const RecordedField: React.FunctionComponent<React.PropsWithChildren> = ({ children }) => {
  const event = usePlayEvents().at(-1);
  const { paused, speed } = usePlayback();
  const hidden = useOutOfView();
  const reduced = useMediaQuery("(prefers-reduced-motion: reduce)");
  const seq = event?.seq;
  const [cursor, setCursor] = React.useState({ seq, progress: 1 });
  const progress = cursor.seq === seq ? cursor.progress : 0;
  const skip = speed === 0 || reduced;
  if (skip && progress < 1) setCursor({ seq, progress: 1 });
  const playing = !skip && progress < 1;
  const clip = React.useMemo(
    () => (playing && event ? classicClip(event) : undefined),
    [event, playing],
  );
  const latest = React.useRef(cursor);
  React.useEffect(() => {
    if (!clip || paused || hidden) return;
    const duration = ((clip.end - clip.from) * 1000) / TICKS_PER_SECOND;
    const start = performance.now();
    const offset = latest.current.seq === seq ? latest.current.progress : 0;
    let handle: number;
    const paint = (now: number) => {
      const next = Math.min(1, offset + Math.max(0, now - start) / duration);
      latest.current = { seq, progress: next };
      setCursor(latest.current);
      if (next < 1) handle = requestAnimationFrame(paint);
    };
    handle = requestAnimationFrame(paint);
    return () => cancelAnimationFrame(handle);
  }, [clip, hidden, paused, seq, speed]);

  const frame = clip ? { event, ...sampleClassic(clip, progress) } : idle;
  return <Current.Provider value={frame}>{children}</Current.Provider>;
};
