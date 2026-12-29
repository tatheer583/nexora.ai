# Claude Code & OpenAI Codex Status (Community Preview)

Desktop Preview.10 supports opt-in [Codex execution](models-codex-cli.md) via the installed CLI. For Claude select **Anthropic API** and provide an API key. Claude Code subscription sign-in is unavailable. See [Anthropic's account guidance](https://code.claude.com/docs/en/legal-and-compliance).

## Available Today in Community Preview
- **Offline Deterministic Engine (`offline_fixture`):** Works immediately with zero external accounts or API spend.
- **Optional Local Ollama (`local_ollama`):** Loopback-only (`127.0.0.1` / `localhost` / `[::1]`) with `/api/show` local metadata verification. Set `OLLAMA_NO_CLOUD=1` on your Ollama server for strict offline operation.

See [docs/models-claude-code.md](./models-claude-code.md), [docs/models-codex-cli.md](./models-codex-cli.md), and [docs/models-local-ollama.md](./models-local-ollama.md) for detailed boundaries.
