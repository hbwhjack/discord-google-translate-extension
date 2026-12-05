(() => {
  const SETTINGS_KEY = 'settings';
  const DEFAULT_TARGET_LANG = 'zh-CN';
  const FILTER_MODES = new Set(['off', 'whitelist', 'blacklist']);

  function normalizeIdList(value) {
    return typeof value === 'string'
      ? value.split(/[\n,]/).map((item) => item.trim()).filter(Boolean).join('\n')
      : '';
  }

  function isLanguageCode(value) {
    return typeof value === 'string' && /^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/i.test(value);
  }

  function normalizeSettings(raw) {
    const targetLanguage = typeof raw?.targetLanguage === 'string' ? raw.targetLanguage.trim() : '';
    return {
      targetLanguage: isLanguageCode(targetLanguage) ? targetLanguage : DEFAULT_TARGET_LANG,
      translateDirectMessages: raw?.translateDirectMessages === true,
      serverFilterMode: FILTER_MODES.has(raw?.serverFilterMode) ? raw.serverFilterMode : 'off',
      serverFilterList: normalizeIdList(raw?.serverFilterList),
      channelFilterMode: FILTER_MODES.has(raw?.channelFilterMode) ? raw.channelFilterMode : 'off',
      channelFilterList: normalizeIdList(raw?.channelFilterList),
    };
  }

  async function loadSettings() {
    const stored = await chrome.storage.local.get(SETTINGS_KEY);
    return normalizeSettings(stored[SETTINGS_KEY]);
  }

  function showTargetLanguage(select, language) {
    if (!Array.from(select.options).some((option) => option.value === language)) {
      select.add(new Option(language, language));
    }
    select.value = language;
  }

  globalThis.JBDiscordTranslateSettings = {
    SETTINGS_KEY,
    isLanguageCode,
    loadSettings,
    normalizeSettings,
    showTargetLanguage,
  };
})();
