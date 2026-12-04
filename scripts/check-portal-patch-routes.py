"""Compare the built Next application routes of a stable Portal patch."""
import json
from pathlib import Path
import sys


RETIRED_ROUTES = {
    # Portal #276 retired these TEST admission handlers.
    "/api/internal/nightly-api/route",
    "/api/internal/nightly-run/route",
    "/api/internal/nightly-session/route",
    # Portal #284 replaced the hosted Stripe Checkout return with inline card confirmation.
    "/dashboard/hypermesh/renter/checkout/return/page",
}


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
    missing = routes(previous) - routes(candidate) - RETIRED_ROUTES
    if missing:
        raise ValueError("Portal patch removes routes: " + ", ".join(sorted(missing)))
    print("Portal patch preserves the stable runtime routes")


if __name__ == "__main__":
    main(*sys.argv[1:])
