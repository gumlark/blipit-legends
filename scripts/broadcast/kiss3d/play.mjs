import { shotAt } from "./camera.mjs";
import { PerspectiveCamera, Quaternion, Scene, Vector3 } from "three";
import { FIRST } from "@blipit/scene3d/field/geometry";
import { ATMOSPHERES } from "@blipit/scene3d/renderer/ballpark/sky";
import { sampleBallTurn } from "@blipit/scene3d/timeline/ballTurn";
import { bagX, record, sample } from "../webgpu/fixture";
import { loadAssets } from "../webgpu/scene";
import { validate } from "../webgpu/comparison.mjs";
import { actors, binary } from "./actors.mjs";
import { anchored } from "./contract.mjs";
import { field } from "./field.mjs";
import { lights, reference } from "./lights.mjs";

const p = new Vector3(),
  q = new Quaternion(),
  s = new Vector3();
function write(data, index, node) {
  node.matrixWorld.decompose(p, q, s);
  p.toArray(data, index);
  q.toArray(data, index + 3);
  s.toArray(data, index + 7);
}

const torso = (poses) => {
  const [x, z] = poses[1].root.at;
  return [x, 1.15, z];
};
const first = [bagX, 0.064, FIRST[1]];

export async function prepare(open, { width, height }) {
  const fixture = await record();
  validate((moment, offset) => sample(fixture, moment, offset));
  const scene = new Scene();
  const camera = new PerspectiveCamera(27, 1280 / 720, 0.05, 200);
  const assets = await loadAssets();
  const team = actors(fixture, assets.library, scene);
  const people = await binary(team.glb);
  const park = await field(fixture, scene, assets, team.players[1].player);
  const { ball, bat, card, landing } = park;
  const pilot = await open(people, park.bytes, park.fade, devicePixelRatio, height);
  const bones = team.players.flatMap((player) => player.bones);
  const joints = new Float32Array(bones.length * 10);
  const data = new Float32Array(42);
  const focus = { force: first };
  for (const moment of ["bounce", "catch", "pitch", "bat", "run"]) {
    const { fixture: source, key } = anchored(fixture, moment);
    const anchor = sample(source, key, 0);
    focus[moment] = moment === "run" ? torso(anchor.poses) : anchor.ball;
  }
  let current;
  return {
    pilot,
    async draw(shot, offset, inspect = false, capture = false) {
      const { moment, light } = shot;
      const hop = moment === "bounce";
      const { fixture: source, key } = anchored(fixture, moment);
      const { poses, ...facts } = sample(source, key, offset);
      const fieldShot = ["pitch", "bat", "run"].includes(moment);
      if (fieldShot) {
        const launch = fixture.catch.script.event.recorded?.launch;
        facts.hasBat = poses[1].hasBat && !!poses[1].pose.batDir;
        if (moment === "bat" && offset === 0 && launch?.origin) {
          facts.launchGapM = Math.hypot(...facts.ball.map((v, i) => v - launch.origin[i]));
          facts.recordedBarrel = launch.bat;
        }
        delete facts.gloveGapM;
        delete facts.incoming;
        delete facts.soles;
      }
      const { eye, aim } = shotAt(
        moment,
        shot.lens,
        offset,
        focus[moment],
        facts.ball,
        hop ? first : torso(poses),
        first,
      );
      camera.position.set(...eye);
      camera.lookAt(...aim);
      camera.updateMatrixWorld();
      const a = ATMOSPHERES[light];
      if (current !== light) {
        pilot.lighting(lights(light));
        current = light;
      }
      if (hop) {
        card.position.set(...landing).addScaledVector(a.sun, 5 / a.sun.y);
        card.translateX(2);
        card.updateMatrixWorld();
      }
      const { script } = source[key];
      park.view.update(
        facts.ball,
        {
          ball: script.ball,
          time: facts.time,
          turned: () => sampleBallTurn(script, script.ball, facts.time),
        },
        camera,
      );
      team.apply(poses, camera, shot.reference === "3534e1cbc");
      data[39] = Number(fieldShot);
      team.players.forEach((a, i) => {
        data[40 + i] = a.levels.findIndex((pair) => pair[0].visible);
      });
      const contact = park.update(); // also propagates matrices after hand and finger adjustments
      camera.position.toArray(data, 0);
      data.set(aim, 3);
      data[6] = Number(hop);
      data[7] = ball.material.emissiveIntensity;
      data[8] = Number(!hop && bat.visible);
      write(data, 9, ball);
      if (hop) write(data, 19, card);
      if (data[8]) write(data, 29, bat);
      if (!hop) bones.forEach((bone, i) => write(joints, i * 10, bone));
      await pilot.draw(data, joints, contact, capture);
      if (!inspect) return;
      let maxJointError = 0;
      if (!hop) {
        const actual = pilot.joint_matrices();
        if (actual.length !== bones.length * 16) throw Error("Incomplete Kiss3d skeleton");
        bones.forEach((bone, i) => {
          bone.matrixWorld.elements.forEach((value, j) => {
            maxJointError = Math.max(maxJointError, Math.abs(actual[16 * i + j] - value));
          });
        });
        if (!(maxJointError < 0.0001)) throw Error("Kiss3d joint mismatch " + maxJointError);
      }
      return {
        ...facts,
        ...shot,
        offset,
        quality: "medium",
        width,
        height,
        anchorPitchNo: 254,
        camera: {
          position: camera.position.toArray(),
          quaternion: camera.quaternion.toArray(),
          fovYDegrees: camera.fov,
          near: camera.near,
          far: camera.far,
          aspect: camera.aspect,
        },
        ...reference(camera, a),
        shadeCard: hop ? card.matrixWorld.toArray() : null,
        actors: team.describe(),
        maxJointError,
        skinPrimitives: pilot.skins(),
        contactTriangles: contact.length / 15,
        displayedBall: ball.position.toArray(),
        ballNdc: ball.position.clone().project(camera).toArray(),
        ballScale: ball.scale.x,
        glow: ball.material.emissiveIntensity,
        rotation: ball.quaternion.toArray(),
        shutter: ball.material.userData.smear.value.toArray(),
        batWorld: data[8] ? bat.matrixWorld.toArray() : null,
        referenceOnly: ["shadowSpanM", "shadowBias", "shadowNormalBiasM", "shutter"],
      };
    },
  };
}
