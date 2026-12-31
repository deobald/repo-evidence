import { readFileSync } from "node:fs";
import { CheckDefinition } from "./check-definition.ts";
import type { CheckResult } from "./check-result.ts";
import { type IssueLink, parseIssueSnapshot } from "./issues.ts";

/** Everything a run reads before it starts: the selected checks, the baseline and the issue snapshot. */
export type EvidenceInputs = {
  selected: CheckDefinition[];
  baseline: Baseline;
  issues: IssueLink[];
};

/** The previous run's results, matched to the current checks by ID. */
export class Baseline {
  private readonly results: readonly CheckResult[];

  constructor(results: readonly CheckResult[]) {
    this.results = results;
  }

  static load(path?: string) {
    if (!path) return new Baseline([]);
    const results = readJson(path).checks;
    if (!Array.isArray(results)) throw Error("Invalid baseline");
    return new Baseline(results);
  }

  resultFor(id: string) {
    return this.results.find((result) => result.id === id);
  }
}

export function loadEvidenceInputs(
  configurationPath: string,
  options: { baseline?: string; issues?: string; product?: string },
): EvidenceInputs {
  const checks = CheckDefinition.parseAll(readJson(configurationPath).checks);
  const selected = checks.filter((check) => !options.product || check.product === options.product);
  if (!selected.length) throw Error("No matching checks");
  const baseline = Baseline.load(options.baseline);
  const allIds = new Set(checks.map((check) => check.id));
  const issues = options.issues ? parseIssueSnapshot(readJson(options.issues), allIds) : [];
  return { selected, baseline, issues };
}

function readJson(path: string) {
  return JSON.parse(readFileSync(path, "utf8"));
}
