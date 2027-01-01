// Run with the directory where the code and three baseball tarballs were installed.
// A new output folder is required. Never write into the game's bundled recordings.
import assert from "node:assert/strict";
import { mkdir, readdir, readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { basename, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const [consumer, output, mode] = process.argv.slice(2);
assert(consumer && output, "Give the test installation and a new output folder");
const from = fileURLToPath(new URL("../../../public/broadcast/booth/", import.meta.url));
const installed = createRequire(resolve(consumer, "package.json"));
const game = await import("../../../packages/league/src/teams/nameConstants.ts");
const names = await import(pathToFileURL(installed.resolve("@gumlark/blipit-voices/names")).href);
assert.deepEqual(names.FIRST_NAMES, game.FIRST_NAMES);
assert.deepEqual(names.LAST_NAMES, game.RECORDED_LAST_NAMES);
assert.deepEqual(names.MORE_LAST_NAMES, game.NEWER_LAST_NAMES);
const { copyVoices } = await import(
  pathToFileURL(installed.resolve("@gumlark/blipit-voices/build")).href
);
const packs = ["", "-names", "-extra"].map((suffix) =>
  resolve(consumer, "node_modules/@gumlark/blipit-voices-baseball" + suffix),
);
const json = async (folder, file) => JSON.parse(await readFile(join(folder, file), "utf8"));
// Only changed packs need a new version. Check their contents together below.
assert(mode === undefined || mode === "--published");
const pins = (await json(fileURLToPath(new URL("../../../", import.meta.url)), "package.json"))
  .devDependencies;
if (mode === "--published") {
  const player = await json(
    resolve(consumer, "node_modules/@gumlark/blipit-voices"),
    "package.json",
  );
  assert.equal(player.name, "@gumlark/blipit-voices");
  assert.equal(player.version, pins[player.name]);
}
for (const pack of packs) {
  const pkg = await json(pack, "package.json");
  assert.equal(pkg.name, "@gumlark/" + basename(pack));
  if (mode === "--published") {
    assert.equal(pkg.private, undefined, pkg.name);
    assert.equal(pkg.version, pins[pkg.name], pkg.name);
  } else assert.equal(pkg.private, true, pkg.name + " must stay unpublished during the rehearsal");
  assert.equal(pkg.license, "GPL-3.0-only", pkg.name);
  assert.match(await readFile(join(pack, "LICENSE"), "utf8"), /GNU GENERAL PUBLIC LICENSE/);
}
await mkdir(output);
const { copied } = await copyVoices({ packs, to: output });
const original = await json(from, "manifest.json");
const merged = await json(output, "manifest.json");
assert.deepEqual(
  { ...merged, names: merged.names.sort() },
  { ...original, format: 1, names: original.names.sort() },
);
const starter = await json(output, "starter.json");
assert.deepEqual(starter, await json(from, "starter.json"));
const common = new Set(Object.values(starter.clips).flatMap(Object.values));
const extras = new Set(Object.values(merged.alternates).flatMap(Object.values).flat());
const files = (await readdir(from)).filter((file) => file.endsWith(".mp3"));
assert.equal(copied, files.length);
let starterBytes = (await readFile(join(output, "starter.json"))).length;
let originalBytes = starterBytes + (await readFile(join(output, "manifest.json"))).length;
let alternateBytes = 0;
for (const file of files) {
  const bytes = await readFile(join(output, file));
  assert(bytes.equals(await readFile(join(from, file))), file);
  const stem = file.slice(0, -4);
  if (common.has(stem)) starterBytes += bytes.length;
  if (extras.has(stem)) alternateBytes += bytes.length;
  else originalBytes += bytes.length;
}
process.stdout.write(
  JSON.stringify({ copied, starterBytes, originalBytes, alternateBytes }) + "\n",
);
assert(starterBytes < 5_000_000);
assert(originalBytes < 45_000_000);
assert(alternateBytes < 36_000_000);
