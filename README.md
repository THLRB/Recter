# Recter Web App

Recter is a browser-based AI assistant with a small local backend. It is **not** an Electron/desktop app. The browser UI talks to a server running only on your own computer, and the server sends requests to your selected AI provider.

## Requirements

- Windows 10/11, macOS, or Linux
- Node.js 20 or newer (no npm packages are required)
- Internet connection for AI providers

## Start on Windows

1. Extract the ZIP to a normal folder (for example, Documents\Recter).
2. Install Node.js 20+ from https://nodejs.org/ if it is not already installed.
3. Double-click `start-windows.bat`.
4. Open http://127.0.0.1:4173 in Chrome or Edge.
5. Click **Providers & keys** and add your replacement API key once. Click **Save**. Recter stores it encrypted locally. For OpenRouter, Recter automatically selects `openrouter/auto`, so you do not need to choose a model manually. When you reopen settings, Recter automatically loads the OpenRouter model catalogue so you can browse it if you want.

Keep the terminal window open while using Recter. To stop the app, close that terminal window or press Ctrl+C.

## Providers

Gemini, Groq, OpenRouter, Z.ai, AIHubMix, Requesty, OpenAI, DeepSeek, Mistral, and Anthropic/Claude are available. Most use the OpenAI-compatible Chat Completions API; Anthropic uses its Messages API.

Provider model catalogs and model access depend on your account, key, region, and provider. OpenRouter supports automatic model selection through `openrouter/auto`; its `/models` endpoint is also loaded automatically when the settings panel opens if a key is saved. Other providers can use **Load models** where supported. For OpenAI, the current GPT-6.2 model IDs include `gpt-6.2-astra` and `gpt-6.2-sol`; load your account's model catalogue or enter an exact model ID that your API key is authorized to use.

## API key security

- Keys are entered into the local app and sent to the local backend, not embedded in the HTML or JavaScript.
- The backend listens on `127.0.0.1` only, not your Wi-Fi/network interface.
- Keys are encrypted at rest with AES-256-GCM in `data/.recter-vault`; the random encryption key is in `data/.recter-key`.
- **Back up both files together** if you need to move your setup. If you lose either one, the saved vault cannot be unlocked.
- Never upload `data/.recter-key` or `data/.recter-vault` to GitHub or share them. Keep the whole folder private.
- If a key was previously pasted into a chat, rotate/revoke it at its provider before saving a replacement. The project does not contain any of your previously pasted secret strings.

This local-first setup is intended for personal use on your own computer. Do not expose port 4173 to the internet or use it as a public hosted website without adding proper user authentication, TLS, and deployment security.

## Current capabilities and limits

- AI chat with provider fallback in the configured order.
- Voice input (browser support required) and read-aloud replies.
- YouTube, Google, and Maps search action links.
- HTML game/site generation with sandboxed preview and HTML download.
- Provider model discovery and encrypted local key storage.
- OpenRouter automatic model routing with `openrouter/auto`; no manual model selection is required.

Image generation (including Nano Banana 3) and video generation are **not included in this source snapshot**. They require dedicated image/video API integrations; this build currently provides chat, model discovery, voice, search actions, and generated HTML previews.

Recter does not have unrestricted control of your computer, cannot book/pay for things autonomously, and does not run arbitrary shell commands. Generated HTML is previewed in a sandbox. Always inspect generated code before using it online.

## Troubleshooting

- **Page won't open:** keep the terminal running and use exactly `http://127.0.0.1:4173`.
- **Port is busy:** close another Recter instance, or start with `set PORT=4174` then `node server.js` in Command Prompt and open `http://127.0.0.1:4174`.
- **No model list:** check the provider key and base URL. OpenRouter chat can still use `openrouter/auto` even if the catalogue cannot be fetched.
- **Provider errors:** verify key status, model access, account credits/limits, and provider service status.
- **Vault won't unlock:** restore the matching `.recter-key` file. Do not delete or replace either vault file unless you intend to configure keys again.