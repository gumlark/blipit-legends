/** Lists the Rust packages inside our build of Rapier, with the license texts they ask to be kept. */
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const run = (args, cwd) =>
  execFileSync("cargo", args, { cwd, encoding: "utf8", maxBuffer: 1 << 28 });

/** @param {string} crate Folder of the crate that is built. @param {string} file Where the list goes. */
export const writeNotices = (crate, file) => {
  const target = "wasm32-unknown-unknown";
  const tree = run(
    ["tree", "--locked", "--target", target, "-e", "normal", "--prefix", "none", "--format", "{p}"],
    crate,
  );
  const used = new Set(tree.split("\n").map((line) => line.split(" ").slice(0, 2).join(" ")));
  const { packages } = JSON.parse(
    run(["metadata", "--locked", "--format-version", "1", "--filter-platform", target], crate),
  );
  const inside = packages
    .filter(({ name, version }) => used.has(`${name} v${version}`))
    // Rapier itself has its license beside the build.
    .filter(({ source }) => source)
    .sort((a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version));
  const missing = [];
  const texts = inside
    .filter(({ license }) => !/Apache-2\.0/.test(license) || /\bAND\b/.test(license))
    .map(({ name, version, manifest_path: manifest, license }) => {
      const folder = dirname(manifest);
      const files = readdirSync(folder).filter((entry) =>
        /^(licen[cs]e|copying|notice)/i.test(entry),
      );
      if (files.length === 0) missing.push(name);
      const found = files
        .filter((entry) => existsSync(join(folder, entry)) && !/apache/i.test(entry))
        .map((entry) => readFileSync(join(folder, entry), "utf8").replace(/\r\n/g, "\n").trim());
      return `${name} ${version} (${license})\n\n${found.join("\n\n")}\n`;
    });
  if (missing.length > 0) throw new Error(`No license file in ${missing.join(", ")}`);
  const list = inside.map(
    ({ name, version, license }) => `${name} ${version}: ${license.replace("/", " OR ")}`,
  );
  const line = "-".repeat(80);
  writeFileSync(
    file,
    [
      "rapier.mjs also holds these Rust packages. Where a package offers the Apache License 2.0,",
      "it is used under that one, whose text is in LICENSE.\n",
      `${list.join("\n")}\n`,
      "The license texts of the others:\n",
      ...texts.map((text) => `${line}\n${text}`),
    ].join("\n"),
  );
};
