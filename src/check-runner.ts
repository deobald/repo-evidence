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

/** One execution owns the paths of its outputs, including any left behind on failure. */
export class CheckExecution {
  private readonly check: CheckDefinition;
  private readonly directory: string;
  private readonly runDirectory: string;
  private readonly files: RunFiles = {};

  constructor(check: CheckDefinition, configurationDirectory: string, runDirectory: string) {
    this.check = check;
    this.directory = resolve(configurationDirectory, check.workingDirectory);
    this.runDirectory = runDirectory;
  }

  run(prior?: CheckResult): CheckResult {
    const { id, product, version, scope } = this.check;
    const identity = { id, product, version, scope: scope.value, ...inspectCheckout(this.directory) };
    try {
      const evidence = this.collectEvidence();
      const result: CheckResult = { ...identity, ...evidence, ...this.files };
      if (result.status === "timeout") return result;
      return { ...result, ...compareWithBaseline(result, prior) };
    } catch (error) {
      return { ...identity, status: "failed", metrics: {}, ...this.files, detail: (error as Error).message };
    }
  }

  private collectEvidence() {
    const report = this.check.reportPathIn(this.runDirectory);
    const reportPath = report === undefined ? undefined : resolve(this.directory, report);
    const command = this.check.commandIn(this.runDirectory);
    if (command && this.execute(command, reportPath) === "timeout") return { status: "timeout" as const, metrics: {} };
    if (!reportPath) return { status: "passed" as const, metrics: {} };
    return this.importReport(reportPath);
  }

  private execute(argv: string[], reportPath?: string) {
    this.files.log = `${this.check.id}.log`;
    return runCheckCommand({
      argv,
      directory: this.directory,
      logPath: join(this.runDirectory, this.files.log),
      reportPath,
      timeoutMs: this.check.timeoutMs,
    });
  }

  private importReport(reportPath: string) {
    const check = this.check;
    if (!statSync(reportPath).isFile()) throw Error("Missing report");
    this.files.artifact = `${check.id}.report`;
    const copy = join(this.runDirectory, this.files.artifact);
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
}
