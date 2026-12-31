"""Tiny offline fixtures for the Colab verifier. No app build or external calls."""
import contextlib
import io
import json
import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

import checks


def tap(passed=3, skipped=0):
    return (f"# tests {passed + skipped}\n# pass {passed}\n# fail 0\n"
            f"# cancelled 0\n# skipped {skipped}\n# todo 0\n")


class Validation(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.report = checks.Receipt(self.root, "f" * 40)

    def record(self, text, code=0):
        with patch.object(checks, "run_child", return_value=(code, text)), \
                contextlib.redirect_stdout(io.StringIO()):
            return self.report.command("unit", self.root, ["unused"], {}, tests=True)

    def test_complete_tap(self):
        self.assertTrue(self.record(tap()))
        self.assertTrue(self.report.finish())
        self.assertEqual(json.loads(self.report.path.read_text())["steps"][0]["counts"]["pass"], 3)

    def test_cli_json_is_separate_from_warnings(self):
        cmd = [sys.executable, "-I", "-B", "-c",
               "import sys; print('warning', file=sys.stderr); print('{}')"]
        status, body = checks.run_child(cmd, self.root, dict(os.environ), 10, stdout_only=True)
        self.assertEqual(status, 0)
        self.assertEqual(json.loads(body), {})

    def test_reject_empty_partial_and_duplicate_reports(self):
        for output in ("", tap(0), tap(2, 1), tap() + tap(), tap().replace("# todo 0", "")):
            with self.subTest(output=output):
                self.assertFalse(self.record(output))
        self.assertFalse(self.report.finish())

    def test_child_failure_and_private_output(self):
        self.assertFalse(self.record("private fixture\n" + tap(), 1))
        self.assertFalse(self.report.finish())
        self.assertNotIn("private fixture", self.report.path.read_text())

    def test_blocked_test_does_not_run(self):
        with patch.object(checks, "run_child") as child, contextlib.redirect_stdout(io.StringIO()):
            self.assertFalse(self.report.command("blocked", self.root, [], {}, needs=False))
            child.assert_not_called()
        self.assertFalse(self.report.finish())
        self.assertEqual(self.report.data["steps"][0]["state"], "BLOCKED")

    def test_reject_foreign_or_unpinned_packages(self):
        file = self.root / "package-lock.json"
        for spec in ({"resolved": "https://registry.npmjs.org.invalid/x"},
                     {"resolved": "https://registry.npmjs.org/x", "integrity": "bad"},
                     {"inBundle": True}):
            file.write_text(json.dumps({"packages": {"": {}, "node_modules/demo": spec}}))
            with self.assertRaises(ValueError):
                checks.review_lock(file)

    def test_real_locks_and_frozen_feed(self):
        for project in (checks.ROOT, checks.DESKTOP):
            self.assertGreater(checks.review_lock(project / "package-lock.json")["packages"], 0)
        self.assertEqual(checks.digest(checks.ROOT / "public/update-manifest.json"), checks.FEED_SHA)


if __name__ == "__main__":
    unittest.main()
