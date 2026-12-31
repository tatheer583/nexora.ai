"""Bounded synthetic checks for a disposable Google Colab CPU checkout."""
from __future__ import annotations

import hashlib
import json
import os
from pathlib import Path
import re
import signal
import subprocess
import tarfile
import time
import urllib.request

NODE = "24.19.0"
# https://nodejs.org/dist/v24.19.0/SHASUMS256.txt
NODE_SHA = "14b342e71204f811bde6153be8e04b62aef63c236fef92b55f9c83154b409647"
FEED_SHA = "21d263ee1c8cd5059c0bac112c2dc6dba02bed45c2e4edd4d414479b07767dbc"
ROOT = Path(__file__).resolve().parents[3]
DESKTOP, CLI = ROOT / "Desktop", ROOT / "CLI"


def digest(file: Path) -> str:
    hasher = hashlib.sha256()
    with file.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            hasher.update(chunk)
    return hasher.hexdigest()


def require(condition, message):
    if not condition:
        raise ValueError(message)


def review_lock(lock: Path) -> dict:
    entries = json.loads(lock.read_bytes())["packages"]
    require("" in entries and len(entries) > 1, "Missing locked packages")
    for name, spec in entries.items():
        if not name:
            continue
        require(name.startswith("node_modules/") and ".." not in name.split("/"),
                "Unexpected package path")
        if spec.get("inBundle") and not spec.get("resolved"):
            # Bundled dependencies inherit the containing tarball's digest.
            parent = name.rsplit("/node_modules/", 1)[0]
            require(parent != name and parent in entries and entries[parent].get("resolved"),
                    "Unpinned bundle parent")
            continue
        require(spec.get("resolved", "").startswith("https://registry.npmjs.org/") and
                re.fullmatch(r"sha512-[A-Za-z0-9+/]{86}==", spec.get("integrity", "")),
                "Unexpected package registry or missing SHA-512")
    return {"packages": len(entries) - 1, "sha256": digest(lock)}


def install_node(work: Path) -> Path:
    name = f"node-v{NODE}-linux-x64"
    file = work / "node.tar.xz"
    with urllib.request.urlopen(f"https://nodejs.org/dist/v{NODE}/{name}.tar.xz", timeout=45) as src:
        require(src.status == 200, "Node download unavailable")
        with file.open("xb") as dest:
            for _ in range(96):
                chunk = src.read(1024 * 1024)
                if not chunk:
                    break
                dest.write(chunk)
    require(digest(file) == NODE_SHA, "Node archive digest mismatch")
    require(hasattr(tarfile, "data_filter"), "Use a current Python runtime with safe tar extraction")
    with tarfile.open(file, "r:xz") as archive:
        archive.extractall(work, filter="data")
    return work / name / "bin"


def test_summary(output: str) -> dict:
    """A zero exit code or a matched glob alone is insufficient evidence."""
    result = {}
    for key in ("tests", "pass", "fail", "cancelled", "skipped", "todo"):
        counts = re.findall(rf"^# {key} (\d+)\s*$", output, flags=re.MULTILINE)
        require(len(counts) == 1, f"Missing or ambiguous TAP count for {key}")
        result[key] = int(counts[0])
    return result


def run_child(command: list[str], cwd: Path, env: dict, limit: int, *, stdout_only=False):
    errors = subprocess.DEVNULL if stdout_only else subprocess.STDOUT
    with subprocess.Popen(command, cwd=cwd, stdin=subprocess.DEVNULL,
                          env=env, stdout=subprocess.PIPE, stderr=errors,
                          text=True, errors="replace", start_new_session=True) as child:
        try:
            output = child.communicate(timeout=limit)[0]
        except subprocess.TimeoutExpired:
            os.killpg(child.pid, signal.SIGKILL)
            child.communicate()
            raise TimeoutError(f"Time limit of {limit}s exceeded") from None
        return child.returncode, output


class Receipt:
    def __init__(self, work: Path, commit: str):
        self.path = work / "receipt.json"
        self.end = time.monotonic() + 1200
        self.data = {
            "commit": commit, "status": "INCOMPLETE", "steps": [],
            "runtime": "Linux x64 CPU", "node": NODE, "stress_scale": 10,
            "excluded": ["native Electron", "physical devices", "Docker runtime",
                         "account sign-in", "model inference", "publication"],
        }

    def save(self):
        stage = self.path.with_suffix(".tmp")
        stage.write_text(json.dumps(self.data, indent=2) + "\n", encoding="utf-8")
        stage.replace(self.path)

    def step(self, name, action, *, needs=True):
        start = time.monotonic()
        row = {"name": name, "state": "BLOCKED"}
        self.data["steps"].append(row)
        try:
            if not needs:
                return False
            require(start < self.end, "Overall time limit reached")
            row["state"] = "FAIL"
            extra = action(row)
            if extra:
                row["details"] = extra
            row["state"] = "PASS"
            return True
        except (ValueError, TimeoutError) as err:
            row["reason"] = str(err)[:160]
            return False
        except Exception as err:
            # Do not copy environment values, pairing codes, paths or raw logs.
            row["reason"] = type(err).__name__
            return False
        finally:
            row["seconds"] = round(time.monotonic() - start, 2)
            self.save()
            print(f"{row['state']:7} {name}", row.get("counts", row.get("reason", "")), flush=True)

    def command(self, name, cwd, command, env, *, needs=True, tests=False, limit=240):
        def action(row):
            code, text = run_child(command, cwd, env, max(1, min(limit, int(self.end - time.monotonic()))))
            row["exit"] = code
            if tests:
                row["counts"] = counts = test_summary(text)
                # Keep TAP test numbers only. Child output can include synthetic secrets.
                row["failed_test_numbers"] = re.findall(r"^not ok (\d+) ", text, re.MULTILINE)[:30]
                require(counts["tests"] > 0 and counts["pass"] == counts["tests"] and
                        not any(counts[k] for k in ("fail", "cancelled", "skipped", "todo")),
                        "Some tests did not pass")
            elif code:
                row["compiler_errors"] = re.findall(
                    r"^[\w./-]+\(\d+,\d+\): error TS\d+", text, re.MULTILINE)[:25]
            require(code == 0, f"Command exited with status {code}")
        return self.step(name, action, needs=needs)

    def finish(self):
        rows = self.data["steps"]
        passed = rows and all(r["state"] == "PASS" for r in rows)
        self.data["status"] = "PASS" if passed else "INCOMPLETE"
        self.save()
        return self.data["status"] == "PASS"
