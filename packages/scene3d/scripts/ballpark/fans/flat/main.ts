/** Photographs every spectator from every side, for `bake.mjs`. */
import { createBatches, FLOATS } from "@blipit/scene3d/renderer/ballpark/crowd/batches";
import {
  FLAT_PIXELS,
  FLAT_POSES,
  FLAT_SIDES,
  FLAT_SIZE,
} from "@blipit/scene3d/renderer/ballpark/crowd/flatSheet";
import { loadCrowd } from "@blipit/scene3d/renderer/ballpark/crowd/library";
import { CAPPED, Pattern, type Person } from "@blipit/scene3d/renderer/ballpark/crowd/people";
import { createPeopleTexture } from "@blipit/scene3d/renderer/ballpark/crowd/peopleTexture";
import { AmbientLight, Color, OrthographicCamera, Scene, Texture, WebGLRenderer } from "three";

/** Drawn this many times larger, then shrunk, which keeps the edges smooth. */
const LARGER = 4;
const across = FLAT_POSES.length * FLAT_SIDES;
const { width, height } = FLAT_SIZE;

const renderer = new WebGLRenderer({ alpha: true, preserveDrawingBuffer: true });
renderer.setSize(across * FLAT_PIXELS.width * LARGER, FLAT_PIXELS.height * LARGER);
renderer.setClearColor(0, 0);
document.body.append(renderer.domElement);
const library = await loadCrowd("", 1);

const camera = new OrthographicCamera(0, across * width, height, 0, 0.1, 20);
camera.position.set(0, 0, 10);

const shoot = (body: number, shirt: string, cap: string): string => {
  const people = Array.from({ length: across }, (_, k) => ({
    seat: { x: (k + 0.5) * width, y: 0, z: 0, yaw: ((k % FLAT_SIDES) * Math.PI) / 4 },
    body,
    cap: CAPPED.has(body),
    shades: false,
    pattern: Pattern.plain,
    loyal: false,
    scale: 1,
    headWidth: 1,
    build: { girth: 0, belly: 0 },
    colors: { shirt: new Color(shirt), trim: new Color(shirt), cap: new Color(cap) },
  })) as unknown as Person[];
  const texture = createPeopleTexture(people, 1);
  // Everybody leans and fades alike: these are one person, seen many times.
  const data = texture.image.data as Float32Array;
  for (let k = 0; k < across; k++) data[k * 12 + 9] = 0.5;
  const batches = createBatches();
  const batch = batches.add({
    library,
    people: texture,
    letters: new Texture(),
    body,
    level: 1,
    capacity: across,
    rich: false,
    light: 1,
  });
  people.forEach((_, k) => {
    const pose = library.pose(FLAT_POSES[Math.floor(k / FLAT_SIDES)]!);
    batch.data.set([k, pose, pose, 0, 0, 0, -1, 0], k * FLOATS);
  });
  batch.count = across;
  batch.flush();
  const scene = new Scene();
  scene.add(new AmbientLight("#ffffff", Math.PI), batches.group);
  renderer.render(scene, camera);
  const picture = renderer.domElement.toDataURL("image/png");
  batches.dispose();
  return picture;
};

Object.assign(window, { shoot, bodies: library.bodies.length, layout: { across, FLAT_PIXELS } });
