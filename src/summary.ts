import type { CheckResult } from "./check-result.ts";
import { type IssueLink, suggestedIssueAction } from "./issues.ts";

/**
 * - `local`: summary.md, for the person who ran the checks. Links to logs and copied reports, and shows failure details.
 * - `shared`: review.md, a starting point for a team review. Omits log links and command failure details.
 */
export type SummaryAudience = "local" | "shared";

export function renderSummary(
  results: readonly CheckResult[],
  issues: readonly IssueLink[],
  audience: SummaryAudience,
) {
  const products = new Set(results.map((result) => result.product));
  const sections = [...products].flatMap((product) => {
    const checks = results.filter((result) => result.product === product);
    return [`## ${product}`, "", ...checks.flatMap((check) => renderCheck(check, issues, audience)), ""];
  });
  return ["# Repository checks", "", ...sections].join("\n");
}

function renderCheck(result: CheckResult, issues: readonly IssueLink[], audience: SummaryAudience) {
  const linked = issues.filter((issue) => issue.check === result.id);
  const issueLines = linked.map((issue) => `  - ${issue.key} · ${suggestedIssueAction(issue, result.status)}`);
  return [`- **${result.id}** ${describe(result, audience).join(" · ")}`, ...issueLines];
}

function describe(result: CheckResult, audience: SummaryAudience) {
  const local = audience === "local";
  const parts = [
    result.status,
    local ? result.detail : undefined,
    result.revision?.slice(0, 10),
    result.dirty ? "modified" : undefined,
    ...renderMetrics(result),
    result.conclusion,
    ...(local ? renderFileLinks(result) : []),
  ];
  return parts.filter((part) => Boolean(part));
}

function renderMetrics(result: CheckResult) {
  return Object.entries(result.metrics).map(([name, value]) => `${name} ${value}${renderChange(result.delta?.[name])}`);
}

function renderChange(change?: number) {
  if (change === undefined) return "";
  return ` (${change > 0 ? "+" : ""}${change})`;
}

function renderFileLinks(result: CheckResult) {
  return [result.log, result.artifact].filter((file) => file !== undefined).map((file) => `[${file}](${file})`);
}
