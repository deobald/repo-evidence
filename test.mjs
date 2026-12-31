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

import { compareWithBaseline } from "./src/baseline-comparison.ts";
import { ComparisonScope } from "./src/comparison-scope.ts";
import { suggestedIssueAction } from "./src/issues.ts";

test("partial coverage suppresses deltas", () => {
  const current = { status: "partial", metrics: { rows: 0 }, scope: "same" };
  assert.deepEqual(compareWithBaseline(current, { ...current, status: "passed" }), {
    conclusion: "Comparison unavailable",
  });
});

test("deltas cover only metrics present in both runs", () => {
  const prior = { status: "passed", metrics: { rows: 3 }, scope: "same" };
  const current = { ...prior, metrics: { rows: 5, added: 1 } };
  assert.deepEqual(compareWithBaseline(current, prior), { delta: { rows: 2 } });
});

test("without a baseline there is nothing to conclude", () => {
  assert.deepEqual(compareWithBaseline({ status: "passed", metrics: {}, scope: "x" }), {});
});

test("scopes stay stable for persisted baselines", () => {
  const scope = ComparisonScope.ofConfiguration({ id: "a" });
  assert.equal(scope.value, "8489a5deb454a360345c7868bca8672de92b446caf3d3b014af6a56e3d549d30");
  assert.equal(scope.qualifiedBy("mysql").value, `${scope.value}:mysql`);
  assert.equal(
    scope.fingerprintedWith([2, null]).value,
    "e8917019c1088b948576f76e4ee24a12635b5cf0dd9bc2d7186e8d0355ffea0e",
  );
});

test("a closed issue on a failing check asks for its closure to be reviewed", () => {
  const issue = { check: "build", key: "T-1", closed: true };
  assert.equal(suggestedIssueAction(issue, "failed"), "Review closure and check evidence");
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

test("a failed report import retains its own files without leaking them to the next check", async (t) => {
  const { write, read, run } = fixture(t);
  write("bad.json", "invalid");
  write("config.json", {
    checks: [
      { id: "broken", report: "bad.json" },
      { id: "next", command: [process.execPath, "-v"] },
    ],
  });
  await assert.rejects(run("run", "--config", "config.json", "--out", "out"));
  const [broken, next] = JSON.parse(read("out/run.json")).checks;
  assert.equal(broken.status, "failed");
  assert.equal(read(`out/${broken.artifact}`), "invalid");
  assert.equal(next.artifact, undefined);
  assert.equal(next.log, "next.log");
});
