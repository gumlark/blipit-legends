import type { GroundPoint, Vec3 } from "@blipit/scene3d/field/geometry";
import { dugoutSpot, FIRST, HOME, RUBBER, SECOND, THIRD } from "@blipit/scene3d/field/geometry";
import type { ActorRole, ActorTrack, PathKey } from "@blipit/scene3d/timeline/types";
import type { PlayEvent } from "@feat/gameplay/context/playEvents";
import { describe, expect, it } from "vitest";

import { faceFor } from "./moods";
import type { PlayScript } from "./playScript";
import type { SampleName } from "./samples.testHelper";
import { samplePlay } from "./samples.testHelper";

const REACTIONS = ["happy", "annoyed", "shouting"];
const REVEAL = 6;

const person = (
  role: ActorRole,
  team: 0 | 1 | null,
  path: PathKey[],
): ActorTrack & { role: ActorRole } => ({
  role,
  team,
  playerId: `${role}-${team}`,
  physique: { height: 1, heavy: 0, lean: 0, power: 0 },
  throws: "R",
  path,
  segments: [],
  reaches: [],
  equipment: { glove: "none", head: "cap" },
  visible: [0, 100],
});
const standing = (role: ActorRole, team: 0 | 1 | null, at: GroundPoint): ActorTrack =>
  person(role, team, [{ t: 0, at }]);

/** The batter, the pitcher, an outfielder and the plate umpire, on the sides of this event. */
const scriptOf = (event: PlayEvent, batterPath?: PathKey[], duration = 14): PlayScript => {
  const batting = event.battingTeam;
  const fielding = batting === 0 ? 1 : 0;
  return {
    event,
    duration,
    revealAt: REVEAL,
    significance: 0,
    highlight: [0, duration],
    actors: [
      person("batter", batting, batterPath ?? [{ t: 0, at: HOME }]),
      standing("P", fielding, RUBBER),
      standing("CF", fielding, [0, -90]),
      standing("ump_plate", null, [0, 2]),
    ],
    ball: [],
    spareBalls: [],
    cues: [],
    shots: [],
    hit: null,
  };
};
const play = (name: SampleName): PlayScript => scriptOf(samplePlay(name));

const actor = (script: PlayScript, role: ActorRole) => script.actors.find((a) => a.role === role)!;
const face = (
  script: PlayScript,
  role: ActorRole,
  t: number,
  { ball = null, earlier = null }: { ball?: Vec3 | null; earlier?: PlayScript | null } = {},
) => faceFor(script, actor(script, role), t, { ball, earlier });

const KINDS: SampleName[] = [
  "strikeoutSwinging",
  "strikeoutLooking",
  "single",
  "double",
  "triple",
  "homer",
  "groundOut",
  "doublePlay",
  "walk",
  "steal",
  "pitchingChange",
  "lastOut",
];

describe("moods", () => {
  it("never gives a result away before it is public", () => {
    const leaks = KINDS.flatMap((name) => {
      const script = play(name);
      return script.actors.flatMap(({ role }) =>
        [0, 0.3, 0.6, 0.9, 0.999]
          .map((k) => k * REVEAL)
          .filter((t) => REACTIONS.includes(face(script, role, t).mood))
          .map((t) => `${name} ${role} at ${t}`),
      );
    });
    expect(leaks).toEqual([]);
  });

  it.each(["strikeoutSwinging", "strikeoutLooking"] as const)(
    "annoys the batter and pleases the pitcher after a %s",
    (name) => {
      const script = play(name);
      expect(face(script, "batter", REVEAL + 1.5).mood).toBe("annoyed");
      expect(["happy", "shouting"]).toContain(face(script, "P", REVEAL + 1.5).mood);
    },
  );

  it.each(["double", "triple", "homer"] as const)("does the reverse for a %s", (name) => {
    const script = play(name);
    expect(["happy", "shouting"]).toContain(face(script, "batter", REVEAL + 1.5).mood);
    expect(face(script, "P", REVEAL + 1.5).mood).toBe("annoyed");
  });

  it("keeps a home run hitter smiling all the way around and into the dugout", () => {
    const bench = dugoutSpot(0);
    const around: PathKey[] = [HOME, FIRST, SECOND, THIRD, HOME, bench].map((at, i) => ({
      t: REVEAL + i * 6,
      at,
    }));
    const script = scriptOf(samplePlay("homer"), around, REVEAL + 32);
    for (let t = REVEAL + 1.5; t < script.duration; t += 1) {
      const { mood, intensity } = face(script, "batter", t);
      expect(["happy", "shouting"], `${t}`).toContain(mood);
      expect(intensity, `${t}`).toBeGreaterThan(0.4);
    }
  });

  it("carries a feeling into the next play until the pitch is near", () => {
    const earlier = play("strikeoutSwinging");
    expect(earlier.event.after.atBat).toBe(earlier.event.battingTeam);
    const next = play("ball");
    const mood = (t: number) => face(next, "P", t, { earlier }).mood;
    expect(["happy", "shouting"]).toContain(mood(0));
    expect(face(next, "P", 0).mood).toBe("focused");
    expect(mood(next.revealAt - 0.01)).not.toBe("annoyed");
  });

  it("keeps umpires neutral and every value in range", () => {
    for (const name of KINDS) {
      const script = play(name);
      for (const { role, team } of script.actors)
        for (const t of [0, REVEAL + 1, script.duration]) {
          const cue = face(script, role, t);
          expect(cue.intensity).toBeGreaterThanOrEqual(0);
          expect(cue.intensity).toBeLessThanOrEqual(1);
          if (team === null) expect(REACTIONS).not.toContain(cue.mood);
        }
    }
  });

  it("has the batter watch the pitcher's ball and the pitcher watch the plate", () => {
    const script = play("ball");
    const inHand: Vec3 = [RUBBER[0] + 0.3, 1.5, RUBBER[1]];
    expect(face(script, "batter", 1, { ball: inHand }).lookAt).toEqual(inHand);
    expect(face(script, "P", 1, { ball: inHand }).lookAt?.[2]).toBeCloseTo(0);
  });
});
