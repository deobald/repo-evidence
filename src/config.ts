import { readFileSync } from "node:fs";
import type { Check, Result } from "./check.ts";
import type { Issue } from "./markdown.ts";

export function loadInputs(config: string, values: { baseline?: string; issues?: string; product?: string }) {
  const checks: Check[] = JSON.parse(readFileSync(config, "utf8")).checks;
  const seen = new Set();
  for (const c of checks) {
    if (typeof c.id !== "string" || !/^\w[\w.-]*$/.test(c.id) || seen.has(c.id))
      throw Error("Invalid or duplicate check ID");
    seen.add(c.id);
    if (!c.command && !c.report) throw Error("Missing command or report");
    if (c.command && (!Array.isArray(c.command) || !c.command.length || c.command.some((x) => typeof x !== "string")))
      throw Error("Expected argument array");
    if (c.timeoutMs !== undefined && (!Number.isSafeInteger(c.timeoutMs) || c.timeoutMs < 1))
      throw Error("Invalid timeout");
  }
  const selected = checks.filter((c) => !values.product || c.product === values.product);
  if (!selected.length) throw Error("No matching checks");
  const prior: Result[] = values.baseline ? JSON.parse(readFileSync(values.baseline, "utf8")).checks : [];
  if (!Array.isArray(prior)) throw Error("Invalid baseline");
  const issues: Issue[] = values.issues ? JSON.parse(readFileSync(values.issues, "utf8")) : [];
  if (
    !Array.isArray(issues) ||
    issues.some((i) => !seen.has(i.check) || typeof i.key !== "string" || typeof i.closed !== "boolean")
  )
    throw Error("Invalid issue snapshot");
  return { selected, prior, issues };
}
