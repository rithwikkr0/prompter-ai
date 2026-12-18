import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { chromium } from 'playwright';

const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
const archive = resolve(process.env.PROMPTER_ARCHIVE ?? `release/Prompter-AI-v${version}.zip`);
const previousArchive = resolve(process.env.PROMPTER_PREVIOUS_ARCHIVE ?? 'release/Prompter-AI-v2.4.0.zip');
const fixture = 'https://chatgpt.com';
const editor = '#prompt-textarea';
const widget = '#prompter-ai-main-widget-btn';
const quickAction = '#prompter-ai-ws-enhance';
const original = 'Build a React dashboard';
const alternate = 'Write a professional email';

function html(rich, inputMarkup, legacy = '') {
  const input = inputMarkup ?? (rich
    ? '<div id="prompt-textarea" role="textbox" contenteditable="true"></div>'
    : '<textarea id="prompt-textarea"></textarea>');
  return `<!doctype html><html><head><title>Prompter fixture</title></head><body>
    <main><article data-message-author-role="user">
      <p class="whitespace-pre-wrap">Fixture-specific visible discussion about accessibility.</p>
    </article>${input}</main>${legacy}
    <script>
      document.addEventListener('input', (event) => {
        if (event.target.id === 'prompt-textarea') {
          document.body.dataset.lastEditorInput = event.target.value ?? event.target.innerText;
        }
      });
    </script></body></html>`;
}

async function waitForValue(page, selector, value) {
  return page.waitForFunction(({ selector, value }) => {
    const element = document.querySelector(selector);
    const actual = element?.value ?? element?.innerText;
    return value === undefined ? Boolean(actual?.trim()) : actual === value;
  }, { selector, value });
}

async function enhance(page) {
  const start = performance.now();
  await page.locator(widget).click();
  await page.locator(quickAction).click();
  const result = page.locator('#prompter-ai-panel.prompter-ai-open:not([inert]) #prompter-ai-enhanced-ta');
  await result.waitFor({ state: 'visible' });
  await waitForValue(page, '#prompter-ai-enhanced-ta');
  return { elapsed: Math.round(performance.now() - start), text: await result.inputValue() };
}

function extract(zip, directory) {
  const literal = (path) => `'${path.replaceAll("'", "''")}'`;
  execFileSync('pwsh', ['-NoProfile', '-NonInteractive', '-Command',
    `$ErrorActionPreference='Stop'; Expand-Archive -Force -LiteralPath ${literal(zip)} -DestinationPath ${literal(directory)}`]);
}

function launchExtension(profile, extension) {
  return chromium.launchPersistentContext(profile, {
    channel: 'chromium', headless: true,
    args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
  });
}

function summarize(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return `${Math.round(sorted[Math.ceil(sorted.length * 0.50) - 1])} ms median, ${Math.round(sorted[Math.ceil(sorted.length * 0.95) - 1])} ms p95`;
}

