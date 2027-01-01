import {
  BoxGeometry,
  type BufferGeometry,
  CylinderGeometry,
  DataTexture,
  DoubleSide,
  Euler,
  Group,
  InstancedMesh,
  LatheGeometry,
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
  TorusGeometry,
  Vector2,
  Vector3,
} from "three";

import type { Vec3 } from "../../field/geometry";
import { groundHeight } from "../../field/ground";
import {
  BATTERS_BOX,
  BOX_ROUND,
  boxOutline,
  fromBox,
  MAT_BEHIND,
  MAT_LENGTH,
  MAT_WIDTH,
  matSpread,
  STENCIL_AHEAD,
} from "../../field/groundCare";
import { LAYING } from "../../motion/clips/groundsWork";
import { boxWorkOf, chalkedRound } from "../../timeline/boxChalk";
import { BUCKET, bucketOf } from "../../timeline/bucket";
import { BRUSH, brushOf } from "../../timeline/plateBrush";
import { draggedBehind, sampleActor, sampleRoot, toWorld } from "../../timeline/sampling";
import type { ActorTrack } from "../../timeline/types";
import { movesByItself } from "../finish/moving";

const UP = new Vector3(0, 1, 0);
const [WIDE, LONG] = BATTERS_BOX.half;

/** Metres from the middle of somebody to the stencil they carry, by their side and in front. */
const [BESIDE, IN_FRONT] = [0.36, 0.5];
/** The rails of a stencil, on both sides of the line, and the ties across the slot. */
const RAIL = { away: 0.08, wide: 0.045, thick: 0.018 } as const;
const TIE = { long: 0.2, wide: 0.02 } as const;
const SIDES = [0, LONG, LONG + 2 * WIDE, 3 * LONG + 2 * WIDE, 3 * LONG + 4 * WIDE, BOX_ROUND];
const TIES = SIDES.slice(1, -1).flatMap((corner) => [corner - 0.25, corner + 0.25]);
/** How much of a rail it covers. */
const DUST = 0.03;

interface Stencil {
  frame: Group;
  dust: Group;
  can: Mesh;
  stream: Mesh;
}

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

/** From the middle of its bottom up the outside, over the lip and down the inside. */
const bucketShape = (): LatheGeometry => {
  const { deep } = BUCKET;
  // A little wider than the balls get to, or they would show through it.
  const radius = BUCKET.radius + 0.008;
  const [wall, lip] = [0.006, 0.012];
  const outline: [number, number][] = [
    [0, -deep - wall],
    [radius + wall - 0.004, -deep - wall],
    [radius + wall, -0.05],
    [radius + lip, -0.045],
    [radius + lip, -0.034],
    [radius + wall, -0.03],
    [radius + wall, -0.004],
    [radius + lip, 0],
    [radius, 0.003],
    [radius, -deep],
    [0, -deep],
  ];
  return new LatheGeometry(outline.map(([x, y]) => new Vector2(x, y)), 28); // prettier-ignore
};

