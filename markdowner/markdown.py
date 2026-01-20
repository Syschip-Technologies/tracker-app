#!/usr/bin/env python3
"""
Collect source files and emit a single timestamped Markdown snapshot.

Run from repo root:
  python markdowner/markdown.py [--level ui|app|full]

Outputs:
  markdowner/snapshot_<level>_YYYY-MM-DD_HHMMSS.md

Levels:
  ui   → UI surface only (pages/layouts/components + key UI config/css)
  app  → UI + client app logic (composables/plugins/middleware/utils + lib/domain)
  full → app + server/database logic (server/** + lib/** + key root configs)

Always excluded (even if patterns accidentally match):
  - node_modules, .nuxt, dist, .git, .data, .serena
"""

from __future__ import annotations

import sys
import os
from pathlib import Path
from datetime import datetime
import argparse


def repo_root() -> Path:
    # This file is markdowner/markdown.py → project root is parent of parent
    return Path(__file__).resolve().parents[1]


EXCLUDED_DIR_NAMES = {
    "node_modules",
    ".nuxt",
    "dist",
    ".git",
    ".data",
    ".serena",
}


def _is_excluded(path: Path, root: Path) -> bool:
    try:
        rel_parts = path.relative_to(root).parts
    except Exception:
        return True
    return any(part in EXCLUDED_DIR_NAMES for part in rel_parts)


def gather_files(root: Path, level: str) -> list[Path]:
    # Use glob patterns relative to repo root; Path.glob requires a string pattern
    patterns_by_level: dict[str, list[str]] = {
        "ui": [
            "app/app.vue",
            "app/components/**/*.vue",
            "app/pages/**/*.vue",
            "app/layouts/**/*.vue",
        ],
        "app": [
            "app/app.vue",
            "app/components/**/*.vue",
            "app/pages/**/*.vue",
            "app/layouts/**/*.vue",
            "app/composables/**/*.ts",
            "app/composables/**/*.js",
            "app/composables/**/*.vue",
            "app/middleware/**/*.ts",
            "app/middleware/**/*.js",
            "app/plugins/**/*.ts",
            "app/plugins/**/*.js",
            "app/plugins/**/*.mjs",
            "app/utils/**/*.ts",
            "app/utils/**/*.js",
            "app/types/**/*.ts",
            "plugins/**/*.ts",
            "plugins/**/*.js",
            "plugins/**/*.mjs",
            "lib/domain/**/*.ts",
            "lib/domain/**/*.js",
            "lib/constants/**/*.ts",
            "lib/constants/**/*.js",
        ],
        "full": [
            # app + server + lib (keep scope explicit; never glob the repo root)
            "app/**/**/*.vue",
            "app/**/**/*.ts",
            "app/**/**/*.js",
            "server/**/**/*.ts",
            "server/**/**/*.js",
            "server/**/**/*.mjs",
            "server/**/**/*.sql",
            "lib/**/**/*.ts",
            "lib/**/**/*.js",
            "drizzle.config.ts",
            "nuxt.config.ts",
            "package.json",
            "tsconfig.json",
            "server/tsconfig.json",
            "README.md",
        ],
    }

    if level not in patterns_by_level:
        raise ValueError(f"Unknown level: {level}")

    patterns = patterns_by_level[level]
    files: list[Path] = []
    for pat in patterns:
        files.extend(sorted(root.glob(pat)))

    # Add a few well-known design/config files if present (applies to ui + app).
    extras = [
        root / "app" / "assets" / "css" / "main.css",
        root / "app" / "app.config.ts",
    ]
    for p in extras:
        if p.exists():
            files.append(p)

    # Exclude heavy/irrelevant dirs defensively (even if patterns are broadened later).
    files = [f for f in files if f.is_file() and not _is_excluded(f, root)]

    # De-duplicate and sort for stable output
    dedup: dict[str, Path] = {}
    for f in files:
        rel = str(f.relative_to(root))
        dedup[rel] = f

    return [dedup[k] for k in sorted(dedup.keys())]


def fence_lang_for(path: Path) -> str:
    ext = path.suffix.lower()
    if ext == ".vue":
        return "vue"
    if ext == ".ts":
        return "ts"
    if ext == ".js":
        return "js"
    if ext == ".css":
        return "css"
    if ext in {".json", ".jsonc"}:
        return "json"
    return "text"


def read_text(path: Path) -> str:
    try:
        return path.read_text(encoding="utf-8", errors="replace")
    except Exception as e:
        return f"<Failed to read file: {e}>"


def build_markdown(root: Path, files: list[Path]) -> str:
    now = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    lines: list[str] = []
    lines.append(f"# Snapshot\n")
    lines.append(f"Generated: {now}\n")
    lines.append("")

    for f in files:
        rel = f.relative_to(root)
        lang = fence_lang_for(f)
        lines.append("\n---\n")
        lines.append(f"## File: {rel}\n")
        lines.append(f"```{lang}")
        lines.append(read_text(f))
        lines.append("```")

    return "\n".join(lines) + "\n"


def write_output(markdown: str, out_dir: Path, level: str) -> Path:
    out_dir.mkdir(parents=True, exist_ok=True)
    ts = datetime.now().strftime("%Y-%m-%d_%H%M%S")
    out_path = out_dir / f"snapshot_{level}_{ts}.md"
    out_path.write_text(markdown, encoding="utf-8")
    return out_path


def main() -> int:
    parser = argparse.ArgumentParser(description="Generate a UI markdown snapshot from project files.")
    parser.add_argument(
        "--level",
        choices=["ui", "app", "full"],
        default="ui",
        help="Snapshot level: ui (default), app, or full",
    )
    # Back-compat: previous flag maps to the 'app' level.
    parser.add_argument(
        "--include-plugins-composables",
        "--include-pc",
        dest="include_pc",
        action="store_true",
        help="(Deprecated) Equivalent to --level app",
    )

    args = parser.parse_args()

    root = repo_root()
    level = "app" if args.include_pc else args.level
    files = gather_files(root, level)
    if not files:
        print("No UI files found.")
        return 0

    markdown = build_markdown(root, files)
    out_path = write_output(markdown, root / "markdowner", level)
    print(f"Wrote {out_path.relative_to(root)} ({out_path.stat().st_size} bytes)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