async function exerciseQuickActions(page, worker, t) {
  const context = page.context();
  const control = page.locator(widget);
  const action = page.locator(quickAction);
  const composer = page.locator(editor);
  const openUI = await worker.evaluate(() => {
    const attempts = [];
    globalThis.qaNavigation = { attempts, originals: [] };
    for (const [owner, methods] of [
      [chrome.tabs, ['create']], [chrome.windows, ['create']], [chrome.sidePanel, ['open']],
    ]) {
      for (const name of methods) {
        if (typeof owner?.[name] !== 'function') continue;
        const method = owner[name];
        globalThis.qaNavigation.originals.push([owner, name, method]);
        owner[name] = function (...args) {
          attempts.push(name === 'open' ? 'sidebar' : owner === chrome.tabs ? 'tab' : 'window');
          return method.apply(owner, args);
        };
      }
    }
    return globalThis.qaNavigation.originals.length;
  });
  assert.equal(openUI, 3, 'capture all browser UI opening APIs');
  const initialPages = context.pages().length;
  try {
    await composer.fill(original);
    await control.click();
    await action.waitFor();
    assert.equal(await composer.inputValue(), original, 'opening the capsule never starts enhancement');
    await page.keyboard.press('Escape');
    await action.waitFor({ state: 'hidden' });
    await control.click();
    await action.waitFor();
    await page.locator('main').click({ position: { x: 2, y: 2 } });
    await action.waitFor({ state: 'hidden' });

    const expansion = [];
    for (let cycle = 0; cycle < 50; cycle++) {
      const start = performance.now();
      await control.click();
      await action.waitFor();
      expansion.push(performance.now() - start);
      await control.click();
      await action.waitFor({ state: 'hidden' });
    }
    const enhancement = [];
    const task = 'Build a React dashboard';
    for (let cycle = 0; cycle < 30; cycle++) {
      if (cycle < 20) {
        await page.evaluate((index) => {
          history.pushState({}, '', '/c/stress-' + index);
          const next = document.createElement('textarea');
          next.id = 'prompt-textarea';
          document.querySelector('#prompt-textarea').replaceWith(next);
        }, cycle);
      }
      const draft = task + ' ' + cycle;
      await composer.fill(draft);
      await control.click();
      await action.waitFor();
      const start = performance.now();
      await action.click();
      await page.waitForFunction((draft) => {
        const composer = document.querySelector('#prompt-textarea');
        return composer.value.startsWith(draft) && composer.value.length > draft.length;
      }, draft);
      enhancement.push(performance.now() - start);
      assert.equal(await page.locator('body').getAttribute('data-last-editor-input'), await composer.inputValue());
      if (cycle < 20) {
        await page.getByRole('button', { name: 'Undo', exact: true }).filter({ visible: true }).click();
        await waitForValue(page, editor, draft);
      }
      assert.equal(await page.locator('#prompter-ai-widget').count(), 1);
    }
    assert.deepEqual(await worker.evaluate(() => globalThis.qaNavigation.attempts), []);
    assert.equal(context.pages().length, initialPages);
    t.diagnostic(`50 capsule expansions: ${summarize(expansion)}; 30 local Enhance clicks through insertion: ${summarize(enhancement)}; first sample ${Math.round(enhancement[0])} ms. Includes Playwright input and polling overhead.`);
    t.diagnostic('20 composer-replacing SPA navigations and 20 exact Undo cycles passed.');
  } finally {
    await worker.evaluate(() => {
      for (const [owner, name, method] of globalThis.qaNavigation.originals) owner[name] = method;
      delete globalThis.qaNavigation;
    });
  }
}

async function verifyMockCloud(app, worker, chat) {
  await worker.evaluate(async () => {
    const { prompter_settings: originalSettings } = await chrome.storage.local.get('prompter_settings');
    await chrome.storage.local.set({
      prompter_settings: {
        ...originalSettings, inferenceMode: 'cloud', provider: 'openai',
        providerKeys: { openai: 'fixture-key-for-local-test-only' },
      },
    });
    const originalFetch = globalThis.fetch;
    const requests = [];
    let delayedRequestStarted;
    const delayedRequest = new Promise((resolve) => { delayedRequestStarted = resolve; });
    let rewriteStarted;
    const pendingRewrite = new Promise((resolve) => { rewriteStarted = resolve; });
    globalThis.qaCloud = { originalFetch, originalSettings, requests, delayedRequest, pendingRewrite };
    globalThis.fetch = (url, options) => {
      const body = JSON.parse(options.body);
      const input = JSON.parse(body.messages[1].content);
      requests.push({ url, method: options.method, credentials: options.credentials, redirect: options.redirect, input });
      if (input.userPrompt === 'Wait for cancellation') {
        delayedRequestStarted();
        return new Promise((_, reject) => options.signal.addEventListener('abort', () => reject(options.signal.reason), { once: true }));
      }
      if (input.userPrompt === 'Write a draft about the Moon') {
        return new Promise((resolve) => {
          globalThis.qaCloud.finishRewrite = () => resolve(Response.json({
            choices: [{ message: { content: JSON.stringify({ enhancedPrompt: 'Write a short draft about the Moon.' }) } }],
          }));
          rewriteStarted();
        });
      }
      if (input.userPrompt === 'Simulate a rate limit') return Promise.resolve(new Response(null, { status: 429 }));
      const content = JSON.stringify({ enhancedPrompt: 'Cloud fixture result', explanation: 'Fixture output' });
      return Promise.resolve(Response.json({ choices: [{ message: { content } }] }));
    };
  });
  const request = (requestId, prompt, conversationContext) => app.evaluate((input) =>
    chrome.runtime.sendMessage({ type: 'GET_ENHANCEMENT', ...input }), { requestId, prompt, conversationContext });

  try {
    const clarification = await request('cloud-clarification', 'Explain this error');
    assert.equal(clarification.result?.engine, 'rules');
    assert.equal(clarification.result?.interviewQuestions[0]?.id, 'referent');
    assert.equal(await worker.evaluate(() => globalThis.qaCloud.requests.length), 0);
    const success = await request('cloud-success', 'Build a React dashboard', 'Context fixture');
    assert.equal(success.result?.engine, 'cloud');
    assert.equal(success.result.enhancedPrompt, 'Cloud fixture result');
    const [call] = await worker.evaluate(() => globalThis.qaCloud.requests);
    assert.deepEqual({
      url: call.url, method: call.method, credentials: call.credentials, redirect: call.redirect,
      prompt: call.input.userPrompt, context: call.input.conversationContext,
    }, {
      url: 'https://api.openai.com/v1/chat/completions', method: 'POST', credentials: 'omit', redirect: 'error',
      prompt: 'Build a React dashboard', context: 'Context fixture',
    });
    for (const [id, prompt, context] of [
      ['secret-in-prompt', 'Review this password = fixture-value', undefined],
      ['secret-in-context', 'Review the selected text', 'password = fixture-value'],
    ]) {
      const response = await request(id, prompt, context);
      assert.notEqual(response.result?.engine, 'cloud');
      assert.match(response.result?.engineNotice || '', /stayed on this device/i);
    }
    assert.equal(await worker.evaluate(() => globalThis.qaCloud.requests.length), 1);
    const limited = await request('cloud-rate-limit', 'Simulate a rate limit');
    assert.notEqual(limited.result?.engine, 'cloud');
    assert.match(limited.result?.engineNotice || '', /429/);
    await app.evaluate(() => {
      globalThis.qaPendingRequest = chrome.runtime.sendMessage({
        type: 'GET_ENHANCEMENT', requestId: 'cloud-cancel', prompt: 'Wait for cancellation',
      });
    });
    await worker.evaluate(() => globalThis.qaCloud.delayedRequest);
    const replacement = await request('cloud-replacement', 'Build a React dashboard');
    assert.equal(replacement.result?.engine, 'cloud');
    const cancelled = await app.evaluate(() => globalThis.qaPendingRequest);
    assert.equal(cancelled.success, false);
    assert.match(cancelled.error, /cancel|abort/i);

    const originalDraft = 'Write a draft about the Moon';
    const revisedDraft = 'Keep this new draft about Jupiter';
    await chat.locator(editor).fill(originalDraft);
    await chat.locator(widget).click();
    await chat.locator(quickAction).click({ clickCount: 2 });
    await chat.getByRole('button', { name: 'Cancel', exact: true }).waitFor();
    await worker.evaluate(() => globalThis.qaCloud.pendingRewrite);
    await chat.locator(editor).fill(revisedDraft);
    assert.equal(await worker.evaluate(() => globalThis.qaCloud.requests
      .filter(call => call.input.userPrompt === 'Write a draft about the Moon').length), 1);
    await worker.evaluate(() => globalThis.qaCloud.finishRewrite());
    await chat.getByRole('button', { name: 'Review result', exact: true }).waitFor();
    assert.equal(await chat.locator(editor).inputValue(), revisedDraft);
  } finally {
    await worker.evaluate(async () => {
      const { originalFetch, originalSettings } = globalThis.qaCloud;
      globalThis.fetch = originalFetch;
      await chrome.storage.local.set({ prompter_settings: originalSettings });
      delete globalThis.qaCloud;
    });
  }
}

