import importlib.util
import os
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
import unittest


ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location("portal_test_version", ROOT / "scripts/portal-test-version.py")
VERSION = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(VERSION)
REVISION = "a" * 40
OLDER = "b" * 40
TAG_OBJECT = "c" * 40


class VersionAllocationTest(unittest.TestCase):
    def test_uses_highest_numeric_patch_on_the_current_line(self):
        refs = "\n".join((
            f"{OLDER}\trefs/tags/v0.1.9",
            f"{OLDER}\trefs/tags/v0.1.10",
            f"{OLDER}\trefs/tags/v0.2.90",
            f"{REVISION}\trefs/tags/v0.1.99-test",
        ))
        self.assertEqual(VERSION.allocate("0.1", REVISION, refs),
                         VERSION.Publication("v0.1.11", True, OLDER))

    def test_first_patch_on_a_new_line(self):
        self.assertEqual(VERSION.allocate("1.0", REVISION, "\n"),
                         VERSION.Publication("v1.0.0", True))

    def test_retry_reuses_the_annotated_tag_even_when_a_newer_tag_exists(self):
        refs = "\n".join((
            f"{REVISION}\trefs/tags/v0.1.2^{{}}",
            f"{TAG_OBJECT}\trefs/tags/v0.1.2",
            f"{OLDER}\trefs/tags/v0.1.3",
        ))
        self.assertEqual(VERSION.allocate("0.1", REVISION, refs),
                         VERSION.Publication("v0.1.2", False))

    def test_ambiguous_existing_version_and_invalid_release_line_are_rejected(self):
        refs = f"{REVISION}\trefs/tags/v0.1.2\n{REVISION}\trefs/tags/v0.1.3"
        with self.assertRaisesRegex(ValueError, "Multiple Portal version tags"):
            VERSION.allocate("0.1", REVISION, refs)
        with self.assertRaisesRegex(ValueError, "major.minor"):
            VERSION.allocate("0.1.0", REVISION, refs)


class WorkflowContractTest(unittest.TestCase):
    def test_publisher_is_main_push_only_and_serial(self):
        source = (ROOT / ".github/workflows/publish-azure-runtime.yml").read_text()
        self.assertIn("  push:\n    branches: [main]", source)
        self.assertIn("  cancel-in-progress: false\n  queue: max", source)
        self.assertIn("environment: portal-azure-release", source)
        self.assertIn("runs-on: ubuntu-24.04", source)
        self.assertNotIn("workflow_dispatch", source)
        self.assertNotIn("workflow_run", source)
        self.assertNotIn("gh release", source)
        self.assertFalse((ROOT / ".github/workflows/publish-stable-runtime.yml").exists())

    def test_publisher_leaves_test_discovery_to_infra(self):
        source = (ROOT / ".github/workflows/publish-azure-runtime.yml").read_text()
        self.assertNotIn("secrets.", source)
        self.assertNotIn("service-tag-published", source)

PUBLISHER_FIXTURE = r'''
import json
import os
from pathlib import Path
import sys

root = Path(os.environ["RUNNER_TEMP"])
revision = os.environ["GITHUB_SHA"]
args = sys.argv[1:]
command = Path(sys.argv[0]).name
if command == "git":
    if args == ["rev-parse", "HEAD"]:
        print(revision)
    else:
        assert args == ["ls-remote", "--tags", "origin"]
        assert os.environ["GIT_CONFIG_VALUE_0"] == "!gh auth git-credential"
        print("b" * 40 + "\trefs/tags/v0.2.4")
        if os.environ.get("RETRY"):
            print(revision + "\trefs/tags/v0.2.5")
elif command == "gh":
    if args[-2:] == ["--jq", ".sha"]:
        print(os.environ.get("MAIN_REVISION", revision))
    elif args[-2:] == ["--jq", ".status"]:
        assert f"repos/hyperme-sh/controlplane-portal/compare/{'b' * 40}...{revision}" in args
        print(os.environ.get("COMPARE_STATUS", "ahead"))
    else:
        assert ["-f", "ref=refs/tags/v0.2.5", "-f", "sha=" + revision] == args[-4:]
elif command == "curl":
    if "/oauth2/exchange" in " ".join(args):
        assert sys.stdin.read() == "fake-azure-token"
        print('{"refresh_token":"fake-refresh"}')
    else:
        print('{"value":"fake-oidc"}')
elif command == "az":
    if args[:2] == ["account", "get-access-token"]:
        print("fake-azure-token")
    else:
        assert args[0] == "login"
elif command == "docker":
    assert args[0] in {"build", "image"}
elif command == "skopeo":
    if args[0] == "login":
        assert sys.stdin.read() in {"fake-github-token", "fake-refresh"}
    elif "--raw" in args:
        ref = args[-1].removeprefix("docker://")
        image = root / ref.replace("/", "_")
        if not image.exists():
            print(f'time="2026-12-14T14:10:27Z" level=fatal msg="Error parsing image name '
                  f'\\"docker://{ref}\\": reading manifest in {ref}: manifest unknown"', file=sys.stderr)
            sys.exit(1)
        sys.stdout.buffer.write(image.read_bytes())
    elif "--config" in args:
        print(json.dumps({"config": {"Labels": {
            "org.opencontainers.image.revision": revision,
            "org.opencontainers.image.version": "0.2.5",
        }}}))
    else:
        assert args[0] == "copy"
        source, target = args[-2:]
        if source.startswith("docker-daemon:"):
            snapshot = Path(target.removeprefix("dir:"))
            snapshot.mkdir()
            (snapshot / "manifest.json").write_bytes(b"portal-runtime")
        else:
            assert "--preserve-digests" not in args
            data = (Path(source.removeprefix("dir:")) / "manifest.json").read_bytes()
            ref = target.removeprefix("docker://")
            if os.environ.get("BREAK_MIRROR") and ref.startswith("fixtureacr"):
                if os.environ["BREAK_MIRROR"] == "error":
                    sys.exit("registry write failed")
                data = b"changed-runtime"
            (root / ref.replace("/", "_")).write_bytes(data)
else:
    raise AssertionError(command)
'''


