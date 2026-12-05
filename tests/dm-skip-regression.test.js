import test from 'node:test';
import assert from 'node:assert/strict';
import '../src/settings.js';

const { normalizeSettings } = globalThis.JBDiscordTranslateSettings;

test('DM translation requires an explicit boolean opt-in, including on import', () => {
  assert.equal(normalizeSettings(null).translateDirectMessages, false);
  assert.equal(normalizeSettings({ translateDirectMessages: 'false' }).translateDirectMessages, false);
  assert.equal(normalizeSettings({ translateDirectMessages: true }).translateDirectMessages, true);
});
