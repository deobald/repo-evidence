import type { CheckResult, Metrics } from "./check-result.ts";

type Comparison = { delta?: Metrics; conclusion?: string };

export const COMPARISON_UNAVAILABLE = "Comparison unavailable";

/**
 * Deltas are reported only between two passing results of the same scope, and only for metrics present in both.
 * A partial or reconfigured result is marked as incomparable instead of producing a misleading change.
 */
export function compareWithBaseline(current: CheckResult, prior?: CheckResult): Comparison {
  if (!prior) return {};
  if (!areComparable(current, prior)) return { conclusion: COMPARISON_UNAVAILABLE };
  return { delta: metricChanges(current.metrics, prior.metrics) };
}

function areComparable(current: CheckResult, prior: CheckResult) {
  return prior.scope === current.scope && prior.status === "passed" && current.status === "passed";
}

function metricChanges(current: Metrics, prior: Metrics): Metrics {
  const shared = Object.entries(current).filter(([name]) => Number.isFinite(prior[name]));
  return Object.fromEntries(shared.map(([name, value]) => [name, value - prior[name]]));
}
