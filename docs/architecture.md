# Architecture

The Chromium extension uses Manifest V3. The content script integrates the floating widget with supported chat editors. The background service worker handles extension messages and cloud requests. The React UI provides settings and a standalone editor and uses the same local enhancement logic. The release bundles static frontend files with the extension runtime.

```mermaid
flowchart LR
    Widget["Content script widget"] --> Worker["Extension service worker"]
    Panel["Prompter AI panel"] --> Worker
    Panel --> Storage["Local preferences and history"]
    Worker --> Nano["Chrome Prompt API"]
    Worker --> Rules["Offline rules"]
    Worker --> Cloud["Optional cloud provider"]
```

Webpage text is untrusted context. Context selection happens before inference and keeps the requested draft distinct from extracted chat content. Results are text for the user to review. The extension does not submit chat messages on the user’s behalf.

## Evaluated integration options

Chrome documents a public [Prompt API for extensions](https://developer.chrome.com/docs/extensions/ai), so this is the preferred no-key generative engine. Chrome’s [Side Panel API](https://developer.chrome.com/docs/extensions/reference/api/sidePanel) controls extension-owned panels. The released extension uses that API for its own UI. A public API for sending and reading requests through Chrome’s Gemini sidebar was not identified.

OpenAI’s [Conversations API](https://developers.openai.com/api/reference/resources/conversations) and Gemini’s [Interactions API](https://ai.google.dev/gemini-api/docs/interactions) provide authenticated API-side state. Those state identifiers are separate from chat IDs in ChatGPT or Gemini’s consumer websites. Prompter AI does not use consumer browser sessions as API credentials. The extension applies selected context per request and does not require persistent provider-side conversation state.

A separately downloaded model would require a redistribution-license review, measured browser resource use, model storage and cancellation UX, and Chrome Web Store policy review for any bundled runtime. For example, the Apache-2.0 [SmolLM2-360M-Instruct ONNX weights](https://huggingface.co/HuggingFaceTB/SmolLM2-360M-Instruct/tree/main/onnx) include a roughly 388 MB quantized artifact, before runtime and tokenizer files. This release uses browser-managed Gemini Nano and the rules fallback. The standalone candidate has no project-specific latency, memory or enhancement-quality measurements.
