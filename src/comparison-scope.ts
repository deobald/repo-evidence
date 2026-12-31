import { createHash } from "node:crypto";

/**
 * Identifies what a check measured. Two results are comparable only when their scopes are equal, so any change to
 * the check's configuration, a report's analyzers or its query dialect suppresses metric deltas.
 *
 * Scopes are persisted in run.json and read back as baselines: changing how a scope is derived makes every
 * existing baseline incomparable.
 */
export class ComparisonScope {
  readonly value: string;

  private constructor(value: string) {
    this.value = value;
  }

  static ofConfiguration(configuration: unknown) {
    return new ComparisonScope(sha256(JSON.stringify(configuration)));
  }

  /** Appends a qualifier in plain text, e.g. the SQL dialect of a query review. */
  qualifiedBy(qualifier: string) {
    return new ComparisonScope(`${this.value}:${qualifier}`);
  }

  /** Folds report details, such as analyzer versions and settings, into the scope. */
  fingerprintedWith(details: unknown) {
    return new ComparisonScope(sha256(this.value + JSON.stringify(details)));
  }
}

function sha256(text: string) {
  return createHash("sha256").update(text).digest("hex");
}
