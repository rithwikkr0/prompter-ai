# Prompter AI

Prompter AI improves drafts before you send them to an AI assistant. Open the floating icon and choose Enhance to improve a chat draft in place. The sidebar offers prompt analysis and an optional clarification interview. The default mode requires no API key.

[Website and demo](https://rithwikkr0.github.io/prompter-ai/) · [Download v2.4.1 ZIP](https://github.com/rithwikkr0/prompter-ai/releases/download/v2.4.1/Prompter-AI-v2.4.1.zip) · [Report an issue](https://github.com/rithwikkr0/prompter-ai/issues)

## Install the extension

1. Download and extract the release ZIP into a folder you can keep.
2. Open `chrome://extensions` and enable **Developer mode**.
3. Choose **Load unpacked** and select the extracted folder containing `manifest.json`.
4. Pin **Prompter AI** from the Extensions menu and refresh any open chat pages.

See the [installation guide](docs/installation.md) for updates, uninstalling and Chromium variants. This ZIP is a manual installation via GitHub Releases.

## Enhance a draft in your chat

Type a draft, click the Prompter AI icon and choose **Enhance**. The resulting text replaces the draft in your current editor and a compact **Undo** restores it while the editor is unchanged. You send the prompt yourself. Choose **Open Sidebar** for advanced tools, **Templates** for reusable prompts or **Capsule** to carry selected context into another conversation.

## Engines and browser integration

- **On-device AI** uses Chrome’s [Prompt API](https://developer.chrome.com/docs/ai/prompt-api) when available. Chrome manages the model, and the first download requires a supported device and internet access. See [device requirements](https://developer.chrome.com/docs/ai/get-started).
- **Offline rules** structure a prompt locally when the browser model is unavailable or the user selects rules. This mode uses deterministic text processing.
- **Optional cloud AI** connects directly to Gemini, OpenAI, Anthropic, Groq or OpenRouter using a key you supply. See the [provider guide](docs/api-guide.md) for data and billing details.

Targeted chat platforms are ChatGPT, Gemini, Claude, Perplexity, Microsoft Copilot and Grok. Conversation context includes only the content the integration can access in the current chat. Select Prompt Only or Manual Context for tighter control. Enhanced drafts stay under your control, and history and preferences are stored in the browser. Read the [privacy policy](PRIVACY.md) and [terms](TERMS.md).

## Develop

Use Node.js 22.12 or newer (CI uses Node.js 24) and PowerShell for ZIP packaging.

```sh
npm ci
npm run lint
npm run typecheck
npm test
npm run package
npx playwright install chromium
npm run test:browser
```

Run `npm run dev` for the React development app, `npm run build` for the unpacked extension and `npm run build:site` to stage the public website in `site-dist/`. See [architecture](docs/architecture.md), [testing](docs/testing.md), [release instructions](docs/release.md) and [contributing](CONTRIBUTING.md).

## Attribution

Created by Rithwik K R. Early versions were developed for Google Builder Series 2026. Prompter AI is distributed under the [MIT License](LICENSE).

Version 2.4.0 adds local Capsules for continuing work in another conversation.
