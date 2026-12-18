import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { storage } from '../src/storage/index.ts';
import '../extension/local-engine.js';

const engine = globalThis.PrompterLocalEngine;

afterEach(() => {
  delete globalThis.chrome;
  delete globalThis.localStorage;
  delete globalThis.LanguageModel;
});

function extensionStorage(initial = {}) {
  const data = structuredClone(initial);
  globalThis.chrome = {
    storage: {
      local: {
        get(keys, callback) {
          queueMicrotask(() => callback(Object.fromEntries(
            keys.filter((key) => Object.hasOwn(data, key)).map((key) => [key, structuredClone(data[key])]),
          )));
        },
        set(items, callback) {
          Object.assign(data, structuredClone(items));
          queueMicrotask(() => callback?.());
        },
      },
    },
  };
  return data;
}

test('extension settings retain saved choices and migrate the legacy storage record', async () => {
  const data = extensionStorage({ promptforge_settings: { theme: 'dark', language: 'en' } });
  const settings = await storage.getSettings();
  assert.equal(settings.theme, 'dark');
  assert.equal(settings.language, 'en');
  assert.equal(data.prompter_settings.theme, 'dark');
  await storage.saveSettings({ ...settings, theme: 'light' });
  assert.equal((await storage.getSettings()).theme, 'light');
  await storage.updateSettings({ quickEnhanceMode: 'preview' });
  const updated = await storage.updateSettings({ theme: 'system' });
  assert.equal(updated.quickEnhanceMode, 'preview');
  assert.equal(updated.theme, 'system');
});

test('local history and favorites survive JSON import and export', async () => {
  globalThis.localStorage = new class {
    entries = new Map();
    getItem(key) { return this.entries.get(key) ?? null; }
    setItem(key, value) { this.entries.set(key, value); }
    removeItem(key) { this.entries.delete(key); }
  }();
  const entry = {
    id: 'fixture-1', timestamp: Date.now(), originalPrompt: 'Hi',
    enhancedPrompt: 'Hi', isFavorite: false, tags: [],
    result: engine.ruleBasedEnhancement({ prompt: 'Hi' }),
  };
  await storage.addHistoryEntry(entry);
  await storage.toggleFavorite(entry.id);
  const payload = await storage.exportHistory();
  assert.equal(JSON.parse(payload)[0].isFavorite, true);
  await storage.importHistory(payload);
  assert.equal((await storage.getHistory()).length, 1);
  await assert.rejects(storage.importHistory('[{"id":"invalid"}]'));
  await storage.removeHistoryEntry(entry.id);
  assert.deepEqual(await storage.getHistory(), []);
});

test('stored memory preferences can be updated and read locally', async () => {
  extensionStorage();
  const defaults = await storage.getMemory();
  const proposed = { ...defaults, preferredLanguage: 'Japanese', customRules: ['Prefer examples'] };
  await storage.saveMemory(proposed);
  assert.deepEqual(await storage.getMemory(), proposed);
});

test('rule enhancement preserves named entities and does not interview clear prompts', async () => {
  for (const prompt of [
    'Build a React dashboard', 'Give me a prompt for Antigravity',
    'Create an Android application', 'Build a Unity game',
    'Write a professional email', 'Generate a detailed technical implementation plan',
  ]) {
    const result = await engine.ruleBasedEnhancement({ prompt });
    assert.match(result.enhancedPrompt.toLowerCase(), new RegExp(prompt.toLowerCase()));
    assert.equal(result.interviewQuestions?.length ?? 0, 0, prompt);
  }
  const greeting = await engine.ruleBasedEnhancement({ prompt: 'Hi' });
  assert.equal(greeting.interviewQuestions?.length ?? 0, 0);
  assert.match(greeting.enhancedPrompt, /hi/i);
});

test('rule enhancement offers one essential clarification and respects skipping', async () => {
  const prompt = 'Improve this';
  const ambiguous = await engine.ruleBasedEnhancement({ prompt });
  assert.equal(ambiguous.interviewQuestions?.length, 1);
  const skipped = await engine.ruleBasedEnhancement({ prompt, skipInterview: true });
  assert.equal(skipped.interviewQuestions?.length ?? 0, 0);
  const contextual = await engine.ruleBasedEnhancement({ prompt, conversationContext: 'A paragraph to revise' });
  assert.equal(contextual.interviewQuestions?.length ?? 0, 0);
  assert.match(contextual.enhancedPrompt, /conversation/);
});

