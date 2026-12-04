#!/usr/bin/env python3
"""Reproduce this audit's inventory or bounded sample, never the full suite.

Run from repository root:
  python3 docs/audits/test-cost/audit.py inventory
  python3 docs/audits/test-cost/audit.py benchmark
Generated evidence is written beside this script. Review evidence before commit.
No environment values or raw application logs are retained.
"""
import csv
import hashlib
import html
import json
import os
import pathlib
import re
import shutil
import subprocess
import sys
import tempfile
import time
from collections import Counter

ROOT = pathlib.Path.cwd()
OUT = ROOT / "docs/audits/test-cost"


def git(*args):
    return subprocess.check_output(["git", *args], text=True).strip()


def save(name, value):
    (OUT / name).write_text(json.dumps(value, indent=2) + "\n")


def candidates():
    return sorted(p for base in ["tests", "components"] for p in ROOT.joinpath(base).rglob("*")
                  if p.is_file() and "node_modules" not in p.parts
                  and (re.search(r"\.(test|spec)\.[cm]?[jt]sx?$", p.name)
                       or re.search(r"browser[^/]*\.[cm]?[jt]s$", p.name)))


def inventory():
    tracked = set(git("ls-files").splitlines())
    cache = {}
    for p in (ROOT / "node_modules/.vite/vitest").glob("*/results.json"):
        for project in json.loads(p.read_text()).get("projects", {}).values():
            cache.update(project.get("files", {}))
    existing = {str(p.relative_to(ROOT)) for p in candidates()}
    snapshot = OUT / "cached-timings.json"
    if snapshot.exists():
        cache = json.loads(snapshot.read_text())["files"]
    else:
        save("cached-timings.json", {
        "provenance": "Local Vitest cache, mixed historical invocations; duration is module tests/hooks, not elapsed or collection.",
        "files": {k: v for k, v in cache.items() if k in existing},
        "stalePaths": sorted(k for k in cache if k not in existing),
        })
    reviewed = json.loads((OUT / "reviewed.json").read_text()) if (OUT / "reviewed.json").exists() else {}
    current = {}
    for state in ["cold-vite-cache", "warm-vite-cache"]:
        if (OUT / f"{state}.json").exists():
            for event in json.loads((OUT / f"{state}.json").read_text())["events"]:
                if event["kind"] == "module":
                    current.setdefault(event["file"], {})[state] = {
                        "state": event["state"], "diagnostic": event["diagnostic"],
                        "testCount": len(event["tests"]),
                        "testBodyMs": sum((t.get("diagnostic") or {}).get("duration", 0) for t in event["tests"]),
                    }
    rows = []
    for p in candidates():
        file = str(p.relative_to(ROOT))
        text = p.read_text()
        owner = p.parts[len(ROOT.parts) + 1] if file.startswith("components/") else "core"
        discovered = bool(re.match(r"^(tests/|components/[^/]+/tests/).+\.test\.tsx?$", file))
        imports = sorted(set(re.findall(r'(?:from\s*|import\s*\()\s*["\']([^"\']+)', text)))
        # Text evidence is deliberately not described as an executed assertion.
        titles = re.findall(r'\b(?:it|test|describe)(?:\.[\w]+)*(?:\([^;\n]*?\))?\(\s*["\'`]([^"\'`\n]+)', text)
        reads = sorted(set(re.findall(r'["\']((?:client/|server/|shared/|docs/|scripts/|components/)[^"\']+\.[\w]+)["\']', text)))
        flags = sorted(set(re.findall(r'process\.env\.([A-Z][A-Z0-9_]*)', text)))
        resources = []
        if re.search(r"initdb|pg_ctl", text):
            resources.append("disposable-postgres")
        if re.search(r'storage/(?:db|database)["\']|server/db["\']|DATABASE_URL|databaseUrl', text):
            resources.append("database-reference-review-isolation")
        if "balanceHistoryFixture" in text:
            resources.append("disposable-postgres")
        if re.search(r"puppeteer|withEnrollmentBrowser|withBrowser|chromium", text, re.I):
            resources.append("chromium")
        if re.search(r"\.listen\(|createServer|create.*(?:Route|Dispatch)Fixture", text):
            resources.append("local-server")
        if re.search(r"\bfork\(|\bspawn(?:Sync)?\(|execFile(?:Sync)?", text):
            resources.append("subprocess")
        if re.search(r"@vitest-environment\s+(?:jsdom|happy-dom)", text):
            resources.append("DOM-emulator")
        structural = bool(re.search(r"readFileSync|readdirSync|existsSync|readFile\(", text))
        contract = bool(re.search(r"registry|alterHooks|manifest|conformance|catalog|register", text, re.I))
        critical = sorted(set(name for name, pattern in {
            "financial": r"ledger|payment|charge|balance|currency|contribution",
            "authorization": r"auth|permission|access.policy|401|403|IDOR",
            "transaction/concurrency": r"transaction|rollback|FOR UPDATE|concurren|atomic",
            "credential/privacy": r"credential|secret|redact|token|ssn|privacy",
            "destructive-data": r"delete|destruct|truncate|cascade|migration|recovery",
        }.items() if re.search(pattern, text + file, re.I)))
        subject = file.split("/tests/")[-1].rsplit("/", 1)[0] if owner != "core" else file.split("/")[1]
        disposition = "keep"
        rationale = "No proven assertion-level duplicate; retain pending targeted review."
        if structural and not critical:
            disposition = "rewrite"
            rationale = "Review source/prose coupling; keep boundary assertions, replace incidental syntax only after proving equivalent protection."
        if "migration" in owner:
            disposition = "retire-with-feature"
            rationale = "Retain while migration/recovery commands ship; remove only with owner-confirmed retirement of those commands."
        resources = sorted(set(resources))
        fixture_dependencies = []
        fixture_flags = set()
        # Follow local test helper edges, not production imports or node_modules.
        # Resource detection is conservative; mocks make a complete static answer impossible.
        pending = [(p, imports)]
        visited = {p}
        while pending:
            parent, deps = pending.pop()
            for dep in deps:
                if not dep.startswith("."):
                    continue
                stem = (parent.parent / dep).resolve()
                found = next((q for q in [stem, *[pathlib.Path(str(stem) + suffix) for suffix
                               in [".ts", ".tsx", ".mts", ".mjs", "/index.ts"]]]
                              if q.is_file() and q.is_relative_to(ROOT) and "tests" in q.relative_to(ROOT).parts), None)
                if not found or found in visited:
                    continue
                visited.add(found)
                fixture_dependencies.append(str(found.relative_to(ROOT)))
                helper = found.read_text()
                fixture_flags.update(re.findall(r'process\.env\.([A-Z][A-Z0-9_]*)', helper))
                if re.search(r"initdb|pg_ctl", helper):
                    resources.append("disposable-postgres-via-helper")
                if re.search(r"puppeteer|chromium", helper, re.I):
                    resources.append("chromium-via-helper")
                if re.search(r"\.listen\(|createServer", helper):
                    resources.append("local-server-via-helper")
                pending.append((found, re.findall(r'(?:from\s*|import\s*\()\s*["\']([^"\']+)', helper)))
        resources = sorted(set(resources))
        tier = "resource" if resources else "fast-candidate"
        row = {
            "path": file, "tracked": file in tracked, "runnerDiscoveredPattern": discovered,
            "kind": "vitest" if discovered else
                    "browser-helper" if any(s in file for s in ["/fixtures/", "-registry.", "-helpers.", "-stripe-js."])
                    else "standalone-browser" if p.suffix in [".mjs", ".mts"] else "outside-runner-pattern",
            "owner": owner, "contractArea": subject,
            "purposeRisk": "; ".join(titles[:3]) or f"Review {p.stem} behavior in {subject}",
            "criticalRiskTags": critical,
            "dependencies": imports, "literalFileDependencies": reads, "environmentFlagNames": flags,
            "resources": resources or ["node; transitive resources unverified"],
            "sourceReading": structural, "sharedRegistryContractCandidate": contract,
            "executionTier": tier, "selectionScope": "core-contract" if contract and owner == "core" else "owner-internal",
            "disposition": disposition, "rationale": rationale, "duplication": "not-established",
            "reviewConfidence": "static-triage; not assertion-equivalence proof",
            "assertionTitleEvidence": titles, "sourceSha256": hashlib.sha256(text.encode()).hexdigest(),
            "cachedDurationMs": cache.get(file, {}).get("duration"),
            "fixtureDependencies": sorted(fixture_dependencies),
            "fixtureEnvironmentFlagNames": sorted(fixture_flags),
            "resourceConfidence": "static direct/helper evidence; production transitive effects and mock execution need review",
            "measuredCurrent": file in current,
            "currentMeasurements": current.get(file),
            "runtimeCostEvidence": "current-bounded-sample" if file in current else
                                   "historical-mixed-cache-only" if file in cache else "unmeasured",
            "maintenanceBurden": "source/prose-coupled; review change sensitivity, not necessarily slow" if structural
                                 else "not measured; test title/import triage is not a maintenance-cost estimate",
        }
        if file in reviewed:
            row.update(reviewed[file])
            row["reviewConfidence"] = "targeted-source-review; assertions named in reviewed.json"
        rows.append(row)
    save("inventory.json", rows)
    with (OUT / "inventory.csv").open("w") as f:
        fields = ["path", "owner", "kind", "contractArea", "purposeRisk", "resources",
                  "sourceReading", "sharedRegistryContractCandidate", "executionTier", "disposition",
                  "reviewConfidence", "cachedDurationMs"]
        w = csv.DictWriter(f, fieldnames=fields, extrasaction="ignore")
        w.writeheader()
        for row in rows:
            w.writerow({k: "; ".join(v) if isinstance(v, list) else v for k, v in row.items()})
    disk = [r["path"] for r in rows if r["runnerDiscoveredPattern"]]
    git_tests = [p for p in tracked if re.match(r"^(tests/|components/[^/]+/tests/).+\.test\.tsx?$", p)]
    save("inventory-summary.json", {
        "sourceRevision": git("rev-parse", "HEAD"), "node": subprocess.getoutput("node -v"),
        "vitest": json.loads((ROOT / "node_modules/vitest/package.json").read_text())["version"],
        "vitestCount": len(disk), "core": sum(p.startswith("tests/") for p in disk),
        "component": sum(p.startswith("components/") for p in disk),
        "byOwner": dict(Counter(r["owner"] for r in rows if r["runnerDiscoveredPattern"])),
        "diskNotTracked": sorted(set(disk) - set(git_tests)),
        "trackedAbsentFromDisk": sorted(set(git_tests) - set(disk)),
        "outsidePattern": [r["path"] for r in rows if not r["runnerDiscoveredPattern"]],
        "cacheExistingCount": sum(p in cache for p in disk),
        "sourceReadingCount": sum(r["sourceReading"] for r in rows if r["runnerDiscoveredPattern"]),
        "registryContractCandidates": sum(r["sharedRegistryContractCandidate"] for r in rows if r["runnerDiscoveredPattern"]),
    })
    # Operational checks are not silently counted as Vitest suites.
    standalone = sorted(set(p for p in tracked if re.search(
        r"(^|/)(test-|smoke-test-|verify-).*\.(ts|mts|mjs|sh)$", p)
        and ("/scripts/" in p or p.startswith("scripts/"))))
    standalone_rows = []
    for file in standalone:
        text = ROOT.joinpath(file).read_text()
        standalone_rows.append({
            "path": file, "owner": file.split("/")[1] if file.startswith("components/") else "core",
            "kind": "operational-or-developer-standalone", "measured": False,
            "purposeRisk": (re.findall(r"/\*\*?([\s\S]*?)\*/", text) or [file])[0].strip()[:350],
            "environmentFlagNames": sorted(set(re.findall(r'(?:process\.env\.|getEnvironmentVariable\(["\'])([A-Z][A-Z0-9_]*)', text))),
            "resources": "application-data/CLI/vendor safety unverified; explicit operator review required",
            "executionTier": "operator-only-until-reviewed", "disposition": "keep",
            "rationale": "Do not execute or retire an operational tool based on a test-cost audit.",
        })
    save("standalone-checks.json", standalone_rows)
    save("entry-points.json", {
        "packageScripts": json.loads(ROOT.joinpath("package.json").read_text())["scripts"],
        "workflows": ROOT.joinpath(".replit").read_text().split("[userenv]")[0],
        "componentDeveloperCheckDeclarations": {
            str(p.relative_to(ROOT)): json.loads(p.read_text())
            for p in ROOT.glob("components/*/developer-checks.json")
        },
        "scope": "Checked-in main workspace only; deployment-branch CI and external task execution history unavailable",
    })


