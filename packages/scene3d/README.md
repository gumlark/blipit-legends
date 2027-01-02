# `@blipit/scene3d`

The voluntary batting drill loads just the middle recording from the offline body trial. The lower hand holds a fixed 860 mm bat across player sizes. The practice actor uses the measured pivot and rotation through contact. The drill takes precedence over the optional five-swing picture table only on its own measured swings. Loading it leaves every other actor unchanged.

At the start of a recorded swing, the batter has already lifted the lead foot. Take that foot from the hitter's own stride at the recording boundary and bring it to the measured landing once. Carry the hand set and hip height relative to the balanced stance into the gather. Both offsets fade out by the first measured interval, 80 ms before the scheduled cut. Neither changes the collision path. As the arms extend past contact, the practice batter carries the weight forward only as far as both legs allow. The hitter's own finish decides when the top hand lets go.

The optional TV renderer trial reuses the park geometry, illumination, skeletons, equipment
and ball motion. Its material factories are selected per cast so ordinary WebGL scenes keep
their own materials. The broadcast package owns device selection and recovery. Scene code
receives the same camera and timeline samples regardless of backend and never advances play.

Everything that draws a ballgame in 3D: the player models, their skeleton and movements, the ballpark and its crowd, the cameras and the big screen. The app uses it for 3D Broadcast and for the players in the team editor, one at a time or two for the uniforms (`src/renderer/UniformScene.ts`).

It draws a `PlayScript`: who is where at which moment, what they do, and where the ball is. It doesn't know why. The app reads the game and writes the script, in `packages/broadcast/src/timeline/`. [How 3D Broadcast is built](../../docs/broadcast/architecture.md) covers the whole way from a pitch to a picture.

On a manual replay of a double, the automatic camera keeps the high view of a sliding lead runner when the director selected one. A viewer’s own camera choice still takes priority.

The seat camera follows a fly ball within the clear overlap between the lenses. When the seat picker covers the bottom of the stage, the camera aims through the middle of the remaining picture.

The zone camera accepts pitches ending within one nanometer of the contact plane to account for rounding in the flight coordinates.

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

### Light during a game

`setPlayed(halves)` tells the ballpark how much of the game had been played at the moment on screen, in half innings, with each out as a third of one. A sunset game gets darker with it: the lamps warm up in the second inning, the sun is gone by the fifth, and from the bottom of the seventh it is a night game. Day and night games ignore it. The light depends on that number alone, so a replay or a reopened game has the light of its moment.

What a ball hits is described a second time in the engine, in `packages/engine/src/physics/parkThings.ts`. If you move a wall, a net, a dugout, the hill or a row of seats in `ballpark/layout.ts`, `field/lawn.ts` or `ballpark/stands.ts`, change it there too: `packages/broadcast/src/regressions/parkAsHit.integration.test.ts` compares the two.

