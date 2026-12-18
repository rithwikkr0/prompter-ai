import '../../extension/local-engine.js';
import { EnhancementResultSchema, type EnhancementResult, type UserMemory, type UserSettings } from '../types';

// Supported Providers Registry for UI
export const PROVIDERS = [
  { id: 'gemini', label: 'Google Gemini', doc: 'https://aistudio.google.com/app/apikey', placeholder: 'AIzaSy...' },
  { id: 'openai', label: 'OpenAI GPT', doc: 'https://platform.openai.com/api-keys', placeholder: 'sk-proj-...' },
  { id: 'anthropic', label: 'Anthropic Claude', doc: 'https://console.anthropic.com/settings/keys', placeholder: 'sk-ant-...' },
  { id: 'groq', label: 'Groq Cloud', doc: 'https://console.groq.com/keys', placeholder: 'gsk_...' },
  { id: 'openrouter', label: 'OpenRouter', doc: 'https://openrouter.ai/keys', placeholder: 'sk-or-...' }
] as const;

export const PROVIDER_MODELS: Record<string, { id: string; label: string }[]> = {
  gemini: [
    { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite' },
    { id: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash' },
  ],
  openai: [
    { id: 'gpt-4o-mini', label: 'GPT-4o Mini (Recommended)' },
    { id: 'gpt-4o', label: 'GPT-4o' },
    { id: 'gpt-3.5-turbo', label: 'GPT-3.5 Turbo' }
  ],
  anthropic: [
    { id: 'claude-haiku-4-5-20251001', label: 'Claude Haiku 4.5' },
    { id: 'claude-sonnet-4-6', label: 'Claude Sonnet 4.6' },
  ],
  groq: [
    { id: 'llama-3.3-70b-versatile', label: 'Llama 3.3 70B' },
    { id: 'llama-3.1-8b-instant', label: 'Llama 3.1 8B' },
  ],
  openrouter: [
    { id: 'google/gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite' },
    { id: 'meta-llama/llama-3.3-70b-instruct', label: 'Llama 3.3 70B' },
    { id: 'anthropic/claude-3.5-sonnet', label: 'Claude 3.5 Sonnet' },
    { id: 'openai/gpt-4o-mini', label: 'GPT-4o Mini' }
  ]
};


const ENDPOINTS: Record<string, string> = {
  openai: 'https://api.openai.com/v1/chat/completions',
  groq: 'https://api.groq.com/openai/v1/chat/completions',
  openrouter: 'https://openrouter.ai/api/v1/chat/completions',
};

export const engineLabels: Record<string, string> = {
  chrome: 'Chrome on-device AI',
  rules: 'Local rules',
  cloud: 'Cloud AI',
};

export function extensionRuntime() {
  return typeof chrome === 'undefined' ? undefined : chrome.runtime;
}

export function extensionRequest<T>(message: object, signal?: AbortSignal): Promise<T> {
  const runtime = extensionRuntime();
  if (!runtime?.sendMessage) return Promise.reject(new Error('Extension service worker is unavailable.'));
  return new Promise((resolve, reject) => {
    const cancel = () => reject(signal?.reason);
    signal?.throwIfAborted();
    signal?.addEventListener('abort', cancel, { once: true });
    runtime.sendMessage(message, (response) => {
      signal?.removeEventListener('abort', cancel);
      if (runtime.lastError || !response) {
        reject(new Error('Could not reach the extension service worker. Try again.'));
        return;
      }
      resolve(response as T);
    });
  });
}

type Options = {
  prompt: string;
  settings: UserSettings;
  conversationContext?: string;
  memory?: UserMemory;
  signal: AbortSignal;
  skipInterview?: boolean;
  requestId: string;
};

async function callCloud(
  provider: string, apiKey: string, model: string, system: string, input: string, signal: AbortSignal,
) {
  if (provider === 'gemini') {
    if (!/^[a-z0-9._-]+$/i.test(model)) throw new Error('Invalid Gemini model ID.');
    const response = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      signal,
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts: [{ text: input }] }],
        generationConfig: { responseMimeType: 'application/json' },
      }),
    });
    if (!response.ok) throw new Error('Gemini returned HTTP ' + response.status + '.');
    const data = await response.json() as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
    return data.candidates?.[0]?.content?.parts?.map(({ text }) => text || '').join('') || '';
  }

  const endpoint = ENDPOINTS[provider];
  if (!endpoint) throw new Error('This provider requires the installed extension.');
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + apiKey },
    signal,
    body: JSON.stringify({
      model,
      messages: [{ role: 'system', content: system }, { role: 'user', content: input }],
      max_tokens: 2048,
    }),
  });
  if (!response.ok) throw new Error('The selected provider returned HTTP ' + response.status + '.');
  const data = await response.json() as { choices?: { message?: { content?: string } }[] };
  return data.choices?.[0]?.message?.content || '';
}

