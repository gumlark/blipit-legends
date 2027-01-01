import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { chunkBudget } from "../../scripts/broadcast/buildAssets";
import {
  chunkFileName,
  MAX_RAPIER_BYTES,
  precacheWithPhysics,
  startupModules,
} from "../../scripts/broadcast/chunkFileName";

describe("production chunk budgets", () => {
  it("keeps the default for new code, including new optional chunks", () => {
    expect(chunkBudget("assets/startGame-123.js")).toBe(500_000);
    expect(chunkBudget("assets/broadcast/new-123.js")).toBe(500_000);
    expect(chunkBudget("assets/rapier-123.js")).toBe(500_000);
    expect(chunkBudget("assets/physics/rapier-8J2_XA-W.js")).toBe(MAX_RAPIER_BYTES);
    expect(chunkBudget("assets/broadcast/characters-123.js")).toBeLessThan(1_000_000);
    expect(chunkBudget("assets/broadcast/characters-123.js")).toBeGreaterThan(919_890);
  });
});

describe("broadcast chunk names", () => {
  const renderer = join(
    "/",
    "project",
    "packages",
    "scene3d",
    "src",
    "renderer",
    "scene",
    "index.ts",
  );

  it("precaches the Classic writer even when it shares a 3D utility", () => {
    expect(
      chunkFileName({
        moduleIds: [
          "C:\\project\\packages\\broadcast\\src\\booth\\writer\\index.ts",
          "C:\\project\\packages\\scene3d\\src\\renderer\\ballpark\\variety.ts",
        ],
        facadeModuleId: null,
      }),
    ).toBe("assets/[name]-[hash].js");
  });

  it("precaches the delayed game entry even if it includes a renderer utility", () => {
    expect(
      chunkFileName({
        moduleIds: ["/project/src/startGame.tsx", renderer],
        facadeModuleId: "/project/src/startGame.tsx",
      }),
    ).toBe("assets/[name]-[hash].js");
  });

  it("keeps Rapier and the shared physics adapter with the game, even alongside a renderer utility", () => {
    const name = (module: string) =>
      chunkFileName({ moduleIds: [renderer, module], facadeModuleId: null });
    expect(name("C:\\project\\node_modules\\@dimforge\\rapier3d-compat\\dist\\rapier.mjs")).toBe(
      "assets/physics/rapier-[hash].js",
    );
    expect(name("/project/node_modules/@gumlark/blipit-physics/index.js")).toBe(
      "assets/[name]-[hash].js",
    );
  });

  it("keeps static startup dependencies in Classic across chunk layouts", () => {
    const entry = "C:\\project\\src\\startGame.tsx";
    const router = "/project/src/router.tsx";
    const voices = join(
      "/",
      "project",
      "packages",
      "broadcast",
      "src",
      "voices",
      "studioVoices.ts",
    );
    const people = join(
      "/",
      "project",
      "packages",
      "scene3d",
      "src",
      "renderer",
      "characters",
      "people.json",
    );
    const writer = join(
      "/",
      "project",
      "packages",
      "broadcast",
      "src",
      "booth",
      "writer",
      "index.ts",
    );
    const variety = join(
      "/",
      "project",
      "packages",
      "scene3d",
      "src",
      "renderer",
      "ballpark",
      "variety.ts",
    );
    const modules = new Map([
      [entry, { importedIds: [router], dynamicallyImportedIds: [renderer] }],
      [writer, { importedIds: [variety], dynamicallyImportedIds: [] }],
      [router, { importedIds: [voices], dynamicallyImportedIds: [] }],
      [voices, { importedIds: [people], dynamicallyImportedIds: [] }],
      [people, { importedIds: [router], dynamicallyImportedIds: [] }],
      [renderer, { importedIds: [people], dynamicallyImportedIds: [] }],
    ]);
    const startup = startupModules(modules.keys(), (id) => modules.get(id) ?? null);
    expect(startup).toEqual(new Set([entry, router, voices, people, writer, variety]));
    const name = (ids: string[]) =>
      chunkFileName({ moduleIds: ids, facadeModuleId: null }, startup);
    expect(name([variety])).toBe("assets/[name]-[hash].js");
    expect(name([renderer, voices])).toBe("assets/[name]-[hash].js");
    expect(name([people, renderer])).toBe("assets/[name]-[hash].js");
    const optional = "assets/broadcast/[name]-[hash].js";
    expect(name([renderer])).toBe(optional);
    expect(name([people, "/project/node_modules/three/build/three.module.js"])).toBe(optional);
    expect(name([voices, "/project/node_modules/@dimforge/rapier3d-compat/index.js"])).toBe(
      "assets/physics/rapier-[hash].js",
    );
  });

  it("keeps the shared stage, field clock and contact samples offline without the TV scene", () => {
    const stage = join(
      "/",
      "project",
      "packages",
      "broadcast",
      "src",
      "components",
      "BroadcastStage",
      "index.tsx",
    );
    const live = "C:\\project\\src\\features\\gameplay\\components\\Ball\\LiveField.tsx";
    const project = "/project/src/features/gameplay/components/Ball/project.ts";
    const scene = join("/", "project", "packages", "scene3d", "src");
    const contact = join(scene, "timeline", "contact.ts");
    const thrownPitch = join(scene, "renderer", "zone", "thrownPitch.ts");
    const modules = new Map([
      [stage, { importedIds: [live], dynamicallyImportedIds: [renderer] }],
      [live, { importedIds: [project], dynamicallyImportedIds: [] }],
      [project, { importedIds: [contact], dynamicallyImportedIds: [] }],
      [contact, { importedIds: [thrownPitch], dynamicallyImportedIds: [] }],
      [renderer, { importedIds: [contact], dynamicallyImportedIds: [] }],
    ]);
    const required = startupModules(modules.keys(), (id) => modules.get(id) ?? null);
    expect(required).toEqual(new Set([stage, live, project, contact, thrownPitch]));
    const name = (...moduleIds: string[]) =>
      chunkFileName({ moduleIds, facadeModuleId: null }, required);
    expect(name(stage)).toBe("assets/[name]-[hash].js");
    expect(name(contact, thrownPitch)).toBe("assets/[name]-[hash].js");
    expect(name(renderer)).toBe("assets/broadcast/[name]-[hash].js");
    expect(name(contact, "/project/node_modules/three/build/three.module.js")).toBe(
      "assets/broadcast/[name]-[hash].js",
    );
  });

  it("keeps the shared score contrast and download message offline when grouped together", () => {
    const game = "/project/src/features/gameplay/components/Game/GameInner.tsx";
    const broadcast = join("/", "project", "packages", "broadcast", "src");
    const gate = join(broadcast, "components", "BroadcastGate", "index.tsx");
    const message = join(broadcast, "downloadProblem.ts");
    const ink = join("/", "project", "packages", "scene3d", "src", "renderer", "ink.ts");
    const modules = new Map([
      [game, { importedIds: [gate, ink] }],
      [gate, { importedIds: [message], dynamicallyImportedIds: [renderer] }],
      [renderer, { importedIds: [ink] }],
    ]);
    const required = startupModules(modules.keys(), (id) => modules.get(id) ?? null);
    expect(required).toEqual(new Set([game, gate, ink, message]));
    expect(chunkFileName({ moduleIds: [message, ink], facadeModuleId: null }, required)).toBe(
      "assets/[name]-[hash].js",
    );
    expect(chunkFileName({ moduleIds: [renderer], facadeModuleId: null }, required)).toBe(
      "assets/broadcast/[name]-[hash].js",
    );
  });

  it("keeps a 3D-only chunk out of the initial precache", () => {
    expect(
      chunkFileName({
        moduleIds: [renderer],
        facadeModuleId: null,
      }),
    ).toBe("assets/broadcast/[name]-[hash].js");
  });
});

