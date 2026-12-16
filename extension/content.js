// Prompter AI — Content Script v4.0 (v2.0 Release Upgrade)
// Right-Side Assistant Panel + Draggable Widget + Smart Interview Mode + Conversation Awareness
// Plain JavaScript only — no TypeScript syntax (MV3 content script)

(function () {
  'use strict';

  if (window.__prompterAIWidgetLoaded) return;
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

  function getPromptText() {
    return readDraft(findInput()).trim() || window.getSelection()?.toString().trim() || '';
  }

  function setPromptText(el, text) {
    if (!el?.isConnected) return false;
    el.focus();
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

  // ─── Notification (top-center, non-blocking) ────────────────────────────────
  var _notif = null;
  function showToast(msg, type) {
    type = type || 'info';
    if (_notif && _notif.parentNode) _notif.remove();
    var c = { info: '#4285F4', success: '#34A853', error: '#EA4335', loading: '#9333EA' };
    var ic = { info: 'ℹ️', success: '✅', error: '❌', loading: '⌛' };
    var d = document.createElement('div');
    d.id = 'prompter-ai-toast';
    d.setAttribute('style', 'position:fixed;top:18px;left:50%;transform:translateX(-50%);z-index:2147483647;' +
      'background:rgba(8,14,30,0.97);color:#f8fafc;padding:9px 18px;border-radius:50px;' +
      'font-family:Inter,system-ui,sans-serif;font-size:13px;font-weight:500;' +
      'box-shadow:0 8px 32px rgba(0,0,0,0.5);border:1px solid ' + (c[type] || c.info) + '44;' +
      'display:flex;align-items:center;gap:8px;' +
      'animation:pfToastIn 0.25s cubic-bezier(0.34,1.56,0.64,1)');
    d.innerHTML = '<style>@keyframes pfToastIn{from{opacity:0;transform:translateX(-50%) scale(0.9)}to{opacity:1;transform:translateX(-50%) scale(1)}}</style>' +
      ic[type] + ' ' + _esc(msg);
    document.body.appendChild(d);
    _notif = d;
    if (type !== 'loading') {
      setTimeout(function () {
        if (d.parentNode) {
          d.style.transition = 'opacity 0.2s, transform 0.2s';
          d.style.opacity = '0';
          d.style.transform = 'translateX(-50%) scale(0.92)';
          setTimeout(function () { if (d.parentNode) d.remove(); }, 210);
        }
        if (_notif === d) _notif = null;
      }, 3200);
    }
    return d;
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
    return _panel?.querySelector('#' + id) || _widget?.querySelector('#' + id);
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
  function _replacePrompt(event) {
    if (!event.isTrusted || !S.target || S.target.url !== location.href) return;
    var text = _enhTA?.value.trim();
    if (!text) return showToast('No enhanced prompt to insert', 'error');
    var input = findInput();
    if (!input || readDraft(input) !== S.target.draft ||
        (S.target.input && S.target.input.isConnected && input !== S.target.input)) {
      showToast('The draft changed. Copy the result or enhance the current draft again.', 'error');
      return;
    }
    var previous = readDraft(input);
    try {
      if (!setPromptText(input, text)) throw new Error();
    } catch {
      showToast('Direct insert is unavailable. Use Copy to keep the result.', 'error');
      return;
    }
    S.undo = { input: input, draft: previous, inserted: readDraft(input), url: location.href };
    ownedElement('prompter-ai-undo-btn').disabled = false;
    showToast('Prompt replaced', 'success');
    send({ type: 'RECORD_ANALYTICS', platform: PLAT.name, improved: true, action: S.action,
      provider: S.lastResult.engine, category: S.lastResult.intent.category,
      qualityScore: S.lastResult.qualityScore }).catch(function () {});
  }

  function _undoReplacement(event) {
    if (!event.isTrusted || !S.undo) return;
    var undo = S.undo;
    if (undo.url !== location.href || !undo.input.isConnected || readDraft(undo.input) !== undo.inserted) {
      showToast('The draft changed after replacement.', 'error');
      return;
    }
    if (setPromptText(undo.input, undo.draft)) {
      S.undo = null;
      ownedElement('prompter-ai-undo-btn').disabled = true;
      showToast('Original draft restored', 'success');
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
    if (_panel) _setView(S.lastResult ? 'result' : 'idle');
  }

  async function _enhance(action, textOverride) {
    if (_pending || !isSupportedPage()) return;
    var input = findInput();
    var draft = readDraft(input);
    var selection = window.getSelection()?.toString().trim() || '';
    var prompt = (textOverride || draft || selection).trim();
    if (!prompt) {
      showToast('Type or select a prompt first', 'error');
      _openPanel();
      return;
    }
    if (prompt.length > 19000) {
      showToast('Shorten the prompt to 19,000 characters or less.', 'error');
      return;
    }
    var source = { url: location.href, input: input, draft: draft, prompt: prompt, action: action || 'enhance' };
    var preparation = { id: null };
    _pending = preparation;
    S.source = source;
    _retry = { action: source.action, textOverride: textOverride };
    try {
      var settings = await send({ type: 'GET_WIDGET_SETTINGS' });
      if (_pending !== preparation || location.href !== source.url) return;
      source.useMemory = settings.useMemory;
      source.contextMode = settings.contextMode;
      source.context = '';
      if (settings.contextMode === 'manual') {
        var manual = window.prompt('Manual context for this enhancement', selection === prompt ? '' : selection);
        if (manual === null) { _cancelRequest(); return; }
        source.context = manual.trim().slice(0, 12000);
        if (source.context) source.contextLabel = 'Manual context';
      } else if (settings.contextMode !== 'prompt_only') {
        source.context = getConversationContext(settings.contextMode, prompt, selection);
        if (source.context) source.contextLabel = 'Visible chat context (may be partial)';
      }
      _doEnhance(source, '', false, false);
    } catch (error) {
      if (_pending !== preparation || location.href !== source.url) return;
      _pending = null;
      _showError(error.message);
    }
  }

  async function _doEnhance(source, preferences, interviewUsed, skipInterview) {
    if (location.href !== source.url || S.source !== source) return;
    var request = { id: crypto.randomUUID() };
    _pending = request;
    _updateWidgetState('loading');
    _showLoading(source.action === 'analyze' ? 'Analyzing prompt…' : 'Enhancing prompt…');
    try {
      var reply = await send({
        type: 'GET_ENHANCEMENT', requestId: request.id, action: source.action,
        prompt: (source.prompt + preferences).slice(0, 20000),
        conversationContext: source.context, contextMode: source.contextMode,
        skipInterview: skipInterview || source.action === 'analyze',
      });
      if (_pending !== request || source.url !== location.href) return;
      var result = reply.result;
      if (!skipInterview && result.interviewQuestions?.length && source.action !== 'analyze') {
        _showInterview(result.interviewQuestions, source.prompt, source.action, result.intent.category, source, result);
      } else {
        _presentResult(source, result, interviewUsed);
      }
    } catch (error) {
      if (_pending === request && source.url === location.href) _showError(error.message);
    } finally {
      if (_pending === request) {
        _pending = null;
        _updateWidgetState('idle');
      }
    }
  }

  function _presentResult(source, result, interviewUsed) {
    S.lastOriginal = source.prompt;
    S.lastResult = result;
    S.isFavorite = false;
    S.historyId = crypto.randomUUID();
    S.action = source.action;
    S.target = source;
    S.contextLabel = source.contextLabel;
    _showResult(result);
    _doSaveHistory(false, true);
    send({ type: 'INCREMENT_BADGE' }).catch(function () {});
    send({
      type: 'RECORD_ANALYTICS', platform: PLAT.name, provider: result.engine,
      action: source.action, category: result.intent.category, qualityScore: result.qualityScore,
      improved: false, interviewUsed: interviewUsed,
    }).catch(function () {});
  }

  // ─── Floating Widget ─────────────────────────────────────────────────────────
  var _widget = null;

  function _buildWidget() {
    if (_widget?.isConnected || !document.body) return;
    _injectCSS();
    var CSS = '' +
      '<style>' +
      '@keyframes pfWPulse{0%,100%{box-shadow:0 4px 20px rgba(66,133,244,0.4),0 0 0 0 rgba(66,133,244,0.15)}' +
      '60%{box-shadow:0 4px 20px rgba(66,133,244,0.4),0 0 0 8px rgba(66,133,244,0)}}' +
      '@keyframes pfWSpin{to{transform:rotate(360deg)}}' +
      '#prompter-ai-widget{position:fixed;bottom:20px;right:20px;z-index:2147483645;' +
      'display:flex;flex-direction:column;align-items:flex-end;gap:7px;' +
      'font-family:Inter,system-ui,sans-serif;cursor:grab}' +
      'body:has(> #pf-widget) > #prompter-ai-widget:not(.prompter-ai-custom-position){bottom:78px}' +
      '#prompter-ai-widget:active{cursor:grabbing}' +
      '@media (min-width:520px){#prompter-ai-widget.prompter-ai-panel-open:not(.prompter-ai-custom-position){right:410px}}' +
      '#prompter-ai-widget-subs{display:flex;flex-direction:column;gap:5px;align-items:flex-end;' +
      'opacity:0;transform:translateY(10px) scale(0.97);pointer-events:none;' +
      'transition:opacity 0.2s,transform 0.2s cubic-bezier(0.34,1.56,0.64,1)}' +
      '#prompter-ai-widget-subs.prompter-ai-xs-open{opacity:1;transform:none;pointer-events:auto}' +
      '.prompter-ai-ws-btn{background:var(--pa-surface);color:var(--pa-muted);' +
      'border:1px solid var(--pa-border);padding:6px 13px;border-radius:9px;' +
      'font-size:11px;font-weight:600;cursor:pointer;backdrop-filter:blur(20px);' +
      'transition:all 0.15s;white-space:nowrap;font-family:inherit}' +
      '.prompter-ai-ws-btn:hover{background:var(--pa-input);color:var(--pa-text);border-color:rgba(255,255,255,0.2)}' +
      '#prompter-ai-main-widget-btn{width:50px;height:50px;border-radius:14px;border:none;' +
      'background:linear-gradient(135deg,#4285F4,#9333EA);color:#fff;font-size:20px;' +
      'cursor:pointer;animation:pfWPulse 3.5s infinite;' +
      'transition:transform 0.2s,filter 0.2s;' +
      'display:flex;align-items:center;justify-content:center;position:relative}' +
      '#prompter-ai-main-widget-btn:hover{transform:translateY(-2px) scale(1.06);filter:brightness(1.15)}' +
      '</style>';

    _widget = document.createElement('div');
    _widget.id = 'prompter-ai-widget';
    _widget.dataset.prompterVersion = chrome.runtime.getManifest().version;
    applyWidgetTheme();
    _widget.innerHTML = CSS +
      '<div id="prompter-ai-widget-subs" inert>' +
        '<button class="prompter-ai-ws-btn" id="prompter-ai-ws-analyze">🔍 Analyze</button>' +
        '<button class="prompter-ai-ws-btn" id="prompter-ai-ws-rewrite">🔄 Rewrite</button>' +
        '<button class="prompter-ai-ws-btn" id="prompter-ai-ws-templates">🗂️ Templates</button>' +
        '<button class="prompter-ai-ws-btn" id="prompter-ai-ws-capsule">Capsule</button>' +
        '<button class="prompter-ai-ws-btn" id="prompter-ai-ws-settings">⚙️ Settings</button>' +
        '<button class="prompter-ai-ws-btn" id="prompter-ai-ws-panel" ' +
          'style="background:rgba(66,133,244,0.12);border-color:rgba(66,133,244,0.25);color:var(--pa-accent)">' +
          '📊 Assistant Panel</button>' +
      '</div>' +
      '<button id="prompter-ai-main-widget-btn" aria-label="Enhance prompt or open Prompter AI actions" aria-controls="prompter-ai-widget-subs" aria-expanded="false" title="Enhance Prompt — Ctrl+Shift+E">' +
        '<span style="font-size:8px;position:absolute;top:2px;opacity:0.35">⠿</span>' +
        '<span id="prompter-ai-wi">✨</span>' +
      '</button>';

    document.body.appendChild(_widget);
    _widget.style.display = 'flex';

    // Restore saved widget coordinates
    var widget = _widget;
    send({ type: 'GET_WIDGET_SETTINGS' }).then(function (response) {
      refreshWidgetTheme(response);
      var pos = response.position;
      if (widget === _widget && pos && Number.isFinite(pos.top) && Number.isFinite(pos.left)) {
        positionWidget(pos.left, pos.top);
      }
    }).catch(function () {});

    var mainBtn = ownedElement('prompter-ai-main-widget-btn');
    var subsEl  = ownedElement('prompter-ai-widget-subs');
    var _expanded = false;

    function toggleSubs() {
      _expanded = !_expanded;
      if (_expanded) send({ type: 'GET_WIDGET_SETTINGS' }).then(refreshWidgetTheme).catch(function () {});
      subsEl.classList.toggle('prompter-ai-xs-open', _expanded);
      subsEl.inert = !_expanded;
      mainBtn.setAttribute('aria-expanded', String(_expanded));
    }

    var isDragging = false;
    var startX, startY, initialLeft, initialTop;

    // Draggable behavior on mousedown
    mainBtn.addEventListener('mousedown', function (e) {
      if (!e.isTrusted || e.button !== 0) return;
      isDragging = false;
      startX = e.clientX;
      startY = e.clientY;
      initialLeft = _widget.offsetLeft;
      initialTop = _widget.offsetTop;

      function onMouseMove(moveEv) {
        var dx = moveEv.clientX - startX;
        var dy = moveEv.clientY - startY;
        if (Math.abs(dx) > 5 || Math.abs(dy) > 5) {
          isDragging = true;
          if (_widget === widget) positionWidget(initialLeft + dx, initialTop + dy);
        }
      }

      function onMouseUp() {
        window.removeEventListener('mousemove', onMouseMove);
        window.removeEventListener('mouseup', onMouseUp);
        if (isDragging && _widget === widget) {
          send({ type: 'SET_WIDGET_POSITION', top: widget.offsetTop, left: widget.offsetLeft }).catch(function () {});
        }
      }

      window.addEventListener('mousemove', onMouseMove);
      window.addEventListener('mouseup', onMouseUp);
    });

    mainBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      if (!e.isTrusted || isDragging && e.detail > 0) return;
      if (getPromptText()) {
        if (_expanded) toggleSubs();
        _enhance('enhance');
      } else {
        toggleSubs();
      }
    });

    mainBtn.addEventListener('contextmenu', function (e) {
      if (!e.isTrusted) return;
      e.preventDefault();
      mainBtn.focus();
      toggleSubs();
    });
    widget.addEventListener('keydown', function (event) {
      if (!event.isTrusted) return;
      if (event.key === 'ArrowDown' && !_expanded) {
        event.preventDefault();
        toggleSubs();
        subsEl.querySelector('button')?.focus();
      } else if (event.key === 'Escape' && _expanded) {
        toggleSubs();
        mainBtn.focus();
      }
    });

    ownedElement('prompter-ai-ws-analyze').addEventListener('click', function (e) {
      if (!e.isTrusted) return;
      e.stopPropagation(); toggleSubs(); _enhance('analyze');
    });
    ownedElement('prompter-ai-ws-rewrite').addEventListener('click', function (e) {
      if (!e.isTrusted) return;
      e.stopPropagation(); toggleSubs(); _enhance('rewrite');
    });
    ownedElement('prompter-ai-ws-templates').addEventListener('click', function (e) {
      if (!e.isTrusted) return;
      e.stopPropagation(); toggleSubs();
      chrome.runtime.sendMessage({ type: 'OPEN_ROUTE', route: '/templates' });
    });
    ownedElement('prompter-ai-ws-capsule').addEventListener('click', function (e) {
      if (!e.isTrusted) return;
      e.stopPropagation();
      toggleSubs();
      send({ type: 'OPEN_ROUTE', route: '/capsule' }).catch(function (error) {
        showToast(error.message, 'error');
      });
    });
    ownedElement('prompter-ai-ws-settings').addEventListener('click', function (e) {
      if (!e.isTrusted) return;
      e.stopPropagation(); toggleSubs();
      chrome.runtime.sendMessage({ type: 'OPEN_ROUTE', route: '/settings' });
    });
    ownedElement('prompter-ai-ws-panel').addEventListener('click', function (e) {
      if (!e.isTrusted) return;
      e.stopPropagation(); toggleSubs();
      if (S.panelOpen) _closePanel(); else _openPanel();
    });

    widget.addEventListener('focusout', function (event) {
      if (_expanded && !widget.contains(event.relatedTarget)) toggleSubs();
    });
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
    _widget.style.left = Math.max(0, Math.min(left, innerWidth - width)) + 'px';
    _widget.style.top = Math.max(0, Math.min(top, innerHeight - height)) + 'px';
    _widget.style.bottom = 'auto';
    _widget.style.right = 'auto';
  }

  window.addEventListener('resize', function () {
    if (_widget?.style.left) positionWidget(parseInt(_widget.style.left, 10), parseInt(_widget.style.top, 10));
  });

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
