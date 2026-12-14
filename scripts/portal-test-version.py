"""Choose one stable-form TEST version per Portal main commit."""
import argparse
from pathlib import Path
import re
import sys
from typing import NamedTuple

LINE = re.compile(r"(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)")
REVISION = re.compile(r"[0-9a-f]{40}")


class Publication(NamedTuple):
    tag: str
    create_ref: bool
    previous_revision: str | None = None


def allocate(line, revision, refs):
    if not LINE.fullmatch(line) or not REVISION.fullmatch(revision):
        raise ValueError("Expected an authorized major.minor line and a Git commit")

    tag_pattern = re.compile(rf"refs/tags/(v{re.escape(line)}\.(0|[1-9][0-9]*))(\^\{{\}})?")
    tags = {}
    peeled = {}
    for row in refs.splitlines():
        if not row:
            continue
        sha, ref = row.split("\t", 1)
        match = tag_pattern.fullmatch(ref)
        if match:
            if not REVISION.fullmatch(sha):
                raise ValueError("Unexpected Git tag object")
            (peeled if match[3] else tags)[match[1]] = sha
    tags.update(peeled)

    on_revision = [tag for tag, sha in tags.items() if sha == revision]
    if len(on_revision) > 1:
        raise ValueError("Multiple Portal version tags point at this commit")
    if on_revision:
        return Publication(on_revision[0], create_ref=False)

    patches = {int(tag.rsplit(".", 1)[1]): sha for tag, sha in tags.items()}
    patch = max(patches, default=-1)
    return Publication(f"v{line}.{patch + 1}", create_ref=True, previous_revision=patches.get(patch))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("revision")
    args = parser.parse_args()
    line = Path(__file__).resolve().parents[1].joinpath("VERSION").read_text().strip()
    plan = allocate(line, args.revision, sys.stdin.read())
    print(plan.tag, "create" if plan.create_ref else "reuse", plan.previous_revision or "-")


if __name__ == "__main__":
    main()