describe("the offline game", () => {
  const rapier = { url: "assets/physics/rapier-8J2_XA-W.js", size: 4_340_292 };
  const game = { url: "assets/index-4aeP.js", size: 900_000 };
  const read = (url: string) => new TextEncoder().encode(url);
  it("binds the required engine to its built contents", () => {
    const { manifest } = precacheWithPhysics([game, rapier], read);
    expect(manifest[0]).toEqual(game);
    expect(manifest[1]).toMatchObject({ ...rapier, integrity: expect.stringMatching(/^sha384-/) });
    const changed = precacheWithPhysics([rapier], () => read("changed module"));
    expect(changed.manifest[0]).not.toEqual(manifest[1]);
  });

  it("fails the build if the required module is missing or only in optional TV", () => {
    expect(() => precacheWithPhysics([game], read)).toThrow(/Rapier/);
    expect(() =>
      precacheWithPhysics([{ ...rapier, url: "assets/broadcast/rapier-xyz.js" }], read),
    ).toThrow(/Rapier/);
  });

  it("allows the larger inline WASM module alone, with a fixed upper bound", () => {
    expect(() => precacheWithPhysics([rapier, { ...game, size: 2_097_153 }], read)).toThrow(
      /Too large/,
    );
    expect(() => precacheWithPhysics([{ ...rapier, size: MAX_RAPIER_BYTES + 1 }], read)).toThrow(
      /Too large/,
    );
  });
});
