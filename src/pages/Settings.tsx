import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Palette, Cpu, Zap, Keyboard, Download, Upload,
  Eye, EyeOff, Check, AlertCircle, Loader2, ToggleLeft,
} from 'lucide-react';
import { useSettings } from '../contexts';
import { extensionRequest, extensionRuntime, testApiKey, PROVIDERS, PROVIDER_MODELS } from '../ai/gemini';
import { storage } from '../storage';
import { downloadFile } from '../utils/nanoid';

const LANGUAGES = [
  { value: 'en', label: 'English' },
  { value: 'es', label: 'Spanish' },
  { value: 'fr', label: 'French' },
  { value: 'de', label: 'German' },
  { value: 'ja', label: 'Japanese' },
  { value: 'zh', label: 'Chinese' },
  { value: 'hi', label: 'Hindi' },
  { value: 'ar', label: 'Arabic' },
];

function Section({ title, icon: Icon, children }: { title: string; icon: React.ElementType; children: React.ReactNode }) {
  return (
    <div className="glass-card-static p-5">
      <div className="flex items-center gap-2 mb-4">
        <div className="w-8 h-8 rounded-xl flex items-center justify-center"
          style={{ background: 'linear-gradient(135deg, rgba(66,133,244,0.12), rgba(147,51,234,0.12))' }}>
          <Icon size={15} className="text-primary-500" />
        </div>
        <h2 className="font-semibold text-sm" style={{ color: 'var(--text-primary)' }}>{title}</h2>
      </div>
      {children}
    </div>
  );
}