test('provider falls back without a ready browser model', async () => {
  for (const state of ['unavailable', 'downloadable']) {
    let created = false;
    globalThis.LanguageModel = {
      availability: async () => state,
      create: async () => { created = true; throw new Error('unexpected initialization'); },
    };
    const result = await engine.enhance({ prompt: 'Build a React dashboard' });
    assert.match(result.enhancedPrompt, /react dashboard/i);
    assert.equal(created, false);
  }
});

test('credential detection identifies privacy-sensitive input while allowing ordinary technical prompts', () => {
  assert.ok(engine.containsSensitiveData('password = fixture-password123'));
  assert.ok(engine.containsSensitiveData('api_key = fixture-secret-value-123456789'));
  assert.equal(engine.containsSensitiveData('Explain what a React state hook does.'), false);
});

test('provider uses an available browser model with separate rules and untrusted context', async () => {
  let destroyed = 0;
  globalThis.LanguageModel = {
    availability: async () => 'available',
    create: async ({ initialPrompts }) => {
      assert.equal(initialPrompts[0].role, 'system');
      assert.match(initialPrompts[0].content, /untrusted webpage data/);
      assert.doesNotMatch(initialPrompts[0].content, /Fixture-only site text/);
      return {
        prompt: async (input, { responseConstraint }) => {
          const parsed = JSON.parse(input);
          assert.equal(parsed.userPrompt, 'Build a React dashboard');
          assert.equal(parsed.conversationContext, 'Fixture-only site text');
          assert.equal(responseConstraint.type, 'object');
          return JSON.stringify({ enhancedPrompt: 'Build a React dashboard with clear acceptance criteria.', explanation: 'Clarified deliverable.' });
        },
        destroy: () => { destroyed++; },
      };
    },
  };
  const result = await engine.enhance({ prompt: 'Build a React dashboard', conversationContext: 'Fixture-only site text' });
  assert.equal(result.engine, 'chrome');
  assert.match(result.enhancedPrompt, /acceptance criteria/);
  assert.equal(destroyed, 1);
});

test('invalid model output keeps the local result and releases the browser model session', async () => {
  let destroyed = 0;
  globalThis.LanguageModel = {
    availability: async () => 'available',
    create: async () => ({
      prompt: async () => '{"enhancedPrompt":""}',
      destroy: () => { destroyed++; },
    }),
  };
  const result = await engine.enhance({ prompt: 'Build a React dashboard' });
  assert.equal(result.engine, 'rules');
  assert.match(result.enhancedPrompt, /react dashboard/i);
  assert.ok(result.engineNotice);
  assert.equal(destroyed, 1);
});

test('long, empty and multilingual input remains bounded and preserves the user text', async () => {
  assert.throws(() => engine.ruleBasedEnhancement({ prompt: '  ' }), /enter a prompt/i);
  assert.throws(() => engine.ruleBasedEnhancement({ prompt: 'a'.repeat(24_001) }), /24,000/);
  const prompt = 'Reactのダッシュボードを作成してください。';
  assert.match((await engine.enhance({ prompt })).enhancedPrompt, /Reactのダッシュボードを作成してください/);
  assert.equal(engine.selectContext('same text', 'same text'), '');
  assert.equal(engine.selectContext('x'.repeat(20_000), 'draft').length, 14_000);
  assert.equal(engine.selectContext('First turn\n\nDraft\n\nFirst turn\n\nSecond turn', 'Draft'),
    'First turn\n\nSecond turn');
});

test('validated rewrites strip presentation text and preserve code blocks', () => {
  const fallback = engine.ruleBasedEnhancement({ prompt: 'Review this JavaScript' });
  const prompt = 'Review this JavaScript:\n\n```js\nconsole.log("例");\n```';
  const cleaned = engine.normalizeResult({
    enhancedPrompt: 'Here is your enhanced prompt:\n\n' + prompt, explanation: 'Fixture',
  }, fallback);
  assert.equal(cleaned.enhancedPrompt, prompt);
  assert.throws(() => engine.normalizeResult({
    enhancedPrompt: "I can't assist with that request.", explanation: 'Fixture refusal',
  }, fallback), /error instead of a rewritten prompt/i);
});

test('aborted enhancement rejects before work can be committed', async () => {
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(engine.enhance({ prompt: 'Build a React dashboard', signal: controller.signal }), { name: 'AbortError' });
});
