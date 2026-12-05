import {
  CACHE_META_KEY,
  LEGACY_STORAGE_CACHE_KEY,
  STORAGE_SCHEMA_VERSION,
  distributeEntriesAcrossBuckets,
  flattenBuckets,
  getAllBucketStorageKeys,
  getBucketStorageKeyForCacheKey,
  getCacheMeta,
  isCacheEntryFresh,
  mergeCacheEntries,
} from './cache.js';

const bucketKeys = getAllBucketStorageKeys();
const cacheKeys = [CACHE_META_KEY, LEGACY_STORAGE_CACHE_KEY, ...bucketKeys];

export function createTranslationCache(storage) {
  let tail = Promise.resolve();
  let initialized = false;
  let generation = 0;

  // The worker owns storage mutations, including migration and imports from the options page.
  function enqueue(operation) {
    const result = tail.then(operation);
    tail = result.catch(() => {});
    return result;
  }

  async function initialize() {
    if (initialized) return;

    const stored = await storage.get(cacheKeys);
    const now = Date.now();
    const legacyBuckets = distributeEntriesAcrossBuckets(stored[LEGACY_STORAGE_CACHE_KEY], now);
    const writes = {};

    for (const key of bucketKeys) {
      const existing = stored[key];
      if (!existing && !legacyBuckets[key]) continue;

      const merged = mergeCacheEntries(existing, legacyBuckets[key], now);
      if (legacyBuckets[key] || Object.keys(merged).length !== Object.keys(existing ?? {}).length) {
        writes[key] = merged;
      }
    }

    if (!stored[CACHE_META_KEY] && (stored[LEGACY_STORAGE_CACHE_KEY] || Object.keys(writes).length)) {
      writes[CACHE_META_KEY] = getCacheMeta();
    }
    if (Object.keys(writes).length) await storage.set(writes);
    if (Object.hasOwn(stored, LEGACY_STORAGE_CACHE_KEY)) await storage.remove(LEGACY_STORAGE_CACHE_KEY);
    initialized = true;
  }

  return {
    get generation() {
      return generation;
    },

    get(cacheKey) {
      return enqueue(async () => {
        await initialize();
        const bucketKey = getBucketStorageKeyForCacheKey(cacheKey);
        const stored = await storage.get(bucketKey);
        const entry = stored[bucketKey]?.[cacheKey];
        return isCacheEntryFresh(entry) ? entry.translation : undefined;
      });
    },

    set(cacheKey, translation, requestGeneration) {
      return enqueue(async () => {
        if (requestGeneration !== generation) return;

        await initialize();
        const bucketKey = getBucketStorageKeyForCacheKey(cacheKey);
        const stored = await storage.get(bucketKey);
        const entry = { translation, updatedAt: Date.now() };
        const bucket = mergeCacheEntries(stored[bucketKey], { [cacheKey]: entry });
        await storage.set({ [CACHE_META_KEY]: getCacheMeta(), [bucketKey]: bucket });
      });
    },

    clear() {
      return enqueue(async () => {
        await storage.remove(cacheKeys);
        generation++;
        initialized = true;
      });
    },

    exportBackup(settingsKey, normalizeSettings) {
      return enqueue(async () => {
        await initialize();
        const stored = await storage.get([settingsKey, ...bucketKeys]);
        const { [settingsKey]: settings, ...buckets } = stored;
        return {
          settings: normalizeSettings(settings),
          translationCache: flattenBuckets(buckets),
          exportedAt: new Date().toISOString(),
          schemaVersion: STORAGE_SCHEMA_VERSION,
        };
      });
    },

    importEntries(entries, settingsKey, settings) {
      return enqueue(async () => {
        await initialize();
        const buckets = distributeEntriesAcrossBuckets(entries);
        const writes = { [CACHE_META_KEY]: getCacheMeta(), [settingsKey]: settings };
        for (const key of bucketKeys) writes[key] = buckets[key] ?? {};

        await storage.set(writes);
        generation++;
      });
    },
  };
}
