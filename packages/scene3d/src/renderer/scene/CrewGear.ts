import {
  BoxGeometry,
  CylinderGeometry,
  DataTexture,
  Euler,
  Group,
  InstancedMesh,
  LinearFilter,
  LinearMipmapLinearFilter,
  MathUtils,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  RepeatWrapping,
  type Scene,
  SphereGeometry,
  SRGBColorSpace,
  Vector3,
} from "three";

import type { Vec3 } from "../../field/geometry";
import { groundHeight } from "../../field/ground";
import {
  BATTERS_BOX,
  MAT_BEHIND,
  MAT_LENGTH,
  MAT_WIDTH,
  matSpread,
  STENCIL_AHEAD,
} from "../../field/groundCare";
import { STENCIL } from "../../motion/clips/groundsWork";
import { draggedBehind, sampleActor, sampleRoot, toWorld } from "../../timeline/sampling";
import type { ActorTrack } from "../../timeline/types";
import { movesByItself } from "../finish/moving";

const UP = new Vector3(0, 1, 0);

/** Metres from the middle of somebody to the stencil they carry, by their side and in front. */
const [BESIDE, IN_FRONT] = [0.36, 0.5];
/** Width of the boards a stencil is made of. */
const BOARD = 0.18;

/** Pieces the hose on the ground is made of, and their length. */
const HOSE = { pieces: 26, each: 0.5 } as const;
const DROPS = 420;
/** Hands nearer to each other than this are both on the hose. */
const TOGETHER = 0.45;
const JET = { speed: 9.6, up: 0.36, seconds: 1.1 } as const;
const GRAVITY = 9.81;
/** Moments of its flight at which the jet is looked up. */
const JET_STEPS = 6;

/** Times the pattern repeats across a mat, and along it. */
const LINKS = [20, 13] as const;
/** Rows of steel links, with the dirt showing between them. */
const linkTexture = (): DataTexture => {
  const size = 8;
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const [x, y] = [i % size, Math.floor(i / size)];
    const link = (x + y) % size < 2 || (x - y + size) % size < 2;
    data.set(link ? [138, 132, 124, 255] : [70, 50, 38, 255], i * 4);
  }
  const texture = new DataTexture(data, size, size);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.repeat.set(...LINKS);
  texture.needsUpdate = true;
  return texture;
};

/** What the grounds crew works with: mats and their ropes, a hose and its water, chalk carts, stencils. */
export class CrewGear {
  private readonly group = new Group();
  private readonly mats: {
    mat: Mesh;
    links: DataTexture;
    bar: Mesh;
    ropes: readonly [Mesh, Mesh];
  }[] = [];
  private readonly hose: InstancedMesh;
  private readonly drops: InstancedMesh;
  private readonly carts: Group[] = [];
  private readonly stencils: { frame: Group; chalk: Group; tin: Mesh }[] = [];
  private readonly white: MeshStandardMaterial;
  private readonly body: MeshStandardMaterial;
  private readonly rubber: MeshStandardMaterial;
  private readonly paints: MeshStandardMaterial[] = [];
  private readonly water = new MeshStandardMaterial({
    color: 0xd5e0e6,
    roughness: 0.2,
    transparent: true,
    opacity: 0.38,
    depthWrite: false,
  });
  private readonly shapes = {
    box: new BoxGeometry(1, 1, 1),
    rod: new CylinderGeometry(1, 1, 1, 7),
    wheel: new CylinderGeometry(0.11, 0.11, 0.045, 14),
    drop: new SphereGeometry(1, 5, 4),
  };
  private readonly placer = new Object3D();
  private readonly aim = new Vector3();
  private readonly angles = new Euler();
  private readonly steel: MeshStandardMaterial;
  private readonly rope: MeshStandardMaterial;

