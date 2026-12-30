import * as React from "react";

import type { Director } from "@blipit/broadcast/classic";
import type { Pacing } from "@blipit/scene3d/timeline/types";
import { Diagram } from "@feat/gameplay/components/Diamond";

import { project } from "./project";
import { Current } from "./useClassicPlay";

const still = { event: undefined, tick: null };

interface Props {
  director: Director;
  motion: boolean;
  paint: React.RefObject<(() => void) | null>;
}

/** Only the diagram subscribes to moving coordinates. The stage owns playback and sound. */
function LiveField({ director, motion, paint }: Props) {
  const [drawing, setDrawing] = React.useState<React.ContextType<typeof Current>>(still);
  React.useLayoutEffect(() => {
    let previous: ReturnType<Director["frame"]> = null;
    let wasMoving: boolean | undefined;
    const draw = () => {
      // The floating window copies this field, also with the page out of sight.
      if (document.hidden && !document.pictureInPictureElement) return;
      const { canSkip, replaying, settled } = director.snapshot();
      const frame = director.frame();
      const manualReplay = frame?.replaying && director.snapshot().clip?.kind === "manual";
      const moving = manualReplay || (motion && (canSkip || replaying || !settled));
      // Skip paused ticks, idle time and a second notification of the same frame.
      if (
        moving === wasMoving &&
        frame?.script === previous?.script &&
        (!moving || frame?.time === previous?.time)
      )
        return;
      previous = frame;
      wasMoving = moving;
      const event = frame?.script.event;
      if (!frame || !event || event.kind === "session") setDrawing(still);
      else if (moving) setDrawing({ event, tick: null, ...project(frame) });
      else if (motion && "endsHalf" in event && event.endsHalf) {
        // The Radio clock keeps running between plays. Hold the outgoing
        // team at the last scripted position until the next act takes over.
        const { script } = frame;
        setDrawing({ ...still, actors: project({ script, time: script.duration }).actors });
      } else setDrawing(still);
    };
    paint.current = draw;
    draw();
    const unsubscribe = director.subscribe(draw);
    return () => {
      unsubscribe();
      paint.current = null;
    };
  }, [director, motion, paint]);

  return (
    <Current.Provider value={drawing}>
      <Diagram />
    </Current.Provider>
  );
}

export function useFieldScreen(
  director: Director,
  enabled: boolean,
  reducedMotion: boolean,
  pacing: Pacing,
): { field: React.ReactNode; onFieldFrame: (() => void) | undefined } {
  const paint = React.useRef<(() => void) | null>(null);
  const draw = React.useCallback(() => paint.current?.(), []);
  const motion = !reducedMotion && pacing !== "instant";
  return {
    field: enabled ? <LiveField director={director} motion={motion} paint={paint} /> : null,
    onFieldFrame: enabled ? draw : undefined,
  };
}
