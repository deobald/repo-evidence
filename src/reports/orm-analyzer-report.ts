import type { ComparisonScope } from "../comparison-scope.ts";
import type { ReportEvidence } from "./report-format.ts";

const SUPPORTED_DIALECTS = ["mysql", "postgres", "mssql"];

/** The parts of an orm-analyzer schema 1 report that repo-evidence counts. */
type OrmAnalyzerReport = {
  schemaVersion: number;
  dialect: string;
  queries: unknown[];
  findings: unknown[];
  gaps: unknown[];
};

/**
 * Counts query sites, review candidates and coverage gaps. Results for different dialects are never compared,
 * and any coverage gap marks the result as partial because the analyzer could not read every query.
 */
export function readOrmAnalyzerReport(text: string, scope: ComparisonScope): ReportEvidence {
  const report = JSON.parse(text);
  if (!isSupported(report)) throw Error("Unsupported ORM report");
  return {
    scope: scope.qualifiedBy(report.dialect),
    metrics: { queries: report.queries.length, findings: report.findings.length, gaps: report.gaps.length },
    incompleteReason: report.gaps.length ? "Query coverage gaps" : undefined,
  };
}

function isSupported(report: OrmAnalyzerReport) {
  return (
    report.schemaVersion === 1 &&
    SUPPORTED_DIALECTS.includes(report.dialect) &&
    [report.queries, report.findings, report.gaps].every(Array.isArray)
  );
}
