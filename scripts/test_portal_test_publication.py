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

    def test_dispatch_follows_publication_and_targets_infra(self):
        source = (ROOT / ".github/workflows/publish-azure-runtime.yml").read_text()
        self.assertLess(source.index("bash scripts/publish-portal-test-runtime.sh"), source.index("gh api"))
        self.assertIn("VERSION_TAG: ${{ steps.release.outputs.version }}", source)
        self.assertIn('event_type:"service-tag-published",client_payload:{repo:$repo,tag:$tag}', source)
        self.assertIn("repos/FyberLabs/infra/dispatches", source)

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
        print("b" * 40 + "\trefs/tags/v0.1.4")
elif command == "gh":
    if args[-2:] == ["--jq", ".sha"]:
        print(os.environ.get("MAIN_REVISION", revision))
    elif args[-2:] == ["--jq", ".status"]:
        assert f"repos/hyperme-sh/controlplane-portal/compare/{'b' * 40}...{revision}" in args
        print(os.environ.get("COMPARE_STATUS", "ahead"))
    else:
        assert ["-f", "ref=refs/tags/v0.1.5", "-f", "sha=" + revision] == args[-4:]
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
            "org.opencontainers.image.version": "0.1.5",
        }}}))
    else:
        assert args[0] == "copy"
        source, target = args[-2:]
        if source.startswith("docker-daemon:"):
            snapshot = Path(target.removeprefix("dir:"))
            snapshot.mkdir()
            (snapshot / "manifest.json").write_bytes(b"portal-runtime")
        else:
            assert "--preserve-digests" in args
            data = (Path(source.removeprefix("dir:")) / "manifest.json").read_bytes()
            ref = target.removeprefix("docker://")
            if os.environ.get("BREAK_MIRROR") and ref.startswith("acrfybercg47"):
                data = b"changed-runtime"
            (root / ref.replace("/", "_")).write_bytes(data)
else:
    raise AssertionError(command)
'''


class RegistryPublicationTest(unittest.TestCase):
    def publish(self, **overrides):
        with TemporaryDirectory() as directory:
            scratch = Path(directory)
            fixture = scratch / "fixture"
            fixture.write_text("#!/usr/bin/env python3\n" + PUBLISHER_FIXTURE)
            fixture.chmod(0o700)
            for name in ("git", "gh", "curl", "az", "docker", "skopeo"):
                (scratch / name).symlink_to(fixture)
            output = scratch / "output"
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
                "GITHUB_OUTPUT": str(output),
                "GITHUB_STEP_SUMMARY": str(scratch / "summary"),
                "GH_TOKEN": "fake-github-token",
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
            return result, output.read_text() if output.exists() else "", files

    def test_mirrors_version_and_current_main_aliases(self):
        result, output, images = self.publish()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(output, "version=v0.1.5\n")
        self.assertEqual(set(images.values()), {b"portal-runtime"})
        self.assertEqual(sorted(name.rsplit(":", 1)[1] for name in images),
                         ["latest", "latest", "test", "v0.1.5", "v0.1.5"])

    def test_superseded_run_publishes_only_its_immutable_version(self):
        result, output, images = self.publish(MAIN_REVISION=OLDER)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(output, "version=v0.1.5\n")
        self.assertEqual(sorted(name.rsplit(":", 1)[1] for name in images), ["v0.1.5", "v0.1.5"])

    def test_failed_mirror_cannot_publish_to_ghcr_or_notify_infra(self):
        result, output, images = self.publish(BREAK_MIRROR="1")
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("expected 'sha256:", result.stderr)
        self.assertEqual(output, "")
        self.assertEqual(list(images), ["acrfybercg47.azurecr.io_controlplane-portal:v0.1.5"])

    def test_out_of_order_run_does_not_allocate_a_newer_version(self):
        result, output, images = self.publish(MAIN_REVISION="d" * 40, COMPARE_STATUS="behind")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("version line already advanced", result.stdout)
        self.assertEqual(output, "")
        self.assertEqual(images, {})
