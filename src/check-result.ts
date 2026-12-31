/** Named numeric measurements, such as `{ files: 12, findings: 3 }`. */
export type Metrics = Record<string, number>;

/**
 * - `passed`: the command exited 0 and any report was complete.
 * - `partial`: the report was read, but its analyzers did not cover everything.
 * - `failed`: the command failed, or the report was missing, stale or unreadable.
 * - `timeout`: the command was killed after its time limit.
 */
export type CheckStatus = "passed" | "failed" | "partial" | "timeout";

/**
 * One check's entry in run.json. This is a persisted format: later runs read it back as their baseline.
 * Log and artifact paths are relative to the run directory.
 */
export type CheckResult = {
  id: string;
  product: string;
  version?: string;
  scope: string;
  revision: string | null;
  dirty: boolean | null;
  status: CheckStatus;
  metrics: Metrics;
  delta?: Metrics;
  detail?: string;
  conclusion?: string;
  log?: string;
  artifact?: string;
};
