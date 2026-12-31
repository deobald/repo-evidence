import type { Result } from "./check.ts";

export function compare(result: Result, prior?: Result) {
  if (prior && prior.scope === result.scope && prior.status === "passed" && result.status === "passed") {
    result.delta = {};
    for (const [key, value] of Object.entries(result.metrics)) {
      if (Number.isFinite(prior.metrics[key])) result.delta[key] = value - prior.metrics[key];
    }
  } else if (prior) result.conclusion = "Comparison unavailable";
}
