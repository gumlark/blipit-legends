/**
 * Releases, as "Versioning" in CONTRIBUTING.md describes them:
 *
 *   yarn release [1.2.0]     raises the version and turns the notes in .changes/ into the changelog
 *   yarn release:check       checks a branch: its notes, and that only a release edits the version
 *   node scripts/release.ts notes 1.2.0     prints a release's lines
 *   node scripts/release.ts decide [<commit before a push>]     says whether this commit goes live
 *   node scripts/release.ts take <commit>...     puts only these fixes on what is live, and cuts
 *   node scripts/release.ts gate <commit>        waits for the required checks of these very files
 *   node scripts/release.ts saves <commit>       refuses to go back when saves have changed since
 *   node scripts/release.ts back 1.2.1           brings a fix's version and lines to master
 *
 * Workflows run it with plain Node, before anything is installed, so it imports only from Node.
 * It works on the folder it is started in, so that master's copy can handle an older release.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const LEVELS = ["none", "patch", "minor", "major"] as const;
type Level = (typeof LEVELS)[number];

export interface Note {
  file: string;
  level: Level;
  /** For players, without the bullet. */
  lines: string[];
}

const FOLDER = ".changes";
const CHANGELOG = "CHANGELOG.md";
const VERSION = /^\d+\.\d+\.\d+$/;

/** Reads a note, or throws what is wrong with it. */
export const readNote = (file: string, text: string): Note => {
  const [, head, body] = /^---\r?\n([^]*?)\r?\n---\r?\n?([^]*)$/.exec(text) ?? [];
  const level = LEVELS.find((name) => name === /^level:\s*(\S+)\s*$/m.exec(head ?? "")?.[1]);
  if (!level) throw new Error(`${file}: start it with "level: ${LEVELS.join(", ")}" between ---`);
  const written = body.split(/\r?\n/).filter((line) => line.trim() !== "");
  const wrong = written.find((line) => !/^- \S.*[.!?]$/.test(line));
  if (wrong) throw new Error(`${file}: write each line as "- A sentence.", not "${wrong}"`);
  if (level !== "none" && written.length === 0)
    throw new Error(`${file}: a ${level} change needs a line for players`);
  if (level === "none" && written.length > 0)
    throw new Error(`${file}: "none" means players notice nothing, so it takes no lines`);
  return { file, level, lines: written.map((line) => line.slice(2)) };
};

export const compareVersions = (a: string, b: string): number => {
  const [left, right] = [a, b].map((version) => version.split(".").map(Number));
  const differs = left.findIndex((part, i) => part !== right[i]);
  return differs < 0 ? 0 : left[differs] - right[differs];
};

export const nextVersion = (version: string, notes: Note[]): string => {
  const [major, minor, patch] = version.split(".").map(Number);
  const has = (level: Level) => notes.some((note) => note.level === level);
  if (has("major")) return `${major + 1}.0.0`;
  if (has("minor")) return `${major}.${minor + 1}.0`;
  if (has("patch")) return `${major}.${minor}.${patch + 1}`;
  throw new Error("No waiting note asks for a release");
};

