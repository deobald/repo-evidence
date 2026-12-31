import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { promisify } from "node:util";

function fixture(t) {
  const cwd = mkdtempSync(join(tmpdir(), "cli-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  return {
    write: (name, data) => writeFileSync(join(cwd, name), typeof data === "string" ? data : JSON.stringify(data)),
    read: (name) => readFileSync(join(cwd, name), "utf8"),
    run: (...args) =>
      promisify(execFile)(process.execPath, [join(import.meta.dirname, "src/cli.ts"), ...args], {
        cwd,
        env: { ...process.env, WIKI_TOKEN: "fake" },
      }),
  };
}

test("records failed checks and compares reports", async (t) => {
  const { write, read, run } = fixture(t);
  const config = {
    checks: [
      { id: "lint", product: "one", report: "a.json" },
      { id: "test", command: [process.execPath, "-e", "process.exit(2)"] },
      { id: "next", command: [process.execPath, "-v"] },
    ],
  };
  write("config.json", config);
  function report(n) {
    write("a.json", {
      schemaVersion: 2,
      files: [{ path: "a", findings: Array(n).fill({ rule: "x" }), units: [] }],
    });
  }
  report(0);
  await assert.rejects(run("run", "--config", "config.json", "--out", "first"));
  report(1);
  await assert.rejects(run("run", "--config", "config.json", "--out", "second", "--baseline", "first/run.json"));
  const checks = JSON.parse(read("second/run.json")).checks;
  assert.equal(checks[0].delta.findings, 1);
  assert.equal(checks[1].status, "failed");
  assert.equal(checks[2].status, "passed");
  assert.match(read("second/summary.md"), /one/);
});

test("times out and protects existing runs", async (t) => {
  const { write, read, run } = fixture(t);
  write("c.json", {
    checks: [
      {
        id: "slow",
        command: [process.execPath, "-e", "setInterval(()=>{},500)"],
        timeoutMs: 100,
      },
    ],
  });
  const start = () => run("run", "--config", "c.json", "--out", "out");
  await assert.rejects(start());
  assert.match(read("out/run.json"), /timeout/);
  await assert.rejects(start(), /exist/);
});

test("rejects stale reports left by a command and tracks analyzer configuration changes", async (t) => {
  const { write, read, run } = fixture(t);
  write("c.json", {
    checks: [
      { id: "a", report: "report.json" },
      { id: "stale", command: [process.execPath, "-v"], report: "report.json" },
    ],
  });
  for (const version of [1, 2]) {
    write("report.json", {
      schemaVersion: 2,
      files: [],
      analyzers: [
        {
          id: "lint",
          version: "1",
          status: "complete",
          configuration: { version },
        },
      ],
    });
    await assert.rejects(
      run(
        "run",
        "--config",
        "c.json",
        "--out",
        `run${version}`,
        ...(version === 2 ? ["--baseline", "run1/run.json"] : []),
      ),
    );
  }
  const [a, stale] = JSON.parse(read("run2/run.json")).checks;
  assert.equal(stale.status, "failed");
  assert.equal(a.delta, undefined);
});

test("produces a portable product review with issue dispositions", async (t) => {
  const { write, read, run } = fixture(t);
  write("c.json", {
    checks: [{ id: "build", product: "Cloud", command: [process.execPath, "-v"] }],
  });
  write("issues.json", [{ check: "build", key: "T-2", closed: true }]);
  await run("run", "--config", "c.json", "--out", "review", "--issues", "issues.json");
  assert.match(read("review/review.md"), /T-2.*verify/i);
  assert.doesNotMatch(read("review/review.md"), /\.log/);
});

test("reports unsupported schemas as missing evidence", async (t) => {
  const { write, read, run } = fixture(t);
  write("report.json", { schemaVersion: 99, files: [] });
  write("checks.json", { checks: [{ id: "report", report: "report.json" }] });
  await assert.rejects(run("run", "--config", "checks.json", "--out", "reports"));
  assert.match(read("reports/run.json"), /Unsupported report/);
});

test("prints the package version", async (t) => {
  const { run } = fixture(t);
  const version = JSON.parse(readFileSync(join(import.meta.dirname, "package.json"))).version;
  assert.equal((await run("--version")).stdout.trim(), version);
});

import { compare } from "./src/comparison.ts";

test("partial coverage suppresses deltas", () => {
  const current = { status: "partial", metrics: { rows: 0 }, scope: "same" };
  compare(current, { ...current, status: "passed" });
  assert.equal(current.conclusion, "Comparison unavailable");
});

test("imports a query review and keeps incomplete analysis visible", async (t) => {
  const { write, read, run } = fixture(t);
  write("config.json", { checks: [{ id: "queries", format: "orm-analyzer", report: "queries.json" }] });
  write("queries.json", {
    schemaVersion: 1,
    dialect: "mysql",
    queries: [{}],
    findings: [],
    gaps: [{ reason: "dynamic" }],
  });
  await assert.rejects(run("run", "--config", "config.json", "--out", "out"));
  const [result] = JSON.parse(read("out/run.json")).checks;
  assert.equal(result.status, "partial");
  assert.deepEqual(result.metrics, { queries: 1, findings: 0, gaps: 1 });
});
