"""One-time, main-workspace consolidation. Run from repository root.

Does not edit source/ignore rules or docs. Records every retained file before
the authorized obsolete merge copy is removed. Never follows symlinks.
"""
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess

ROOT = Path.cwd()
OUT = ROOT / "scratch/consolidation"
MANIFEST = OUT / "migration.json"


def git(*args, cwd=ROOT):
    return subprocess.check_output(["git", *args], cwd=cwd, text=True).strip()


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def files(path):
    for parent, dirs, names in os.walk(path, followlinks=False):
        dirs[:] = [d for d in dirs if d not in {".git", "node_modules", ".cache", "__pycache__"}]
        for name in sorted(names):
            p = Path(parent) / name
            if not p.is_symlink() and p.is_file():
                yield p


def main():
    if MANIFEST.exists():
        raise SystemExit("Migration manifest already exists; do not repeat file moves.")
    if git("branch", "--show-current") != "main":
        raise SystemExit("Run in the main workspace only.")
    merge = ROOT / "scratch/bao-merge/repo"
    if not merge.is_dir() or not (ROOT / "scratch/reviews").is_dir():
        raise SystemExit("Main-only retained material is missing. Refusing an isolated-copy migration.")
    if git("status", "--porcelain=v1", "--untracked-files=all", cwd=merge):
        raise SystemExit("Obsolete merge copy has unique working changes; preserve before deletion.")
    merge_head = git("rev-parse", "HEAD", cwd=merge)
    subprocess.run(["git", "merge-base", "--is-ancestor", merge_head, "HEAD"], check=True)
    before = int(subprocess.check_output(["du", "-sb", "scratch"], text=True).split()[0])
    data = {
        "workspace": "main", "sourceRevision": git("rev-parse", "HEAD"),
        "docsPolicy": "docs/ remains in place, per owner's final instruction",
        "scratchBytesBefore": before,
        "removedCopy": {"path": "scratch/bao-merge/repo", "head": merge_head,
                        "clean": True, "ancestorOfMain": True},
        "entries": [], "exceptions": [
            {"path": "scratch/bao-merge/backup-resolved.tgz",
             "reason": "6.1 MB recovery source archive; credential-like URLs detected. Preserved locally; not safe to bulk-stage."},
            {"path": "scratch/uploads/mpdf_1792932453684.tgz",
             "reason": "12.8 MB third-party library archive, not a report. Preserved locally; large vendor asset excluded."},
            {"path": "scratch/bao-stg-extras/s1-rehearsal-reject-triage.xlsx",
             "reason": "Record-level rehearsal rejection workbook; preserved locally pending privacy review."},
            {"path": "scratch/live-recovery-20261203",
             "reason": "Existing clean registered worktree; source revision is already in main history. Left intact, not staged as a Git link."},
            {"path": "scratch/verification/generated-artifacts/contract-chat/server-build",
             "reason": "Reproducible compiled verification bundle, preserved locally but not tracked."},
        ],
        "missing": [{
            "description": "Original deep security assessment HTML",
            "status": "Not recovered; Library metadata is not the original file",
        }],
    }
    OUT.mkdir(parents=True, exist_ok=True)

    def record(source, target, action):
        data["entries"].append({
            "originalPath": str(source.relative_to(ROOT)),
            "finalPath": str(target.relative_to(ROOT)),
            "bytes": source.stat().st_size, "sha256": digest(source), "action": action,
        })

    # Capture existing retained files, but not the independent clean worktree.
    for path in files(ROOT / "scratch"):
        if path.is_relative_to(merge) or path.is_relative_to(ROOT / "scratch/live-recovery-20261203"):
            continue
        if path == MANIFEST:
            continue
        record(path, path, "kept")

    moves = [
        (ROOT / "reports", ROOT / "scratch/reports"),
        (ROOT / "screenshots", ROOT / "scratch/verification/screenshots"),
        (ROOT / "generated-artifacts", ROOT / "scratch/verification/generated-artifacts"),
        (ROOT / "attached_assets", ROOT / "scratch/uploads"),
    ]
    for source, target in moves:
        if not source.exists():
            continue
        for path in files(source):
            dest = target / path.relative_to(source)
            # Preserve the former intake rule as evidence, not a live ignore.
            if path.name == ".gitignore":
                dest = OUT / "legacy-attached-assets.gitignore.txt"
            if dest.exists():
                raise RuntimeError(f"Collision: {dest.relative_to(ROOT)}")
            record(path, dest, "moved")
            dest.parent.mkdir(parents=True, exist_ok=True)
            shutil.move(path, dest)
            if digest(dest) != data["entries"][-1]["sha256"]:
                raise RuntimeError("Checksum mismatch after move")
        # Only remove empty directories, never an unexpected remaining file.
        for parent, dirs, names in os.walk(source, topdown=False):
            if not any(Path(parent).iterdir()):
                Path(parent).rmdir()

    # These four captures are ignored inside the obsolete clone, not source.
    # Preserve them before removing that otherwise clean, already-merged copy.
    for path in files(merge / "generated-artifacts"):
        dest = ROOT / "scratch/verification/obsolete-merge" / path.relative_to(merge / "generated-artifacts")
        record(path, dest, "rescued-before-clone-removal")
        dest.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(path, dest)
        assert digest(dest) == data["entries"][-1]["sha256"]

    for name in ["sedIg4Rtt", "n22-missing-files-report.md"]:
        source = ROOT / name
        if source.exists():
            dest = ROOT / "scratch/legacy-root" / name
            dest.parent.mkdir(parents=True, exist_ok=True)
            record(source, dest, "moved")
            shutil.move(source, dest)

    # Save the inventory BEFORE deletion, then remove only the authorized clone.
    MANIFEST.write_text(json.dumps(data, indent=2) + "\n")
    shutil.rmtree(merge)
    data["scratchBytesAfterCloneRemoval"] = int(
        subprocess.check_output(["du", "-sb", "scratch"], text=True).split()[0])
    MANIFEST.write_text(json.dumps(data, indent=2) + "\n")
    print(f"Consolidated {len(data['entries'])} files; inventory: scratch/consolidation/migration.json")
    print("Removed only the obsolete clean merge copy; docs/ and the recovery worktree were not moved.")


if __name__ == "__main__":
    main()
