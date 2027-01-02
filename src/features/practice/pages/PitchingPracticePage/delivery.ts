import type { CameraView } from "@blipit/broadcast/renderer/scene/BroadcastScene";
import { buildPlayScript } from "@blipit/broadcast/timeline/buildScript";
import type { SavedPlayerLooks } from "@blipit/broadcast/timeline/physique";
import type { PlayScript } from "@blipit/broadcast/timeline/playScript";
import { pitchPoint } from "@blipit/scene3d/field/strikeZone";
import { currentMovement } from "@feat/gameplay/engineAdapter/physics";
import type { PracticePitch } from "@feat/gameplay/engineAdapter/practice";

export function delivery(
  pitch: PracticePitch,
  options: { saved: SavedPlayerLooks; hitter: boolean },
) {
  const taken = pitch.answer({ swing: false });
  // The simulator needs a batter for its strike zone. An empty box has nobody to deflect the ball.
  const event =
    !options.hitter && taken.recorded?.call === "hitBatter"
      ? {
          ...taken,
          result: null,
          outcome: "ball" as const,
          recorded: { ...taken.recorded, call: "ball" as const },
        }
      : taken;
  const play = buildPlayScript(event, {
    movement: currentMovement,
    stage: null,
    pacing: "brisk",
    saved: options.saved,
  });
  const script: PlayScript = {
    ...play,
    actors: play.actors.filter(
      ({ role }) => role === "P" || role === "C" || (options.hitter && role === "batter"),
    ),
    spareBalls: [],
    inNet: null,
  };
  const plate = script.thrownAt!;
  return {
    script,
    release: plate - pitch.flight.arrives,
    end: Math.min(plate + 0.76, script.duration),
  };
}

// A single center-field lens sees the throwing shoulder and the plate. Match the
// overlay at the crossing plane, leaving room for tips above and pitch buttons below.
const width = 5.2;
const height = 10;
const lift = 0.75;
export const laneBox = [-width / 2, -height / 2 - lift, width, height].join(" ");
export function framing(heightCm: number) {
  const [, middle] = pitchPoint({ x: 0, y: 0 }, heightCm / 183, 0);
  const [right, top] = pitchPoint({ x: 1, y: 1 }, heightCm / 183, 0);
  const half = top - middle;
  return {
    ratio: right / half,
    view: ({ clientWidth: w, clientHeight: h }: HTMLCanvasElement): CameraView => {
      const unit = Math.min(w / width, h / height);
      const offset = Math.min(1.56, (1.14 * w) / h);
      const depth = Math.hypot(37 - 0.2159, 2.1 - middle, offset);
      return {
        at: [-offset, 2.1, -37],
        to: [0, middle, -0.2159],
        fov: (360 / Math.PI) * Math.atan((half * h) / (2 * unit * depth)),
        shift: (-lift * unit) / h,
      };
    },
  };
}
