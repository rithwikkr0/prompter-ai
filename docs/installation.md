# Installation guide

1. [Download the latest release](https://github.com/rithwikkr0/prompter-ai/releases/latest) and extract the versioned `Prompter-AI-v*.zip` asset. Keep the extracted folder in a stable location.
2. Open `chrome://extensions`. On Edge use `edge://extensions`. On Brave use `brave://extensions`.
3. Enable **Developer mode**, choose **Load unpacked**, and select the extracted folder that directly contains `manifest.json`.
4. Open the browser’s Extensions menu and pin **Prompter AI**. Refresh any supported AI tabs that you had open.
5. Open a supported chat and try the quick actions. The [provider guide](api-guide.md) explains optional model or key setup.

This release uses manual Developer mode installation. Browser and administrator policies can restrict that installation method.

## Quick enhancement

1. Enter a draft in a supported chat editor.
2. Click the floating Prompter AI icon, then select **Enhance**.
3. Review the improved draft in the editor. Choose **Undo** while available to restore the exact original, or send the draft yourself.
4. If you edit the draft during enhancement, Prompter AI preserves your newer text. Use the result review if you want to apply the suggestion.

The menu collapses when you click the icon again, click outside it or press Escape. Choose **Open Sidebar** for advanced settings and prompt tools, **Templates** for reusable prompts or **Capsule** to carry context into another chat.

## Updates and removal

To update, back up data you want to keep, extract the new ZIP elsewhere and replace the contents of the original loaded folder with the new runtime files. Reload Prompter AI on the extensions page and refresh open chat tabs. Keep the same loaded path and extension card to preserve its browser-local data. Check the version on the card after reloading. If you see duplicate cards, identify the active copy by its extension ID and source path before disabling the unused copy. Removing an extension card clears its local data.

To remove Prompter AI, export any history or presets you want to keep, then choose **Remove** on its browser extensions card. You can delete the extracted folder afterward.

## Troubleshooting

- For a missing manifest error, select the folder with `manifest.json`, one level above the JS and icons.
- For a missing widget, refresh the chat and check extension site access. Layout changes can affect the widget or context capture. The extension toolbar still opens the independent editor.
- For unavailable on-device AI, check [Chrome’s environment and storage requirements](https://developer.chrome.com/docs/ai/get-started), use the local rules engine or configure an optional provider.
- Include the release version, browser version and affected site when [reporting a bug](https://github.com/rithwikkr0/prompter-ai/issues). Remove private prompts, chat data and API keys from the report.

## Optional dedicated enhancement chats

In the Dashboard, expand **Use a dedicated enhancement chat**. Select ChatGPT, Gemini, or Claude and save the private conversation URL for that provider. Type a draft, select **Copy enhancement request**, then open the saved chat. Paste, review and send the request yourself. Copy the reply back into Prompter AI if you want to refine it further.

Conversation links are stored locally. Opening a saved link sends no draft text. The provider's account and usage limits apply when you submit a request.

## Continue a conversation with Capsule (2.4.0)

Open **Capsule** on the Dashboard or in the floating widget menu. Enter the goal,
decisions, relevant excerpts, and next step. Review the preview, then select
**Copy Capsule** and paste it into a fresh conversation on the same service or
another provider. Review the text at the destination before sending it.

Capsule formats only the material you supply, without a model request. **Save
Capsule locally** keeps the current handoff across browser restarts. To remove a
saved handoff, clear the fields and save the empty Capsule. Moving to a new chat
does not reset service-wide account limits.
