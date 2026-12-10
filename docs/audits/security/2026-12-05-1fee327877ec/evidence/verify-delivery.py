"""Disposable Git fixtures and no-network BuildKit context checks; no app boot."""
from pathlib import Path
import json
import shutil
import subprocess
import tempfile

root = Path.cwd()
archive = Path(__file__).resolve().parent.parent
cache = root / "scratch/.cache/security-review-delivery"
cache.mkdir(parents=True, exist_ok=True)
fixture = Path(tempfile.mkdtemp(prefix="git-fixture-", dir=cache))
shutil.copytree(root / "docs/audits/security", fixture / "docs/audits/security")
(fixture / "scripts/dev").mkdir(parents=True)
shutil.copy2(root / "scripts/dev/check-security-audits.mjs", fixture / "scripts/dev")
def git(*args):
    return subprocess.run(["env", "DANGEROUSLY_ALLOW_GIT=1", "git", *args], cwd=fixture,
                          check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
git("init", "-b", "main")
git("add", ".")
git("-c", "user.name=Audit Fixture", "-c", "user.email=audit@example.invalid",
    "-c", "core.hooksPath=/dev/null", "commit", "-m", "Synthetic retained archive fixture")
def check():
    return subprocess.run(["node", "scripts/dev/check-security-audits.mjs", "--committed"],
                          cwd=fixture, capture_output=True, text=True)
assert check().returncode == 0
checks = [{"case": "complete committed archive", "passed": True}]
def restored():
    git("restore", "--source=HEAD", "--staged", "--worktree", ".")
def failure(name, mutate):
    mutate()
    answer = check()
    if answer.returncode == 0:
        raise AssertionError(f"Guard accepted {name}")
    checks.append({"case": name, "passed": True, "message": answer.stderr.strip()[:240]})
    restored()
folder = fixture / "docs/audits/security/2026-12-05-1fee327877ec"
failure("missing archive index", lambda: (fixture / "docs/audits/security/retention-index.json").unlink())
failure("missing full report", lambda: (folder / "REPORT.md").unlink())
failure("missing completed-assessment verification receipt", lambda: (folder / "retention-verification.json").unlink())
failure("modified committed report bytes", lambda: (folder / "REPORT.md").write_text("corrupt synthetic report"))
def ignore():
    (fixture / ".gitignore").write_text("/docs/audits/security/\n")
failure("tracked report matching Git ignore", ignore)
(fixture / ".gitignore").unlink()
def symlink():
    (folder / "probe.txt").unlink()
    (folder / "probe.txt").symlink_to("REPORT.md")
failure("symlink in place of retained evidence", symlink)
failure("report removed from Git tracking", lambda: git("rm", "--cached", "docs/audits/security/2026-12-05-1fee327877ec/REPORT.md"))
failure("entire archive disappeared", lambda: shutil.rmtree(fixture / "docs/audits/security"))
shutil.rmtree(fixture)

docker_checks = []
for i, ignore in enumerate(sorted((root / "docker").glob("*.dockerignore"))):
    directory = cache / f"docker-{i}"
    directory.mkdir(parents=True, exist_ok=True)
    recipe = directory / "Dockerfile"
    recipe.write_text("FROM scratch\nCOPY . /context/\n")
    Path(str(recipe) + ".dockerignore").write_bytes(ignore.read_bytes())
    output = directory / "output"
    with (directory / "build.log").open("w") as log:
        subprocess.run(["docker", "buildx", "build", "--network=none", "--no-cache",
                        "-f", str(recipe), "--output", f"type=local,dest={output}", str(root)],
                       check=True, stdout=log, stderr=subprocess.STDOUT)
    assert not (output / "context/docs/audits/security").exists(), str(ignore)
    assert not (output / "context/scratch").exists(), str(ignore)
    docker_checks.append({"ignore": str(ignore.relative_to(root)), "auditExcluded": True,
                          "scratchExcluded": True, "method": "Actual BuildKit COPY/local export, no network or app build"})
    shutil.rmtree(output)
(archive / "evidence/delivery-boundary-results.json").write_text(json.dumps({
    "gitFixtures": checks, "dockerContexts": docker_checks,
    "scope": "Disposable Git repositories and no-network source contexts only. No live app, database or secrets accessed."
}, indent=2) + "\n")
print(f"PASS: {len(checks)} Git fixture cases and {len(docker_checks)} real Docker context exclusions.")
