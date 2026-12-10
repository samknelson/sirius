"""Finalize the migration ledger and verify a real committed-file round trip."""
import hashlib
import json
from pathlib import Path
import subprocess

root = Path.cwd()
manifest_path = root / "scratch/consolidation/migration.json"
data = json.loads(manifest_path.read_text())
bundle = "scratch/verification/generated-artifacts/contract-chat/native-smoke.mjs"
if not any(item["path"] == bundle for item in data["exceptions"]):
    data["exceptions"].append({
        "path": bundle,
        "reason": "2.8 MB compiled verification bundle; its small native-smoke.ts source is retained. Preserved locally, not tracked.",
    })
tracked = {}
for row in subprocess.check_output(["git", "ls-files", "--stage", "-z", "--", "scratch"], text=True).split("\0"):
    if row:
        attributes, path = row.split("\t", 1)
        tracked[path] = attributes.split()[0]

counts = {"tracked": 0, "excluded": 0}
for entry in data["entries"]:
    path = root / entry["finalPath"]
    if not path.is_file() or path.is_symlink():
        raise RuntimeError(f"Missing/nonordinary retained file: {entry['finalPath']}")
    digest = hashlib.sha256(path.read_bytes()).hexdigest()
    original = entry.get("originalSha256", entry["sha256"])
    if digest != original and entry["finalPath"] != "scratch/.gitignore":
        raise RuntimeError(f"Unexpected content change: {entry['finalPath']}")
    entry["originalSha256"] = original
    entry["sha256"] = digest
    entry["bytes"] = path.stat().st_size
    mode = tracked.get(entry["finalPath"])
    if mode:
        if mode not in {"100644", "100755"}:
            raise RuntimeError("Report/evidence is not an ordinary Git blob")
        entry["tracking"] = "tracked"
        counts["tracked"] += 1
    else:
        result = subprocess.run(["git", "check-ignore", "--no-index", "-q", entry["finalPath"]])
        if result.returncode != 0:
            raise RuntimeError(f"Untracked, unexplained file: {entry['finalPath']}")
        entry["tracking"] = "excluded; local only"
        counts["excluded"] += 1
data["counts"] = counts
data["docs"] = {
    "relocated": False,
    "note": "Existing docs paths retained. Only slow-test instructions updated for the new output default.",
}
manifest_path.write_text(json.dumps(data, indent=2) + "\n")

receipt = {"migrationEntries": counts, "filesVerified": 0}
checkout = root / "scratch/.cache/retention-checkout"
if checkout.is_dir():
    for entry in data["entries"]:
        if entry["tracking"] != "tracked":
            continue
        path = checkout / entry["finalPath"]
        if not path.is_file() or path.is_symlink():
            raise RuntimeError(f"Missing file in fresh checkout: {entry['finalPath']}")
        if hashlib.sha256(path.read_bytes()).hexdigest() != entry["sha256"]:
            raise RuntimeError(f"Transferred checksum mismatch: {entry['finalPath']}")
        receipt["filesVerified"] += 1
    for name in [
        "scratch/reviews/component-dependency-review-2026-12-04/REPORT.md",
        "scratch/reviews/component-dependency-review-2026-12-04/edge-inventory.json",
        "scratch/consolidation/REPORT.md",
    ]:
        path = checkout / name
        receipt[name] = {
            "bytesRead": len(path.read_bytes()),
            "sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
        }
    receipt["method"] = "Independent depth-one file:// Git clone; all tracked migration entries rehashed"
    (root / "scratch/consolidation/retention-verification.json").write_text(
        json.dumps(receipt, indent=2) + "\n")
print(json.dumps(receipt, indent=2))
