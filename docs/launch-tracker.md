# Prompter AI 2.3.0 release tracker

Baseline is the original Antigravity checkout at commit `bfc8b59` on `master`. It matched the public repository. The Vite production build passed, with a 656 kB main JavaScript chunk and no unit or browser scripts. Lint scanned generated bundles. The packages and manifests said 2.0.0 while feature documentation said 2.2.

| Priority | Finding | 2.3.0 work |
| --- | --- | --- |
| P0 | Enhancement required a cloud API key. | Add automatic Chrome Prompt API selection, optional model preparation and an offline rule-based fallback. |
| P0 | Page DOM events drove extension actions, and the widget read raw API keys. | Route actions through extension messaging, validate context and senders, restrict local storage and screen outgoing cloud data. |
| P0 | Published package and build inputs could diverge. | Package from an allowlist, verify the extracted ZIP, and build Pages with the verified release workflow. |
| P1 | Draft replacement and async responses were vulnerable to conversation switches and edits. | Scope requests to the initiating document and chat, add cancellation and require a matching draft before replacement or undo. |
| P1 | Basic questions came from a confidence threshold. | Ask only for material missing details and allow immediate enhancement. |
| P1 | Fixtures and dependency audits were missing. | Add rule, storage and browser regression coverage. Update affected dependencies. |
| P2 | Popup full-width activation used blocked inline JavaScript. Copilot changed domain, and Perplexity changed its editor. | Activate sizing through a packaged script and update widget adapters. |

## Engine and integration decisions

- Chrome Prompt API uses Gemini Nano where Chrome reports model availability. Users initiate the initial download in Settings. The rule engine is the default fallback everywhere. [Chrome setup and hardware requirements](https://developer.chrome.com/docs/ai/get-started)
- Chrome's extension Side Panel API displays Prompter AI's UI. Official extension documentation provides no way to drive the browser's Gemini surface. [Side Panel API](https://developer.chrome.com/docs/extensions/reference/api/sidePanel)
- OpenAI Conversations and Gemini Interactions support stateful API sessions with provider credentials. They are separate from consumer ChatGPT and Gemini conversation histories and can store data server-side. This release keeps each enhancement isolated and leaves persistent external sessions out of the release. [OpenAI conversation state](https://developers.openai.com/api/docs/guides/conversation-state) · [Gemini Interactions](https://ai.google.dev/gemini-api/docs/interactions)
- SmolLM2 360M Instruct is an Apache-2.0 candidate for a separate device model. Quantized ONNX files range from roughly 273 to 388 MB. Extension runtime packaging, download controls, CPU/GPU latency, memory and rewrite quality would need separate verification before shipping it. [Model card](https://huggingface.co/HuggingFaceTB/SmolLM2-360M-Instruct) · [ONNX files](https://huggingface.co/HuggingFaceTB/SmolLM2-360M-Instruct/tree/main/onnx)
