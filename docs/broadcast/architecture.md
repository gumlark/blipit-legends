# 3D Broadcast — Architecture

Classic and 3D present the same game. A fresh install starts with 3D and captions on supported devices. A stored Classic preference survives updates.

The [engine adapter](../../src/features/gameplay/engineAdapter/session.ts) opens compatible saves and supplies the recorded play events. [Architecture Reference](../architecture.md#3d-broadcast) covers how it plugs into the app.

## One direction of flow

```
Engine orders → recorded game facts → adapter ─► saves, stats, Manager Mode
                  └──► PlayEvent ─► PlayScript ─► BroadcastDirector clock
                                                   ├─ renderer (actors, ball, cameras)
                                                   ├─ booth and stadium audio
                                                   └─ presented State (scorebug, log, stats)
```

1. **`PlayEvent`** (`src/features/gameplay/context/playEvents.ts`) — the [event adapter](../../src/features/gameplay/engineAdapter/playEvents.ts) translates the recorded facts. Use recorded flight, bounces, touches and base calls where available. The timeline samples [player movements](../realism-body-rig.md) to show them. It cannot reroll a contact or infer the ruling from the animation.
2. **`PlayScript`** (`packages/broadcast/src/timeline/`) — a pure function of one event. It holds every actor's path and motions, the ball's flight, camera shots, sound cues and the moment the result may be revealed. It is built once and then only sampled, so pause, seek, skip and replay cannot drift.
3. **Director** (`packages/broadcast/src/director/`) — owns a queue of scripts and one clock. Autoplay asks it whether the last play has finished before throwing the next pitch. It plans the next script in a worker (`planner.ts`, `planPlays.worker.ts`) while everybody goes on idling in the last one, and starts it at the moment it was planned from. When the plan isn't there by then, they stand still for it. The same event and stage give the same script on either side, so the page plans the play itself whenever the worker isn't ready, fails, takes over 0.9 s, or nobody sees the picture. After two such waits in a row it plans all of them. Only devices that say they have two cores or under 3 GB of memory have no worker (`roomForWorker.ts`). Phones and tablets that don't tell, such as every iPhone, have it like the others.
4. **Presented state** — the scoreboard, log and stats read `event.before` until the script's reveal time and `event.after` from then on. Saves and manager decisions always use the authoritative state.

## Module map

| Path                                 | Role                                                                                                      |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------- |
| `packages/scene3d/src/field`         | Regulation geometry in metres; no rendering                                                               |
| `packages/broadcast/src/timeline`    | Play scripts and pacing                                                                                   |
| `packages/broadcast/src/director`    | The clock and queue of plays, and which plays get a replay                                                |
| `packages/broadcast/src/closePitch`  | Which pitches the announcers find close, and their replay with the strike zone                            |
| `packages/scene3d/src/motion`        | Goal-space poses, motions and the inverse-kinematics solver                                               |
| `packages/scene3d/src/renderer`      | three.js scene; lazy-loaded, never fetched by Classic games. The team editor uses it too, for its players |
| `packages/scene3d/src/renderer/seat` | Watching from the stands: seats, where a fan looks, live picture for the big screen                       |
| `packages/scene3d/src/renderer/eyes` | Watching as a player or umpire: whose eyes, where they look, how the view follows                         |
| `packages/scene3d/src/bigscreen`     | Shows for the big screen, drawn as pure functions of time                                                 |
| `packages/broadcast/src/audio`       | Mixer, crowd, effects, organ; 3D only so far                                                              |
| `packages/broadcast/src/booth`       | Two-person commentary writing, recorded lines and speech engines                                          |
| `packages/broadcast/src/voices`      | The optional studio voice download, and changing voices mid-game                                          |
| `packages/broadcast/src/components`  | Scorebug, broadcast graphics, Manager Mode dock, view switcher, settings                                  |
| `packages/broadcast/src/hooks`       | Tie the scene, sound and automatic replays to React                                                       |
| `packages/broadcast/src/floating`    | Picture-in-Picture                                                                                        |
| `packages/broadcast/src/offline`     | Downloading 3D and keeping it on the device                                                               |
| `packages/broadcast/src/analytics`   | Usage reports; see [analytics.md](analytics.md)                                                           |
| `packages/broadcast/src/regressions` | One test per reported bug; see [regressions.md](regressions.md)                                           |

`field`, `timeline` and `motion` must stay free of three.js and React so they can be tested as plain functions.

## Decisions

### Renderer: three.js on WebGL 2

| Option            | Verdict                                                                                                       |
| ----------------- | ------------------------------------------------------------------------------------------------------------- |
| three.js          | **Chosen.** Mature skinning, instancing and PBR; tree-shakes into one lazy chunk; WebGL 2 reaches all targets |
| React Three Fiber | Adds a second reconciler for a scene that is driven by one sampled clock, not by React state                  |
| Babylon.js        | Comparable fidelity, larger baseline download                                                                 |
| WebGPU only       | Would exclude current users; can be revisited behind the same renderer boundary                               |

### Characters: MakeHuman base mesh through a scripted pipeline

The faces, hands and cloth players wear now come from Microsoft Rocketbox avatars (MIT), fitted to this skeleton. The original decision was:

MakeHuman's base mesh, body targets, game rig and weights are CC0 and scriptable, so every asset can be regenerated from pinned inputs. Uniforms and equipment are original geometry. See [assets.md](assets.md).

### Motion: goal-space poses with inverse kinematics

Hands, feet and the ball have to meet at exact places and times that vary with every play. Motions therefore describe goals (pelvis, chest, wrists, ankles) and a solver produces joint rotations. A planted foot is a fixed world point, so it cannot skate, and a catch is a constraint, so the glove is where the ball is. Recorded motion can later supply the goals without changing the contract.
