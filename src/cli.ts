#!/usr/bin/env node
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { CheckExecution } from "./check-runner.ts";
import { loadEvidenceInputs } from "./evidence-inputs.ts";
import { renderSummary } from "./summary.ts";

const USAGE = "repo-evidence run --config FILE --out DIR [--baseline run.json] [--product NAME] [--issues FILE]";

/** Exit codes: 0 when every check passed, 1 for CLI or setup errors, 2 when any check failed, timed out or was partial. */
const EXIT_INCOMPLETE_EVIDENCE = 2;
const EXIT_SETUP_ERROR = 1;

function parseArguments() {
  return parseArgs({
    allowPositionals: true,
    options: {
      issues: { type: "string" },
      config: { type: "string" },
      out: { type: "string" },
      baseline: { type: "string" },
      product: { type: "string" },
      help: { type: "boolean" },
    },
  });
}

/** Refuses an existing directory, so a run never overwrites or mixes with earlier evidence. */
function createRunDirectory(path: string) {
  mkdirSync(dirname(path), { recursive: true });
  mkdirSync(path);
}

function packageVersion() {
  return JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).version;
}

function main() {
  if (process.argv.length === 3 && process.argv[2] === "--version") return console.log(packageVersion());

  const { values, positionals } = parseArguments();
  if (values.help) return console.log(USAGE);
  if (positionals.join(" ") !== "run" || !values.config || !values.out)
    throw Error("Expected run --config FILE --out DIR");

  const configurationPath = resolve(values.config);
  const { selected, baseline, issues } = loadEvidenceInputs(configurationPath, values);
  const runDirectory = resolve(values.out);
  createRunDirectory(runDirectory);

  const results = selected.map((check) => {
    const execution = new CheckExecution(check, dirname(configurationPath), runDirectory);
    return execution.run(baseline.resultFor(check.id));
  });

  const snapshot = {
    generatedAt: new Date().toISOString(),
    issues: issues.filter((issue) => selected.some((check) => check.id === issue.check)),
    checks: results,
  };
  writeFileSync(join(runDirectory, "run.json"), `${JSON.stringify(snapshot, null, 2)}\n`);
  writeFileSync(join(runDirectory, "review.md"), renderSummary(results, issues, "shared"));
  const summary = renderSummary(results, issues, "local");
  writeFileSync(join(runDirectory, "summary.md"), summary);

  console.log(summary);
  if (results.some((result) => result.status !== "passed")) process.exitCode = EXIT_INCOMPLETE_EVIDENCE;
}

try {
  main();
} catch (error) {
  console.error((error as Error).message);
  process.exitCode = EXIT_SETUP_ERROR;
}
