import { Group, type Material, Mesh, OrthographicCamera, type Texture } from "three";

import { createFineShadow } from "../ballShade";
import { createContactLayer } from "../scene/contactShadows";
import type { Ballpark, CreateBallpark, ParkWeather, QualityLevel, ShelfGlove } from "../types";
import { buildBowl } from "./bowl";
import { createCrowd } from "./crowd";
import { type CrowdLibrary, loadCrowd, loadNeighbours } from "./crowd/library";
import { designFor } from "./design";
import { createDetailTexture } from "./detailTexture";
import { buildDugouts } from "./dugouts";
import { EVENING, eveningAt } from "./evening";
import { createFences } from "./fences";
import { loadFieldLogos } from "./fieldLogos";
import { createFlags } from "./flags";
import { createGround } from "./ground";
import { createLighting, type Lighting } from "./lighting";
import { createGlass, createSurfaces } from "./materials";
import { MeshBuilder } from "./meshBuilder";
import { loadPhotos, type Photos } from "./photos";
import { createScoreboard } from "./scoreboard";
import { createSeats } from "./seats";
import { createSignSheet } from "./signs";
import { type Atmosphere, ATMOSPHERES, createSky } from "./sky";
import { createSurroundings, type SurroundingMaterials } from "./surroundings";
import { LAWNS } from "./turf";
import { weathered } from "./weather";

const DETAIL_SIZE: Record<QualityLevel, number> = { low: 256, medium: 512, high: 512, ultra: 1024 };

const sameWeather = (a: ParkWeather | null, b: ParkWeather | null): boolean =>
  a?.temperatureF === b?.temperatureF &&
  a?.windMph === b?.windMph &&
  a?.windTowardDeg === b?.windTowardDeg &&
  a?.wetness === b?.wetness;

/** Sees every section at once, from far enough off to use the lightest seats and fans. */
const OVERHEAD = new OrthographicCamera(-250, 250, 250, -250, 1, 900);
OVERHEAD.position.set(0, 450, -40);
OVERHEAD.lookAt(0, 0, -40);

type Supported = Parameters<CreateBallpark>[0];
type Options =
  | Supported
  | (Omit<Supported, "renderer"> & {
      drawing: {
        lights: (sky: Texture | null, detail: Texture) => Lighting;
        ground: NonNullable<Parameters<typeof createGround>[5]>;
        plate: NonNullable<Parameters<typeof createGround>[6]>;
        flags: NonNullable<Parameters<typeof createFlags>[3]>;
        seat: () => NonNullable<Parameters<typeof createSeats>[3]>;
        spectator: NonNullable<Parameters<typeof createCrowd>[0]["material"]>;
        flatSpectator: NonNullable<Parameters<typeof createCrowd>[0]["flatMaterial"]>;
        contact: () => Material;
        stadium: SurroundingMaterials & {
          surface: NonNullable<Parameters<typeof createSurfaces>[2]>;
          glass: (lit: { value: number }) => Material;
        };
      };
    });

export const createBallpark: CreateBallpark = (options) => createPark(options);

export async function createPark(options: Options): Promise<Ballpark> {
  const { baseUrl, quality } = options;
  const sharp =
    quality === "low"
      ? 2
      : "drawing" in options
        ? 8
        : Math.min(16, options.renderer.capabilities.getMaxAnisotropy());
  const [library, photos, logos] = await Promise.all([
    loadCrowd(baseUrl, sharp),
    loadPhotos(baseUrl, sharp, options.timeOfDay),
    loadFieldLogos(options.teams[1], { quality, anisotropy: sharp, draw: options.drawFieldLogo }),
  ]);
  const undo: (() => void)[] = [];
  const dispose = (): void => {
    while (undo.length) undo.pop()!();
  };
  options.signal?.throwIfAborted();
  options.onProgress?.(0);
  try {
    return await assemble(options, { library, photos, logos }, sharp, undo, dispose);
  } catch (error) {
    // Half a park would leak GPU memory and leave the scene lit for a stadium that is not there.
    dispose();
    throw error;
  }
}