export function SettingsPage() {
  const { settings, updateSettings } = useSettings();
  const [showKey, setShowKey] = useState(false);
  const [testStatus, setTestStatus] = useState<'idle' | 'testing' | 'success' | 'error'>('idle');
  const [testMessage, setTestMessage] = useState('');
  const [availability, setAvailability] = useState('checking');
  const [downloadProgress, setDownloadProgress] = useState<number | null>(null);
  const [downloadMessage, setDownloadMessage] = useState('');
  const [health, setHealth] = useState('');
  const download = useRef<AbortController | null>(null);

  useEffect(() => {
    let current = true;
    globalThis.PrompterLocalEngine.availability(settings.language).then((status) => {
      if (current) setAvailability(status);
    });
    return () => {
      current = false;
      download.current?.abort();
    };
  }, [settings.language]);

  const prepareModel = async () => {
    if (download.current) return;
    const controller = new AbortController();
    download.current = controller;
    setDownloadMessage('');
    setDownloadProgress(0);
    try {
      await globalThis.PrompterLocalEngine.prepare({
        signal: controller.signal,
        language: settings.language,
        onProgress: (value) => setDownloadProgress(Math.round(value * 100)),
      });
      setAvailability('available');
      setDownloadMessage('Chrome on-device AI is ready.');
    } catch {
      setDownloadMessage(controller.signal.aborted ? 'Model setup canceled.' : 'Chrome could not finish setup. Local rules are available.');
    } finally {
      download.current = null;
      setDownloadProgress(null);
    }
  };

  const checkHealth = async () => {
    if (!extensionRuntime()) {
      setHealth('Open the installed extension to check its service worker, side panel, and widget.');
      return;
    }
    setHealth('Checking extension health…');
    try {
      const response = await extensionRequest<{ success: boolean; sidePanelAvailable: boolean; widgetResponding: boolean }>(
        { type: 'GET_HEALTH' }, AbortSignal.timeout(5000),
      );
      if (!response.success) throw new Error('Health check unavailable.');
      setHealth([
        'Service worker responded.',
        response.sidePanelAvailable ? 'Side panel API is available.' : 'This browser uses the extension page fallback.',
        response.widgetResponding ? 'Widget responded on the active tab.' : 'No widget response from the active tab. Open or refresh a supported chat and retry.',
      ].join(' '));
    } catch {
      setHealth('The health check did not receive a response. Reload the extension and retry.');
    }
  };

  // Multi-provider state
  const [activeProvider, setActiveProvider] = useState(settings.provider || 'gemini');
  const [apiKeyInputs, setApiKeyInputs] = useState<Record<string, string>>(() => {
    const keys = { ...(settings.providerKeys || {}) };
    return { gemini: '', openai: '', anthropic: '', groq: '', openrouter: '', ...keys };
  });
  const [selectedModels, setSelectedModels] = useState<Record<string, string>>(() => {
    return { ...settings.providerModels };
  });

  const handleSaveProviderConfig = async () => {
    await updateSettings({
      provider: activeProvider,
      providerKeys: apiKeyInputs,
      providerModels: selectedModels,
      apiKey: apiKeyInputs[activeProvider] || '',
      preferredModel: selectedModels[activeProvider] || '',
    });
    setTestStatus('success');
    setTestMessage('Configuration saved successfully! ✓');
    setTimeout(() => setTestStatus('idle'), 3000);
  };

  const handleTestConnection = async () => {
    const key = apiKeyInputs[activeProvider] || '';
    const model = selectedModels[activeProvider] || '';
    if (!key) {
      setTestStatus('error');
      setTestMessage('Please enter an API Key first.');
      return;
    }
    setTestStatus('testing');
    const result = await testApiKey(key, model, activeProvider);
    if (result.valid) {
      setTestStatus('success');
      setTestMessage(`Connection successful! ✓ (${result.model})`);
      await updateSettings({
        provider: activeProvider,
        providerKeys: apiKeyInputs,
        providerModels: selectedModels,
        apiKey: key,
        preferredModel: model,
      });
    } else {
      setTestStatus('error');
      setTestMessage(result.error || 'Connection failed.');
    }
  };

  const handleExportHistory = async () => {
    const json = await storage.exportHistory();
    downloadFile(json, `prompter-history-${Date.now()}.json`, 'application/json');
  };

  const handleImportHistory = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json';
    input.onchange = async (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file) return;
      const text = await file.text();
      try {
        await storage.importHistory(text);
        alert('History imported successfully!');
      } catch {
        alert('Invalid history file format.');
      }
    };
    input.click();
  };


  return (
    <div className="w-full max-w-2xl mx-auto space-y-6">
      {/* Header */}
      <motion.div initial={{ opacity: 0, y: -12 }} animate={{ opacity: 1, y: 0 }}>
        <h1 className="text-2xl font-bold mb-1" style={{ color: 'var(--text-primary)' }}>
          <span className="gradient-text">Settings</span>
        </h1>
        <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
          Configure your Prompter AI experience.
        </p>
      </motion.div>

      <Section title="Enhancement engine" icon={Cpu}>
        <div className="space-y-3">
          <label className="block text-xs font-medium" htmlFor="inference-mode">Engine</label>
          <select id="inference-mode" className="input-field" value={settings.inferenceMode}
            onChange={(event) => void updateSettings({ inferenceMode: event.target.value as typeof settings.inferenceMode })}>
            <option value="auto">Automatic (local)</option>
            <option value="rules">Local rules</option>
            <option value="cloud">Optional cloud provider</option>
          </select>
          <p className="text-xs" role="status" style={{ color: 'var(--text-secondary)' }}>
            {availability === 'available' ? 'Chrome on-device AI is ready.' :
              availability === 'downloadable' || availability === 'downloading' ? 'Chrome needs to download its shared model before it can enhance prompts on this device.' :
              availability === 'checking' ? 'Checking Chrome on-device AI…' : 'Chrome on-device AI is unavailable. Automatic mode uses local rules.'}
          </p>
          {(availability === 'downloadable' || availability === 'downloading') && (
            downloadProgress === null
              ? <button className="btn-secondary" onClick={() => void prepareModel()}>Set up Chrome on-device AI</button>
              : <div className="flex items-center gap-3 flex-wrap">
                  <progress aria-label="Chrome model download" value={downloadProgress} max={100} />
                  <button className="btn-ghost" onClick={() => download.current?.abort()}>Cancel setup</button>
                </div>
          )}
          {downloadMessage && <p className="text-xs" role="status">{downloadMessage}</p>}
          <label className="block text-xs font-medium" htmlFor="enhancement-style">Enhancement style</label>
          <select id="enhancement-style" className="input-field" value={settings.enhancementStyle}
            onChange={(event) => void updateSettings({ enhancementStyle: event.target.value as typeof settings.enhancementStyle })}>
            <option value="concise">Concise</option>
            <option value="balanced">Balanced</option>
            <option value="detailed">Detailed</option>
          </select>
          <label className="block text-xs font-medium" htmlFor="quick-enhance-mode">Quick Enhance</label>
          <select id="quick-enhance-mode" className="input-field" value={settings.quickEnhanceMode}
            onChange={(event) => void updateSettings({ quickEnhanceMode: event.target.value as typeof settings.quickEnhanceMode })}>
            <option value="replace">Replace the draft with Undo</option>
            <option value="preview">Preview before replacing</option>
          </select>
          <label className="block text-xs font-medium" htmlFor="conversation-context">Widget context</label>
          <select id="conversation-context" className="input-field" value={settings.contextMode}
            onChange={(event) => void updateSettings({ contextMode: event.target.value })}>
            <option value="prompt_only">Prompt only</option>
            <option value="current_chat">Recent visible messages</option>
            <option value="full_conversation">Available visible conversation</option>
            <option value="manual">Manual context</option>
          </select>
          <label className="flex items-center gap-2 text-xs">
            <input type="checkbox" checked={settings.useMemory} onChange={(event) => void updateSettings({ useMemory: event.target.checked })} />
            Use saved memory preferences during enhancement
          </label>
        </div>
      </Section>

      <Section title="Optional cloud providers" icon={Cpu}>
        <p className="text-xs mb-4" style={{ color: 'var(--text-muted)' }}>
          Cloud mode sends the prompt and chosen context to your selected provider. Your provider may charge for usage.
        </p>

        {/* Active Provider Dropdown */}
        <div className="mb-4">
          <label className="text-xs font-semibold block mb-2" style={{ color: 'var(--text-secondary)' }}>
            Active Provider
          </label>
          <select
            className="input-field"
            value={activeProvider}
            onChange={(e) => {
              const p = e.target.value;
              setActiveProvider(p);
              setTestStatus('idle');
              setTestMessage('');
            }}
          >
            {PROVIDERS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </div>

        {/* Selected Provider Configuration */}
        {(() => {
          const currentProvMeta = PROVIDERS.find((p) => p.id === activeProvider);
          const modelsList = PROVIDER_MODELS[activeProvider] || [];
          const currentKey = apiKeyInputs[activeProvider] || '';
          const currentModel = selectedModels[activeProvider] || '';

          return (
            <div className="p-4 rounded-2xl border space-y-4 mb-4" style={{ background: 'var(--bg-muted)', borderColor: 'var(--border)' }}>
              <div className="flex items-center justify-between flex-wrap gap-2">
                <span className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                  {currentProvMeta?.label} Config
                </span>
                {currentProvMeta?.doc && (
                  <a
                    href={currentProvMeta.doc}
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs text-primary-500 hover:underline font-semibold"
                  >
                    Get API Key →
                  </a>
                )}
              </div>

              {/* API Key Input */}
              <div className="space-y-1">
                <label htmlFor="cloud-api-key" className="text-xs font-semibold block" style={{ color: 'var(--text-secondary)' }}>
                  API Key
                </label>
                <div className="relative">
                  <input
                    id="cloud-api-key"
                    className="input-field pr-12 font-mono text-sm"
                    type={showKey ? 'text' : 'password'}
                    placeholder={currentProvMeta?.placeholder || 'Enter key...'}
                    value={currentKey}
                    onChange={(e) => {
                      const val = e.target.value;
                      setApiKeyInputs((prev) => ({ ...prev, [activeProvider]: val }));
                      setTestStatus('idle');
                    }}
                  />
                  <button
                    aria-label={showKey ? 'Hide API key' : 'Show API key'}
                    className="btn-icon absolute right-2 top-1/2 -translate-y-1/2"
                    onClick={() => setShowKey(!showKey)}
                  >
                    {showKey ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </div>

              {/* Model Dropdown */}
              <div className="space-y-1">
                <label htmlFor="cloud-model" className="text-xs font-semibold block" style={{ color: 'var(--text-secondary)' }}>
                  Model Selection
                </label>
                <input
                  id="cloud-model"
                  className="input-field"
                  list="cloud-model-options"
                  value={currentModel}
                  onChange={(e) => {
                    const val = e.target.value;
                    setSelectedModels((prev) => ({ ...prev, [activeProvider]: val }));
                    setTestStatus('idle');
                  }}
                />
                <datalist id="cloud-model-options">
                  {modelsList.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </datalist>
              </div>

              {/* Status Display */}
              {testStatus !== 'idle' && (
                <motion.div
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="flex items-center gap-2 p-2.5 rounded-xl text-xs font-medium"
                  style={{
                    background: testStatus === 'success' ? 'rgba(52,168,83,0.12)' :
                      testStatus === 'error' ? 'rgba(234,67,53,0.12)' : 'var(--bg-card)',
                    color: testStatus === 'success' ? '#34A853' : testStatus === 'error' ? '#EA4335' : 'var(--text-primary)',
                    border: '1px solid var(--border)'
                  }}
                >
                  {testStatus === 'testing' && <Loader2 size={13} className="animate-spin" />}
                  {testStatus === 'success' && <Check size={13} />}
                  {testStatus === 'error' && <AlertCircle size={13} />}
                  {testStatus === 'testing' ? 'Testing credentials connection...' : testMessage}
                </motion.div>
              )}

              {/* Action Buttons */}
              <div className="flex gap-2">
                <button
                  className="btn-primary py-2 text-xs"
                  onClick={handleTestConnection}
                  disabled={!currentKey || testStatus === 'testing'}
                >
                  {testStatus === 'testing' ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />}
                  Test Connection
                </button>
                <button
                  className="btn-secondary py-2 text-xs"
                  onClick={handleSaveProviderConfig}
                >
                  Save Config
                </button>
              </div>
            </div>
          );
        })()}
      </Section>


      {/* Preferences */}
      <Section title="Preferences" icon={Zap}>
        <div className="space-y-4">
          {/* Auto enhance */}
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>Auto Enhance</p>
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>Automatically enhance prompts after typing</p>
            </div>
            <button
              role="switch"
              aria-checked={settings.autoEnhance}
              className="relative w-11 h-6 rounded-full transition-colors"
              style={{ background: settings.autoEnhance ? '#4285F4' : 'var(--bg-muted)', border: '1px solid var(--border)' }}
              onClick={() => updateSettings({ autoEnhance: !settings.autoEnhance })}
            >
              <motion.div
                className="absolute top-0.5 w-5 h-5 bg-white rounded-full shadow"
                animate={{ left: settings.autoEnhance ? '22px' : '2px' }}
                transition={{ type: 'spring', stiffness: 500, damping: 30 }}
              />
            </button>
          </div>

          {/* Floating widget toggle */}
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>Floating Widget</p>
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>Show ✨ button on AI platforms</p>
            </div>
            <button
              role="switch"
              aria-checked={(settings as Record<string, unknown>).floatingWidget !== false}
              className="relative w-11 h-6 rounded-full transition-colors"
              style={{
                background: (settings as Record<string, unknown>).floatingWidget !== false ? '#4285F4' : 'var(--bg-muted)',
                border: '1px solid var(--border)',
              }}
              onClick={() => updateSettings({ floatingWidget: (settings as Record<string, unknown>).floatingWidget === false } as Parameters<typeof updateSettings>[0])}
            >
              <motion.div
                className="absolute top-0.5 w-5 h-5 bg-white rounded-full shadow"
                animate={{ left: (settings as Record<string, unknown>).floatingWidget !== false ? '22px' : '2px' }}
                transition={{ type: 'spring', stiffness: 500, damping: 30 }}
              />
            </button>
          </div>

          {/* Language */}
          <div>
            <label className="text-sm font-medium block mb-2" style={{ color: 'var(--text-primary)' }}>Language</label>
            <select
              className="input-field"
              value={settings.language}
              onChange={e => updateSettings({ language: e.target.value })}
            >
              {LANGUAGES.map(l => <option key={l.value} value={l.value}>{l.label}</option>)}
            </select>
          </div>
        </div>
      </Section>

      {/* Keyboard Shortcuts */}
      <Section title="Keyboard Shortcuts" icon={Keyboard}>
        <div className="space-y-2">
          {[
            { keys: 'Ctrl+Shift+E', action: 'Enhance current prompt', mac: '⌘+Shift+E' },
            { keys: 'Right-click → menu', action: 'Enhance / Rewrite / Analyze / Summarize', mac: 'Same' },
          ].map(({ keys, action, mac }) => (
            <div
              key={keys}
              className="flex items-center justify-between p-3 rounded-2xl"
              style={{ background: 'var(--bg-muted)' }}
            >
              <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>{action}</span>
              <div className="flex items-center gap-2">
                <code className="text-xs px-2 py-1 rounded-lg font-mono"
                  style={{ background: 'var(--bg-card)', color: 'var(--text-primary)', border: '1px solid var(--border)' }}>
                  {keys}
                </code>
              </div>
            </div>
          ))}
        </div>
        <p className="text-xs mt-3" style={{ color: 'var(--text-muted)' }}>
          Customize keyboard shortcuts in{' '}
          <span
            className="text-primary-500 hover:underline cursor-pointer"
            onClick={() => {
              if (typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
                chrome.runtime.sendMessage({ type: 'OPEN_SHORTCUTS_PAGE' });
              }
            }}
          >
            chrome://extensions/shortcuts
          </span>
        </p>
      </Section>

      {/* Extension Integration */}
      <Section title="Extension Status" icon={ToggleLeft}>
        <div className="space-y-3">
          {[
            { label: 'Google Gemini', url: 'https://gemini.google.com', color: '#4285F4' },
            { label: 'ChatGPT', url: 'https://chat.openai.com', color: '#10A37F' },
            { label: 'Claude', url: 'https://claude.ai', color: '#D97706' },
            { label: 'Perplexity', url: 'https://www.perplexity.ai', color: '#6366F1' },
            { label: 'Copilot', url: 'https://copilot.microsoft.com', color: '#0078D4' },
            { label: 'Grok', url: 'https://grok.com', color: '#1DA1F2' },
          ].map(({ label, url, color }) => (
            <div key={label} className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-2 h-2 rounded-full" style={{ background: color }} />
                <span className="text-sm" style={{ color: 'var(--text-primary)' }}>{label}</span>
              </div>
              <div className="flex items-center gap-2">
                <a
                  className="text-xs hover:underline"
                  style={{ color: 'var(--text-muted)' }}
                  href={url} target="_blank" rel="noreferrer"
                >
                  Open →
                </a>
              </div>
            </div>
          ))}
        </div>
      </Section>

      {/* Developer Mode */}
      <Section title="Developer Mode Diagnostics" icon={ToggleLeft}>
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <span className="text-sm font-semibold block" style={{ color: 'var(--text-primary)' }}>
                Enable Developer Mode
              </span>
              <span className="text-xs block mt-0.5" style={{ color: 'var(--text-muted)' }}>
                Check the service worker, side panel, and widget on the active tab.
              </span>
            </div>
            <button
              aria-label="Enable developer mode" aria-pressed={settings.developerMode}
              className={`w-11 h-6 rounded-full transition-colors p-0.5 ${
                settings.developerMode ? 'bg-purple-600' : 'bg-slate-700'
              }`}
              onClick={() => updateSettings({ developerMode: !settings.developerMode })}
            >
              <div
                className={`w-5 h-5 rounded-full bg-white transition-transform ${
                  settings.developerMode ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          {settings.developerMode && (
            <motion.div
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              className="p-4 rounded-xl border border-purple-500/20 bg-purple-500/5 space-y-2 text-xs font-mono"
            >
              <button className="btn-secondary" onClick={() => void checkHealth()}>Check extension health</button>
              {health && <p role="status">{health}</p>}
            </motion.div>
          )}
        </div>
      </Section>

      {/* Data */}
      <Section title="Data Management" icon={Download}>
        <div className="flex gap-3 flex-wrap">
          <button className="btn-secondary" onClick={handleExportHistory}>
            <Download size={15} /> Export History
          </button>
          <button className="btn-secondary" onClick={handleImportHistory}>
            <Upload size={15} /> Import History
          </button>
        </div>
        <p className="text-xs mt-3" style={{ color: 'var(--text-muted)' }}>
          History is stored locally in your browser. Export regularly to back up your prompts.
        </p>
      </Section>
    </div>
  );
}
