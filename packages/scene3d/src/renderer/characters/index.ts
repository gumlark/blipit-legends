import { PicturePhysics } from "../../physics/picturePhysics";
import { windAlong } from "../ballpark/wind";
import type { Character, LoadCharacterLibrary } from "../types";
import { disposeAssets, loadCharacterAssets } from "./assets";
import { Casting, type Look, VETERAN_FACES } from "./casting";
import { type CharacterMaterials, createCharacter } from "./character";
import { Barber } from "./features/growing";
import { disposeHair } from "./features/hairMaterial";
import { PaintedFaces } from "./features/paintedFaces";
import { createIdentity } from "./identity";
import { looseGear } from "./looseGear";
import people from "./people.json";
import { shelfGloves } from "./shelfGloves";
import { disposePores } from "./skinMaterial";
import { TeamMarks } from "./teamMarks";

/** A face somebody else has borrowed too counts as this much further off in tone. */
const LENT_ALREADY = 0.15;
const toneOf = (name: string): number => people.find((p) => p.face === name)!.tone[0];

/** Fetches the models once and builds any number of players, coaches and umpires from them. */
export const loadCharacterLibrary = async (
  { rosters, ...options }: Parameters<LoadCharacterLibrary>[0],
  materials?: CharacterMaterials & {
    /** Gloves in the dugout blur with the stands when the camera pans. */
    shelfKit?: CharacterMaterials["kit"];
  },
): ReturnType<LoadCharacterLibrary> => {
  const casting = new Casting(rosters);
  const facesOf = (ids: readonly string[]) =>
    ids.map((id) => casting.lookOf({ id, kind: "player" }).face);
  const first = rosters
    ? [...facesOf(rosters.flatMap((r) => r.playing)), ...VETERAN_FACES]
    : options.faces;
  const assets = await loadCharacterAssets({ ...options, faces: first });
  /** Who is there, and whose face they wear. */
  const cast = new Map<Character, string>();
  const painted = new PaintedFaces({
    color: assets.textures.baldSkin,
    normal: assets.textures.baldNormal,
  });
  const barber = new Barber();
  const physics = new PicturePhysics();
  const teamMarks = new TeamMarks(options);
  let open = true;

  const fetchLater = (faces: readonly string[]) =>
    assets
      .fetchFaces(faces)
      // Left while they were on their way: nobody will ever wear them.
      .then(() => open || disposeAssets(assets))
      .catch(() => {});
  if (rosters) void fetchLater(facesOf(rosters.flatMap((r) => r.everyone)));

  /** How often each face has been lent out. */
  const lent = new Map<string, number>();
  /** Someone who comes in before their own face has arrived borrows the closest one there is. */
  const borrow = (look: Look): Look => {
    const veteran = VETERAN_FACES.includes(look.face);
    const arrived = [...assets.faces.keys()];
    const alike = arrived.filter((name) => VETERAN_FACES.includes(name) === veteran);
    const wanted = toneOf(look.face) * look.tint;
    const poor = (name: string) =>
      Math.abs(toneOf(name) - wanted) + LENT_ALREADY * (lent.get(name) ?? 0);
    const face = (alike.length ? alike : arrived).reduce((a, b) => (poor(b) < poor(a) ? b : a));
    lent.set(face, (lent.get(face) ?? 0) + 1);
    return { ...look, face, tint: 1 };
  };

  const shelf = materials && { ...materials, kit: materials.shelfKit ?? materials.kit };
  return {
    shelfGloves: (places) => shelfGloves(assets, options.quality, places, shelf),
    looseGear: (look, worn) => looseGear(assets, options.quality, { look, ...worn }, materials),
    create: (spec) => {
      const known = casting.lookOf(spec);
      const look = spec.features ? { ...known, features: spec.features } : known;
      const own = assets.faces.has(look.face);
      if (!own && !spec.passing) void fetchLater([look.face]);
      const identity = createIdentity(spec, own ? look : borrow(look));
      const character = createCharacter(
        assets,
        {
          spec,
          identity,
          team: teamMarks.of(spec.kind === "crew" ? null : spec.look),
          painted,
          barber,
          physics,
        },
        options.quality,
        materials,
      );
      if (!own) character.outdated = () => assets.faces.has(look.face);
      cast.set(character, identity.face);
      const { dispose } = character;
      character.dispose = () => {
        cast.delete(character);
        dispose();
      };
      return character;
    },
    tend: (milliseconds) => barber.tend(milliseconds),
    usePhysics: (rapier) => {
      if (open) physics.use(rapier);
    },
    setWind: (weather) =>
      physics.setWind(weather?.windMph ?? 0, windAlong(weather?.windTowardDeg ?? 0)),
    moveHair: (time) => physics.move(time),
    welcome: async (people) => {
      for (const { id, look } of people) if (look) casting.remember(id, look);
      await assets.fetchFaces(facesOf(people.map(({ id }) => id)));
      // Left while they were on their way: nobody will ever wear them.
      if (!open) disposeAssets(assets);
    },
    logosDrawn: () => teamMarks.drawn(),
    rest: () => {
      const worn = new Set(cast.values());
      // A texture that is needed again is sent to the graphics card again.
      for (const [name, { color, normal }] of assets.faces)
        if (!worn.has(name)) for (const map of [color, normal]) map.dispose();
    },
    dispose: () => {
      open = false;
      for (const character of [...cast.keys()]) character.dispose();
      physics.dispose();
      teamMarks.dispose();
      painted.dispose();
      disposeHair();
      disposeAssets(assets);
      disposePores();
    },
  };
};