/** What the grounds crew works with: mats and their ropes, a hose and its water, chalk carts, stencils. A coach's bucket and an umpire's brush too. */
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
  private readonly stencils: Stencil[] = [];
  private bucket: { group: Group; pail: Mesh; bail: Mesh } | null = null;
  private brush: Group | null = null;
  private readonly white: MeshStandardMaterial;
  private readonly powder: MeshStandardMaterial;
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
  private readonly shapes: Record<"box" | "rod" | "wheel" | "drop", BufferGeometry> &
    Partial<Record<"bucket" | "bail", BufferGeometry>> = {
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

  constructor(
    private readonly scene: Scene,
    private readonly moving = movesByItself,
  ) {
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
    // Native movement markers leave transparent chalk alone.
    this.powder = this.moving(
      new MeshStandardMaterial({ color: 0xe6e2da, roughness: 1, transparent: true, opacity: 0.6 }),
    );
    this.paints.push(this.powder);
    this.group.visible = false;
    scene.add(this.group);
  }

  private paint(color: number, roughness: number, metalness = 0): MeshStandardMaterial {
    const material = this.moving(new MeshStandardMaterial({ color, roughness, metalness }));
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
    this.stencils.forEach(({ frame, can, stream }, n) => {
      frame.visible = can.visible = n < carried.length;
      stream.visible = false;
    });
    carried.forEach((track, n) => this.placeStencil(track, time, n));
    this.placeBucket(withTool("bucket")[0], time);
    this.placeBrush(withTool("brush")[0], time);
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

  private buildBrush(): Group {
    const brush = new Group();
    const { long, wide, block, bristles } = BRUSH;
    const add = (material: MeshStandardMaterial, size: Vec3, y: number): void => {
      const mesh = new Mesh(this.shapes.box, material);
      mesh.scale.set(...size);
      mesh.position.y = y;
      mesh.castShadow = true;
      brush.add(mesh);
    };
    add(this.paint(0xa9773f, 0.6), [long, block, wide], 0);
    add(this.paint(0x2a2622, 0.95), [long - 0.008, bristles, wide - 0.008], -(block + bristles) / 2); // prettier-ignore
    this.group.add(brush);
    return brush;
  }

  private placeBrush(track: ActorTrack | undefined, time: number): void {
    const held = track ? brushOf(track, time) : null;
    if (held) this.brush ??= this.buildBrush();
    if (!this.brush) return;
    this.brush.visible = held !== null;
    if (!held) return;
    this.brush.position.set(...held.at);
    this.brush.quaternion.set(...held.turn);
  }

  /** Only batting practice has one. */
  private buildBucket() {
    const group = new Group();
    const plastic = this.paint(0xe9e7df, 0.5);
    plastic.side = DoubleSide;
    this.shapes.bucket ??= bucketShape();
    this.shapes.bail ??= new TorusGeometry(BUCKET.radius + 0.016, 0.0035, 6, 20, Math.PI);
    const pail = new Mesh(this.shapes.bucket, plastic);
    const bail = new Mesh(this.shapes.bail, this.steel);
    // Half a circle that is stretched up to the hand.
    bail.scale.y = BUCKET.bail / (BUCKET.radius + 0.016);
    pail.castShadow = pail.receiveShadow = bail.castShadow = true;
    group.add(pail, bail);
    this.group.add(group);
    return { group, pail, bail };
  }

  private placeBucket(track: ActorTrack | undefined, time: number): void {
    if (track) this.bucket ??= this.buildBucket();
    if (!this.bucket) return;
    const { group, pail, bail } = this.bucket;
    group.visible = track !== undefined;
    if (!track) return;
    const pose = bucketOf(track, time);
    group.position.set(...pose.at);
    pail.quaternion.set(...pose.turn);
    bail.quaternion.set(...pose.bail);
  }

  /** Two rails with an open slot between them, as wide as the line, and ties that hold them together. */
  private buildStencil(): Stencil {
    const [frame, dust] = [new Group(), new Group()];
    const [wide, long] = BATTERS_BOX.half;
    const add = (into: Group, material: MeshStandardMaterial): Mesh => {
      const mesh = new Mesh(this.shapes.box, material);
      into.add(mesh);
      return mesh;
    };
    for (const away of [-RAIL.away, RAIL.away])
      for (const side of [-1, 1]) {
        const [w, l] = [wide + away, long + away];
        const [along, across] = [add(frame, this.steel), add(frame, this.steel)];
        along.position.set(side * w, 0, 0);
        along.scale.set(RAIL.wide, RAIL.thick, 2 * l + RAIL.wide);
        across.position.set(0, 0, side * l);
        across.scale.set(2 * w - RAIL.wide, RAIL.thick, RAIL.wide);
      }
    for (const metres of TIES) {
      const [x, z] = boxOutline(metres);
      const tie = add(frame, this.steel);
      const alongside = Math.abs(x) >= wide - 1e-6;
      tie.position.set(x, RAIL.thick, z);
      tie.scale.set(alongside ? TIE.long : TIE.wide, 0.008, alongside ? TIE.wide : TIE.long);
    }
    for (const mesh of frame.children) mesh.castShadow = mesh.receiveShadow = true;
    for (let i = 0; i < 2 * (SIDES.length - 1); i++) add(dust, this.powder);
    frame.add(dust);
    const [can, stream] = [
      new Mesh(this.shapes.rod, this.white),
      new Mesh(this.shapes.rod, this.powder),
    ];
    can.scale.set(0.05, 0.16, 0.05);
    can.castShadow = true;
    this.group.add(frame, can, stream);
    return { frame, dust, can, stream };
  }

  /** Chalk that has missed the slot and lies on the rails, as far round as the hand has come. */
  private sprinkle(dust: Group, metres: number): void {
    dust.children.forEach((strip, i) => {
      const side = i >> 1;
      const away = i % 2 ? RAIL.away : -RAIL.away;
      const [from, to] = [SIDES[side], Math.min(metres, SIDES[side + 1])];
      strip.visible = to - from > 0.01;
      if (!strip.visible) return;
      const [a, b] = [boxOutline(from + 1e-4), boxOutline(to - 1e-4)].map(([u, v]) => [
        (u * (WIDE + away)) / WIDE,
        (v * (LONG + away)) / LONG,
      ]);
      strip.position.set((a[0] + b[0]) / 2, RAIL.thick / 2 + 0.001, -(a[1] + b[1]) / 2);
      const [x, z] = [Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])];
      strip.scale.set(Math.max(x, DUST), 0.002, Math.max(z, DUST));
    });
  }

  /** Upright beside whoever carries it, or on the ground round the box they chalk. */
  private placeStencil(track: ActorTrack, time: number, n: number): void {
    const { frame, dust, can, stream } = this.stencils[n];
    const work = boxWorkOf(track);
    const { seconds, down } = LAYING;
    // Down and up again are the same way: round to the front of them, and then over.
    const way = work
      ? MathUtils.clamp(Math.min(time - work.lays.t0, work.lifts.t0 + seconds - time) / down, 0, 1)
      : 0;
    const round = MathUtils.smoothstep(way, 0, 0.5);
    const lies = MathUtils.smoothstep(way, 0.4, 1);
    // While it lies there they walk round it, and it stays where it was put.
    const rests = work !== null && way >= 1;
    const { at, yaw } = rests
      ? { at: fromBox(work.side, [STENCIL_AHEAD, 0]), yaw: (-work.side * Math.PI) / 2 }
      : sampleRoot(track, time);
    // Upright it goes round them like a gate, never nearer than this, so it can't pass through them.
    const from = yaw - ((1 - round) * Math.PI) / 2;
    const out = MathUtils.lerp(BESIDE, IN_FRONT, round);
    const height = rests ? 0 : this.handOf(track, time)[1];
    frame.position.set(at[0] + Math.sin(from) * out, height, at[1] + Math.cos(from) * out);
    const spot = [at[0] + Math.sin(yaw) * STENCIL_AHEAD, at[1] + Math.cos(yaw) * STENCIL_AHEAD];
    this.aim.set(spot[0], groundHeight(spot[0], spot[1]) + 0.012, spot[1]);
    frame.position.lerp(this.aim, lies);
    // The edge away from them comes down first, onto the ground and not into it.
    const leans = ((1 - lies) * Math.PI) / 2;
    const lower = (BATTERS_BOX.half[0] + RAIL.away + RAIL.wide / 2) * Math.sin(leans);
    frame.position.y = Math.max(frame.position.y, this.aim.y + lower);
    frame.quaternion.setFromEuler(this.angles.set(0, from + Math.PI / 2, leans, "YXZ"));

    const metres = chalkedRound(track, time);
    this.sprinkle(dust, metres);
    const [x, y, z] = this.handOf(track, time, "L");
    can.position.set(x, y - 0.03, z);
    stream.visible = work !== null && metres > 0 && metres < BOX_ROUND;
    if (!work || !stream.visible) return;
    const [a, b] = fromBox(work.side, boxOutline(metres));
    this.span(stream, [x, y - 0.11, z], [a, groundHeight(a, b), b], 0.011);
  }

  private handOf(track: ActorTrack, time: number, which: "L" | "R" = "R"): Vec3 {
    const { root, scale, pose } = sampleActor(track, time);
    const [x, y, z] = pose[`hand${which}`];
    const [a, b, c] = pose[`handDir${which}`];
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
