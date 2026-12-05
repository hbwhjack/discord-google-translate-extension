import './settings.js';
import { buildCacheKey } from './cache.js';
import { createTranslationCache } from './cache-runtime.js';
import {
  buildGoogleTranslateUrl,
  normalizeGoogleTranslateResponse,
  normalizeWhitespace,
  shouldTranslateText,
  splitForGoogleTranslate,
} from './common.js';

const { SETTINGS_KEY, isLanguageCode, normalizeSettings } = globalThis.JBDiscordTranslateSettings;
const cache = createTranslationCache(chrome.storage.local);
const pending = new Map();
const failures = new Map();
const FAILURE_COOLDOWN_MS = 3000;
const MAX_FAILURES = 256;
const DISCORD_ORIGIN = 'https://discord.com';
const OPTIONS_URL = chrome.runtime.getURL('options/options.html');

async function fetchTranslation(text, targetLanguage) {
  const translatedParts = [];
  for (const part of splitForGoogleTranslate(text)) {
    const response = await fetch(buildGoogleTranslateUrl(part, targetLanguage), {
      credentials: 'omit',
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw new Error(`Translation service returned HTTP ${response.status}.`);

    const translation = normalizeGoogleTranslateResponse(await response.json());
    if (!translation) throw new Error('Translation service returned no text.');
    translatedParts.push(translation);
  }
  return normalizeWhitespace(translatedParts.join(' '));
}

async function translate(text, targetLanguage, key, generation) {
  // A storage error must not discard a valid translation.
  const cached = await cache.get(key).catch(() => undefined);
  if (cached !== undefined) return cached;

  let translation;
  try {
    translation = await fetchTranslation(text, targetLanguage);
  } catch (error) {
    if (failures.size >= MAX_FAILURES) failures.delete(failures.keys().next().value);
    failures.set(key, Date.now());
    throw error;
  }

  await cache.set(key, translation, generation).catch(() => {});
  return translation;
}

function requestTranslation(text, targetLanguage) {
  const key = buildCacheKey(text, targetLanguage);
  const generation = cache.generation;
  const existing = pending.get(key);
  if (existing?.generation === generation) return existing.promise;

  if (Date.now() - failures.get(key) < FAILURE_COOLDOWN_MS) {
    throw new Error('Translation will be retried shortly.');
  }
  failures.delete(key);

  const request = { generation };
  request.promise = translate(text, targetLanguage, key, generation).finally(() => {
    if (pending.get(key) === request) pending.delete(key);
  });
  pending.set(key, request);
  return request.promise;
}

async function handleMessage(message, sender) {
  if (message.type === 'JB_TRANSLATE_TEXT' && sender.origin === DISCORD_ORIGIN && sender.frameId === 0) {
    if (typeof message.text !== 'string' || message.text.length > 10000 || !isLanguageCode(message.targetLanguage)) {
      throw new Error('Invalid translation request.');
    }
    const text = normalizeWhitespace(message.text);
    if (!shouldTranslateText(text)) return '';
    return requestTranslation(text, message.targetLanguage);
  }

  if (sender.url === OPTIONS_URL) {
    if (message.type === 'JB_CACHE_CLEAR') return cache.clear();
    if (message.type === 'JB_CACHE_EXPORT') return cache.exportBackup(SETTINGS_KEY, normalizeSettings);
    if (message.type === 'JB_CACHE_IMPORT') {
      return cache.importEntries(message.entries, SETTINGS_KEY, normalizeSettings(message.settings));
    }
  }

  throw new Error('Unsupported request.');
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || sender.id !== chrome.runtime.id) return false;

  handleMessage(message, sender).then(
    (value) => sendResponse({ ok: true, value: value ?? null }),
    (error) => sendResponse({ ok: false, error: error.message }),
  );
  return true;
});
