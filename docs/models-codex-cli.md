# Codex account sign-in

In the Desktop source build, select **Connections → OpenAI Codex → Sign in with ChatGPT**. This is an optional account check. It does not start a model request, enable hosted chat, or import account usage.

1. Install the [official Codex CLI](https://github.com/openai/codex) on the same computer. Nexora checks standard install locations, including the Windows npm native package. Custom executable paths and shell wrappers are unsupported.
2. Click once to check the current account. An existing ChatGPT session is reused. If another login is active, manage it in Codex before switching.
3. When prompted, finish in the default browser within two minutes. Keep Connections open until the result appears. The CLI owns the loopback callback. Never paste a redirect URL or tokens into chat.
4. Use **Cancel sign-in** to stop waiting. Use Codex itself to sign out. Removing a profile leaves the CLI account intact.

## Run a turn

Save a Codex profile. Use `default` or an account-supported Codex model ID. Allow requests with unknown costs in Connections, select the profile with `/model`, then review the confirmation. The [noninteractive CLI](https://developers.openai.com/codex/noninteractive/) receives the prompt on standard input and runs in a temporary directory with a read-only sandbox, user configuration ignored, and shell tools disabled. A compatible recent CLI is required. API-key CLI sessions are declined. Use OpenAI API for separate API billing.

Nexora uses the [Codex app server account flow](https://developers.openai.com/codex/app-server/). No visible terminal is required. Account credentials remain under the CLI's storage policy. A signed-in status does not establish model entitlement. For other providers see [API setup](CUSTOM_AI_PROVIDERS.md). See [privacy details](../PRIVACY.md).
