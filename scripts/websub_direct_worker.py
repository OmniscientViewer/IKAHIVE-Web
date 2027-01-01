"""Opt-in, warm WebSub execution service; run behind an HTTPS reverse proxy.

Only the existing API collector and feed publisher can mutate archive data.
There is no second database, event classifier, or separate quota allowance.
No credential is accepted from the event body, and no production access is
attempted until explicitly configured in a dedicated main checkout.
"""
from __future__ import annotations

import argparse
import fcntl
import hmac
import json
import os
import re
import signal
import subprocess
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

MAX_BODY = 4096
MAX_IDS = 20
DEADLINE_SECONDS = 35
VIDEO_ID = re.compile(r"[A-Za-z0-9_-]{11}")
ALLOWED_REMOTES = {
    "https://github.com/OmniscientViewer/IKAHIVE-Web.git",
    "https://github.com/OmniscientViewer/IKAHIVE-Web",
    "git@github.com:OmniscientViewer/IKAHIVE-Web.git",
    "ssh://git@github.com/OmniscientViewer/IKAHIVE-Web.git",
}


def decode_event(body: bytes) -> list[str]:
    if not body or len(body) > MAX_BODY:
        raise ValueError("invalid body size")
    event = json.loads(body)
    if not isinstance(event, dict) or set(event) != {"videos"}:
        raise ValueError("invalid event")
    ids = event["videos"]
    if not isinstance(ids, list) or not 1 <= len(ids) <= MAX_IDS:
        raise ValueError("invalid videos")
    if any(not isinstance(item, str) or not VIDEO_ID.fullmatch(item) for item in ids):
        raise ValueError("invalid video id")
    return list(dict.fromkeys(ids))


def verify_checkout(root: Path) -> None:
    """Reject shared worktrees, arbitrary repositories and implicit opt-in."""
    def git(*args):
        return subprocess.check_output(
            ["git", *args], cwd=root, timeout=5, text=True, stderr=subprocess.DEVNULL
        ).strip()

    if not (root / ".git").is_dir() or Path(git("rev-parse", "--show-toplevel")) != root:
        raise ValueError("a dedicated Git clone is required")
    if git("config", "--local", "--get", "ikahive.directworker") != "true":
        raise ValueError("mark the dedicated clone before enabling writes")
    if git("symbolic-ref", "--short", "HEAD") != "main":
        raise ValueError("the direct service requires a dedicated main clone")
    if any(git("remote", "get-url", *flags, "origin") not in ALLOWED_REMOTES
           for flags in ([], ["--push"])):
        raise ValueError("unexpected archive remote")


def run_script(root: Path, script: str, env: dict, deadline: float) -> bool:
    """Bound the entire process group, including git/node/python children."""
    remaining = deadline - time.monotonic()
    if remaining <= 0:
        return False
    process = subprocess.Popen(
        ["bash", script], cwd=root, env=env, start_new_session=True,
        stdin=subprocess.DEVNULL,
    )
    try:
        return process.wait(timeout=remaining) == 0
    except subprocess.TimeoutExpired:
        try:
            os.killpg(process.pid, signal.SIGKILL)
        except ProcessLookupError:
            pass
        process.wait()
        return False


class Worker:
    def __init__(self, root: Path, run=run_script):
        self.root = root
        self.run = run

    def ingest(self, ids: list[str]) -> bool:
        # A second process sharing the same clone also gets a busy response.
        # The caller can fall back to GitHub Actions; the shared Git quota
        # reservation prevents either route from exceeding its allowance.
        with (self.root / ".git" / "ikahive-direct.lock").open("a") as lock:
            try:
                fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            except BlockingIOError:
                return False
            start = time.monotonic()
            deadline = start + DEADLINE_SECONDS
            env = dict(os.environ)
            env.pop("WEBSUB_DIRECT_TOKEN", None)
            env.update({
                "WEBSUB_VIDEO_IDS": json.dumps(ids),
                "GITHUB_REF": "refs/heads/main",
                "GIT_TERMINAL_PROMPT": "0",
                "PYTHONUNBUFFERED": "1",
            })
            try:
                collect_ok = self.run(self.root, "scripts/websub_ingest.sh", env, deadline)
                # The collector now hands its rows to the single writer as a
                # local patch. Publish that patch before building the feed.
                archive_ok = collect_ok and self.run(
                    self.root, "scripts/publish_websub_patch.sh", env, deadline
                )
                feed_ok = archive_ok and self.run(
                    self.root, "scripts/publish_content_feed.sh", env, deadline
                )
                print(json.dumps({
                    "event": "direct-websub", "ids": len(ids),
                    "collect_ok": collect_ok, "archive_ok": archive_ok,
                    "feed_ok": feed_ok,
                    "elapsed_ms": round((time.monotonic() - start) * 1000),
                }), flush=True)
                return bool(feed_ok)
            finally:
                fcntl.flock(lock, fcntl.LOCK_UN)


def handler_for(token: str, ingest):
    """Only return 204 after the shared collector and publisher succeeded."""
    if not token:
        raise ValueError("missing direct token")

    class Handler(BaseHTTPRequestHandler):
        def setup(self):
            super().setup()
            self.connection.settimeout(5)

        def reply(self, status: int):
            self.send_response(status)
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", "0")
            self.send_header("Connection", "close")
            self.end_headers()
            self.close_connection = True

        def do_GET(self):
            self.reply(200 if self.path == "/health" else 404)

        def do_POST(self):
            if self.path != "/ingest":
                return self.reply(404)
            provided = self.headers.get("Authorization", "")
            if not hmac.compare_digest(provided.encode(), ("Bearer " + token).encode()):
                return self.reply(401)
            if self.headers.get_content_type() != "application/json":
                return self.reply(415)
            try:
                count = int(self.headers.get("Content-Length", ""))
                if not 1 <= count <= MAX_BODY:
                    return self.reply(413)
                ids = decode_event(self.rfile.read(count))
            except (ValueError, OSError):
                return self.reply(400)
            try:
                status = 204 if ingest(ids) else 503
            except Exception:
                # Do not echo credentials, git URLs, subprocess errors or XML.
                status = 503
                print("direct-websub: processing error; fallback required", flush=True)
            self.reply(status)

        def log_message(self, format, *args):
            # Event timings are logged by Worker, not raw HTTP headers.
            pass

    return Handler


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--checkout", type=Path, required=True)
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8765)
    args = parser.parse_args()
    if os.environ.get("IKAHIVE_DIRECT_WORKER_ENABLED") != "1":
        parser.error("worker disabled; explicit opt-in required")
    token = os.environ.get("WEBSUB_DIRECT_TOKEN", "")
    if len(token) < 32 or not os.environ.get("YOUTUBE_API_KEY"):
        parser.error("a strong direct token and YouTube API key are required")
    root = args.checkout.resolve()
    try:
        verify_checkout(root)
    except (ValueError, subprocess.SubprocessError, OSError):
        parser.error("dedicated owner-approved archive clone not configured")
    worker = Worker(root)
    with ThreadingHTTPServer((args.host, args.port), handler_for(token, worker.ingest)) as server:
        print("IKAHIVE direct worker listening; proxy with HTTPS before external use", flush=True)
        server.serve_forever()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
