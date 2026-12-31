import { CameraRig } from "@blipit/scene3d/renderer/cameras/CameraRig";
import { sampleActor, toWorld } from "@blipit/scene3d/timeline/sampling";
import type { PlayEvent } from "@feat/gameplay/context/index";
import { PerspectiveCamera, Vector3 } from "three";
import { beforeAll, expect, it } from "vitest";

import { playGame } from "@test/helpers/broadcast";

import { filmWhere } from "../../regressions/games.testHelper";
import type { PlayScript } from "../../timeline/playScript";

const batterOf = (event: PlayEvent) => ("batterId" in event ? event.batterId : null);

/** The first inning, every later hitter's first pitch until the fourth, and then the first of each half. */
const plays: PlayScript[] = [];
let events: PlayEvent[];
let wanted: PlayEvent[];
beforeAll(() => {
  events = playGame(42).events;
  const opens = (event: PlayEvent, i: number) => events[i - 1]?.battingTeam !== event.battingTeam;
  const comesUp = (event: PlayEvent, i: number) =>
    opens(event, i) || batterOf(events[i - 1]) !== batterOf(event);
  wanted = events.filter(
    (event, i) => event.inning === 1 || (event.inning < 4 ? comesUp(event, i) : opens(event, i)),
  );
});
// A part at a time, so that no step is long on a slow computer.
const PARTS = 8;
for (let part = 0; part < PARTS; part++)
  beforeAll(() => {
    const size = Math.ceil(wanted.length / PARTS);
    const now = new Set(wanted.slice(part * size, (part + 1) * size));
    plays.push(...filmWhere(events, (event) => now.has(event)));
  });

/** Tallest a card gets, and the controls below it, in CSS pixels. The browser tests hold it to this. */
const CARD_AND_CONTROLS = { phone: 138, wide: 150 };
/** Share of the width a card may take where the picture is wider than a phone. */
const CARD_WIDTH = 0.36;

/** From the chest up; on wide pictures the whole body but the shoes, because there the card is beside it. */
const CHEST_UP = [1.3, 1.5, 1.75];
const WHOLE_BODY = [0.25, 0.5, 0.9, ...CHEST_UP];

it.each([
  ["small phone, in the page", 320, 400],
  ["phone, in the page", 390, 487],
  ["phone, full screen", 390, 844],
  ["phone, sideways", 844, 366],
  ["tablet, sideways", 1180, 640],
  ["desktop", 1920, 1080],
])("cards stay clear of a batter coming up (%s)", (_, width, height) => {
  const phone = width <= 640;
  const camera = new PerspectiveCamera(30, width / height, 0.3, 900);
  const rig = new CameraRig(camera);
  const covered: string[] = [];
  let looks = 0;
  for (const script of plays) {
    const { event } = script;
    const batter = script.actors.find(({ role }) => role === "batter");
    if (event.kind !== "pitch" || !batter) continue;
    script.shots.forEach((shot, i) => {
      // By the time he runs, the card about him coming up is long gone.
      if (shot.subject !== "batter" || shot.kind === "runner" || shot.t >= script.revealAt) {
        // Seen all the same: the next shot may swing over from it instead of cutting.
        rig.update({ script, time: shot.t, replaying: false }, "auto", 0.5);
        return;
      }
      const end = Math.min(script.shots[i + 1]?.t ?? script.duration, script.revealAt);
      // Someone on the move may brush the card's edge; it must not stay that way.
      let before = new Set<number>();
      for (let time = shot.t; time < end; time += 0.5) {
        const now = new Set<number>();
        rig.update({ script, time, replaying: false }, "auto", 0.5);
        camera.updateMatrixWorld();
        const { root, scale, pose } = sampleActor(batter, time);
        const [x, , z] = toWorld(root, scale, pose.pelvis);
        looks++;
        for (const y of phone ? CHEST_UP : WHOLE_BODY) {
          const seen = new Vector3(x, y, z).project(camera);
          const left = ((seen.x + 1) / 2) * width;
          const bottom = ((seen.y + 1) / 2) * height;
          const inCard =
            bottom < CARD_AND_CONTROLS[phone ? "phone" : "wide"] &&
            (phone || left < width * CARD_WIDTH);
          if (!inCard || bottom <= 0 || left <= 0) continue;
          now.add(y);
          if (before.has(y))
            covered.push(`${shot.kind} ${event.seq} at ${time.toFixed(1)}, ${y} m up`);
        }
        before = now;
      }
    });
  }
  expect(plays.length).toBe(wanted.length);
  expect(looks).toBeGreaterThan(50);
  expect(covered.slice(0, 10)).toEqual([]);
});
