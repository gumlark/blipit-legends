import {
  type BufferGeometry,
  Color,
  Group,
  type Material,
  MathUtils,
  Matrix4,
  Mesh,
  Quaternion,
  SkinnedMesh,
  Sphere,
  Vector3,
} from "three";

import type { Vec3 } from "../../field/geometry";
import { REST_HANDS } from "../../motion/skeleton";
import skeletonRest from "../../motion/skeletonRest.json";
import type { SolvedPose } from "../../motion/types";
import type { PicturePhysics } from "../../physics/picturePhysics";
import type { Lining } from "../ballShade";
import type { movesByItself } from "../finish/moving";
import { shadowPlayer } from "../scene/contactSources";
import type { Character, CharacterSpec, QualityLevel } from "../types";
import { assemble, liningOf } from "./assemble";
import type { CharacterAssets, Level } from "./assets";
import {
  clearOfLeg,
  EasedOffset,
  LEG_BONES,
  type LegBone,
  type Limb,
  measureLegs,
  STROLL,
} from "./clearance";
import { createDecals, decalInks } from "./decals";
import { EasedHold } from "./easedHold";
import { EXPRESSIONS, LivingFace } from "./expression";
import { atOnce, type Barber } from "./features/growing";
import { growHair, type Hair, type HairJob } from "./features/hair";
import { PULLS } from "./features/hairdresser";
import { createBeardMaterial, hairMaterial } from "./features/hairMaterial";
import { HairSwing } from "./features/hairSwing";
import type { PaintedFaces } from "./features/paintedFaces";
import { fullnessOf, reshapeHead } from "./features/reshape";
import { Shirt } from "./features/shirt";
import { lightOf } from "./features/sideburn";
import { withCleanNape, withoutHair } from "./features/skull";
import { softnessOf } from "./frame";
import { lipsOf } from "./habits/lips";
import { MouthProps } from "./habits/MouthProps";
import type { Identity } from "./identity";
import { createKitMaterial } from "./kitMaterial";
import { fitMarks } from "./leagueMark";
import { createOutfit } from "./outfit";
import { CharacterRig, type Hold } from "./rig";
import { withoutShoulders } from "./sewing";
import { createSkinMaterial } from "./skinMaterial";
import type { TeamMark } from "./teamMarks";
import { trait } from "./traits";
import { HAT_GAP, remembered } from "./tuck";

/** Metres at which each level gives way to the next, for a normal (50 degree) lens. */
const REACH: Record<QualityLevel, Record<Level, number>> = {
  low: { near: 4, mid: 16, far: Infinity },
  medium: { near: 6, mid: 24, far: Infinity },
  high: { near: 10, mid: 34, far: Infinity },
  ultra: { near: 16, mid: 50, far: Infinity },
};
/** Stops the level flickering while an actor hovers around a boundary. */
const STICKINESS = 1.12;
const DECAL_WIDTH: Record<QualityLevel, number> = {
  low: 256,
  medium: 512,
  high: 1024,
  ultra: 1024,
};
/** Metres; above everything that gets dirty. */
const OFF_THE_GROUND = 3;
/** Radius around the pelvis that holds the figure in any stretch, with its bat or glove. */
const REACHABLE = 1.9;
const UP = new Vector3(0, 1, 0);
/** Between the eyes, from the head joint. */
const EYES = new Vector3(0, 1.7, 0.103).sub(new Vector3(...skeletonRest.bones.head.position));

const CLEAN = [0, 0, 0] as const;

/** Both hands on the handle are closer together than this. */
const TWO_HANDED = 0.24;

/** Where a handle runs through a hand, from the wrist. */
export const gripOffset = (side: "l" | "r"): Vector3 => {
  const wrist = skeletonRest.bones[`hand_${side}`].position;
  const grip = skeletonRest.hands[`hand_${side}`].grip;
  return new Vector3(grip[0] - wrist[0], grip[1] - wrist[1], grip[2] - wrist[2]);
};
const GRIPS = { l: gripOffset("l"), r: gripOffset("r") };
/** Metres between a handle and the middle of a hand that has it, and of one that has let go. */
const ON_HANDLE = [0.012, 0.045] as const;
/** Metres from the handle at which a hand is open for it, and at which it starts to open. */
const REACHING = [0.07, 0.16] as const;
/** The part of the bat that a hand can hold, in metres from the bottom hand. */
const HANDLE = [-0.1, 0.3] as const;

