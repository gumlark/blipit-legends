# Character pipeline

Builds the players, coaches and umpires in `packages/scene3d/public/broadcast/characters/`. Faces, arms
and hands are cut from Microsoft Rocketbox avatars (MIT; keep `LICENSE-rocketbox.txt` beside the
files). The jersey and pants are simulated by `garments.py`, over the torso of one of those avatars. The skeleton and body shapes come from MakeHuman's CC0 base mesh. Hats, protective
gear and the bat are modeled by these scripts; the glove and shoes come from two scans (CC BY 4.0). No paid tool or proprietary runtime is involved.

## Rebuild

Use Python 3.13 on 64-bit Linux. Run from this folder.

```bash
python -m venv /tmp/characters
/tmp/characters/bin/pip install bpy==5.3.1 numpy==2.5.5 xatlas==0.0.11 pillow==13.0.0 meshoptimizer==0.2.30a0 \
  trimesh==5.2.6 networkx==3.7 scipy==1.18.1 scikit-image==0.26.0 fast-simplification==0.2.0 matplotlib==3.11.2
# The wheel is only read as data: nothing in it is installed or imported.
/tmp/characters/bin/pip download anny==0.6.2 --no-deps -d /tmp/anny
unzip -q /tmp/anny/anny-*.whl -d /tmp/anny/src

# The men in Microsoft's repository, about 2 GB. Read as data only.
git clone --depth 1 --filter=blob:none --no-checkout https://github.com/microsoft/Microsoft-Rocketbox /tmp/rocketbox
git -C /tmp/rocketbox ls-tree -r --name-only HEAD \
  | grep -E '^Assets/Avatars/.*Male_(Adult_)?[0-9]+/(Export/.*_facial.fbx|Textures/.*_(head|body)_(color|normal))' > /tmp/avatars.txt
git -C /tmp/rocketbox checkout HEAD --pathspec-from-file=/tmp/avatars.txt

# The glove and shoe scans, named by their Objaverse ids in scans.py. Read as data only.
# Look up each id in object-paths.json.gz of https://huggingface.co/datasets/allenai/objaverse
# and save the file it points to as /tmp/scans/<id>.glb.

P=/tmp/characters/bin/python; D=/tmp/anny/src/anny/data; W=/tmp/characters-work; mkdir -p $W
$P skeleton.py $D                                   # motion/skeletonRest.json; changes the pose contract
for g in jersey pants pants_high; do $P garments.py $D $W $g /tmp/rocketbox & done; wait   # cloth, a minute each
$P parts.py $D $W                                   # every piece at full detail
$P build.py $D $W /tmp/scans                        # gear and cloth textures, equipment-*.glb
$P people.py $D /tmp/rocketbox $W                   # people-*.glb, faces/, rig.json, people.json
yarn prettier --write ../../src/renderer/characters/*.json
```

For the two mitts alone, run `$P build.py --mitts-only /path/to/original-characters` with
the unmodified equipment and both kit sheets from #772 (4c1fa655a). This preserves
the rest of the outfit, including the simulated cloth. Always start from that
source to avoid repeatedly encoding WebP. Both builds solve the fold with
`leather.py` and `fold.mjs` using the new leather. The incremental build preserves
the regular glove's turns. It needs Node, the repo's Rapier dependency and the
Python geometry packages above, but can run without Blender.

After changing a shape, format `src/renderer/characters/gloves.json` with Prettier.
From `packages/scene3d`, run `yarn vitest run src/renderer/characters/bodyOutline.integration.test.ts -u`
and inspect the changed hand points in `src/motion/bodyOutline.json`. Then run
`yarn vitest run bodyOutline.integration.test.ts gloves.integration.test.ts UniformGeometry.integration.test.ts characters.integration.test.ts`
without updating snapshots. From `scripts/characters/mitts`, run
`$P -m unittest test_mitts` to check the packed shells at the recorded grips and
in between. For the studio views use `$P review_mitts.py /path/to/original-characters`
with Mitsuba 3.10 and a font from Segoe UI or DejaVu Sans installed.

The league's mark is separate: `node league-mark/build.mjs` draws the three SVG files beside it onto
`league-mark.webp`.

The cap's bill is broad and gently curved, with a nearly level profile rather than a steep downward fold.

A folder with a `.glb` file for each avatar works too, such as the copy at `codepawl/rocketbox-avatars-glb` on Hugging Face, which most of the shipped files were built from.

To add a face, put its avatar at the end of the players in `people.py` and of `PLAYER_FACES` in `packages/league/src/teams/faces.ts`, then run `people.py ... --new`. It builds only the faces that have no files yet and leaves the others as they are, and needs none of the other steps. Look at every side of it under a cap, a helmet and a mask first. Of the 72 men in Rocketbox, most of those not used are the same person as one who is, in other clothes, or have no ears or back of the head under what they wear.

After a change to `helmet.py`, run `$P rebuild_helmet.py` and `$P -m hockey.build_classic`. They model the batting helmet
and the catcher's regular one again and leave everything else in the files as it is; neither needs Blender or the avatars.
Then remake what a ball strikes and what falls: in `packages/broadcast`, run `headgearShapes.test.ts` and `gearShapes.test.ts`
with `-u`. A new `headgearPoints.ts` needs a new engine version.