`ballpark/cordNet.ts` draws the tall net behind the plate as thin green cord in 44 mm squares ([a maker's sheet](https://www.sportsfield.com/download/971/bssnucg/28038/bssnucg-ultra-cross-knotless-dyneema-netting-1-75-square-mesh-green.pdf)). `pushNet(touch, time)` on the ballpark pushes it in where a ball hit it, and lets it swing out again; how deep is an estimate, in `ballpark/bigNet.ts`. For WebGL, a hidden mesh with no vertices lets the loading screen compile both sides of the thread material before the first impact.

Once Rapier is here, that push is worked out as a net with weight. `src/physics/netBodies.ts` ties about 270 knots, each as heavy as its share of the cord (44 g a square metre, the maker's number) and of the rope at the foot, with cord that can only pull, and lets the ball fly in. The ball sits still in the squares while the net stops it. As soon as the cords would need more grip than they have to hold it up, it slides and rolls down them, with the net bending around it, and once they press no more it falls freely. Meeting the net again on its way back works the same. How slack the net hangs is a guess, set so that a hard foul goes in about a metre. `src/physics/netSwing.ts` does the work in small portions while the pitch is on its way and writes it down, so that every replay shows the same, and `BigNetTouch.falls` then tells `sampleBall` where the ball is. If half a second of it isn't ready in time, as on a slow phone, the formula in `bigNet.ts` draws the play instead. Only the picture uses it: the engine has its own net, which stands still, and the ball is dead by then. When somebody still gets the ball (`velocity` is missing), it goes where the engine says.

Within 1.4 m of the ball the net isn't a picture on a sheet any more: `ballpark/cords.ts` draws each cord as a round thread that turns to the camera and never gets thinner than a point of the picture, only fainter. Close to the ball `cordNet.ts` lays those threads around its back. The cords also rub the spin off the ball, by `spinLeft` in `bigNet.ts`, and turn it a little as it slides down (the grip of cord on leather, 0.3, is an estimate): `BigNetTouch.turns` tells `sampleBallTurn` how it is turned. On the ground it rolls to a stop as in the engine, and `thudFromNet` in the broadcast package lets it be heard when it lands. After a foul the catcher soon has the next ball (`BigNetTouch.until`); `sampleLeftBall` is where the old one falls and lies meanwhile, and `dust.ts` raises the dirt where it really comes down.

`ballpark/practiceGear.ts` makes the batting cage, the pitcher's screen and his basket of balls (`field/ballBasket.ts` says where it stands), which only practice shows. Whoever draws practice says with `fill` where the balls are. A coach brings more in a bucket: an actor with the `equipment.tool` `bucket` and the motions `bucket_walk`, `bucket_jog`, `bucket_hold` and `bucket_pour`. The bucket hangs from the right hand by its bail, and `bucketOf` in `timeline/bucket.ts` says where it is and how far it is tipped, for whoever draws it and for the physics of the balls in it. What the balls knock on is heard as `bucket_knock`, `basket_knock`, `ball_knock` or `grass`; the knocks are recordings of real baseballs (`packages/broadcast/src/audio/effects/knocks.ts`).

`bat_nudge` knocks away a ball that lies between the hitter and the plate, and steps in. Its `target` is where the sweet spot goes at the `touch` marker: the middle of the ball plus `NUDGES`. It doesn't move the ball. Practice works out from the bat's own speed how the ball rolls off (`src/features/practice/utils/knocksAway.ts`).

When a pitcher's hands are together in the glove, moving one arm away from the body can push the other into it. In `motion/clearBody.ts`, each call to `armShift` places the torso and legs once and computes each hand's outline relative to the wrist only when needed. Further passes move wrists and elbows, so they reuse those shapes and check contact again. The next pose starts fresh.

An `ActorSegment` may have a `rate`, the seconds of its movement in each second of the clock. Practice uses it for a swing that starts late. Whatever asks for a time inside a movement must go through `localTime`. A movement may be cut in several segments with different rates; while the feet are still changing into it, `playingAt` finds the part whose clock counts.

Who sets off from standing or from a catch pushes off the foot that stands (`pushOff` in `timeline/sampling.ts`), also when the way is only two steps long; then he settles as the second one comes down. Without it a short dash is one long glide. `regressions/shortChase.integration.test.ts` in `packages/broadcast` measures it.

`footPushes(track)` in `timeline/footPushes.ts` lists every step of a player's walks and runs: which foot, when it lands and lifts, where it stands, how hard he stands on it, and the push of the cleats on the ground as a force with a direction. It is worked out from his weight and how his speed changes, so it points backward at a start, forward at a stop and outward in a turn. It is never more than the cleats can hold (`CLEAT_GRIP`, an estimate, less on dirt than on grass).

`softGive(track, time)` in `timeline/softGive.ts` works out from those pushes how far the softest part of a body goes on against its bones: a weight on a damped spring, never more than 2.5 cm. `Character.setGive` moves the belly under the jersey by it, more the heavier he is (`softnessOf` in `renderer/characters/frame.ts`). Lean players don't have `setGive`. It is only for the picture and never changes a play, and beyond 30 m the broadcast leaves it out.

`field_shuffle` is an infielder's low side steps. With `slide.upright` it is a walk backward out of standing, one foot always on the ground: at brisk speed the pitcher goes back to the rubber with it, with his eyes on the plate.

`MotionParams.shape` goes from -1 (a chop, which finishes low) to 1 (an uppercut, which finishes high). `bat_swing` and `bat_recover` need the same value, so that the way back starts where the swing ended. The clips know five steps of it (`stepShape`), because half a chop would pull the arms across the chest.

`motion/swings/real.ts` draws a full swing as one swung by forces, once `loadRealSwings` has run: five swings learned offline by `scripts/physics/swing-trial` and blended by where the pitch is. For comparison runs a baked corner such as `lowOutside` gets the product of its two axis weights. A missing corner keeps the five-swing blend. The batter plans a lean from both shoulders at impact and spreads it over the swing. Both hands follow the measured bat through contact. The rear hand can still release afterward. The preview changes only the picture. Both recordings share the grip, wrist and interpolation code in `motion/swings/recording.ts`. When a swing passes into another motion, its shoulder and spine influence fades with the pose. The foot rolls already include the recording weight and blend only once. See [the real swing](../../_bmad-output/planning-artifacts/one-physics-world/the-swing.md).

`ballpark/evening.ts` has the times and colors. The park is photographed for three times of the evening while it loads, and `blendedLight.ts` mixes two of them. A change of light sets numbers and draws small textures, and must never add or remove a lamp or a shader define, which would stop the picture while shaders compile. To see it: `node scripts/broadcast/ballpark/preview/shoot.mjs --time sunset --played 0,4,8,13 high plate`.

### Weather

`setWeather(weather)` gives the ballpark the game's weather at the moment on screen, or null for a game from before there was any. `ballpark/weather.ts` turns it into light: a damp field has darker dirt and grass (`Ground.soak`), a cloudy sky and weaker sun, a hot day is hazy and warm, a cold one clear and blue. A mild, dry day changes nothing, and the lamps are never dimmed. `ballpark/flags.ts` flies the home team's flags the way the wind blows, from hanging in still air to straight out in a strong wind.

The weather may change during a game, and that adds no shader. Pass the first weather to `createBallpark` too, since the light all around the park is photographed once, while it loads. To see some: `node scripts/broadcast/ballpark/preview/shoot.mjs --weather 90,12,45,0.5 flags plate center`, which is degrees, miles an hour, where the wind blows toward, and water on the ground.

### Uniform previews

The team editor imports `UniformScene` from `@blipit/scene3d/renderer/UniformScene`. `UniformScene.create(canvas, baseUrl, signal, drawLogos, players?)` loads the character library and creates a scene. `scene.dress(team, players?)` keeps the existing picture until the requested players are ready, then draws one player or a pair of home/road uniforms. `scene.turn(angle)`, `frameOn(shot)`, `resize(width, height)` and `dispose()` control the picture and its lifetime. `frameOn` moves the camera to the face, the hair and beard (seen from the side), the hands, the legs, the waist or the whole of a single player, stays after a resize or a change of clothes, and leaves a pair alone. `photograph(team, player)` returns a small picture of anybody's head as a data URL, for lists. It borrows a corner of the canvas and puts the big picture back, also while the canvas is hidden. Take one at a time, in idle time. The scene keeps the last two people photographed, out of sight, since shaders are forgotten once nobody uses them and compiling them again took most of a photo's time. `library.rest()` then frees the faces that nobody wears.

`UniformTeam` supplies colors, abbreviation and logo metadata. `UniformPlayer` supplies a stable id, last name, number, saved look, held item (`glove`, `mitt`, `first` for a first baseman's mitt, or `bat`) and side. `SAMPLE_PLAYERS` is the default pair for a team without roster players yet. The app shows a flat uniform drawing if WebGL or the 3D assets are unavailable.

Height, build and softness determine a player's appearance in the preview and broadcast. A stored
weight does not change the visual shape.

Selected facial hair is layered over every face, including those photographed with facial hair.

### Chosen hair, beards and features

A fixed cap or helmet shares its lining and sampled hair distances across players using that mesh and ear flap orientation. A reshaped hat gets its own lining. The lining skips whole direction cells that cannot reach a triangle, checks the ray against the remaining bounding spheres, then uses the original triangle test to find the nearest surface.

`look.features` holds what somebody chose to change (names and rules: `packages/league/src/teams/features.ts`). Without it, a player is drawn exactly as before. `renderer/characters/features/` does the rest, with no extra download:

- `facePaint.ts` paints a copy of the photograph: it shaves the old beard or hair and draws stubble, roots, brows and eyes. Bare skin takes its color from the skin around it and its pores, folds and shade from the photograph of a bald man (`BALD_FACE`), because one soft color looks like a patch. That photograph is always loaded. `brows.json` says where each man's eyebrows are; `scripts/characters/brows.py` finds them. `faceZones.ts` says where everything is. Stubble, chinstraps and full beards run up beside the ear into the sideburns (`intoSideburns`), thinner and paler toward the top, because the hair on the side of many heads is lighter than the beard. `sideburn.ts` looks up the color right above the beard once the hair is painted, and lets each hair beside the ear take after the beard or the head, more of them after the head toward the top of the ear. So a gray beard goes over into black hair, and a dark one runs out on a shaved head, without a line. The painted and the single hairs both follow it. All faces share one layout, so a new face picture must keep it. `paintedFaces.ts` shares the copies and throws them away. Only choices that need paint make one.
- `reshape.ts` moves the skin for the sizes of eyes, nose, mouth and jaw, from landmarks on each head. It also makes cheeks, chin and neck as full or as lean as the body (`fullnessOf`).
- `skull.ts` presses hair that is modelled on a head down to the skull, and gives the back of the neck a clean strip of skin. `skull.json` is that skull, measured once.
- `lentHead.ts` is for faces whose head is nothing but hair, with a hole behind it: they borrow a cropped head from another face, with their own face fitted on it. A new face with long hair may need it too; `features.integration.test.ts` looks for holes in every head.
- Under every hat there is a whole head. Two men were photographed in one: `crown.ts` puts the missing top on `male-adult-15`, and `pilot-male-02` borrows a head. Neither has a picture of the hair under it, and the long hair of `sports-male-03` has holes there, so `createIdentity` lets theirs grow (`GROWS`) when `head` is `"none"`. Without a hat, long hair and dreadlocks are combed back from the hairline and lie flat on top. `bareHead.integration.test.ts` looks at every face and hairstyle from above. `UniformPlayer.bareheaded` shows somebody that way.
- Somebody who was knocked down has `ActorTrack.knockedDown`: when, by what push, how fast he went, and when he is up again. `physics/bodyFall.ts` lets him go in a small Rapier world of his own, from the pose that he had: it uses the player's mass without gear from the [body reference](../league/docs/teams-and-stats.md#player-measurements). Missing profiles use the reference build. Motors resist joint motion with estimated directional strength that falls with shortening speed. The player relaxes over 450 ms. A passive stop resists combined forward and sideways tilt relative to impact. The engine determines the push and the path. Corrections to follow that path are separate from ground forces. `timeline/knockedDown.ts` keeps that fall, so a replay matches, then rolls him over (`rollOver`) and gets him up with the end of a dive. Until Rapier has started he only sinks to the ground.
- A catcher can take off his mask, a runner can lose his helmet, and anybody can lose a cap. `timeline/headgear.ts` works out where it is from `ActorTrack.headgear`: on his head, in the hand, in the air, or on the ground. `timeline/worn.ts` holds the part with a head or a hand in it: he takes it by the bill or the chin (`HOLD`) just where it lies, it comes to hang from his fingers, and `comingOn` says how it goes over the head and is pulled down. Both masks go nearly straight up and down (`WAYS`): the harness of the regular one has to pass around the helmet, and the hockey style, `head: "hockey"`, only just past nose and chin. A hand that throws one off lifts it that way first (`goingOff`). The hockey style is one piece and leaves him bareheaded; a catcher without the cage of the regular one has `head: "shell"`, anybody without his helmet or cap `head: "none"`, and `CharacterLibrary.looseGear` makes the mask, helmet or cap by itself. The plate umpire has either mask too, always the same one. He takes it off with his left hand once the ball is in play and carries it (`headgear.hand`), because the right one signals, and has it on again before the next pitch (`umpireMask.ts` in the broadcast package). How it falls is physics, never a drawn path: `physics/gearFall.ts` lets it go in a small Rapier world of its own, with the speed and spin that the head or hand gave it, air on each of its sides (`PUSH`), his head, shoulders, chest and thighs as they move (`timeline/limbs.ts`), and the slope of the ground. The crown of a cap keeps its shape in the air; close to the ground (`SOFT`) it becomes a soft body sewn to the band, since cloth takes most of the work. That is what `renderer/characters/crown.ts` hangs the drawn cloth on. `timeline/fall.ts` writes down where it was at every picture, so a replay matches (highlights and reopened games build a play without what came before it, and there it can come to rest elsewhere), and tries again a little differently when one stays on the head or is flung up. The work is spread over the pictures before it comes off (`workOnFall`). Rapier is handed in once it has started (`handInRapier` in `timeline/startedRapier.ts`); until then `canFall()` is false and nothing comes off. The shapes in `physics/gearShapes.ts` are made from the models by `gearShapes.integration.test.ts` in the broadcast package: after a change to a model, run that with `-u`.
- A hair color without another cut dyes the hair in the photograph. `facePaint.ts` tells it from skin by how close it is to his own hair color, not by how dark it is.
- `scalpMap.ts` keeps strands on the outside of the head.
- `hair.ts` grows what stands off the skin as single strands over a solid layer. `hairRoots.ts` spreads the roots over the skin and keeps hair under the hat, `beard.ts` and `longHair.ts` do the rest. The number of strands depends on the distance and the quality; fewer strands are wider. `hairdresser.ts` packs them in small numbers, 36 bytes a corner and 68 in a beard, because phones run out of memory. A beard carries its own few face shapes for the same reason.
- `hairMaterial.ts` draws a strand as a ribbon that always turns to the camera, with the light of Kajiya and Kay (1989). Nothing is cut out of pictures, so the picture's own antialiasing smooths every strand, and `movesByItself` keeps the alpha it needs.
- `hairSwing.ts` hangs long hair and long beards on a few chains of extra bones, and says when they start anew. `src/physics/` moves them, see [Physics](#physics). Until Rapier is here, or if it breaks, `hairSwing.ts` moves them by simpler rules of its own. `hairFall.ts` is the shape of the head and neck they lie on. `shirt.ts` feels the wearer's own jersey and collar in about a hundred places, which move with the body, so hair lies on the back of somebody who crouches. Call `character.swing({ time, pace })` for everybody after their pose and place are set, then `library.moveHair(time)` once. One of the two says whether hair still moves, so a picture that is only drawn on a change (`UniformScene`) can stop. A jump in time starts afresh. For somebody far away, call `character.hangHair` instead, which lets the hair down and costs next to nothing; the broadcast does that beyond 24 metres (`HAIR_WITHIN`). Pass `gradually` when it swings again in full view, so that it goes on from there without a jump.
- `growing.ts` spreads the work for a close look over many pictures. Call `library.tend(milliseconds)` for every picture, or `library.tend(Infinity)` for a still one; until everything has grown, the simpler hair for further away is shown.

## Physics

`src/physics/` is the physics of the picture, in [Rapier](https://rapier.rs), the same copy that the game's engine loads. It only reads what the game shows and never changes a play. `rapier.ts` has what its worlds agree on (gravity, steps, air, who meets whom), and `loadRapier.ts` is the only place that fetches it. It starts it through `loadPhysics` of `@gumlark/blipit-physics`, like the engine, because a second start would replace the first under the worlds in it. Everything else gets `rapier` handed in.

- `picturePhysics.ts` keeps one world for everybody who is close enough. `library.moveHair` takes at most four steps for a picture. Whoever comes into view starts by the simpler rules, and settles in a small world of their own before joining, one person a picture, so that a camera cut stays quick. The world moves by the time since its own last picture: somebody who was out of view for longer joins with their hair as it hung, and doesn't speed up everybody else's. It measures what a link of hair costs on this device: if everybody together would take more than 3 ms a picture, the last ones keep to the simpler rules (`BUDGET`), and get another try some seconds after everybody has left. A second camera at the same moment gets a second world for whomever the first one didn't show. If Rapier ever breaks, the worlds are thrown away and hair goes on without it.
- `hairBodies.ts` puts one head's hair into any world: stiff links from the head down, on ball joints with springs that hold the cut and limits that keep it from folding up. Head and shirt are bodies that go where the pose says. A new kind of hair needs `sags` and `lifts` in its `Sway`.
- `netBodies.ts` and `netSwing.ts` are the net behind the plate, see [Light during a game](#light-during-a-game). Each swing has a small world of its own and frees it as soon as it is worked out.
- `library.setWind(weather)` blows it the way the flags fly, in gusts that depend on the game's time alone, so a replay shows the same ones.

A world lives in WebAssembly's memory, which nobody clears up: whatever makes one has to `free` it. `picturePhysics.integration.test.ts` counts them.

## Where the models come from

The [player accessories](scripts/characters/accessories/README.md) use the catcher kits' head binding and three levels of detail. Their build instructions cover how to fit eyewear and cloth to a bare head, cap or batting helmet.

Every model, picture and recorded movement is listed with its source and license in [assets.md](../../docs/broadcast/assets.md) and on the game's Credits page. License files are beside what they cover: `public/broadcast/characters/LICENSE-rocketbox.txt`, `public/broadcast/ballpark/LICENSE.txt` and `src/motion/recorded/LICENSES.md`. Record a new one there before you commit it.

### How the clothes stay together

The model files weight each piece of clothing on its own, so pieces that touch would pass through each other in a swing or on a bigger build. `sewTogether` (`renderer/characters/sewing.ts`) fixes that once, while the models load: the neckband, the undershirt and the arm inside the sleeve take the bone weights and build shapes of the shirt beside them. A bigger build hardly widens the shirt's opening, because the neck doesn't grow with it. `withoutShoulders` leaves out the skin that a shirt always covers. A new part that lies on or under the shirt belongs there too.

What changes a player's outline, in this order: the build shapes in the model files (`heavy`, `lean`, `power`), then the widths per limb in `frame.ts`, then the bones. The physics bodies in the engine never change how clothes look. After changing any of these, run `characters/bodyOutline.integration.test.ts -u`: hands and bats keep clear of the outline it writes.

### Fan clothing

The crowd mixes everyday clothes with replica jerseys, logo tees and pullovers. Fans of either team can wear both clubs’ original primary and accent colors plus white and gray. A single canvas texture holds the chest prints, logos and roster backs, with the two clubs in adjacent tiles. Missing artwork falls back to initials.

### Full stands

`Attendance.share` is the share of all seats that are sold, the same on every quality. `ATTENDANCE` in `crowd/people.ts` is how many fans that quality gives a body. Everybody else is `extra`: a picture on two triangles (`crowd/flats.ts`), all in one drawing job, who copies the moves of a fan with a body nearby. Seen from near, an extra gets a body too. On Low, everybody becomes a picture where the simplest bodies would be drawn, which pays for the fuller stands.

The pictures are in `flat.webp`, laid out as `crowd/flatSheet.ts` says. After a change to the crowd's bodies, poses or clothes, make it again with `node packages/scene3d/scripts/ballpark/fans/flat/bake.mjs`.

On Low, every visible seating section uses the distant seat model. Zooming across the close-up threshold keeps the existing seat buffers until the set of visible sections changes.

## How a ball is held

One dot of the park's shadow map is often half as wide as a ball, and keeps a centimeter off whatever casts it. So the light close to a ball has its own code, and the ball isn't in that map, except near the outfield wall:

- On the ground its shadow is an exact oval (`scene/contactShadows.ts`), for a ball that lies there, rolls, flies or is held.
- `renderer/ballShade.ts` draws a small, fine shadow map round the ball, 56 cm wide, with only the players in it who are within 75 cm of it. The ball and every player's material read it, so the rim of a glove or a finger throws a real shadow. It is not drawn while nobody is close, or while the ball is a speck. What the ball itself hides from leather, skin and cloth is worked out exactly. It keeps one ball for the whole page: the held one in the picture, or the nearest.
- `timeline/ballHold.ts` says which way the glove is open and how far it is shut. `scene/baseball.ts` lets the sky's light in only from there, and gives back the sun in the color of the player's glove or skin. Between bare fingers hardly any light is lost, and what the ball keeps is lifted a little (`rim.z`): its white is kept low for the sun, and would be gray in the shade.
- `timeline/ballSoil.ts` works out how dirty it is from the hops and rolls on dirt that are behind it at that moment. It never shines by itself up close on the ground or in a hand.
- Up close its leather has pebbles and creases, and mud rubbed in evenly (`LEATHER` in `scene/baseball.ts`). Nicks and smudges come from what it hits: `marksOf` counts hops and rolls on the grass too. All of it fades before it gets finer than the picture. In the grass, blades throw pointed shadows on it (`behindBlades`) that stay where they are while it rolls, and green light comes up from below. Compared by eye with [Baseball in the grass](https://commons.wikimedia.org/wiki/File:Baseball_in_the_grass.jpg) on Wikimedia Commons (Drpoulette, CC BY 2.0), which doesn't ship.

A ball has its real size, near and far, in the air and on the ground (`scene/BallView.ts`). Three things are larger, each with its own test in `scene/baseball.test.ts`:

- One smaller than a dot of the page is drawn one dot high, or one of the dots that are really drawn if a low resolution makes them larger (`dots`). On an upright phone that begins about 180 feet from the camera and comes to twice the real size at the wall. On a wide screen it takes a low one, such as a phone on its side.
- A pitch in batting practice is drawn a little larger until it is hit, since somebody has to time it. On an upright phone it grows to 1.9 times as it leaves the hand, and has its real size again from about 14 feet before the plate.
- Whoever asked for less movement watches a hit from the plate, and sees it 1.5 dots high.

What makes a hit easy to follow is the camera that flies along, the ball's shine against the sky and the streak it leaves while the shutter is open.

The balls in the baskets of batting practice are the same ball with fewer corners, all in one draw call.

`PitchGrip` (`timeline/types.ts`) names the seven ways to hold a pitch. A `held` stretch of the ball's way carries one; without it the hand uses a fastball's. `renderer/characters/rig.json` has the fingers for each, made by `GRIPS` in `scripts/characters/grip.py`, and `SEAMS` in `timeline/ballTurn.ts` says how the seams lie under them. Both were matched by eye to photos in [Pitching grips](https://commons.wikimedia.org/wiki/Category:Pitching_grips) on Wikimedia Commons, which are only a reference and don't ship.

A glove shuts around the ball by itself. An actor's `ballInGlove` says from when to when a ball is in it, and `closeHands` (`timeline/sampling.ts`) brings the gloved hand's grip, `gripL` or for a left-handed thrower `gripR`, to 1 within 0.045 seconds of the touch. For a gloved hand 0 is a glove wide open and 1 is shut around a baseball, never more; a waiting one is at 0.35 to 0.55, as its movement has it. While the pitcher's hand is inside at the ball, the glove stays open for it. A ball that jumps out after 0.02 seconds leaves it half shut.

While a pitcher's hands are together, his bare hand is not placed by itself. A clip's `inGlove` track (`[t, share, metres]`) puts it where `handInGlove` (`motion/handInGlove.ts`) has found it a place in the leather, or that many metres back out the way it went in, over the open heel of the palm. `together(up)` in `clips/pitching.ts` gives both arms by the height of the glove, its opening toward him. So a new pose needs only a glove the other arm can reach into. `handInGlove.integration.test.ts` skins both and fails if an edge of the hand goes through leather.

## Native TV game materials

The WebGPU preview adapts Naftali's Three.js trial in commit `591228966`.
Both renderers use `ballpark/parkLights.ts` for direct light, shadow fitting,
sunset lamp banks and weather. Windows, glass, trees and city colors follow
relighting. WebGPU takes one environment probe at startup and updates its
intensity during play. WebGL 2 keeps its own evening probe blending,
fine ball shadows, turf blades and distant crowd pictures. The preview draws
spectators with geometry and omits the optional close-up neighbours.
The two paths share the pose clock, ball rotation, dust instances and projected
contact patches. The native path masks cast patches in shade and marks moving
props for camera blur. The plate uses the same dirt and brush state. WebGPU
keeps a textured net at impact where WebGL expands individual cords. Check actual play and replay before drawing conclusions about parity.

Both paths use `JERSEY_GIVE` to weight the front of the shirt from the original
mesh. Each adds the player's displacement after the bones turn. For a check,
turn a test skeleton 90 degrees and change the displacement by 20 mm sideways.
The middle of the weighted area should move 20 mm sideways in the player's
frame. The collar and back should stay put. Clear the displacement and check
that the shirt returns without rebuilding the material.

The [live trial](../broadcast/README.md) uses `createPark` in
`ballpark/index.ts`. The same builders place the mound, dugouts, scoreboard, stands,
fans and surroundings. Only the preview imports the native material factories. Each
renderer owns its own device resources. The trial interleaves the player's static color,
trim, rest coordinates and decals when each detail level is built. This leaves room for the rig, weights, morph targets and lettering on devices with eight vertex buffers.

The two paths still differ in facial and cloth shading, crowd clothing and hair, turf
wear, sky and lens effects. The native finish combines blur, local shade, glow and
sharpening in one screen pass. Low draws directly. The native probe uses a painted dome,
even when the visible sky uses a photograph. Treat these as comparison points.
Geometry and material tests alone cannot establish how the game looks on a device.

## Sliding and getting up

`field_slide` uses the bent-leg slide with a separate glove reach. The path can have two keys at the same time when a motion ends. The first anchors the outgoing pose at takeoff and the second places the next pose at the end of the skid. Turning the first key can swing the player metres away from the ball. Check the hips in world coordinates on both sides of the transition.

`ActorTrack.firstBaseTouch` marks the covering pitcher’s plant in seconds. The running stride aims at the bag during that journey only.

`MotionParams.form` shapes `pitch_windup` and `pitch_stretch` for one pitcher (`PitchingForm` in `src/motion/types.ts`). A sidearmer stands up straight as he throws and somebody over the top leans away from his arm, so `slot` mostly moves the trunk. The markers stay where they are, whatever the form.

`ActorTrack.forced` is a pitch that muscles and fingers threw, worked out offline ([throws](src/motion/throws/README.md)). `motion/forcedThrow.ts` puts body, arm, hand and ball where the forces had them, joins the windup and the finish to that, and mirrors it for a left-hander. No reach may lead the throwing hand meanwhile.

A `ReachConstraint` with `carries` and `leans` is a throw that doesn't stop at its target. `motion/carry.ts` swings the arm round the shoulder through its keys, at their speeds. The lean of the body is worked out once, for the release: hips that followed a hand as fast as a pitch would jerk. `turned` turns the hand round the ball. Without these fields a reach works as it always did. `timeline/ballTurn.ts` builds the spin of a pitch up over the last 8 milliseconds in the fingers.

`ActorTrack.kneeThrows` carries release times in seconds. The sampler lowers the hips, plants the opposite foot and moves the hands with the torso. This keeps the release in the throwing hand when a replay seeks to the middle of the throw.

## The lawn

`ballpark/groundShader.ts` paints the grass, and wherever the ground looks large in the picture `ballpark/turf.ts` lets real blades stand up from it, in one draw call for each of up to four levels (`LEVELS`). What counts is how many metres there are to a dot, not how far the camera is, so a long lens from a seat shows blades as well as a camera down on the grass. Each level is for ground that looks half as large as the one before, with blades that are wider, a little shorter and less light and dark, and more tufts for their size (`THICKER`). Blade by blade a level gives way to the next, and the last one to the painted ground at about 9 mm to a dot. The park is laid out in square cells for each level, and every cell always has the same tuft. `ballpark/turfView.ts` works out which rows of cells the picture shows, and the vertex shader finds the tuft from the number of the cell: turning or zooming never moves a blade, and there are no islands of blades in the paint. A view that runs far across the lawn leaves out every other row, or more, to stay within what the picture setting allows. `TURF_FLOOR` tells the blades where there is grass and in what color, one place at a time: change it together with `groundColor`. Blades take the color of what is painted under each of their points, so lines and logos stay clean. They reach a little over the dirt, lie the way the mower went, and make room for the ball that `ballShade.ts` keeps, not for others lying about. When it rolls fast (`ballRests`) they lie low round it, or they would stand sharply in front of it while the lawn streaks. Its shadow falls on them at any height, and players' soft shadows are drawn over them (`OVER_BLADES`). `LAWNS` says how many there are for each picture setting. Where the ball has just rolled or hopped, the blades lie down and both they and the paint under them show paler, and they stand up again in three seconds (`ballpark/trail.ts`; the trail follows from the play alone).

## The grounds crew

- `timeline/groundsCrew.ts` says in which breaks a park's crew comes out. It depends on the home team's id and nothing else, so a park keeps its routine from game to game.
- `field/groundCare.ts` has the lanes they drag and `GroundCare`, which is everything the dirt needs to know: how marked it is, how far each mat has come, how wet it is and how much of the chalk on the infield is laid: the foul lines and the runner's lane from a distance outward, and so many metres round each batter's box. `ballpark.tendGround(care)` hands it to the shader in `ballpark/groundShader.ts`. Darken wet dirt there and take the larger of two sources of water, so that rain and a hose don't add up.
- An actor with the role `crew_N` and an `equipment.tool` (`mat`, `hose`, `cart` or `stencil`) gets its gear from `renderer/scene/CrewGear.ts`, made in code. A mat follows the path of whoever pulls it (`draggedBehind` in `timeline/sampling.ts`), folded on the grass and spread on the dirt. A stencil goes round in front of whoever carries it before it is laid down, so that it never passes through them; its slot runs exactly where the shader draws the line (`BATTERS_BOX` and `boxOutline` in `field/groundCare.ts`). `timeline/boxChalk.ts` says how far round somebody has come.
- The plate umpire has the tool `brush`: while he plays `umpire_dust` it is in his right hand, where `timeline/plateBrush.ts` puts it, and at any other time it is in his ball bag.

## Dust and chalk

Both come from the play. `puffsBetween` (`renderer/scene/dust.ts`) finds who slides, where the ball hops and which steps land on a foul line; `surfaceAt` (`field/playingSurface.ts`) knows what the field is made of there. Change it together with `groundShader.ts`, which paints the field. `renderer/scene/dustView.ts` draws all of it in one call, or in none while the air is clear. Clouds between the camera and the ball thin out. A runner's push-offs and stops throw dirt too: these take their place from the planned steps (`stepsOf`, `timeline/sampling.ts`), not from the legs, which are slow to work out.

What stays behind is drawn by `renderer/scene/scuffView.ts`: a mark where each shoe came down (`marksUntil`, just where the legs put it), a dent at each hop, a faint line where the ball rolled, and crumbs that were thrown and lie where they fell. It all depends on nothing but the play, and the next play starts on smooth dirt.

The dirt itself is loose: `renderer/ballpark/crumbs.ts` scatters grains and small clods over it wherever the ground looks large enough to tell them apart, placed as the lawn's blades are.

## Tests

```bash
cd packages/scene3d
yarn typecheck
yarn test
```

Tests that need whole games are in the broadcast package, because the engine is there too: `packages/broadcast/src/regressions/` and beside the timeline. Run both after a change. They also cover much of the drawing code, so coverage here is lower than what is really tested. `scripts/broadcast/booth/shoot.mjs` draws pictures before and after a change.