const assemble = async (
  options: Options,
  { library, photos, logos }: { library: CrowdLibrary; photos: Photos; logos: Texture },
  anisotropy: number,
  undo: (() => void)[],
  dispose: () => void,
): Promise<Ballpark> => {
  /** Remembers how to undo each piece as soon as it exists. */
  const own = <T extends { dispose(): void }>(part: T): T => {
    undo.push(() => part.dispose());
    return part;
  };
  own(library);
  own(photos);
  own(logos);
  const { scene, quality, timeOfDay, teams, identity } = options;
  let weather: ParkWeather | null = options.weather ?? null;
  const atmosphere = weathered(ATMOSPHERES[timeOfDay], weather);
  const drawing = "drawing" in options ? options.drawing : undefined;
  const design = designFor(identity, teams[1]);
  const detail = own(createDetailTexture(DETAIL_SIZE[quality]));
  detail.anisotropy = anisotropy;

  const root = new Group();
  root.name = "ballpark";
  const darkens = timeOfDay === "sunset";
  let lighting: Lighting;
  let lightSky: ((a: Atmosphere) => void) | undefined;
  if ("drawing" in options) lighting = own(options.drawing.lights(photos.sky, detail));
  else {
    const { mesh: sky, light } = createSky(detail, atmosphere, photos.sky);
    lightSky = light;
    own(sky.geometry);
    own(sky.material as Material);
    root.add(sky);
    lighting = own(createLighting(scene, options.renderer, quality, atmosphere, sky, darkens));
  }
  const ground = own(
    createGround(
      detail,
      { ...photos, logos },
      design,
      quality !== "low",
      drawing ? null : LAWNS[quality],
      drawing?.ground,
      drawing?.plate,
    ),
  );
  const sheet = createSignSheet(design, quality !== "low");
  own(sheet.texture);

  const builders = {
    masonry: new MeshBuilder(),
    painted: new MeshBuilder(),
    metal: new MeshBuilder(),
    glow: new MeshBuilder(),
  };
  buildBowl(builders, design);
  // The low tier skips the heavy stands in the shadow map. Separate out
  // the dugout ceilings and walls so the equipment under them still sits in shade.
  const shelter = quality === "low" ? new MeshBuilder() : builders.masonry;
  const gloves: ShelfGlove[] = [];
  buildDugouts(teams, { ...builders, masonry: shelter, gloves }, design);
  const fences = own(
    createFences(design, sheet, builders.painted, builders.metal, drawing ? "sheet" : "threads"),
  );
  const neighbours = () => loadNeighbours(options.baseUrl, anisotropy);
  const crowd = own(
    createCrowd({
      drawLogo: options.drawFieldLogo,
      library,
      quality,
      teams,
      identity,
      attendance: options.attendance,
      neighbours: drawing ? undefined : neighbours,
      material: drawing?.spectator,
      flatMaterial: drawing?.flatSpectator,
      light: atmosphere.stands,
    }),
  );
  const board = own(
    createScoreboard({
      design,
      teams,
      builders,
      brightness: timeOfDay === "day" ? 1.1 : 0.95,
      small: quality === "low" || quality === "medium",
    }),
  );
  const around = own(
    createSurroundings(
      design,
      atmosphere,
      detail,
      photos,
      builders,
      quality === "low" ? 0.55 : 1,
      drawing?.stadium,
    ),
  );

  const flags = own(createFlags(design, teams[1], builders.metal, drawing?.flags));

  const surfaces = createSurfaces(detail, photos.concrete, drawing?.stadium.surface);
  Object.values(surfaces).forEach(own);
  const rooms = { value: 0 };
  const glow = own((drawing?.stadium.glass ?? createGlass)(rooms));
  const structures = (["masonry", "painted", "metal"] as const).map((kind) => {
    const mesh = new Mesh(own(builders[kind].build()), surfaces[kind]);
    mesh.receiveShadow = true;
    mesh.castShadow = quality !== "low";
    return mesh;
  });
  if (shelter !== builders.masonry) {
    const roof = new Mesh(own(shelter.build()), surfaces.masonry);
    roof.castShadow = roof.receiveShadow = true;
    structures.push(roof);
  }
  const windows = new Mesh(own(builders.glow.build()), glow);
  const seats = own(createSeats(design, quality, atmosphere.stands, drawing?.seat()));

  const contacts = own(createContactLayer(scene, lighting, drawing?.contact()));
  if (!drawing) own(createFineShadow(scene, lighting, quality === "low" ? 256 : 512));
  root.add(
    lighting.group,
    ground.group,
    fences.group,
    board.group,
    around.group,
    flags.mesh,
    contacts.mesh,
  );
  root.add(...structures, windows, seats.group, crowd.group);
  scene.add(root);
  undo.push(() => scene.remove(root));
  crowd.update(0, OVERHEAD);
  seats.update(OVERHEAD);
  const light = (now: Atmosphere): void => {
    lightSky?.(now);
    lighting.light(now);
    around.light(now);
    seats.setLight(now.stands);
    crowd.setLight(now.stands);
    rooms.value = 0.1 + now.floodlights * 1.1;
  };
  light(atmosphere);
  ground.soak(weather?.wetness ?? 0);
  const times = darkens ? EVENING : [ATMOSPHERES[timeOfDay]];
  await lighting.settle(
    root,
    times.map((time) => weathered(time, weather)),
    light,
    options,
  );
  flags.setWind(weather);

  let evening = 0;
  const relight = (): void => {
    if (!darkens) return light(weathered(ATMOSPHERES[timeOfDay], weather));
    const { atmosphere: now, from, share } = eveningAt(evening);
    light(weathered(now, weather));
    lighting.surround(from, share);
  };
  const setPlayed = (played: number): void => {
    if (!darkens || played === evening) return;
    evening = played;
    relight();
  };
  const setWeather = (next: ParkWeather | null): void => {
    if (sameWeather(next, weather)) return;
    weather = next;
    relight();
    flags.setWind(next);
    ground.soak(next?.wetness ?? 0);
  };

  let still = false;
  const park: Ballpark = {
    stockDugouts(library) {
      if (!gloves.length || !library.shelfGloves) return;
      const mesh = library.shelfGloves(gloves);
      if (!mesh) return;
      own(mesh.geometry);
      own(mesh.material);
      root.add(mesh);
      gloves.length = 0;
    },
    update: (time, _dt, camera) => {
      camera.updateMatrixWorld();
      lighting.update(camera);
      around.update(camera);
      seats.update(camera);
      crowd.update(time, camera);
      board.update(time, still, camera);
      flags.update(time, still);
    },
    react: crowd.react,
    keepTime: (music) => {
      crowd.keepTime(music);
      board.keepTime(music);
    },
    setScoreboard: board.show,
    hearScreen: board.hear,
    watchBall: (at, soon) => {
      crowd.setFocus(at);
      crowd.expect(soon);
    },
    setPortrait: board.setPortrait,
    setLivePicture: board.setLivePicture,
    openGate: fences.openGate,
    pushNet: fences.pushNet,
    usePhysics: fences.usePhysics,
    turnSign: fences.turnSign,
    tendGround: ground.tend,
    wearGround: ground.wear,
    dirtyPlate: ground.plate,
    setPlayed,
    setWeather,
    get night() {
      return lighting.night;
    },
    wantsLivePicture: board.wantsLivePicture,
    film: (time, camera) => {
      camera.updateMatrixWorld();
      const back = [seats.film(camera), crowd.film(time, camera)];
      around.update(camera);
      around.setTrees(quality === "high" || quality === "ultra");
      return () => {
        around.setTrees(true);
        back.forEach((restore) => restore());
      };
    },
    keepClear: crowd.keepClear,
    setReducedMotion: (reduced) => {
      still = reduced;
      crowd.setReducedMotion(reduced);
    },
    dispose,
  };
  return park;
};
