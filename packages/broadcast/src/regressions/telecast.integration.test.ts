import { groundHeight } from "@blipit/scene3d/field/ground";
import { distanceToWall } from "@blipit/scene3d/renderer/ballpark/layout";
import { CameraRig } from "@blipit/scene3d/renderer/cameras/CameraRig";
import { contactOf } from "@blipit/scene3d/timeline/contact";
import { bodyAt, sampleActor, sampleRoot, toWorld } from "@blipit/scene3d/timeline/sampling";
import type { Quaternion } from "three";
import { PerspectiveCamera, Vector3 } from "three";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { playGame } from "@test/helpers/broadcast";
import { takeTurn } from "@test/helpers/takeTurn";

import { buildPlayScript } from "../timeline/buildScript";
import type { PlayScript } from "../timeline/playScript";
import { stageAfter } from "../timeline/stage";
import { isShown, label } from "./games.testHelper";

/**
 * Whether the picture is put together like a baseball telecast. The numbers come from
 * docs/broadcast/directing.md.
 */
vi.setConfig({ testTimeout: 60_000 });

const SCREENS = [
  ["upright", 0.46],
  ["wide", 1.78],
] as const;

/** Metres from the stands to the cameras in the wells and behind the backstop. */
const AT_THE_WALL = 2;

const lengths = ({ shots, duration }: PlayScript): number[] =>
  shots.map(({ t }, i) => Math.min(shots[i + 1]?.t ?? duration, duration) - t);
const median = (values: number[]): number => values.sort((a, b) => a - b)[values.length >> 1];

/** Plays that follow each other, as long a stretch as it takes to see how the pictures follow. */
const OPENING = 40;
const openings = new Map<number, PlayScript[]>();
for (const seed of [11, 42]) {
  const scripts: PlayScript[] = [];
  openings.set(seed, scripts);
  // A few plays at a time, because the limit on a step also has to hold on slow machines.
  const PART = 10;
  for (let from = 0; from < OPENING; from += PART)
    beforeAll(() => {
      const last = scripts.at(-1);
      let stage = last ? stageAfter(last) : null;
      for (const event of playGame(seed).events.slice(from, from + PART)) {
        const script = buildPlayScript(event, { stage, pacing: "realistic" });
        stage = stageAfter(script);
        scripts.push(script);
      }
    });
}

describe.each([11, 42])("the telecast of game %s", (seed) => {
  let game: PlayScript[];
  let pitches: PlayScript[];
  beforeAll(() => {
    game = openings.get(seed)!;
    pitches = game.filter(({ event }) => event.kind === "pitch");
  });

  it("holds its pictures: about half a dozen seconds, not a cut every three", () => {
    const all = game.flatMap(lengths);
    expect(median(all)).toBeGreaterThan(4.5);
    expect(all.length / game.length).toBeLessThan(4.3);
    expect(all.filter((seconds) => seconds < 1).length / all.length).toBeLessThan(0.02);
  });

  it("shows every pitch from center field, whatever comes next", () => {
    const elsewhere = pitches.filter((script) => {
      const release = script.cues.find((cue) => cue.kind === "booth" && cue.beat === "windup")?.t;
      if (release === undefined) return false;
      const onAir = script.shots.filter(({ t }) => t <= release).pop();
      return onAir?.kind !== "center_field";
    });
    expect(elsewhere.map(({ event }) => event.seq)).toEqual([]);
  });

  it("does not know that a ball will be hit before it is", () => {
    const camera = new PerspectiveCamera(30, 1.78, 0.3, 900);
    const early: string[] = [];
    let fouls = 0;
    for (const script of pitches) {
      const contact = contactOf(script);
      if (contact === Infinity) continue;
      fouls++;
      const rig = new CameraRig(camera);
      rig.steady = true;
      const lens = [0.6, 0].map((before) => {
        rig.update({ script, time: contact - before, replaying: false }, "center_field", 0.3);
        return camera.fov;
      });
      if (Math.abs(lens[1] / lens[0] - 1) > 0.002) early.push(`${script.event.seq}: ${lens}`);
      const auto = new CameraRig(camera);
      auto.steady = true;
      const turns = [0.6, 0].map((before) => {
        auto.update({ script, time: contact - before, replaying: false }, "auto", 0.3);
        return camera.quaternion.clone();
      });
      if (turns[0].angleTo(turns[1]) > 0.0005) early.push(`${script.event.seq} turned`);
    }
    expect(fouls).toBeGreaterThan(8);
    expect(early).toEqual([]);
  });

  it("holds a camera the viewer picked through the pitch and from play to play", () => {
    const camera = new PerspectiveCamera(30, 1.78, 0.3, 900);
    const restless: string[] = [];
    for (const mode of ["center_field", "wide"] as const) {
      const rig = new CameraRig(camera);
      let last: { fov: number; turn: Quaternion } | null = null;
      for (const script of game) {
        for (let time = 0; time < 2; time += 1 / 30) {
          rig.update({ script, time, replaying: false }, mode, 1 / 30);
          const now = { fov: camera.fov, turn: camera.quaternion.clone() };
          const moved = last && now.turn.angleTo(last.turn) / ((now.fov * Math.PI) / 180);
          // After the last play the lens may still be on its way back from a ball.
          if (time > 0 || mode === "wide")
            if (moved && moved > 0.004) restless.push(`${mode} ${script.event.seq} ${moved}`);
          last = now;
        }
      }
    }
    expect(restless.slice(0, 5)).toEqual([]);
  });

  it("never shows the crowd twice in a row", () => {
    const twice = game.filter(({ shots }) =>
      shots.some(({ kind }, i) => kind === "crowd" && shots[i + 1]?.kind === "crowd"),
    );
    expect(twice.map(({ event }) => event.seq)).toEqual([]);
  });

  it.each(SCREENS)("films from outside the field, by hand (%s)", async (_, aspect) => {
    const camera = new PerspectiveCamera(30, aspect, 0.3, 900);
    const onTheGrass: string[] = [];
    const frozen: string[] = [];
    for (const script of game) {
      await takeTurn();
      const seconds = lengths(script);
      script.shots.forEach((shot, i) => {
        if (seconds[i] < 1.5 || ["scoreboard", "skyline"].includes(shot.kind)) return;
        const rig = new CameraRig(camera);
        const views = [0.3, 0.6, 0.9, 1.2].map((after) => {
          rig.update({ script, time: shot.t + after, replaying: false }, "auto", 0.3);
          return [camera.quaternion.x, camera.quaternion.y, camera.quaternion.z].join();
        });
        const { x, y, z } = camera.position;
        const name = `${shot.kind} ${script.event.seq}`;
        // In the air above the seats counts too: that is a deck, or a crane.
        if (distanceToWall(x, z) > AT_THE_WALL && y < 7) onTheGrass.push(name);
        if (new Set(views).size < views.length) frozen.push(name);
      });
    }
    expect(onTheGrass).toEqual([]);
    expect(frozen).toEqual([]);
  });

  it.each(SCREENS)("cuts nobody's head off in a close-up (%s)", async (_, aspect) => {
    const camera = new PerspectiveCamera(30, aspect, 0.3, 900);
    const cut: string[] = [];
    let looks = 0;
    for (const script of game) {
      await takeTurn();
      const seconds = lengths(script);
      script.shots.forEach((shot, i) => {
        const subject = script.actors.find(({ role }) => role === shot.subject);
        if (!subject || !shot.kind.match(/_close|profile/) || seconds[i] < 2) return;
        const rig = new CameraRig(camera);
        for (const after of [0.5, seconds[i] - 0.3]) {
          const time = shot.t + after;
          rig.update({ script, time, replaying: false }, "auto", 0.3);
          camera.updateMatrixWorld();
          const { root, scale, pose } = sampleActor(subject, time);
          const [x, y, z] = toWorld(root, scale, pose.pelvis);
          // Bent over, the head is lower than this.
          if (y - groundHeight(x, z) < 0.88) continue;
          looks++;
          if (new Vector3(x, y + 0.86 * scale, z).project(camera).y > 1)
            cut.push(`${shot.kind} ${shot.subject} ${script.event.seq} at ${time.toFixed(1)}`);
        }
      });
    }
    expect(looks).toBeGreaterThan(30);
    expect(cut).toEqual([]);
  });
});

