// Prompter AI — Content Script v4.0 (v2.0 Release Upgrade)
// Right-Side Assistant Panel + Draggable Widget + Smart Interview Mode + Conversation Awareness
// Plain JavaScript only — no TypeScript syntax (MV3 content script)

(function () {
  'use strict';

  if (window.top !== window || window.__prompterAIWidgetLoaded) return;
  window.__prompterAIWidgetLoaded = true;

  // ─── Persistent Panel State ─────────────────────────────────────────────────
  // Survives panel open/close — cleared only on new enhancement
  window.__prompterAIWidgetState = window.__prompterAIWidgetState || {
    panelOpen: false,
    lastResult: null,     // Full structured AI result
    lastOriginal: '',     // Original prompt text before enhancement
    isFavorite: false,
    showingDiff: false,
  };
  var S = window.__prompterAIWidgetState;

  // ─── Platform Config ────────────────────────────────────────────────────────
  var PLATFORMS = {
    'gemini.google.com': {
      name: 'Gemini', color: '#4285F4',
      inputSelectors: [
        'rich-textarea .ql-editor[contenteditable="true"]',
        'div.ql-editor[contenteditable="true"]',
        'textarea[data-testid="user-input"]',
        '.input-area-container textarea',
      ],
      convUser:      ['.user-query-text', '[data-turn-role="user"] .query-text p', '.user-query .query-text'],
      convAssistant: ['.model-response-text p', '.response-container .content-parts p', '[data-turn-role="model"] p'],
    },
    'chat.openai.com': {
      name: 'ChatGPT', color: '#10A37F',
      inputSelectors: ['#prompt-textarea', 'textarea[data-testid="prompt-textarea"]'],
      convUser:      ['[data-message-author-role="user"] .whitespace-pre-wrap'],
      convAssistant: ['[data-message-author-role="assistant"] .markdown p'],
    },
    'chatgpt.com': {
      name: 'ChatGPT', color: '#10A37F',
      inputSelectors: ['#prompt-textarea', 'textarea[data-testid="prompt-textarea"]'],
      convUser:      ['[data-message-author-role="user"] .whitespace-pre-wrap'],
      convAssistant: ['[data-message-author-role="assistant"] .markdown p'],
    },
    'claude.ai': {
      name: 'Claude', color: '#D97706',
      inputSelectors: ['.ProseMirror[contenteditable="true"]', 'div[contenteditable="true"][data-placeholder]'],
      convUser:      ['.human-turn [data-testid="user-message"]', '.human-turn .contents p'],
      convAssistant: ['.assistant-turn [data-testid="assistant-message"] p', '.assistant-turn .contents p'],
    },
    'www.perplexity.ai': {
      name: 'Perplexity', color: '#6366F1',
      inputSelectors: ['div[contenteditable="true"][role="textbox"][aria-label="Ask anything…"]',
        '[contenteditable="true"][role="textbox"]', 'textarea[placeholder]', 'textarea.overflow-auto'],
      convUser:      ['.break-anywhere'],
      convAssistant: ['.prose p'],
    },
    'copilot.microsoft.com': {
      name: 'Copilot', color: '#0078D4',
      inputSelectors: ['textarea[data-testid="chat-input"]', '#searchbox',
        'textarea[placeholder]', '[contenteditable="true"][role="textbox"]'],
      convUser:      ['.user-message-text'],
      convAssistant: ['.response-message-body p'],
    },
    'x.com': {
      name: 'Grok', color: '#1DA1F2',
      inputSelectors: ['textarea[placeholder*="Grok"]', 'textarea[placeholder*="Ask"]', '[contenteditable="true"][role="textbox"]'],
      convUser:      [],
      convAssistant: [],
    },
    'grok.com': {
      name: 'Grok', color: '#1DA1F2',
      inputSelectors: ['textarea', '[contenteditable="true"][role="textbox"]', 'div[contenteditable="true"]'],
      convUser:      ['[data-message-author-role="user"]', '[data-role="user"]'],
      convAssistant: ['[data-message-author-role="assistant"]', '[data-role="assistant"]'],
    },
  };

  PLATFORMS['copilot.com'] = PLATFORMS['copilot.microsoft.com'];

  var hostname = window.location.hostname;
  var platformKey = Object.keys(PLATFORMS).find(function (k) { return hostname === k; });
  if (!platformKey) return;
  var PLAT = PLATFORMS[platformKey];
  var editorRevisions = new WeakMap();

  // ─── Input Utilities ────────────────────────────────────────────────────────

  function isSupportedPage() {
    return platformKey !== 'x.com' || /^\/i\/grok(?:\/|$)/.test(location.pathname);
  }

  function visible(element) {
    return !!element.getClientRects().length &&
      !element.closest('[hidden], [aria-hidden="true"], [inert]') &&
      getComputedStyle(element).visibility === 'visible';
  }

  function findInput() {
    if (!isSupportedPage()) return null;
    var active = document.activeElement;
    for (var selector of PLAT.inputSelectors) {
      if (active?.matches(selector) && visible(active) && !_panel?.contains(active) &&
        !active.readOnly && !active.disabled && (active.tagName !== 'INPUT' || ['text', 'search'].includes(active.type))) return active;
      for (var element of document.querySelectorAll(selector)) {
        if (visible(element) && !_panel?.contains(element) &&
          (element.tagName === 'TEXTAREA' || element.isContentEditable ||
           element.tagName === 'INPUT' && ['text', 'search'].includes(element.type)) &&
          !element.readOnly && !element.disabled) return element;
      }
    }
    return null;
  }

  function readDraft(el) {
    if (!el) return '';
    return el.isContentEditable ? el.innerText : el.value;
  }

  function setPromptText(el, text, exact) {
    if (!el?.isConnected || el.querySelector('[contenteditable="false"], [data-testid*="attachment"], [data-testid="file-chip"]')) return false;
    el.focus({ preventScroll: true });
    if (!el.isConnected || document.activeElement !== el) return false;
    if (!el.isContentEditable) {
      var prototype = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      var setter = Object.getOwnPropertyDescriptor(prototype, 'value').set;
      setter.call(el, text);
      el.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, inputType: 'insertReplacementText', data: text }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    } else {
      var selection = window.getSelection();
      var range = document.createRange();
      range.selectNodeContents(el);
      selection.removeAllRanges();
      selection.addRange(range);
      var managed = el.matches('.ProseMirror, .ql-editor, [data-lexical-editor]');
      if (!managed || !document.execCommand('insertText', false, text)) {
        var fragment = document.createDocumentFragment();
        text.replace(/\r\n?/g, '\n').split('\n').forEach(function (line, index) {
          if (index) fragment.append(document.createElement('br'));
          fragment.append(document.createTextNode(line));
        });
        el.replaceChildren(fragment);
        selection.selectAllChildren(el);
        selection.collapseToEnd();
        el.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, inputType: 'insertReplacementText', data: text }));
      } else if (selection.rangeCount) {
        selection.collapseToEnd();
      }
    }
    if (exact) return readDraft(el) === text;
    var actual = readDraft(el).trim().replace(/\r/g, '');
    var expected = text.trim().replace(/\r/g, '');
    if (actual === expected) return true;
    // Managed editors can represent a blank paragraph with both a block and
    // a line break. Accept that serialization while tracking the exact draft.
    return el.isContentEditable && actual.replace(/\n{2,}/g, '\n\n') === expected.replace(/\n{2,}/g, '\n\n');
  }


  function getConversationContext(mode, prompt, selected) {
    var maxTurns = mode === 'full_conversation' ? 20 : 6;
    var turns = new Map();
    for (var [role, selectors] of [['User', PLAT.convUser], ['Assistant', PLAT.convAssistant]]) {
      for (var selector of selectors) {
        var nodes = Array.from(document.querySelectorAll(selector)).filter(visible);
        for (var node of nodes.slice(-maxTurns * 2)) {
          var wrapper = node.closest('[data-message-author-role], [data-turn-role], .human-turn, .assistant-turn') || node;
          turns.set(wrapper, role);
        }
        if (nodes.length) break;
      }
    }
    var parts = [];
    var title = document.title.trim().slice(0, 120);
    if (title) parts.push('Conversation title: ' + title);
    var attachments = new Set();
    var composer = findInput()?.closest('form, [data-testid*="composer"]');
    if (composer) {
      for (var chip of composer.querySelectorAll('[data-testid*="attachment"], [data-testid="file-chip"], img[src^="blob:"]')) {
        var label = (chip.getAttribute('aria-label') || chip.getAttribute('alt') || chip.innerText || '').trim();
        if (visible(chip) && label) attachments.add(label.slice(0, 120));
      }
    }
    if (attachments.size) parts.push('Visible attachments: ' + Array.from(attachments).slice(0, 5).join(', '));
    var ordered = Array.from(turns).sort(function (a, b) {
      return a[0].compareDocumentPosition(b[0]) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;
    });
    var seen = new Set([prompt]);
    var messages = [];
    for (var [element, author] of ordered.slice(-maxTurns)) {
      var content = element.innerText.trim().slice(0, 700);
      if (content && !seen.has(content)) {
        seen.add(content);
        messages.push(author + ': ' + content);
      }
    }
    if (messages.length) parts.push('Available visible messages (may be incomplete):\n' + messages.join('\n\n'));
    if (selected && !seen.has(selected)) parts.push('Selected text: ' + selected.slice(0, 3000));
    return parts.join('\n\n').slice(0, 12000);
  }

  function showToast(message, type) {
    compactStatus(message, [], type === 'error' ? 6500 : 3500);
  }

  // ─── Helpers ────────────────────────────────────────────────────────────────
  function _esc(s) {
    return String(s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
      .replace(/"/g,'&quot;').replace(/\n/g,'<br>');
  }

  function scoreColor(n) {
    return n >= 70 ? '#34A853' : n >= 40 ? '#FBBC05' : '#EA4335';
  }

  function categoryColor(cat) {
    var m = { coding:'#4285F4', debugging:'#EA4335', 'ai-agents':'#9333EA',
      'image-generation':'#F59E0B', 'video-generation':'#EC4899',
      writing:'#10B981', research:'#06B6D4', marketing:'#F97316',
      business:'#8B5CF6', email:'#14B8A6', seo:'#84CC16', general:'#6B7280' };
    return Object.hasOwn(m, cat) ? m[cat] : '#4285F4';
  }

  function scoreRingHTML(score) {
    var r = 22, circ = +(2 * Math.PI * r).toFixed(2);
    var off = +(circ * (1 - score / 100)).toFixed(2);
    var col = scoreColor(score);
    return '<svg width="56" height="56" viewBox="0 0 56 56" style="transform:rotate(-90deg)">' +
      '<circle cx="28" cy="28" r="' + r + '" fill="none" stroke="rgba(255,255,255,0.07)" stroke-width="4.5"/>' +
      '<circle cx="28" cy="28" r="' + r + '" fill="none" stroke="' + col + '" stroke-width="4.5"' +
      ' stroke-dasharray="' + circ + '" stroke-dashoffset="' + off + '"' +
      ' stroke-linecap="round" style="transition:stroke-dashoffset 1.1s cubic-bezier(0.4,0,0.2,1)"/>' +
      '</svg>' +
      '<div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center">' +
      '<span style="font-size:15px;font-weight:800;color:' + col + ';line-height:1">' + score + '</span>' +
      '<span style="font-size:9px;color:rgba(255,255,255,0.35);margin-top:1px">/100</span></div>';
  }

  function wordDiffHTML(orig, enh) {
    var origSet = new Set((orig.match(/\b\w{4,}\b/g) || []).map(function (w) { return w.toLowerCase(); }));
    return (enh || '').split(/\b/).map(function (tok) {
      var clean = tok.toLowerCase().replace(/[^a-z]/g, '');
      if (clean.length >= 4 && !origSet.has(clean)) {
        return '<mark style="background:rgba(52,168,83,0.22);color:#86efac;border-radius:3px;padding:0 2px">' + _esc(tok) + '</mark>';
      }
      return _esc(tok);
    }).join('');
  }

  // ─── Panel CSS ──────────────────────────────────────────────────────────────
  var THEME_CSS =
    '#prompter-ai-panel,#prompter-ai-widget{color-scheme:dark;--pa-surface:#101827;--pa-input:#182336;' +
    '--pa-text:#edf3ff;--pa-muted:#abbad2;--pa-border:#42516a;--pa-accent:#9dc7ff;--pa-error:#ffc0c0;--pa-success:#9be5b1}' +
    '#prompter-ai-panel[data-prompter-theme="light"],#prompter-ai-widget[data-prompter-theme="light"]{' +
    'color-scheme:light;--pa-surface:#f7faff;--pa-input:#edf2fa;--pa-text:#17253c;--pa-muted:#40536e;' +
    '--pa-border:#a6b5ca;--pa-accent:#174d9d;--pa-error:#992426;--pa-success:#176338}';

  var themeMode = 'system';
  var themePreference = window.matchMedia('(prefers-color-scheme: dark)');
  function applyWidgetTheme() {
    var theme = themeMode === 'system' ? (themePreference.matches ? 'dark' : 'light') : themeMode;
    if (_widget) _widget.dataset.prompterTheme = theme;
    if (_panel) _panel.dataset.prompterTheme = theme;
  }
  themePreference.addEventListener('change', applyWidgetTheme);

  function refreshWidgetTheme(response) {
    if (['light', 'dark', 'system'].includes(response.theme)) themeMode = response.theme;
    applyWidgetTheme();
  }

  var PANEL_CSS = THEME_CSS +
    '#prompter-ai-panel{position:fixed;top:0;right:0;bottom:0;width:min(390px, 100vw);z-index:2147483646;' +
    'display:flex;flex-direction:column;' +
    'background:var(--pa-surface);color:var(--pa-text);backdrop-filter:blur(28px);-webkit-backdrop-filter:blur(28px);' +
    'border-left:1px solid var(--pa-border);' +
    'box-shadow:-12px 0 60px rgba(0,0,0,0.7),' +
    '-2px 0 0 rgba(66,133,244,0.08);' +
    'transform:translateX(102%);' +
    'transition:transform 0.38s cubic-bezier(0.34,1.05,0.64,1);' +
    'font-family:Inter,-apple-system,BlinkMacSystemFont,sans-serif;overflow:hidden}' +

    '#prompter-ai-panel.prompter-ai-open{transform:translateX(0)}' +
    '#prompter-ai-panel *{box-sizing:border-box;-webkit-font-smoothing:antialiased}' +

    '#prompter-ai-hdr{display:flex;align-items:center;justify-content:space-between;' +
    'padding:13px 15px;border-bottom:1px solid var(--pa-border);' +
    'background:var(--pa-input);flex-shrink:0}' +

    '#prompter-ai-body{flex:1;overflow-y:auto;padding:14px;display:flex;flex-direction:column;gap:10px}' +
    '#prompter-ai-body::-webkit-scrollbar{width:3px}' +
    '#prompter-ai-body::-webkit-scrollbar-thumb{background:var(--pa-input);border-radius:2px}' +

    '#prompter-ai-footer{padding:11px 14px;border-top:1px solid var(--pa-border);' +
    'flex-shrink:0;background:var(--pa-input)}' +

    '.prompter-ai-card{background:var(--pa-input);border:1px solid var(--pa-border);' +
    'border-radius:12px;padding:11px}' +

    '.prompter-ai-label{font-size:9.5px;font-weight:700;text-transform:uppercase;letter-spacing:0.1em;' +
    'color:var(--pa-muted);margin-bottom:7px}' +

    '.prompter-ai-tag{display:inline-flex;align-items:center;padding:2px 8px;border-radius:20px;' +
    'font-size:11px;font-weight:600;margin:2px 2px}' +

    '.prompter-ai-ibtn{background:var(--pa-input);border:1px solid var(--pa-border);' +
    'color:var(--pa-muted);width:28px;height:28px;border-radius:8px;cursor:pointer;' +
    'display:inline-flex;align-items:center;justify-content:center;font-size:13px;' +
    'transition:all 0.15s;flex-shrink:0}' +
    '.prompter-ai-ibtn:hover{background:var(--pa-input);color:var(--pa-text);border-color:rgba(255,255,255,0.18)}' +
    '.prompter-ai-ibtn.active{background:rgba(66,133,244,0.18);border-color:rgba(66,133,244,0.35);color:var(--pa-accent)}' +

    '.prompter-ai-btn{padding:9px 14px;border-radius:10px;border:none;cursor:pointer;' +
    'font-size:12px;font-weight:600;font-family:inherit;' +
    'display:inline-flex;align-items:center;justify-content:center;gap:5px;' +
    'transition:all 0.15s ease}' +
    '.prompter-ai-btn-primary{background:linear-gradient(135deg,#3b82f6,#7c3aed);color:#fff;flex:1}' +
    '.prompter-ai-btn-primary:hover{filter:brightness(1.12);transform:translateY(-1px);' +
    'box-shadow:0 4px 16px rgba(59,130,246,0.35)}' +
    '.prompter-ai-btn-secondary{background:var(--pa-input);border:1px solid var(--pa-border);' +
    'color:var(--pa-muted)}' +
    '.prompter-ai-btn-secondary:hover{background:var(--pa-input);color:var(--pa-text)}' +
    '.prompter-ai-btn-ghost{background:transparent;border:1px solid var(--pa-border);' +
    'color:var(--pa-muted);font-size:11px;padding:7px 10px}' +
    '.prompter-ai-btn-ghost:hover{background:var(--pa-input);color:var(--pa-muted)}' +

    '#prompter-ai-enhanced-ta{width:100%;min-height:120px;max-height:240px;resize:vertical;' +
    'background:var(--pa-input);border:1.5px solid var(--pa-border);' +
    'border-radius:9px;padding:10px;' +
    'color:var(--pa-text);font-size:12.5px;line-height:1.65;' +
    'font-family:inherit;outline:none}' +
    '#prompter-ai-enhanced-ta:focus{border-color:rgba(59,130,246,0.5);' +
    'box-shadow:0 0 0 3px rgba(59,130,246,0.08)}' +

    '.prompter-ai-diff-view{width:100%;min-height:120px;max-height:240px;overflow-y:auto;' +
    'background:var(--pa-input);border:1.5px solid rgba(59,130,246,0.3);' +
    'border-radius:9px;padding:10px;' +
    'color:var(--pa-text);font-size:12.5px;line-height:1.65;' +
    'font-family:inherit}' +

    '.prompter-ai-imp-row{display:flex;gap:8px;align-items:flex-start;margin-bottom:7px}' +
    '.prompter-ai-imp-icon{width:22px;height:22px;border-radius:6px;flex-shrink:0;' +
    'background:rgba(66,133,244,0.12);display:flex;align-items:center;justify-content:center;font-size:12px}' +

    '@keyframes pfSpin{to{transform:rotate(360deg)}}' +
    '.prompter-ai-spin{animation:pfSpin 0.75s linear infinite;display:inline-block}' +
    '@keyframes pfFadeIn{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}' +
    '.prompter-ai-fade-in{animation:pfFadeIn 0.3s ease both}';

  // ─── Panel DOM ──────────────────────────────────────────────────────────────
  var _panel = null;
  var _enhTA  = null;   // enhanced textarea
  var _diffView = null; // diff overlay div

  function ownedElement(id) {
    return _panel?.querySelector('#' + id) || _widget?.shadowRoot?.querySelector('#' + id);
  }

  var panelStyle;
  function _injectCSS() {
    if (panelStyle?.isConnected) return;
    var s = document.createElement('style');
    s.id = 'prompter-ai-styles';
    s.textContent = PANEL_CSS;
    panelStyle = s;
    (document.head || document.documentElement).appendChild(s);
  }

  function _createPanel() {
    if (_panel?.isConnected) return;
    _panel = null;
    _enhTA = null;
    _diffView = null;

    _injectCSS();

    _panel = document.createElement('div');
    _panel.id = 'prompter-ai-panel';
    applyWidgetTheme();
    _panel.setAttribute('role', 'complementary');
    _panel.setAttribute('aria-label', 'Prompter AI Assistant');
    _panel.inert = true;
    _panel.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && event.isTrusted) {
        _cancelRequest();
        _closePanel();
      }
    });

    _panel.innerHTML =
      // ── Header ────────────────────────────────────────────────────────────
      '<div id="prompter-ai-hdr">' +
        '<div style="display:flex;align-items:center;gap:9px">' +
          '<div style="width:28px;height:28px;border-radius:8px;' +
            'background:linear-gradient(135deg,#4285F4,#9333EA);' +
            'display:flex;align-items:center;justify-content:center;font-size:14px;flex-shrink:0">✨</div>' +
          '<div>' +
            '<div style="color:var(--pa-text);font-size:13px;font-weight:700;line-height:1.1">Prompter AI</div>' +
            '<span id="prompter-ai-plat-badge" style="font-size:10px;font-weight:600;padding:1px 7px;' +
              'border-radius:10px;background:' + PLAT.color + '1a;color:' + PLAT.color + ';' +
              'border:1px solid ' + PLAT.color + '33;display:inline-block">' + PLAT.name + '</span>' +
          '</div>' +
        '</div>' +
        '<div style="display:flex;align-items:center;gap:5px">' +
          '<button class="prompter-ai-ibtn" id="prompter-ai-diff-btn" title="Toggle diff view">⟷</button>' +
          '<button class="prompter-ai-ibtn" id="prompter-ai-minimize-btn" title="Minimize">−</button>' +
          '<button class="prompter-ai-ibtn" id="prompter-ai-close-btn" title="Close panel (keeps result)">×</button>' +
        '</div>' +
      '</div>' +

      // ── Scrollable body ────────────────────────────────────────────────────
      '<div id="prompter-ai-body">' +

        // Idle state
        '<div id="prompter-ai-idle" style="text-align:center;padding:48px 0;color:var(--pa-muted)">' +
          '<div style="font-size:40px;margin-bottom:14px;opacity:0.6">✨</div>' +
          '<div style="font-size:13px;font-weight:600;margin-bottom:6px">Prompter AI Ready</div>' +
          '<div style="font-size:11px;line-height:1.6;opacity:0.7">' +
            'Click the ✨ button or press<br>' +
            '<code style="background:var(--pa-input);padding:2px 7px;border-radius:5px;font-size:10px">Ctrl+Shift+E</code>' +
            '<br><br>Your conversation stays fully visible.' +
          '</div>' +
        '</div>' +

        // Loading state
        '<div id="prompter-ai-loading" style="display:none;text-align:center;padding:48px 0;color:var(--pa-muted)">' +
          '<div class="prompter-ai-spin" style="font-size:30px;margin-bottom:14px">⟳</div>' +
          '<div id="prompter-ai-loading-msg" style="font-size:13px;font-weight:600;margin-bottom:6px">Analyzing prompt...</div>' +
          '<button class="prompter-ai-btn prompter-ai-btn-ghost" id="prompter-ai-cancel-btn">Cancel</button>' +
        '</div>' +
        '<div id="prompter-ai-error" role="alert" style="display:none;padding:24px 0">' +
          '<p id="prompter-ai-error-message" style="color:var(--pa-error);white-space:pre-wrap"></p>' +
          '<button class="prompter-ai-btn prompter-ai-btn-ghost" id="prompter-ai-retry-btn">Try again</button>' +
        '</div>' +

        // Smart Interview questionnaire state (Step-by-step Wizard)
        '<div id="prompter-ai-interview" style="display:none" class="prompter-ai-fade-in">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">' +
            '<span style="font-size:12px;font-weight:700;color:var(--pa-text)">Smart Prompt Interview</span>' +
            '<span id="prompter-ai-wizard-progress" style="font-size:10px;color:var(--pa-muted)">Question 1 of 3</span>' +
          '</div>' +

          // Progress bar
          '<div style="width:100%;height:3px;background:var(--pa-input);border-radius:2px;margin-bottom:12px;overflow:hidden">' +
            '<div id="prompter-ai-wizard-progress-bar" style="width:33%;height:100%;background:linear-gradient(90deg,#4285F4,#9333EA);transition:width 0.3s ease"></div>' +
          '</div>' +

          // Active Question Card
          '<div id="prompter-ai-interview-question-card" style="margin-bottom:12px"></div>' +

          // AI Prompt Builder (Evolving Live)
          '<div class="prompter-ai-card" style="margin-bottom:12px;padding:9px;background:rgba(66,133,244,0.02);border-color:rgba(66,133,244,0.12)">' +
            '<div class="prompter-ai-label" style="margin-bottom:4px;font-size:8.5px">AI Prompt Builder (Evolving Live)</div>' +
            '<div style="font-size:9.5px;color:var(--pa-muted);margin-bottom:2px;text-overflow:ellipsis;overflow:hidden;white-space:nowrap">Original: <span id="prompter-ai-builder-original" style="font-style:italic"></span></div>' +
            '<div style="font-size:9.5px;color:var(--pa-accent);margin-bottom:4px;text-overflow:ellipsis;overflow:hidden;white-space:nowrap">Answers: <span id="prompter-ai-builder-answers">None</span></div>' +
            '<div style="font-size:9.5px;color:var(--pa-muted);margin-bottom:2px">Evolving Prompt Draft:</div>' +
            '<textarea id="prompter-ai-builder-draft" readonly style="width:100%;min-height:54px;max-height:80px;font-size:10px;font-family:monospace;background:rgba(0,0,0,0.25);border:1px solid var(--pa-border);border-radius:6px;color:var(--pa-muted);padding:4px 6px;resize:none;outline:none"></textarea>' +
          '</div>' +

          '<div style="display:flex;gap:6px">' +
            '<button class="prompter-ai-btn prompter-ai-btn-secondary" id="prompter-ai-wizard-prev" style="flex:1;font-size:11px;padding:7px 10px">Back</button>' +
            '<button class="prompter-ai-btn prompter-ai-btn-primary" id="prompter-ai-interview-submit" style="flex:2;font-size:11px;padding:7px 10px">✨ Enhance with Context</button>' +
          '</div>' +
          '<button class="prompter-ai-btn prompter-ai-btn-ghost" id="prompter-ai-interview-skip" style="width:100%;margin-top:6px;font-size:10.5px;padding:5px 8px">Skip & Enhance Directly</button>' +
        '</div>' +

        // Result state
        '<div id="prompter-ai-result" style="display:none" class="prompter-ai-fade-in">' +
          '<div id="prompter-ai-engine-label" role="status" style="font-size:11px;color:var(--pa-accent);margin-bottom:10px"></div>' +

          // Score + Intent
          '<div style="display:flex;gap:12px;align-items:center;margin-bottom:2px">' +
            '<div style="position:relative;width:56px;height:56px;flex-shrink:0" id="prompter-ai-score-ring"></div>' +
            '<div style="flex:1;min-width:0">' +
              '<div id="prompter-ai-intent-tag" style="margin-bottom:4px"></div>' +
              '<div id="prompter-ai-confidence" style="font-size:10px;color:var(--pa-muted);margin-bottom:4px"></div>' +
              '<div id="prompter-ai-explanation" style="font-size:11px;color:var(--pa-muted);line-height:1.5"></div>' +
            '</div>' +
          '</div>' +

          // Missing context
          '<div id="prompter-ai-missing-card" class="prompter-ai-card" style="display:none">' +
            '<div class="prompter-ai-label">⚠ Missing Context</div>' +
            '<div id="prompter-ai-missing-tags"></div>' +
          '</div>' +

          // Improvements accordion
          '<div id="prompter-ai-impr-card" class="prompter-ai-card" style="display:none">' +
            '<div class="prompter-ai-label" id="prompter-ai-impr-toggle" style="cursor:pointer;user-select:none">' +
              '▸ Improvements Applied — <span id="prompter-ai-impr-count">0</span>' +
            '</div>' +
            '<div id="prompter-ai-impr-list" style="display:none;margin-top:6px"></div>' +
          '</div>' +

          // Learning Mode: Why this prompt became better
          '<div id="prompter-ai-why-better-card" class="prompter-ai-card" style="display:none;background:rgba(52,168,83,0.02);border-color:rgba(52,168,83,0.12)">' +
            '<div class="prompter-ai-label" style="color:var(--pa-success);margin-bottom:6px">Why this prompt became better</div>' +
            '<div id="prompter-ai-why-better-list" style="font-size:11px;color:var(--pa-muted);line-height:1.5;display:flex;flex-direction:column;gap:4px"></div>' +
          '</div>' +

          // v2.2 Contextual Intelligence: Assumptions Used
          '<div id="prompter-ai-assumptions-card" class="prompter-ai-card" style="display:none;background:rgba(66,133,244,0.02);border-color:rgba(66,133,244,0.12)">' +
            '<div class="prompter-ai-label" style="color:var(--pa-accent);margin-bottom:6px">✓ Assumptions Used (No Interruption)</div>' +
            '<div id="prompter-ai-assumptions-list" style="font-size:10.5px;color:var(--pa-muted);line-height:1.5;display:flex;flex-direction:column;gap:4px"></div>' +
          '</div>' +

          // Enhanced prompt
          '<div class="prompter-ai-card">' +
            '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px">' +
              '<div class="prompter-ai-label" style="margin:0">Enhanced Prompt</div>' +
              '<div style="display:flex;gap:4px">' +
                '<button class="prompter-ai-ibtn" id="prompter-ai-copy-btn" title="Copy enhanced prompt">📋</button>' +
                '<button class="prompter-ai-ibtn" id="prompter-ai-fav-btn" title="Favorite">☆</button>' +
              '</div>' +
            '</div>' +
            '<textarea id="prompter-ai-enhanced-ta" spellcheck="false" placeholder="Enhanced prompt appears here…"></textarea>' +
          '</div>' +

        '</div>' + // end #prompter-ai-result
      '</div>' +  // end #prompter-ai-body

      // ── Footer actions ─────────────────────────────────────────────────────
      '<div id="prompter-ai-footer">' +
        '<div style="display:flex;gap:6px;margin-bottom:6px">' +
          '<button class="prompter-ai-btn prompter-ai-btn-primary" id="prompter-ai-replace-btn">⬆ Replace Prompt</button>' +
          '<button class="prompter-ai-btn prompter-ai-btn-ghost" id="prompter-ai-undo-btn" disabled>Undo</button>' +
          '<button class="prompter-ai-btn prompter-ai-btn-secondary" id="prompter-ai-again-btn" title="Improve again">🔄</button>' +
        '</div>' +
        '<div style="display:flex;gap:6px">' +
          '<button class="prompter-ai-btn prompter-ai-btn-ghost" style="flex:1" id="prompter-ai-save-btn">💾 Save</button>' +
          '<button class="prompter-ai-btn prompter-ai-btn-ghost" style="flex:1" id="prompter-ai-export-btn">⬇ Export</button>' +
        '</div>' +
        '<div style="margin-top:8px;text-align:center;font-size:10px;color:var(--pa-muted)">' +
          'Ctrl+Shift+E · Right-click for more options' +
        '</div>' +
      '</div>';

    document.body.appendChild(_panel);
    _setView('idle');

    _enhTA = ownedElement('prompter-ai-enhanced-ta');

    // ── Wire events ──────────────────────────────────────────────────────────
    ownedElement('prompter-ai-close-btn').addEventListener('click', function () {
      _cancelRequest();
      _closePanel();
    });
    ownedElement('prompter-ai-cancel-btn').addEventListener('click', _cancelRequest);
    ownedElement('prompter-ai-undo-btn').addEventListener('click', _undoReplacement);
    ownedElement('prompter-ai-retry-btn').addEventListener('click', function (event) {
      if (event.isTrusted && _retry) _enhance(_retry.action, _retry.textOverride);
    });
    ownedElement('prompter-ai-minimize-btn').addEventListener('click', _closePanel);
    ownedElement('prompter-ai-diff-btn').addEventListener('click', _toggleDiff);
    ownedElement('prompter-ai-copy-btn').addEventListener('click', _copyEnhanced);
    ownedElement('prompter-ai-fav-btn').addEventListener('click', _toggleFav);
    ownedElement('prompter-ai-replace-btn').addEventListener('click', _replacePrompt);
    ownedElement('prompter-ai-again-btn').addEventListener('click', _improveAgain);
    ownedElement('prompter-ai-save-btn').addEventListener('click', _saveHistory);
    ownedElement('prompter-ai-export-btn').addEventListener('click', _exportJSON);

    var imprToggle = ownedElement('prompter-ai-impr-toggle');
    if (imprToggle) {
      imprToggle.addEventListener('click', function () {
        var list = ownedElement('prompter-ai-impr-list');
        if (!list) return;
        var open = list.style.display !== 'none';
        list.style.display = open ? 'none' : 'block';
        var cnt = S.lastResult && S.lastResult.improvements ? S.lastResult.improvements.length : 0;
        imprToggle.innerHTML = (open ? '▸' : '▾') + ' Improvements Applied — <span id="prompter-ai-impr-count">' + cnt + '</span>';
      });
    }

    // Restore last result if available
    if (S.lastResult) _showResult(S.lastResult);
  }

  function _openPanel() {
    if (!_panel) _createPanel();
    if (!S.panelOpen) send({ type: 'GET_WIDGET_SETTINGS' }).then(refreshWidgetTheme).catch(function () {});
    S.panelOpen = true;
    _widget?.classList.add('prompter-ai-panel-open');
    _panel.inert = false;
    requestAnimationFrame(function () {
      if (S.panelOpen) _panel?.classList.add('prompter-ai-open');
    });
  }

  function _closePanel() {
    if (_panel) {
      if (_panel.contains(document.activeElement)) ownedElement('prompter-ai-main-widget-btn')?.focus();
      _panel.classList.remove('prompter-ai-open');
      _panel.inert = true;
    }
    _widget?.classList.remove('prompter-ai-panel-open');
    S.panelOpen = false;
  }

  // ── Panel state views ──────────────────────────────────────────────────────
  function _setView(which) {
    var views = { idle: '#prompter-ai-idle', loading: '#prompter-ai-loading', result: '#prompter-ai-result', interview: '#prompter-ai-interview', error: '#prompter-ai-error' };
    ownedElement('prompter-ai-footer').style.display = which === 'result' ? '' : 'none';
    Object.keys(views).forEach(function (k) {
      var el = ownedElement(views[k].slice(1));
      if (el) el.style.display = k === which ? 'block' : 'none';
    });
  }

  function _showLoading(msg) {
    if (!_panel) _createPanel();
    _setView('loading');
    var m = ownedElement('prompter-ai-loading-msg');
    if (m && msg) m.textContent = msg;
    _openPanel();
    ownedElement('prompter-ai-cancel-btn').focus();
  }

  function _showResult(result) {
    if (!_panel) _createPanel();
    _setView('result');
    var engineLabel = { chrome: 'Chrome on-device AI', cloud: 'Cloud provider', rules: 'Local rule-based' };
    ownedElement('prompter-ai-engine-label').textContent =
      [engineLabel[result.engine] || '', result.engineNotice, S.contextLabel].filter(Boolean).join(' · ');
    ownedElement('prompter-ai-undo-btn').disabled = !S.undo;

    var ring = ownedElement('prompter-ai-score-ring');
    if (ring && result.qualityScore !== undefined) ring.innerHTML = scoreRingHTML(Math.min(100, Math.max(0, Number(result.qualityScore) || 0)));

    var intentEl = ownedElement('prompter-ai-intent-tag');
    if (intentEl && result.intent) {
      var col = categoryColor(result.intent.category);
      intentEl.innerHTML = '<span class="prompter-ai-tag" style="background:' + col + '1a;color:' + col +
        ';border:1px solid ' + col + '33">' + _esc(result.intent.label || result.intent.category) + '</span>';
    }

    var confEl = ownedElement('prompter-ai-confidence');
    if (confEl && result.intent) confEl.textContent = 'Confidence: ' + result.intent.confidence + '%';

    var expEl = ownedElement('prompter-ai-explanation');
    if (expEl && result.explanation) expEl.textContent = result.explanation;

    var missingCard = ownedElement('prompter-ai-missing-card');
    var missingTags = ownedElement('prompter-ai-missing-tags');
    if (missingCard && missingTags) {
      if (result.missingContext && result.missingContext.length) {
        missingCard.style.display = 'block';
        missingTags.innerHTML = result.missingContext.map(function (m) {
          return '<span class="prompter-ai-tag" style="background:rgba(251,188,5,0.1);color:var(--pa-text);' +
            'border:1px solid rgba(251,188,5,0.2)">' + _esc(m) + '</span>';
        }).join('');
      } else {
        missingCard.style.display = 'none';
      }
    }

    var imprCard = ownedElement('prompter-ai-impr-card');
    var imprList = ownedElement('prompter-ai-impr-list');
    var imprCount = ownedElement('prompter-ai-impr-count');
    if (imprCard && result.improvements && result.improvements.length) {
      imprCard.style.display = 'block';
      if (imprCount) imprCount.textContent = result.improvements.length;
      if (imprList) {
        imprList.innerHTML = result.improvements.map(function (imp) {
          return '<div class="prompter-ai-imp-row">' +
            '<div class="prompter-ai-imp-icon">' + (imp.icon || '✓') + '</div>' +
            '<div><div style="color:var(--pa-text);font-size:11.5px;font-weight:600;margin-bottom:2px">' +
            _esc(imp.type) + '</div>' +
            '<div style="color:var(--pa-muted);font-size:11px;line-height:1.4">' +
            _esc(imp.description) + '</div></div></div>';
        }).join('');
      }
    } else if (imprCard) {
      imprCard.style.display = 'none';
    }

    var whyBetterCard = ownedElement('prompter-ai-why-better-card');
    var whyBetterList = ownedElement('prompter-ai-why-better-list');
    if (whyBetterCard && whyBetterList) {
      if (result.whyBetter && result.whyBetter.length) {
        whyBetterCard.style.display = 'block';
        whyBetterList.innerHTML = result.whyBetter.map(function (item) {
          return '<div style="display:flex;gap:6px;align-items:start">' +
            '<span style="color:#4ade80;font-weight:bold">✓</span>' +
            '<span>' + _esc(item.replace(/^[✓✓]\s*/, '')) + '</span>' +
            '</div>';
        }).join('');
      } else {
        whyBetterCard.style.display = 'none';
      }
    }

    var asmCard = ownedElement('prompter-ai-assumptions-card');
    var asmList = ownedElement('prompter-ai-assumptions-list');
    if (asmCard && asmList) {
      if (result.assumptions && result.assumptions.length) {
        asmCard.style.display = 'block';
        asmList.innerHTML = result.assumptions.map(function (item) {
          return '<div style="display:flex;gap:6px;align-items:start">' +
            '<span style="color:var(--pa-accent);font-weight:bold">✓</span>' +
            '<span>' + _esc(item.replace(/^[✓✓]\s*/, '')) + '</span>' +
            '</div>';
        }).join('');
      } else {
        asmCard.style.display = 'none';
      }
    }

    if (_enhTA) {
      _enhTA.value = result.enhancedPrompt || '';
      if (_diffView && _diffView.parentNode) { _diffView.remove(); _diffView = null; }
      _enhTA.style.display = '';
      var diffBtn = ownedElement('prompter-ai-diff-btn');
      if (diffBtn) diffBtn.classList.remove('active');
      S.showingDiff = false;
    }

    var favBtn = ownedElement('prompter-ai-fav-btn');
    if (favBtn) favBtn.textContent = S.isFavorite ? '★' : '☆';

    _openPanel();
  }

  function _showError(msg) {
    if (!_panel) _createPanel();
    _setView('error');
    ownedElement('prompter-ai-error-message').textContent = msg;
    _openPanel();
  }

  // ─── Toggle Diff View ────────────────────────────────────────────────────────
  function _toggleDiff() {
    if (!S.lastResult || !S.lastOriginal) return;
    S.showingDiff = !S.showingDiff;
    var diffBtn = ownedElement('prompter-ai-diff-btn');
    if (diffBtn) diffBtn.classList.toggle('active', S.showingDiff);

    if (S.showingDiff) {
      _enhTA.style.display = 'none';
      if (!_diffView) {
        _diffView = document.createElement('div');
        _diffView.className = 'prompter-ai-diff-view';
        _enhTA.parentNode.insertBefore(_diffView, _enhTA.nextSibling);
      }
      _diffView.innerHTML = wordDiffHTML(S.lastOriginal, S.lastResult.enhancedPrompt || '');
    } else {
      if (_diffView && _diffView.parentNode) { _diffView.remove(); _diffView = null; }
      _enhTA.style.display = '';
    }
  }

  // ─── Panel Actions ───────────────────────────────────────────────────────────
  function currentTarget(source) {
    var input = source?.input;
    return source?.url === location.href && input?.isConnected && visible(input) &&
      !input.disabled && !input.readOnly && readDraft(input) === source.draft &&
      (editorRevisions.get(input) || 0) === source.revision ? input : null;
  }

  function insertDraft(input, text, previous, exact) {
    try {
      if (setPromptText(input, text, exact)) return true;
      if (input.isConnected && readDraft(input) !== previous) setPromptText(input, previous);
    } catch {
      if (input.isConnected && readDraft(input) !== previous) {
        try { setPromptText(input, previous); } catch { /* the host editor rejected the write */ }
      }
    }
    return false;
  }

  function rememberUndo(input, draft) {
    S.undo = { input: input, draft: draft, inserted: readDraft(input), url: location.href,
      revision: editorRevisions.get(input) || 0 };
    var undoButton = ownedElement('prompter-ai-undo-btn');
    if (undoButton) undoButton.disabled = false;
  }

  function _replacePrompt(event) {
    if (!event.isTrusted || !S.target || S.target.url !== location.href) return;
    var text = _enhTA?.value.trim();
    if (!text) return showToast('No enhanced prompt to insert', 'error');
    var input = currentTarget(S.target);
    if (!input) {
      showToast('The draft changed. Copy the result or enhance the current draft again.', 'error');
      return;
    }
    var previous = readDraft(input);
    if (!insertDraft(input, text, previous)) {
      showToast('Direct insert is unavailable. Use Copy to keep the result.', 'error');
      return;
    }
    rememberUndo(input, previous);
    showToast('Prompt replaced', 'success');
    send({ type: 'RECORD_ANALYTICS', platform: PLAT.name, improved: true, action: S.action,
      provider: S.lastResult.engine, category: S.lastResult.intent.category,
      qualityScore: S.lastResult.qualityScore }).catch(function () {});
  }

  function _undoReplacement(event) {
    if (!event.isTrusted || !S.undo) return;
    var undo = S.undo;
    if (!currentTarget({ ...undo, draft: undo.inserted })) {
      compactStatus('Draft changed after replacement.', [], 5000);
      return;
    }
    if (insertDraft(undo.input, undo.draft, undo.inserted, true)) {
      S.undo = null;
      var undoButton = ownedElement('prompter-ai-undo-btn');
      if (undoButton) undoButton.disabled = true;
      compactStatus('Original draft restored', [], 3500);
    }
  }

  function _copyEnhanced(event) {
    if (!event.isTrusted) return;
    var text = _enhTA ? _enhTA.value.trim() : '';
    if (!text) return;
    navigator.clipboard.writeText(text).then(function () {
      var btn = ownedElement('prompter-ai-copy-btn');
      if (btn) { btn.textContent = '✅'; setTimeout(function () { btn.textContent = '📋'; }, 1600); }
    }).catch(function () { showToast('Clipboard access denied', 'error'); });
  }

  async function _toggleFav(event) {
    if (!event.isTrusted || !S.lastResult) return;
    var favorite = !S.isFavorite;
    if (!await _doSaveHistory(favorite)) return;
    S.isFavorite = favorite;
    var btn = ownedElement('prompter-ai-fav-btn');
    if (btn) btn.textContent = favorite ? '★' : '☆';
    showToast(favorite ? 'Saved to favorites ★' : 'Removed from favorites', 'info');
  }

  function _improveAgain(event) {
    if (!event.isTrusted) return;
    var text = _enhTA?.value.trim() || S.lastOriginal;
    if (!text) return showToast('No prompt to improve', 'error');
    _enhance('enhance', text);
  }

  async function _saveHistory(event) {
    if (!event.isTrusted || !S.lastResult) return;
    if (await _doSaveHistory(S.isFavorite)) showToast('Saved to local history', 'success');
  }

  async function _doSaveHistory(favorite, quiet) {
    if (!S.lastResult) return false;
    try {
      await send({
        type: 'SAVE_HISTORY', id: S.historyId, result: S.lastResult,
        original: S.lastOriginal, enhanced: _enhTA?.value.trim() || S.lastResult.enhancedPrompt,
        action: S.action, platform: PLAT.name, favorite: !!favorite,
      });
      return true;
    } catch (error) {
      if (!quiet) showToast(error.message, 'error');
      return false;
    }
  }

  function _exportJSON(event) {
    if (!event.isTrusted) return;
    if (!S.lastResult) { showToast('No result to export yet', 'error'); return; }
    var data = {
      original: S.lastOriginal,
      enhanced: S.lastResult.enhancedPrompt,
      score: S.lastResult.qualityScore,
      intent: S.lastResult.intent,
      improvements: S.lastResult.improvements,
      missingContext: S.lastResult.missingContext,
      explanation: S.lastResult.explanation,
      platform: PLAT.name,
      timestamp: new Date().toISOString(),
    };
    try {
      var blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url; a.download = 'prompter-' + Date.now() + '.json';
      document.body.appendChild(a); a.click();
      setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 1000);
    } catch (e) { showToast('Export failed', 'error'); }
  }

  // ─── Smart Interview State & Rendering (Claude-Style Wizard) ─────────────────
  var _selectedAnswers = {};
  var _rememberChoices = {};
  var _useDefaults = {};

  function _showInterview(questions, prompt, action, category, source, initialResult) {
    if (!_panel) _createPanel();
    _setView('interview');
    _openPanel();

    var progressText = ownedElement('prompter-ai-wizard-progress');
    var progressBar = ownedElement('prompter-ai-wizard-progress-bar');
    var questionCard = ownedElement('prompter-ai-interview-question-card');

    var builderOriginal = ownedElement('prompter-ai-builder-original');
    var builderAnswers = ownedElement('prompter-ai-builder-answers');
    var builderDraft = ownedElement('prompter-ai-builder-draft');

    var prevBtn = ownedElement('prompter-ai-wizard-prev');
    var submitBtn = ownedElement('prompter-ai-interview-submit');
    var skipBtn = ownedElement('prompter-ai-interview-skip');

    var currentStepIndex = 0;
    _selectedAnswers = {};
    _rememberChoices = {};
    _useDefaults = {};

    if (builderOriginal) {
      builderOriginal.textContent = prompt.length > 45 ? prompt.slice(0, 45) + '...' : prompt;
    }

    function updatePromptBuilder() {
      var ansParts = [];
      Object.keys(_selectedAnswers).forEach(function (k) {
        if (_selectedAnswers[k] && _selectedAnswers[k] !== 'Skipped') {
          ansParts.push(k + ': ' + _selectedAnswers[k]);
        }
      });
      if (builderAnswers) {
        builderAnswers.textContent = ansParts.length > 0 ? ansParts.join(', ') : 'None';
      }

      var draft = prompt;
      var contextLines = [];
      Object.keys(_selectedAnswers).forEach(function (k) {
        if (_selectedAnswers[k] && _selectedAnswers[k] !== 'Skipped') {
          contextLines.push('- ' + k + ': ' + _selectedAnswers[k]);
        }
      });
      if (contextLines.length > 0) {
        draft += '\n\n=== ADDITIONAL USER PREFERENCES ===\n' + contextLines.join('\n');
      }
      if (builderDraft) {
        builderDraft.value = draft;
      }
    }

    // Load saved preferences to prepopulate or auto-apply
    function applyPrefs(res) {
      if (source.url !== location.href || S.source !== source) return;
      var savedPrefs = source.useMemory ? res?.prefs || {} : {};

      // Pre-fill answers with saved preferences
      questions.forEach(function (q) {
        if (savedPrefs[q.id]) {
          _selectedAnswers[q.id] = savedPrefs[q.id];
          _rememberChoices[q.id] = true; // Auto-enable check since it came from memory
        }
      });

      updatePromptBuilder();

      // Auto-bypass questions that have defaults saved if they are already answered
      var firstUnanswered = -1;
      for (var i = 0; i < questions.length; i++) {
        if (!_selectedAnswers[questions[i].id]) {
          firstUnanswered = i;
          break;
        }
      }

      renderStep(Math.max(0, firstUnanswered));
    }
    if (source.useMemory) send({ type: 'GET_INTERVIEW_PREFS', category: category }).then(applyPrefs, function () { applyPrefs(); });
    else applyPrefs();

    function renderStep(stepIndex) {
      currentStepIndex = stepIndex;
      var totalSteps = questions.length;

      if (progressText) {
        progressText.textContent = 'Question ' + (stepIndex + 1) + ' of ' + totalSteps;
      }
      if (progressBar) {
        progressBar.style.width = ((stepIndex + 1) / totalSteps * 100) + '%';
      }
      if (prevBtn) {
        prevBtn.style.display = stepIndex === 0 ? 'none' : 'block';
      }

      var q = questions[stepIndex];
      questionCard.innerHTML = '';

      var cardInner = document.createElement('div');
      cardInner.className = 'prompter-ai-card';
      cardInner.style.padding = '10px';
      cardInner.style.marginBottom = '6px';

      var qTitle = document.createElement('div');
      qTitle.className = 'prompter-ai-label';
      qTitle.style.marginBottom = '6px';
      qTitle.textContent = q.question;
      cardInner.appendChild(qTitle);

      var pillsContainer = document.createElement('div');
      pillsContainer.style.display = 'flex';
      pillsContainer.style.flexWrap = 'wrap';
      pillsContainer.style.gap = '5px';
      pillsContainer.style.marginBottom = '8px';

      var otherContainer = document.createElement('div');
      otherContainer.style.marginTop = '6px';
      otherContainer.style.display = 'none';

      var otherInput = document.createElement('input');
      otherInput.type = 'text';
      otherInput.placeholder = 'Type custom value...';
      otherInput.style.cssText = 'padding:6px 10px;border-radius:8px;border:1px solid var(--pa-border);background:var(--pa-input);color:var(--pa-text);font-size:11px;width:100%;outline:none';
      otherContainer.appendChild(otherInput);

      var selectedVal = _selectedAnswers[q.id] || '';

      // Render standard option pills
      q.options.forEach(function (opt) {
        var pill = document.createElement('span');
        pill.textContent = opt;
        pill.style.cssText = 'font-size:10.5px;padding:5px 9px;border-radius:10px;border:1px solid var(--pa-border);cursor:pointer;transition:all 0.15s;background:var(--pa-input);color:var(--pa-muted)';

        if (selectedVal === opt) {
          pill.style.background = 'rgba(66, 133, 244, 0.15)';
          pill.style.color = 'var(--pa-accent)';
          pill.style.borderColor = 'rgba(66, 133, 244, 0.4)';
        }

        pill.addEventListener('click', function () {
          _selectedAnswers[q.id] = opt;
          otherContainer.style.display = 'none';
          updatePillSelection(opt);
          updatePromptBuilder();
          savePrefsIfChecked(q.id, opt);

          // Auto-advance if not the last question
          if (stepIndex < totalSteps - 1) {
            setTimeout(function () {
              renderStep(stepIndex + 1);
            }, 250);
          }
        });

        pillsContainer.appendChild(pill);
      });

      // Render "Other..." pill
      var otherPill = document.createElement('span');
      otherPill.textContent = 'Other...';
      otherPill.style.cssText = 'font-size:10.5px;padding:5px 9px;border-radius:10px;border:1px solid var(--pa-border);cursor:pointer;transition:all 0.15s;background:var(--pa-input);color:var(--pa-muted)';

      var isCustomValue = selectedVal && !q.options.includes(selectedVal) && selectedVal !== 'Skipped';
      if (isCustomValue) {
        otherPill.style.background = 'rgba(66, 133, 244, 0.15)';
        otherPill.style.color = 'var(--pa-accent)';
        otherPill.style.borderColor = 'rgba(66, 133, 244, 0.4)';
        otherContainer.style.display = 'block';
        otherInput.value = selectedVal;
      }

      otherPill.addEventListener('click', function () {
        updatePillSelection('Other...');
        otherContainer.style.display = 'block';
        otherInput.focus();
      });
      pillsContainer.appendChild(otherPill);

      // Render "Skip" pill
      var skipPill = document.createElement('span');
      skipPill.textContent = 'Skip';
      skipPill.style.cssText = 'font-size:10.5px;padding:5px 9px;border-radius:10px;border:1px solid var(--pa-border);cursor:pointer;transition:all 0.15s;background:var(--pa-input);color:var(--pa-muted)';

      if (selectedVal === 'Skipped') {
        skipPill.style.background = 'rgba(255,255,255,0.08)';
        skipPill.style.color = 'var(--pa-text)';
      }

      skipPill.addEventListener('click', function () {
        _selectedAnswers[q.id] = 'Skipped';
        otherContainer.style.display = 'none';
        updatePillSelection('Skip');
        updatePromptBuilder();

        // Auto-advance
        if (stepIndex < totalSteps - 1) {
          setTimeout(function () {
            renderStep(stepIndex + 1);
          }, 250);
        }
      });
      pillsContainer.appendChild(skipPill);

      otherInput.addEventListener('input', function () {
        _selectedAnswers[q.id] = otherInput.value;
        updatePromptBuilder();
        savePrefsIfChecked(q.id, otherInput.value);
      });

      cardInner.appendChild(pillsContainer);
      cardInner.appendChild(otherContainer);

      // Memory settings (Remember choice & Use as default)
      var memoryContainer = document.createElement('div');
      memoryContainer.style.cssText = 'display:flex;gap:12px;align-items:center;margin-top:10px;border-top:1px solid var(--pa-border);padding-top:8px';

      var rememberLabel = document.createElement('label');
      rememberLabel.style.cssText = 'display:flex;align-items:center;gap:4px;cursor:pointer;font-size:10px;color:var(--pa-muted)';
      var rememberCb = document.createElement('input');
      rememberCb.type = 'checkbox';
      rememberCb.style.cssText = 'width:11px;height:11px;margin:0';
      rememberCb.checked = !!_rememberChoices[q.id];
      rememberCb.addEventListener('change', function () {
        _rememberChoices[q.id] = rememberCb.checked;
        if (rememberCb.checked && _selectedAnswers[q.id]) {
          savePrefsIfChecked(q.id, _selectedAnswers[q.id]);
        }
      });
      rememberLabel.appendChild(rememberCb);
      rememberLabel.appendChild(document.createTextNode('Remember choice'));

      var defaultLabel = document.createElement('label');
      defaultLabel.style.cssText = 'display:flex;align-items:center;gap:4px;cursor:pointer;font-size:10px;color:var(--pa-muted)';
      var defaultCb = document.createElement('input');
      defaultCb.type = 'checkbox';
      defaultCb.style.cssText = 'width:11px;height:11px;margin:0';
      defaultCb.checked = !!_useDefaults[q.id];
      defaultCb.addEventListener('change', function () {
        _useDefaults[q.id] = defaultCb.checked;
        if (defaultCb.checked && _selectedAnswers[q.id]) {
          savePrefsIfChecked(q.id, _selectedAnswers[q.id]);
        }
      });
      defaultLabel.appendChild(defaultCb);
      defaultLabel.appendChild(document.createTextNode('Use as default'));

      memoryContainer.appendChild(rememberLabel);
      memoryContainer.appendChild(defaultLabel);
      cardInner.appendChild(memoryContainer);

      questionCard.appendChild(cardInner);

      function updatePillSelection(targetPillText) {
        Array.from(pillsContainer.children).forEach(function (sib) {
          var active = sib.textContent === targetPillText;
          sib.style.background = active ? 'rgba(66, 133, 244, 0.15)' : 'rgba(255,255,255,0.02)';
          sib.style.color = active ? 'var(--pa-accent)' : 'var(--pa-muted)';
          sib.style.borderColor = active ? 'rgba(66, 133, 244, 0.4)' : 'rgba(255,255,255,0.08)';
        });
      }

      function savePrefsIfChecked(qid, val) {
        if ((_rememberChoices[qid] || _useDefaults[qid]) && val !== 'Skipped') {
          send({
            type: 'SAVE_INTERVIEW_PREFS',
            category: category,
            answers: { [qid]: val }
          }).catch(function () {});
        }
      }
    }

    // Wire navigation actions
    var newPrev = prevBtn.cloneNode(true);
    prevBtn.parentNode.replaceChild(newPrev, prevBtn);
    prevBtn = newPrev;
    prevBtn.addEventListener('click', function () {
      if (currentStepIndex > 0) {
        renderStep(currentStepIndex - 1);
      }
    });

    var newSubmit = submitBtn.cloneNode(true);
    submitBtn.parentNode.replaceChild(newSubmit, submitBtn);
    submitBtn = newSubmit;
    submitBtn.addEventListener('click', function (event) {
      if (!event.isTrusted || source.url !== location.href || S.source !== source) return;
      var contextParts = [];
      Object.keys(_selectedAnswers).forEach(function (key) {
        if (_selectedAnswers[key] && _selectedAnswers[key] !== 'Skipped') {
          var question = questions.find(function (q) { return q.id === key; });
          if (question) contextParts.push(question.question + ' ' + _selectedAnswers[key]);
        }
      });
      var contextAnnotation = '';
      if (contextParts.length > 0) {
        contextAnnotation = '\n\n=== ADDITIONAL USER PREFERENCES ===\n- ' + contextParts.join('\n- ');
      }

      if (contextAnnotation) _doEnhance(source, contextAnnotation, true, true);
      else _presentResult(source, initialResult, false);
    });

    var newSkip = skipBtn.cloneNode(true);
    skipBtn.parentNode.replaceChild(newSkip, skipBtn);
    skipBtn = newSkip;
    skipBtn.addEventListener('click', function (event) {
      if (event.isTrusted && S.source === source && source.url === location.href) _presentResult(source, initialResult, false);
    });
  }


  // ─── Core Enhancement Logic ──────────────────────────────────────────────────
  var _pending = null;
  var _retry = null;

  async function send(message) {
    var response = await chrome.runtime.sendMessage(message);
    if (!response?.success) throw new Error(response?.error || 'Prompter AI is unavailable. Reload this page and try again.');
    return response;
  }

  function _cancelRequest() {
    if (_pending) {
      var requestId = _pending.id;
      _pending = null;
      if (requestId) send({ type: 'CANCEL_ENHANCEMENT', requestId: requestId }).catch(function () {});
    }
    S.source = null;
    _updateWidgetState('idle');
    if (_panel?.isConnected) _setView(S.lastResult ? 'result' : 'idle');
  }

  function cancelQuick() {
    _cancelRequest();
    compactStatus('Enhancement canceled', [], 3500);
  }

  function retryQuick(error) {
    var retry = _retry;
    compactStatus(error, retry ? [['Retry', () => _enhance(retry.action, retry.textOverride)]] : [], 8000);
  }

  function clarifyQuick(source, result) {
    var details = compactStatus('One detail can improve this prompt.', [
      ['Skip', () => _presentResult(source, result, false)],
      ['Enhance anyway', () => _doEnhance(source, '', false, true)],
      ['Cancel', cancelQuick],
    ]);
    if (!details) return;
    var answers = [];
    for (var question of result.interviewQuestions.slice(0, 3)) {
      if (typeof question.question !== 'string' || !Array.isArray(question.options)) continue;
      var field = document.createElement('fieldset');
      var summary = document.createElement('legend');
      summary.textContent = question.question;
      field.append(summary);
      var answer = document.createElement('input');
      answer.type = 'text';
      answer.maxLength = 1000;
      answer.placeholder = 'Custom answer';
      answer.setAttribute('aria-label', 'Custom answer');
      answers.push({ question: question.question, answer: answer });
      for (var option of question.options.slice(0, 4)) {
        if (typeof option !== 'string') continue;
        var button = quickButton(option, ((value, input) => () => { input.value = value; })(option, answer));
        field.append(button);
      }
      field.append(answer);
      details.append(field);
    }
    details.append(quickButton('Enhance with answers', () => {
      var preferences = answers.filter(({ answer }) => answer.value.trim())
        .map(({ question, answer }) => question + ' ' + answer.value.trim()).join('\n');
      _doEnhance(source, preferences ? '\n\n' + preferences : '', !!preferences, true);
    }));
  }

  function collectContext(source, selection) {
    source.context = '';
    if (source.contextMode === 'manual') {
      var details = compactStatus('Add context for this enhancement.', [
        ['Continue', () => {
          source.context = field.value.trim();
          if (source.context) source.contextLabel = 'Manual context';
          _doEnhance(source, '', false, false);
        }],
        ['Cancel', cancelQuick],
      ]);
      if (!details) { _cancelRequest(); return; }
      var field = document.createElement('textarea');
      field.maxLength = 12000;
      field.value = selection === source.prompt ? '' : selection;
      field.setAttribute('aria-label', 'Manual context');
      details.append(field);
      return;
    }
    if (source.contextMode !== 'prompt_only') {
      source.context = getConversationContext(source.contextMode, source.prompt, selection);
      if (source.context) source.contextLabel = 'Visible chat context (may be partial)';
    }
    _doEnhance(source, '', false, false);
  }

  async function _enhance(action, textOverride) {
    if (_pending || !isSupportedPage()) return;
    var input = findInput();
    var draft = readDraft(input);
    var selection = window.getSelection()?.toString().trim() || '';
    var prompt = (textOverride || draft || selection).trim();
    if (!prompt) {
      compactStatus('No prompt found. Type a draft first.', [], 5000);
      return;
    }
    if (prompt.length > 19000) {
      compactStatus('Shorten the prompt to 19,000 characters or less.', [], 6000);
      return;
    }
    var source = { url: location.href, input: input, draft: draft, prompt: prompt, action: action || 'enhance',
      revision: editorRevisions.get(input) || 0 };
    var preparation = { id: null };
    _pending = preparation;
    S.source = source;
    _retry = { action: source.action, textOverride: textOverride };
    compactStatus('Enhancing…', [['Cancel', cancelQuick]]);
    try {
      var settings = await send({ type: 'GET_WIDGET_SETTINGS' });
      if (_pending !== preparation || location.href !== source.url) return;
      refreshWidgetTheme(settings);
      source.useMemory = settings.useMemory;
      source.contextMode = settings.contextMode || 'prompt_only';
      source.quick = source.action === 'enhance' && settings.quickEnhanceMode !== 'preview';
      collectContext(source, selection);
    } catch (error) {
      if (_pending !== preparation || location.href !== source.url) return;
      _pending = null;
      retryQuick(error.message);
    }
  }

  async function _doEnhance(source, preferences, interviewUsed, skipInterview) {
    if (location.href !== source.url || S.source !== source) return;
    var request = { id: crypto.randomUUID() };
    _pending = request;
    _updateWidgetState('loading');
    if (source.quick) compactStatus('Enhancing…', [['Cancel', cancelQuick]]);
    else {
      clearCompactStatus();
      _showLoading(source.action === 'analyze' ? 'Analyzing prompt…' : 'Enhancing prompt…');
    }
    try {
      var reply = await send({
        type: 'GET_ENHANCEMENT', requestId: request.id, action: source.action,
        prompt: (source.prompt + preferences).slice(0, 20000),
        conversationContext: source.context, contextMode: source.contextMode,
        skipInterview: skipInterview || source.action === 'analyze',
      });
      if (_pending !== request || source.url !== location.href) return;
      var result = reply.result;
      var enhancedPrompt = typeof result?.enhancedPrompt === 'string' ? result.enhancedPrompt.trim() : '';
      enhancedPrompt = enhancedPrompt.replace(/^(?:here(?: is|'s) (?:your |the )?(?:enhanced|rewritten) prompt|enhanced prompt)\s*:\s*/i, '');
      if (!source.prompt.startsWith('```')) {
        enhancedPrompt = enhancedPrompt.replace(/^```(?:markdown|text)?[\t ]*\r?\n([\s\S]+)\r?\n```$/i, '$1').trim();
      }
      if (!enhancedPrompt || !result.intent?.category || (enhancedPrompt !== source.prompt &&
          /^(?:\{\s*"(?:enhancedPrompt|error)"|Error:\s)/.test(enhancedPrompt))) {
        throw new Error('Unable to enhance. The result was incomplete.');
      }
      result = { ...result, enhancedPrompt: enhancedPrompt };
      if (!skipInterview && result.interviewQuestions?.length && source.action !== 'analyze') {
        if (source.quick) clarifyQuick(source, result);
        else _showInterview(result.interviewQuestions, source.prompt, source.action, result.intent.category, source, result);
      } else {
        _presentResult(source, result, interviewUsed);
      }
    } catch (error) {
      if (_pending === request && source.url === location.href) {
        if (source.quick) retryQuick(error.message);
        else _showError(error.message);
      }
    } finally {
      if (_pending === request) {
        _pending = null;
        _updateWidgetState('idle');
      }
    }
  }

  function _presentResult(source, result, interviewUsed) {
    if (source.url !== location.href || S.source !== source) return;
    S.lastOriginal = source.prompt;
    S.lastResult = result;
    S.isFavorite = false;
    S.historyId = crypto.randomUUID();
    S.action = source.action;
    S.target = source;
    S.contextLabel = source.contextLabel;
    var improved = false;
    if (!source.quick) {
      _showResult(result);
    } else {
      var target = currentTarget(source);
      var focused = document.activeElement;
      if (focused !== target && focused !== _widget &&
          (focused?.isContentEditable || focused?.matches('input, textarea'))) target = null;
      var review = [['Review result', () => _showResult(S.lastResult)]];
      if (!target) {
        compactStatus(source.input ? 'Draft changed' : 'Result ready', review, 12000);
      } else if (result.enhancedPrompt === source.draft.trim()) {
        compactStatus('Draft unchanged', review, 6000);
      } else if (insertDraft(target, result.enhancedPrompt, source.draft)) {
        improved = true;
        rememberUndo(target, source.draft);
        compactStatus('Enhanced', [['Undo', _undoReplacement]], 20000);
      } else {
        compactStatus('Direct insert is unavailable', review, 12000);
      }
    }
    _doSaveHistory(false, true);
    send({ type: 'INCREMENT_BADGE' }).catch(function () {});
    send({
      type: 'RECORD_ANALYTICS', platform: PLAT.name, provider: result.engine,
      action: source.action, category: result.intent.category, qualityScore: result.qualityScore,
      improved: improved, interviewUsed: interviewUsed,
    }).catch(function () {});
  }

  // ─── Floating Widget ─────────────────────────────────────────────────────────
  var _widget = null;
  var _statusTimer;
  var _expanded = false;

  function setExpanded(expanded) {
    _expanded = expanded;
    var actions = ownedElement('prompter-ai-widget-subs');
    if (!actions) return;
    actions.hidden = !expanded;
    if (!expanded) actions.querySelector('details').open = false;
    ownedElement('prompter-ai-main-widget-btn').setAttribute('aria-expanded', String(expanded));
    if (expanded) positionCapsule();
  }

  function clearCompactStatus() {
    clearTimeout(_statusTimer);
    var status = ownedElement('prompter-ai-quick-feedback');
    if (!status) return;
    status.hidden = true;
    ownedElement('prompter-ai-quick-details').replaceChildren();
    ownedElement('prompter-ai-quick-actions').replaceChildren();
    ownedElement('prompter-ai-quick-status').textContent = '';
  }

  function quickButton(label, run) {
    var button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.addEventListener('click', (event) => { if (event.isTrusted) run(event); });
    return button;
  }

  function compactStatus(label, actions, timeout) {
    clearTimeout(_statusTimer);
    var feedback = ownedElement('prompter-ai-quick-feedback');
    if (!feedback) return null;
    var details = ownedElement('prompter-ai-quick-details');
    details.replaceChildren();
    ownedElement('prompter-ai-quick-actions').replaceChildren(...actions.map(([caption, run]) => quickButton(caption, run)));
    feedback.hidden = false;
    ownedElement('prompter-ai-quick-status').textContent = label;
    positionCapsule();
    if (timeout) _statusTimer = setTimeout(clearCompactStatus, timeout);
    return details;
  }

  function positionCapsule() {
    if (!_widget) return;
    var rect = _widget.getBoundingClientRect();
    var width = Math.min(276, innerWidth - 16);
    var preferred = rect.left + rect.width / 2 > innerWidth / 2 ? rect.right - width : rect.left;
    var left = Math.max(8, Math.min(preferred, innerWidth - width - 8));
    _widget.style.setProperty('--pa-stack-offset', (left - rect.left) + 'px');
    _widget.dataset.expandY = rect.top > (innerHeight - rect.bottom) ? 'up' : 'down';
    var room = (_widget.dataset.expandY === 'up' ? rect.top : innerHeight - rect.bottom) - 12;
    _widget.style.setProperty('--pa-room', Math.max(65, room) + 'px');
  }

  function _buildWidget() {
    if (_widget?.isConnected || !document.body) return;
    for (var stale of document.querySelectorAll('#prompter-ai-widget[data-prompter-version]')) {
      if (stale.shadowRoot?.querySelector('#prompter-ai-main-widget-btn') ||
          stale.querySelector('#prompter-ai-main-widget-btn')) stale.remove();
    }
    _widget = document.createElement('div');
    _widget.id = 'prompter-ai-widget';
    try {
      _widget.dataset.prompterVersion = chrome.runtime.getManifest().version;
    } catch {
      return;
    }
    applyWidgetTheme();
    var widget = _widget;
    var root = widget.attachShadow({ mode: 'open' });
    root.innerHTML = `
      <style>
        :host{all:initial;position:fixed;bottom:20px;right:20px;z-index:2147483647;width:44px;height:44px;
          font:13px Inter,system-ui,sans-serif;color-scheme:dark;color:var(--pa-text);--pa-surface:#101827;
          --pa-input:#182336;--pa-text:#edf3ff;--pa-border:#42516a;--pa-accent:#9dc7ff}
        :host([data-prompter-theme=light]){color-scheme:light;--pa-surface:#f7faff;--pa-input:#edf2fa;
          --pa-text:#17253c;--pa-border:#a6b5ca;--pa-accent:#174d9d}
        @media(min-width:520px){:host(.prompter-ai-panel-open:not(.prompter-ai-custom-position)){right:404px}}
        *{box-sizing:border-box}
        [hidden]{display:none!important}
        button,summary{font:inherit;color:inherit;cursor:pointer;-webkit-tap-highlight-color:transparent}
        button:focus-visible,summary:focus-visible,input:focus-visible,textarea:focus-visible{
          outline:2px solid var(--pa-accent);outline-offset:2px}
        button:disabled{opacity:.55;cursor:wait}
        #prompter-ai-main-widget-btn{display:grid;place-items:center;width:100%;height:100%;border:0;border-radius:13px;
          color:white;background:linear-gradient(135deg,#4285f4,#9333ea);box-shadow:0 3px 10px #4285f460;
          font-size:19px;touch-action:none}
        #prompter-ai-main-widget-btn:hover{filter:brightness(1.12)}
        #prompter-ai-quick-stack{position:absolute;left:var(--pa-stack-offset,0);bottom:calc(100% + 6px);display:grid;gap:4px;
          width:min(276px,calc(100vw - 16px));max-height:var(--pa-room,50vh);overflow:auto;overscroll-behavior:contain;
          border-radius:12px}
        :host([data-expand-y=down]) #prompter-ai-quick-stack{bottom:auto;top:calc(100% + 6px)}
        #prompter-ai-widget-subs,#prompter-ai-quick-feedback{padding:6px;display:flex;flex-wrap:wrap;gap:5px;
          background:var(--pa-surface);border:1px solid var(--pa-border);border-radius:12px}
        #prompter-ai-quick-status,#prompter-ai-quick-details,#prompter-ai-quick-actions{width:100%;overflow-wrap:anywhere}
        #prompter-ai-quick-status{padding:3px;font-weight:600}
        #prompter-ai-quick-details:empty,#prompter-ai-quick-actions:empty{display:none}
        #prompter-ai-quick-actions{display:flex;gap:5px;flex-wrap:wrap}
        #prompter-ai-quick-details fieldset{margin:0 0 5px;padding:4px;border:1px solid var(--pa-border);border-radius:6px;min-width:0}
        #prompter-ai-quick-details input,#prompter-ai-quick-details textarea{display:block;color:inherit;background:var(--pa-input);
          font:inherit;border:1px solid var(--pa-border);border-radius:6px;padding:5px 6px;margin:5px 0;width:100%}
        #prompter-ai-quick-details textarea{resize:vertical;min-height:42px}
        #prompter-ai-quick-details fieldset button{margin:2px}
        #prompter-ai-quick-stack button,summary{border:1px solid var(--pa-border);border-radius:7px;
          background:var(--pa-input);padding:5px 7px;font-weight:550;font-size:12px;text-align:start}
        #prompter-ai-quick-stack button:hover,summary:hover{color:var(--pa-accent)}
        #prompter-ai-ws-enhance{color:var(--pa-accent)}
        details{width:100%} details button{margin:4px 4px 0 0}
        @keyframes pfWSpin{to{transform:rotate(360deg)}}
        @media(prefers-reduced-motion:reduce){#prompter-ai-wi{animation:none!important}}
      </style>
      <div id="prompter-ai-quick-stack">
        <div id="prompter-ai-quick-feedback" hidden>
          <span id="prompter-ai-quick-status" role="status"></span>
          <div id="prompter-ai-quick-details"></div>
          <div id="prompter-ai-quick-actions"></div>
        </div>
        <div id="prompter-ai-widget-subs" role="group" aria-label="Prompter AI actions" hidden>
          <button type="button" id="prompter-ai-ws-enhance">Enhance</button>
          <button type="button" id="prompter-ai-ws-templates">Templates</button>
          <button type="button" id="prompter-ai-ws-capsule">Capsule</button>
          <button type="button" id="prompter-ai-ws-panel">Open Sidebar</button>
          <details><summary>More</summary>
            <button type="button" id="prompter-ai-ws-analyze">Analyze</button>
            <button type="button" id="prompter-ai-ws-rewrite">Rewrite</button>
            <button type="button" id="prompter-ai-ws-settings">Settings</button>
          </details>
        </div>
      </div>
      <button type="button" id="prompter-ai-main-widget-btn" aria-label="Prompter AI actions"
        aria-controls="prompter-ai-widget-subs" aria-expanded="false" title="Prompter AI actions">
        <span id="prompter-ai-wi" aria-hidden="true">✨</span>
      </button>`;
    if (document.getElementById('pf-widget')) widget.style.bottom = '78px';
    document.body.appendChild(widget);
    _expanded = false;
    positionCapsule();
    send({ type: 'GET_WIDGET_SETTINGS' }).then(function (response) {
      if (widget !== _widget) return;
      refreshWidgetTheme(response);
      var pos = response.position;
      if (pos && Number.isFinite(pos.top) && Number.isFinite(pos.left)) positionWidget(pos.left, pos.top);
    }).catch(function () {});

    // Retain focus in the chat editor for pointer actions. Keyboard activation
    // continues to use normal Tab and button focus behavior.
    root.addEventListener('mousedown', (event) => {
      if (event.button === 0 && event.target.closest('button, summary')) event.preventDefault();
    });

    var mainBtn = ownedElement('prompter-ai-main-widget-btn');
    var drag;
    var suppressClick = false;
    mainBtn.addEventListener('pointerdown', (event) => {
      if (!event.isTrusted || !event.isPrimary || event.button !== 0) return;
      suppressClick = false;
      var rect = widget.getBoundingClientRect();
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY, left: rect.left, top: rect.top };
      mainBtn.setPointerCapture(event.pointerId);
    });
    mainBtn.addEventListener('pointermove', (event) => {
      if (!drag || drag.id !== event.pointerId) return;
      var dx = event.clientX - drag.x;
      var dy = event.clientY - drag.y;
      if (suppressClick || dx * dx + dy * dy > 36) {
        suppressClick = true;
        positionWidget(drag.left + dx, drag.top + dy);
      }
    });
    mainBtn.addEventListener('pointerup', () => {
      if (suppressClick) {
        var rect = widget.getBoundingClientRect();
        send({ type: 'SET_WIDGET_POSITION', top: rect.top, left: rect.left }).catch(() => {});
      }
      drag = null;
    });
    mainBtn.addEventListener('lostpointercapture', () => { drag = null; });
    mainBtn.addEventListener('click', (event) => {
      if (!event.isTrusted || (suppressClick && event.detail > 0)) return;
      setExpanded(!_expanded);
    });
    mainBtn.addEventListener('keydown', (event) => {
      if (event.isTrusted && event.key === 'ArrowDown') {
        event.preventDefault();
        setExpanded(true);
        ownedElement('prompter-ai-ws-enhance').focus();
      }
    });

    function action(id, run) {
      ownedElement('prompter-ai-ws-' + id).addEventListener('click', (event) => {
        if (!event.isTrusted) return;
        setExpanded(false);
        run(event);
      });
    }
    function navigate(type, route) {
      send({ type: type, route: route }).catch((error) => compactStatus(error.message, [], 7000));
    }
    action('enhance', (event) => {
      if (event.detail <= 1) _enhance('enhance');
    });
    action('analyze', () => _enhance('analyze'));
    action('rewrite', () => _enhance('rewrite'));
    action('templates', () => navigate('OPEN_ROUTE', '/templates'));
    action('capsule', () => navigate('OPEN_ROUTE', '/capsule'));
    action('settings', () => navigate('OPEN_ROUTE', '/settings'));
    action('panel', () => navigate('OPEN_SIDEBAR'));
  }


  function _updateWidgetState(s) {
    var icon = ownedElement('prompter-ai-wi');
    var btn  = ownedElement('prompter-ai-main-widget-btn');
    if (!icon || !btn) return;
    if (s === 'loading') {
      icon.style.animation = 'pfWSpin 0.75s linear infinite';
      icon.textContent = '⟳';
      btn.style.cursor = 'wait';
    } else {
      icon.style.animation = '';
      icon.textContent = '✨';
      btn.style.cursor = 'pointer';
    }
  }

  function positionWidget(left, top) {
    if (!_widget) return;
    _widget.classList.add('prompter-ai-custom-position');
    var width = _widget.offsetWidth || 48;
    var height = ownedElement('prompter-ai-main-widget-btn')?.offsetHeight || 48;
    _widget.style.left = Math.max(6, Math.min(left, innerWidth - width - 6)) + 'px';
    _widget.style.top = Math.max(6, Math.min(top, innerHeight - height - 6)) + 'px';
    _widget.style.bottom = 'auto';
    _widget.style.right = 'auto';
    positionCapsule();
  }

  window.addEventListener('resize', function () {
    if (_widget?.style.left) positionWidget(parseInt(_widget.style.left, 10), parseInt(_widget.style.top, 10));
    else positionCapsule();
  });

  document.addEventListener('pointerdown', (event) => {
    if (event.isTrusted && _expanded && !event.composedPath().includes(_widget)) setExpanded(false);
  }, true);
  document.addEventListener('keydown', (event) => {
    if (!event.isTrusted || event.key !== 'Escape' || !_expanded) return;
    setExpanded(false);
    if (event.composedPath().includes(_widget)) ownedElement('prompter-ai-main-widget-btn')?.focus();
  }, true);
  document.addEventListener('input', (event) => {
    var editor = event.target;
    if (editor instanceof HTMLElement && (editor.isContentEditable || ['TEXTAREA', 'INPUT'].includes(editor.tagName))) {
      editorRevisions.set(editor, (editorRevisions.get(editor) || 0) + 1);
    }
  }, true);

  // ─── Focus Listener — highlight widget when prompt is focused ────────────────
  document.addEventListener('focus', function (e) {
    var target = e.target;
    if (!_widget) return;
    for (var i = 0; i < PLAT.inputSelectors.length; i++) {
      if (target.matches && target.matches(PLAT.inputSelectors[i])) {
        var btn = ownedElement('prompter-ai-main-widget-btn');
        if (btn) {
          btn.style.filter = 'brightness(1.15) saturate(1.3)';
          setTimeout(function() { if (btn) btn.style.filter = ''; }, 600);
        }
        break;
      }
    }
  }, true);


  chrome.runtime.onMessage.addListener(function (message, sender, respond) {
    if (sender.id !== chrome.runtime.id || !isSupportedPage()) return;
    if (message?.type === 'PING_WIDGET') respond({ ready: _widget?.isConnected === true });
    if (message?.type === 'RUN_WIDGET_ACTION') {
      _enhance(message.action, typeof message.text === 'string' ? message.text : undefined);
    }
  });

  var currentUrl;
  function reconcilePage() {
    if (location.href !== currentUrl) {
      currentUrl = location.href;
      _cancelRequest();
      clearCompactStatus();
      setExpanded(false);
      _closePanel();
      _panel?.remove();
      _panel = _enhTA = _diffView = null;
      S.lastResult = S.undo = S.target = null;
      _retry = null;
    }
    if (!isSupportedPage()) {
      _widget?.remove();
      _widget = null;
      return;
    }
    if (!_widget?.isConnected && document.body) {
      _widget = null;
      _buildWidget();
    }
    if (_panel && !_panel.isConnected) {
      _panel = _enhTA = _diffView = null;
      S.panelOpen = false;
      _cancelRequest();
    }
  }

  // Navigation API covers same-document SPA routing in Chromium. The observer
  // only repairs mounts or detects URL changes, without re-scanning the DOM.
  window.navigation?.addEventListener('currententrychange', reconcilePage);
  window.addEventListener('popstate', reconcilePage);
  window.addEventListener('hashchange', reconcilePage);
  new MutationObserver(function () {
    if (location.href !== currentUrl || (isSupportedPage() && !_widget?.isConnected) ||
        (_panel && !_panel.isConnected)) reconcilePage();
  }).observe(document.documentElement, { childList: true, subtree: true });
  reconcilePage();

})();
