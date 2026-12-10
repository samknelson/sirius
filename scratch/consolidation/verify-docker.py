"""Disposable no-network Docker context verification, not application builds."""
from pathlib import Path
import json
import shutil
import subprocess

root = Path.cwd()
cache = root / "scratch/.cache/docker-retention"
cache.mkdir(parents=True, exist_ok=True)
sentinel = root / "scratch/consolidation/docker-retention-sentinel.txt"
sentinel.write_text("Synthetic retention sentinel; never put this in an image.\n")
ignores = [root / ".dockerignore"]
ignores += sorted((root / "docker").glob("*.dockerignore"))
ignores += sorted((root / "components").glob("*/docker/*.dockerignore"))
ignores += [root / "scratch/.dockerignore"]
results = []
try:
    for index, ignore in enumerate(ignores):
        if not ignore.exists():
            continue
        directory = cache / str(index)
        directory.mkdir(parents=True, exist_ok=True)
        recipe = directory / "Dockerfile"
        recipe.write_text("FROM scratch\nCOPY . /context/\n")
        Path(str(recipe) + ".dockerignore").write_bytes(ignore.read_bytes())
        output = directory / "output"
        with (directory / "build.log").open("w") as log:
            subprocess.run([
                "docker", "buildx", "build", "--network=none", "--no-cache",
                "-f", str(recipe), "--output", f"type=local,dest={output}",
                str(root / "scratch" if ignore == root / "scratch/.dockerignore" else root),
            ], stdout=log, stderr=subprocess.STDOUT, check=True)
        if ignore == root / "scratch/.dockerignore":
            leaked = (output / "context/consolidation/docker-retention-sentinel.txt").exists()
        else:
            leaked = (output / "context/scratch").exists()
        if leaked:
            raise RuntimeError(f"Scratch leaked through {ignore.relative_to(root)}")
        results.append({"ignore": str(ignore.relative_to(root)), "scratchExcluded": True,
                        "method": "BuildKit COPY/export with actual ignore rules, no network"})
        shutil.rmtree(output)
        print("PASS", ignore.relative_to(root))
finally:
    sentinel.unlink(missing_ok=True)
(root / "scratch/consolidation/docker-context-verification.json").write_text(
    json.dumps({"checks": results}, indent=2) + "\n")