describe("close-ups", () => {
  const CLOSE = new Set(["player_close", "face_close", "batter_close", "pitcher_close"]);
  /** Half the width of a body, in metres. */
  const BODY = 0.3;
  /** Height of a cap. A camera high above the wall looks over a player's head. */
  const HEAD = 1.9;
  /** What the close-up is about, metres above the ground. */
  const CHEST = 1.2;
  /** Moments of a close-up to look at. Somebody may walk past, but not stand there. */
  const MOMENTS = 5;
  const WALKS_PAST = 1;

  /** Reported by a review: close-ups that showed somebody else's back. */
  it.each([11, 42])(
    "nobody stands in front of the player a close-up is about, seed %s",
    async (seed) => {
      const camera = new PerspectiveCamera(30, 1.78, 0.3, 900);
      const blocked: string[] = [];
      let looks = 0;
      for (const script of openings.get(seed)!) {
        await takeTurn();
        script.shots.forEach((shot, i) => {
          const subject = script.actors.find(({ role }) => role === shot.subject);
          const end = Math.min(script.shots[i + 1]?.t ?? Infinity, script.duration);
          if (!CLOSE.has(shot.kind) || !subject || end - shot.t < 0.6) return;
          looks++;
          const hidden = new Map<string, number>();
          for (let moment = 0.5; moment < MOMENTS; moment++) {
            const time = shot.t + ((end - shot.t) * moment) / MOMENTS;
            new CameraRig(camera).update({ script, time, replaying: false }, "auto", 1 / 30);
            const { pelvis } = bodyAt(subject, time);
            const [x, , z] = toWorld(sampleRoot(subject, time), subject.physique.height, pelvis);
            const { x: cx, y: height, z: cz } = camera.position;
            const length = Math.hypot(x - cx, z - cz);
            for (const other of script.actors) {
              if (other === subject || !isShown(other, time)) continue;
              const [ox, oz] = sampleRoot(other, time).at;
              const along = ((ox - cx) * (x - cx) + (oz - cz) * (z - cz)) / length;
              const aside = ((ox - cx) * (z - cz) - (oz - cz) * (x - cx)) / length;
              const line = height + ((CHEST - height) * along) / length;
              if (along > 0 && along < length - 0.2 && line < HEAD && Math.abs(aside) < BODY)
                hidden.set(other.role, (hidden.get(other.role) ?? 0) + 1);
            }
          }
          for (const [role, moments] of hidden)
            if (moments > WALKS_PAST)
              blocked.push(`${label(script, `${shot.subject}`, shot.t)}: ${role} ${moments}`);
        });
      }
      expect(looks).toBeGreaterThan(40);
      expect(blocked).toEqual([]);
    },
  );
});
