import type { Character, CharacterLibrary } from "@blipit/scene3d/renderer/types";
import { sampleActor } from "@blipit/scene3d/timeline/sampling";
import { Group, PerspectiveCamera } from "three";
import { beforeEach, describe, expect, it } from "vitest";

import { handPitch } from "../../testing/handPlays.testHelper";
import { buildPlayScript } from "../../timeline/buildScript";
import { ActorPool, HAIR_WITHIN } from "./ActorPool";

type Looks = ConstructorParameters<typeof ActorPool>[2];

/** Hair of players far away moves less than anybody can see, and costs as much as close by. */
describe("hair of players far away", () => {
  const script = buildPlayScript(handPitch(), { stage: null, pacing: "realistic" });
  const pitcher = script.actors.find(({ role }) => role === "P")!;
  const alone = { ...script, actors: [pitcher] };
  /** What the hair was told in each picture: to hang, to swing, or to go on from hanging still. */
  let told: (null | "hang" | "swing" | "gradually")[];
  let pool: ActorPool;
  let time: number;
  beforeEach(() => {
    told = [];
    time = 1;
    const library = {
      create: () =>
        ({
          object: new Group(),
          scale: 1,
          applyPose: () => {},
          setBat: () => {},
          swing: (_: unknown, gradually?: boolean) => {
            told[told.length - 1] = gradually ? "gradually" : "swing";
            return false;
          },
          hangHair: () => (told[told.length - 1] = "hang"),
          setDistance: () => {},
          dispose: () => {},
        }) as unknown as Character,
    } as unknown as CharacterLibrary;
    pool = new ActorPool(new Group(), library, [null, null] as unknown as Looks);
  });

  /** One picture for each distance, or two at one moment. */
  const lookFrom = (...distances: (number | [number, number])[]) => {
    for (const moment of distances) {
      for (const metres of [moment].flat()) look(metres);
      time += 1 / 60;
    }
    return told;
  };
  const look = (metres: number) => {
    const [x, z] = sampleActor(pitcher, time).root.at;
    const camera = new PerspectiveCamera(50);
    camera.position.set(x, 1.3, z + metres);
    camera.lookAt(x, 1.3, z);
    camera.updateMatrixWorld();
    told.push(null);
    pool.update(alone, time, camera);
  };

  it("hangs still", () => {
    expect(lookFrom(HAIR_WITHIN * 2, HAIR_WITHIN * 1.2, 5)).toEqual(["hang", "hang", "swing"]);
  });

  it("goes on from there when the camera comes closer, but starts anew after a cut", () => {
    expect(lookFrom(HAIR_WITHIN * 1.05, HAIR_WITHIN * 0.95, HAIR_WITHIN * 0.9)).toEqual([
      "hang",
      "gradually",
      "swing",
    ]);
    told = [];
    expect(lookFrom(HAIR_WITHIN * 2, HAIR_WITHIN * 0.9)).toEqual(["hang", "swing"]);
  });

  // In a stadium seat, the big screen has a camera of its own.
  it.each([
    [22.7, 27],
    [27, 22.7],
  ])("swings if one of two cameras is close, at %s and %s metres", (first, second) => {
    const both: [number, number] = [first, second];
    lookFrom(both, both, both);
    expect(told.filter((hair) => hair === "gradually")).toEqual([]);
    expect(told.slice(2)).toEqual(
      first < second ? ["swing", null, "swing", null] : ["hang", "swing", "hang", "swing"],
    );
  });

  it("doesn't start and stop on somebody at just that distance", () => {
    expect(lookFrom(HAIR_WITHIN * 0.99, HAIR_WITHIN * 1.05, HAIR_WITHIN * 0.99)).toEqual([
      "swing",
      "swing",
      "swing",
    ]);
  });
});
