"""Exercise the publisher's registry exchange and digest verification with local command fixtures."""

import hashlib
import os
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
from textwrap import dedent
import unittest

WORKFLOW = Path(__file__).resolve().parents[1] / ".github/workflows/publish-azure-runtime.yml"
MOCK = r'''
import json
import os
from pathlib import Path
import sys

command = Path(sys.argv[0]).name
args = sys.argv[1:]
server = "acrfybercg47.azurecr.io"
endpoint = f"https://{server}"
repository = "controlplane-portal"
digest = os.environ["QUALIFIED_DIGEST"]

if command == "gh":
    assert args[0] == "api", args
    request = " ".join(args)
    repo = "hyperme-sh/controlplane-portal"
    revision = "c" * 40
    if f"repos/{repo}/commits/refs/tags/v1.2.3" in args:
        print(revision)
    elif f"repos/{repo}/contents/package.json?ref={revision}" in args:
        print('{"version":"1.2.3"}')
    elif f"repos/{repo}/actions/workflows/portal.yml/runs" in args:
        assert f"head_sha={revision}" in args
        row = {"head_sha": revision, "id": 18, "path": ".github/workflows/portal.yml",
               "head_repository":{"full_name": repo}, "repository":{"full_name": repo},
               "event":"push", "head_branch":"main"}
        print(json.dumps([{"workflow_runs":[row]}]))
    elif f"repos/{repo}/actions/runs/18/jobs?filter=all&per_page=100" in args:
        other = "sha256:" + "d" * 64
        jobs = [{"name":"Qualified OCI " + other, "conclusion":"success", "run_attempt":2}]
        if os.environ["DIGEST_MISMATCH"] != "unqualified":
            jobs.append({"name":"Qualified OCI " + digest, "conclusion":"success", "run_attempt":1})
        print(json.dumps({"jobs":jobs}))
    elif f"repos/{repo}/actions/runs/18/attempts/1" in args:
        print("success")
    else:
        raise AssertionError(args)
elif command == "skopeo":
    if args[0] == "login":
        assert args[-1] == "ghcr.io" and sys.stdin.read() == "test-gh-token"
    elif args[0] == "copy":
        assert "--all" in args and "--preserve-digests" in args
        source, target = args[-2:]
        if source == f"docker://ghcr.io/hyperme-sh/{repository}/runtime:v1.2.3":
            assert target.startswith("dir:")
            (Path(target[4:]) / "manifest.json").write_bytes(b"other" if os.environ["DIGEST_MISMATCH"] == "source" else b"portal")
        else:
            assert source == "dir:" + os.environ["PORTAL_IMAGE_SNAPSHOT"]
            assert target == f"docker://{server}/{repository}:v1.2.3"
            assert (Path(source[4:]) / "manifest.json").read_bytes() == b"portal"
            with open(os.environ["REQUESTS"], "a") as log:
                print("COPY v1.2.3", file=log)
    else:
        assert args[:6] == ["--override-os","linux","--override-arch","amd64","inspect","--config"]
        sha = "e" * 40 if os.environ["DIGEST_MISMATCH"] == "revision" else "c" * 40
        print(json.dumps({"config":{"Labels":{"org.opencontainers.image.revision":sha}}}))
elif command == "az":
    assert args == ["account", "get-access-token", "--resource", "https://containerregistry.azure.net",
                    "--query", "accessToken", "-o", "tsv"], args
    print("test-azure-token")
elif command == "docker":
    if args[:1] == ["login"]:
        assert args[1] in {"ghcr.io", server}, args
        assert args[-1] == "--password-stdin", args
        expected = "test-gh-token" if args[1] == "ghcr.io" else "test-refresh"
        assert sys.stdin.read() == expected
    elif args[:2] == ["manifest", "inspect"]:
        assert args[2] == f"{server}/{repository}:v1.2.3"
        if os.environ.get("MISSING_TARGET"):
            print("manifest unknown", file=sys.stderr)
            sys.exit(1)
    else:
        assert args[:3] == ["buildx", "imagetools", "inspect"], args
        reference = args[3]
        assert reference in {f"ghcr.io/hyperme-sh/{repository}/runtime:v1.2.3", f"{server}/{repository}:v1.2.3"}, args
        actual = "sha256:" + "b" * 64 if os.environ["DIGEST_MISMATCH"] == "digest" else digest
        print(digest if reference.startswith("ghcr.io/") else json.dumps({"digest": actual}))
else:
    assert command == "curl" and args[:4] == ["--disable", "-fsS", "--max-time", "30"], args
    body = sys.stdin.read()
    request = args[4:]
    if request[0] == endpoint + "/oauth2/exchange":
        assert body == "test-azure-token"
        assert request[1:] == [
            "--data", "grant_type=access_token", "--data-urlencode", "tenant=test-tenant",
            "--data-urlencode", f"service={server}", "--data-urlencode", "access_token@-",
        ]
        print(json.dumps({"refresh_token": "test-refresh"}))
    elif request[0] == endpoint + "/oauth2/token":
        assert body == "test-refresh"
        assert request[1:] == [
            "--data", "grant_type=refresh_token", "--data-urlencode", f"service={server}",
            "--data-urlencode", f"scope=repository:{repository}:metadata_read,metadata_write",
            "--data-urlencode", "refresh_token@-",
        ]
        print(json.dumps({"access_token": "test-metadata"}))
    else:
        assert request[:2] == ["--config", "-"]
        assert body == 'header = "Authorization: Bearer test-metadata"\n'
        tag_url = f"{endpoint}/acr/v1/{repository}/_tags/v1.2.3?api-version=2021-07-01"
        manifest_url = f"{endpoint}/acr/v1/{repository}/_manifests/{digest}?api-version=2021-07-01"
        url, *options = request[2:]
        assert url in {tag_url, manifest_url}, url
        kind = "tag" if url == tag_url else "manifest"
        assert not options, options
        with open(os.environ["REQUESTS"], "a") as log:
            print(f"GET {kind}", file=log)
        actual = "sha256:" + "b" * 64 if os.environ["DIGEST_MISMATCH"] == kind else digest
        print(json.dumps({kind: {"digest": actual}}))
'''


