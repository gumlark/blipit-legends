# Player rig evidence for Story 25.40

Source and asset audit at fd2c35869. Link this to [the individual reports](league-and-staging-qa.md#character-investigation-and-reproduction-guide). See [the PC session and original image references](league-and-staging-qa.md#staging-screenshot-index). No original custom-save animation was reproduced by counting weights.

## What moves

**72 transforms drive a player.** The 26 base controls in [skeletonRest.json](../../packages/scene3d/src/motion/skeletonRest.json) include six central bones (pelvis, three spine, neck and head), eight arm bones (clavicle to hand on both sides), eight leg bones (thigh to ball of foot) and four finger and thumb drivers. The [solver](../../packages/scene3d/src/motion/solver.ts) sets the pose. [rig.json](../../packages/scene3d/src/renderer/characters/rig.json) and [rig.ts](../../packages/scene3d/src/renderer/characters/rig.ts) add 46 helpers. Each bone is a parented coordinate frame. It can move other bones and weighted points. It supplies neither a visible solid nor collision thickness.

- **10 joint helpers** share bends and twists across the visible surfaces.
- **30 grip helpers** form five three-joint chains per hand. Each starts under the hand and bends the next segment. Pose targets include loose, fist, bat grip and ball. Sample after holdBall to see the final finger positions.
- **Six copy helpers** on the two sides follow fingers_mid (100% of fingers), fingers_tip (70% of fingers, parented under mid) and thumb_tip (100% of thumb). No direct positive vertex weights appeared for any of these six in the audited files. Check hierarchy, attachments, compatibility and animation consumers before considering removal.

## Which parts they affect

Counts below are distinct referenced vertex indices **per part per helper** with positive weight, near/mid/far. A point can appear under several helpers. Small and large influences count equally. Part seams can duplicate positions. The face library figure pools the 35 face assets across their contained meshes. It is neither one player's count nor a near-only count.

| Pair     | Parent and driver                                  | Authored left weights                                                                             | Authored right weights before mirroring                                                          |
| -------- | -------------------------------------------------- | ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| elbow    | Below upper arm, half lower-arm bend               | jersey 34/21/19, arm 84/27/10                                                                     | jersey 22/12/11                                                                                  |
| knee     | Below thigh, half calf bend                        | sock 43/21/13, shin_guard 150/44/9, pants 76/31/4, pants_high 165/49/13                           | pants 82/26/4, pants_high 194/49/6                                                               |
| hip      | Below pelvis, half thigh swing without twist       | belt 86/35/21, chest_protector 6/6/2, jersey 134/35/11, pants 412/203/113, pants_high 515/232/139 | belt 72/23/9, jersey 128/36/13, pants 429/213/113, pants_high 507/226/141, chest_protector 3/3/0 |
| shoulder | Below clavicle, half upper-arm swing without twist | chest_protector 189/189/60, jersey 203/84/52, collar 9/3/1, arm 3/1/1, face library 157           | chest_protector 188/179/59, jersey 203/76/37, collar 9/5/1, face library 139                     |
| forearm  | Below lower arm, 60% of hand twist                 | arm 98/33/10, hand 42/12/6, wrist 30/11/6                                                         | —                                                                                                |

Arm, wrist, hand, sock and guard pieces can be mirrored at assembly. [outfit.ts](../../packages/scene3d/src/renderer/characters/outfit.ts) selects them and [assemble.ts](../../packages/scene3d/src/renderer/characters/assemble.ts) swaps bone indices using MIRRORED_BONES. The right forearm therefore gains the corresponding left-piece weights. A right finger uses its mirrored left counterpart. Full-width trousers and jerseys already carry weights on both sides. Across available combinations, 40 helpers can directly move surfaces. A single equipped player need not expose every part.

| Digit on either hand | Base joint 1                          | Middle joint 2 | End joint 3  |
| -------------------- | ------------------------------------- | -------------- | ------------ |
| thumb                | hand 70/26/5, wrist 16/5/1, arm 2/1/0 | hand 59/19/6   | hand 54/21/6 |
| index                | hand 62/19/9                          | hand 28/8/1    | hand 31/11/5 |
| middle               | hand 80/28/10                         | hand 36/12/2   | hand 27/13/4 |
| ring                 | hand 73/23/11                         | hand 36/13/2   | hand 30/12/5 |
| pinky                | hand 60/22/7                          | hand 26/7/2    | hand 32/12/6 |

For scale, ordinary trousers have 1013/410/134 referenced points, high pants 915/338/161, jersey 1147/417/210, arm 234/79/25 and hand 657/237/73. Only four vertices per knee on far ordinary pants were directly influenced by that helper. This is a reason to inspect changes in detail level. It cannot diagnose a broken knee by itself.

## Body shape, fabric and physics

The generator starts with an athlete. [athlete.py](../../packages/scene3d/scripts/characters/athlete.py) sets global muscle/weight pairs of 0.80/0.56 for reference, 0.66/0.22 lean, 0.66/0.98 heavy and 1.00/0.80 power. [makehuman.py](../../packages/scene3d/scripts/characters/makehuman.py) and [people.py](../../packages/scene3d/scripts/characters/people.py) build parts from that source. **Zero individually simulated or separately actuated muscles were identified** in the player pipeline. Surface anatomy can still be sculpted into shapes. History searches through fd2c35869, including 36ebb2f6d and 5f964576d, found global build parameters. They cannot rule out experiments outside tracked history or detail authored upstream.

At runtime a kit can supply the entire visible thigh and torso. [shape.ts](../../packages/scene3d/src/renderer/characters/shape.ts), [frame.ts](../../packages/scene3d/src/renderer/characters/frame.ts) and [hips.ts](../../packages/scene3d/src/renderer/characters/hips.ts) shape the outline, normals and hip weights. The editor's belly response follows positive Build bulk multiplied by softness, the inverse of Muscle. Hold height and stance fixed and compare broad/soft to broad/muscular and neutral. Inspect both legs, the crotch and waist independently. The collision objects in [bodyRig.ts](../../src/features/gameplay/engineAdapter/bodyRig.ts) and [tagArm.ts](../../src/features/gameplay/engineAdapter/tagArm.ts) have a different job. Their Rapier samples do not push the pants outward or define the outline of a bent sleeve.

**Comparisons.** [Unity's humanoid mapping](https://docs.unity3d.com/2022.3/Documentation/ScriptReference/HumanBodyBones.html) lists 55 mapped bones including 30 finger entries, excluding LastBone. [Unity's performance guide](https://docs.unity3d.com/2022.3/Documentation/Manual/ModelingOptimizedCharacters.html) illustrates the cost of going from 30 to 45 bones. [Roblox's avatar specification](https://create.roblox.com/docs/avatar/character-bodies/specifications) distinguishes 15 body parts from optional extra bones. These are different counting conventions. A 72-transform skeleton with 30 finger joints is compatible with detailed hands. There is no universal target here, and the count says little about motion quality.

## Next evidence to collect when scheduled

1. For 25.20 and 25.33 compare side, rear and front views with a fixed camera, matched frame, solid and striped kits, both pants lengths, all detail levels and guard on/off. Repeat the ledger's measured leg-offset control before changing animation. If the split persists at rest, inspect outlines, normals and weights first. If it appears only in motion, overlay the solved hip, knee and ankle paths and measure stance and swing separately.
2. For 25.24, 25.31–32, 25.36 and 25.39 isolate collar, sleeve, arm and catcher gear in the same posed frame. Compare back-face culling, depth and a second angle, adjacent frames and mirrored pitching arms. Separate a real gap from negative space. Test the return throw through the change to idle.
3. For 25.19, 25.28 and 25.38 sample the final posed hand, glove and bat against cloth and handle surfaces through the whole action. Compare matched CPU vertices and rendered pixels on each backend. A material change can change shading but cannot repair misplaced vertices by itself. Retain a failing fixture before tuning a contour, weight or motion.

## Reproduce the weight audit

At the pinned revision with installed dependencies, save this as a temporary .cjs in the checkout root and run Node 24 with `node --import tsx <file>.cjs`. It reads 41 GLBs and applies the same hip adjustment as asset loading. To locate individual points log file, mesh.name, key and v inside the positive helper branch. Use those indices only with that asset and detail level. No rendered or hardware result is implied.

```js
// From the project root, use Node 24 with --import tsx and a temporary .cjs file.
const fs = require("node:fs");
const { GLTFLoader } = require("three/examples/jsm/loaders/GLTFLoader.js");
const { MeshoptDecoder } = require("three/examples/jsm/libs/meshopt_decoder.module.js");
const src = "./packages/scene3d/src/renderer/characters/";
const { readPart } = require(src + "assets.ts");
const { easeHips } = require(src + "hips.ts");
const { helpers } = require(src + "rig.json");
const { RIG_BONES: bones } = require(src + "rig.ts");
const root = "packages/scene3d/public/broadcast/characters/";
const out = Object.fromEntries(helpers.map((h) => [h.name, {}]));
const totals = {};
async function audit(file) {
  const bytes = fs.readFileSync(root + file);
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const gltf = await loader.parseAsync(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length),
    "",
  );
  gltf.scene.traverse((mesh) => {
    if (!mesh.isMesh) return;
    const name = mesh.name;
    const part = easeHips(name, readPart(mesh));
    const tag = file.startsWith("faces/") ? "face" : name;
    const tier = ["near", "mid", "far"].findIndex((s) => file.includes("-" + s + ".glb"));
    const vertices = new Set(part.index);
    const col = Math.max(0, tier);
    (totals[tag] ??= [0, 0, 0])[col] += vertices.size;
    for (const v of vertices) {
      const influences = new Set();
      for (let i = 4 * v; i < 4 * v + 4; i++) {
        if (part.skinWeight[i] > 0) influences.add(bones[part.skinIndex[i]]);
      }
      for (const key of influences) {
        if (out[key]) (out[key][tag] ??= [0, 0, 0])[col]++;
      }
    }
    mesh.geometry.dispose();
  });
}
(async () => {
  const files = ["", "faces/"].flatMap((dir) =>
    fs
      .readdirSync(root + dir)
      .filter((name) => name.endsWith(".glb"))
      .map((f) => dir + f),
  );
  for (const file of files) await audit(file);
  console.log(JSON.stringify({ files: files.length, totals, out }));
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
```