  constructor(private readonly scene: Scene) {
    this.steel = this.paint(0x8d8a84, 0.5, 0.7);
    this.rope = this.paint(0xc9b48a, 0.95);
    const { rod, drop } = this.shapes;
    this.hose = new InstancedMesh(rod, this.paint(0x2f6b3a, 0.6), HOSE.pieces);
    this.drops = new InstancedMesh(drop, this.water, DROPS);
    this.paints.push(this.water);
    for (const many of [this.hose, this.drops]) {
      // Their places change every frame, and working out how far they reach costs more than it saves.
      many.frustumCulled = false;
      many.visible = false;
      this.group.add(many);
    }
    this.hose.castShadow = true;
    this.body = this.paint(0x6f2320, 0.75);
    this.rubber = this.paint(0x1d1e20, 0.8);
    this.white = this.paint(0xe6e2da, 1);
    this.group.visible = false;
    scene.add(this.group);
  }

  private paint(color: number, roughness: number, metalness = 0): MeshStandardMaterial {
    const material = movesByItself(new MeshStandardMaterial({ color, roughness, metalness }));
    this.paints.push(material);
    return material;
  }

  private buildCart(): Group {
    const { box, wheel, rod } = this.shapes;
    const cart = new Group();
    const add = (shape: Mesh["geometry"], material: MeshStandardMaterial): Mesh => {
      const mesh = new Mesh(shape, material);
      mesh.castShadow = true;
      cart.add(mesh);
      return mesh;
    };
    const hopper = add(box, this.body);
    hopper.scale.set(0.3, 0.3, 0.52);
    hopper.position.set(0, 0.32, 0.1);
    for (const x of [-0.19, 0.19])
      for (const z of [-0.12, 0.32]) {
        const turning = add(wheel, this.rubber);
        turning.rotation.z = Math.PI / 2;
        turning.position.set(x, 0.11, z);
      }
    for (const x of [-0.13, 0.13]) {
      const shaft = add(rod, this.steel);
      shaft.position.set(x, 0.68, -0.34);
      shaft.scale.set(0.012, 0.66, 0.012);
      shaft.rotation.x = -0.68;
    }
    const bar = add(rod, this.steel);
    bar.position.set(0, 0.93, -0.55);
    bar.scale.set(0.015, 0.56, 0.015);
    bar.rotation.z = Math.PI / 2;
    this.group.add(cart);
    return cart;
  }

  private matFor(n: number) {
    while (this.mats.length <= n) {
      const { box, rod } = this.shapes;
      const links = linkTexture();
      const woven = this.paint(0xffffff, 0.75, 0.35);
      woven.map = links;
      const [mat, bar] = [new Mesh(box, woven), new Mesh(rod, this.steel)];
      const ropes = [new Mesh(rod, this.rope), new Mesh(rod, this.rope)] as const;
      for (const mesh of [mat, bar, ...ropes]) {
        mesh.castShadow = mesh.receiveShadow = true;
        this.group.add(mesh);
      }
      this.mats.push({ mat, links, bar, ropes });
    }
    return this.mats[n];
  }