class RegistryPublicationTest(unittest.TestCase):
    def publish(self, **overrides):
        with TemporaryDirectory() as directory:
            scratch = Path(directory)
            if overrides.get("RETRY"):
                (scratch / "fixtureacr.azurecr.io_controlplane-portal:v0.2.5").write_bytes(b"prior")
            fixture = scratch / "fixture"
            fixture.write_text("#!/usr/bin/env python3\n" + PUBLISHER_FIXTURE)
            fixture.chmod(0o700)
            for name in ("git", "gh", "curl", "az", "docker", "skopeo"):
                (scratch / name).symlink_to(fixture)
            env = {
                **os.environ,
                "PATH": f"{scratch}:{os.environ['PATH']}",
                "RUNNER_TEMP": directory,
                "GITHUB_EVENT_NAME": "push",
                "GITHUB_REPOSITORY": "hyperme-sh/controlplane-portal",
                "GITHUB_REF": "refs/heads/main",
                "GITHUB_SHA": REVISION,
                "GITHUB_ACTOR": "portal-ci",
                "GITHUB_RUN_ID": "1",
                "GITHUB_RUN_ATTEMPT": "1",
                "GITHUB_STEP_SUMMARY": str(scratch / "summary"),
                "GH_TOKEN": "fake-github-token",
                "ACR_NAME": "fixtureacr",
                "AZURE_CLIENT_ID": "fixture",
                "AZURE_TENANT_ID": "fixture",
                "ACTIONS_ID_TOKEN_REQUEST_TOKEN": "fake-request-token",
                "ACTIONS_ID_TOKEN_REQUEST_URL": "https://example.invalid/oidc?fixture=true",
                **overrides,
            }
            result = subprocess.run(
                ["bash", "scripts/publish-portal-test-runtime.sh"],
                cwd=ROOT, env=env, text=True, capture_output=True, check=False,
            )
            files = {path.name: path.read_bytes() for path in scratch.glob("*azurecr.io*")}
            files.update({path.name: path.read_bytes() for path in scratch.glob("ghcr.io*")})
            return result, files

    def test_missing_registry_stops_before_publication(self):
        result, images = self.publish(ACR_NAME="")
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("ACR_NAME", result.stderr)
        self.assertFalse(images)

    def test_mirrors_version_and_current_main_aliases(self):
        result, images = self.publish()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(set(images.values()), {b"portal-runtime"})
        self.assertEqual(sorted(name.rsplit(":", 1)[1] for name in images),
                         ["latest", "latest", "v0.2.5", "v0.2.5"])

    def test_retry_uses_local_build_for_missing_version_and_both_aliases(self):
        result, images = self.publish(RETRY="1")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(images.pop("fixtureacr.azurecr.io_controlplane-portal:v0.2.5"), b"prior")
        self.assertEqual(len(images), 3)
        self.assertEqual(set(images.values()), {b"portal-runtime"})

    def test_superseded_run_publishes_only_its_immutable_version(self):
        result, images = self.publish(MAIN_REVISION=OLDER)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(sorted(name.rsplit(":", 1)[1] for name in images), ["v0.2.5", "v0.2.5"])

    def test_manifest_difference_is_advisory(self):
        result, images = self.publish(BREAK_MIRROR="1")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(set(images.values()), {b"portal-runtime", b"changed-runtime"})

    def test_failed_acr_mirror_cannot_publish_to_ghcr(self):
        result, images = self.publish(BREAK_MIRROR="error")
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("registry write failed", result.stderr)
        self.assertFalse(images)

    def test_out_of_order_run_does_not_allocate_a_newer_version(self):
        result, images = self.publish(MAIN_REVISION="d" * 40, COMPARE_STATUS="behind")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("version line already advanced", result.stdout)
        self.assertEqual(images, {})
