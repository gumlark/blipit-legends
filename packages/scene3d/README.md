# `@blipit/scene3d`

The optional TV renderer trial reuses the park geometry, illumination, skeletons, equipment
and ball motion. Its material factories are selected per cast so ordinary WebGL scenes keep
their own materials. The broadcast package owns device selection and recovery. Scene code
receives the same camera and timeline samples regardless of backend and never advances play.

Everything that draws a ballgame in 3D: the player models, their skeleton and movements, the ballpark and its crowd, the cameras and the big screen. The app uses it for 3D Broadcast and for the players in the team editor, one at a time or two for the uniforms (`src/renderer/UniformScene.ts`).

It draws a `PlayScript`: who is where at which moment, what they do, and where the ball is. It doesn't know why. The app reads the game and writes the script, in `packages/broadcast/src/timeline/`. [How 3D Broadcast is built](../../docs/broadcast/architecture.md) covers the whole way from a pitch to a picture.

When someone breaks into a run with a foot in the air, that foot swings on until the run takes over instead of pausing there. Going into anything else, a foot that ends off the ground, like on a bag, gets there early.

The title screen uses [two stills from the broadcast](../../docs/identity.md#gameplay-photography). Visiting home does not start the renderer.

## What is in it

| Folder                    | What it is                                                                                                        |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `src/field`               | The size and shape of the field, in metres                                                                        |
| `src/motion`              | The skeleton, every movement, recorded people in `recorded/`, and the solver that turns goals into joints         |
| `src/timeline`            | What a `PlayScript` is, and where everybody is at any moment of one (`sampling.ts`)                               |
| `src/renderer/characters` | Players, umpires and coaches: bodies, faces, uniforms and gear. A player's saved look comes from `@blipit/league` |
| `src/renderer/ballpark`   | Field, stands, crowd, sky, light and scoreboard                                                                   |
| `src/renderer/cameras`    | Television cameras. `seat/` is a fan's view and `eyes/` a player's                                                |
| `src/renderer/finish`     | What a camera does to a picture: blur, exposure, color                                                            |
| `src/renderer/scene`      | The ball, close-ups for the big screen, and getting everything ready                                              |
| `src/bigscreen`           | The shows and the joke commercials on the big screen                                                              |
| `public/broadcast`        | Models and pictures, served at `/broadcast/…`                                                                     |
| `scripts`                 | What the models, pictures and recorded movements are built with. `characters/` and `ballpark/*` have READMEs      |

The class that runs a whole game on screen, `BroadcastScene`, is in `packages/broadcast/src/renderer/scene/`, with the files that read names, numbers, rosters and tiredness from the game.

## What it must not do

ESLint checks the first two (`eslint.config.mjs`).

- **Import nothing from the app.** Only its own files, three, @blipit/league and the offline @gumlark/blipit-components/boards renderer. The shared artwork loads no React or Three.js.
- **Never call `Math.random()`,** and never use the game's random numbers. `cosmeticFor(text)` in `src/timeline/cosmetic.ts` gives the same variety for the same text.
- **Never decide what happens,** or show a result before the script's `revealAt`.
- **Keep three.js out of `field`, `motion` and `timeline`,** so that they can be tested as plain functions.
- **Never be loaded by a Classic game.** Import `renderer/` with `import()` or for its types only. The build puts it in `assets/broadcast/`, which is downloaded when 3D or the team editor is first opened and kept for offline use.

## How to use it

Import a file by its path in `src`, or a folder that `exports` in `package.json` names:

```ts
import { REST_SKELETON, sampleMotion, solvePose } from "@blipit/scene3d/motion";

const pose = sampleMotion("bat_stance", 0, { side: "R", style: 0.5 });
const joints = solvePose(pose, REST_SKELETON);
```

`@blipit/scene3d/publicFiles` exports the Vite plugin that serves `public/` in development and
copies it into a build. Tests can import `publicFile()` from the same module to resolve a public
asset without depending on the current directory or repository layout.

### Logos on the grass

`createBallpark` takes a `drawFieldLogo` that returns the home team's logo as a square SVG. It is painted on the first-base side of home plate, and the game's own logo on the third-base side. Without it, or when it returns null or fails, the team's letters are painted instead. `src/field/logos.ts` has the places.

### Uniform previews

The team editor imports `UniformScene` from `@blipit/scene3d/renderer/UniformScene`. `UniformScene.create(canvas, baseUrl, signal, drawLogos, players?)` loads the character library and creates a scene. `scene.dress(team, players?)` keeps the existing picture until the requested players are ready, then draws one player or a pair of home/road uniforms. `scene.turn(angle)`, `frameOn(shot)`, `resize(width, height)` and `dispose()` control the picture and its lifetime. `frameOn` moves the camera to the face, the hands, the legs, the waist or the whole of a single player, stays after a resize or a change of clothes, and leaves a pair alone.

`UniformTeam` supplies colors, abbreviation and logo metadata. `UniformPlayer` supplies a stable id, last name, number, saved look, held item (`glove`, `mitt` or `bat`) and side. `SAMPLE_PLAYERS` is the default pair for a team without roster players yet. The app shows a flat uniform drawing if WebGL or the 3D assets are unavailable.

Height, build and softness determine a player's appearance in the preview and broadcast. A stored
weight does not change the visual shape.

Selected facial hair is layered over every face, including those photographed with facial hair.
The photo's own facial hair cannot be shaved away by these settings.

## Where the models come from

Every model, picture and recorded movement is listed with its source and license in [assets.md](../../docs/broadcast/assets.md) and on the game's Credits page. License files are beside what they cover: `public/broadcast/characters/LICENSE-rocketbox.txt`, `public/broadcast/ballpark/LICENSE.txt` and `src/motion/recorded/LICENSES.md`. Record a new one there before you commit it.

### Fan clothing

The crowd mixes everyday clothes with replica jerseys, logo tees and pullovers. Fans of either team can wear both clubs’ original primary and accent colors plus white and gray. A single canvas texture holds the chest prints, logos and roster backs, with the two clubs in adjacent tiles. Missing artwork falls back to initials.

On Low, every visible seating section uses the distant seat model. Zooming across the close-up threshold keeps the existing seat buffers until the set of visible sections changes.

## Comparing renderers

The [first-base pilot](../../scripts/broadcast/webgpu/README.md) compares WebGL 2 with the
Three.js node renderer at the same recorded tick. Both use `ballpark/parkLights.ts` for the
sun, shadow camera, night banks and quality settings. Each scene owns its light rig.

`BallView(scene)` keeps the game's WebGL ball. The pilot passes a mesh with its own geometry
and the node material from `scene/sewnBall.ts`. Import that module only inside the experimental
graphics path. BallView owns the supplied mesh, updates its spin and brightness and disposes it.
The pilot also supplies the node material from `scene/contactNodes.ts` to the same ground
contact layer used by WebGL. Both use the distance to the receiving surface to fade the patch.
The pilot alone draws a second patch where a shoe or ball overlaps the raised first-base bag.
The pitch, swing and wide runner shots use the park's `moundGeometry` and `basesGeometry`.
The scene tests check those inputs. Compare the stitches and shadows in the browser separately.

### Native TV game materials

The [live trial](../broadcast/README.md#renderer-trial) uses `createPark` in
`ballpark/index.ts`. The same builders place the mound, dugouts, scoreboard, stands,
fans and surroundings. Only the preview imports the native material factories. Each
renderer owns its own device resources. The trial interleaves the player's static color,
trim, rest coordinates and decals when each detail level is built. This keeps the rig,
weights, morph targets and lettering intact within eight vertex buffers.

The two paths still differ in facial and cloth shading, crowd clothing and hair, turf
wear, sky and lens effects. The native finish combines blur, local shade, glow and
sharpening in one screen pass. Low draws directly. The native probe uses a painted dome,
even when the visible sky uses a photograph. Treat these as comparison points.
Geometry and material tests alone cannot establish how the game looks on a device.

## Sliding and getting up

`field_slide` uses the bent-leg slide with a separate glove reach. The path can have two keys at the same time when a motion ends. The first anchors the outgoing pose at takeoff and the second places the next pose at the end of the skid. Turning the first key can swing the player metres away from the ball. Check the hips in world coordinates on both sides of the transition.

`ActorTrack.firstBaseTouch` marks the covering pitcher’s plant in seconds. The running stride aims at the bag during that journey only.

`ActorTrack.kneeThrows` carries release times in seconds. The sampler lowers the hips, plants the opposite foot and moves the hands with the torso. This keeps the release in the throwing hand when a replay seeks to the middle of the throw.

## Tests

```bash
cd packages/scene3d
yarn typecheck
yarn test
```

Tests that need whole games are in the broadcast package, because the engine is there too: `packages/broadcast/src/regressions/` and beside the timeline. Run both after a change. They also cover much of the drawing code, so coverage here is lower than what is really tested. `scripts/broadcast/booth/shoot.mjs` draws pictures before and after a change.