  /** Lays a rod of unit length from one point to another. */
  private span(rod: Object3D, from: Vec3, to: Vec3, thick: number): void {
    this.aim.set(to[0] - from[0], to[1] - from[1], to[2] - from[2]);
    const length = Math.max(1e-4, this.aim.length());
    rod.position.set((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2);
    rod.quaternion.setFromUnitVectors(UP, this.aim.divideScalar(length));
    rod.scale.set(thick, length, thick);
  }

  update(actors: readonly ActorTrack[], time: number): void {
    const working = actors.filter(
      ({ equipment, visible }) => equipment.tool && time >= visible[0] && time <= visible[1],
    );
    this.group.visible = working.length > 0;
    if (!this.group.visible) return;
    const withTool = (tool: string) => working.filter(({ equipment }) => equipment.tool === tool);
    const pulled = withTool("mat");
    pulled.forEach((track, n) => this.placeMat(track, time, n));
    this.mats.forEach(({ mat, bar, ropes }, n) => {
      for (const mesh of [mat, bar, ...ropes]) mesh.visible = n < pulled.length;
    });
    const [waters] = withTool("hose");
    this.hose.visible = waters !== undefined;
    this.drops.visible = false;
    if (waters) this.placeHose(waters, time);
    const carried = withTool("stencil");
    while (this.stencils.length < carried.length) this.stencils.push(this.buildStencil());
    this.stencils.forEach(({ frame, tin }, n) => {
      frame.visible = n < carried.length;
      tin.visible = false;
    });
    carried.forEach((track, n) => this.placeStencil(track, time, n));
    const pushed = withTool("cart");
    while (this.carts.length < pushed.length) this.carts.push(this.buildCart());
    this.carts.forEach((cart, n) => {
      cart.visible = n < pushed.length;
      if (!cart.visible) return;
      const { at, yaw } = sampleRoot(pushed[n], time);
      const [x, z] = [at[0] + Math.sin(yaw) * 0.98, at[1] + Math.cos(yaw) * 0.98];
      cart.position.set(x, groundHeight(x, z), z);
      cart.rotation.y = yaw;
    });
  }

  /** A frame of boards as large as a box, and the chalk that ends up along the middle of them. */
  private buildStencil(): { frame: Group; chalk: Group; tin: Mesh } {
    const [frame, chalk] = [new Group(), new Group()];
    const [wide, long] = BATTERS_BOX.half;
    const board = (into: Group, material: MeshStandardMaterial, [x, z, y, thick]: number[]) => {
      for (const side of [-1, 1])
        for (const along of [true, false]) {
          const mesh = new Mesh(this.shapes.box, material);
          mesh.position.set(along ? side * wide : 0, y, along ? 0 : side * long);
          mesh.scale.set(along ? x : 2 * wide + x, thick, along ? 2 * long + z : z);
          mesh.castShadow = mesh.receiveShadow = true;
          into.add(mesh);
        }
    };
    board(frame, this.steel, [BOARD, BOARD, 0, 0.022]);
    board(chalk, this.white, [0.1, 0.1, 0.013, 0.004]);
    const handle = new Mesh(this.shapes.rod, this.steel);
    handle.scale.set(0.014, 2 * wide, 0.014);
    handle.rotation.z = Math.PI / 2;
    frame.add(handle, chalk);
    this.group.add(frame);
    const tin = new Mesh(this.shapes.rod, this.white);
    tin.scale.set(0.05, 0.17, 0.05);
    tin.castShadow = true;
    this.group.add(tin);
    return { frame, chalk, tin };
  }

  /** Upright beside whoever carries it, or on the ground in front of them. */
  private placeStencil(track: ActorTrack, time: number, n: number): void {
    const { frame, chalk, tin } = this.stencils[n];
    const { at, yaw } = sampleRoot(track, time);
    const work = track.segments.find(
      ({ motion, t0, t1 }) => motion === "crew_stencil" && time >= t0 && time < t1,
    );
    const t = work ? time - work.t0 : 0;
    // Down and up again are the same way: round to the front of them, and then over.
    const { seconds, down } = STENCIL;
    const way = work ? Math.min(t, seconds - t) / down : 0;
    const round = MathUtils.smoothstep(way, 0, 0.5);
    const lies = MathUtils.smoothstep(way, 0.4, 1);
    const [x, y, z] = this.handOf(track, time);
    // Upright it goes round them like a gate, never nearer than this, so it can't pass through them.
    const from = yaw - ((1 - round) * Math.PI) / 2;
    const out = MathUtils.lerp(BESIDE, IN_FRONT, round);
    frame.position.set(at[0] + Math.sin(from) * out, y, at[1] + Math.cos(from) * out);
    const spot = [at[0] + Math.sin(yaw) * STENCIL_AHEAD, at[1] + Math.cos(yaw) * STENCIL_AHEAD];
    this.aim.set(spot[0], groundHeight(spot[0], spot[1]) + 0.014, spot[1]);
    frame.position.lerp(this.aim, lies);
    // The edge away from them comes down first, onto the ground and not into it.
    const leans = ((1 - lies) * Math.PI) / 2;
    const lower = (BATTERS_BOX.half[0] + BOARD / 2) * Math.sin(leans);
    frame.position.y = Math.max(frame.position.y, this.aim.y + lower);
    frame.quaternion.setFromEuler(this.angles.set(0, from + Math.PI / 2, leans, "YXZ"));
    // Shaken over the slots with the hand that carries the stencil.
    tin.visible = work !== undefined && t > STENCIL.down + 0.1 && t < STENCIL.up - 0.1;
    tin.position.set(x, y - 0.06, z);
    // The catcher's box is open toward the plate.
    chalk.children[3].visible = spot[1] < 1;
    chalk.visible = work !== undefined && t > (STENCIL.down + STENCIL.up) / 2 && t < STENCIL.up;
  }

  private handOf(track: ActorTrack, time: number): Vec3 {
    const { root, scale, pose } = sampleActor(track, time);
    const [x, y, z] = pose.handR;
    const [a, b, c] = pose.handDirR;
    return toWorld(root, scale, [x + a * 0.07, y + b * 0.07, z + c * 0.07]);
  }

  private placeMat(track: ActorTrack, time: number, n: number): void {
    const { mat, links, bar, ropes } = this.matFor(n);
    const { at } = draggedBehind(track, time, MAT_BEHIND);
    const { at: front } = draggedBehind(track, time, MAT_BEHIND - MAT_LENGTH / 2);
    const [dx, dz] = [front[0] - at[0], front[1] - at[1]];
    const yaw = Math.hypot(dx, dz) > 0.05 ? Math.atan2(dx, dz) : sampleRoot(track, time).yaw;
    const wide = MAT_WIDTH * matSpread(at);
    const floor = groundHeight(...at);
    mat.position.set(at[0], floor + 0.022, at[1]);
    mat.rotation.set(0, yaw, 0);
    // Folded, it lies in layers. The links stay as large as they are.
    links.repeat.x = (LINKS[0] * wide) / MAT_WIDTH;
    mat.scale.set(wide, 0.028 * Math.min(1.5, MAT_WIDTH / wide), MAT_LENGTH);
    const ahead = MAT_LENGTH / 2;
    const edge = (side: number): Vec3 => [
      at[0] + Math.sin(yaw) * ahead + (Math.cos(yaw) * side * wide) / 2,
      floor + 0.05,
      at[1] + Math.cos(yaw) * ahead - (Math.sin(yaw) * side * wide) / 2,
    ];
    this.span(bar, edge(-1), edge(1), 0.022);
    const hand = this.handOf(track, time);
    ropes.forEach((rope, i) => this.span(rope, edge(i ? 0.8 : -0.8), hand, 0.009));
  }

  private nozzleAt(track: ActorTrack, time: number): Vec3 {
    const { root, scale, pose } = sampleActor(track, time);
    const [[x, y, z], [a, , c]] = [pose.handR, pose.handDirR];
    const level = Math.max(1e-3, Math.hypot(a, c));
    const out = 0.24 / level;
    return toWorld(root, scale, [x + a * out, y + 0.08, z + c * out]);
  }

  private layPiece(i: number, from: Vec3, to: Vec3): void {
    this.span(this.placer, from, to, 0.021);
    this.placer.updateMatrix();
    this.hose.setMatrixAt(i, this.placer.matrix);
  }

  private placeHose(track: ActorTrack, time: number): void {
    // From the nozzle through both hands, down beside the leg and off the way they came.
    const { root, scale, pose } = sampleActor(track, time);
    const other = toWorld(root, scale, pose.handL);
    const held = [this.handOf(track, time), other];
    const reach = Math.hypot(...held[0].map((v, i) => v - other[i]));
    const hands = reach < TOGETHER ? held : held.slice(0, 1);
    let from = this.nozzleAt(track, time);
    for (let i = 0; i < HOSE.pieces; i++) {
      const hand = hands[i];
      if (hand) {
        this.layPiece(i, from, hand);
        from = hand;
        continue;
      }
      const { at } = draggedBehind(track, time, 0.45 + (i - hands.length) * HOSE.each);
      // It lies in lazy bends, not in a straight line.
      const bend = Math.sin(i * 0.9) * 0.16 * Math.min(1, i / 4);
      const spot: Vec3 = [at[0] + bend, groundHeight(...at) + 0.024, at[1] + bend * 0.6];
      this.layPiece(i, from, spot);
      from = spot;
    }
    this.hose.instanceMatrix.needsUpdate = true;
    this.spray(track, time);
  }

  /** Water leaves the nozzle the way it points at that moment, and falls behind as it turns. */
  private spray(track: ActorTrack, time: number): void {
    const watering = track.segments.filter(({ motion }) => motion === "crew_hose");
    if (!watering.length) return;
    const [starts, stops] = [watering[0].t0, watering[watering.length - 1].t1];
    // Opened a moment after they have stopped, and shut a moment before they go.
    const [opens, shuts] = [starts + 0.6, stops - 0.5];
    if (time < opens || time > shuts + JET.seconds) return;
    this.drops.visible = true;
    const jet = Array.from({ length: JET_STEPS }, (_, i) => {
      const left = time - (i * JET.seconds) / (JET_STEPS - 1);
      const { root, pose } = sampleActor(track, Math.max(starts, left));
      const [x, , z] = pose.handDirR;
      const yaw = root.yaw + Math.atan2(x, z);
      return { from: this.nozzleAt(track, Math.max(starts, left)), yaw };
    });
    for (let i = 0; i < DROPS; i++) {
      // The same drop comes round again and again, a little differently each time.
      const age = (((time + (i * JET.seconds) / DROPS) % JET.seconds) + JET.seconds) % JET.seconds;
      const left = time - age;
      const k = (age / JET.seconds) * (JET_STEPS - 1);
      const [a, b] = [jet[Math.floor(k)], jet[Math.min(JET_STEPS - 1, Math.floor(k) + 1)]];
      const share = k - Math.floor(k);
      const strays = Math.sin(i * 12.9) * 0.045;
      const yaw = a.yaw + (b.yaw - a.yaw) * share + strays;
      const speed = JET.speed * (1 + Math.sin(i * 7.7) * 0.07);
      const along = speed * Math.cos(JET.up) * age;
      const height = a.from[1] + speed * Math.sin(JET.up) * age - (GRAVITY * age * age) / 2;
      const [x, z] = [a.from[0] + Math.sin(yaw) * along, a.from[2] + Math.cos(yaw) * along];
      const shows = left >= opens && left <= shuts && height > groundHeight(x, z);
      this.placer.position.set(x, height, z);
      // Drawn out along the way it flies, and coming apart as it goes.
      const rises = speed * Math.sin(JET.up) - GRAVITY * age;
      const level = speed * Math.cos(JET.up);
      this.aim.set(Math.sin(yaw) * level, rises, Math.cos(yaw) * level).normalize();
      this.placer.quaternion.setFromUnitVectors(UP, this.aim);
      const size = shows ? 0.006 + 0.008 * (age / JET.seconds) : 0;
      this.placer.scale.set(size, size * (14 - 10 * (age / JET.seconds)), size);
      this.placer.updateMatrix();
      this.drops.setMatrixAt(i, this.placer.matrix);
    }
    this.drops.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.scene.remove(this.group);
    this.hose.dispose();
    this.drops.dispose();
    for (const { links } of this.mats) links.dispose();
    for (const shape of Object.values(this.shapes)) shape.dispose();
    for (const material of this.paints) material.dispose();
  }
}
