"""Select a slot's interactive session independently of its transport provider."""
import re
import sqlite3
import sys
from pathlib import Path
from uuid import UUID


def select_session(home, cwd):
    databases = [p for p in home.glob("state_*.sqlite")
                 if re.fullmatch(r"state_\d+\.sqlite", p.name)]
    if not databases:
        raise ValueError("No Codex session index exists")
    database = max(databases, key=lambda p: int(p.stem.split("_")[1]))
    with sqlite3.connect(database.resolve().as_uri() + "?mode=ro", uri=True) as db:
        rows = db.execute("""
            SELECT id, cwd, rollout_path FROM threads
            WHERE archived = 0 AND source = 'cli'
            ORDER BY updated_at DESC, created_at DESC, id DESC
        """)
        for session_id, directory, rollout in rows:
            if Path(directory).resolve() == cwd and Path(rollout).is_file():
                return str(UUID(session_id))
    raise ValueError("No active interactive Codex conversation exists for this directory")


if __name__ == "__main__":
    try:
        print(select_session(Path(sys.argv[1]), Path(sys.argv[2]).resolve()))
    except (ValueError, OSError, sqlite3.Error) as error:
        print(f"Cannot resume: {error}. Run tcodex without resume to start a new conversation explicitly.", file=sys.stderr)
        sys.exit(1)
