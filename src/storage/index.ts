import { EMPTY_CAPSULE } from '../utils/capsule.ts';
import { HistoryEntrySchema, UserMemorySchema, UserSettingsSchema, type UserSettings, type HistoryEntry, type Template, type AnalyticsEntry, type InterviewPreferences, type WidgetPosition, type UserMemory } from '../types/index.ts';
import '../../extension/local-engine.js';

// ─── Chrome type shim (works in both extension and PWA contexts) ──────────────
declare const chrome: {
  runtime?: {
    sendMessage: (message: Record<string, unknown>, callback: (response: { success?: boolean; error?: string } | undefined) => void) => void;
    lastError?: { message: string };
  };
  storage: {
    local: {
      get: (keys: string[], callback: (result: Record<string, unknown>) => void) => void;
      set: (items: Record<string, unknown>, callback?: () => void) => void;
    };
  };
} | undefined;

const KEYS = {
  SETTINGS: 'prompter_settings',
  HISTORY: 'prompter_history',
  TEMPLATES: 'prompter_templates',
} as const;

const LEGACY_KEYS = {
  SETTINGS: 'promptforge_settings',
  HISTORY: 'promptforge_history',
  TEMPLATES: 'promptforge_templates',
} as const;

// ─── Chrome Storage Detection ─────────────────────────────────────────────────
const isChromeExtension = (): boolean =>
  typeof chrome !== 'undefined' && !!chrome?.storage?.local;

function historyWorker(message: Record<string, unknown>): Promise<void> | undefined {
  if (!isChromeExtension() || !chrome?.runtime?.sendMessage) return;
  const runtime = chrome.runtime;
  return new Promise((resolve, reject) => {
    runtime.sendMessage(message, (response) => {
      if (runtime.lastError || !response?.success) {
        reject(new Error(response?.error || 'Could not update extension history.'));
        return;
      }
      resolve();
    });
  });
}

function normalizeHistoryEntry(value: unknown): HistoryEntry | undefined {
  const parsed = HistoryEntrySchema.safeParse(value);
  if (parsed.success) return parsed.data;
  if (!value || typeof value !== 'object') return;
  const legacy = value as Record<string, unknown>;
  if (typeof legacy.original !== 'string' || !legacy.original.trim() || legacy.original.length > 24000 ||
      typeof legacy.enhanced !== 'string' || !legacy.enhanced.trim()) return;
  const timestamp = typeof legacy.timestamp === 'string' ? Date.parse(legacy.timestamp) : legacy.timestamp;
  const local = globalThis.PrompterLocalEngine.ruleBasedEnhancement({ prompt: legacy.original, skipInterview: true });
  const { engine, ...analysis } = local;
  const migrated = HistoryEntrySchema.safeParse({
    id: legacy.id, platform: legacy.platform, timestamp,
    originalPrompt: legacy.original, enhancedPrompt: legacy.enhanced,
    result: { ...analysis, enhancedPrompt: legacy.enhanced, explanation: 'Restored from legacy history.' },
    isFavorite: legacy.favorite === true,
  });
  if (migrated.success) return migrated.data;
}

async function getHistory(): Promise<HistoryEntry[]> {
  const values = await get<unknown>(KEYS.HISTORY, [], LEGACY_KEYS.HISTORY);
  if (!Array.isArray(values)) return [];
  return values.flatMap((value) => {
    const entry = normalizeHistoryEntry(value);
    return entry ? [entry] : [];
  });
}

// ─── Generic Get with Auto-Migration ──────────────────────────────────────────
async function get<T>(key: string, fallback: T, legacyKey?: string): Promise<T> {
  if (isChromeExtension()) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const chromeStorage = (globalThis as any).chrome.storage.local;
    return new Promise((resolve) => {
      chromeStorage.get([key, legacyKey || ''], (result: Record<string, unknown>) => {
        if (result[key] !== undefined) {
          resolve(result[key] as T);
        } else if (legacyKey && result[legacyKey] !== undefined) {
          // Migrate legacy key to new key
          chromeStorage.set({ [key]: result[legacyKey] }, () => {
            resolve(result[legacyKey] as T);
          });
        } else {
          resolve(fallback);
        }
      });
    });
  }

  // Web localStorage fallback
  const raw = localStorage.getItem(key);
  if (raw !== null) {
    try { return JSON.parse(raw) as T; } catch { return fallback; }
  }

  if (legacyKey) {
    const legacyRaw = localStorage.getItem(legacyKey);
    if (legacyRaw !== null) {
      // Migrate legacy data
      localStorage.setItem(key, legacyRaw);
      localStorage.removeItem(legacyKey);
      try { return JSON.parse(legacyRaw) as T; } catch { return fallback; }
    }
  }

  return fallback;
}

