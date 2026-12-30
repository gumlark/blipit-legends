/** Builds Rapier 0.21.0 with two changes for the ball. See README.md. */
import { build } from "esbuild";
import { execFileSync } from "node:child_process";
import { log } from "node:console";
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { writeNotices } from "./notices.mjs";

/** The commit that @dimforge/rapier3d-deterministic-compat 0.21.0 was published from. */
const COMMIT = "b716d375efc0201003f0cd9ef7168eee0b62c177";
const BINARYEN = "134.0.0";

const here = dirname(fileURLToPath(import.meta.url));
const work = join(here, "../../../.cache/rapier-build");
const source = join(work, "rapier");
const js = join(source, "bindings/typescript");
const out = join(here, "../../../vendor/rapier");
const run = (command, args, cwd = source) => execFileSync(command, args, { cwd, stdio: "inherit" });

rmSync(source, { recursive: true, force: true });
mkdirSync(source, { recursive: true });

log("1. Source");
run("git", ["init", "--quiet"]);
run("git", ["fetch", "--quiet", "--depth", "1", "https://github.com/dimforge/rapier", COMMIT]);
run("git", ["checkout", "--quiet", "FETCH_HEAD"]);
for (const patch of ["fast-rotation.patch", "round-ball.patch"])
  run("git", ["apply", join(here, patch)]);
/** What the license asks us to tell. */
const CHANGED =
  "added RigidBody.setAllowFastRotation; rolling balls no longer sink into the ground (https://github.com/dimforge/rapier/pull/1071 by Paul Robello)";
const license = readFileSync(join(source, "LICENSE"), "utf8");

log("2. Rust to WebAssembly");
run(
  "cargo",
  ["run", "--quiet", "-p", "prepare_builds", "--", "-d", "dim3", "-f", "deterministic"],
  js,
);
const lock = join(here, "Cargo.lock");
if (existsSync(lock)) cpSync(lock, join(js, "Cargo.lock"));
const crate = join(js, "builds/rapier3d-deterministic");
const target = "wasm32-unknown-unknown";
const locked = existsSync(lock) ? ["--locked"] : [];
// Error messages name the source files. Without this, the file would tell whose computer built it.
const cargoHome = process.env.CARGO_HOME ?? join(homedir(), ".cargo");
const hide = [`--remap-path-prefix=${source}=/rapier`, `--remap-path-prefix=${cargoHome}=/cargo`];
execFileSync("cargo", ["build", "--release", "--lib", "--target", target, ...locked], {
  cwd: crate,
  stdio: "inherit",
  env: { ...process.env, CARGO_ENCODED_RUSTFLAGS: hide.join("\x1f") },
});

log("3. Bindings");
const versions = readFileSync(join(js, "Cargo.lock"), "utf8");
const bindgen = /name = "wasm-bindgen"\nversion = "([^"]+)"/.exec(versions)[1];
const tools = join(work, "tools", bindgen);
run("cargo", ["install", "wasm-bindgen-cli", "--version", bindgen, "--locked", "--root", tools]);
const web = join(work, "web");
rmSync(web, { recursive: true, force: true });
cpSync(join(js, "src.ts"), web, { recursive: true });
run(join(tools, "bin/wasm-bindgen"), [
  join(js, "target", target, "release/rapier_wasm3d.wasm"),
  "--target",
  "web",
  "--out-dir",
  web,
]);

log("4. Smaller file");
const wasm = join(web, "rapier_wasm3d_bg.wasm");
const features = ["--enable-bulk-memory", "--enable-nontrapping-float-to-int"];
run("npm", [
  "exec",
  "--yes",
  `--package=binaryen@${BINARYEN}`,
  "--",
  "wasm-opt",
  "-O2",
  "--dce",
  ...features,
  wasm,
  "-o",
  wasm,
]);

log("5. One script");
writeFileSync(join(web, "raw.ts"), 'export * from "./rapier_wasm3d.js";\n');
writeFileSync(
  join(web, "init.ts"),
  `import wasm from "./rapier_wasm3d_bg.wasm";
import start from "./rapier_wasm3d.js";
export const init = async () => { await start({ module_or_path: wasm }); };
`,
);
const only3d = {
  name: "only-3d",
  setup: ({ onLoad }) =>
    onLoad({ filter: /rapier-build[\\/]web[\\/].*\.ts$/ }, ({ path }) => ({
      contents: readFileSync(path, "utf8").replace(/^.*#if DIM2[^]*?#endif.*$/gm, ""),
      loader: "ts",
    })),
};
await build({
  entryPoints: [join(web, "rapier.ts")],
  bundle: true,
  minify: true,
  keepNames: true,
  format: "esm",
  target: "es2022",
  loader: { ".wasm": "binary" },
  outfile: join(out, "rapier.mjs"),
  plugins: [only3d],
  // No "/*!": the page's build kept such a line and the worker's build dropped it, so players got the
  // file twice. The Credits page and public/licenses/rapier.txt tell them instead.
  banner: {
    js: `/* Rapier 0.21.0, deterministic build, Copyright 2020 Dimforge EURL, Apache License 2.0, https://github.com/dimforge/rapier/tree/${COMMIT}. Changed: ${CHANGED}. Licenses: https://blipit.net/licenses/rapier.txt */`,
  },
});
const built = readFileSync(join(web, "rapier_wasm3d_bg.wasm"), "latin1");
if ([source, cargoHome, homedir()].some((folder) => built.includes(folder)))
  throw new Error("The build names a folder of this computer.");
writeFileSync(join(out, "LICENSE"), license);
writeNotices(crate, join(out, "NOTICES"));
// Whoever gets the game gets the file, so the site offers both texts too.
const site = join(here, "../../../public/licenses");
mkdirSync(site, { recursive: true });
writeFileSync(
  join(site, "rapier.txt"),
  `Rapier 0.21.0, Copyright 2020 Dimforge EURL. Changed: ${CHANGED}.\n\n${license}\n${readFileSync(join(out, "NOTICES"), "utf8")}`,
);
if (!existsSync(lock)) cpSync(join(js, "Cargo.lock"), lock);
log(`${join(out, "rapier.mjs")}: ${(statSync(join(out, "rapier.mjs")).size / 1e6).toFixed(1)} MB`);
