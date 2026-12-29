import { describe, expect, it } from "vitest";

import { identifyBuild } from "../../scripts/buildStamp";

const master = "a".repeat(40);
const published = "b".repeat(40);

describe("build identity", () => {
  it("distinguishes the deployed copy from the release it names", () => {
    const staging = identifyBuild(
      { sha: master, subject: "Game" },
      {
        VERCEL_ENV: "preview",
        VERCEL_GIT_COMMIT_REF: "master",
        VERCEL_DEPLOYMENT_ID: "dpl_first",
      },
    );
    const live = identifyBuild(
      { sha: published, subject: "Live: aaaaaaa" },
      {
        VERCEL_GIT_COMMIT_REF: "production",
        VERCEL_DEPLOYMENT_ID: "dpl_second",
      },
    );
    expect(live.version).toBe(staging.version);
    expect(live.sha).toBe("aaaaaaa");
    expect(staging.sha).toBe(live.sha);
    expect(staging.build).toEqual({
      channel: "staging",
      branch: "master",
      commit: master,
      deployment: "dpl_first",
    });
    expect(live.build).toEqual({
      channel: "production",
      branch: "production",
      commit: published,
      deployment: "dpl_second",
    });
  });
  it.each(["main", "master"])("calls the site that %s builds staging", (branch) => {
    const env = { VERCEL_GIT_COMMIT_SHA: master, VERCEL_GIT_COMMIT_REF: branch };
    expect(identifyBuild(undefined, env).build).toMatchObject({ channel: "staging", branch });
  });
  it("uses hosting metadata without git and distinguishes a rebuild of one ref", () => {
    const env = {
      VERCEL_GIT_COMMIT_SHA: published,
      VERCEL_GIT_COMMIT_MESSAGE: "Live: aaaaaaa",
      VERCEL_GIT_COMMIT_REF: "production",
    };
    expect(identifyBuild(undefined, env)).toMatchObject({
      sha: "aaaaaaa",
      build: { commit: published },
    });
    const trial = { VERCEL_GIT_COMMIT_SHA: master, VERCEL_GIT_COMMIT_REF: "preview/pr-633" };
    const first = identifyBuild(undefined, { ...trial, VERCEL_DEPLOYMENT_ID: "dpl_A" }).build;
    const next = identifyBuild(undefined, { ...trial, VERCEL_DEPLOYMENT_ID: "dpl_B" }).build;
    expect(first.channel).toBe("preview");
    expect(first.commit).toBe(next.commit);
    expect(first.deployment).not.toBe(next.deployment);
  });
  it.each([
    [`Preview of PR 672 at ${published}`, {}, "672"],
    [`Preview of ${published}`, { VERCEL_GIT_COMMIT_REF: "preview/pr-672" }, "672"],
    [`Preview of ${published}`, {}, null],
  ])("names a preview after the commit it shows: %s, %j", (subject, env, pullRequest) => {
    const stamp = identifyBuild({ sha: master, subject }, { VERCEL: "1", ...env });
    expect(stamp).toMatchObject({
      sha: "bbbbbbb",
      pullRequest,
      build: { channel: "preview", commit: master },
    });
  });
  it("takes no other commit's message for a preview", () => {
    const subject = `Preview of ${published} fixed`;
    expect(identifyBuild({ sha: master, subject }, {})).toMatchObject({
      sha: "aaaaaaa",
      pullRequest: null,
      build: { channel: "local" },
    });
  });
  it("keeps an actual checkout separate from mismatched provider data", () => {
    expect(
      identifyBuild(
        { sha: master, subject: "Local checkout" },
        {
          VERCEL_GIT_COMMIT_SHA: published,
          VERCEL_GIT_COMMIT_REF: "production",
          VERCEL_DEPLOYMENT_ID: "dpl_other",
        },
      ).build,
    ).toEqual({ channel: "unknown", branch: null, commit: master, deployment: null });
  });
  it("does not publish arbitrary ref, message or invalid metadata in the document", () => {
    expect(
      identifyBuild(undefined, {
        VERCEL: "1",
        VERCEL_GIT_COMMIT_SHA: "abc",
        VERCEL_GIT_COMMIT_REF: "private/team",
        VERCEL_GIT_COMMIT_MESSAGE: "Live: aaaaaaa",
        VERCEL_DEPLOYMENT_ID: 'dpl_">',
      }),
    ).toMatchObject({
      sha: "unknown",
      build: { channel: "unknown", commit: null, branch: null, deployment: null },
    });
    expect(identifyBuild(undefined, {}).build.channel).toBe("local");
  });
});
