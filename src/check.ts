import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { constants, copyFileSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { execute } from "./command.ts";
import { compare } from "./comparison.ts";
import { extract } from "./report.ts";

export type Check = {
  id: string;
  product?: string;
  cwd?: string;
  version?: string;
  command?: string[];
  timeoutMs?: number;
  report?: string;
  format?: "orm-analyzer" | "panopticode" | "artifact" | "metrics";
};

type Metrics = Record<string, number>;

export type Result = {
  id: string;
  product: string;
  status: "passed" | "failed" | "partial" | "timeout";
  revision: string | null;
  dirty: boolean | null;
  scope: string;
  metrics: Metrics;
  delta?: Metrics;
  detail?: string;
  artifact?: string;
  log?: string;
  version?: string;
  conclusion?: string;
};

function git(cwd: string, ...args: string[]) {
  try {
    return execFileSync("git", args, {
      cwd,
      stdio: ["ignore", "pipe", "ignore"],
      encoding: "utf8",
    }).trim();
  } catch {
    return null;
  }
}

export class EvidenceRun {
  readonly configDir: string;
  readonly out: string;

  constructor(configDir: string, out: string) {
    this.configDir = configDir;
    this.out = out;
  }

  run(check: Check, prior?: Result) {
    const cwd = resolve(this.configDir, check.cwd ?? ".");
    const status = git(cwd, "status", "--porcelain", "--untracked-files=no");
    const result: Result = {
      id: check.id,
      product: check.product ?? "General",
      version: check.version,
      scope: createHash("sha256").update(JSON.stringify(check)).digest("hex"),
      revision: git(cwd, "rev-parse", "HEAD"),
      dirty: status === null ? null : Boolean(status),
      status: "passed",
      metrics: {},
    };
    try {
      const expand = (s: string) => s.replaceAll("{out}", () => this.out);
      const report = check.report ? resolve(cwd, expand(check.report)) : null;
      if (check.command) {
        result.log = `${check.id}.log`;
        result.status = execute(check.command.map(expand), cwd, join(this.out, result.log), report, check.timeoutMs);
        if (result.status === "timeout") return result;
      }
      if (report) {
        if (!statSync(report).isFile()) throw Error("Missing report");
        result.artifact = `${check.id}.report`;
        const copy = join(this.out, result.artifact);
        if (report !== copy) copyFileSync(report, copy, constants.COPYFILE_EXCL);
        const format = check.format ?? (report.endsWith(".json") ? "panopticode" : "artifact");
        if (format !== "artifact") extract(readFileSync(copy, "utf8"), format, result);
      }
      compare(result, prior);
    } catch (error) {
      result.status = "failed";
      result.detail = (error as Error).message;
    }
    return result;
  }
}
