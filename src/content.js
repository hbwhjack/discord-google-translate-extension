(() => {
  const { SETTINGS_KEY, loadSettings, normalizeSettings } = globalThis.JBDiscordTranslateSettings;
  const MESSAGE_SELECTOR = '[id^="message-content-"]';
  const MESSAGE_ROW_SELECTOR = '[data-list-item-id^="chat-messages_"], li, article, [role="article"]';
  const EDITOR_SELECTOR = '[role="textbox"], form, [aria-label*="Send a message"], [aria-label*="发送消息"]';
  const TRANSLATION_CLASS = 'jb-discord-translation';
  const TRANSLATION_SELECTOR = `.${TRANSLATION_CLASS}`;
  const BLOCK_TAGS = new Set(['DIV', 'P', 'BLOCKQUOTE', 'PRE', 'UL', 'OL', 'LI', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6']);
  const RETRY_DELAYS = [3500, 15000];
  const queue = new Set();
  let states = new WeakMap();
  let settings;
  let pathname;
  let generation = 0;
  let allowed = false;
  let scanAll = false;
  let scheduled = false;
  let processing = false;

  function compileSettings(value) {
    return {
      ...value,
      serverIds: new Set(value.serverFilterList.split('\n').filter(Boolean)),
      channelIds: new Set(value.channelFilterList.split('\n').filter(Boolean)),
    };
  }

  function matchesFilter(id, mode, ids) {
    if (mode === 'off') return true;
    return mode === 'whitelist' ? ids.has(id) : !ids.has(id);
  }

  function shouldTranslateRoute(path) {
    const [, section, serverId, channelId] = path.split('/');
    if (!settings || section !== 'channels' || !serverId || !channelId) return false;
    if (serverId === '@me') {
      if (!settings.translateDirectMessages) return false;
    } else if (!matchesFilter(serverId, settings.serverFilterMode, settings.serverIds)) {
      return false;
    }
    return matchesFilter(channelId, settings.channelFilterMode, settings.channelIds);
  }

  function refreshRoute(force = false) {
    const path = location.pathname;
    if (!force && pathname === path) return;

    pathname = path;
    allowed = shouldTranslateRoute(path);
    generation++;
    states = new WeakMap();
    queue.clear();
    document.querySelectorAll(TRANSLATION_SELECTOR).forEach((node) => node.remove());
    scanAll = allowed;
    schedule();
  }

  function getMessageBlocks(element) {
    const lines = [];
    let current = '';

    function flush() {
      const line = current.replace(/[\t\f\v ]+/g, ' ').trim();
      if (line) lines.push(line);
      current = '';
    }

    function visit(node) {
      if (node.nodeType === Node.TEXT_NODE) {
        const parts = node.data.split(/\r\n?|\n/);
        current += parts[0];
        for (const part of parts.slice(1)) {
          flush();
          current = part;
        }
        return;
      }
      if (node.nodeType !== Node.ELEMENT_NODE || node.matches(TRANSLATION_SELECTOR)) return;
      if (node.tagName === 'BR') {
        flush();
        return;
      }

      const block = BLOCK_TAGS.has(node.tagName);
      if (block) flush();
      node.childNodes.forEach(visit);
      if (block) flush();
    }

    visit(element);
    flush();
    return lines;
  }

  function isMessage(element) {
    return element.isConnected && element.closest(MESSAGE_ROW_SELECTOR) && !element.closest(EDITOR_SELECTOR);
  }

  function renderTranslation(element, lines) {
    let overlay = element.querySelector(`:scope > ${TRANSLATION_SELECTOR}`);
    if (!lines.length) {
      overlay?.remove();
      return;
    }

    if (!overlay) {
      overlay = document.createElement('div');
      overlay.className = TRANSLATION_CLASS;
      element.append(overlay);
    }
    overlay.replaceChildren(...lines.map((line) => {
      const row = document.createElement('div');
      row.textContent = line;
      return row;
    }));
  }

  function isCurrent(element, state) {
    return allowed && pathname === location.pathname && state.generation === generation
      && element.isConnected && states.get(element) === state
      && getMessageBlocks(element).join('\n') === state.source;
  }

  async function processMessage(element) {
    if (!isMessage(element)) return;

    const blocks = getMessageBlocks(element);
    const source = blocks.join('\n');
    let state = states.get(element);
    if (state?.source !== source) {
      renderTranslation(element, []);
      state = { source, generation, attempts: 0, waiting: false, lines: null };
      states.set(element, state);
    }
    if (state.lines) {
      if (state.lines.length && !element.querySelector(`:scope > ${TRANSLATION_SELECTOR}`)) {
        renderTranslation(element, state.lines);
      }
      return;
    }
    if (state.waiting) return;

    const lines = [];
    const targetLanguage = settings.targetLanguage;
    try {
      for (const text of blocks) {
        if (text.length < 3 || !/[\p{L}\p{N}]/u.test(text)) continue;
        if (!isCurrent(element, state)) return;
        const response = await chrome.runtime.sendMessage({ type: 'JB_TRANSLATE_TEXT', text, targetLanguage });
        if (!response?.ok) throw new Error(response?.error);
        if (response.value && response.value !== text) lines.push(response.value);
      }

      if (!isCurrent(element, state)) return;
      state.lines = lines;
      renderTranslation(element, lines);
    } catch {
      if (!isCurrent(element, state)) return;

      const delay = RETRY_DELAYS[state.attempts++];
      state.waiting = true;
      if (delay !== undefined) {
        setTimeout(() => {
          if (!isCurrent(element, state)) return;
          state.waiting = false;
          queue.add(element);
          schedule();
        }, delay);
      }
    }
  }

  async function drainQueue() {
    scheduled = false;
    if (processing) return;
    processing = true;
    try {
      refreshRoute();
      while (allowed && (scanAll || queue.size)) {
        if (scanAll) {
          document.querySelectorAll(MESSAGE_SELECTOR).forEach((element) => queue.add(element));
          scanAll = false;
        }
        const element = queue.values().next().value;
        if (!element) break;
        queue.delete(element);
        await processMessage(element);
        refreshRoute();
      }
    } finally {
      processing = false;
      schedule();
    }
  }

  function schedule() {
    if (!scheduled && !processing && allowed && (scanAll || queue.size)) {
      scheduled = true;
      setTimeout(drainQueue, 120);
    }
  }

  const observer = new MutationObserver((mutations) => {
    refreshRoute();
    if (!allowed || scanAll) return;

    for (const mutation of mutations) {
      const target = mutation.target.nodeType === Node.ELEMENT_NODE
        ? mutation.target
        : mutation.target.parentElement;
      if (!target || target.closest(TRANSLATION_SELECTOR)) continue;

      const message = target.closest(MESSAGE_SELECTOR);
      if (message) {
        const changes = [...mutation.addedNodes, ...mutation.removedNodes];
        const overlayOnly = changes.length && changes.every((node) => node.nodeType === Node.ELEMENT_NODE
          && node.matches(TRANSLATION_SELECTOR));
        if (!overlayOnly || !target.querySelector(TRANSLATION_SELECTOR)) queue.add(message);
      }

      for (const node of mutation.addedNodes) {
        if (node.nodeType !== Node.ELEMENT_NODE || node.matches(TRANSLATION_SELECTOR)) continue;
        if (node.matches(MESSAGE_SELECTOR)) queue.add(node);
        node.querySelectorAll(MESSAGE_SELECTOR).forEach((element) => queue.add(element));
      }
    }
    schedule();
  });

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== 'local' || !changes[SETTINGS_KEY]) return;
    settings = compileSettings(normalizeSettings(changes[SETTINGS_KEY].newValue));
    refreshRoute(true);
  });

  loadSettings().then((loaded) => {
    if (settings) return;
    settings = compileSettings(loaded);
    refreshRoute(true);
  }).catch((error) => console.error('[JB Discord Translate] Could not load settings.', error));

  observer.observe(document.body, { childList: true, subtree: true, characterData: true });
  window.navigation?.addEventListener('currententrychange', () => refreshRoute());
  window.addEventListener('popstate', () => refreshRoute());
})();
