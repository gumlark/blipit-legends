/**
 * Fails a unit test that loads Three.js or Rapier. Loading 3D and drawing it belong in the browser
 * tests, and measuring real models or physics in an integration test: docs/testing.md.
 *
 * `scripts/unit-tests-with-3d.json` lists the older files that still load them. It may only get
 * shorter, so a file on it that no longer loads them fails too, until its name is taken off.
 */
import { afterAll, expect, vi } from "vitest";

import older from "../../scripts/unit-tests-with-3d.json";

const file = expect.getState().testPath?.replaceAll("\\", "/") ?? "";
const isIntegration = /\.integration\.test\.tsx?$/.test(file);
const isOlder = older.some((name) => file.endsWith(`/${name}`));

if (!isIntegration) {
  const loaded = new Set<string>();
  const refuse = (what: string): never => {
    throw new Error(
      `This unit test loads ${what}. Mock the module that brings it in (the stack below shows the ` +
        "way), or name the file *.integration.test.ts if it needs the real thing: docs/testing.md.",
    );
  };
  const note = (what: string) => {
    loaded.add(what);
    if (!isOlder) refuse(what);
  };

  // Three.js leaves its version here as it loads.
  let version: unknown;
  Object.defineProperty(globalThis, "__THREE__", {
    configurable: true,
    get: () => version,
    set: (value) => {
      version = value;
      note("Three.js");
    },
  });
  vi.doMock("@dimforge/rapier3d-compat", async (importActual) => {
    note("Rapier");
    return importActual<object>();
  });

  // A page that loads a part of itself catches the error above, so it is looked at again here.
  afterAll(() => {
    if (!isOlder) loaded.forEach(refuse);
    else if (loaded.size === 0) {
      throw new Error(
        "This file no longer loads Three.js or Rapier. Take it off scripts/unit-tests-with-3d.json.",
      );
    }
  });
}
