/** Draws one ball twice in the game's park: today's path above, Rapier's below. Used by film.mjs. */
import { BALL_RADIUS } from "@blipit/scene3d/field/geometry";
import { createBallpark } from "@blipit/scene3d/renderer/ballpark";
import { loadFilm } from "@blipit/scene3d/renderer/finish/filmCurve";
import { BallView } from "@blipit/scene3d/renderer/scene/BallView";
import { PCFSoftShadowMap, PerspectiveCamera, Scene, Vector3, WebGLRenderer } from "three";

type Points = [number, number, number, number][];
export interface Clip {
  name: string;
  mph: number;
  angle: number;
  today: Points;
  rapier: Points;
}

const [WIDTH, HEIGHT] = [960, 540];
const TRAIL = 40;

/** Between two saved places gravity bends the way. Bare bounces are saved by themselves. */
const placeAt = (points: Points, time: number): [number, number, number] => {
  const next = points.findIndex(([t]) => t > time);
  if (next < 1) return points.at(next === 0 ? 0 : -1)!.slice(1) as [number, number, number];
  const [a, b] = [points[next - 1]!, points[next]!];
  const share = (time - a[0]) / (b[0] - a[0]);
  const mix = (i: 1 | 2 | 3) => a[i] + (b[i] - a[i]) * share;
  const flies = Math.max(a[2], b[2]) > 0.02;
  const bend = flies ? 4.905 * (time - a[0]) * (b[0] - time) : 0;
  return [mix(1), mix(2) + bend, mix(3)];
};

export const open = async () => {
  const canvas = document.createElement("canvas");
  const renderer = new WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(WIDTH, HEIGHT, false);
  loadFilm(renderer);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFSoftShadowMap;
  const scene = new Scene();
  const team = (home: boolean, primary: string) => ({
    primary,
    secondary: "#e8e4d8",
    home,
    abbreviation: home ? "HOM" : "AWY",
  });
  const park = await createBallpark({
    scene,
    renderer,
    quality: "medium",
    timeOfDay: "day",
    teams: [team(false, "#7a1f2b"), team(true, "#1d3a6b")],
    identity: "ball trial",
    baseUrl: "/",
  });
  const ball = new BallView(scene);
  const sheet = document.createElement("canvas");
  [sheet.width, sheet.height] = [WIDTH, HEIGHT * 2];
  const paper = sheet.getContext("2d")!;
  const cameras = [0, 1].map(() => new PerspectiveCamera(40, WIDTH / HEIGHT, 0.5, 900));
  const aims = [new Vector3(), new Vector3()];

  const draw = (clip: Clip, time: number, dt: number) => {
    [clip.today, clip.rapier].forEach((points, i) => {
      const camera = cameras[i]!;
      const aim = aims[i]!;
      const [x, height, z] = placeAt(points, time);
      // Today's code saves the room under the ball, Rapier its centre.
      const y = Math.max(BALL_RADIUS, i === 0 ? height + BALL_RADIUS : height);
      const target = new Vector3(x * 0.96, Math.max(1, y * 0.85), z * 0.96);
      if (dt === 0) aim.set(0, 1.5, -12);
      else aim.lerp(target, 1 - Math.exp(-dt * 5));
      camera.position.set(0, 8, 17);
      const metres = camera.position.distanceTo(aim);
      camera.fov = Math.max(8, Math.min(40, (2 * Math.atan(6.5 / metres) * 180) / Math.PI));
      camera.lookAt(aim);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      park.update(time, dt / 2, camera);
      ball.update([x, y, z], { ball: [], time }, camera);
      renderer.render(scene, camera);
      const top = i * HEIGHT;
      paper.drawImage(canvas, 0, top);
      paper.save();
      paper.beginPath();
      paper.rect(0, top, WIDTH, HEIGHT);
      paper.clip();
      for (let k = 2; k < TRAIL; k++) {
        const then = time - k * 0.02;
        if (then < 0) break;
        const [tx, ty, tz] = placeAt(points, then);
        const seen = new Vector3(tx, Math.max(BALL_RADIUS, ty), tz).project(camera);
        if (seen.z > 1) continue;
        paper.fillStyle = `rgba(255, 226, 92, ${0.75 * (1 - k / TRAIL)})`;
        paper.beginPath();
        paper.arc(((seen.x + 1) / 2) * WIDTH, top + ((1 - seen.y) / 2) * HEIGHT, 2.4, 0, 7);
        paper.fill();
      }
      // The ball itself, never smaller than this in a small picture.
      const now = new Vector3(x, y, z).project(camera);
      paper.fillStyle = "#fff";
      paper.beginPath();
      paper.arc(((now.x + 1) / 2) * WIDTH, top + ((1 - now.y) / 2) * HEIGHT, 4.5, 0, 7);
      paper.fill();
      paper.restore();
      const [ox, , oz] = points[0]!.slice(1) as [number, number, number];
      const feet = Math.round(Math.hypot(x - ox, z - oz) * 3.28084);
      paper.fillStyle = "rgba(0, 0, 0, 0.72)";
      paper.fillRect(0, top, 330, 62);
      paper.fillStyle = "#fff";
      paper.font = "bold 28px sans-serif";
      paper.fillText(i === 0 ? "Today" : "Rapier", 16, top + 41);
      paper.font = "24px sans-serif";
      paper.fillText(
        `${Math.min(time, points.at(-1)![0]).toFixed(1)} s   ${feet} ft`,
        140,
        top + 40,
      );
    });
    paper.fillStyle = "rgba(0, 0, 0, 0.72)";
    paper.fillRect(330, 0, WIDTH - 330, 62);
    paper.fillStyle = "#ffe25c";
    paper.font = "22px sans-serif";
    paper.fillText(`${clip.name}, ${clip.mph} mph`, 350, 40);
    paper.fillStyle = "#fff";
    paper.fillRect(0, HEIGHT - 1, WIDTH, 2);
    return sheet.toDataURL("image/jpeg", 0.9);
  };
  return { draw };
};
