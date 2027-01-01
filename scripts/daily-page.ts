/**
 * Makes one page of what is being worked on, what comes next, the rest of the backlog and what
 * came in during the last 24 hours. The Daily page workflow runs it every morning:
 *
 *   node scripts/daily-page.ts daily.html daily.md
 *
 * It only reads: the backlog files in this checkout, and pull requests, checks and releases from
 * GitHub. Everything on the page is public already.
 */
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const STATUS = "_bmad-output/implementation-artifacts/sprint-status.yaml";
const STORIES = "_bmad-output/planning-artifacts/epics.md";
const ORDER = "docs/legends-3x-handoff.md";
const NEXT_UP = 15;
const DAY = 24 * 60 * 60 * 1000;

export interface Story {
  id: string;
  epic: number;
  title: string;
  status: string;
  priority: string;
  about: string;
  isSetAside: boolean;
}

export interface Backlog {
  stories: Story[];
  epics: { number: number; title: string }[];
}

/** Reads the stories. `status` is as regular as a table, so this needs no YAML library. */
export const readBacklog = (status: string, texts: string): Backlog => {
  const titles = new Map(
    [...texts.matchAll(/^### Story (\d+\.\d+): (.+)$/gm)].map(([, id, title]) => [id, title]),
  );
  const epics = [...texts.matchAll(/^## Epic (\d+): (.+)$/gm)].map(([, number, title]) => ({
    number: Number(number),
    title,
  }));
  const listed = status.split(/^development_status:$/m)[1] ?? "";
  const stories = [...listed.matchAll(/^ {2}(\d+)-(\d+)-[\w.-]+:\n((?: {4}.+\n?)+)/gm)].map(
    ([, epic, number, fields]): Story => {
      const field = (name: string) =>
        new RegExp(`^ {4}${name}: "?(.*?)"?$`, "m").exec(fields)?.[1] ?? "";
      const id = `${epic}.${number}`;
      const about = field("description")
        .replace(/\\(["\\])/g, "$1")
        .replace(/^Story [\d.]+: /, "");
      return {
        id,
        epic: Number(epic),
        title: titles.get(id) ?? about,
        status: field("status"),
        priority: field("priority"),
        about,
        isSetAside: /^(PAUSED|LATER)\b/.test(about),
      };
    },
  );
  // Better no page than one that quietly leaves work out.
  const keys = listed.match(/^\s+["']?\d+-\d+-[^:]*:/gm)?.length ?? 0;
  if (stories.length === 0 || stories.length !== keys || stories.some((one) => !one.status))
    throw new Error(`${STATUS} isn't written the way this script reads it.`);
  const lost = stories.find(({ epic }) => !epics.some(({ number }) => number === epic));
  if (lost) throw new Error(`${STORIES} has no heading "## Epic ${lost.epic}: ".`);
  return { stories, epics };
};

/** The numbers of all stories in the ranked list, in its order. */
export const rankedIds = (handoff: string): string[] => {
  const section = handoff.split(/^## Current order$/m)[1]?.split(/^## /m)[0] ?? "";
  // Not a release's number (3.8.0) or a file.
  return [...new Set(section.match(/(?<![\w.])\d{1,2}\.\d{1,2}(?![\w]|\.\d)/g) ?? [])];
};

const isStarted = ({ status }: Story): boolean => ["in-progress", "review"].includes(status);

/** Stories that can be picked up, by priority and then by the ranked list. */
export const comingUp = (stories: Story[], ranked: string[]): Story[] => {
  const place = ({ id }: Story) => (ranked.includes(id) ? ranked.indexOf(id) : ranked.length);
  return stories
    .filter((one) => one.status !== "done" && !isStarted(one) && !one.isSetAside)
    .sort((a, b) => (a.priority || "P4").localeCompare(b.priority || "P4") || place(a) - place(b));
};

export interface Pull {
  number: number;
  title: string;
  html_url: string;
  draft: boolean;
  base: { ref: string; repo: { full_name: string } };
  /** A fork can be gone. */
  head: { ref: string; sha: string; repo: { full_name: string } | null };
  merged_at: string | null;
}

/** A fork's branch can have the name of one of ours, such as master. */
const isOurs = ({ head, base }: Pull) => head.repo?.full_name === base.repo.full_name;

/** Nothing is above master, also when master itself is being brought into another branch. */
const goesInto = (one: Pull, above: Pull) =>
  one.base.ref !== "master" && isOurs(above) && one.base.ref === above.head.ref;

/** Every open pull request, the ones for master first, each followed by those that go into it. */
export const inBatches = (pulls: Pull[]): { pull: Pull; depth: number }[] => {
  const rank = ({ base }: Pull) => ["next", "master"].indexOf(base.ref);
  const sorted = [...pulls].sort((a, b) => rank(b) - rank(a) || a.number - b.number);
  // Branches can go into each other, so each pull request is listed where it is met first.
  const depths = new Map<Pull, number>();
  const list = (pull: Pull, depth: number): void => {
    if (depths.has(pull)) return;
    depths.set(pull, depth);
    pulls.filter((one) => goesInto(one, pull)).forEach((one) => list(one, depth + 1));
  };
  sorted
    .filter((one) => !pulls.some((above) => goesInto(one, above)))
    .forEach((pull) => list(pull, 0));
  sorted.forEach((pull) => list(pull, 0));
  return [...depths].map(([pull, depth]) => ({ pull, depth }));
};

export interface Row {
  text: string;
  url?: string;
  note?: string;
  depth?: number;
}
export interface Section {
  title: string;
  about?: string;
  rows: Row[];
  /** Shut until somebody opens it. */
  isFolded?: boolean;
  empty?: string;
}
export interface Page {
  title: string;
  about: string;
  sections: Section[];
}

/** Titles come from anybody who opens a pull request. */
const html = (text: string): string =>
  text.replace(/[&<>"']/g, (sign) => `&#${sign.charCodeAt(0)};`);
const markdown = (text: string): string =>
  text
    .replace(/\s+/g, " ")
    .replace(/[\\`*_{}[\]()#+!|<>~@&:-]/g, (sign) => `&#${sign.charCodeAt(0)};`);

export const asMarkdown = ({ title, about, sections }: Page): string => {
  const line = ({ text, url, note, depth = 0 }: Row) =>
    `${"  ".repeat(depth)}- ${url ? `[${markdown(text)}](${url})` : markdown(text)}` +
    (note ? `<br>${markdown(note)}` : "");
  const body = sections.map((one) => {
    const rows = one.rows.map(line).join("\n") || (one.empty ?? "Nothing.");
    const inside = [one.about && markdown(one.about), rows].filter(Boolean).join("\n\n");
    return one.isFolded
      ? `<details><summary>${html(one.title)}</summary>\n\n${inside}\n\n</details>`
      : `## ${markdown(one.title)}\n\n${inside}`;
  });
  return `# ${markdown(title)}\n\n${markdown(about)}\n\n${body.join("\n\n")}\n`;
};

const STYLE = `
:root { color-scheme: light dark; --ink: #1c2733; --soft: #55636f; --line: #d5dce2; --page: #f6f8fa; --link: #0b5cad; }
@media (prefers-color-scheme: dark) { :root { --ink: #e8edf2; --soft: #a3b0bc; --line: #33414e; --page: #131a21; --link: #83bdf5; } }
body { margin: 0 auto; max-width: 46rem; padding: 1.5rem 1rem 4rem; background: var(--page); color: var(--ink); font: 1rem/1.5 system-ui, sans-serif; overflow-wrap: anywhere; }
h1 { font-size: 1.6rem; line-height: 1.2; margin: 0; }
h2 { font-size: 1.2rem; margin: 2.2rem 0 .25rem; }
p, small { color: var(--soft); margin: .25rem 0; }
ul { list-style: none; margin: .5rem 0 0; padding: 0; }
li { border-top: 1px solid var(--line); padding: .6rem 0; }
small { display: block; font-size: .875rem; }
a { color: var(--link); }
details { border-top: 1px solid var(--line); }
summary { cursor: pointer; padding: .7rem 0; }
details li { padding-left: 1rem; }
`;

export const asHtml = ({ title, about, sections }: Page): string => {
  const line = ({ text, url, note, depth = 0 }: Row) =>
    `<li${depth ? ` style="padding-left:${depth * 1.25}rem"` : ""}>` +
    (url ? `<a href="${html(url)}">${html(text)}</a>` : html(text)) +
    `${note ? `<small>${html(note)}</small>` : ""}</li>`;
  const body = sections.map((one) => {
    const rows = one.rows.length
      ? `<ul>${one.rows.map(line).join("\n")}</ul>`
      : `<p>${html(one.empty ?? "Nothing.")}</p>`;
    const inside = `${one.about ? `<p>${html(one.about)}</p>` : ""}${rows}`;
    return one.isFolded
      ? `<details><summary>${html(one.title)}</summary>${inside}</details>`
      : `<h2>${html(one.title)}</h2>${inside}`;
  });
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${html(title)}</title>
<style>${STYLE}</style>
</head>
<body>
<h1>${html(title)}</h1>
<p>${html(about)}</p>
${body.join("\n")}
</body>
</html>
`;
};

export interface Check {
  id: number;
  name: string;
  status: string;
  conclusion: string | null;
}

/** What the required checks say about a pull request, in a few words. */
export const checksIn = (required: string[], checks: Check[]): string => {
  const newest = required.map(
    (name) => checks.filter((one) => one.name === name).sort((a, b) => b.id - a.id)[0],
  );
  const known = newest.filter(Boolean);
  const red = known.filter(({ conclusion }) => ["failure", "timed_out"].includes(conclusion ?? ""));
  if (red.length > 0) return `checks red: ${red.map(({ name }) => name).join(", ")}`;
  if (known.length === 0) return "no checks yet";
  // A check shows up only when it starts, so one that waits for another counts as running too.
  if (checks.some(({ status }) => status !== "completed")) return "checks running";
  return newest.every((one) => one?.conclusion === "success")
    ? "checks green"
    : "not all checks have run";
};

const count = (many: number, one: string, more: string): string =>
  `${many} ${many === 1 ? one : more}`;

export interface Facts {
  backlog: Backlog;
  ranked: string[];
  open: { pull: Pull; checks: string }[];
  merged: Pull[];
  releases: { name: string; html_url: string }[];
  storiesAt: string;
  now: Date;
}

export const makePage = (facts: Facts): Page => {
  const { backlog, ranked, open, merged, releases, storiesAt, now } = facts;
  const { stories, epics } = backlog;
  const checks = new Map(open.map((one) => [one.pull, one.checks]));
  const row = ({ id, title, priority, about }: Story): Row => ({
    text: `${id} ${title}`,
    note: [priority, about === title ? "" : about].filter(Boolean).join(". "),
  });
  const into = (one: Pull): string => {
    if (["master", "next"].includes(one.base.ref)) return one.base.ref;
    const above = open.find(({ pull }) => goesInto(one, pull));
    return above ? `#${above.pull.number}` : one.base.ref;
  };
  const next = comingUp(stories, ranked);
  const [top, later] = [next.slice(0, NEXT_UP), next.slice(NEXT_UP)];
  const started = stories.filter((one) => isStarted(one) && !one.isSetAside);
  const setAside = stories.filter((one) => one.isSetAside && one.status !== "done");
  const day = now.toLocaleString("en-US", {
    timeZone: "America/New_York",
    dateStyle: "long",
    timeStyle: "short",
  });
  return {
    title: "BlipIt Legends today",
    about: `${day} ET. ${count(open.length, "open pull request", "open pull requests")}, ${count(started.length, "story", "stories")} started, ${count(next.length, "story", "stories")} waiting, ${stories.filter(({ status }) => status === "done").length} of ${stories.length} done.`,
    sections: [
      {
        title: "In flight: pull requests",
        about: "Those for master first. An indented one goes into the one above it.",
        rows: inBatches(open.map(({ pull }) => pull)).map(({ pull, depth }) => ({
          text: `#${pull.number} ${pull.title}`,
          url: pull.html_url,
          depth,
          note: [
            pull.draft ? "Draft" : "Ready",
            `into ${into(pull)}`,
            // Only these two branches have checks.
            ["master", "next"].includes(pull.base.ref) ? checks.get(pull) : "",
          ]
            .filter(Boolean)
            .join(", "),
        })),
      },
      {
        title: "Next",
        about: "Not started yet, by priority and then in the order of the ranked list.",
        rows: top.map(row),
      },
      {
        title: "Released in the last 24 hours",
        rows: releases.map(({ name, html_url }) => ({ text: name, url: html_url })),
        empty: "No release.",
      },
      {
        title: "Merged in the last 24 hours",
        rows: merged.map((pull) => ({
          text: `#${pull.number} ${pull.title}`,
          url: pull.html_url,
          note: `into ${pull.base.ref}`,
        })),
      },
      {
        title: `Started stories (${started.length})`,
        about: "Some only wait for a last check.",
        rows: started.map(row),
        isFolded: true,
      },
      { title: "The rest of the backlog, by epic", about: storiesAt, rows: [], empty: " " },
      ...epics.flatMap(({ number, title }): Section[] => {
        const waiting = later.filter(({ epic }) => epic === number);
        const all = stories.filter(({ epic }) => epic === number);
        const done = all.filter(({ status }) => status === "done").length;
        if (waiting.length === 0) return [];
        return [
          {
            title: `Epic ${number}: ${title} (${waiting.length} waiting, ${done} of ${all.length} done)`,
            rows: waiting.map(row),
            isFolded: true,
          },
        ];
      }),
      { title: `Set aside for now (${setAside.length})`, rows: setAside.map(row), isFolded: true },
    ],
  };
};

const github = <T>(path: string): T =>
  JSON.parse(execFileSync("gh", ["api", path], { encoding: "utf8", maxBuffer: 1 << 28 })) as T;

const everyPage = <T>(path: string, goOn: (last: T[]) => boolean = () => true): T[] => {
  const all: T[] = [];
  for (let page = 1; ; page++) {
    const found = github<T[]>(`${path}&per_page=100&page=${page}`);
    all.push(...found);
    if (found.length < 100 || !goOn(found)) return all;
  }
};

const main = (htmlFile: string, markdownFile: string): void => {
  const repo = `repos/${process.env.GH_REPO}`;
  const now = new Date();
  const since = new Date(now.getTime() - DAY).toISOString();
  interface Rule {
    parameters?: { required_status_checks?: { context: string }[] };
  }
  const required = github<Rule[]>(`${repo}/rules/branches/master`).flatMap(
    ({ parameters }) => parameters?.required_status_checks?.map(({ context }) => context) ?? [],
  );
  const open = everyPage<Pull>(`${repo}/pulls?state=open`).map((pull) => {
    if (!["master", "next"].includes(pull.base.ref)) return { pull, checks: "" };
    const runs = github<{ check_runs: Check[] }>(
      `${repo}/commits/${pull.head.sha}/check-runs?per_page=100`,
    ).check_runs;
    return { pull, checks: checksIn(required, runs) };
  });
  const closed = everyPage<Pull & { updated_at: string }>(
    `${repo}/pulls?state=closed&sort=updated&direction=desc`,
    (last) => last[last.length - 1].updated_at > since,
  );
  interface Release {
    name: string;
    html_url: string;
    published_at: string | null;
  }
  const page = makePage({
    backlog: readBacklog(readFileSync(STATUS, "utf8"), readFileSync(STORIES, "utf8")),
    ranked: rankedIds(readFileSync(ORDER, "utf8")),
    open,
    merged: closed
      .filter(({ merged_at }) => merged_at && merged_at > since)
      .sort((a, b) => b.merged_at!.localeCompare(a.merged_at!)),
    releases: github<Release[]>(`${repo}/releases?per_page=20`).filter(
      ({ published_at }) => published_at && published_at > since,
    ),
    storiesAt: `What each story is: ${STORIES}`,
    now,
  });
  writeFileSync(htmlFile, asHtml(page));
  writeFileSync(markdownFile, asMarkdown(page));
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main(process.argv[2], process.argv[3]);
