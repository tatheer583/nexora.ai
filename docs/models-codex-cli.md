# Codex account sign-in

In the Desktop source build, select **Connections → OpenAI Codex → Sign in with ChatGPT**. This is an optional account check. It does not start a model request, enable hosted chat, or import account usage.

1. Install the [official Codex CLI](https://github.com/openai/codex) on the same computer. Nexora checks standard install locations, including the Windows npm native package. Custom executable paths and shell wrappers are unsupported.
2. Click once to check the current account. An existing ChatGPT session is reused. If another login is active, manage it in Codex before switching.
3. When prompted, finish in the default browser within two minutes. Keep Connections open until the result appears. The CLI owns the loopback callback. Never paste a redirect URL or tokens into chat.
4. Use **Cancel sign-in** to stop waiting. Use Codex itself to sign out. Removing a profile leaves the CLI account intact.

Nexora uses the [Codex app server account flow](https://developers.openai.com/codex/app-server/). No visible terminal is required. Account credentials remain under the CLI's storage policy. A signed-in status does not establish model entitlement. Other hosted providers remain on hold. See [privacy details](../PRIVACY.md).
