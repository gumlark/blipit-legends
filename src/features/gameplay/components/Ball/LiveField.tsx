import * as React from "react";

import { Director, useHeldBack } from "@blipit/broadcast/classic";
import { useBroadcastSettings } from "@blipit/broadcast/components/settings";
import { useClassicRadio } from "@blipit/broadcast/hooks/useClassicRadio";
import { useAuthoritativeGameContext, usePlayEvents } from "@feat/gameplay/context/index";
import type { PresentationGate } from "@feat/gameplay/context/presentation";
import { useOutOfView } from "@feat/gameplay/hooks/useAway";
import { useMediaQuery } from "@shared/hooks/useMediaQuery";

import { usePlayback, useTransportActions } from "./Playback";
import { project } from "./project";
import { Current } from "./useClassicPlay";

const onOpen = () => {};
const still = { event: undefined, tick: null };
const FRAME_MS = 1000 / 30;

/** Use the Director's current act, even during a replay. Frame time belongs
 * to this act; wall time and the last pitch number cannot identify it. */
function sample(director: Director, reduced: boolean) {
  const frame = director.frame();
  if (!frame || reduced || frame.script.event.kind === "session") return still;
  return { event: frame.script.event, tick: null, ...project(frame) };
}

function LiveField({ gate, children }: React.PropsWithChildren<{ gate: PresentationGate }>) {
  const live = useAuthoritativeGameContext();
  const events = usePlayEvents();
  const [{ pacing, captions }] = useBroadcastSettings();
  const { paused, announcementVolume, musicVolume } = usePlayback();
  const hidden = useOutOfView();
  const reduced = useMediaQuery("(prefers-reduced-motion: reduce)");
  const radio = useClassicRadio({ paused: paused || hidden, announcementVolume, musicVolume });
  const seen = React.useRef(events.at(-1)?.seq ?? 0);
  const [director] = React.useState(() => {
    const created = new Director(
      pacing,
      {
        ...radio.listener,
        mayIntroduce: () => false,
      },
      seen.current,
    );
    created.standBy({
      kind: "session",
      seq: seen.current,
      before: live,
      after: live,
      inning: live.inning,
      battingTeam: live.atBat,
    });
    return created;
  });
  const show = React.useSyncExternalStore(director.subscribe, director.snapshot);
  const [drawing, setDrawing] = React.useState<React.ContextType<typeof Current>>(still);

  useHeldBack({
    gate,
    source: director,
    park: live.gameInstanceId ?? live.teams.join(" at "),
    ready: true,
    whenReady: radio.whenReady,
    onOpen,
  });
  React.useEffect(() => director.setPacing(pacing), [director, pacing]);
  React.useEffect(() => director.setPaused(paused), [director, paused]);
  React.useEffect(() => {
    const fresh = events.filter((event) => event.seq > seen.current);
    if (!fresh.length) return;
    seen.current = fresh[fresh.length - 1].seq;
    director.enqueue(fresh);
  }, [director, events]);

  // A manual replay holds the next pitch. It never dispatches a game action.
  const hold = gate.hold;
  React.useLayoutEffect(() => (show.replaying ? hold() : undefined), [hold, show.replaying]);
  const deciding = live.pendingDecision !== null;
  const actions = React.useMemo(
    () => ({
      canSkip: show.canSkip || show.replaying,
      canReplay: show.canReplay && !deciding && !reduced,
      replaying: show.replaying,
      skip: () => (show.replaying ? director.endReplay() : director.skip()),
      replay: () => (show.replaying ? director.endReplay() : director.startReplay()),
    }),
    [director, show.canSkip, show.canReplay, show.replaying, deciding, reduced],
  );
  useTransportActions(actions);

  // While a play is live, advance its sole clock in seconds. Only the SVG
  // subscribes to moving coordinates. Stop requesting frames between plays.
  const moving = show.canSkip || show.replaying || !show.settled;
  React.useEffect(() => {
    if (hidden) return;
    if (!moving || pacing === "instant") {
      const last = director.frame();
      // Neither side is in its ready alignment between halves. Keep the
      // outgoing track until the next script continues its walk to the rail.
      setDrawing(
        !reduced &&
          pacing !== "instant" &&
          last &&
          "endsHalf" in last.script.event &&
          last.script.event.endsHalf
          ? { ...still, actors: project(last).actors }
          : still,
      );
      return;
    }
    setDrawing(sample(director, reduced));
    if (paused && !show.replaying) return;
    let last = performance.now();
    let id: number;
    const tick = (now: number) => {
      const elapsed = now - last;
      if (elapsed >= FRAME_MS - 1) {
        last = now;
        director.advance(elapsed / 1000);
        if (!reduced) setDrawing(sample(director, false));
      }
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [director, hidden, paused, reduced, moving, show.replaying, pacing]);

  return (
    <Current.Provider value={drawing}>
      {children}
      {captions && radio.caption && (
        <div key={radio.caption} data-testid="classic-caption">
          {radio.caption}
        </div>
      )}
    </Current.Provider>
  );
}

export default LiveField;
