const { SETTINGS_KEY, loadSettings, normalizeSettings, showTargetLanguage } = globalThis.JBDiscordTranslateSettings;

const targetLanguageSelect = document.getElementById('target-language');
const translateDirectMessagesCheckbox = document.getElementById('translate-direct-messages');
const serverFilterModeSelect = document.getElementById('server-filter-mode');
const serverFilterListTextarea = document.getElementById('server-filter-list');
const channelFilterModeSelect = document.getElementById('channel-filter-mode');
const channelFilterListTextarea = document.getElementById('channel-filter-list');
const saveButton = document.getElementById('save-settings');
const clearCacheButton = document.getElementById('clear-cache');
const exportButton = document.getElementById('export-settings');
const importFileInput = document.getElementById('import-settings-file');
const statusNode = document.getElementById('status');
const controls = [saveButton, clearCacheButton, exportButton, importFileInput];
let statusTimer;

async function cacheCommand(type, payload = {}) {
  const result = await chrome.runtime.sendMessage({ type, ...payload });
  if (!result?.ok) throw new Error(result?.error || 'Cache request failed.');
  return result.value;
}

function applySettings(settings) {
  showTargetLanguage(targetLanguageSelect, settings.targetLanguage);
  translateDirectMessagesCheckbox.checked = settings.translateDirectMessages;
  serverFilterModeSelect.value = settings.serverFilterMode;
  serverFilterListTextarea.value = settings.serverFilterList;
  channelFilterModeSelect.value = settings.channelFilterMode;
  channelFilterListTextarea.value = settings.channelFilterList;
}

async function saveSettings() {
  const settings = normalizeSettings({
    targetLanguage: targetLanguageSelect.value,
    translateDirectMessages: translateDirectMessagesCheckbox.checked,
    serverFilterMode: serverFilterModeSelect.value,
    serverFilterList: serverFilterListTextarea.value,
    channelFilterMode: channelFilterModeSelect.value,
    channelFilterList: channelFilterListTextarea.value,
  });
  await chrome.storage.local.set({ [SETTINGS_KEY]: settings });
}

async function exportSettings() {
  const payload = await cacheCommand('JB_CACHE_EXPORT');
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'jb-discord-translate-export.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function importSettings(file) {
  const parsed = JSON.parse(await file.text());
  if (!parsed?.settings || typeof parsed.settings !== 'object' || Array.isArray(parsed.settings)
    || (parsed.translationCache != null && (typeof parsed.translationCache !== 'object'
      || Array.isArray(parsed.translationCache)))) {
    throw new Error('Invalid settings backup.');
  }
  const settings = normalizeSettings(parsed.settings);
  await cacheCommand('JB_CACHE_IMPORT', { settings, entries: parsed.translationCache });
  applySettings(settings);
}

function setStatus(message) {
  statusNode.textContent = message;
  clearTimeout(statusTimer);
  statusTimer = setTimeout(() => { statusNode.textContent = ''; }, 2400);
}

async function runAction(action, success, failure) {
  controls.forEach((control) => { control.disabled = true; });
  try {
    await action();
    if (success) setStatus(success);
  } catch (error) {
    console.error(error);
    setStatus(failure);
  } finally {
    controls.forEach((control) => { control.disabled = false; });
  }
}

saveButton.addEventListener('click', () => runAction(saveSettings, 'Settings saved.', 'Failed to save settings.'));
clearCacheButton.addEventListener('click', () => runAction(
  () => cacheCommand('JB_CACHE_CLEAR'), 'Translation cache cleared.', 'Failed to clear cache.',
));
exportButton.addEventListener('click', () => runAction(exportSettings, 'Export created.', 'Failed to export settings.'));
importFileInput.addEventListener('change', () => {
  const [file] = importFileInput.files;
  if (!file) return;
  importFileInput.value = '';
  return runAction(() => importSettings(file), 'Settings and cache imported.', 'Failed to import settings.');
});

runAction(async () => applySettings(await loadSettings()), '', 'Failed to load settings.');
