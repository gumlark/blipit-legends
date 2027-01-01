/**
 * Keeps the 3D code of earlier releases on the site: node scripts/broadcast/keepOldCode.ts
 *
 * After a release, most returning players start in the version saved on their device, and its 3D
 * code has names that only its own build knew. So a build for blipit.net copies those files from the
 * site it is about to replace. The staging site asks for a sign-in, also from a build, so its builds
 * hand them on in the folder that Vercel keeps between two builds of a branch.
 * `broadcast/older.json` lists them, for the next build. The download for offline play goes by `broadcast/offline.json`, which stays as it is.
 *
 * It never stops a build. A release whose files can't all be read, whole and unchanged, is left out.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { pathToFileURL } from "node:url";

/** How many earlier releases stay, each 0.3 to 1.1 MB. Some weeks have more than ten. */
export const KEEP = 20;
const OLDER = "broadcast/older.json";
const LIST = "broadcast/offline.json";
export const STAGING = "https://staging.blipit.net/";
/** Vercel keeps node_modules between builds. The voice pack is there too. */
const HANDED_ON = "node_modules/.cache/older-3d";

/** Code, whose name changes with its content. */
const CODE = /^assets\/(?:broadcast\/[\w-][\w.-]*|[\w-][\w.-]*\.worker-[\w-]+)\.js$/;

/** Models and sounds keep their names, so the new build's are used. */
const MEDIA = /^broadcast\/(?:characters|ballpark|audio)\//;

interface CodeFile {
  path: string;
  bytes: number;
  hash: string;
}
export interface OldRelease {
  /** The script its page starts with, which no two builds share unless their code is the same. */
  page: string;
  files: CodeFile[];
}
/** Reads a file of the site, or null if the site says there is none. Rejects if it can't tell. */
export type Read = (file: string) => Promise<Buffer | null>;

const isCode = (file: Partial<CodeFile> | null): file is CodeFile =>
  typeof file?.path === "string" &&
  CODE.test(file.path) &&
  typeof file.bytes === "number" &&
  typeof file.hash === "string";

const parse = (content: Buffer | null): unknown => {
  try {
    return content && JSON.parse(content.toString("utf8"));
  } catch {
    return null;
  }
};

/** Null too if it lists something unknown, since the release might not work without that. */
const releaseIn = (value: unknown): OldRelease | null => {
  const { page, files } = (value ?? {}) as { page?: unknown; files?: unknown };
  if (typeof page !== "string" || !Array.isArray(files)) return null;
  const rest = files.filter((file: Partial<CodeFile> | null) => !MEDIA.test(file?.path ?? ""));
  if (!rest.every(isCode)) return null;
  const code = rest.map(({ path, bytes, hash }) => ({ path, bytes, hash }));
  return code.length > 0 ? { page, files: code } : null;
};

const isWhole = (content: Buffer, { bytes, hash }: CodeFile): boolean =>
  content.byteLength === bytes &&
  createHash("sha256").update(content).digest("hex").slice(0, 16) === hash;

/** Adds the earlier releases' code to a finished build, and says what it did. */
export const keepOldCode = async (outDir: string, read: Read): Promise<string[]> => {
  const said: string[] = [];
  const own = releaseIn(parse(readFileSync(path.join(outDir, LIST))));
  if (!own)
    throw new Error(`${LIST} of this build names no code, or files this script does not know`);

  const live = releaseIn(parse(await read(LIST)));
  if (!live) throw new Error(`the build before has no ${LIST} that this script understands`);
  const listed = await read(OLDER).then(parse, () => {
    said.push(`${OLDER} can't be read, so only the newest earlier release is kept.`);
    return null;
  });
  const older = Array.isArray(listed) ? listed.map(releaseIn).filter((r) => r !== null) : [];

  // The same build again, or an older release put back, is on the site already.
  const pages = new Set([own.page]);
  const wanted = [live, ...older].filter(({ page }) => !pages.has(page) && pages.add(page));

  const kept: OldRelease[] = [];
  for (const release of wanted.slice(0, KEEP)) {
    // Everything is read before anything is written, so that no release is there by half.
    const fetched = await Promise.all(
      release.files.map(async (file) => {
        const target = path.join(outDir, file.path);
        const there = existsSync(target);
        const content = there ? readFileSync(target) : await read(file.path).catch(() => null);
        return content && isWhole(content, file) ? { target, there, content } : null;
      }),
    );
    if (fetched.includes(null)) {
      said.push(`Left out ${release.page}: not all of its files are on the site.`);
      continue;
    }
    const missing = fetched.filter((file) => file !== null && !file.there);
    try {
      for (const file of missing) {
        mkdirSync(path.dirname(file!.target), { recursive: true });
        writeFileSync(file!.target, file!.content);
      }
    } catch (error) {
      for (const file of missing) rmSync(file!.target, { force: true });
      throw error;
    }
    kept.push(release);
  }
  writeFileSync(path.join(outDir, OLDER), JSON.stringify(kept));
  said.push(`Kept the 3D code of ${kept.length} earlier releases.`);
  return said;
};

