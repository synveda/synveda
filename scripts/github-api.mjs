// Read-only GitHub API calls through the gh CLI, shared by the CI gates.
import { execFileSync } from "node:child_process";

export const githubApi = (endpoint) =>
  JSON.parse(
    execFileSync("gh", ["api", "--paginate", "--slurp", endpoint], {
      encoding: "utf8",
      timeout: 60000,
      maxBuffer: 64 * 1024 * 1024,
    }),
  );

/** Jobs of one workflow run: the latest attempt of each, or every attempt. */
export const runJobs = (repository, runId, filter = "latest") =>
  githubApi(`repos/${repository}/actions/runs/${runId}/jobs?filter=${filter}&per_page=100`)
    .flatMap((page) => page.jobs);