SAMPLE = [
    "tests/ledger/payment-attachment-ui.test.tsx",
    "tests/ledger/immutable-identity-help.test.ts",
    "tests/help/workflow-help-routes.test.ts",
    "tests/help/workflow-coverage.test.ts",
    "tests/configuration/navigation-layout-coverage.test.ts",
    "components/sitespecific.bao/tests/notes/note-help.test.ts",
    "components/sitespecific.bao.s1migration/tests/s1-migration/timezone-pin-structure.test.ts",
    "tests/ledger/balance-history-postgres.test.ts",
    "components/sitespecific.bao/tests/ledger/balance-history-postgres.test.ts",
    "tests/ledger/immutable-identity-postgres.test.ts",
    "components/trust.providers.edi/tests/edi/coverage-spans-postgres.test.ts",
]


def benchmark():
    # Tracked source only: no .env, application credentials, caches or local data.
    sandbox = pathlib.Path(tempfile.mkdtemp(prefix="sirius-test-audit-"))
    archive = subprocess.Popen(["git", "archive", "HEAD"], stdout=subprocess.PIPE)
    subprocess.run(["tar", "-x", "-C", str(sandbox)], stdin=archive.stdout, check=True)
    archive.stdout.close()
    if archive.wait() != 0:
        raise RuntimeError("Source archive failed")
    (sandbox / "node_modules").symlink_to(ROOT / "node_modules")
    (sandbox / "audit-profile.mjs").write_text((OUT / "profile.mjs").read_text())
    (sandbox / "audit-network.cjs").write_text((OUT / "network-guard.cjs").read_text())
    # Override only audit cache directory; original runner, isolation and timeouts stay intact.
    (sandbox / "audit.config.ts").write_text(
        'import { mergeConfig } from "vitest/config"; import base from "./vitest.config.ts";'
        'export default mergeConfig(base,{cacheDir:".audit-cache",test:{maxWorkers:1}});')
    env = {k: os.environ[k] for k in ["PATH", "HOME", "LANG"] if k in os.environ}
    env.update({"NODE_ENV": "test", "TZ": "UTC", "BALANCE_HISTORY_PG": "1",
                "NODE_OPTIONS": "--require=" + str(sandbox / "audit-network.cjs")})
    runs = []
    for state in ["cold-vite-cache", "warm-vite-cache"]:
        profile = sandbox / f"{state}.jsonl"
        env["AUDIT_PROFILE"] = str(profile)
        command = ["node", "node_modules/vitest/vitest.mjs", "run", *SAMPLE,
                   "--config", "audit.config.ts", "--reporter=default", "--reporter=./audit-profile.mjs"]
        started = time.monotonic()
        result = subprocess.run(command, cwd=sandbox, env=env, capture_output=True, text=True, timeout=240)
        elapsed = time.monotonic() - started
        events = [json.loads(line) for line in profile.read_text().splitlines()] if profile.exists() else []
        for event in events:
            if event["kind"] == "hook" and "durationMs" in event:
                event["parentReceiptIntervalMs"] = event.pop("durationMs")
                event["caveat"] = "IPC receipt interval, not worker hook execution time"
        # Only sanitized runner output: no arbitrary diagnostic objects from fixtures.
        lines = [re.sub(r"\x1b\[[0-9;]*m", "", s).replace(str(sandbox), "<sandbox>")
                 for s in (result.stdout + result.stderr).splitlines()]
        kept = [s for s in lines if re.search(r"Test Files|Tests |Duration |FAIL|Error:|expected |AssertionError|✓|❯|×|↓|PASS|RUN ", s)]
        save(f"{state}.json", {"elapsedWallSeconds": elapsed, "exitCode": result.returncode,
                               "events": events, "runnerSummary": kept})
        runs.append({"state": state, "elapsedWallSeconds": elapsed, "exitCode": result.returncode})
        print(state, round(elapsed, 3), "seconds, exit", result.returncode, flush=True)
    # Discovery lists filenames without collecting/running modules.
    discovery = subprocess.run(["node", "node_modules/vitest/vitest.mjs", "list", "--filesOnly", "--json",
                                "--config", "audit.config.ts"], cwd=sandbox, env=env,
                               capture_output=True, text=True, timeout=45)
    try:
        files = json.loads(discovery.stdout)
        for entry in files:
            entry["file"] = entry["file"].replace(str(sandbox) + "/", "")
    except ValueError:
        files = {"unavailable": True, "exitCode": discovery.returncode}
    save("runner-discovery.json", files)
    save("benchmark-environment.json", {
        "sourceRevision": git("rev-parse", "HEAD"), "sample": SAMPLE, "runs": runs,
        "platform": subprocess.getoutput("uname -sm"), "cpuCount": os.cpu_count(),
        "node": subprocess.getoutput("node -v"), "maxWorkers": 1, "pool": "forks", "isolate": True,
        "timezone": "UTC", "timeoutSecondsPerInvocation": 240,
        "environment": "allowlist PATH/HOME/LANG; NODE_ENV=test, TZ=UTC, BALANCE_HISTORY_PG=1; no inherited secrets",
        "cold": "fresh source directory and audit Vite cache; OS page cache and shared node_modules are NOT cold",
        "warm": "same source and transform cache; fresh Vitest process/forks and private DB clusters",
        "sandboxRetainedForDiagnosis": str(sandbox),
        "fullSuite": "not attempted; whole-suite fixture isolation and vendor safety not certified",
        "failureRepair": "zero; failures recorded unchanged; no production/test edits",
    })
    subprocess.run(["node", str(OUT / "fixture-probe.mjs"), str(OUT / "fixture-probe.json")],
                   cwd=ROOT, env=env, check=True, timeout=60)
    collection_probe(sandbox, env)


