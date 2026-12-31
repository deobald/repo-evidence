#!/usr/bin/env node
import { mkdirSync, readFileSync as readPackage, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { EvidenceRun } from "./check.ts";
import { loadInputs } from "./config.ts";
import { markdown } from "./markdown.ts";

async function main() {
  if (process.argv.length === 3 && process.argv[2] === "--version")
    return console.log(JSON.parse(readPackage(new URL("../package.json", import.meta.url), "utf8")).version);

  const { values, positionals } = parseArgs({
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
  if (values.help)
    return console.log(
      "repo-evidence run --config FILE --out DIR [--baseline run.json] [--product NAME] [--issues FILE]",
    );
  if (positionals.join(" ") !== "run" || !values.config || !values.out)
    throw Error("Expected run --config FILE --out DIR");

  const config = resolve(values.config);
  const { selected, prior, issues } = loadInputs(config, values);
  const out = resolve(values.out);
  mkdirSync(dirname(out), { recursive: true });
  mkdirSync(out);

  const run = new EvidenceRun(dirname(config), out);
  const results = selected.map((check) =>
    run.run(
      check,
      prior.find((result) => result.id === check.id),
    ),
  );

  const snapshot = {
    generatedAt: new Date().toISOString(),
    issues: issues.filter((issue) => selected.some((check) => check.id === issue.check)),
    checks: results,
  };
  writeFileSync(join(out, "run.json"), `${JSON.stringify(snapshot, null, 2)}\n`);

  const summary = markdown(results, issues);
  writeFileSync(join(out, "review.md"), markdown(results, issues, true));
  writeFileSync(join(out, "summary.md"), summary);

  console.log(summary);
  if (results.some((c) => c.status !== "passed")) process.exitCode = 2;
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
