import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  STORAGE_KEY,
  loadKillList,
  addRule,
  updateRule,
  removeRule,
} from '../extension/store.js';

function createMemoryStorage(initial = {}) {
  const data = structuredClone(initial);
  return {
    data,
    async get(keys) {
      if (keys == null) {
        return structuredClone(data);
      }
      if (typeof keys === 'string') {
        return keys in data ? { [keys]: structuredClone(data[keys]) } : {};
      }
      if (Array.isArray(keys)) {
        const out = {};
        for (const key of keys) {
          if (key in data) {
            out[key] = structuredClone(data[key]);
          }
        }
        return out;
      }
      return {};
    },
    async set(items) {
      for (const [key, value] of Object.entries(items)) {
        data[key] = structuredClone(value);
      }
    },
  };
}

describe('AC-2: Kill list storage and seeding', () => {
  it('seeds www.google.com once when chrome.storage.local is empty', async () => {
    const storage = createMemoryStorage();

    const state = await loadKillList(storage);

    assert.equal(state.schemaVersion, 1);
    assert.equal(state.initialized, true);
    assert.equal(state.rules.length, 1);
    assert.equal(state.rules[0].pattern, 'www.google.com');
    assert.equal(typeof state.rules[0].id, 'string');
    assert.ok(state.rules[0].id.length > 0);
    assert.equal(typeof state.rules[0].createdAt, 'number');

    const persisted = storage.data[STORAGE_KEY];
    assert.deepEqual(persisted, state);
  });

  it('preserves empty rules when initialized is already true', async () => {
    const storage = createMemoryStorage({
      [STORAGE_KEY]: {
        schemaVersion: 1,
        initialized: true,
        rules: [],
      },
    });

    const state = await loadKillList(storage);

    assert.equal(state.schemaVersion, 1);
    assert.equal(state.initialized, true);
    assert.deepEqual(state.rules, []);
  });

  it('persists add, update, and remove rule operations without resurrecting defaults', async () => {
    const storage = createMemoryStorage();
    const initial = await loadKillList(storage);
    const defaultId = initial.rules[0].id;

    const afterAdd = await addRule('  *.Telegraph.co.uk ', storage);
    assert.equal(afterAdd.rules.length, 2);
    assert.equal(afterAdd.rules[1].pattern, '*.telegraph.co.uk');
    const addedId = afterAdd.rules[1].id;

    const afterUpdate = await updateRule(addedId, 'docs.google.com/document/*', storage);
    assert.equal(afterUpdate.rules.find((r) => r.id === addedId)?.pattern, 'docs.google.com/document/*');

    const afterRemoveAdded = await removeRule(addedId, storage);
    assert.equal(afterRemoveAdded.rules.length, 1);

    const afterRemoveDefault = await removeRule(defaultId, storage);
    assert.deepEqual(afterRemoveDefault.rules, []);

    const reloaded = await loadKillList(storage);
    assert.equal(reloaded.initialized, true);
    assert.deepEqual(reloaded.rules, []);
  });

  it('rejects guardrail-violating patterns in addRule and updateRule without mutating storage', async () => {
    const storage = createMemoryStorage();
    const initial = await loadKillList(storage);
    const defaultId = initial.rules[0].id;

    await assert.rejects(() => addRule('*.co.uk', storage), /public suffix/i);
    await assert.rejects(() => updateRule(defaultId, '*', storage), /too broad/i);

    const after = await loadKillList(storage);
    assert.deepEqual(after.rules, initial.rules);
  });

  it('deduplicates rules case-insensitively on addRule and updateRule', async () => {
    const storage = createMemoryStorage({
      [STORAGE_KEY]: {
        schemaVersion: 1,
        initialized: true,
        rules: [
          { id: 'r1', pattern: 'WWW.Google.COM', createdAt: 1 },
          { id: 'r2', pattern: 'docs.google.com', createdAt: 2 },
        ],
      },
    });

    const afterAdd = await addRule('  www.google.com ', storage);
    assert.equal(afterAdd.rules.length, 2);

    const afterUpdate = await updateRule('r2', '  www.google.com ', storage);
    assert.equal(afterUpdate.rules.length, 1);
    assert.equal(afterUpdate.rules[0].id, 'r1');
  });
});
