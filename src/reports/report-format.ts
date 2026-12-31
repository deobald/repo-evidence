import type { Metrics } from "../check-result.ts";
import type { ComparisonScope } from "../comparison-scope.ts";
import { readMetricsReport } from "./metrics-report.ts";
import { readOrmAnalyzerReport } from "./orm-analyzer-report.ts";
import { readPanopticodeReport } from "./panopticode-report.ts";

/** What a report contributes to a check result. An incomplete report yields a partial result. */
export type ReportEvidence = {
  metrics: Metrics;
  scope: ComparisonScope;
  incompleteReason?: string;
};

type ReportReader = (text: string, scope: ComparisonScope) => ReportEvidence;

/** `artifact` reports are copied into the run directory but never parsed. */
const READERS = {
  panopticode: readPanopticodeReport,
  "orm-analyzer": readOrmAnalyzerReport,
  metrics: readMetricsReport,
  artifact: undefined,
} satisfies Record<string, ReportReader | undefined>;

export type ReportFormatName = keyof typeof READERS;

export function isReportFormatName(name: unknown): name is ReportFormatName {
  return typeof name === "string" && Object.hasOwn(READERS, name);
}

export function readReport(format: ReportFormatName, text: string, scope: ComparisonScope): ReportEvidence {
  const reader = READERS[format];
  return reader ? reader(text, scope) : { metrics: {}, scope };
}
