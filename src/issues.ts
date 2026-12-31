import type { CheckStatus } from "./check-result.ts";

/** An entry from an issue tracker snapshot, explicitly linked to the check that provides its evidence. */
export type IssueLink = { check: string; key: string; closed: boolean };

/**
 * Suggests what a reviewer should do with a linked issue. These are suggestions only: verify resolution against
 * the underlying evidence before changing a ticket.
 */
export function suggestedIssueAction(issue: IssueLink, status: CheckStatus) {
  if (!issue.closed) return "Review active issue";
  return status === "passed" ? "Verify resolution" : "Review closure and check evidence";
}

export function parseIssueSnapshot(snapshot: unknown, checkIds: ReadonlySet<string>): IssueLink[] {
  if (!Array.isArray(snapshot) || !snapshot.every((issue) => isIssueLink(issue, checkIds)))
    throw Error("Invalid issue snapshot");
  return snapshot;
}

function isIssueLink(issue: IssueLink, checkIds: ReadonlySet<string>) {
  return checkIds.has(issue.check) && typeof issue.key === "string" && typeof issue.closed === "boolean";
}
