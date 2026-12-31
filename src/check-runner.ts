import { constants, copyFileSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { compareWithBaseline } from "./baseline-comparison.ts";
import { runCheckCommand } from "./check-command.ts";
import type { CheckDefinition } from "./check-definition.ts";
import type { CheckResult } from "./check-result.ts";
import { inspectCheckout } from "./checkout.ts";
import { readReport } from "./reports/report-format.ts";

/** Files a check leaves in the run directory, named relative to it. */
type RunFiles = { log?: string; artifact?: string };

/**
 * Runs checks into one fresh run directory. A check's own failure is recorded in its result rather than thrown,
 * so that one broken check never hides the evidence of the others.
 */
export class CheckRunner {
  private readonly configurationDirectory: string;
  private readonly runDirectory: string;

  constructor(configurationDirectory: string, runDirectory: string) {
    this.configurationDirectory = configurationDirectory;
    this.runDirectory = runDirectory;
  }

  run(check: CheckDefinition, prior?: CheckResult): CheckResult {
    const directory = resolve(this.configurationDirectory, check.workingDirectory);
    const identity = {
      id: check.id,
      product: check.product,
      version: check.version,
      scope: check.scope.value,
      ...inspectCheckout(directory),
    };
    // Filled in as each file is written, so that a failed check still links to whatever it left behind.
    const files: RunFiles = {};
    try {
      const result: CheckResult = { ...identity, ...this.collectEvidence(check, directory, files), ...files };
      // A timed-out check measured nothing, so it carries no comparison at all.
      if (result.status === "timeout") return result;
      return { ...result, ...compareWithBaseline(result, prior) };
    } catch (error) {
      return { ...identity, status: "failed", metrics: {}, ...files, detail: (error as Error).message };
    }
  }

  private collectEvidence(check: CheckDefinition, directory: string, files: RunFiles) {
    const reportPath = this.reportPathFor(check, directory);
    const command = check.commandIn(this.runDirectory);
    if (command) {
      files.log = `${check.id}.log`;
      const outcome = runCheckCommand({
        argv: command,
        directory,
        logPath: join(this.runDirectory, files.log),
        reportPath,
        timeoutMs: check.timeoutMs,
      });
      if (outcome === "timeout") return { status: "timeout" as const, metrics: {} };
    }
    if (!reportPath) return { status: "passed" as const, metrics: {} };
    return this.importReport(check, reportPath, files);
  }

  private importReport(check: CheckDefinition, reportPath: string, files: RunFiles) {
    if (!statSync(reportPath).isFile()) throw Error("Missing report");
    files.artifact = `${check.id}.report`;
    const copy = join(this.runDirectory, files.artifact);
    // A command may already have written its report straight into the run directory under this name.
    if (reportPath !== copy) copyFileSync(reportPath, copy, constants.COPYFILE_EXCL);
    const evidence = readReport(check.formatFor(reportPath), readFileSync(copy, "utf8"), check.scope);
    const incomplete = evidence.incompleteReason !== undefined;
    return {
      status: incomplete ? ("partial" as const) : ("passed" as const),
      scope: evidence.scope.value,
      metrics: evidence.metrics,
      detail: evidence.incompleteReason,
    };
  }

  private reportPathFor(check: CheckDefinition, directory: string) {
    const report = check.reportPathIn(this.runDirectory);
    return report === undefined ? undefined : resolve(directory, report);
  }
}