// ─── Generic Set ─────────────────────────────────────────────────────────────
async function set<T>(key: string, value: T): Promise<void> {
  if (isChromeExtension()) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const chromeStorage = (globalThis as any).chrome.storage.local;
    return new Promise((resolve) => {
      chromeStorage.set({ [key]: value as unknown }, resolve);
    });
  }
  localStorage.setItem(key, JSON.stringify(value));
}

// ─── Settings ─────────────────────────────────────────────────────────────────
export const DEFAULT_SETTINGS: UserSettings = UserSettingsSchema.parse({});



export const storage = {
  getCapsule: () => get('prompter_capsule', EMPTY_CAPSULE),
  saveCapsule: (capsule: typeof EMPTY_CAPSULE) => set('prompter_capsule', capsule),

  // Settings
  async getSettings(): Promise<UserSettings> {
    const saved = await get<Partial<UserSettings> | null>(KEYS.SETTINGS, null, LEGACY_KEYS.SETTINGS);
    const parsed = UserSettingsSchema.safeParse(saved ?? {});
    if (!parsed.success) return DEFAULT_SETTINGS;
    const settings = parsed.data;
    const activeProvider = settings.provider in DEFAULT_SETTINGS.providerKeys ? settings.provider : 'gemini';
    return {
      ...settings,
      provider: activeProvider,
      providerKeys: {
        ...DEFAULT_SETTINGS.providerKeys,
        ...settings.providerKeys,
        [activeProvider]: settings.providerKeys[activeProvider] || settings.apiKey,
      },
      providerModels: {
        ...DEFAULT_SETTINGS.providerModels,
        ...settings.providerModels,
        [activeProvider]: saved?.providerModels?.[activeProvider] || saved?.preferredModel || DEFAULT_SETTINGS.providerModels[activeProvider],
      },
    };
  },
  saveSettings: (settings: UserSettings) => set(KEYS.SETTINGS, settings),
  updateSettings(partial: Partial<UserSettings>): Promise<UserSettings> {
    const save = async () => {
      const updated = { ...await storage.getSettings(), ...partial };
      await storage.saveSettings(updated);
      return updated;
    };
    return navigator.locks ? navigator.locks.request(KEYS.SETTINGS, save) : save();
  },

  // History
  getHistory,
  async addHistoryEntry(entry: HistoryEntry): Promise<void> {
    if (globalThis.PrompterLocalEngine.containsSensitiveData(entry.originalPrompt) ||
        globalThis.PrompterLocalEngine.containsSensitiveData(entry.enhancedPrompt)) return;
    const request = historyWorker({
      type: 'SAVE_HISTORY', id: entry.id, result: entry.result, original: entry.originalPrompt,
      enhanced: entry.enhancedPrompt, favorite: entry.isFavorite, platform: entry.platform,
    });
    if (request) return request;
    const history = await getHistory();
    const updated = [entry, ...history].slice(0, 100); // max 100 entries
    await set(KEYS.HISTORY, updated);
  },
  async removeHistoryEntry(id: string): Promise<void> {
    const request = historyWorker({ type: 'UPDATE_HISTORY', operation: 'remove', id });
    if (request) return request;
    const history = await getHistory();
    await set(KEYS.HISTORY, history.filter((h) => h.id !== id));
  },
  async toggleFavorite(id: string): Promise<void> {
    const request = historyWorker({ type: 'UPDATE_HISTORY', operation: 'favorite', id });
    if (request) return request;
    const history = await getHistory();
    await set(
      KEYS.HISTORY,
      history.map((h) => (h.id === id ? { ...h, isFavorite: !h.isFavorite } : h)),
    );
  },
  async clearHistory(): Promise<void> {
    const request = historyWorker({ type: 'UPDATE_HISTORY', operation: 'clear' });
    if (request) return request;
    await set(KEYS.HISTORY, []);
  },

  // Templates
  getTemplates: () => get<Template[]>(KEYS.TEMPLATES, [], LEGACY_KEYS.TEMPLATES),

  async saveTemplate(template: Template): Promise<void> {
    const templates = await get<Template[]>(KEYS.TEMPLATES, [], LEGACY_KEYS.TEMPLATES);
    const idx = templates.findIndex((t) => t.id === template.id);
    if (idx >= 0) templates[idx] = template;
    else templates.push(template);
    await set(KEYS.TEMPLATES, templates);
  },
  async removeTemplate(id: string): Promise<void> {
    const templates = await get<Template[]>(KEYS.TEMPLATES, [], LEGACY_KEYS.TEMPLATES);
    await set(KEYS.TEMPLATES, templates.filter((t) => t.id !== id));
  },

  // Export / Import
  async exportHistory(): Promise<string> {
    const history = await getHistory();
    return JSON.stringify(history, null, 2);
  },
  async importHistory(json: string): Promise<void> {
    const values: unknown = JSON.parse(json);
    if (!Array.isArray(values) || values.length > 1000) throw new Error('Invalid history backup.');
    const data = values.map((entry) => {
      const normalized = normalizeHistoryEntry(entry);
      if (!normalized) throw new Error('Invalid history entry in backup.');
      return normalized;
    });
    const request = historyWorker({ type: 'UPDATE_HISTORY', operation: 'import', entries: data.slice(0, 100) });
    if (request) return request;
    const current = await getHistory();
    const merged = [...data, ...current]
      .filter((v, i, a) => a.findIndex((x) => x.id === v.id) === i)
      .slice(0, 100);
    await set(KEYS.HISTORY, merged);
  },

  // Analytics
  getAnalytics: () => get<AnalyticsEntry[]>('prompter_analytics', []),
  async recordAnalytics(entry: Omit<AnalyticsEntry, 'id'>): Promise<void> {
    const analytics = await get<AnalyticsEntry[]>('prompter_analytics', []);
    const newEntry: AnalyticsEntry = { ...entry, id: Date.now().toString(36) + Math.random().toString(36).slice(2) };
    const updated = [newEntry, ...analytics].slice(0, 500); // max 500 entries
    await set('prompter_analytics', updated);
  },
  async clearAnalytics(): Promise<void> {
    await set('prompter_analytics', []);
  },

  // Interview Preferences
  getInterviewPreferences: () => get<InterviewPreferences>('prompter_interview_prefs', {}),
  async saveInterviewPreferences(prefs: InterviewPreferences): Promise<void> {
    await set('prompter_interview_prefs', prefs);
  },

  // Widget positions per hostname
  getWidgetPositions: () => get<Record<string, WidgetPosition>>('prompter_widget_positions', {}),
  async saveWidgetPosition(hostname: string, pos: WidgetPosition): Promise<void> {
    const positions = await get<Record<string, WidgetPosition>>('prompter_widget_positions', {});
    positions[hostname] = pos;
    await set('prompter_widget_positions', positions);
  },

  // AI Prompt Memory
  getSavedMemory: () => get<UserMemory | undefined>('prompter_user_memory', undefined),
  getMemory: () => get<UserMemory>('prompter_user_memory', {
    preferredProvider: 'gemini',
    preferredModel: 'gemini-2.5-flash',
    preferredLanguage: 'English',
    preferredFramework: 'React / TypeScript',
    preferredLength: 'Medium (300-800 words)',
    preferredFormat: 'Markdown',
    preferredStyle: 'Professional & Structured',
    preferredTone: 'Technical & Precise',
    favoriteCategories: ['coding', 'research'],
    customRules: [
      'Always include clear code comments',
      'Prefer modular, reusable design patterns',
    ],
  }),
  saveMemory: (memory: UserMemory) => set('prompter_user_memory', memory),
  resetMemory: () => set('prompter_user_memory', {
    preferredProvider: 'gemini',
    preferredModel: 'gemini-2.5-flash',
    preferredLanguage: 'English',
    preferredFramework: 'React / TypeScript',
    preferredLength: 'Medium (300-800 words)',
    preferredFormat: 'Markdown',
    preferredStyle: 'Professional & Structured',
    preferredTone: 'Technical & Precise',
    favoriteCategories: ['coding', 'research'],
    customRules: [],
  }),
  async exportMemory(): Promise<string> {
    const mem = await get<UserMemory>('prompter_user_memory', {} as UserMemory);
    return JSON.stringify(mem, null, 2);
  },
  async importMemory(json: string): Promise<void> {
    const parsed = UserMemorySchema.parse(JSON.parse(json));
    await set('prompter_user_memory', parsed);
  },

  // Last Active Route Persistence
  getLastRoute: () => get<string>('prompter_last_route', '/'),
  saveLastRoute: (route: string) => set('prompter_last_route', route),
};
