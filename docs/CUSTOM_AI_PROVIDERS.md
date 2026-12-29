# AI Providers & Local Ollama Guide (Community Preview)

## Desktop Preview.10

1. In **Connections**, pick a provider and enter your exact model ID. Use **Change model or key** for saved API profiles. Model suggestions can go out of date.
2. Use the provider's API key for OpenAI Responses, Gemini, Anthropic Messages, OpenRouter, DeepSeek or Groq. For a custom Chat Completions server, include the API path (typically `/v1`) in the base URL. Only loopback custom servers allow an empty key. Editing the URL clears the typed key.
3. **Test** requests the model list or checks Codex login. It does not generate text. Some providers restrict listing. A listed model can still lack inference access. Use [Codex sign-in](models-codex-cli.md) for ChatGPT instead of entering a subscription password.
4. The owner can opt in to **Allow requests with unknown costs**. This switches off strict cost mode. Set a provider-side budget first. Nexora does not know every price or guarantee a dollar cap. Leave this off for offline work.
5. Choose a model using `/model` in Chat or the workflow dropdown. Check the destination in the confirmation dialog. Cancel sends nothing. Each workflow approval can cover multiple steps. Use `/usage` for recorded tokens. Missing measurements are unknown.

These controls apply to Desktop. The standalone CLI remains local. Claude Code subscription login, Antigravity and T3 are separate host integrations and remain disabled.

## Optional Local Ollama (Loopback Only)
- **Endpoint Restriction:** Only loopback URLs (`http://127.0.0.1:11434`, `http://localhost:11434`, `http://[::1]:11434`) without embedded credentials, query strings, or fragments are accepted.
- **Local Metadata Guard:** Before dispatching a prompt, Nexora queries `/api/show` and blocks `:cloud` tags, remote-host aliases, and unverified metadata.
- **Operator Responsibility:** Live local Ollama hardware egress has not yet been independently certified. Set `OLLAMA_NO_CLOUD=1` on your local Ollama server and review each model's weights license before use.

## Credential Security Guarantees
- Windows Desktop encrypts local secrets with **Windows DPAPI (`safeStorage`)**.
- Linux Desktop uses **OS Secret Service (`gnome_libsecret` / KWallet)** and refuses insecure `basic_text` disk storage (using session-only RAM fallback while preserving existing encrypted records).
- Removing a model profile deletes only its dedicated local key slot; it does not revoke credentials at an upstream issuer.

See [docs/models-local-ollama.md](./models-local-ollama.md) and [docs/models-custom-providers.md](./models-custom-providers.md) for details.