/** The changelog with the new release on top. The biggest changes come first. */
export const addRelease = (changelog: string, version: string, notes: Note[]): string => {
  const lines = [...notes]
    .sort((a, b) => LEVELS.indexOf(b.level) - LEVELS.indexOf(a.level))
    .flatMap((note) => note.lines.map((line) => `- ${line}`));
  const section = `## ${version}\n\n${lines.join("\n")}\n`;
  const newest = changelog.search(/^## /m);
  return newest < 0
    ? `${changelog.trimEnd()}\n\n${section}`
    : `${changelog.slice(0, newest)}${section}\n${changelog.slice(newest)}`;
};

/** The lines of one release, or nothing when the changelog doesn't have it. */
export const releaseLines = (changelog: string, version: string): string => {
  const sections = changelog.split(/^## /m).slice(1);
  const section = sections.find((text) => text.split(/\r?\n/, 1)[0].trim() === version);
  return section?.split(/\r?\n/).slice(1).join("\n").trim() ?? "";
};

/** Every release in the changelog, newest first, with its lines without their bullets. */
export const releasesIn = (changelog: string): { version: string; notes: string[] }[] =>
  [...changelog.matchAll(/^## (\S+)\s*$/gm)].map(([, version]) => ({
    version,
    notes: releaseLines(changelog, version)
      .split(/\r?\n/)
      .filter(Boolean)
      .map((line) => line.replace(/^- /, "")),
  }));

/** The changelog without one release, for a release that is made again. */
export const withoutRelease = (changelog: string, version: string): string =>
  changelog
    .split(/^(?=## )/m)
    .filter((section) => section.split(/\r?\n/, 1)[0].trim() !== `## ${version}`)
    .join("");

/** What a commit and the one before it have, to see whether it only cuts a release. */
export interface Step {
  /** Every changed file, with git's letter for how. */
  changed: { how: string; file: string }[];
  /** The notes that waited before. */
  notes: Note[];
  json: [before: string, after: string];
  changelog: [before: string, after: string];
}

/**
 * Whether a step does what `yarn release` does and nothing else: a later version, all waiting notes
 * gone, and their lines in the changelog, word for word. Only their order is free, since the first
 * three are shown in the update notice.
 */
export const onlyCuts = ({ changed, notes, json, changelog }: Step): boolean => {
  const expected = [
    `M ${CHANGELOG}`,
    "M package.json",
    ...notes.map(({ file }) => `D ${file}`),
  ].sort();
  if (
    changed
      .map(({ how, file }) => `${how} ${file}`)
      .sort()
      .join("\n") !== expected.join("\n")
  )
    return false;
  const [before, version] = json.map((text) => (JSON.parse(text) as { version: string }).version);
  if (!VERSION.test(version) || compareVersions(version, before) <= 0) return false;
  if (json[1] !== json[0].replace(`"version": "${before}"`, `"version": "${version}"`))
    return false;
  if (releaseLines(changelog[0], version) || toldAlready(changelog[0], notes).length > 0)
    return false;
  const wanted = addRelease(changelog[0], version, notes);
  const sorted = (text: string) => text.split("\n").sort().join("\n");
  return (
    releasesIn(changelog[1])[0]?.version === version &&
    withoutRelease(changelog[1], version) === withoutRelease(wanted, version) &&
    sorted(changelog[1]) === sorted(wanted)
  );
};

/** The notes with a line that players have read already, with an earlier release. */
export const toldAlready = (changelog: string, notes: Note[]): string[] => {
  const told = new Set(releasesIn(changelog).flatMap(({ notes: lines }) => lines));
  return notes.filter(({ lines }) => lines.some((line) => told.has(line))).map(({ file }) => file);
};

const deleteTold = (files: string[]): string =>
  `${CHANGELOG} has these already, so delete them: ${files.join()}`;

/** A fix that went live from its own branch gets back to master as a branch with this name. */
export const backBranch = (version: string): string => `release/${version}-back`;

/** The changelog with a release that another branch made, in its place among the others. */
export const bringBack = (changelog: string, version: string, from: string): string => {
  const lines = releaseLines(from, version);
  if (!lines) throw new Error(`That release's ${CHANGELOG} has no lines for ${version}`);
  if (releaseLines(changelog, version)) return changelog;
  const section = `## ${version}\n\n${lines}\n`;
  const older = releasesIn(changelog).find((one) => compareVersions(one.version, version) < 0);
  const at = older ? changelog.search(new RegExp(`^## ${older.version}\\s*$`, "m")) : -1;
  return at < 0
    ? `${changelog.trimEnd()}\n\n${section}`
    : `${changelog.slice(0, at)}${section}\n${changelog.slice(at)}`;
};

/** Whether a file is part of what players get, and not only of its documents or tests. */
export const reachesPlayers = (file: string): boolean => {
  if (/\.(test|spec|manual)\.[jt]sx?$|\/README\.md$|^src\/(test|__tests__)\//.test(file))
    return false;
  if (/^packages\/[^/]+\/((docs|test|tests)\/|vitest\.config\.ts$)/.test(file)) return false;
  return (
    /^(src|public|packages|help-site|scripts\/broadcast\/voices)\//.test(file) ||
    ["package.json", "yarn.lock", "vite.config.ts", "vercel.json"].includes(file)
  );
};

export interface Change {
  files: string[];
  addedNotes: string[];
  branch: string;
  versionBefore: string;
  version: string;
  changelog: string;
}

const askingForRelease = (notes: Note[]): string[] =>
  notes.filter(({ level }) => level !== "none").map(({ file }) => file);

/**
 * What is wrong with a branch, in words that say how to put it right. `own` are the notes that
 * wait on the branch, `waiting` those that wait once it is merged.
 */
export const problemsWith = (change: Change, own: Note[], waiting = own): string[] => {
  const { files, addedNotes, branch, versionBefore, version, changelog } = change;
  if (branch.startsWith("release/")) {
    const problems = [];
    if (compareVersions(version, versionBefore) <= 0)
      problems.push(`${version} is not newer than ${versionBefore}`);
    if (!releaseLines(changelog, version))
      problems.push(`${CHANGELOG} has no lines for ${version}. Run yarn release.`);
    // The way back of a fix leaves master's other notes waiting.
    const late = branch === backBranch(version) ? [] : askingForRelease(own);
    if (late.length > 0)
      problems.push(`These notes aren't in the release, so run yarn release again: ${late.join()}`);
    // A fix that was released from its own branch can have left its note on master.
    const told = toldAlready(changelog, waiting).filter((file) => !late.includes(file));
    if (told.length > 0) problems.push(deleteTold(told));
    return problems;
  }
  if (version !== versionBefore)
    return ["Only a release changes the version in package.json. Take your edit out."];
  const told = toldAlready(changelog, waiting);
  if (told.length > 0) return [deleteTold(told)];
  if (addedNotes.length > 0 || !files.some(reachesPlayers)) return [];
  const name = `${FOLDER}/${branch.replaceAll("/", "-")}.md`;
  return [`This changes what players get, so add ${name}. ${FOLDER}/README.md shows how.`];
};

export interface Moment {
  /** False when somebody runs the workflow by hand, on a release/ branch. */
  isPush: boolean;
  version: string;
  versionBefore?: string;
  /** Every version with a tag. */
  released: string[];
  /** Where the tag of this version is, if it has one. */
  taggedAt?: "this commit" | "before the push" | "another commit";
  changelog: string;
  waiting: Note[];
}

const newestOf = (versions: string[]): string | undefined =>
  [...versions].sort(compareVersions).at(-1);

/** Whether a commit goes live, with the reason when it doesn't. Throws when it should but can't. */
export const decide = (moment: Moment): { isRelease: boolean; reason: string } => {
  const { isPush, version, versionBefore, released, taggedAt, changelog, waiting } = moment;
  const stays = (reason: string) => ({ isRelease: false, reason });
  const goes = { isRelease: true, reason: `${version} goes live.` };
  const newest = newestOf(released);
  const hasLines = releaseLines(changelog, version) !== "";

  if (taggedAt === "this commit") {
    if (version === newest) return goes;
    throw new Error(`${newest} is out since. To go back to ${version}, run this with its tag.`);
  }
  if (taggedAt) {
    if (!isPush) throw new Error(`${version} is out already. Run yarn release on this branch.`);
    if (version === versionBefore) return stays("Not a release.");
    if (taggedAt === "before the push")
      throw new Error(`${version} was released before, and a number is never used again.`);
    return stays(`${version} is out already: its branch has now been merged.`);
  }
  if (isPush && version === versionBefore && !hasLines) return stays("Not a release.");
  if (!hasLines) throw new Error(`${CHANGELOG} has no lines for ${version}. Run yarn release.`);
  if (newest && compareVersions(version, newest) < 0)
    throw new Error(`${newest} is out, so ${version} can't be released. Take a later number.`);
  if (isPush && newest && !releaseLines(changelog, newest))
    throw new Error(`${newest} is out, but ${CHANGELOG} here lacks it. Merge its branch first.`);
  const late = askingForRelease(waiting);
  if (late.length > 0)
    throw new Error(
      `These notes aren't in ${version}: ${late.join()}. Run yarn release again, or, to release ` +
        `a single fix, run this workflow on its release/ branch.`,
    );
  return goes;
};

export interface Cut {
  version: string;
  /** A hotfix is urgent, so it doesn't wait for what is only unfinished. */
  isHotfix: boolean;
  /** Every version with a tag. */
  released: string[];
  /** The release/ branches on GitHub. An open pull request has one too. */
  branches: string[];
  /** The changelog on master. */
  changelog: string;
}

/** Why this release can't be cut now. */
export const problemsCutting = (cut: Cut): string[] => {
  const { version, isHotfix, released, branches, changelog } = cut;
  const problems: string[] = [];
  const newest = newestOf(released);
  const own = `release/${version}`;
  if (released.includes(version))
    problems.push(`${version} is out already, and a number is never used again.`);
  else if (branches.includes(own))
    problems.push(`${own} exists already. Go on with it, or close its pull request and delete it.`);
  if (isHotfix) return problems;
  if (newest && !releaseLines(changelog, newest))
    problems.push(
      `${newest} is out, but master doesn't have it yet. Merge the pull request of ${backBranch(newest)} first.`,
    );
  // A hotfix has no pull request, so nothing deletes its branch once it is out.
  const others = branches.filter((name) => {
    const other = name.slice("release/".length);
    return name !== own && VERSION.test(other) && !released.includes(other);
  });
  if (others.length > 0)
    problems.push(`Another release is under way: ${others.join()}. Finish it or delete it first.`);
  return problems;
};

export interface Job {
  name: string;
  /** Jobs of a later run have a higher number. */
  run: number;
  status: string;
  conclusion: string | null;
}

/**
 * What the newest run of each required check says. Only `success` counts: GitHub also shows a
 * skipped or cancelled check without a red cross.
 */
export const readChecks = (required: string[], jobs: Job[]) => {
  if (required.length === 0) throw new Error("GitHub names no required checks, so none can pass.");
  const newest = required.map((name) => ({
    name,
    job: jobs.filter((job) => job.name === name).sort((a, b) => b.run - a.run)[0],
  }));
  return {
    missing: newest.filter(({ job }) => !job).map(({ name }) => name),
    waiting: newest.filter(({ job }) => job && job.status !== "completed").map(({ name }) => name),
    failed: newest
      .filter(({ job }) => job?.status === "completed" && job.conclusion !== "success")
      .map(({ name, job }) => `${name} (${job.conclusion})`),
  };
};

export type SavedVersions = Record<string, number>;

/** The versions of what the game stores on a device, by the name of each schema. */
export const savedVersionsIn = (code: string): SavedVersions =>
  Object.fromEntries(
    [...code.matchAll(/^const (\w+): RxJsonSchema<.+> = \{\n {2}version: (\d+),$/gm)].map(
      ([, name, version]) => [name, Number(version)],
    ),
  );

/** What an older game couldn't open. A schema it doesn't know at version 0 is no trouble. */
export const newerSaves = (target: SavedVersions, played: SavedVersions): string[] =>
  Object.keys(played).filter((name) => played[name] > (target[name] ?? 0));

const git = (...args: string[]): string =>
  execFileSync("git", args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }).trim();
const versionIn = (json: string): string => (JSON.parse(json) as { version: string }).version;

const waitingNotes = (): Note[] =>
  (existsSync(FOLDER) ? readdirSync(FOLDER) : [])
    .filter((file) => file.endsWith(".md") && file !== "README.md")
    .sort()
    .map((file) => readNote(`${FOLDER}/${file}`, readFileSync(`${FOLDER}/${file}`, "utf8")));

const releasedVersions = (): string[] =>
  git("tag", "--list", "v*")
    .split("\n")
    .map((tag) => tag.slice(1))
    .filter((version) => VERSION.test(version));

const release = (named?: string): void => {
  git("fetch", "--quiet", "--tags", "origin");
  const released = releasedVersions();
  const notes = waitingNotes();
  const json = readFileSync("package.json", "utf8");
  const before = versionIn(json);
  let changelog = readFileSync(CHANGELOG, "utf8");
  const told = toldAlready(
    withoutRelease(changelog, released.includes(before) ? "" : before),
    notes,
  );
  if (told.length > 0) throw new Error(deleteTold(told));
  const newest = newestOf(released);
  let asked = nextVersion(newestOf([before, ...released])!, notes);
  // Not out yet: the release is being made again, with the notes that came since.
  const lines = released.includes(before) ? "" : releaseLines(changelog, before);
  if (lines) {
    asked = newestOf([before, ...(newest ? [nextVersion(newest, notes)] : [])])!;
    changelog = withoutRelease(changelog, before);
    const made = lines.split(/\r?\n/).map((line) => line.replace(/^- /, ""));
    notes.unshift({ file: "", level: "major", lines: made });
  }
  if (named && (!VERSION.test(named) || compareVersions(named, asked) < 0))
    throw new Error(`${named} has to be a version like ${asked}, or a later one`);
  const version = named ?? asked;
  writeFileSync("package.json", json.replace(`"version": "${before}"`, `"version": "${version}"`));
  writeFileSync(CHANGELOG, addRelease(changelog, version, notes));
  for (const { file } of notes) if (file) rmSync(file);
  console.log(`${before} is now ${version}. Read the new lines in ${CHANGELOG}, then commit.`);
};

const check = (base = "origin/master", branch = git("branch", "--show-current")): void => {
  const from = git("merge-base", base, "HEAD");
  const diff = (...args: string[]) =>
    git("diff", "--name-only", "--no-renames", ...args, from, "HEAD")
      .split("\n")
      .filter(Boolean);
  const change: Change = {
    files: diff(),
    addedNotes: diff("--diff-filter=A").filter((file) => file.startsWith(`${FOLDER}/`)),
    branch,
    versionBefore: versionIn(git("show", `${from}:package.json`)),
    version: versionIn(readFileSync("package.json", "utf8")),
    changelog: readFileSync(CHANGELOG, "utf8"),
  };
  const waiting = waitingNotes();
  // On GitHub, HEAD is the branch merged with master, whose notes the release may leave out.
  const tip = git("rev-list", "--parents", "-1", "HEAD").split(" ")[2];
  const onBranch = tip && git("ls-tree", "--name-only", tip, `${FOLDER}/`).split("\n");
  const own = onBranch ? waiting.filter(({ file }) => onBranch.includes(file)) : waiting;
  const problems = problemsWith(change, own, waiting);
  if (problems.length > 0) throw new Error(problems.join("\n"));
  console.log("Nothing is missing for the next release.");
};

const isIn = (commit: string, history: string): boolean => {
  try {
    git("merge-base", "--is-ancestor", commit, history);
    return true;
  } catch {
    return false;
  }
};

const decideHere = (before?: string): void => {
  const version = versionIn(readFileSync("package.json", "utf8"));
  const released = releasedVersions();
  const whereTagged = (): Moment["taggedAt"] => {
    const tagged = git("rev-parse", `v${version}^{commit}`);
    if (tagged === git("rev-parse", "HEAD")) return "this commit";
    return before && isIn(tagged, before) ? "before the push" : "another commit";
  };
  const { isRelease, reason } = decide({
    isPush: Boolean(before),
    version,
    versionBefore: before && versionIn(git("show", `${before}:package.json`)),
    released,
    taggedAt: released.includes(version) ? whereTagged() : undefined,
    changelog: readFileSync(CHANGELOG, "utf8"),
    waiting: waitingNotes(),
  });
  console.error(reason);
  console.log(`version=${version}\nrelease=${isRelease}`);
};

/** The commit that players have. release.yml names every commit on `production` after it. */
const liveCommit = (): string => {
  const subject = git("log", "-1", "--format=%s", "origin/production");
  const live = /^Live: ([0-9a-f]{7,40})$/.exec(subject)?.[1];
  if (!live) throw new Error(`The newest commit on production is "${subject}", not "Live: ...".`);
  return git("rev-parse", "--verify", `${live}^{commit}`);
};

const savedVersionsAt = (commit: string): SavedVersions => {
  const files = git("ls-tree", "-r", "--name-only", commit, "src", "packages")
    .split("\n")
    .filter((file) => /schema\w*\.ts$/i.test(file));
  const all: SavedVersions = {};
  for (const file of files) Object.assign(all, savedVersionsIn(git("show", `${commit}:${file}`)));
  if (Object.keys(all).length === 0)
    throw new Error(`Found no schemas in ${commit.slice(0, 9)}, so saves can't be compared.`);
  return all;
};

const list = (text: string): string[] => text.split("\n").filter(Boolean);

const cherryPick = (commit: string, title: string): void => {
  try {
    execFileSync("git", ["cherry-pick", "-x", commit], { stdio: "pipe" });
  } catch (error) {
    const files = list(git("diff", "--name-only", "--diff-filter=U"));
    const said = String((error as { stderr?: Buffer }).stderr ?? error).trim();
    git("cherry-pick", "--abort");
    throw new Error(
      files.length > 0
        ? `"${title}" doesn't fit what is live. Build the branch by hand (CONTRIBUTING.md). In conflict: ${files.join(", ")}`
        : `"${title}" can't be taken. It may be live already. Git says: ${said}`,
    );
  }
};

/** Puts only the named fixes on what is live, and makes a release of them. */
const take = (named: string[]): void => {
  if (named.length === 0) throw new Error("Name the commits to take, the oldest first.");
  git("fetch", "--quiet", "--tags", "origin");
  const fixes = [...new Set(named)].map((name) => {
    if (!/^[0-9a-f]{7,40}$/.test(name)) throw new Error(`"${name}" isn't the number of a commit.`);
    const commit = git("rev-parse", "--verify", `${name}^{commit}`);
    const title = git("log", "-1", "--format=%s", commit);
    if (!isIn(commit, "origin/master"))
      throw new Error(`"${title}" isn't on master. A fix goes there first, or it would get lost.`);
    if (git("rev-list", "--parents", "-1", commit).split(" ").length > 2)
      throw new Error(`"${title}" is a merge. Name the commits that it brought in.`);
    return { commit, title };
  });
  const live = liveCommit();
  git("checkout", "--quiet", "-B", "release/pending", live);
  for (const { commit, title } of fixes) cherryPick(commit, title);

  const [before, after] = [savedVersionsAt(live), savedVersionsAt("HEAD")];
  const changed = [...new Set([...newerSaves(before, after), ...newerSaves(after, before)])];
  if (changed.length > 0)
    throw new Error(`This changes how ${changed.join()} is stored. Use a normal release.`);
  const notes = waitingNotes();
  const big = notes.filter(({ level }) => level === "minor" || level === "major");
  if (big.length > 0)
    throw new Error(`More than a fix, by its note: ${big.map(({ file }) => file).join()}`);
  if (askingForRelease(notes).length === 0)
    throw new Error("These commits bring no note for players. Take the commit that has it too.");

  for (const { commit, title } of fixes) {
    console.log(`- ${commit.slice(0, 9)} ${title}`);
    for (const file of list(git("show", "--format=", "--name-only", commit)))
      console.log(`  - ${file}`);
  }
  release();
};

/** Stops Cut release before it pushes anything. */
const canCut = (version: string, kind?: string): void => {
  git("fetch", "--quiet", "--tags", "origin", "+refs/heads/master:refs/remotes/origin/master");
  const problems = problemsCutting({
    version,
    isHotfix: kind === "hotfix",
    released: releasedVersions(),
    branches: list(git("ls-remote", "--heads", "origin", "release/*")).map((line) =>
      line.replace(/^.*refs\/heads\//, ""),
    ),
    changelog: git("show", `origin/master:${CHANGELOG}`),
  });
  if (problems.length > 0) throw new Error(problems.join(" "));
};

const github = <T>(path: string): T =>
  JSON.parse(execFileSync("gh", ["api", path], { encoding: "utf8", maxBuffer: 1 << 26 })) as T;

type Trigger = "push" | "workflow_dispatch" | "pull_request";

/**
 * Every job that these triggers started on this commit, for this branch when there is one, and only
 * from runs that started after a moment (in ms) when there is one.
 */
const jobsOn = (
  repo: string,
  commit: string,
  triggers: Trigger[],
  { branch, after }: { branch?: string; after?: number } = {},
) => {
  interface Run {
    id: number;
    event: Trigger;
    head_branch: string | null;
    status: string;
    conclusion: string | null;
    created_at: string;
  }
  const runs = github<{ workflow_runs: Run[] }>(
    `${repo}/actions/runs?head_sha=${commit}&per_page=100`,
  ).workflow_runs.filter(
    ({ event, head_branch, created_at }) =>
      triggers.includes(event) &&
      (branch === undefined || head_branch === branch) &&
      (after === undefined || Date.parse(created_at) > after),
  );
  const jobs = runs
    // Closing a pull request, also by merging it, starts runs that skip every job.
    .filter(({ event, conclusion }) => event !== "pull_request" || conclusion !== "skipped")
    .flatMap(({ id }) =>
      github<{ jobs: Omit<Job, "run">[] }>(`${repo}/actions/runs/${id}/jobs?per_page=100`).jobs.map(
        (job): Job => ({ ...job, run: id }),
      ),
    );
  return { jobs, going: runs.some(({ status }) => status !== "completed") };
};

/**
 * The release's pull request, when its checks tested exactly the files that this merge brought to
 * master, and all that a push to master tests.
 */
const checkedIn = (repo: string, commit: string): { cut: string; branch: string } | undefined => {
  const [master, cut, ...others] = git("show", "-s", "--format=%P", commit).split(" ");
  // The checks test a merge with master as it was when they started. When master hasn't moved since
  // the cut, every such merge has the release's own files.
  if (!cut || others.length > 0 || !isIn(master, cut)) return undefined;
  if (git("rev-parse", `${commit}^{tree}`) !== git("rev-parse", `${cut}^{tree}`)) return undefined;
  // A pull request skips the tests that its files don't need, and is green all the same. A new
  // version changes package.json, for which what-to-check.mjs runs everything, or nothing when
  // everything had passed on the commit it was cut from (`passedOn`).
  const version = versionIn(git("show", `${cut}:package.json`));
  if (version === versionIn(git("show", `${master}:package.json`))) return undefined;
  interface Pull {
    base: { ref: string };
    head: { sha: string };
    merge_commit_sha: string | null;
  }
  // From a release/ branch, a pull request also tests every phone (playwright-e2e.yml). Another one
  // from that branch could have tested other files.
  const branch = `release/${version}`;
  const owner = repo.split("/")[1];
  const pulls = github<Pull[]>(`${repo}/pulls?state=all&head=${owner}:${branch}&per_page=100`);
  const isIt =
    pulls.length === 1 &&
    pulls[0].base.ref === "master" &&
    pulls[0].head.sha === cut &&
    pulls[0].merge_commit_sha === commit;
  return isIt ? { cut, branch } : undefined;
};

/** The commit of the pull request whose passed checks count for this one, if there is any. */
const alreadyPassed = (repo: string, commit: string, required: string[]): string | undefined => {
  try {
    const checked = checkedIn(repo, commit);
    if (!checked) return undefined;
    const { missing, waiting, failed } = readChecks(
      required,
      jobsOn(repo, checked.cut, ["pull_request"], { branch: checked.branch }).jobs,
    );
    return missing.length + waiting.length + failed.length === 0 ? checked.cut : undefined;
  } catch (error) {
    // Waiting is always right, so trouble here never stops a release.
    console.log(`Can't tell what the pull request's checks say. ${error}`);
    return undefined;
  }
};

const requiredChecks = (repo: string): string[] => {
  interface Rule {
    type: string;
    parameters?: { required_status_checks?: { context: string }[] };
  }
  return github<Rule[]>(`${repo}/rules/branches/master`).flatMap(
    ({ parameters }) => parameters?.required_status_checks?.map(({ context }) => context) ?? [],
  );
};

const stepTo = (commit: string, before: string): Step => {
  const at = (where: string, file: string) =>
    execFileSync("git", ["show", `${where}:${file}`], { encoding: "utf8", maxBuffer: 1 << 26 });
  const changed = list(git("diff", "--name-status", "--no-renames", before, commit)).map((line) => {
    const [how, file] = line.split("\t");
    return { how, file };
  });
  const notes = list(git("ls-tree", "--name-only", before, `${FOLDER}/`))
    .filter((file) => file.endsWith(".md") && file !== `${FOLDER}/README.md`)
    .sort()
    .map((file) => readNote(file, at(before, file)));
  return {
    changed,
    notes,
    json: [at(before, "package.json"), at(commit, "package.json")],
    changelog: [at(before, CHANGELOG), at(commit, CHANGELOG)],
  };
};

/**
 * For the workflows with the required checks. When the checked-out commit only cuts a release from
 * the one before it, and that one passed them on master, there is nothing left to test: prints
 * `passed-on` with that commit. In any other case, also when it can't tell, everything runs.
 */
const passedOn = (): void => {
  try {
    const repo = `repos/${process.env.GH_REPO}`;
    const [commit, before] = [git("rev-parse", "HEAD"), git("rev-parse", "HEAD^1")];
    if (!onlyCuts(stepTo(commit, before))) {
      console.error("This isn't only the cut of a release, so it is checked like any change.");
      return;
    }
    const { jobs } = jobsOn(repo, before, ["push", "workflow_dispatch"]);
    const { missing, waiting, failed } = readChecks(requiredChecks(repo), jobs);
    const open = [...missing, ...waiting, ...failed];
    if (open.length > 0) {
      console.error(`${before.slice(0, 9)} hasn't passed ${open.join(", ")}, so everything runs.`);
      return;
    }
    console.error(`Only the version and the change notes differ from ${before}, which has passed.`);
    console.log(`passed-on=${before}`);
  } catch (error) {
    console.error(`Can't tell whether this was tested before, so everything runs. ${error}`);
  }
};

/** A run that starts within this time can still have been asked for before the change. */
const SETTLES = 60_000;

/** GitHub does the second by itself when the branch that a pull request points at is merged. */
const NEW_BASE = ["base_ref_changed", "automatic_base_change_succeeded"];

/** When a pull request surely pointed at the branch it points at now, or undefined for always. */
const lastNewBase = (repo: string, pull: number): number | undefined => {
  let last: number | undefined;
  for (let page = 1; page <= 20; page++) {
    const events = github<{ event: string; created_at: string }[]>(
      `${repo}/issues/${pull}/events?per_page=100&page=${page}`,
    );
    for (const { event, created_at } of events)
      if (NEW_BASE.includes(event)) last = Math.max(last ?? 0, Date.parse(created_at));
    if (events.length < 100) return last === undefined ? undefined : last + SETTLES;
  }
  throw new Error(`#${pull} has too many events to read.`);
};

/** Whether a run of the workflow that was started by hand on the commit has passed, all of it. */
const passedByHand = (repo: string, workflow: string, commit: string): boolean =>
  github<{ workflow_runs: { id: number; conclusion: string | null }[] }>(
    `${repo}/actions/workflows/${workflow}/runs?event=workflow_dispatch&head_sha=${commit}&per_page=100`,
  )
    .workflow_runs.filter(({ conclusion }) => conclusion === "success")
    .some(({ id }) => {
      // A run that found nothing to do is green too, with its tests skipped.
      const { jobs } = github<{ jobs: { conclusion: string | null }[] }>(
        `${repo}/actions/runs/${id}/jobs?per_page=100`,
      );
      return jobs.length > 0 && jobs.every(({ conclusion }) => conclusion === "success");
    });

/**
 * For the same workflows on a push to master. When a pull request brought exactly the files that its
 * required checks passed on, prints `tested-in` with the commit that they ran on, and
 * what-to-check.mjs leaves out what they ran. In any other case, also when it can't tell, all of it
 * runs.
 *
 * With the name of a workflow, that one must have been started by hand on the branch and have passed
 * there, whatever the required checks say. Such a run tests the branch itself, so it doesn't matter
 * where a pull request pointed.
 */
const testedIn = (workflow?: string): void => {
  const everything = (why: string) => console.error(`${why}, so everything runs.`);
  try {
    if (process.env.GITHUB_EVENT_NAME !== "push") return everything("This isn't a merge to master");
    const repo = `repos/${process.env.GH_REPO}`;
    const [master, head, ...others] = git("show", "-s", "--format=%P", "HEAD").split(" ");
    if (!head || others.length > 0) return everything("This isn't the merge of a pull request");
    // The checks test a merge with master as it was when they started. When the branch has all of
    // master in it, that merge has the branch's own files.
    if (!isIn(master, head) || git("diff", "--name-only", head, "HEAD"))
      return everything("Master had something that the pull request wasn't tested with");
    // Such a pull request may have passed without testing anything (`passedOn`).
    if (onlyCuts(stepTo("HEAD", master))) return everything("This is only the cut of a release");
    if (workflow) {
      if (!passedByHand(repo, workflow, head))
        return everything(`${workflow} hasn't passed on ${head.slice(0, 9)}`);
      console.error(`${workflow} has passed on the same files, at ${head}.`);
      console.log(`tested-in=${head}`);
      return;
    }
    interface Pull {
      number: number;
      base: { ref: string };
      head: { sha: string };
    }
    const pulls = github<Pull[]>(`${repo}/commits/${head}/pulls?per_page=100`).filter(
      (pull) => pull.head.sha === head,
    );
    if (pulls.length !== 1 || pulls[0].base.ref !== "master")
      return everything("Another pull request can have run these checks");
    // Checks from before it pointed at master tested a merge with another branch, so only those
    // that started after that count. Running one of those again keeps its old date.
    const after = lastNewBase(repo, pulls[0].number);
    const { jobs } = jobsOn(repo, head, ["pull_request"], { after });
    const { missing, waiting, failed } = readChecks(requiredChecks(repo), jobs);
    const open = [...missing, ...waiting, ...failed];
    if (open.length > 0) return everything(`${head.slice(0, 9)} hasn't passed ${open.join(", ")}`);
    console.error(`The same files have passed in #${pulls[0].number}, at ${head}.`);
    console.log(`tested-in=${head}`);
  } catch (error) {
    everything(`Can't tell what the pull request tested (${error})`);
  }
};

/**
 * Waits until the checks that master requires have passed on this commit, or throws. When they have
 * passed on the very same files in the release's pull request, there is nothing to wait for.
 */
const gate = async (commit: string, minutes = "150"): Promise<void> => {
  const repo = `repos/${process.env.GH_REPO}`;
  const required = requiredChecks(repo);
  const until = Date.now() + Number(minutes) * 60_000;
  const again =
    `Run them again on ${commit.slice(0, 9)}, then run this again. ` +
    "A newer merge to master can have cancelled them.";
  // The checks of a push start beside this, so they may not be there yet.
  for (let quiet = 0; ; ) {
    const { jobs, going } = jobsOn(repo, commit, ["push", "workflow_dispatch"]);
    const { missing, waiting, failed } = readChecks(required, jobs);
    if (failed.length > 0) throw new Error(`Not passed: ${failed.join(", ")}. ${again}`);
    // Asked each time, since GitHub can be late with what it says about the merge.
    const passedAs = alreadyPassed(repo, commit, required);
    if (passedAs) {
      console.log(
        `All ${required.length} required checks have passed on the same files, ` +
          `in the pull request at ${passedAs.slice(0, 9)}.`,
      );
      return;
    }
    if (missing.length + waiting.length === 0) break;
    const left = [...missing, ...waiting].join(", ");
    quiet = going ? 0 : quiet + 1;
    if (quiet > 5) throw new Error(`Never ran: ${left}. ${again}`);
    if (Date.now() > until) throw new Error(`Still not done: ${left}. ${again}`);
    console.log(`Waiting for ${left}`);
    await new Promise((done) => setTimeout(done, 60_000));
  }
  console.log(`All ${required.length} required checks have passed on ${commit.slice(0, 9)}.`);
};

/** Refuses an older release that couldn't open what players have saved with a newer one. */
const saves = (target: string): void => {
  const version = versionIn(git("show", `${target}:package.json`));
  const since = releasedVersions().filter((one) => compareVersions(one, version) > 0);
  for (const newer of since) {
    const changed = newerSaves(savedVersionsAt(target), savedVersionsAt(`v${newer}`));
    if (changed.length > 0)
      throw new Error(
        `${newer} stores ${changed.join()} in a newer way, which ${version} can't open. ` +
          "Release a fix instead.",
      );
  }
  console.log(`${version} can open what the releases since then have stored.`);
};

/** On a branch from master: takes over a fix's version and lines, and drops its notes. */
const back = (version: string): void => {
  const [tag, live] = [`v${version}`, git("merge-base", `v${version}`, "HEAD")];
  const here = readFileSync(CHANGELOG, "utf8");
  const isKnown = (commit: string): boolean => {
    const [title, ...body] = git("log", "-1", "--format=%B", commit).split("\n");
    const cut = /^Release (\S+)$/.exec(title)?.[1];
    // This release, or a hotfix before it that came back the same way.
    if (cut) return cut === version || releaseLines(here, cut) !== "";
    const from = body.map((line) => /^\(cherry picked from commit (\w+)\)$/.exec(line)?.[1]);
    if (from.some((one) => one && isIn(one, "HEAD"))) return true;
    // master's workflows, for a release that is older than they are.
    return list(git("show", "--format=", "--name-only", commit)).every((file) =>
      /^(\.github|scripts\/ci)\//.test(file),
    );
  };
  const strangers = list(git("log", "--format=%H", `${live}..${tag}`)).filter(
    (commit) => !isKnown(commit),
  );
  if (strangers.length > 0)
    throw new Error(
      `master lacks ${strangers.map((one) => one.slice(0, 9)).join()}, so merge the release's branch instead.`,
    );
  const changelog = bringBack(here, version, git("show", `${tag}:${CHANGELOG}`));
  writeFileSync(CHANGELOG, changelog);
  const json = readFileSync("package.json", "utf8");
  const before = versionIn(json);
  if (compareVersions(before, version) < 0)
    writeFileSync(
      "package.json",
      json.replace(`"version": "${before}"`, `"version": "${version}"`),
    );
  for (const file of toldAlready(changelog, waitingNotes())) rmSync(file);
};

const main = async ([command, ...args]: string[]): Promise<void> => {
  if (command === "cut") release(...args);
  else if (command === "check") check(...args);
  else if (command === "notes")
    console.log(releaseLines(readFileSync(CHANGELOG, "utf8"), args[0] ?? ""));
  else if (command === "decide") decideHere(...args);
  else if (command === "take") take(args);
  else if (command === "can-cut") canCut(args[0], args[1]);
  else if (command === "gate") await gate(args[0], args[1]);
  else if (command === "passed-on") passedOn();
  else if (command === "tested-in") testedIn(args[0]);
  else if (command === "saves") saves(args[0]);
  else if (command === "back") back(args[0]);
  else
    throw new Error(
      "Use cut, check, notes, decide, take, can-cut, gate, passed-on, tested-in, saves or back",
    );
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
