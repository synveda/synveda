#!/usr/bin/env node
// This is the only branch-protection check. Missing evidence fails closed.
import { resolve } from "node:path";
import { stages } from "./ci-select.mjs";
import { runJobs } from "./github-api.mjs";

export const requiredJobs = {
  "build-test": "rust",
  "postgres-compatibility": "rust",
  "database-acceptance": "rust",
  typescript: "typescript",
  sdk: "sdk",
  replay: "replay",
  eval: "eval",
  demo: "demo",
  deploy: "deploy",
  docker: "docker",
  helm: "helm",
  "helm-operations": "helm",
  cli: "cli",
};

export const cliTargets = [
  "darwin-arm64", "darwin-x86_64", "linux-arm64", "linux-x86_64", "windows-arm64", "windows-x86_64",
];

// Hosted macOS runners are scarce: a darwin leg GitHub never started is the
// one gap tolerated here, unless an earlier attempt of it ran and failed.
// cliJobs holds every attempt of every CLI leg.
const cliLeg = (target) => `CLI / ${target}`;
const darwinLegs = new Set(cliTargets.filter((target) => target.startsWith("darwin-")).map(cliLeg));
const isUnassigned = (job) =>
  darwinLegs.has(job.name) && job.conclusion === "cancelled" && !job.runner_name && !job.steps?.length;
const cliLegs = JSON.stringify(cliTargets.map(cliLeg).sort());
/** The darwin legs excused for never receiving a runner; empty when nothing may be excused. */
export function unassignedDarwinLegs(cliJobs) {
  const latest = Object.values(Object.groupBy(cliJobs, (job) => job.name))
    .map((attempts) => attempts.reduce((newest, job) => (job.run_attempt > newest.run_attempt ? job : newest)));
  const excusable = JSON.stringify(latest.map((job) => job.name).sort()) === cliLegs &&
    latest.every((job) => job.conclusion === "success" || isUnassigned(job)) &&
    !cliJobs.some((job) => darwinLegs.has(job.name) && job.conclusion !== "success" && !isUnassigned(job));
  return excusable ? latest.filter(isUnassigned).map((job) => job.name).sort() : [];
}

export function ciResult(needs, cliJobs = []) {
  const errors = [];
  const expected = [
    "changes",
    "check",
    "licences",
    ...Object.keys(requiredJobs),
  ].sort();
  if (JSON.stringify(Object.keys(needs).sort()) !== JSON.stringify(expected))
    errors.push("CI Result needs list differs from the required job inventory");
  for (const job of ["changes", "check", "licences"]) {
    if (needs[job]?.result !== "success")
      errors.push(
        `${job}: expected success, got ${needs[job]?.result ?? "missing"}`,
      );
  }
  const selected = needs.changes?.outputs ?? {};
  for (const stage of stages)
    if (!["true", "false"].includes(selected[stage]))
      errors.push(`invalid selection: ${stage}`);
  for (const [job, stage] of Object.entries(requiredJobs)) {
    const result = needs[job]?.result;
    if (result === "success") continue;
    if (result === "skipped" && selected[stage] === "false") continue;
    if (job === "cli" && result === "abandoned" && selected.cli === "true" && unassignedDarwinLegs(cliJobs).length)
      continue;
    errors.push(
      `${job}: required=${selected[stage] ?? "unknown"}, result=${result ?? "missing"}`,
    );
  }
  return errors;
}

// Without the legs nothing is excused, so a failed read still fails closed.
function cliRunJobs() {
  const { GITHUB_REPOSITORY: repository, GITHUB_RUN_ID: runId } = process.env;
  try {
    if (!/^[\w.-]+\/[\w.-]+$/.test(repository ?? "") || !/^\d+$/.test(runId ?? ""))
      throw new Error("this run's repository and id are unset");
    return runJobs(repository, runId, "all").filter((job) => job.name.startsWith("CLI / "));
  } catch (error) {
    console.error(`CI Result could not read the CLI legs: ${error.message}`);
    return [];
  }
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  try {
    const needs = JSON.parse(process.env.CI_NEEDS ?? "{}");
    const cliJobs = ["success", "skipped"].includes(needs.cli?.result) ? [] : cliRunJobs();
    const errors = ciResult(needs, cliJobs);
    if (errors.length) throw new Error(errors.join("\n"));
    const excused = unassignedDarwinLegs(cliJobs);
    if (excused.length)
      console.log(`::warning::CI Result excused ${excused.join(", ")}, which never received a hosted runner; Release still requires every leg.`);
    console.log(
      "CI Result: all selected checks passed; every skip was expected.",
    );
  } catch (error) {
    console.error(`CI Result failed: ${error.message}`);
    process.exitCode = 1;
  }
}