def collection_probe(sandbox, env):
    profile = sandbox / "collection-only.jsonl"
    env = {**env, "AUDIT_PROFILE": str(profile)}
    selected = ["tests/configuration/navigation-layout-coverage.test.ts",
                "tests/help/workflow-coverage.test.ts",
                "components/trust.providers.edi/tests/edi/coverage-spans-postgres.test.ts"]
    command = ["node", "node_modules/vitest/vitest.mjs", "run", *selected,
               "--config", "audit.config.ts", "-t", "^AUDIT_NEVER_MATCH$",
               "--reporter=./audit-profile.mjs"]
    start = time.monotonic()
    result = subprocess.run(command, cwd=sandbox, env=env, capture_output=True, text=True, timeout=60)
    save("collection-only.json", {
        "elapsedWallSeconds": time.monotonic() - start, "exitCode": result.returncode,
        "selected": selected, "filter": "^AUDIT_NEVER_MATCH$", "cache": "warm Vite cache, fresh process",
        "events": [json.loads(line) for line in profile.read_text().splitlines()],
        "caveat": "Skipped all cases deliberately; collection still evaluates module bodies, no beforeAll fixtures",
    })


def finish_evidence():
    """Normalize first-capture IPC labels and absolute temporary paths; never rerun tests."""
    for state in ["cold-vite-cache", "warm-vite-cache"]:
        p = OUT / f"{state}.json"
        if p.exists():
            value = json.loads(p.read_text())
            for event in value["events"]:
                if event["kind"] == "hook" and "durationMs" in event:
                    event["parentReceiptIntervalMs"] = event.pop("durationMs")
                    event["caveat"] = "IPC receipt interval, not worker hook execution time"
            save(p.name, value)
    manifest = json.loads((OUT / "benchmark-environment.json").read_text())
    manifest["auditScope"] = "Read-only source audit; tests write only new disposable private clusters. No application database or external vendor calls."
    manifest["skips"] = "No skipped cases in cold/warm selected files; one file failed before collection. Collection-only probe intentionally skips 97 cases."
    manifest["repeatedExecution"] = "Exactly two 11-file passes for cold/warm comparison; zero full-suite runs; zero automatic retries/repeats."
    manifest["reporterCaveat"] = "Hook events retain parent IPC receipt intervals only; use module diagnostics and fixture microprobe for cost."
    manifest["resourceLimits"] = {
        "cpuMax": pathlib.Path("/sys/fs/cgroup/cpu.max").read_text().strip()
                  if pathlib.Path("/sys/fs/cgroup/cpu.max").exists() else "unavailable",
        "memoryMax": pathlib.Path("/sys/fs/cgroup/memory.max").read_text().strip()
                     if pathlib.Path("/sys/fs/cgroup/memory.max").exists() else "unavailable",
    }
    save("benchmark-environment.json", manifest)
    p = OUT / "runner-discovery.json"
    discovered = json.loads(p.read_text())
    for entry in discovered:
        entry["file"] = entry["file"].replace(manifest["sandboxRetainedForDiagnosis"] + "/", "")
    save(p.name, discovered)
    inventory()
    expected = {r["path"] for r in json.loads((OUT / "inventory.json").read_text()) if r["runnerDiscoveredPattern"]}
    actual = {r["file"] for r in discovered}
    assert actual == expected, (actual - expected, expected - actual)
    print("Verified runner/disk/Git reconciliation:", len(expected), "suites")
    render_report()


