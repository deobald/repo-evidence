import type { Metrics } from "../check-result.ts";
import type { ComparisonScope } from "../comparison-scope.ts";
import type { ReportEvidence } from "./report-format.ts";

type Analyzer = { id: string; version: string; status: string; configuration: unknown };
type Unit = { complexity?: unknown };
type SourceFile = { findings?: unknown[] | null; units?: Unit[] };

/**
 * The parts of a Panopticode NG report that repo-evidence reads. TypeScript schema 2 lists findings per file;
 * PHP schema 1 lists them at the top level.
 */
type PanopticodeDocument = {
  schemaVersion: number;
  language?: string;
  files: SourceFile[];
  findings?: unknown[];
  analyzers?: Analyzer[];
  definitions?: unknown;
  supplements?: { findings: unknown[] }[];
};

const INCOMPLETE_ANALYZER_STATUSES = ["failed", "unavailable", "error", "partial"];

/** Counts files and findings, and the peak unit complexity when the report measures it. */
export function readPanopticodeReport(text: string, scope: ComparisonScope): ReportEvidence {
  const document = JSON.parse(text);
  if (!isSupported(document)) throw Error("Unsupported report");
  return {
    scope: scope.fingerprintedWith(analysisSettings(document)),
    metrics: measure(document),
    incompleteReason: isIncomplete(document) ? "Incomplete analyzer coverage" : undefined,
  };
}

function isSupported(document: PanopticodeDocument) {
  if (!Array.isArray(document.files)) return false;
  const isPhpSchema = document.language === "php" && document.schemaVersion === 1 && Array.isArray(document.findings);
  return document.schemaVersion === 2 || isPhpSchema;
}

/** Changing an analyzer's version, status or configuration, or the metric definitions, changes what is counted. */
function analysisSettings(document: PanopticodeDocument) {
  const analyzers = document.analyzers?.map((analyzer) => [
    analyzer.id,
    analyzer.version,
    analyzer.status,
    analyzer.configuration,
  ]);
  return [document.schemaVersion, document.language, analyzers, document.definitions];
}

function measure(document: PanopticodeDocument): Metrics {
  const metrics: Metrics = { files: document.files.length, findings: countFindings(document) };
  const peak = peakComplexity(document.files);
  if (peak !== undefined) metrics.maxComplexity = peak;
  return metrics;
}

function countFindings(document: PanopticodeDocument) {
  const primary = document.findings
    ? document.findings.length
    : sum(document.files.map((file) => file.findings?.length ?? 0));
  const supplemental = sum((document.supplements ?? []).map((supplement) => supplement.findings.length));
  return primary + supplemental;
}

function peakComplexity(files: SourceFile[]) {
  const complexities = files
    .flatMap((file) => file.units ?? [])
    .map((unit) => unit.complexity)
    .filter((complexity): complexity is number => Number.isFinite(complexity));
  if (!complexities.length) return undefined;
  return complexities.reduce((peak, complexity) => Math.max(peak, complexity), 0);
}

/** A file without a findings list was not analyzed, which is different from having no findings. */
function isIncomplete(document: PanopticodeDocument) {
  const analyzerIncomplete = document.analyzers?.some((analyzer) =>
    INCOMPLETE_ANALYZER_STATUSES.includes(analyzer.status),
  );
  const fileUnanalyzed = !document.findings && document.files.some((file) => file.findings == null);
  return Boolean(analyzerIncomplete) || fileUnanalyzed;
}

function sum(values: number[]) {
  return values.reduce((total, value) => total + value, 0);
}
