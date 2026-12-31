import type { Result } from "./check.ts";

export type Issue = { check: string; key: string; closed: boolean };

export function markdown(checks: Result[], issues: Issue[], portable = false) {
  const lines = ["# Repository checks", ""];
  for (const product of new Set(checks.map((c) => c.product))) {
    lines.push(`## ${product}`, "");
    for (const c of checks.filter((c) => c.product === product)) {
      const metrics = Object.entries(c.metrics).map(([name, value]) => {
        const change = c.delta?.[name];
        return `${name} ${value}${change === undefined ? "" : ` (${change > 0 ? "+" : ""}${change})`}`;
      });
      const links = portable ? [] : [c.log, c.artifact].filter(Boolean).map((link) => `[${link}](${link})`);
      lines.push(
        "- **" +
          c.id +
          "** " +
          [
            c.status,
            portable ? null : c.detail,
            c.revision?.slice(0, 10),
            c.dirty ? "modified" : null,
            ...metrics,
            c.conclusion,
            ...links,
          ]
            .filter(Boolean)
            .join(" · "),
      );
      for (const issue of issues.filter((x) => x.check === c.id)) {
        let action = "Review active issue";
        if (issue.closed) action = c.status === "passed" ? "Verify resolution" : "Review closure and check evidence";
        lines.push(`  - ${issue.key} · ${action}`);
      }
    }
    lines.push("");
  }
  return lines.join("\n");
}