/** The site a build replaces. Builds at home replace none, nor do previews known as such. */
export const siteFor = (
  env: Readonly<Record<string, string | undefined>>,
  subject: string,
): string | null => {
  // Someone else's copy of the repository replaces a site of their own.
  if (env.VERCEL !== "1" || (env.VERCEL_GIT_REPO_OWNER ?? "gumlark") !== "gumlark") return null;
  const ref = env.VERCEL_GIT_COMMIT_REF;
  // release.yml names every commit on `production` like this.
  if (ref === "production" || (!ref && /^Live: [\da-f]{7}\b/.test(subject)))
    return "https://blipit.net/";
  // With Git environment variables disabled, recognize the commit made by preview.yml.
  // A fresh preview has no earlier staging files to inherit.
  if (!ref && /^Preview of PR \d+ at [\da-f]{40}$/.test(subject.trim())) return null;
  return !ref || ref === "master" ? STAGING : null;
};

/** Reads from a site, three times if need be, and gives up on it after `limit`. */
export const readFrom = (
  site: string,
  { pause = 2000, timeout = 15_000, limit = 120_000 } = {},
): Read => {
  const end = Date.now() + limit;
  return async (file) => {
    for (let attempt = 1; ; attempt++) {
      try {
        const response = await fetch(new URL(file, site), {
          cache: "no-store",
          // Such as to a sign-in page.
          redirect: "error",
          signal: AbortSignal.timeout(timeout),
        });
        if (response.status === 404) return null;
        if (!response.ok) throw new Error(`${file}: ${response.status}`);
        return Buffer.from(await response.arrayBuffer());
      } catch (error) {
        if (attempt === 3 || Date.now() > end) throw error;
        await wait(pause);
      }
    }
  };
};

/** Reads what the build before this one handed on. */
export const readFolder =
  (folder: string): Read =>
  async (file) => {
    const from = path.join(folder, file);
    return existsSync(from) ? readFileSync(from) : null;
  };

/** Leaves this build's 3D code, and the older code it kept, for the next one. */
export const handOn = (outDir: string, folder: string): void => {
  const contentOf = (file: string) =>
    parse(existsSync(path.join(outDir, file)) ? readFileSync(path.join(outDir, file)) : null);
  const older = contentOf(OLDER);
  const releases = [contentOf(LIST), ...(Array.isArray(older) ? older : [])].map(releaseIn);
  const code = releases.flatMap((release) => release?.files.map((file) => file.path) ?? []);
  rmSync(folder, { recursive: true, force: true });
  for (const file of [LIST, OLDER, ...code])
    if (existsSync(path.join(outDir, file)))
      cpSync(path.join(outDir, file), path.join(folder, file));
};

const lastSubject = (): string => {
  try {
    return execFileSync("git", ["log", "-1", "--format=%s"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
  } catch {
    return "";
  }
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const site = siteFor(process.env, lastSubject());
  if (!site) console.log("Earlier 3D code: this build replaces no site, so none is kept.");
  else {
    const staging = site === STAGING;
    await keepOldCode("dist", staging ? readFolder(HANDED_ON) : readFrom(site)).then(
      (said) => said.forEach((line) => console.log(`Earlier 3D code: ${line}`)),
      (error: Error) => console.warn(`Earlier 3D code: none kept, ${error.message}`),
    );
    if (staging) handOn("dist", HANDED_ON);
  }
}