def render_report():
    """Small self-contained document renderer; no frontend/library changes."""
    def inline(text):
        text = html.escape(text)
        text = re.sub(r"`([^`]+)`", r"<code>\1</code>", text)
        return re.sub(r"\*\*([^*]+)\*\*", r"<strong>\1</strong>", text)
    rendered = []
    in_table = False
    in_code = False
    for line in (OUT / "REPORT.md").read_text().splitlines():
        if line.startswith("```"):
            rendered.append("</code></pre>" if in_code else "<pre><code>")
            in_code = not in_code
            continue
        if in_code:
            rendered.append(html.escape(line) + "\n")
            continue
        if line.startswith("|"):
            cells = [cell.strip() for cell in line.strip("|").split("|")]
            if all(re.fullmatch(r"[-: ]+", c) for c in cells):
                continue
            tag = "td" if in_table else "th"
            if not in_table:
                rendered.append("<div class='table'><table>")
                in_table = True
            rendered.append("<tr>" + "".join(f"<{tag}>{inline(c)}</{tag}>" for c in cells) + "</tr>")
            continue
        if in_table:
            rendered.append("</table></div>")
            in_table = False
        match = re.match(r"^(#{1,4}) (.*)", line)
        if match:
            level = len(match[1])
            rendered.append(f"<h{level}>{inline(match[2])}</h{level}>")
        elif line.strip():
            rendered.append("<p>" + inline(line) + "</p>")
    if in_table:
        rendered.append("</table></div>")
    (OUT / "REPORT.html").write_text(
        "<!doctype html><html lang='en'><meta charset='utf-8'>"
        "<meta name='viewport' content='width=device-width, initial-scale=1'>"
        "<title>Test cost and regression-value audit</title><style>"
        "body{font:16px/1.65 system-ui,sans-serif;color:#17232e;background:#f7f8fa;margin:0}"
        "main{max-width:1100px;margin:36px auto;background:white;padding:44px;border:1px solid #dce1e7}"
        "h1,h2,h3{line-height:1.25;color:#102c45}h1{font-size:34px}h2{margin-top:48px}"
        "code{font-size:.85em;overflow-wrap:anywhere;background:#f0f3f6;padding:2px 4px}"
        ".table{overflow:auto}table{border-collapse:collapse;font-size:14px;width:100%}"
        "td,th{border:1px solid #dce1e7;padding:10px;text-align:left;vertical-align:top}th{background:#edf2f7}"
        "pre{background:#f0f3f6;padding:18px;white-space:pre-wrap}"
        "@media(max-width:700px){main{margin:0;padding:22px;border:0}h1{font-size:28px}}"
        "</style><main>" + "\n".join(rendered) + "</main></html>\n")


if __name__ == "__main__":
    {"inventory": inventory, "benchmark": benchmark, "finish": finish_evidence}[sys.argv[1]]()