`people.py ... --clothes` skips the faces, and then needs only `sports-male-04.glb`.
Delete `$W/ao.npz` after moving a surface without changing its vertex count, so its shading is baked again.

## Stages

| File                                                    | Does                                                                                                        |
| ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `makehuman.py`                                          | Reads the base mesh, shape targets, rig and weights; checks the license is CC0                              |
| `skeleton.py`, `athlete.py`, `rig.py`                   | Rest skeleton, reference body, 20 shapes, helper bones for joints and fingers                               |
| `garments.py`                                           | Drapes the jersey and pants with Blender's cloth solver                                                     |
| `clothing.py`, `headgear.py`, `equipment.py`, `skin.py` | Every wearable piece, plus head, hands and hair                                                             |
| `hockey/build_mask.py`                                  | Builds the hockey kit at all three distances. Run `python -m hockey.build_mask` here.                       |
| `hockey/build_classic.py`                               | Builds the classic kit from the batting dome. Run `python -m hockey.build_classic` here.                    |
| `hockey/gear.py`                                        | Shared mesh, webbing and export helpers. Both kits use the existing helmet paint.                           |
| `unwrap.py`, `lod.py`                                   | Texture layout and the near, mid and far levels                                                             |
| `paint_kit.py`, `occlusion.py`                          | Normal and mask textures                                                                                    |
| `rocketbox.py`, `grip.py`                               | Fits an avatar to the skeleton; solves how each finger closes on a bat handle, hangs loose and makes a fist |
| `helmet.py`                                             | Batting helmet, as a distance field                                                                         |
| `rebuild_helmet.py`                                     | Puts a changed batting helmet into `people-*.glb` without building the rest                                 |
| `mitt.py`                                               | Builds the padded shells, open web and rolled edges from the two patterns in `mitts/`                       |
| `scans.py`                                              | Turns 3D scans of a real glove and shoe into light, unbranded models                                        |
| `leather.py`                                            | Which finger moves which leather, how wide a glove opens, and where the fingers pull it                     |
| `fold.mjs`                                              | Shuts each glove around a ball in Rapier, and writes how its joints turn on the way (`gloves.json`)         |
| `wardrobe.py`                                           | Caps, and the collar and undershirt that show at the neck                                                   |
| `expressions.py`                                        | Which of the avatars' face shapes close-ups keep, for blinking, gaze and moods                              |
| `people.py`                                             | Collar, arms, hands, cap, helmet, faces, beards                                                             |
| `glb.py`, `build.py`                                    | Quantized, meshopt-compressed GLB files                                                                     |

After building faces with `people.py`, run `python necks.py` and then `python sideburns.py`, with the names of the new ones: `python necks.py male-adult-04`. Without names they do all, so never run them without names on files that are done already. The photographs end at a collar, and leave bare skin between ear and sideburn. The first gives everybody a whole neck in his own skin, and writes the color of his arms (`arms` in `people.json`). The second lets his own hair run down along the ear of the model. Both need only NumPy and Pillow. `photographs.integration.test.ts` checks every face.

After adding or changing a face, run `python brows.py /tmp/brows.jpg` from this folder. It finds the eyebrows for `features/brows.json` and needs only NumPy and Pillow. Look at the picture: the lines must enclose every eyebrow.

## Gloves

- The three kinds, `glove` (fielders and pitchers), `mitt` (catcher) and `first` (first baseman), move with the same thumb and finger joints as a bare hand. `leather.py` hangs the leather on them.
- A glove is modeled lying in a loose hand (grip 0.45). `POSES` in `leather.py` says how each joint turns from there until it is wide open (grip 0), and where the fingers would pull it if nothing were in the way.
- `build.py` reads the finger joints from `rig.json`, which `people.py` writes after it. When the hand itself changes, run the full `build.py` again after `people.py`. Regenerating the turns also needs Node and the repository's installed packages for Rapier.
- How it shuts comes from Rapier. `fold.mjs` gives every joint stiff plates cut out of the drawn model, holds a ball in the pocket and pulls. The plates stop at the ball and at each other, so the finger side comes to lie on the thumb side, and the fielder's separate fingers don't pass through each other. A glove shuts the same way each time, so eight moments of that run are stored and `rig.ts` blends between them; no game runs physics for it. Live, one glove would cost about a millisecond a step on a desktop computer.
- The scanned glove shares the web with the palm (`WEB`). The sewn mitts use `mounts` in `mitts/poses.py` to blend neighboring fingers. Crossbar has ten ties in the two windows at near and middle distance. Far keeps the windows. The two smaller meshes simplify the inside of the wrist.
- `GLOVE_POCKET` in `src/motion/skeleton.ts` is where the ball lies in all three when shut. `gloves.integration.test.ts` measures it, so run that after any change here.
- The scan carries its maker's name, a signature and a badge. `plain` in `scans.py` takes them off. Look at the heel, the palm and the outside of the thumb after a change.
- The spare gloves in the dugout lie on points measured on the model (`shelfGloves.ts`), so a new shape needs new angles there.

## Rules the assets follow

- The body under the uniform is never exported: only the head, neck, forearms, hands and undershirt ship.
- Team colors, skin tones and lettering are applied in the browser, never baked.
- Parts for one side are modeled on the left and reflected at run time.
