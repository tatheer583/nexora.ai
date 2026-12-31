# Test the public Nexora branch in Colab

[Open in Google Colab](https://colab.research.google.com/github/tatheer583/nexora.ai/blob/b7e768cecb114efd851e86812dab5b9ffb9ba697/docs/nexora/qa/verify.ipynb)

1. Use a fresh hosted **CPU** runtime with no mounted Drive and no notebook secrets. If Colab asks you to buy compute, stop.
2. Review the cell, then press **▶** once and keep the tab open. Allow up to 20 minutes for the checks after the source download.
3. Save the small JSON report. If the download is blocked, open the printed folder under **Files** in Colab and download the JSON before the runtime disconnects.

The launcher is pinned to [`b27bf82`](https://github.com/tatheer583/nexora.ai/tree/b27bf82d7fad41d5724003a7e53d4d305a7fd0f1) on [the public work-order branch](https://github.com/tatheer583/nexora.ai/tree/nexora/hybrid-20261230-144506). It checks the Git commit and tree before executing the test runner. Later changes to this branch do not silently change what the notebook runs. The notebook itself and its contract tests were added after that snapshot. There is no need to clone the repository on your computer.

## Reading the result

**PASS** requires every scheduled stage to pass. **INCOMPLETE** means at least one check failed, was blocked or did not finish. A green cell or a successful download alone is insufficient. Use the stage name, exit code, TAP counts and any failed test numbers to locate the failing suite. A missing report is an interrupted run.

| Check | What it covers |
| --- | --- |
| Source | Revision, working tree, npm locks, frozen update feed, verified Node.js archive |
| Application | Type checks, production site build, Desktop bundles, local web client and CLI |
| Tests | Site, Desktop core, 10× synthetic stress fixtures and CLI suites |
| Archives | ZIP and tar.gz contents, license files, Unix modes and byte reproducibility |
| Local service | Real extracted Unix CLI, loopback HTML, CSS and JavaScript, one-use pairing and shutdown |
| Final state | Output digests and unchanged tracked files |

The run uses a non-root process and a disposable profile. It fetches source from GitHub, Node from nodejs.org and pinned packages from the npm registry. It supplies no provider credentials and uses synthetic workspaces. No report is pushed back to GitHub. This check does not certify native Electron installation, the Windows command shim, graphical browser behavior, Docker, live AI accounts, or external integrations. It leaves the installed downloads and automatic update policy unchanged.

## Maintainer checks

The small verifier tests need only Python's standard library. From the repository root run

```sh
python -B -m unittest discover -s docs/nexora/qa -p "test_*.py" -v
```

To review a new snapshot, first push and verify its source commit on the public development branch. Read that commit's tree with `git show -s --format=%T <commit>`. Update both pins and the notebook's source link, clear all outputs, rerun the verifier tests and validate against the Jupyter v4.5 schema. Link the new notebook commit only after its public bytes have been checked.
