import type { CameraView } from "@blipit/broadcast/renderer/scene/BroadcastScene";
import { buildPlayScript } from "@blipit/broadcast/timeline/buildScript";
import type { SavedPlayerLooks } from "@blipit/broadcast/timeline/physique";
import type { PlayScript } from "@blipit/broadcast/timeline/playScript";
import { PEN, penPoint, penYaw } from "@blipit/scene3d/field/bullpen";
import type { GroundPoint, Vec3 } from "@blipit/scene3d/field/geometry";
import { pitchPoint } from "@blipit/scene3d/field/strikeZone";
import type { ActorTrack, BallSegment } from "@blipit/scene3d/timeline/types";
import { currentMovement } from "@feat/gameplay/engineAdapter/physics";
import type { PracticePitch } from "@feat/gameplay/engineAdapter/practice";

// Move the recorded play as a unit. The original pitch and all local skeletal poses stay intact.
const yaw = penYaw(1, "plate");
const [ox, oz] = penPoint(1, { along: PEN.plate, out: PEN.lanes[0] });
const c = Math.cos(yaw),
  s = Math.sin(yaw);
const turn = ([x, y, z]: Vec3): Vec3 => [x * c + z * s, y, z * c - x * s];
const place = (point: Vec3): Vec3 => {
  const [x, y, z] = turn(point);
  return [ox + x, y, oz + z];
};
const ground = ([x, z]: GroundPoint): GroundPoint => {
  const [a, , b] = place([x, 0, z]);
  return [a, b];
};

function move(track: ActorTrack): ActorTrack {
  const { forced } = track;
  return {
    ...track,
    path: track.path.map((key) => ({
      ...key,
      at: ground(key.at),
      yaw: key.yaw === undefined ? undefined : key.yaw + yaw,
    })),
    segments: track.segments.map((part) =>
      part.watch ? { ...part, watch: ground(part.watch) } : part,
    ),
    reaches: track.reaches.map((reach) =>
      reach.target ? { ...reach, target: place(reach.target) } : reach,
    ),
    forced: forced?.at ? { ...forced, at: place(forced.at) } : forced,
  };
}

function carry(ball: BallSegment): BallSegment {
  switch (ball.kind) {
    case "dead":
      return { ...ball, at: place(ball.at) };
    case "held":
      return ball;
    case "roll":
      return { ...ball, from: place(ball.from), to: place(ball.to) };
    case "flight":
      return {
        ...ball,
        from: place(ball.from),
        to: place(ball.to),
        accel: turn(ball.accel),
        spin: ball.spin && turn(ball.spin),
      };
  }
}

export function delivery(
  pitch: PracticePitch,
  options: { saved: SavedPlayerLooks; hitter: boolean },
) {
  const event = pitch.answer({ swing: false });
  const play = buildPlayScript(event, {
    movement: currentMovement,
    stage: null,
    pacing: "brisk",
    saved: options.saved,
  });
  const script: PlayScript = {
    ...play,
    actors: play.actors
      .filter(({ role }) => role === "P" || role === "C" || (options.hitter && role === "batter"))
      .map(move),
    ball: play.ball.map(carry),
    spareBalls: [],
    inNet: null,
  };
  const plate = script.thrownAt!;
  return {
    script,
    release: plate - pitch.flight.arrives,
    end: Math.min(plate + 0.43, script.duration),
  };
}

// SVG meet scaling and the camera use the same pixels per half-zone at the plate.

export function framing(heightCm: number) {
  const scale = heightCm / 183;
  const [, middle] = pitchPoint({ x: 0, y: 0 }, scale, 0);
  const [right, top] = pitchPoint({ x: 1, y: 1 }, scale, 0);
  const half = top - middle;
  return {
    ratio: right / half,
    view: ({ clientWidth: w, clientHeight: h }: HTMLCanvasElement, windup: boolean): CameraView => {
      if (windup)
        return {
          at: place([-3.5, 1.64, -15.8]),
          to: place([0, 1.3, -17.9]),
          fov: Math.max(42, (30 * h) / w),
        };
      const unit = Math.min(w / 6, h / 9);
      const depth = 14 - 0.2159;
      return {
        at: place([0, middle, -14]),
        to: place([0, middle, 0]),
        fov: (360 / Math.PI) * Math.atan((half * h) / (2 * unit * depth)),
        shift: (-0.5 * unit) / h,
      };
    },
  };
}
