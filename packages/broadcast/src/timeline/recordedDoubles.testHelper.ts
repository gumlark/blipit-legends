import { getMotionInfo } from "@blipit/scene3d/motion";
import type { ActorSegment } from "@blipit/scene3d/timeline/types";
import * as gamePhysics from "@feat/gameplay/engineAdapter/physics";

import { recordedGame } from "@test/helpers/recordedGame";

export const playback = () => {
  const movement = gamePhysics.currentMovement();
  if (!movement) throw Error("Load the game physics before replaying a live pitch");
  return { stage: null, pacing: "realistic" as const, movement };
};

export const pitchAt = async (seed: number, pitch: number) => {
  const event = (await recordedGame(seed, pitch)).findLast((e) => e.kind === "pitch");
  if (event?.kind !== "pitch" || !event.recorded?.track)
    throw new Error(`Missing pitch ${pitch} for seed ${seed}`);
  return event;
};

export const moment = (segment: ActorSegment, marker: "catch" | "touch") =>
  segment.t0 - segment.offset + getMotionInfo(segment.motion).markers[marker]!;
