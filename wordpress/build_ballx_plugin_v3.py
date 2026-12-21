"""
Minify CSS/JS assets and package BALLX WatBot Connect v3.0.0 cleanly.
Strictly excludes docs/, .DS_Store, *.bak, and dev scripts from the ZIP.

IMPORTANT CSS minifier fix (v3.0.0):
  Preserves whitespace around '+' and '-' so calc(20px + env(...)) and
  calc(100vw - 24px) remain valid CSS!

Outputs:
  - wordpress/ballx-watbot-connect/assets/css/*.min.css
  - wordpress/ballx-watbot-connect/assets/js/*.min.js
  - wordpress/ballx-watbot-connect-3.0.0.zip
  - wordpress/ballx-watbot-connect.zip (updated copy)
"""

import re
import shutil
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent
PLUGIN_DIR = ROOT / "ballx-watbot-connect"
VERSION = "3.0.0"
ZIP_VERSIONED = ROOT / f"ballx-watbot-connect-{VERSION}.zip"
ZIP_LATEST = ROOT / "ballx-watbot-connect.zip"


def minify_css(src: str) -> str:
    # Remove /* ... */ comments
    out = re.sub(r"/\*[\s\S]*?\*/", "", src)
    # Collapse whitespace to a single space
    out = re.sub(r"\s+", " ", out)
    # Trim around structural punctuation ONLY (preserve spaces around + and - for calc()!)
    out = re.sub(r"\s*([{};:,>~])\s*", r"\1", out)
    # Remove trailing semicolons before }
    out = out.replace(";}", "}")
    return out.strip() + "\n"


def minify_js(src: str) -> str:
    """Safe conservative JS minifier: strips comments and redundant whitespace
    without breaking URLs (https://) or regex literals."""
    result = []
    i = 0
    n = len(src)
    in_str = None
    in_regex = False
    while i < n:
        ch = src[i]
        nxt = src[i + 1] if i + 1 < n else ""

        if in_str:
            result.append(ch)
            if ch == "\\" and i + 1 < n:
                result.append(nxt)
                i += 2
                continue
            if ch == in_str:
                in_str = None
            i += 1
            continue

        if in_regex:
            result.append(ch)
            if ch == "\\" and i + 1 < n:
                result.append(nxt)
                i += 2
                continue
            if ch == "/":
                in_regex = False
            i += 1
            continue

        # Block comment
        if ch == "/" and nxt == "*":
            end = src.find("*/", i + 2)
            i = n if end == -1 else end + 2
            continue

        # Line comment
        if ch == "/" and nxt == "/":
            end = src.find("\n", i + 2)
            i = n if end == -1 else end + 2
            continue

        if ch in ("'", '"'):
            in_str = ch
            result.append(ch)
            i += 1
            continue

        # Simple regex literal detection after operators / open paren / colon / comma
        if ch == "/":
            prev = "".join(result).rstrip()
            if prev and prev[-1] in "=(,:[!&|?;{":
                in_regex = True
            result.append(ch)
            i += 1
            continue

        result.append(ch)
        i += 1

    cleaned = "".join(result)
    lines = [ln.strip() for ln in cleaned.splitlines() if ln.strip()]
    return "\n".join(lines) + "\n"


def build_minified_assets() -> list[Path]:
    created = []
    for css in sorted((PLUGIN_DIR / "assets" / "css").glob("*.css")):
        if css.name.endswith(".min.css"):
            continue
        out = css.with_name(css.stem + ".min.css")
        out.write_text(minify_css(css.read_text(encoding="utf-8")), encoding="utf-8")
        created.append(out)
        print(f"Minified CSS: {out.name} ({css.stat().st_size} -> {out.stat().st_size} bytes)")

    for js in sorted((PLUGIN_DIR / "assets" / "js").glob("*.js")):
        if js.name.endswith(".min.js"):
            continue
        out = js.with_name(js.stem + ".min.js")
        out.write_text(minify_js(js.read_text(encoding="utf-8")), encoding="utf-8")
        created.append(out)
        print(f"Minified JS : {out.name} ({js.stat().st_size} -> {out.stat().st_size} bytes)")

    return created


def should_exclude(rel: Path) -> bool:
    parts_lower = [p.lower() for p in rel.parts]
    if "docs" in parts_lower or "__pycache__" in parts_lower or ".git" in parts_lower:
        return True
    name = rel.name.lower()
    if name in (".ds_store", "thumbs.db") or name.endswith(".bak"):
        return True
    return False


def build_zip() -> None:
    if ZIP_VERSIONED.exists():
        ZIP_VERSIONED.unlink()

    count = 0
    with zipfile.ZipFile(ZIP_VERSIONED, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for file_path in sorted(PLUGIN_DIR.rglob("*")):
            if not file_path.is_file():
                continue
            rel = file_path.relative_to(PLUGIN_DIR)
            if should_exclude(rel):
                continue
            arcname = f"ballx-watbot-connect/{rel.as_posix()}"
            zf.write(file_path, arcname)
            count += 1

    shutil.copy2(ZIP_VERSIONED, ZIP_LATEST)
    print(f"\nPackaged {count} files -> {ZIP_VERSIONED} ({ZIP_VERSIONED.stat().st_size} bytes)")
    print(f"Updated latest copy -> {ZIP_LATEST}")


if __name__ == "__main__":
    build_minified_assets()
    build_zip()
