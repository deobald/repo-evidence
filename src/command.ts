import { spawnSync } from "node:child_process";
import { closeSync, openSync, statSync } from "node:fs";

export function execute(command: string[], cwd: string, logPath: string, report: string | null, timeoutMs?: number) {
  const before = report ? statSync(report, { throwIfNoEntry: false, bigint: true }) : undefined;

  const fd = openSync(logPath, "wx");
  try {
    const [program, ...args] = command;
    const child = spawnSync(program, args, {
      cwd,
      timeout: timeoutMs ?? 300000,
      killSignal: "SIGKILL",
      stdio: ["ignore", fd, fd],
    });
    if ((child.error as NodeJS.ErrnoException | undefined)?.code === "ETIMEDOUT") {
      return "timeout";
    }
    if (child.error) throw child.error;
    if (child.status !== 0) throw Error(`Exit ${child.status ?? child.signal}`);
  } finally {
    closeSync(fd);
  }
  if (before && report && statSync(report, { bigint: true }).ctimeNs === before.ctimeNs) throw Error("Stale report");
  return "passed";
}
