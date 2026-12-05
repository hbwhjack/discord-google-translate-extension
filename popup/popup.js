const { SETTINGS_KEY, loadSettings, normalizeSettings, showTargetLanguage } = globalThis.JBDiscordTranslateSettings;

const targetLanguageSelect = document.getElementById('popup-target-language');
const translateDirectMessagesCheckbox = document.getElementById('popup-translate-direct-messages');
const saveButton = document.getElementById('popup-save');
const openSettingsButton = document.getElementById('open-full-settings');
const statusNode = document.getElementById('popup-status');
let statusTimer;

saveButton.disabled = true;

function setStatus(message) {
  statusNode.textContent = message;
  clearTimeout(statusTimer);
  statusTimer = setTimeout(() => { statusNode.textContent = ''; }, 1800);
}

saveButton.addEventListener('click', async () => {
  saveButton.disabled = true;
  try {
    const current = await loadSettings();
    const settings = normalizeSettings({
      ...current,
      targetLanguage: targetLanguageSelect.value,
      translateDirectMessages: translateDirectMessagesCheckbox.checked,
    });
    await chrome.storage.local.set({ [SETTINGS_KEY]: settings });
    setStatus('Saved.');
  } catch (error) {
    console.error(error);
    setStatus('Save failed.');
  } finally {
    saveButton.disabled = false;
  }
});

openSettingsButton.addEventListener('click', () => chrome.runtime.openOptionsPage());

loadSettings().then((settings) => {
  showTargetLanguage(targetLanguageSelect, settings.targetLanguage);
  translateDirectMessagesCheckbox.checked = settings.translateDirectMessages;
  saveButton.disabled = false;
}).catch((error) => {
  console.error(error);
  setStatus('Load failed.');
});
