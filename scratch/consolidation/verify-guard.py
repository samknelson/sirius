"""Disposable mutation checks inside the independent checkout, not main."""
from pathlib import Path
import json
import os
import shutil
import subprocess
import time

root = Path.cwd()
fixture = root / "scratch/.cache/retention-checkout"
tsx = root / "node_modules/tsx/dist/cli.mjs"
guard = root / "scripts/dev/check-working-files.ts"
upload = root / "scripts/tools/retain-uploads.ts"
checks = []


def run(script, success):
    result = subprocess.run(["node", str(tsx), str(script)], cwd=fixture,
                            capture_output=True, text=True)
    if (result.returncode == 0) != success:
        raise RuntimeError(result.stdout + result.stderr)


def mutation(name, path, value):
    original = path.read_bytes()
    try:
        path.write_text(value)
        run(guard, False)
        checks.append({"check": name, "passed": True})
    finally:
        path.write_bytes(original)


run(guard, True)
checks.append({"check": "clean fresh checkout passes", "passed": True})
path = fixture / ".gitignore"
mutation("blanket scratch Git ignore rejected", path, path.read_text() + "\n/scratch/\n")
path = fixture / "scratch/.dockerignore"
mutation("missing local Docker protection rejected", path, "")
path = fixture / "docker/Dockerfile.pdf.dockerignore"
mutation("missing PDF exclusion rejected", path, path.read_text().replace("/scratch/\n", ""))
path = fixture / "docker/Dockerfile.universal.dockerignore"
mutation("later Docker re-inclusion rejected", path, path.read_text() + "\n!scratch/**\n")
unapproved = fixture / "new-unapproved-working-root"
try:
    unapproved.mkdir()
    run(guard, False)
    checks.append({"check": "unapproved root rejected", "passed": True})
finally:
    unapproved.rmdir()

# A real Git-link index entry, in the disposable checkout only.
head = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=fixture, text=True).strip()
try:
    subprocess.run(["env", "DANGEROUSLY_ALLOW_GIT=1", "git", "update-index", "--add",
                    "--cacheinfo", f"160000,{head},scratch/unsafe-link"], cwd=fixture, check=True)
    run(guard, False)
    checks.append({"check": "nested-repository Git link rejected", "passed": True})
finally:
    subprocess.run(["env", "DANGEROUSLY_ALLOW_GIT=1", "git", "update-index",
                    "--force-remove", "scratch/unsafe-link"], cwd=fixture, check=True)

intake = fixture / "attached_assets"
intake.mkdir()
sample = intake / "synthetic-retention-proof.txt"
sample.write_text("Synthetic upload; no personal records or credentials.\n")
os.utime(sample, (time.time() - 5, time.time() - 5))
run(upload, True)
assert not intake.exists()
matches = list((fixture / "scratch/uploads").glob("*/synthetic-retention-proof.txt"))
assert len(matches) == 1
assert matches[0].read_text() == "Synthetic upload; no personal records or credentials.\n"
assert (matches[0].parent / "intake-manifest.json").is_file()
checks.append({"check": "stable upload moved intact with manifest", "passed": True})
intake.mkdir()
sample = intake / "link.txt"
sample.symlink_to(fixture / "scratch/README.md")
run(upload, False)
assert sample.is_symlink()
checks.append({"check": "symlink upload refused without deletion", "passed": True})
sample.unlink()
intake.rmdir()
intake.mkdir()
sample = intake / "still-writing.txt"
sample.write_text("Synthetic in-progress upload.")
run(upload, False)
assert sample.exists()
checks.append({"check": "fresh/in-progress upload refused without deletion", "passed": True})
shutil.rmtree(intake)

(root / "scratch/consolidation/guard-verification.json").write_text(
    json.dumps({"checks": checks}, indent=2) + "\n")
print(f"Passed {len(checks)} disposable guard/upload checks; main working tree was not mutated.")
