import test from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';

test('worker shares in-flight translations, caches success, and cools down failures', async () => {
  let listener;
  let fetched = 0;
  const stored = {};
  const originalFetch = globalThis.fetch;
  globalThis.chrome = {
    storage: { local: {
      async get(keys) {
        return Object.fromEntries([keys].flat().filter((key) => key in stored).map((key) => [key, stored[key]]));
      },
      async set(values) { Object.assign(stored, values); },
      async remove(keys) { for (const key of [keys].flat()) delete stored[key]; },
    } },
    runtime: {
      id: 'test-extension',
      getURL: (path) => `chrome-extension://test-extension/${path}`,
      onMessage: { addListener(value) { listener = value; } },
    },
  };
  globalThis.fetch = async (url) => {
    fetched++;
    await delay(10);
    if (new URL(url).searchParams.get('q') === 'network failure') throw new TypeError('Offline');
    return Response.json([[['你好']]]);
  };

  try {
    await import('../src/background.js');
    const sender = { id: 'test-extension', origin: 'https://discord.com', frameId: 0 };
    function translate(text, requestSender = sender) {
      return new Promise((resolve) => assert.equal(
        listener({ type: 'JB_TRANSLATE_TEXT', text, targetLanguage: 'zh-CN' }, requestSender, resolve),
        true,
      ));
    }

    const success = { ok: true, value: '你好' };
    assert.deepEqual(await Promise.all([translate('hello'), translate('hello')]), [success, success]);
    assert.deepEqual(await translate('hello'), success);
    assert.equal(fetched, 1);
    assert.equal((await translate('hello', { ...sender, origin: 'https://example.com' })).ok, false);
    assert.equal((await translate('network failure')).ok, false);
    assert.equal((await translate('network failure')).ok, false);
    assert.equal(fetched, 2);
  } finally {
    globalThis.fetch = originalFetch;
    delete globalThis.chrome;
  }
});
