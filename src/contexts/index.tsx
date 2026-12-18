import { createContext, useContext, useState, useEffect, useCallback, useRef, type ReactNode } from 'react';
import type { UserSettings, EnhancementResult, AppState } from '../types';
import { DEFAULT_SETTINGS, storage } from '../storage';
import { enhancePrompt } from '../ai/gemini';
import { nanoid } from '../utils/nanoid';

// ─── Settings Context ──────────────────────────────────────────────────────────
interface SettingsContextValue {
  settings: UserSettings;
  updateSettings: (partial: Partial<UserSettings>) => Promise<void>;
  isLoaded: boolean;
}

const SettingsContext = createContext<SettingsContextValue>({
  settings: DEFAULT_SETTINGS,
  updateSettings: async () => {},
  isLoaded: false,
});

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<UserSettings>(DEFAULT_SETTINGS);
  const settingsRef = useRef(DEFAULT_SETTINGS);
  const settingsRevision = useRef(0);
  const [isLoaded, setIsLoaded] = useState(false);

  useEffect(() => {
    storage.getSettings().then((s) => {
      settingsRef.current = s;
      setSettings(s);
      setIsLoaded(true);
    }, () => {
      setIsLoaded(true);
    });
  }, []);

  useEffect(() => {
    const preference = window.matchMedia('(prefers-color-scheme: dark)');
    const syncTheme = () => {
      document.documentElement.classList.toggle(
        'dark', settings.theme === 'dark' || (settings.theme === 'system' && preference.matches),
      );
    };
    syncTheme();
    if (settings.theme !== 'system') return;
    preference.addEventListener('change', syncTheme);
    return () => preference.removeEventListener('change', syncTheme);
  }, [settings.theme]);

  const updateSettings = useCallback(async (partial: Partial<UserSettings>) => {
    const revision = ++settingsRevision.current;
    const updated = { ...settingsRef.current, ...partial };
    settingsRef.current = updated;
    setSettings(updated);
    const saved = await storage.updateSettings(partial);
    if (settingsRevision.current === revision) {
      settingsRef.current = saved;
      setSettings(saved);
    }
  }, []);

  return (
    <SettingsContext.Provider value={{ settings, updateSettings, isLoaded }}>
      {children}
    </SettingsContext.Provider>
  );
}

export const useSettings = () => useContext(SettingsContext);

// ─── Enhancement Context ───────────────────────────────────────────────────────
interface EnhancementContextValue {
  state: AppState;
  setPrompt: (prompt: string) => void;
  enhance: (options?: { prompt?: string; skipInterview?: boolean }) => Promise<void>;
  cancelEnhancement: () => void;
  clearResult: () => void;
  loadResult: (result: EnhancementResult, prompt: string) => void;
}

const EnhancementContext = createContext<EnhancementContextValue>({
  state: { status: 'idle', currentPrompt: '', result: null, error: null },
  setPrompt: () => {},
  enhance: async () => {},
  cancelEnhancement: () => {},
  clearResult: () => {},
  loadResult: () => {},
});

export function EnhancementProvider({ children }: { children: ReactNode }) {
  const { settings } = useSettings();
  const active = useRef<AbortController | null>(null);
  const [state, setState] = useState<AppState>({
    status: 'idle',
    currentPrompt: '',
    result: null,
    error: null,
  });

  const setPrompt = useCallback((prompt: string) => {
    active.current?.abort();
    setState({ status: 'idle', currentPrompt: prompt, result: null, error: null });
  }, []);

  const enhance = useCallback(async (options?: { prompt?: string; skipInterview?: boolean }) => {
    const prompt = options?.prompt ?? state.currentPrompt;
    if (!prompt.trim()) return;
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(35000)]);
    setState((previous) => ({ ...previous, status: 'loading', error: null, result: null }));
    try {
      const memory = settings.useMemory ? await storage.getSavedMemory() : undefined;
      const result = await enhancePrompt({
        prompt, settings, memory, signal, requestId: crypto.randomUUID(), skipInterview: options?.skipInterview,
      });
      signal.throwIfAborted();
      setState((prev) => ({ ...prev, status: 'success', result }));

      if (result.interviewQuestions?.length) return;
      const entry = {
        id: nanoid(),
        originalPrompt: state.currentPrompt,
        enhancedPrompt: result.enhancedPrompt,
        result,
        timestamp: Date.now(),
        tags: [result.intent.category],
        isFavorite: false,
      };
      await storage.addHistoryEntry(entry).catch(() => {});
    } catch (e) {
      if (controller.signal.aborted) return;
      setState((prev) => ({
        ...prev,
        status: 'error',
        error: signal.aborted ? 'Enhancement timed out. Your draft is ready to retry.' : (e as Error).message,
      }));
    } finally {
      if (active.current === controller) active.current = null;
    }
  }, [state.currentPrompt, settings]);

  const cancelEnhancement = useCallback(() => {
    active.current?.abort();
    setState((prev) => ({ ...prev, status: 'idle', result: null, error: null }));
  }, []);

  const clearResult = useCallback(() => {
    active.current?.abort();
    setState({ status: 'idle', currentPrompt: '', result: null, error: null });
  }, []);

  const loadResult = useCallback((result: EnhancementResult, prompt: string) => {
    active.current?.abort();
    setState({ status: 'success', currentPrompt: prompt, result, error: null });
  }, []);

  return (
    <EnhancementContext.Provider value={{ state, setPrompt, enhance, cancelEnhancement, clearResult, loadResult }}>
      {children}
    </EnhancementContext.Provider>
  );
}

export const useEnhancement = () => useContext(EnhancementContext);
