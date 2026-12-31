"""Run the public branch checks once in the temporary checkout owned by the notebook."""
import os
from pathlib import Path
import platform
import re
import shutil
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
import checks
import standalone

from checks import CLI, DESKTOP, ROOT, FEED_SHA, NODE, Receipt, digest, require, run_child


def preflight(work, commit, env):
    require(platform.system() == "Linux" and platform.machine() == "x86_64", "Use an x64 Linux CPU runtime")
    require(hasattr(os, "geteuid") and os.geteuid() != 0, "Run the checks as a non-root account")
    require(work.name.startswith("nexora-qa-") and work.resolve() == ROOT.parent and
            ROOT.name == "source" and ROOT.is_dir(), "Expected an isolated scratch checkout")
    require(shutil.disk_usage(work).free >= 2 * 1024**3, "Less than 2 GiB free in scratch storage")
    require(re.fullmatch(r"[a-f0-9]{40}", commit), "Invalid revision")
    code, head = run_child(["git", "rev-parse", "HEAD"], ROOT, env, 10)
    require(code == 0 and head.strip() == commit, "Checkout revision mismatch")
    code, dirt = run_child(["git", "status", "--porcelain"], ROOT, env, 15)
    require(code == 0 and not dirt.strip(), "Checkout has unexpected edits")
    require(digest(ROOT / "public/update-manifest.json") == FEED_SHA, "Frozen feed differs")
    return {str(lock.relative_to(ROOT)): checks.review_lock(lock)
            for lock in (ROOT / "package-lock.json", DESKTOP / "package-lock.json")}


def suite(folder, *, stress=False):
    tests = sorted(p.name for p in (folder / "tests").glob("*.test.mjs")
                   if (p.name == "stress-invariants.test.mjs") == stress)
    require(tests, "No suite files matched")
    return ["node", "--test", "--test-reporter=tap", "--test-concurrency=1",
            *["tests/" + name for name in tests]]


def validate_build(folder):
    files = {p.relative_to(ROOT).as_posix(): digest(p) for p in sorted(folder.rglob("*"))
             if p.is_file() and not p.is_symlink()}
    require(files, "Expected build files")
    return files


def run(work: Path, commit: str):
    env = {
        "PATH": "/usr/local/bin:/usr/bin:/bin", "HOME": str(work / "home"),
        "TMPDIR": str(work / "scratch"), "TZ": "UTC", "LANG": "C.UTF-8",
        "GIT_CONFIG_NOSYSTEM": "1", "GIT_TERMINAL_PROMPT": "0",
        "CI": "true", "OLLAMA_NO_CLOUD": "1", "ELECTRON_SKIP_BINARY_DOWNLOAD": "1",
        "npm_config_cache": str(work / "cache"), "npm_config_update_notifier": "false",
        "npm_config_fetch_retries": "0", "npm_config_registry": "https://registry.npmjs.org/",
        "npm_config_fund": "false", "npm_config_audit": "false",
    }
    report = Receipt(work, commit)
    if not report.step("Source, dependency locks and frozen feed", lambda _: preflight(work, commit, env)):
        return report.finish()

    def runtime(_):
        binaries = checks.install_node(work)
        env["PATH"] = str(binaries) + ":" + env["PATH"]
        status, version = run_child(["node", "-v"], ROOT, env, 10)
        require(status == 0 and version.strip() == "v" + NODE, "Wrong Node version")
        return {"node_archive_sha256": checks.NODE_SHA}

    if not report.step("Verified Node runtime", runtime):
        return report.finish()

    install = ["npm", "ci", "--ignore-scripts", "--no-audit", "--no-fund", "--include=dev"]
    desktop_deps = report.command("Desktop locked install", DESKTOP, install, env)
    site_deps = report.command("Website locked install", ROOT, install, env)
    env["npm_config_offline"] = "true"
    run = report.command
    run("Desktop types", DESKTOP, ["npm", "run", "typecheck"], env, needs=desktop_deps)
    desktop = run("Desktop build", DESKTOP, ["node", "scripts/build.mjs"], env, needs=desktop_deps)
    web = run("Local browser build", DESKTOP, ["node", "scripts/build-web.mjs"], env, needs=desktop_deps)
    run("CLI types", CLI, ["../Desktop/node_modules/.bin/tsc", "--noEmit", "--target", "ES2022",
                           "--module", "ESNext", "--moduleResolution", "Bundler", "--strict",
                           "--skipLibCheck", "src/nexora.ts"], env, needs=desktop_deps)
    cli = run("Standalone CLI build", CLI, ["node", "scripts/build.mjs"], env, needs=desktop_deps)
    run("Website types", ROOT, ["npm", "run", "typecheck"], env, needs=site_deps)
    site = run("Website build", ROOT, ["npm", "run", "build"], env, needs=site_deps)
    run("Website tests", ROOT, suite(ROOT), env, tests=True, needs=site)
    run("Desktop core tests", DESKTOP, suite(DESKTOP), env, tests=True, needs=desktop, limit=360)
    run("Desktop stress x10", DESKTOP, suite(DESKTOP, stress=True),
        dict(env, NEXORA_STRESS_SCALE="10"), tests=True, needs=desktop, limit=360)
    run("CLI tests and reproducible archives", CLI, suite(CLI), env, tests=True, needs=cli)
    # Packaging is independent of test order. Never run a publishing script.
    packed = run("Produce disposable CLI archives", CLI, ["node", "scripts/pack-release.mjs"], env, needs=cli)
    report.step("Archive contents, detached browser and pairing", lambda _: standalone.run(work, env),
                needs=packed and web)

    def final_state(_):
        code, diff = run_child(["git", "diff", "--name-only", "HEAD"], ROOT, env, 15)
        require(code == 0 and not diff.strip(), "A test or build edited tracked source")
        require(digest(ROOT / "public/update-manifest.json") == FEED_SHA, "Updater feed changed")
        return {folder.relative_to(ROOT).as_posix(): validate_build(folder)
                for folder in (CLI / "dist", DESKTOP / "dist", DESKTOP / "web-dist", ROOT / "dist")}

    report.step("Output hashes and unchanged tracked files", final_state, needs=desktop and cli and web and site)
    return report.finish()


if __name__ == "__main__":
    if len(sys.argv) != 2 or os.environ.get("NEXORA_COLAB_CHECK") != "disposable":
        raise SystemExit("Open the public Colab notebook in a fresh CPU runtime.")
    sys.exit(0 if run(ROOT.parent, sys.argv[1]) else 1)
