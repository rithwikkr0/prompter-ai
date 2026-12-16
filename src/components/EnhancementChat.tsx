import { useState } from 'react';
import { toast } from 'sonner';
import { useSettings } from '../contexts';
import { copyToClipboard } from '../utils/nanoid';

const providers = {
  ChatGPT: { host: 'chatgpt.com', path: /^\/c\/[\w-]+\/?$/ },
  Gemini: { host: 'gemini.google.com', path: /^\/app\/[\w-]+\/?$/ },
  Claude: { host: 'claude.ai', path: /^\/chat\/[\w-]+\/?$/ },
};

export function EnhancementChat({ prompt }: { prompt: string }) {
  const { settings, updateSettings, isLoaded } = useSettings();
  const [provider, setProvider] = useState<keyof typeof providers>('ChatGPT');
  const [draftLink, setDraftLink] = useState<string>();
  const savedLink = settings.enhancementChats[provider] || '';

  function conversationLink(input: string) {
    try {
      const url = new URL(input);
      const target = providers[provider];
      return url.origin === 'https://' + target.host && !url.username && !url.password &&
        target.path.test(url.pathname) ? url.origin + url.pathname : '';
    } catch {
      return '';
    }
  }

  async function save() {
    const input = (draftLink ?? savedLink).trim();
    const link = conversationLink(input);
    if (input && !link) {
      toast.error('Paste a private ' + provider + ' conversation URL.');
      return;
    }
    try {
      await updateSettings({ enhancementChats: { ...settings.enhancementChats, [provider]: link } });
      setDraftLink(undefined);
      toast.success(link ? 'Conversation saved locally.' : 'Saved conversation removed.');
    } catch {
      toast.error('Could not save the conversation.');
    }
  }

  async function copy() {
    if (globalThis.PrompterLocalEngine.containsSensitiveData(prompt) ||
        Object.values(settings.providerKeys).some((key) => key && prompt.includes(key))) {
      toast.error('Possible credentials detected. Remove them before preparing the request.');
      return;
    }
    const request = [
      'Rewrite the draft below as a better prompt. Preserve its intent, language, and constraints. Do not answer the draft or invent details. Return only the revised prompt.',
      JSON.stringify({ draft: prompt.trim() }),
    ].join('\n\n');
    if (await copyToClipboard(request)) toast.success('Request copied. Paste it into the saved chat and review it before sending.');
    else toast.error('Clipboard access failed.');
  }

  const link = conversationLink(savedLink);
  return (
    <details className="glass-card-static p-4">
      <summary className="cursor-pointer font-semibold text-sm">Use a dedicated enhancement chat</summary>
      <div className="mt-3 space-y-3">
        <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
          Save one conversation per provider. Copy the request, open the chat, and send it yourself. Provider usage limits apply.
        </p>
        <label className="block text-sm">
          Provider
          <select className="input-field mt-1" value={provider} onChange={(event) => {
            setProvider(event.target.value as keyof typeof providers);
            setDraftLink(undefined);
          }}>
            {Object.keys(providers).map((name) => <option key={name}>{name}</option>)}
          </select>
        </label>
        <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => { event.preventDefault(); void save(); }}>
          <label className="flex-1 min-w-0 text-sm">
            Conversation URL
            <input className="input-field mt-1" type="url" value={draftLink ?? savedLink} onChange={(event) => setDraftLink(event.target.value)} />
          </label>
          <button className="btn-secondary" disabled={!isLoaded}>Save conversation</button>
        </form>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-secondary" onClick={() => void copy()} disabled={!prompt.trim()}>Copy enhancement request</button>
          {link && <a className="btn-secondary" href={link} target="_blank" rel="noopener noreferrer">Open enhancement chat</a>}
        </div>
      </div>
    </details>
  );
}
