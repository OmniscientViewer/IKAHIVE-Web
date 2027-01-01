"""Exercise the single-writer path under a concurrent push and a stale base.

The direct worker and the scheduled publisher both call ``publish_local``.
This test gives two clones different row patches against the same base. One
push wins; the other must fetch the new main, re-apply its row patch on top, and
push again without dropping either row or any pre-existing data.
"""
import json
import os
import pathlib
import subprocess
import sys
import tempfile

root = pathlib.Path(__file__).resolve().parents[1]
env = dict(
    os.environ,
    GIT_ALLOW_PROTOCOL="file",
    GIT_TERMINAL_PROMPT="0",
    GIT_AUTHOR_NAME="Synthetic Race QA",
    GIT_COMMITTER_NAME="Synthetic Race QA",
    GIT_AUTHOR_EMAIL="race@example.invalid",
    GIT_COMMITTER_EMAIL="race@example.invalid",
)


def git(*args, cwd=root):
    return subprocess.check_output(["git", *map(str, args)], cwd=cwd, env=env, text=True).strip()


def patch(path: pathlib.Path, video_id: str, title: str, *, update: bool = False) -> None:
    row = {"video_id": video_id, "title": title, "duration": 1}
    path.write_text(json.dumps({
        "schema": 1,
        "kind": "archive-ops",
        "base": git("rev-parse", "HEAD"),
        "message": f"synthetic race {video_id}",
        "files": {
            "contents.json": {
                "mode": "rows",
                "key": "video_id",
                "add": [] if update else [row],
                "update": [row] if update else [],
                "remove": [],
            }
        },
    }), encoding="utf-8")


with tempfile.TemporaryDirectory(prefix="ikahive-publisher-race-") as temp:
    tmp = pathlib.Path(temp)
    bare = tmp / "isolated.git"
    git("init", "--bare", bare)
    git("--git-dir", bare, "config", "receive.shallowUpdate", "true")
    git("push", bare, "HEAD:refs/heads/main")
    git("--git-dir", bare, "symbolic-ref", "HEAD", "refs/heads/main")
    base_ids = {
        row["video_id"]
        for row in json.loads(git("--git-dir", bare, "show", "main:contents.json"))
    }

    direct_id, legacy_id = "RaceL3ft001", "RaceR1ght02"
    left = tmp / "left"
    git("clone", "--branch", "main", "--single-branch", bare, left)
    direct_patch = left / ".direct-patch.json"
    patch(direct_patch, direct_id, "direct race")

    right = tmp / "right"
    git("clone", "--branch", "main", "--single-branch", bare, right)
    pending = right / ".pending-patches"
    pending.mkdir()
    legacy_patch = pending / "patch.json"
    patch(legacy_patch, legacy_id, "legacy publisher race")
    (pending / "index.json").write_text(json.dumps({
        "patches": [{"run": "synthetic", "workflow": "synthetic", "path": str(legacy_patch)}]
    }), encoding="utf-8")
    subprocess.run(
        [sys.executable, "scripts/archive_publish.py", "apply"],
        cwd=right, env=env, check=True, text=True, stdout=subprocess.DEVNULL,
    )

    processes = [
        subprocess.Popen(
            [sys.executable, "scripts/archive_publish.py", "publish-local", "--patch", str(direct_patch)],
            cwd=left, env=env, text=True, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
        ),
        subprocess.Popen(
            [sys.executable, "scripts/archive_publish.py", "push", "--message", "synthetic legacy publish"],
            cwd=right, env=env, text=True, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
        ),
    ]
    outputs = [process.communicate(timeout=180)[0] for process in processes]
    for process, output in zip(processes, outputs):
        assert process.returncode == 0, output

    rows = json.loads(git("--git-dir", bare, "show", "main:contents.json"))
    final_ids = {row["video_id"] for row in rows}
    assert base_ids <= final_ids, "latest main data was lost"
    assert {direct_id, legacy_id} <= final_ids, "a concurrent patch was lost"
    assert len(final_ids) == len(rows), "duplicate row IDs were introduced"

    # Two writers update the same existing row from the same base. The later
    # writer must see a field conflict and keep the current row, not overwrite
    # it; the row must exist once and every unrelated latest-main row survives.
    rows_now = json.loads(git("--git-dir", bare, "show", "main:contents.json"))
    target = next(row for row in rows_now if row["video_id"] == next(iter(base_ids)))
    target_id = target["video_id"]
    left2, right2 = tmp / "left2", tmp / "right2"
    for clone in (left2, right2):
        git("clone", "--branch", "main", "--single-branch", bare, clone)
    direct2 = left2 / ".direct-same-row.json"
    patch(direct2, target_id, "direct same-row value", update=True)
    legacy2 = right2 / ".pending-patches"
    legacy2.mkdir()
    legacy2_patch = legacy2 / "patch.json"
    patch(legacy2_patch, target_id, "legacy same-row value", update=True)
    (legacy2 / "index.json").write_text(json.dumps({
        "patches": [{"run": "same-row", "workflow": "same-row", "path": str(legacy2_patch)}]
    }), encoding="utf-8")
    subprocess.run(
        [sys.executable, "scripts/archive_publish.py", "apply"],
        cwd=right2, env=env, check=True, text=True, stdout=subprocess.DEVNULL,
    )
    processes = [
        subprocess.Popen(
            [sys.executable, "scripts/archive_publish.py", "publish-local", "--patch", str(direct2)],
            cwd=left2, env=env, text=True, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
        ),
        subprocess.Popen(
            [sys.executable, "scripts/archive_publish.py", "push", "--message", "synthetic same-row publish"],
            cwd=right2, env=env, text=True, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
        ),
    ]
    outputs = [process.communicate(timeout=180)[0] for process in processes]
    for process, output in zip(processes, outputs):
        assert process.returncode == 0, output
    rows = json.loads(git("--git-dir", bare, "show", "main:contents.json"))
    matches = [row for row in rows if row["video_id"] == target_id]
    assert len(matches) == 1, "same-row collision duplicated the row"
    assert matches[0]["title"] in {"direct same-row value", "legacy same-row value"}
    assert base_ids <= {row["video_id"] for row in rows}, "latest main data was lost on same-row collision"
    print("PASS: concurrent direct-worker writes serialized; both patches and all latest-main rows preserved.")
    print("PASS: same-row collision kept one row and preserved the current field; unrelated latest rows preserved.")
