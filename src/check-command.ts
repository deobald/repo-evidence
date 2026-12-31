import { spawnSync } from "node:child_process";
import { closeSync, openSync, statSync } from "node:fs";

export type CommandOutcome = "passed" | "timeout";

/**
 * Runs a check's argument array without a shell, writing stdout and stderr to a new log file.
 * Throws when the command cannot start, exits non-zero, or leaves an existing report untouched.
 *
 * A timeout kills only the direct process; commands with long-lived children need their own supervisor.
 */
export function runCheckCommand(command: {
  argv: string[];
  directory: string;
  logPath: string;
  reportPath?: string;
  timeoutMs: number;
}): CommandOutcome {
  const reportBefore = command.reportPath ? changeTime(command.reportPath) : undefined;
  const outcome = runLogged(command.argv, command.directory, command.logPath, command.timeoutMs);
  if (outcome === "timeout") return outcome;
  if (command.reportPath && reportBefore !== undefined && changeTime(command.reportPath) === reportBefore)
    throw Error("Stale report");
  return outcome;
}

function runLogged(argv: string[], directory: string, logPath: string, timeoutMs: number): CommandOutcome {
  const log = openSync(logPath, "wx");
  try {
    const [program, ...args] = argv;
    const child = spawnSync(program, args, {
      cwd: directory,
      timeout: timeoutMs,
      killSignal: "SIGKILL",
      stdio: ["ignore", log, log],
    });
    if ((child.error as NodeJS.ErrnoException | undefined)?.code === "ETIMEDOUT") return "timeout";
    if (child.error) throw child.error;
    if (child.status !== 0) throw Error(`Exit ${child.status ?? child.signal}`);
    return "passed";
  } finally {
    closeSync(log);
  }
}

/** Nanosecond change time, or undefined when the file does not exist yet. */
function changeTime(path: string) {
  return statSync(path, { throwIfNoEntry: false, bigint: true })?.ctimeNs;
}
