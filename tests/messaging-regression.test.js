import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('manifest registers an extension-origin worker with permission to reach Google Translate', async () => {
  const manifest = JSON.parse(await read('manifest.json'));
  assert.equal(manifest.background.type, 'module');
  assert.deepEqual(manifest.host_permissions, ['https://translate.googleapis.com/*']);
  assert.match(await read(manifest.background.service_worker), /chrome\.runtime\.onMessage\.addListener/);
  assert.doesNotMatch(await read('src/content.js'), /\bfetch\(/);
});
