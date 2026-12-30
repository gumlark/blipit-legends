import { describe, expect, it } from "vitest";

import {
  asHtml,
  asMarkdown,
  checksIn,
  comingUp,
  inBatches,
  makePage,
  type Pull,
  rankedIds,
  readBacklog,
} from "../../scripts/daily-page";

const STATUS = `# in-progress: somebody is on it
development_status:
  epic-1:
    status: in-progress
    description: "First"

  1-1-done-already:
    status: done
    description: "Story 1.1: PR 1"

  1-2-somebody-is-on-it:
    status: in-progress
    priority: P1
    description: "Story 1.2: Half of it"

  1-3-later-in-the-list:
    status: backlog
    priority: P2
    description: "Story 1.3: Can start"

  1-4-put-aside:
    status: backlog
    priority: P1
    description: "PAUSED. Until the owner says so"

  2-1-first-in-the-list:
    status: ready-for-dev
    priority: P2
    description: "Story 2.1: A \\"quoted\\" word"

  2-2-most-urgent:
    status: backlog
    priority: P1
    description: "Story 2.2: Now"
`;
const STORIES = `## Epic 1: One
### Story 1.1: Done already
### Story 1.2: Somebody is on it
### Story 1.3: Later in the list
### Story 1.4: Put aside
## Epic 2: Two
### Story 2.1: First in the list
### Story 2.2: Most urgent
`;
const ORDER = `## Current order
| 1 | After 3.8.0 | 2.1 |
| 2 | More | 1.2, 1.3 |
## Older
| 1 | 2.2 |
`;

const pull = (number: number, from: string, into: string, more: Partial<Pull> = {}): Pull => ({
  number,
  title: `Pull ${number}`,
  html_url: `https://github.com/o/r/pull/${number}`,
  draft: false,
  merged_at: null,
  base: { ref: into, repo: { full_name: "o/r" } },
  head: { ref: from, sha: `${number}`, repo: { full_name: "o/r" } },
  ...more,
});

describe("the backlog on the daily page", () => {
  it("lists what can be picked up, by priority and then by the ranked list", () => {
    const { stories } = readBacklog(STATUS, STORIES);
    expect(comingUp(stories, rankedIds(ORDER)).map(({ id }) => id)).toEqual(["2.2", "2.1", "1.3"]);
    expect(stories.find(({ id }) => id === "2.1")).toMatchObject({
      title: "First in the list",
      about: 'A "quoted" word',
    });
  });

  it("takes no release for a story", () => {
    expect(rankedIds(ORDER)).toEqual(["2.1", "1.2", "1.3"]);
  });

  it("refuses a file it can only read in part", () => {
    const broken = STATUS.replace("    status: ready-for-dev\n", "    state: ready\n");
    expect(() => readBacklog(broken, STORIES)).toThrow("isn't written the way");
    expect(() => readBacklog("", STORIES)).toThrow("isn't written the way");
    for (const key of ["    1-3-later-in-the-list:", '  "1-3-later-in-the-list":'])
      expect(() => readBacklog(STATUS.replace("  1-3-later-in-the-list:", key), STORIES)).toThrow(
        "isn't written the way",
      );
    expect(() => readBacklog(STATUS, STORIES.replace("Epic 2:", "Epic 2 -"))).toThrow(
      'no heading "## Epic 2: "',
    );
  });
});