class PublisherContract(unittest.TestCase):
    def test_hosted_publisher_uses_protected_main_oidc_environment(self):
        workflow = WORKFLOW.read_text()
        self.assertIn("    runs-on: ubuntu-24.04\n", workflow)
        self.assertIn("    if: github.ref == 'refs/heads/main'\n", workflow)
        self.assertIn("    environment: portal-azure-release\n", workflow)
        self.assertIn("      id-token: write\n", workflow)
        self.assertIn("--federated-token", workflow)

    def test_only_required_stable_version_can_select_an_azure_image(self):
        workflow = WORKFLOW.read_text()
        inputs = workflow.split("    inputs:\n", 1)[1].split("\npermissions:", 1)[0]
        self.assertEqual([line.strip() for line in inputs.splitlines() if line.startswith("      ") and not line.startswith("       ")], ["version:"])
        self.assertIn("        required: true", inputs)
        for selector in ("candidate_run", "candidate_digest", "ci-portal-"):
            self.assertNotIn(selector, workflow)
        for version, mismatch in [("v1.2.3", ""), ("v1.2.3", "source"), ("v1.2.3", "revision"),
                                  ("v1.2.3", "unqualified"), ("", ""), ("ci-portal-" + "b" * 40 + "-1-1", "")]:
            with self.subTest(version=version, mismatch=mismatch), TemporaryDirectory() as directory:
                root = Path(directory)
                env = fixture_environment(root, mismatch)
                env["VERSION_TAG"] = version
                script = workflow_script("Verify the stable version and its original qualification")
                result = subprocess.run(["bash", "-c", script], env=env, capture_output=True, text=True, timeout=10)
                if version == "v1.2.3" and not mismatch:
                    self.assertEqual(result.returncode, 0, result.stderr)
                    self.assertEqual((root / "output").read_text(), "digest=" + env["QUALIFIED_DIGEST"] + "\n")
                else:
                    self.assertNotEqual(result.returncode, 0)
                    self.assertFalse((root / "output").exists())

    def test_empty_release_registry_gets_the_verified_version_tag(self):
        with TemporaryDirectory() as directory:
            run_case(Path(directory), "", missing=True)

    def test_publisher_verifies_registry_digests(self):
        workflow = WORKFLOW.read_text()
        self.assertIn("    environment: portal-azure-release", workflow)
        for failure in ("", "tag", "manifest", "digest"):
            with self.subTest(failure=failure), TemporaryDirectory() as directory:
                run_case(Path(directory), failure)


def workflow_script(step_name):
    step = WORKFLOW.read_text().split("- name: " + step_name + "\n", 1)[1]
    return dedent(step.split("run: |\n", 1)[1].split("\n      - name:", 1)[0])


def fixture_environment(tmp_path, mismatch):
    for command in ("az", "docker", "curl", "gh", "skopeo"):
        fixture = tmp_path / command
        fixture.write_text(f"#!{sys.executable}\n{MOCK}")
        fixture.chmod(0o700)
    requests = tmp_path / "requests"
    summary = tmp_path / "summary"
    return {
        "PATH": f"{tmp_path}{os.pathsep}{os.environ['PATH']}",
        "RUNNER_TEMP": str(tmp_path),
        "REQUESTS": str(requests),
        "GITHUB_STEP_SUMMARY": str(summary),
        "QUALIFIED_DIGEST": "sha256:" + hashlib.sha256(b"portal").hexdigest(),
        "GITHUB_OUTPUT": str(tmp_path / "output"),
        "GITHUB_ENV": str(tmp_path / "environment"),
        "GITHUB_REPOSITORY": "hyperme-sh/controlplane-portal",
        "VERSION_TAG": "v1.2.3",
        "ACR_TENANT": "test-tenant",
        "GH_TOKEN": "test-gh-token",
        "GITHUB_ACTOR": "test-actor",
        "DIGEST_MISMATCH": mismatch,
    }

def run_case(tmp_path, mismatch, missing=False):
    script = workflow_script("Copy the qualified image without rebuilding and verify the tag")
    env = fixture_environment(tmp_path, mismatch)
    snapshot = tmp_path / "snapshot"
    snapshot.mkdir()
    (snapshot / "manifest.json").write_bytes(b"portal")
    env["PORTAL_IMAGE_SNAPSHOT"] = str(snapshot)
    env["MISSING_TARGET"] = "1" if missing else ""
    requests = tmp_path / "requests"
    summary = tmp_path / "summary"
    result = subprocess.run(["bash", "-c", script], env=env, capture_output=True, text=True, timeout=10)

    expected = (["COPY v1.2.3"] if missing else []) + ["GET tag"]
    if mismatch != "tag":
        expected.append("GET manifest")
    actual = requests.read_text().splitlines() if requests.exists() else []
    assert actual == ([] if mismatch == "digest" else expected), result.stderr
    assert result.returncode == (1 if mismatch else 0), result.stderr
    if mismatch:
        assert not summary.exists()
    else:
        assert "Verified acrfybercg47.azurecr.io/controlplane-portal:v1.2.3" in summary.read_text()
