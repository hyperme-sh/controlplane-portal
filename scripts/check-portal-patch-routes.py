"""Compare the built Next application routes of a stable Portal patch."""
import json
from pathlib import Path
import sys


def routes(path):
    manifest = json.loads(Path(path).read_text())
    if not isinstance(manifest, dict):
        raise ValueError("Expected a built Portal app paths manifest")
    result = {name for name, target in manifest.items()
              if name.startswith("/") and name.endswith(("/page", "/route"))
              and not name.startswith("/_") and isinstance(target, str)}
    if not {"/api/health/route", "/api/auth/[...nextauth]/route"} <= result:
        raise ValueError("Expected Portal health and sign-in routes")
    return result


def main(previous, candidate):
    missing = routes(previous) - routes(candidate)
    if missing:
        raise ValueError("Portal patch removes routes: " + ", ".join(sorted(missing)))
    print("Portal patch preserves the stable runtime routes")


if __name__ == "__main__":
    main(*sys.argv[1:])
