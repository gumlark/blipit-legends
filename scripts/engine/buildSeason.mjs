/** Bundle the same reporting code against either tested revision. Run from the repository root. */
import { build } from "esbuild";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { relative, sep } from "node:path";
import process from "node:process";

const [ref, outfile] = process.argv.slice(2);
assert(ref && outfile && /^[a-f0-9]{7,40}$/.test(ref), "Supply a commit SHA and output file");
const git = (...args) => execFileSync("git", args, { encoding: "utf8", windowsHide: true });
const revision = git("rev-parse", "--verify", ref + "^{commit}").trim();
const changed = new Set(git("diff", "--name-only", "-z", revision, "--").split("\0"));
const untracked = new Set(git("ls-files", "--others", "--exclude-standard", "-z").split("\0"));
const read = new Set();
const entry = "scripts/engine/season.ts";
const reporters = new Set([
  entry,
  "scripts/engine/auditSchedule.ts",
  "src/features/gameplay/engineAdapter/majorsSchedule.ts",
]);
const result = await build({
  entryPoints: [entry],
  bundle: true,
  platform: "node",
  write: false,
  metafile: true,
  outfile,
  define: { "import.meta.env": "{}", SEASON_REVISION: JSON.stringify(revision) },
  plugins: [
    {
      name: "season-sources",
      setup(context) {
        // Only compatible source trees can share a checkout. Fail closed on changed assets.
        context.onLoad({ filter: /\.tsx?$/ }, ({ path }) => {
          const name = relative(process.cwd(), path).split(sep).join("/");
          if (reporters.has(name) || !changed.has(name)) return;
          const contents = git("show", revision + ":" + name);
          read.add(name);
          return { loader: name.endsWith(".tsx") ? "tsx" : "ts", contents };
        });
      },
    },
  ],
});
for (const file of Object.keys(result.metafile.inputs)) {
  if (reporters.has(file)) continue;
  assert(
    !untracked.has(file) && (!changed.has(file) || read.has(file)),
    "Check out this revision separately. Different input " + file,
  );
}
assert(
  !changed.has("yarn.lock") && !changed.has("tsconfig.json"),
  "Check out this revision separately and install its dependencies",
);
assert.equal(result.outputFiles.length, 1);
writeFileSync(outfile, result.outputFiles[0].contents, { flag: "wx" });
process.stdout.write(`${revision} ${outfile}\n`);