test('packaged extension runs no-key flows in Chromium with local chat fixtures', { timeout: 180_000 }, async (t) => {
  assert.ok(existsSync(archive), `Run npm run package first. Missing ${archive}`);
  const work = mkdtempSync(join(tmpdir(), 'prompter-archive-test-'));
  const extension = join(work, 'extension');
  let context;
  try {
    extract(archive, extension);
    assert.ok(existsSync(join(extension, 'manifest.json')), 'manifest is at archive root');
    const manifest = JSON.parse(readFileSync(join(extension, 'manifest.json'), 'utf8').replace(/^\uFEFF/, ''));
    assert.equal(manifest.version, version);
    const forbidden = readdirSync(extension, { recursive: true }).filter((name) =>
      /(^|[\\/])(?:node_modules|tests?|\.env[^\\/]*)($|[\\/])|\.(map|tsx?)$/i.test(name));
    assert.deepEqual(forbidden, [], 'archive contains runtime files only');
    for (const path of [
      manifest.background.service_worker,
      manifest.side_panel.default_path.split(/[?#]/)[0],
      ...Object.values(manifest.icons),
      ...manifest.content_scripts.flatMap((entry) => entry.js),
    ]) assert.ok(existsSync(join(extension, path)), `Missing runtime file ${path}`);
    t.diagnostic(`Archive bytes: ${statSync(archive).size}`);
    t.diagnostic(`Archive SHA-256: ${createHash('sha256').update(readFileSync(archive)).digest('hex')}`);

    const launch = () => launchExtension(join(work, 'profile'), extension);
    context = await launch();
    context.setDefaultTimeout(8000);
    const errors = [];
    const watch = (page) => {
      page.on('pageerror', (error) => errors.push(String(error)));
      page.on('console', (event) => {
        if (event.type() === 'error' && event.location().url.startsWith('chrome-extension:')) errors.push(event.text());
      });
    };
    context.pages().forEach(watch);
    context.on('page', watch);
    const worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker');
    const id = new URL(worker.url()).hostname;
    const capability = await worker.evaluate(async () =>
      typeof globalThis.LanguageModel === 'undefined' ? 'api-unavailable' : await globalThis.LanguageModel.availability());
    t.diagnostic(`Browser: ${context.browser()?.version() ?? await worker.evaluate(() => navigator.userAgent)}; Prompt API: ${capability}`);
    assert.ok(!context.pages().some(page => page.url().startsWith(`chrome-extension://${id}/popup.html`)),
      'install does not automatically open an onboarding tab');

    const app = context.pages().find((page) => page.url().startsWith(`chrome-extension://${id}/popup.html`)) ?? await context.newPage();
    const started = performance.now();
    await app.goto(`chrome-extension://${id}/${manifest.side_panel.default_path.split(/[?#]/)[0]}?context=sidepanel#/onboarding`,
      { waitUntil: 'domcontentloaded', timeout: 15000 });
    await app.getByRole('button', { name: /get started/i }).click();
    t.diagnostic(`Side panel entry from navigation to first interactive click: ${Math.round(performance.now() - started)} ms`);
    await app.getByRole('button', { name: /continue without a key|skip for now/i }).click();
    await app.getByRole('button', { name: /^continue$/i }).click();
    await app.getByRole('button', { name: /open dashboard/i }).click();
    await app.locator('textarea').first().waitFor();
    for (const [selection, systemColor, expectedTheme] of [
      ['dark', 'light', 'dark'], ['light', 'dark', 'light'], ['system', 'dark', 'dark'],
    ]) {
      await app.emulateMedia({ colorScheme: systemColor });
      const toggle = app.getByRole('button', { name: 'Use ' + selection + ' theme' }).filter({ visible: true });
      await toggle.click();
      assert.equal(await toggle.getAttribute('aria-pressed'), 'true');
      await app.waitForFunction(theme => getComputedStyle(document.documentElement).colorScheme === theme, expectedTheme);
    }
    await app.emulateMedia({ colorScheme: 'light' });
    await app.waitForFunction(() => getComputedStyle(document.documentElement).colorScheme === 'light');
    await app.getByRole('button', { name: 'Use dark theme' }).filter({ visible: true }).click();
    await app.waitForFunction(async () =>
      (await chrome.storage.local.get('prompter_settings')).prompter_settings?.theme === 'dark');
    await app.reload();
    await app.waitForFunction(() => getComputedStyle(document.documentElement).colorScheme === 'dark');
    const saved = await worker.evaluate(async () => (await chrome.storage.local.get('prompter_settings')).prompter_settings);
    await app.getByText('Use a dedicated enhancement chat').click();
    const conversation = app.getByRole('textbox', { name: 'Conversation URL' });
    await conversation.fill('https://chatgpt.com.example.com/c/wrong');
    await app.getByRole('button', { name: 'Save conversation' }).click();
    await app.getByText('Paste a private ChatGPT conversation URL.').waitFor();
    await conversation.fill('https://chatgpt.com/c/prompter-test?tracking=123');
    await app.getByRole('button', { name: 'Save conversation' }).click();
    assert.equal(await app.getByRole('link', { name: 'Open enhancement chat' }).getAttribute('href'),
      'https://chatgpt.com/c/prompter-test');
    await app.getByRole('combobox', { name: 'Provider' }).selectOption('Gemini');
    assert.equal(await conversation.inputValue(), '');
    await conversation.fill('https://gemini.google.com/app/test');
    await app.getByRole('button', { name: 'Save conversation' }).click();
    await app.getByRole('combobox', { name: 'Provider' }).selectOption('ChatGPT');
    assert.equal(await conversation.inputValue(), 'https://chatgpt.com/c/prompter-test');
    await app.getByRole('textbox', { name: 'Your prompt' }).fill('Explain sorting with a short example.');
    await app.getByRole('button', { name: 'Copy enhancement request' }).click();
    await app.getByText('Request copied. Paste it into the saved chat and review it before sending.').waitFor();
    await app.getByText('Use a dedicated enhancement chat').click();
    await app.getByText('Capsule · Continue in a new chat', { exact: true }).click();
    await app.getByRole('textbox', { name: 'Goal', exact: true }).fill('Finish a short astronomy lesson');
    await app.getByRole('textbox', { name: 'Decisions and constraints', exact: true }).fill('Three sentences for a ten-year-old.');
    await app.getByRole('textbox', { name: 'Selected context', exact: true }).fill('The examples use everyday words.');
    await app.getByRole('textbox', { name: 'Next step', exact: true }).fill('Write the final explanation.');
    const preview = app.getByRole('textbox', { name: /capsule preview/i });
    assert.match(await preview.inputValue(), /### Next step\nWrite the final explanation\./);
    await app.getByRole('button', { name: 'Copy Capsule', exact: true }).click();
    await app.getByText('Capsule copied. Paste it into the new chat and review before sending.').waitFor();
    await app.getByRole('button', { name: 'Save Capsule locally' }).click();
    await app.getByText('Capsule saved on this device.').waitFor();
    const destinations = app.getByRole('navigation', { name: 'Continue in a new chat' });
    assert.deepEqual(await Promise.all(['Open ChatGPT', 'Open Gemini', 'Open Claude']
      .map(name => destinations.getByRole('link', { name }).getAttribute('href'))),
    ['https://chatgpt.com/', 'https://gemini.google.com/app', 'https://claude.ai/new']);
    await app.getByRole('textbox', { name: 'Selected context', exact: true }).fill('password: example-test-secret');
    await app.getByRole('button', { name: 'Copy Capsule', exact: true }).click();
    await app.getByText('Possible credentials detected. Remove them from the Capsule first.').waitFor();
    await app.getByText('Capsule · Continue in a new chat', { exact: true }).click();
    assert.ok(!saved?.apiKey);
    assert.ok(Object.values(saved?.providerKeys ?? {}).every((key) => !key));
    await app.getByRole('textbox', { name: 'Your prompt' }).fill(original);
    await app.getByRole('button', { name: 'Enhance', exact: true }).click();
    await app.getByText(/Local rules|Chrome on-device AI/).first().waitFor();
    for (const [name, route] of [
      ['AI Memory', '/memory'], ['Benchmark', '/benchmark'], ['History', '/history'],
      ['Favorites', '/favorites'], ['Templates', '/templates'], ['Analytics', '/analytics'],
      ['Shortcuts', '/shortcuts'], ['Settings', '/settings'], ['Help', '/help'], ['About', '/about'],
    ]) {
      await app.getByRole('link', { name, exact: true }).filter({ visible: true }).click();
      await app.waitForURL(url => url.hash === '#' + route);
      await app.locator('main h1').waitFor();
    }
    await app.getByRole('button', { name: 'Collapse navigation' }).filter({ visible: true }).click();
    await app.getByRole('link', { name: 'Dashboard', exact: true }).filter({ visible: true }).click();
    await app.getByRole('textbox', { name: 'Your prompt' }).waitFor();
    await app.setViewportSize({ width: 400, height: 580 });
    const menu = app.getByRole('button', { name: 'Open navigation' });
    await menu.click();
    await app.getByRole('button', { name: 'Use dark theme' }).filter({ visible: true }).click();
    await app.waitForFunction(() => getComputedStyle(document.documentElement).colorScheme === 'dark');
    await app.keyboard.press('Escape');
    assert.equal(await menu.getAttribute('aria-expanded'), 'false');
    assert.ok(await app.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    await app.setViewportSize({ width: 1280, height: 720 });
    await app.getByRole('button', { name: 'Expand navigation' }).filter({ visible: true }).click();

    await context.route(`${fixture}/**`, (route) => {
      const path = new URL(route.request().url()).pathname;
      const legacy = path.endsWith('/legacy')
        ? '<div id="pf-widget" style="position:fixed;right:20px;bottom:20px;height:50px;width:50px;z-index:2147483645"><button id="pf-main-widget-btn">Older widget</button></div>'
        : '';
      return route.fulfill({ contentType: 'text/html', body: html(path.endsWith('/rich'), undefined, legacy) });
    });
    const first = await context.newPage();
    const pageMetrics = await context.newCDPSession(first);
    await pageMetrics.send('Performance.enable');
    const fixtureStart = performance.now();
    await first.goto(`${fixture}/c/fixture`);
    await first.locator(widget).waitFor();
    t.diagnostic(`Fixture navigation to widget visibility: ${Math.round(performance.now() - fixtureStart)} ms`);
    await exerciseQuickActions(first, worker, t);
    await worker.evaluate(async () => {
      const { prompter_settings } = await chrome.storage.local.get('prompter_settings');
      await chrome.storage.local.set({ prompter_settings: { ...prompter_settings, quickEnhanceMode: 'preview' } });
    });
    await first.goto(`${fixture}/c/legacy`);
    const activeWidget = first.locator('#prompter-ai-widget');
    assert.equal(await activeWidget.getAttribute('data-prompter-version'), version);
    assert.equal(await first.locator('#pf-main-widget-btn').count(), 1, 'older widget is left alone');
    assert.equal(await activeWidget.evaluate(node => getComputedStyle(node).bottom), '78px');
    assert.equal(await first.locator('#prompter-ai-widget').count(), 1);
    await first.locator(widget).click();
    const capsulePageReady = context.waitForEvent('page');
    await first.getByRole('button', { name: 'Capsule', exact: true }).click();
    const capsulePage = await capsulePageReady;
    await waitForValue(capsulePage, 'textarea', 'Finish a short astronomy lesson');
    assert.equal(await capsulePage.getByRole('textbox', { name: 'Goal', exact: true }).inputValue(),
      'Finish a short astronomy lesson');
    await capsulePage.getByRole('textbox', { name: 'Next step', exact: true }).fill('Explain why the sky looks blue.');
    await capsulePage.getByRole('button', { name: 'Save Capsule locally' }).click();
    await capsulePage.getByText('Capsule saved on this device.').waitFor();
    await capsulePage.close();
    await first.locator(editor).fill(original);
    const result = await enhance(first);
    const panel = first.locator('#prompter-ai-panel');
    await panel.locator('xpath=self::*[@data-prompter-theme="dark"]').waitFor();
    assert.equal(await panel.evaluate(node => getComputedStyle(node).backgroundColor), 'rgb(16, 24, 39)');
    await app.getByRole('button', { name: 'Use light theme' }).filter({ visible: true }).click();
    await first.locator('#prompter-ai-close-btn').click();
    await enhance(first);
    await panel.locator('xpath=self::*[@data-prompter-theme="light"]').waitFor();
    assert.equal(await panel.evaluate(node => getComputedStyle(node).backgroundColor), 'rgb(247, 250, 255)');
    t.diagnostic(`First widget click to result with no configured key: ${result.elapsed} ms`);
    assert.match(result.text, /react dashboard/i);
    assert.notEqual(result.text, original);
    const diff = first.locator('#prompter-ai-diff-btn');
    await diff.click();
    await first.locator('.prompter-ai-diff-view').waitFor();
    await diff.click();
    await first.locator('.prompter-ai-diff-view').waitFor({ state: 'hidden' });
    const copy = first.locator('#prompter-ai-copy-btn');
    await copy.click();
    await first.waitForFunction(() => document.querySelector('#prompter-ai-copy-btn')?.textContent === '✅');
    const favorite = first.locator('#prompter-ai-fav-btn');
    await favorite.click();
    await first.waitForFunction(() => document.querySelector('#prompter-ai-fav-btn')?.textContent === '★');
    await first.locator('#prompter-ai-save-btn').click();
    await first.getByText('Saved to local history', { exact: false }).waitFor();
    const exported = first.waitForEvent('download');
    await first.locator('#prompter-ai-export-btn').click();
    assert.match((await exported).suggestedFilename(), /^prompter-.*\.json$/);
    await first.locator('#prompter-ai-replace-btn').click();
    await waitForValue(first, editor, result.text);
    assert.equal(await first.locator('body').getAttribute('data-last-editor-input'), result.text);
    await first.getByRole('button', { name: /undo/i }).click();
    await waitForValue(first, editor, original);

    const rich = await context.newPage();
    await rich.goto(`${fixture}/c/rich`);
    await rich.locator(editor).fill(alternate);
    const richResult = await enhance(rich);
    assert.match(richResult.text, /professional email/i);
    assert.doesNotMatch(richResult.text, /react dashboard/i);
    await rich.locator('#prompter-ai-replace-btn').click();
    await waitForValue(rich, editor, richResult.text);
    assert.equal(await rich.locator('body').getAttribute('data-last-editor-input'), richResult.text);
    await rich.getByRole('button', { name: /undo/i }).click();
    await waitForValue(rich, editor, alternate);
    await rich.locator(editor).fill('Keep the edits in this draft');
    await rich.locator('#prompter-ai-replace-btn').click();
    await waitForValue(rich, editor, 'Keep the edits in this draft');

    await first.bringToFront();
    await first.evaluate(() => {
      history.pushState({}, '', '/c/second');
      const fresh = document.createElement('textarea');
      fresh.id = 'prompt-textarea';
      document.getElementById(fresh.id).replaceWith(fresh);
    });
    await first.locator(editor).fill(alternate);
    await first.locator(widget).waitFor();
    assert.equal(await first.locator('#prompter-ai-widget').count(), 1);
    await context.setOffline(true);
    const afterNavigation = await enhance(first);
    await context.setOffline(false);
    assert.match(afterNavigation.text, /professional email/i);
    assert.doesNotMatch(afterNavigation.text, /react dashboard/i);

    await first.locator('#prompter-ai-close-btn').click();
    await first.locator(editor).fill('Improve this');
    await first.locator(widget).click();
    await first.locator(quickAction).click();
    await first.locator('#prompter-ai-interview-skip').waitFor();
    await first.locator('#prompter-ai-interview-skip').click();
    await first.locator('#prompter-ai-panel.prompter-ai-open:not([inert]) #prompter-ai-enhanced-ta').waitFor();
    await waitForValue(first, '#prompter-ai-enhanced-ta');
    await first.locator('#prompter-ai-close-btn').click();

    await worker.evaluate(async () => {
      const { prompter_settings } = await chrome.storage.local.get('prompter_settings');
      await chrome.storage.local.set({ prompter_settings: { ...prompter_settings, quickEnhanceMode: 'replace' } });
    });
    const fixtures = [
      ['https://gemini.google.com', '<rich-textarea><div class="ql-editor" contenteditable="true"></div></rich-textarea>'],
      ['https://claude.ai', '<div class="ProseMirror" contenteditable="true"></div>'],
      ['https://www.perplexity.ai', '<div contenteditable="true" role="textbox" aria-label="Ask anything…"></div>'],
      ['https://copilot.microsoft.com', '<textarea data-testid="chat-input"></textarea>'],
      ['https://copilot.com', '<textarea data-testid="chat-input"></textarea>'],
      ['https://grok.com', '<textarea></textarea>'],
      ['https://chat.openai.com', '<textarea id="prompt-textarea"></textarea>'],
      ['https://x.com', '<textarea placeholder="Ask Grok"></textarea>'],
    ];
    for (const [origin, input] of fixtures) {
      await context.route(`${origin}/**`, (route) => route.fulfill({ contentType: 'text/html', body: html(false, input) }));
      const platform = await context.newPage();
      await platform.goto(origin === 'https://x.com' ? `${origin}/i/grok` : `${origin}/fixture`);
      const draft = 'Give me a prompt for Antigravity\nInclude the label “Café”.';
      const editorSelector = 'textarea, [contenteditable=true]';
      await platform.locator(editorSelector).first().fill(draft);
      await platform.locator(widget).waitFor();
      assert.equal(await platform.locator('#prompter-ai-widget').count(), 1, origin);
      await platform.locator(widget).click();
      await platform.locator(quickAction).click();
      await platform.getByRole('button', { name: 'Undo', exact: true }).waitFor();
      const result = await platform.locator(editorSelector).first().evaluate(node => node.value ?? node.innerText);
      assert.ok(result.startsWith(draft) && result.length > draft.length, origin);
      await platform.getByRole('button', { name: 'Undo', exact: true }).click();
      await waitForValue(platform, editorSelector, draft);
      await platform.close();
    }
    const metrics = Object.fromEntries((await pageMetrics.send('Performance.getMetrics')).metrics
      .map(({ name, value }) => [name, value]));
    t.diagnostic(`Chat fixture renderer: ${(metrics.JSHeapUsedSize / 1024 / 1024).toFixed(1)} MiB used JS heap, ${Math.round(metrics.TaskDuration * 1000)} ms accumulated main-thread task time`);
    await verifyMockCloud(app, worker, first);
    assert.deepEqual(errors, [], 'no uncaught page or extension console errors');

    const persisted = await worker.evaluate(() =>
      chrome.storage.local.get(['prompter_settings', 'prompter_history', 'prompter_capsule']));
    assert.ok(persisted.prompter_history.length > 0, 'enhancements were saved to history');
    await context.close();
    context = await launch();
    const restarted = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker');
    assert.deepEqual(await restarted.evaluate(() =>
      chrome.storage.local.get(['prompter_settings', 'prompter_history', 'prompter_capsule'])), persisted);
    await context.route(`${fixture}/**`, route => route.fulfill({ contentType: 'text/html', body: html(false) }));
    const reopened = await context.newPage();
    await reopened.goto(`${fixture}/c/after-restart`);
    await reopened.locator(widget).click();
    const restoredPageReady = context.waitForEvent('page');
    await reopened.getByRole('button', { name: 'Capsule', exact: true }).click();
    const restoredPage = await restoredPageReady;
    await waitForValue(restoredPage, 'textarea', persisted.prompter_capsule.goal);
    await restoredPage.getByRole('button', { name: 'Copy Capsule', exact: true }).click();
    await restoredPage.getByText('Capsule copied. Paste it into the new chat and review before sending.').waitFor();
    const newChatReady = context.waitForEvent('page');
    await restoredPage.getByRole('link', { name: 'Open ChatGPT', exact: true }).click();
    const newChat = await newChatReady;
    const composer = newChat.locator(editor);
    await composer.click();
    await composer.press('Control+V');
    await waitForValue(newChat, editor);
    const transferred = await composer.inputValue();
    for (const value of Object.values(persisted.prompter_capsule)) assert.ok(transferred.includes(value));
    t.diagnostic('The widget reopened the saved Capsule after restart and clipboard paste carried all four fields into a fresh chat fixture.');
  } finally {
    await context?.close();
    rmSync(work, { recursive: true, force: true });
  }
});

test('published v2.4.0 reproduces popup and manual replacement, then upgrades in place', {
  skip: !existsSync(previousArchive) && 'Set PROMPTER_PREVIOUS_ARCHIVE to the published v2.4.0 ZIP',
  timeout: 90_000,
}, async (t) => {
  const historicalHash = createHash('sha256').update(readFileSync(previousArchive)).digest('hex');
  assert.equal(historicalHash, '7924f48a8d0328c193cb37305df4e39874cc380bb94c3b5fa18cffa6af0c1b29');
  const work = mkdtempSync(join(tmpdir(), 'prompter-upgrade-test-'));
  const extension = join(work, 'extension');
  const profile = join(work, 'profile');
  let context;
  try {
    extract(previousArchive, extension);
    context = await launchExtension(profile, extension);
    context.setDefaultTimeout(8000);
    const worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker');
    assert.equal(await worker.evaluate(() => chrome.runtime.getManifest().version), '2.4.0');
    await context.waitForEvent('page', {
      predicate: page => page.url().includes('/popup.html?context=tab#/onboarding'),
      timeout: 1000,
    }).catch(() => {});
    assert.ok(context.pages().some(page => page.url().includes('/popup.html?context=tab#/onboarding')), 'published install opened onboarding');
    await context.route(`${fixture}/**`, route => route.fulfill({ contentType: 'text/html', body: html(false) }));
    const originalPage = await context.newPage();
    await originalPage.goto(`${fixture}/c/baseline`);
    await originalPage.locator(editor).fill(original);
    const baselineStart = performance.now();
    await originalPage.locator('#pf-main-widget-btn').click();
    await waitForValue(originalPage, '#pf-enhanced-ta');
    assert.equal(await originalPage.locator(editor).inputValue(), original, 'published enhancement opened a preview and left the draft in place');
    t.diagnostic(`Published v2.4.0 first button click to preview: ${Math.round(performance.now() - baselineStart)} ms (single sample)`);

    const seeded = await worker.evaluate(async () => {
      const { prompter_history } = await chrome.storage.local.get('prompter_history');
      const values = {
        prompter_settings: { theme: 'dark', language: 'en', onboardingDone: true, inferenceMode: 'rules',
          contextMode: 'prompt_only', providerKeys: { openai: 'fixture-only-upgrade-key' } },
        prompter_history: prompter_history ?? [],
        prompter_capsule: { goal: 'Preserve this goal', context: 'Local prior chat', decisions: 'Keep user data', nextStep: 'Resume later' },
        prompter_user_memory: { preferredLanguage: 'English', customRules: ['Use an example'] },
        prompter_widget_positions: { 'chatgpt.com': { top: 160, left: 40 } },
      };
      await chrome.storage.local.set(values);
      return values;
    });
    const id = new URL(worker.url()).hostname;
    await context.close();
    rmSync(extension, { recursive: true, force: true });
    extract(archive, extension);
    context = await launchExtension(profile, extension);
    context.setDefaultTimeout(8000);
    const upgradedWorker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker');
    assert.equal(new URL(upgradedWorker.url()).hostname, id, 'same unpacked directory retains its extension identity');
    assert.equal(await upgradedWorker.evaluate(() => chrome.runtime.getManifest().version), version);
    const restored = await upgradedWorker.evaluate(keys => chrome.storage.local.get(keys), Object.keys(seeded));
    for (const [key, previous] of Object.entries(seeded)) {
      if (key === 'prompter_settings') {
        for (const [setting, value] of Object.entries(previous)) {
          assert.deepEqual(restored[key][setting], value, setting);
        }
      } else {
        assert.deepEqual(restored[key], previous, key);
      }
    }
    await context.route(`${fixture}/**`, route => route.fulfill({ contentType: 'text/html', body: html(false) }));
    const upgradedPage = await context.newPage();
    await upgradedPage.goto(`${fixture}/c/after-upgrade`);
    await upgradedPage.locator(editor).fill(original);
    await upgradedPage.locator(widget).click();
    await upgradedPage.locator(quickAction).click();
    await upgradedPage.waitForFunction(value => document.querySelector('#prompt-textarea').value.length > value.length, original);
    assert.match(await upgradedPage.locator(editor).inputValue(), /React dashboard/i);
  } finally {
    await context?.close();
    rmSync(work, { recursive: true, force: true });
  }
});
