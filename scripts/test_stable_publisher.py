"""Exercise the release workflow's digest contract with synthetic qualification data."""

import json
import os
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
from textwrap import dedent
import unittest

WORKFLOWS = Path(__file__).resolve().parents[1] / ".github/workflows"
DIGEST = "sha256:" + "a" * 64
OTHER = "sha256:" + "b" * 64


def workflow_block(filename, start, end):
    text = (WORKFLOWS / filename).read_text()
    position = text.index(start)
    return dedent(text[position:text.index(end, position)])


class PortalPublisher(unittest.TestCase):
    def test_resolves_a_unique_successful_stable_oci_record(self):
        block = workflow_block("publish-stable-runtime.yml", "          digest=$(", "          export DOCKER_CONFIG")
        qualified = {"name": "Qualified OCI " + DIGEST, "conclusion": "success"}
        other = {"name": "Qualified OCI " + OTHER, "conclusion": "success"}
        for jobs, allowed in [
            ([qualified], True),
            ([qualified, {**other, "conclusion": "failure"}], True),
            ([qualified, other], False),
            ([{"name": "Qualified OCI invalid", "conclusion": "success"}], False),
            ([], False),
        ]:
            with self.subTest(jobs=jobs):
                result = subprocess.run(
                    ["bash", "-euc", 'gh() { printf "%s" "$JOBS"; }\n' + block + 'printf "%s" "$digest"'],
                    env={**os.environ, "JOBS": json.dumps({"jobs": jobs}), "jobs_endpoint": "jobs"},
                    capture_output=True, text=True, check=False,
                )
                self.assertEqual(result.returncode == 0, allowed, result.stderr)
                if allowed:
                    self.assertEqual(result.stdout, DIGEST)

    def test_route_gate_allows_retirements_and_preserves_supported_routes(self):
        scripts = WORKFLOWS.parent.parent / "scripts"
        with TemporaryDirectory() as scratch:
            previous = Path(scratch) / "previous.json"
            candidate = Path(scratch) / "candidate.json"
            shared = {
                "/api/health/route": "health.js",
                "/api/auth/[...nextauth]/route": "auth.js",
                "/dashboard/page": "dashboard.js",
                "/dashboard/hypermesh/renter/checkout/[catalogId]/page": "checkout.js",
                "/api/internal/another-supported-route/route": "another.js",
            }
            previous.write_text(json.dumps({
                **shared,
                "/api/internal/nightly-api/route": "api.js",
                "/api/internal/nightly-run/route": "run.js",
                "/api/internal/nightly-session/route": "session.js",
                "/dashboard/hypermesh/renter/checkout/return/page": "checkout-return.js",
            }))

            def compare(routes):
                candidate.write_text(json.dumps(routes))
                return subprocess.run(
                    ["python3", str(scripts / "check-portal-patch-routes.py"), str(previous), str(candidate)],
                    capture_output=True, text=True, check=False,
                )

            self.assertEqual(compare(shared).returncode, 0)
            for route in shared.keys() - {"/api/health/route", "/api/auth/[...nextauth]/route"}:
                with self.subTest(route=route):
                    result = compare({key: value for key, value in shared.items() if key != route})
                    self.assertNotEqual(result.returncode, 0)
                    self.assertIn(route, result.stderr)
