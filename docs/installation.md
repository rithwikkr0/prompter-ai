# Installation guide

1. [Download the latest release](https://github.com/rithwikkr0/prompter-ai/releases/latest) and extract the versioned `Prompter-AI-v*.zip` asset. Keep the extracted folder in a stable location.
2. Open `chrome://extensions`. On Edge use `edge://extensions`. On Brave use `brave://extensions`.
3. Enable **Developer mode**, choose **Load unpacked**, and select the extracted folder that directly contains `manifest.json`.
4. Open the browser’s Extensions menu and pin **Prompter AI**. Refresh any supported AI tabs that you had open.
5. Open Prompter AI and try automatic mode. The [provider guide](api-guide.md) explains optional model or key setup.

This release uses manual Developer mode installation. Browser and administrator policies can restrict that installation method.

## Updates and removal

To update, back up data you want to keep, extract the new ZIP elsewhere and replace the contents of the original loaded folder with the new runtime files. Reload Prompter AI on the extensions page and refresh open chat tabs. Retaining the same loaded path helps keep the existing extension identity and settings.

To remove Prompter AI, export any history or presets you want to keep, then choose **Remove** on its browser extensions card. You can delete the extracted folder afterward.

## Troubleshooting

- For a missing manifest error, select the folder with `manifest.json`, one level above the JS and icons.
- For a missing widget, refresh the chat and check extension site access. Layout changes can affect the widget or context capture. The extension toolbar still opens the independent editor.
- For unavailable on-device AI, check [Chrome’s environment and storage requirements](https://developer.chrome.com/docs/ai/get-started), use the local rules engine or configure an optional provider.
- Include the release version, browser version and affected site when [reporting a bug](https://github.com/rithwikkr0/prompter-ai/issues). Remove private prompts, chat data and API keys from the report.

## Optional dedicated enhancement chats

In the Dashboard, expand **Use a dedicated enhancement chat**. Select ChatGPT, Gemini, or Claude and save the private conversation URL for that provider. Type a draft, select **Copy enhancement request**, then open the saved chat. Paste, review and send the request yourself. Copy the reply back into Prompter AI if you want to refine it further.

Conversation links are stored locally. Opening a saved link sends no draft text. The provider's account and usage limits apply when you submit a request.

## Continue a conversation with Capsule (2.4.0 candidate)

Open **Capsule** on the Dashboard or in the floating widget menu. Enter the goal,
decisions, relevant excerpts, and next step. Review the preview, then select
**Copy Capsule** and paste it into a fresh conversation on the same service or
another provider. Review the text at the destination before sending it.

Capsule formats only the material you supply, without a model request. **Save
Capsule locally** keeps the current handoff across browser restarts. To remove a
saved handoff, clear the fields and save the empty Capsule. Moving to a new chat
does not reset service-wide account limits.