export const chooseLevel = (
  metres: number,
  current: Level | null,
  quality: QualityLevel,
): Level => {
  const reach = REACH[quality];
  const within = (level: Level) =>
    metres <= reach[level] * (current === level ? STICKINESS : 1) && reach[level] > 0;
  return within("near") ? "near" : within("mid") ? "mid" : "far";
};

/** An alternative drawing path can dress the same rigs, including late LODs and bats. */
export interface CharacterMaterials {
  moving?: typeof movesByItself;
  /** Prepare each newly assembled mesh once, before binding or uploading it. */
  prepareGeometry?: (geometry: BufferGeometry) => void;
  kit: (...args: Parameters<typeof createKitMaterial>) => Material;
  skin: (...args: Parameters<typeof createSkinMaterial>) => Material;
  hair?: () => Material;
}

export const createCharacter = (
  assets: CharacterAssets,
  {
    spec,
    identity,
    team,
    painted,
    barber,
    physics,
  }: {
    spec: CharacterSpec;
    identity: Identity;
    team: TeamMark | null;
    painted: PaintedFaces;
    barber: Barber;
    physics: PicturePhysics;
  },
  quality: QualityLevel,
  materials?: CharacterMaterials,
): Character => {
  const outfit = createOutfit(spec, identity);
  const face = assets.faces.get(identity.face);
  if (!face) throw new Error(`Unknown face ${identity.face}`);
  const rig = new CharacterRig(
    spec.glove === "none" ? null : { kind: spec.glove, side: spec.throws === "R" ? "l" : "r" },
  );
  const decals = createDecals(spec, DECAL_WIDTH[quality]);
  const lettering = decals && { map: decals, inks: decalInks(outfit) };
  const dirt = { value: new Vector3() };
  const give = { value: new Vector3() };
  const softness = softnessOf(identity.shapes);
  const soiled = { amount: dirt, seed: trait(spec.id, "dirt"), give };
  const marks = fitMarks(assets.levels.get("mid")?.get("jersey"), identity.shapes, identity.scale);
  const kit = (materials?.kit ?? createKitMaterial)(
    assets.textures,
    lettering,
    outfit.trimming,
    soiled,
    marks,
    team,
  );
  const maps = painted.wear(face, identity);
  const sideburn = maps.sideburn && {
    color: lightOf(maps.sideburn, identity.tint),
    bare: maps.sideburn.bare,
  };
  // A chosen beard is on the painted face already.
  const beard = identity.features?.beard ? CLEAN : identity.beard;
  const skin = (materials?.skin ?? createSkinMaterial)({
    textures: assets.textures,
    face: maps,
    identity: { ...identity, beard },
    hat: spec.head,
  });
  const { features } = identity;
  const fullness = fullnessOf(identity.shapes);
  const headAt = (level: Level) => {
    if (!features?.hair) {
      const head = reshapeHead(face.heads, level, features, fullness);
      return features?.hairColor ? withCleanNape(head) : head;
    }
    return withoutHair(reshapeHead(face.cropped ?? face.heads, level, features, fullness));
  };

  const object = new Group();
  object.name = `character-${spec.id}`;
  object.scale.setScalar(identity.scale);
  object.userData.lining = {
    glove: new Color(identity.leather),
    skin: new Color(identity.skin),
  } satisfies Lining;
  object.add(rig.root);

  const levels = new Map<Level, SkinnedMesh[]>();
  let current: Level | null = null;
  let disposed = false;
  let headless = false;
  let capLifted = false;
  const showCap = (level: Level, geometry: BufferGeometry) => {
    const cap = assets.levels.get(level)?.get("cap");
    if (cap && geometry.index)
      geometry.setDrawRange(0, capLifted ? geometry.index.count - cap.index.length : Infinity);
  };
  const hairs = new Map<Level, SkinnedMesh[]>();
  /** Every level's hair hangs on the same links, so that it moves on when they change. */
  const swings: Partial<Record<keyof Hair, HairSwing>> = {};
  /** Takes back what the barber was asked for. */
  let cancel: (() => void) | null = null;
  const bounds = new Sphere(new Vector3(0, 0.95, 0), REACHABLE);

  const wear = (geometry: BufferGeometry, material: Material, bones = rig.skeleton) => {
    materials?.prepareGeometry?.(geometry);
    const mesh = new SkinnedMesh(geometry, material);
    // The skeleton's inverse matrices were taken in this same space.
    mesh.bind(bones, new Matrix4());
    mesh.boundingSphere = bounds;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    // Shadows are drawn before the picture, so they still have the whole person.
    mesh.onBeforeRender = () => headless && rig.tuckHead();
    object.add(mesh);
    return mesh;
  };
  let measured: Shirt | null = null;
  /** What long hair lies on. One model is enough, however close anybody comes. */
  const shirt = (): Shirt => {
    if (measured) return measured;
    const parts = assets.levels.get("near") ?? assets.levels.get("mid")!;
    const cloth = outfit.kit.filter(({ part }) => part === "jersey" || part === "collar");
    const worn = assemble(parts, cloth, outfit, identity.shapes, true);
    return (measured = new Shirt(worn, rig.skeleton));
  };
  let nativeHair: Material | undefined;
  const beardLook = features?.beard && !materials?.hair ? createBeardMaterial() : null;
  const wearHair = (level: Level, grown: Hair) => {
    const worn = (["beard", "hair"] as const).flatMap((kind) => {
      const piece = grown[kind];
      if (!piece) return [];
      const swing = (swings[kind] ??= new HairSwing(piece.chains, rig.skeleton, object, piece.chains && shirt(), physics)); // prettier-ignore
      const look = materials?.hair
        ? (nativeHair ??= materials.hair())
        : (kind === "beard" && beardLook?.material) || hairMaterial();
      const mesh = wear(piece.geometry, look, swing.skeleton);
      // Single hairs would only cast stripes on each other.
      mesh.castShadow = false;
      return [mesh];
    });
    hairs.set(level, worn);
  };
  const dress = (level: Level): SkinnedMesh[] => {
    const known = levels.get(level);
    if (known) return known;
    const shared = assets.levels.get(level);
    if (!shared) return [];
    const parts = new Map([...shared, ["head", withoutShoulders(headAt(level), shared.get("collar"))]]); // prettier-ignore
    const lining = liningOf(parts, outfit.kit, identity.shapes);
    const hat = lining && { lining, gap: HAT_GAP[level], helmet: spec.head === "helmet" };
    const meshes = [
      wear(assemble(parts, outfit.kit, outfit, identity.shapes, true), kit),
      wear(assemble(parts, outfit.skin, outfit, identity.shapes, false, hat, EXPRESSIONS), skin),
    ];
    if (capLifted) showCap(level, meshes[0].geometry);
    if (features) {
      const job: HairJob = {
        skin: meshes[1].geometry,
        features,
        hairColor: identity.hair,
        sideburn,
        level,
        quality,
        hat: hat && { ...hat, lining: remembered(hat.lining) },
        get shirt() {
          return shirt();
        },
      };
      if (level !== "near") wearHair(level, atOnce(growHair(job)));
      else
        cancel = barber.cut(growHair(job), (grown) => {
          cancel = null;
          wearHair(level, grown);
          showLevel();
        });
    }
    levels.set(level, meshes);
    return meshes;
  };
  const showLevel = () => {
    for (const [level, meshes] of levels)
      for (const mesh of meshes) mesh.visible = level === current;
    // Until all the single hairs are there, simpler hair does for a close look too.
    const shown = current && !hairs.has(current) ? "mid" : current;
    // Hair that hangs on somebody's back would stretch into a view through their own eyes.
    for (const [level, meshes] of hairs)
      for (const mesh of meshes) mesh.visible = level === shown && !headless;
  };
  const setDistance = (metres: number) => {
    if (disposed) return;
    const next = chooseLevel(metres, current, quality);
    if (next === current) return;
    current = next;
    if (features && next === "near") dress("mid");
    dress(next);
    showLevel();
  };
  setDistance(REACH[quality].near + 1);

  let bat: Mesh | null = null;
  shadowPlayer(object, {
    joint: (name, point) => point.setFromMatrixPosition(rig.bone(name).matrixWorld),
    glove: spec.glove === "none" ? undefined : spec.throws === "R" ? "l" : "r",
    bat: () => bat,
  });
  let bottom: "l" | "r" = spec.throws === "L" ? "r" : "l";
  const hands = { l: rig.bone("hand_l"), r: rig.bone("hand_r") };
  const turn = new Quaternion();
  const at = { l: new Vector3(), r: new Vector3() };
  const along = new Vector3();
  const handTurn = new Quaternion();

  /** Rotation and position of a bone in the actor's frame, from the bone chain alone. */
  const trace = (from: typeof hands.l, position: Vector3, rotation: Quaternion): Quaternion => {
    rotation.identity();
    position.set(0, 0, 0);
    for (let bone = from; ; bone = bone.parent as typeof bone) {
      position.applyQuaternion(bone.quaternion).add(bone.position);
      rotation.premultiply(bone.quaternion);
      if (bone === rig.root) return rotation;
    }
  };
  const locate = (side: "l" | "r", rotation: Quaternion) => trace(hands[side], at[side], rotation);

  const grip = new Vector3();
  const middle = new Vector3();
  const asked = new Vector3();
  const aside = new EasedOffset();
  const outward = new Vector3();
  const legs = Object.fromEntries(
    LEG_BONES.map((name) => [
      name,
      { bone: rig.bone(name), at: new Vector3(), turn: new Quaternion() },
    ]),
  ) as Record<LegBone, { bone: ReturnType<typeof rig.bone>; at: Vector3; turn: Quaternion }>;
  let limbs: Record<LegBone, Limb> | null = null;
  /** Turns `along` out of the leg beside the hand that holds the bat. */
  const keepClear = (side: "l" | "r") => {
    const pants = (assets.levels.get("mid") ?? assets.levels.get("near")!).get("pants")!;
    const measured = (limbs ??= measureLegs(pants, identity.shapes));
    for (const { bone, at, turn } of Object.values(legs)) trace(bone, at, turn);
    const [own, other] = side === "l" ? (["l", "r"] as const) : (["r", "l"] as const);
    outward.copy(legs[`thigh_${own}`].at).sub(legs[`thigh_${other}`].at).normalize();
    const posed = ([`thigh_${own}`, `calf_${own}`] as const).map((name) => ({
      limb: measured[name],
      ...legs[name],
    }));
    clearOfLeg(along, grip, posed, outward);
  };

  const holds = { l: new EasedHold(), r: new EasedHold() };
  /** How a hand is on the handle that runs through `grip` along `along`; null if it is not. */
  const holdOf = (side: "l" | "r", rotation: Quaternion): Hold | null => {
    middle.copy(GRIPS[side]).applyQuaternion(rotation).add(at[side]).sub(grip);
    const up = middle.dot(along);
    if (up < HANDLE[0] || up > HANDLE[1]) return null;
    const apart = middle.addScaledVector(along, -up).length();
    const [on, off] = ON_HANDLE;
    const share = 1 - MathUtils.clamp((apart - on) / (off - on), 0, 1);
    const open = 1 - MathUtils.smoothstep(apart, ...REACHING);
    const { direction } = REST_HANDS[side];
    const reach = middle
      .set(...direction)
      .applyQuaternion(rotation)
      .dot(along);
    return { lean: MathUtils.radToDeg(Math.asin(MathUtils.clamp(reach, -1, 1))), share, open };
  };

  const living = new LivingFace(spec.id);
  const head = rig.bone("head");
  const toHead = new Matrix4();
  const target = new Vector3();
  let mouth: MouthProps | null = null;

  return {
    object,
    scale: identity.scale,
    applyPose: (pose: SolvedPose) => {
      rig.apply(pose);
      // Slides and dives travel metres from the actor's origin.
      bounds.center.fromArray(pose.pelvisPosition);
    },
    setFace: (cue) => {
      const [, skinned] = (current && levels.get(current)) || [];
      const influences = skinned?.morphTargetInfluences;
      if (!influences?.length) return;
      let gaze: [yaw: number, pitch: number] | null = null;
      if (cue.lookAt) {
        head.updateWorldMatrix(true, false);
        target.fromArray(cue.lookAt).applyMatrix4(toHead.copy(head.matrixWorld).invert()).sub(EYES);
        const flat = Math.hypot(target.x, target.z);
        gaze = [Math.atan2(target.x, target.z), Math.atan2(target.y, flat)];
      }
      living.update(cue, gaze);
      if (cue.habit?.act && !mouth)
        mouth = new MouthProps(spec.id, object, head, lipsOf(headAt("near")), materials?.moving);
      mouth?.update(cue);
      EXPRESSIONS.forEach((name, i) => (influences[i] = living.values[name]));
      // A beard goes along with the jaw.
      if (beardLook) beardLook.pulls.value = PULLS.map((name) => living.values[name]);
    },
    setBat: (direction, held, carry) => {
      if (!direction) {
        if (bat) bat.visible = false;
        aside.reset();
        for (const side of ["l", "r"] as const) rig.hold(side, holds[side].toward(null, carry));
        return;
      }
      if (!bat) {
        // Built from the finest level: it is small, and the eye follows it.
        const parts = assets.levels.get("near") ?? assets.levels.get("mid")!;
        const geometry = assemble(parts, [{ part: "bat" }], outfit, {}, true);
        // Clay is laid on by height above the ground, which a bat in the hands does not have.
        const { rest } = geometry.attributes;
        for (let i = 0; i < rest.count; i++) rest.setY(i, rest.getY(i) + OFF_THE_GROUND);
        materials?.prepareGeometry?.(geometry);
        bat = new Mesh(geometry, kit);
        bat.castShadow = bat.receiveShadow = true;
      }
      bat.visible = true;
      along.set(direction[0], direction[1], direction[2]).normalize();
      locate("l", turn);
      locate("r", turn);
      // The hand nearer the knob holds the bat; one-handed carries keep whoever had it.
      if (held) bottom = held;
      else if (at.l.distanceTo(at.r) < TWO_HANDED) {
        const lead = at.l.dot(along) - at.r.dot(along);
        if (Math.abs(lead) > 0.02) bottom = lead < 0 ? "l" : "r";
      }
      const hand = hands[bottom];
      if (bat.parent !== hand) hand.add(bat);
      locate(bottom, handTurn);
      asked.copy(along);
      // Only a bat that points down can meet a leg, and at a run the leg swings past it.
      grip.copy(GRIPS[bottom]).applyQuaternion(handTurn).add(at[bottom]);
      const other = bottom === "l" ? "r" : "l";
      if (along.y < 0 && (carry?.pace ?? 0) < STROLL[1]) keepClear(bottom);
      aside.ease(along.sub(asked), carry);
      along.add(asked).normalize();
      rig.hold(bottom, holds[bottom].toward(holdOf(bottom, handTurn), carry));
      rig.hold(other, holds[other].toward(holdOf(other, locate(other, turn)), carry));
      bat.quaternion.copy(handTurn).invert().multiply(turn.setFromUnitVectors(UP, along));
      bat.position.copy(GRIPS[bottom]);
      if (carry?.drill) {
        // turnedBat spans -75..775.5 mm. The solver uses -70..790 mm
        // about the lower hand. Cancel inherited player scale on all axes.
        const size = 1 / object.scale.y;
        const stretch = 0.86 / 0.8505;
        bat.scale.set(size, size * stretch, size);
        bat.position.addScaledVector(
          asked.copy(UP).applyQuaternion(bat.quaternion),
          (0.075 * stretch - 0.07) * size,
        );
      } else bat.scale.setScalar(1);
    },
    swing: (carry, gradually) => {
      const beard = swings.beard?.update(carry, gradually) ?? false;
      return (swings.hair?.update(carry, gradually) ?? false) || beard;
    },
    hangHair: (carry) => {
      swings.beard?.hang(carry);
      swings.hair?.hang(carry);
    },
    setBall: (hand, share, grip) => rig.holdBall(hand, share, grip),
    setDirt: ({ worn, hip, chest }) => {
      dirt.value.set(worn, hip, chest);
    },
    // Nobody asks for it on somebody who has nothing soft.
    ...(softness > 0 && {
      setGive: ([x, y, z]: Vec3) => {
        give.value.set(x, y, z).multiplyScalar(softness);
      },
    }),
    setCapLifted: (lifted) => {
      if (spec.head !== "cap" || lifted === capLifted) return;
      capLifted = lifted;
      for (const [level, meshes] of levels) showCap(level, meshes[0].geometry);
    },
    setHeadless: (wanted) => {
      if (wanted === headless) return;
      headless = wanted;
      showLevel();
    },
    setDistance: (metres) => {
      // Whoever is close enough for a face gets one right after this.
      mouth?.hide();
      setDistance(metres);
    },
    dispose: () => {
      if (disposed) return;
      disposed = true;
      object.removeFromParent();
      cancel?.();
      for (const worn of [levels, hairs]) {
        for (const meshes of worn.values()) meshes.forEach((m) => m.geometry.dispose());
        worn.clear();
      }
      bat?.geometry.dispose();
      mouth?.dispose();
      kit.dispose();
      skin.dispose();
      nativeHair?.dispose();
      beardLook?.material.dispose();
      maps.release();
      decals?.dispose();
      swings.beard?.dispose();
      swings.hair?.dispose();
      rig.dispose();
    },
  };
};