describe("the pull requests on the daily page", () => {
  it("puts each one under the one it goes into", () => {
    const all = [
      pull(5, "piece", "batch"),
      pull(4, "batch", "next"),
      pull(3, "alone", "some-branch"),
      pull(2, "next", "master"),
      pull(1, "fix", "master"),
    ];
    expect(inBatches(all).map(({ pull: { number }, depth }) => [number, depth])).toEqual([
      [1, 0],
      [2, 0],
      [4, 1],
      [5, 2],
      [3, 0],
    ]);
  });

  it("leaves none out when two go into each other's branch", () => {
    const crossed = [pull(1, "next", "master"), pull(2, "master", "next"), pull(3, "a", "next")];
    expect(inBatches(crossed).map(({ pull: { number }, depth }) => [number, depth])).toEqual([
      [1, 0],
      [2, 1],
      [3, 1],
    ]);
    const others = inBatches([pull(4, "a", "b"), pull(5, "b", "a")]);
    expect(others.map(({ pull: { number } }) => number)).toEqual([4, 5]);
    const below = inBatches([pull(6, "a", "master"), pull(7, "b", "a"), pull(8, "a", "b")]);
    expect(below.map(({ pull: { number } }) => number)).toEqual([6, 7, 8]);
  });

  it("isn't fooled by a fork whose branch is called master", () => {
    const fork = pull(9, "master", "master");
    fork.head.repo = { full_name: "someone/r" };
    const gone = pull(8, "next", "master");
    gone.head.repo = null;
    const listed = inBatches([fork, gone, pull(7, "a", "master"), pull(6, "b", "next")]);
    expect(listed.map(({ pull: { number }, depth }) => [number, depth])).toEqual([
      [7, 0],
      [8, 0],
      [9, 0],
      [6, 0],
    ]);
  });

  it("says in a few words how the checks stand", () => {
    const job = (name: string, status: string, conclusion: string | null = null) => ({
      name,
      status,
      conclusion,
      id: 1,
    });
    const good = job("build", "completed", "success");
    const say = (...jobs: ReturnType<typeof job>[]) => checksIn(["build", "lint"], jobs);
    expect(say(good, job("lint", "completed", "success"))).toBe("checks green");
    expect(say(good, job("lint", "completed", "failure"))).toBe("checks red: lint");
    const again = { ...job("lint", "completed", "success"), id: 2 };
    expect(say(good, again, job("lint", "completed", "failure"))).toBe("checks green");
    expect(say(good, job("lint", "in_progress"))).toBe("checks running");
    expect(say(good, job("tests before lint", "in_progress"))).toBe("checks running");
    expect(say(good, job("lint", "completed", "skipped"))).toBe("not all checks have run");
    expect(say()).toBe("no checks yet");
  });
});

describe("the daily page", () => {
  const evil = pull(1, "x", "master", {
    title: `<img src=x onerror=alert(1)> [link](https://bad.example) @someone`,
  });
  const page = makePage({
    backlog: readBacklog(STATUS, STORIES),
    ranked: rankedIds(ORDER),
    open: [{ pull: evil, checks: "checks green" }],
    merged: [],
    releases: [],
    storiesAt: "What each story is: epics.md",
    now: new Date("2026-12-30T12:17:00Z"),
  });

  it("names the pull request that another goes into", () => {
    const fork = pull(1, "batch", "next");
    fork.head.repo = { full_name: "someone/r" };
    const [flight] = makePage({
      backlog: readBacklog(STATUS, STORIES),
      ranked: [],
      open: [fork, pull(2, "batch", "next"), pull(3, "piece", "batch")].map((one) => ({
        pull: one,
        checks: "checks green",
      })),
      merged: [],
      releases: [],
      storiesAt: "",
      now: new Date(),
    }).sections;
    expect(flight.rows.map(({ note }) => note)).toEqual([
      "Ready, into next, checks green",
      "Ready, into next, checks green",
      "Ready, into #2",
    ]);
  });

  it("counts, and gives the time in New York", () => {
    expect(page.about).toMatch(/^December 30, 2026 at 7:17\sAM ET\. 1 open pull request, /);
    expect(page.about).toContain("1 story started, 3 stories waiting, 1 of 6 done.");
  });

  it("shows a title as text, whatever is in it", () => {
    expect(asHtml(page)).not.toContain("<img");
    const text = asMarkdown(page);
    for (const live of ["<img", "](https://bad.example)", "@someone"])
      expect(text).not.toContain(live);
    expect(text).toContain("](https://github.com/o/r/pull/1)");
  });
});
