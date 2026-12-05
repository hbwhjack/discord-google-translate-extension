import test from 'node:test';
import assert from 'node:assert/strict';
import { createTranslationCache } from '../src/cache-runtime.js';
import { getBucketStorageKeyForCacheKey } from '../src/cache.js';

test('migration preserves colliding buckets, concurrent writes and clear ordering', async () => {
  const first = 'zh-CN::Aa';
  const second = 'zh-CN::BB';
  const bucket = getBucketStorageKeyForCacheKey(first);
  assert.equal(getBucketStorageKeyForCacheKey(second), bucket);
  const now = Date.now();
  const values = {
    [bucket]: { [first]: { translation: 'existing', updatedAt: now } },
    translationCache: {
      [first]: { translation: 'older', updatedAt: now - 1000 },
      [second]: { translation: 'legacy', updatedAt: now },
    },
  };
  const writes = [];
  const storage = {
    async get(keys) {
      return structuredClone(Object.fromEntries([keys].flat().filter((key) => key in values).map((key) => [key, values[key]])));
    },
    async set(items) {
      writes.push(Object.keys(items));
      Object.assign(values, structuredClone(items));
    },
    async remove(keys) {
      for (const key of [keys].flat()) delete values[key];
    },
  };
  const cache = createTranslationCache(storage);
  assert.deepEqual(await Promise.all([cache.get(first), cache.get(second)]), ['existing', 'legacy']);
  assert.equal('translationCache' in values, false);
  assert.equal(writes.length, 1);
  await Promise.all([cache.set(first, 'one', cache.generation), cache.set(second, 'two', cache.generation)]);
  assert.equal(values[bucket][first].translation, 'one');
  assert.equal(values[bucket][second].translation, 'two');
  assert.ok(writes.every((keys) => keys.includes(bucket) && keys.length <= 2));

  const oldGeneration = cache.generation;
  await Promise.all([cache.clear(), cache.set(first, 'stale', oldGeneration)]);
  assert.equal(await cache.get(first), undefined);
  await cache.importEntries({ [second]: { translation: 'imported', updatedAt: now } }, 'settings', { targetLanguage: 'zh-CN' });
  const backup = await cache.exportBackup('settings', (settings) => settings);
  assert.equal(backup.translationCache[second].translation, 'imported');
  assert.equal(backup.settings.targetLanguage, 'zh-CN');
});