export async function enhancePrompt(options: Options): Promise<EnhancementResult> {
  const { prompt, settings, conversationContext, memory, signal, skipInterview, requestId } = options;
  const local = {
    prompt, conversationContext, memory, signal, skipInterview,
    enhancementStyle: settings.enhancementStyle,
    language: settings.language,
    targetProfile: settings.targetProfile,
  };
  const runtime = extensionRuntime();
  if (runtime?.sendMessage) {
    const cancelWorker = () => runtime.sendMessage({ type: 'CANCEL_ENHANCEMENT', requestId }, () => { void runtime.lastError; });
    signal.addEventListener('abort', cancelWorker, { once: true });
    try {
      const response = await extensionRequest<{ success: boolean; result?: unknown; error?: string }>(
        { type: 'GET_ENHANCEMENT', prompt, conversationContext, skipInterview, requestId },
        signal,
      );
      if (!response.success) throw new Error(response.error || 'Enhancement failed. Try again.');
      return EnhancementResultSchema.parse(response.result);
    } finally {
      signal.removeEventListener('abort', cancelWorker);
    }
  }

  if (settings.inferenceMode !== 'cloud') {
    const mode = settings.inferenceMode === 'rules' ? 'rules' : 'auto';
    return globalThis.PrompterLocalEngine.enhance({ ...local, mode });
  }
  const { system, input } = globalThis.PrompterLocalEngine.buildCloudInput(local);
  const configuredKey = settings.providerKeys[settings.provider];
  if ([input, prompt, conversationContext || ''].some((value) =>
    globalThis.PrompterLocalEngine.containsSensitiveData(value) || (configuredKey && value.includes(configuredKey)),
  )) {
    const fallback = globalThis.PrompterLocalEngine.ruleBasedEnhancement(local);
    return { ...fallback, engineNotice: 'Possible sensitive data detected. Used local rules.' };
  }
  const provider = settings.provider;
  const key = configuredKey;
  const model = settings.providerModels[provider] || PROVIDER_MODELS[provider]?.[0]?.id || '';
  if (!key) {
    const result = await globalThis.PrompterLocalEngine.enhance(local);
    return { ...result, engineNotice: 'Add a key for the selected cloud provider to use it.' };
  }
  const fallback = globalThis.PrompterLocalEngine.ruleBasedEnhancement(local);
  if (fallback.interviewQuestions?.length) return fallback;
  try {
    const raw = await callCloud(provider, key, model, system, input, signal);
    return { ...globalThis.PrompterLocalEngine.normalizeResult(raw, fallback), engine: 'cloud', targetModel: model };
  } catch {
    signal.throwIfAborted();
    const result = await globalThis.PrompterLocalEngine.enhance(local);
    return { ...result, engineNotice: 'The cloud request failed. Check your provider settings or try again.' };
  }
}

export async function testApiKey(
  apiKey: string,
  preferredModel = '',
  provider = 'gemini',
): Promise<{ valid: boolean; model?: string; error?: string }> {
  if (!apiKey.trim()) return { valid: false, error: 'Enter an API key to test.' };
  const model = preferredModel || PROVIDER_MODELS[provider]?.[0]?.id || '';
  const signal = AbortSignal.timeout(25000);
  try {
    if (extensionRuntime()?.sendMessage) {
      const response = await extensionRequest<{ success: boolean; error?: string }>(
        { type: 'TEST_PROVIDER_CONNECTION', provider, apiKey, model }, signal,
      );
      return { valid: response.success, error: response.error, model };
    }
    await callCloud(provider, apiKey, model, 'Return the requested JSON.', '{"message":"ok"}', signal);
    return { valid: true, model };
  } catch (error) {
    return { valid: false, error: error instanceof Error ? error.message : 'Connection failed.' };
  }
}
