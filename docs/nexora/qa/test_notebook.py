"""Offline contract tests for the Colab launcher, without a browser or account."""
import ast
import contextlib
import io
import json
import re
from pathlib import Path
from types import SimpleNamespace
import unittest
from unittest.mock import MagicMock, patch

NB = json.loads(Path(__file__).with_name("verify.ipynb").read_text(encoding="utf8"))
CODE = "".join(NB["cells"][1]["source"])
TREE = ast.parse(CODE)


def sandbox():
    # Run only the launcher definition against fake Git, process and disk boundaries.
    # Never evaluate the notebook's import, download or top-level execution statements.
    function = next(n for n in TREE.body if isinstance(n, ast.FunctionDef) and n.name == "run_nexora")
    constants = {n.targets[0].id: n.value.value for n in TREE.body if isinstance(n, ast.Assign)
                 and isinstance(n.value, ast.Constant)}
    host = SimpleNamespace(geteuid=lambda: 0, getenv=lambda key, default=None: default, chown=MagicMock())
    work, path = MagicMock(), MagicMock()
    path.return_value.is_dir.return_value = True
    path.return_value.exists.return_value = False
    path.side_effect = lambda name: work if name == "scratch" else path.return_value
    result = work.__truediv__.return_value
    result.is_symlink.return_value = False
    result.is_file.return_value = True
    result.stat.return_value = SimpleNamespace(st_size=128)
    result.read_text.return_value = json.dumps({
        "commit": constants["REVISION"], "steps": [{"state": "PASS"}], "status": "PASS"})
    temp = MagicMock()
    temp.TemporaryDirectory.return_value.__enter__.return_value = "scratch"
    child = MagicMock()
    child.Popen.return_value.returncode = 0

    def git(argv, **kwargs):
        name = {"FETCH_HEAD": "REVISION", "FETCH_HEAD^{tree}": "TREE"}.get(argv[-1])
        return SimpleNamespace(returncode=0, stdout=constants.get(name, ""))

    child.run.side_effect = git
    namespace = {
        **constants, "Path": path, "tempfile": temp, "os": host, "subprocess": child,
        "re": re, "json": json,
        "platform": SimpleNamespace(machine=lambda: "x86_64", system=lambda: "Linux"),
        "pwd": SimpleNamespace(getpwnam=lambda _: SimpleNamespace(pw_gid=65534, pw_uid=65534)),
    }
    exec(compile(ast.Module(body=[function], type_ignores=[]), "launcher", "exec"), namespace)
    return namespace


class Launcher(unittest.TestCase):
    def setUp(self):
        self.context = sandbox()
        self.proc = self.context["subprocess"]
        self.logs = contextlib.redirect_stdout(io.StringIO())
        self.logs.__enter__()
        self.addCleanup(self.logs.__exit__, None, None, None)

    def test_no_outputs_no_account_and_only_one_code_cell(self):
        self.assertEqual([cell["cell_type"] for cell in NB["cells"]], ["markdown", "code"])
        self.assertEqual(NB["cells"][1]["outputs"], [])
        self.assertIsNone(NB["cells"][1]["execution_count"])
        self.assertNotIn("accelerator", NB["metadata"])
        self.assertNotIn("drive.mount", CODE)
        self.assertNotIn("userdata.get", CODE)
        self.assertNotIn("shell=True", CODE)

    def test_unprivileged_child_uses_only_temporary_profile(self):
        self.context["run_nexora"]()
        self.proc.Popen.assert_called_once()
        for call in [*self.proc.run.call_args_list, self.proc.Popen.call_args]:
            options = call.kwargs
            self.assertNotEqual(options["user"], 0)
            self.assertEqual(options["extra_groups"], [])
            self.assertEqual(set(options["env"]), {
                "PATH", "HOME", "TMPDIR", "LANG", "GIT_CONFIG_NOSYSTEM", "GIT_TERMINAL_PROMPT",
                "NEXORA_COLAB_CHECK",
            })
        self.assertEqual(self.proc.Popen.call_args.args[0][-1], self.context["REVISION"])
        self.assertEqual(self.proc.Popen.return_value.wait.call_args.kwargs["timeout"], 1200)

    def test_wrong_tree_stops_before_application_execution(self):
        self.proc.run.side_effect = lambda args, **_: SimpleNamespace(
            returncode=0, stdout=self.context["REVISION"])
        with self.assertRaisesRegex(RuntimeError, "Source mismatch"):
            self.context["run_nexora"]()
        self.proc.Popen.assert_not_called()

    def test_accelerator_stops_before_git(self):
        with patch.object(self.context["os"], "getenv", return_value="1"):
            with self.assertRaisesRegex(RuntimeError, "CPU"):
                self.context["run_nexora"]()
        self.proc.run.assert_not_called()
        self.proc.Popen.assert_not_called()

    def test_nonzero_exit_overrides_passing_fixture(self):
        self.proc.Popen.return_value.returncode = 1
        self.assertEqual(self.context["run_nexora"]()["status"], "INCOMPLETE")

    def test_symlink_report_is_rejected(self):
        self.context["Path"]("scratch").__truediv__.return_value.is_symlink.return_value = True
        with self.assertRaisesRegex(RuntimeError, "No usable report"):
            self.context["run_nexora"]()


if __name__ == "__main__":
    unittest.main()
