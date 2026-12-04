"""Render retained audit outputs without network calls or third-party packages."""
import hashlib
import html
import json
import pathlib
import re

folder = pathlib.Path(__file__).resolve().parent
maps = json.loads((folder / "maps.json").read_text())
inventory = json.loads((folder / "edge-inventory.json").read_text())
lines = [
    "# Complete component adjacency maps",
    "",
    f"Snapshot: `{maps['snapshot']}`. {len(maps['components'])} components.",
    "",
    "Direction: consumer → provider. — means no extracted neighbors.",
    "",
    "The observed map contains source-level candidates, not confirmed mandatory",
    "prerequisites. Read REPORT.md for manual dispositions and extraction limits.",
    "In particular it includes shared-helper and dormant-code false positives.",
    "",
]
for heading, key in [("Declared direct dependencies", "dependsOn"), ("Source-observed dependencies", "observed")]:
    lines.extend([f"## {heading}", "", "| Component | Providers |", "| --- | --- |"])
    for item in maps["components"]:
        providers = ", ".join(f"`{x}`" for x in item[key]) or "—"
        lines.append(f"| `{item['id']}` | {providers} |")
    lines.append("")
(folder / "MAPS.md").write_text("\n".join(lines))

def inline(text):
    text = html.escape(text)
    text = re.sub(r"`([^`]+)`", r"<code>\1</code>", text)
    return re.sub(r"\*\*([^*]+)\*\*", r"<strong>\1</strong>", text)

def render(text):
    result, paragraph, table = [], [], False
    def flush():
        if paragraph:
            result.append("<p>" + inline(" ".join(paragraph)) + "</p>")
            paragraph.clear()
    for line in text.splitlines():
        if not line.startswith("|") and table:
            result.append("</tbody></table></div>")
            table = False
        if line.startswith("|"):
            flush()
            if re.match(r"^\|[\s:|-]+\|$", line):
                continue
            if not table:
                result.append('<div class="table"><table><tbody>')
                table = True
            result.append("<tr>" + "".join("<td>" + inline(c.strip()) + "</td>" for c in line.strip("|").split("|")) + "</tr>")
        elif line.startswith("#"):
            flush()
            count = len(line) - len(line.lstrip("#"))
            result.append(f"<h{count}>" + inline(line[count:].strip()) + f"</h{count}>")
        elif not line.strip():
            flush()
        elif line.startswith("- "):
            flush()
            result.append('<p class="bullet">• ' + inline(line[2:]) + "</p>")
        else:
            paragraph.append(line)
    flush()
    if table:
        result.append("</tbody></table></div>")
    return "\n".join(result)

body = (folder / "REPORT.md").read_text() + "\n\n" + (folder / "MAPS.md").read_text()
page = """<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Component dependency review — 2026-12-04</title><style>
body{font:16px/1.6 system-ui,sans-serif;color:#17212b;background:#f2f4f7;margin:0}
main{max-width:1080px;margin:auto;background:white;padding:40px}
h1,h2,h3{line-height:1.25}h2{border-top:1px solid #ddd;padding-top:24px;margin-top:36px}
code{font-size:.88em;background:#eef1f5;padding:1px 4px;border-radius:3px;overflow-wrap:anywhere}
.table{overflow-x:auto}table{width:100%;border-collapse:collapse;font-size:14px}
td{vertical-align:top;padding:8px;border:1px solid #d5dce3}tr:first-child{background:#edf2f7;font-weight:650}
.bullet{margin:.4em 0;padding-left:10px}
@media(max-width:650px){main{padding:20px}body{font-size:15px}}
</style></head><body><main>""" + render(body) + "</main></body></html>"
(folder / "REPORT.html").write_text(page)
assert len(maps["components"]) == 69
assert len({c["id"] for c in maps["components"]}) == 69
assert len(inventory["edges"]) == 2485
assert not maps["cycles"]["declared"]
manifest = {}
for name in ["REPORT.md", "REPORT.html", "MAPS.md", "maps.json", "edge-inventory.json", "rebuild.ts", "render.py", "candidates.txt"]:
    data = (folder / name).read_bytes()
    manifest[name] = {"bytes": len(data), "sha256": hashlib.sha256(data).hexdigest()}
(folder / "saved-files.json").write_text(json.dumps(manifest, indent=2) + "\n")
print(json.dumps({"directory": str(folder), "components": 69, "evidence": 2485, "files": manifest}, indent=2))
