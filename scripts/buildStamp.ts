import { execFileSync } from "node:child_process";

import { version } from "../package.json";

type Revision = { sha: string; subject: string };
const fullSha = (value = "") => (/^[a-f0-9]{40}$/.test(value) ? value : undefined);

/**
 * `production` and the `preview/` branches hold copies, whose messages name the commit they were
 * made from (release.yml, preview.yml).
 */
export function identifyBuild(
  checkout: Revision | undefined,
  env: Readonly<Record<string, string | undefined>>,
) {
  const local = fullSha(checkout?.sha);
  const hosted = fullSha(env.VERCEL_GIT_COMMIT_SHA);
  const commit = local ?? hosted;
  const subject = local ? checkout!.subject : (env.VERCEL_GIT_COMMIT_MESSAGE ?? "");
  const release = /^Live: ([\da-f]{7})\b/.exec(subject)?.[1];
  const preview = /^Preview of (?:PR (\d+) at )?([\da-f]{40})$/.exec(subject);

  // A local checkout with stale provider metadata must never claim a deployment.
  const mismatch = !!(hosted && local && hosted !== local);
  const ref = env.VERCEL_GIT_COMMIT_REF ?? "";
  const branch = !mismatch && /^(?:main|master|production|preview\/pr-\d+)$/.test(ref) ? ref : null;
  const id = env.VERCEL_DEPLOYMENT_ID ?? "";
  const deployment = !mismatch && /^dpl_[a-zA-Z0-9_-]+$/.test(id) ? id : null;
  const channel = mismatch
    ? "unknown"
    : branch === "main" || branch === "master"
      ? "staging"
      : branch === "production"
        ? "production"
        : branch || preview || env.VERCEL_ENV === "preview"
          ? "preview"
          : env.VERCEL_ENV === "production"
            ? "production"
            : env.VERCEL === "1" || hosted || deployment
              ? "unknown"
              : "local";
  return {
    version,
    sha: commit ? (release ?? (preview?.[2] ?? commit).slice(0, 7)) : "unknown",
    build: { channel, branch, commit: commit ?? null, deployment },
    pullRequest: preview?.[1] ?? /^preview\/pr-(\d+)$/.exec(branch ?? "")?.[1] ?? null,
  };
}

function checkoutRevision(): Revision | undefined {
  try {
    const [sha, subject] = execFileSync("git", ["log", "-1", "--format=%H%n%s"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).split(/\r?\n/);
    return { sha, subject };
  } catch {
    return undefined;
  }
}

/** Release fields keep their existing meaning for the game and release workflow. */
export const buildStamp = identifyBuild(checkoutRevision(), process.env);
