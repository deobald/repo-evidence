import type { ComparisonScope } from "../comparison-scope.ts";
import type { ReportEvidence } from "./report-format.ts";

/** A flat JSON object of finite numbers, written by any command that can count something. */
export function readMetricsReport(text: string, scope: ComparisonScope): ReportEvidence {
  const metrics = JSON.parse(text);
  if (!isFlatNumericObject(metrics)) throw Error("Expected numeric metrics");
  return { metrics, scope };
}

function isFlatNumericObject(value: unknown): value is Record<string, number> {
  return (
    Boolean(value) &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.values(value as object).every(Number.isFinite)
  );
}
