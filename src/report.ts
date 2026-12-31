import { createHash } from "node:crypto";
import type { Check, Result } from "./check.ts";

export function extract(raw: string, format: Check["format"], result: Result) {
  if (format === "artifact") return;
  const data = JSON.parse(raw);
  if (format === "orm-analyzer") {
    if (
      data.schemaVersion !== 1 ||
      !["mysql", "postgres", "mssql"].includes(data.dialect) ||
      ![data.queries, data.findings, data.gaps].every(Array.isArray)
    )
      throw Error("Unsupported ORM report");
    result.scope += `:${data.dialect}`;
    result.metrics = { queries: data.queries.length, findings: data.findings.length, gaps: data.gaps.length };
    if (data.gaps.length) {
      result.status = "partial";
      result.detail = "Query coverage gaps";
    }
    return;
  }
  if (format === "metrics") {
    if (!data || typeof data !== "object" || Array.isArray(data) || !Object.values(data).every(Number.isFinite))
      throw Error("Expected numeric metrics");
    result.metrics = data;
    return;
  }
  if (
    !Array.isArray(data.files) ||
    !(data.schemaVersion === 2 || (data.language === "php" && data.schemaVersion === 1 && Array.isArray(data.findings)))
  )
    throw Error("Unsupported report");
  result.scope = createHash("sha256")
    .update(result.scope)
    .update(
      JSON.stringify([
        data.schemaVersion,
        data.language,
        data.analyzers?.map((a: { id: string; version: string; status: string; configuration: unknown }) => [
          a.id,
          a.version,
          a.status,
          a.configuration,
        ]),
        data.definitions,
      ]),
    )
    .digest("hex");
  const partial = data.analyzers?.some((a: { status: string }) =>
    ["failed", "unavailable", "error", "partial"].includes(a.status),
  );
  let findings = data.findings?.length ?? 0;
  let peak = 0;
  let measured = false;
  for (const file of data.files) {
    if (!data.findings) findings += file.findings?.length ?? 0;
    for (const unit of file.units ?? []) {
      if (Number.isFinite(unit.complexity)) {
        peak = Math.max(peak, unit.complexity);
        measured = true;
      }
    }
  }
  for (const supplement of data.supplements ?? []) findings += supplement.findings.length;
  result.metrics = { files: data.files.length, findings };
  if (measured) result.metrics.maxComplexity = peak;
  if (partial || (!data.findings && data.files.some((f: { findings: unknown }) => f.findings == null))) {
    result.status = "partial";
    result.detail = "Incomplete analyzer coverage";
  }
}
