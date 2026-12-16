# AI engine and provider guide

**Automatic** mode prefers Chrome’s on-device Prompt API when available, with an offline rules fallback. See [Chrome’s requirements](https://developer.chrome.com/docs/ai/get-started). The browser manages any initial Gemini Nano download. There is no Prompter AI backend.

**Cloud providers** are optional. Open Prompter AI Settings, select a provider and follow its setup controls. Create a key with your chosen provider and review the provider’s pricing and data policies before enabling it.

- [Gemini](https://ai.google.dev/gemini-api/docs/api-key)
- [OpenAI](https://platform.openai.com/api-keys)
- [Anthropic](https://console.anthropic.com/)
- [Groq](https://console.groq.com/keys)
- [OpenRouter](https://openrouter.ai/keys)

Cloud requests can include your draft, clarification answers and the context selected in Prompter AI. Keep context set to Prompt Only when you only want to send the draft. Keys are saved in the browser’s local extension storage and are used to authenticate only to the configured provider. See the [privacy policy](../PRIVACY.md).
