"""Linux smoke check of the actual CLI archives in an empty folder."""
from __future__ import annotations

import hashlib
import http.client
import json
import os
from pathlib import Path
import re
import select
import subprocess
import tarfile
import tempfile
import time
import zipfile

from checks import CLI, ROOT, digest, require, run_child

DOCUMENTS = {
    "LICENSE": CLI / "LICENSE",
    "NOTICE": CLI / "NOTICE",
    "NOTICE-Desktop": ROOT / "Desktop/NOTICE",
    "COMMUNITY_LICENSE_SCOPE.md": ROOT / "COMMUNITY_LICENSE_SCOPE.md",
    "TRADEMARKS.md": ROOT / "TRADEMARKS.md",
    "THIRD_PARTY_NOTICES.md": ROOT / "THIRD_PARTY_NOTICES.md",
}
EXPECTED = set(DOCUMENTS) | {"nexora", "nexora.cmd", "nexora.mjs", "README.txt"}


def read_archive(file: Path):
    if file.suffix == ".zip":
        with zipfile.ZipFile(file) as archive:
            require(len(archive.namelist()) == len(EXPECTED) and set(archive.namelist()) == EXPECTED,
                    "Unexpected ZIP inventory")
            require(all(item.file_size <= 16_777_216 for item in archive.infolist()), "Oversize ZIP member")
            return {name: archive.read(name) for name in EXPECTED}
    with tarfile.open(file, "r:gz") as archive:
        items = archive.getmembers()
        require(len(items) == len(EXPECTED) and {m.name for m in items} == EXPECTED,
                "Unexpected TAR inventory")
        require(all(m.isfile() and m.size <= 16_777_216 for m in items), "Unsafe TAR member")
        require(all(m.mode == (0o755 if m.name in ("nexora", "nexora.mjs") else 0o644)
                    for m in items), "Unexpected TAR permissions")
        return {m.name: archive.extractfile(m).read() for m in items}


def verify_archives(work: Path):
    version = json.loads((CLI / "package.json").read_bytes())["version"]
    files = [CLI / "out" / f"nexora-cli-{version}.{ext}" for ext in ("zip", "tar.gz")]
    win, unix = map(read_archive, files)
    require(win == unix, "Archive members differ")
    for name, original in DOCUMENTS.items():
        require(unix[name] == original.read_bytes().replace(b"\r\n", b"\n"), "Notice mismatch")
    require(unix["nexora.mjs"] == (CLI / "dist/nexora.mjs").read_bytes(), "Mismatched CLI binary")
    for name in ("nexora", "nexora.mjs"):
        target = work / name
        with target.open("xb") as handle:
            handle.write(unix[name])
        target.chmod(0o755)
    return {file.name: digest(file) for file in files}


def request(port, route, code=None):
    conn = http.client.HTTPConnection("127.0.0.1", port, timeout=4)
    try:
        if code is None:
            conn.request("GET", route)
        else:
            conn.request("POST", route, json.dumps({"code": code}), {
                "Content-Type": "application/json", "Origin": f"http://127.0.0.1:{port}",
                "X-Nexora-Client": "browser-v1",
            })
        response = conn.getresponse()
        return response.status, response.read(4 * 1024 * 1024)
    finally:
        conn.close()


def exercise_browser(base, folder, env, expected):
    import pty
    master, slave = pty.openpty()
    process = None
    try:
        process = subprocess.Popen(base, cwd=folder, env=env,
                                   stdin=slave, stdout=subprocess.DEVNULL, stderr=slave)
        data = b""
        deadline = time.monotonic() + 15
        port = code = None
        while time.monotonic() < deadline and process.poll() is None:
            if not select.select([master], [], [], 0.25)[0]:
                continue
            data = (data + os.read(master, 4096))[-8192:]
            port = re.search(rb"Open http://127\.0\.0\.1:(\d+) on this device", data)
            code = re.search(rb"Pair owner for two minutes: ([A-Za-z0-9_-]{16})", data)
            if port and code:
                break
        require(port and code, "The detached CLI did not start the interactive companion")
        port = int(port[1])
        for route in ("/", "/team.js", "/team.css"):
            status, body = request(port, route)
            require(status == 200 and hashlib.sha256(body).hexdigest() == expected[route],
                    "Served asset differs from the built client")
        require(request(port, "/nexora.mjs")[0] == 404, "Unexpected asset available")
        invite = code[1].decode("ascii")
        status, body = request(port, "/api/v1/pair", invite)
        require(status == 200 and json.loads(body)["actor"]["role"] == "owner", "Pairing failed")
        require(request(port, "/api/v1/pair", invite)[0] == 401, "Invite was reusable")
        os.write(master, b"q\n")
        require(process.wait(timeout=8) == 0, "Unclean companion shutdown")
    finally:
        os.close(slave)
        os.close(master)
        if process is not None and process.poll() is None:
            process.kill()
            process.wait()


def run(work: Path, env: dict):
    with tempfile.TemporaryDirectory(dir=work) as tmp:
        folder = Path(tmp)
        hashes = verify_archives(folder)
        db = str(folder / "synthetic.sqlite")
        base = [str(folder / "nexora"), "team"]
        def command(action):
            # Node's SQLite warning belongs on stderr and is not JSON.
            status, text = run_child(base + [action, "--db", db, "--json"], folder, env, 12,
                                     stdout_only=True)
            require(status == 0, f"Standalone CLI {action} failed")
            return json.loads(text)

        command("init")
        command("enable")
        command("web-on")
        before = command("doctor")
        require(before["integrity"] and not before["service"], "Unexpected initial state")
        expected = {route: digest(ROOT / "Desktop/web-dist" / name)
                    for route, name in (("/", "index.html"), ("/team.js", "team.js"), ("/team.css", "team.css"))}
        require(before["webClient"] == expected, "Embedded and standalone web builds differ")
        exercise_browser(base + ["serve", "--db", db], folder, env, expected)
        after = command("doctor")
        require(after["integrity"] and not after["service"], "Failed to release the service lease")
        return {"archive_sha256": hashes, "browser_assets": 3, "pair_reuse_rejected": True}
