# repo-evidence

Run checks across local checkouts and compare reports from successive runs. Requires Node 24 or newer and Git for revision metadata.

```sh
npm install -g repo-evidence
repo-evidence run --config checks.json --out runs/first
repo-evidence run --config checks.json --out runs/next --baseline runs/first/run.json
```

Save this as checks.json for a self-contained smoke test.

```json
{
  "checks": [
    {"id":"runtime","product":"Store","command":["node","--version"]},
    {"id":"inventory","product":"Store","format":"metrics","report":"{out}/counts.json",
     "command":["node","-e","require('node:fs').writeFileSync(process.argv[1],JSON.stringify({items:12}))","{out}/counts.json"]}
  ]
}
```

The second summary shows items 12 (+0). Use `--product Store` to limit a run. The default summary groups all selected checks by product.

## Input contract

Use trusted configuration and commands. Commands inherit your environment and run sequentially as argument arrays without shell interpolation. Use unique IDs starting with a letter, digit or underscore and continuing with those characters, dots or hyphens. Set `cwd` relative to the config file, `version` to a tool or rule version, and `timeoutMs` per command (default 300000). A timeout kills the direct process. Use a supervisor for commands with long-lived children. Changes to check configuration suppress metric comparisons. Pin commands and keep the same checkout scope across runs.

Supply a command, a report, or both. Reports resolve relative to cwd. The literal {out} in arguments and report paths expands to the absolute run directory. Use fresh paths per check. Existing reports can be imported without running a command. A command must refresh its report.

- **panopticode** is the default for JSON. Reads file and finding counts from Panopticode NG TypeScript schema 2 and PHP schema 1 reports. Includes supplemental findings and reports peak unit complexity where available. Analyzer version, configuration and status changes affect comparability. Check the original reports for coverage details.
- **metrics** imports a flat JSON object of numeric measurements. Only matching keys with comparable successful runs get deltas.
- **orm-analyzer** imports schema 1 JSON query, finding, and gap counts. Coverage gaps yield a partial result. Set the check version when changing analysis rules.
- **artifact** copies other files, including Markdown telemetry summaries. This is the default for non-JSON files.

Use `--issues issues.json` with a snapshot such as `[{"key":"T-1","check":"inventory","closed":true}]`. This explicit mapping yields review suggestions. Verify resolution against the underlying evidence before changing a ticket.

## Results

Choose a fresh output directory. `run.json` records statuses, Git revisions and tracked modifications where available, issue links, metrics and deltas. `summary.md` links to local logs and copied reports. `review.md` omits log links and command failure details for easier sharing. Inspect all artifacts before distribution. The CLI prints the summary and exits 0 on complete runs, 2 for failed, timed out or partial checks, and 1 for CLI or setup errors. A successful scanner can still report findings.

Run `mise install` for Node 24, then `npm ci`, `npm run check` and `npm run build` to develop. Try `node src/cli.ts --help`. Use `--version` to check the installed release. Use a new output directory for every run.

Use `npm run lint` for diagnostics and `npm run format` to format source and tests. The prepack check verifies formatting, imports, lint, types, and tests.

[Publishing](PUBLISHING.md)
