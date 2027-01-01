import type { GroundPoint } from "@blipit/scene3d/field/geometry";
import type { ActorTrack, PathKey } from "@blipit/scene3d/timeline/types";
import { describe, expect, it } from "vitest";

import type { ActorDraft } from "./actorDraft";
import { keepApart, spotAt } from "./keepApart";

/** Seconds that everybody takes over their way. */
const SECONDS = 8;

/** Somebody who walks from one spot to another, or stands there if the two are the same. */
const person = (from: GroundPoint, to: GroundPoint = from): ActorDraft => {
  const path = Array.from({ length: SECONDS * 10 + 1 }, (_, i): PathKey => {
    const k = i / (SECONDS * 10);
    const at: GroundPoint = [from[0] + (to[0] - from[0]) * k, from[1] + (to[1] - from[1]) * k];
    return { t: i / 10, at, yaw: 0 };
  });
  const motion = from === to ? "stand" : "walk";
  const track = {
    role: "exit_0",
    team: null,
    path,
    segments: [{ motion, t0: 0, t1: SECONDS }],
    visible: [0, SECONDS],
  };
  return { track: track as unknown as ActorTrack } as ActorDraft;
};

const nearest = (a: ActorDraft, b: ActorDraft): number =>
  Math.min(
    ...a.track.path.map(({ t }) => {
      const [p, q] = [spotAt(a.track.path, t), spotAt(b.track.path, t)];
      return Math.hypot(p[0] - q[0], p[1] - q[1]);
    }),
  );

/** When and where somebody sets off and arrives. */
const ends = ({ track }: ActorDraft) => [track.path[0], track.path.at(-1)!];

describe("people whose ways cross", () => {
  it("step round each other, and set off and arrive as before", () => {
    const [one, other] = [person([-5, 0], [5, 0]), person([5, 0.1], [-5, 0.1])];
    const before = [ends(one), ends(other)];
    keepApart([one, other], { until: SECONDS });
    expect(nearest(one, other)).toBeGreaterThan(0.9);
    expect([ends(one), ends(other)]).toEqual(before);
    expect(one.track.path.map(({ t }) => t)).toEqual(other.track.path.map(({ t }) => t));
    // They look where they go.
    expect(one.track.path.some(({ yaw }) => Math.abs(yaw!) > 0.1)).toBe(true);
  });

  it("go round somebody who stands there, who stays put", () => {
    const [walker, stander] = [person([-5, 0], [5, 0]), person([0, 0.2])];
    const stood = stander.track.path;
    keepApart([walker, stander], { until: SECONDS });
    expect(nearest(walker, stander)).toBeGreaterThan(0.9);
    expect(stander.track.path).toEqual(stood);
  });

  it("are left alone if they may not be asked to move", () => {
    const [one, other] = [person([-5, 0], [5, 0]), person([5, 0.1], [-5, 0.1])];
    const usual = [one.track.path, other.track.path];
    keepApart([one, other], { until: SECONDS, movable: () => false });
    expect([one.track.path, other.track.path]).toEqual(usual);
  });

  it("are left alone before and after the time asked about", () => {
    const [one, other] = [person([-5, 0], [5, 0]), person([5, 0.1], [-5, 0.1])];
    const usual = [one.track.path, other.track.path];
    // They meet after four seconds.
    keepApart([one, other], { until: 2 });
    keepApart([one, other], { since: 6, until: SECONDS });
    expect([one.track.path, other.track.path]).toEqual(usual);
  });
});
