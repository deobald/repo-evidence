import { ComparisonScope } from "./comparison-scope.ts";
import { isReportFormatName, type ReportFormatName } from "./reports/report-format.ts";

/** One entry of the `checks` array in a trusted configuration file. */
export type CheckConfiguration = {
  id: string;
  product?: string;
  cwd?: string;
  version?: string;
  command?: string[];
  timeoutMs?: number;
  report?: string;
  format?: ReportFormatName;
};

const CHECK_ID = /^\w[\w.-]*$/;
const DEFAULT_PRODUCT = "General";
const DEFAULT_TIMEOUT_MS = 300_000;
const RUN_DIRECTORY_PLACEHOLDER = "{out}";

/** A validated check: a command to run, a report to import, or a command that refreshes a report. */
export class CheckDefinition {
  readonly id: string;
  readonly product: string;
  readonly version?: string;
  readonly workingDirectory: string;
  readonly timeoutMs: number;
  readonly scope: ComparisonScope;
  private readonly configuration: CheckConfiguration;

  private constructor(configuration: CheckConfiguration) {
    this.configuration = configuration;
    this.id = configuration.id;
    this.product = configuration.product ?? DEFAULT_PRODUCT;
    this.version = configuration.version;
    this.workingDirectory = configuration.cwd ?? ".";
    this.timeoutMs = configuration.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    // Fingerprint the original configuration before defaults to preserve existing baselines.
    this.scope = ComparisonScope.ofConfiguration(configuration);
  }

  /** Validates every entry and rejects duplicate IDs, so that results and issues map onto exactly one check. */
  static parseAll(entries: unknown): CheckDefinition[] {
    if (!Array.isArray(entries)) throw Error("Expected a checks array");
    const ids = new Set<string>();
    return entries.map((entry: CheckConfiguration) => {
      if (typeof entry.id !== "string" || !CHECK_ID.test(entry.id) || ids.has(entry.id))
        throw Error("Invalid or duplicate check ID");
      ids.add(entry.id);
      return CheckDefinition.parse(entry);
    });
  }

  private static parse(entry: CheckConfiguration) {
    if (!entry.command && !entry.report) throw Error("Missing command or report");
    if (entry.command && !isArgumentArray(entry.command)) throw Error("Expected argument array");
    if (entry.timeoutMs !== undefined && (!Number.isSafeInteger(entry.timeoutMs) || entry.timeoutMs < 1))
      throw Error("Invalid timeout");
    if (entry.format !== undefined && !isReportFormatName(entry.format))
      throw Error(`Unsupported format ${entry.format}`);
    return new CheckDefinition(entry);
  }

  commandIn(runDirectory: string) {
    return this.configuration.command?.map((argument) => expandRunDirectory(argument, runDirectory));
  }

  reportPathIn(runDirectory: string) {
    const report = this.configuration.report;
    return report === undefined ? undefined : expandRunDirectory(report, runDirectory);
  }

  /** JSON reports default to Panopticode NG; any other file is kept as an opaque artifact. */
  formatFor(reportPath: string): ReportFormatName {
    return this.configuration.format ?? (reportPath.endsWith(".json") ? "panopticode" : "artifact");
  }
}

function isArgumentArray(command: unknown) {
  return Array.isArray(command) && command.length > 0 && command.every((argument) => typeof argument === "string");
}

/** A replacer function keeps `$` sequences in the directory name literal. */
function expandRunDirectory(text: string, runDirectory: string) {
  return text.replaceAll(RUN_DIRECTORY_PLACEHOLDER, () => runDirectory);
}
