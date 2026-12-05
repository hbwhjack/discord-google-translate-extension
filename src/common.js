export const DEFAULT_TARGET_LANG = 'zh-CN';
export const DEFAULT_SOURCE_LANG = 'auto';
const MIN_TRANSLATABLE_LENGTH = 3;

export function normalizeWhitespace(text = '') {
  return text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[\t\f\v ]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function shouldTranslateText(text = '') {
  const normalized = normalizeWhitespace(text);
  return normalized.length >= MIN_TRANSLATABLE_LENGTH && /[\p{L}\p{N}]/u.test(normalized);
}

export function splitForGoogleTranslate(text, maxLength = 1800) {
  if (!Number.isInteger(maxLength) || maxLength < 2) throw new RangeError('Invalid chunk length.');

  let remaining = normalizeWhitespace(text);
  const chunks = [];
  while (remaining.length > maxLength) {
    const window = remaining.slice(0, maxLength + 1);
    const space = Math.max(window.lastIndexOf(' '), window.lastIndexOf('\n'));
    let end = space > 0 ? space : maxLength;
    // Keep both UTF-16 code units of astral characters in the same request.
    if (remaining.charCodeAt(end) >= 0xDC00 && remaining.charCodeAt(end) <= 0xDFFF) end--;
    chunks.push(remaining.slice(0, end));
    remaining = remaining.slice(end).trimStart();
  }
  if (remaining) chunks.push(remaining);
  return chunks;
}

export function normalizeGoogleTranslateResponse(payload) {
  if (!Array.isArray(payload?.[0])) return '';
  return payload[0]
    .map((segment) => Array.isArray(segment) && typeof segment[0] === 'string' ? segment[0] : '')
    .join('')
    .trim();
}

export function buildGoogleTranslateUrl(text, targetLang = DEFAULT_TARGET_LANG, sourceLang = DEFAULT_SOURCE_LANG) {
  const url = new URL('https://translate.googleapis.com/translate_a/single');
  url.searchParams.set('client', 'gtx');
  url.searchParams.set('sl', sourceLang);
  url.searchParams.set('tl', targetLang);
  url.searchParams.set('dt', 't');
  url.searchParams.set('q', text);
  return url.toString();
}
