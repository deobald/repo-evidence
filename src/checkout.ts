import { execFileSync } from "node:child_process";

/** The Git state of a check's working directory. Both values are null outside a Git checkout. */
export type CheckoutState = { revision: string | null; dirty: boolean | null };

/** Untracked files are ignored: build output and reports should not mark a checkout as modified. */
export function inspectCheckout(directory: string): CheckoutState {
  const changes = git(directory, "status", "--porcelain", "--untracked-files=no");
  return {
    revision: git(directory, "rev-parse", "HEAD"),
    dirty: changes === null ? null : changes.length > 0,
  };
}

function git(directory: string, ...args: string[]) {
  try {
    return execFileSync("git", args, { cwd: directory, stdio: ["ignore", "pipe", "ignore"], encoding: "utf8" }).trim();
  } catch {
    return null;
  }
}
