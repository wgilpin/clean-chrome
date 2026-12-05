import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createPopupController } from '../extension/popup.js';
import { STORAGE_KEY } from '../extension/store.js';

function createMemoryStorage(initial = {}) {
  const data = structuredClone(initial);
  return {
    async get(keys) {
      if (typeof keys === 'string') {
        return keys in data ? { [keys]: structuredClone(data[keys]) } : {};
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

function createFakeElement(tagName, id = '') {
  const listeners = new Map();
  const el = {
    tagName: tagName.toUpperCase(),
    id,
    className: '',
    textContent: '',
    type: '',
    checked: false,
    disabled: false,
    hidden: false,
    dataset: {},
    children: [],
    append(...nodes) {
      this.children.push(...nodes);
    },
    replaceChildren(...nodes) {
      this.children = [...nodes];
    },
    addEventListener(type, handler) {
      const list = listeners.get(type) ?? [];
      list.push(handler);
      listeners.set(type, list);
    },
    async dispatchEvent(event) {
      const list = listeners.get(event.type) ?? [];
      for (const handler of list) {
        await handler({ target: this, ...event });
      }
    },
  };
  return el;
}

function createFakeDocument() {
  const elements = {
    'tab-list': createFakeElement('ul', 'tab-list'),
    'empty-state': createFakeElement('p', 'empty-state'),
    'close-btn': createFakeElement('button', 'close-btn'),
    'status-message': createFakeElement('p', 'status-message'),
  };
  elements['empty-state'].hidden = true;
  elements['close-btn'].disabled = true;

  return {
    elements,
    getElementById(id) {
      return elements[id] ?? null;
    },
    createElement(tag) {
      return createFakeElement(tag);
    },
  };
}

function findInputs(node) {
  const out = [];
  if (node.tagName === 'INPUT' && node.type === 'checkbox') {
    out.push(node);
  }
  for (const child of node.children ?? []) {
    out.push(...findInputs(child));
  }
  return out;
}

describe('AC-5: Popup sweep preview controller', () => {
  it('defaults all matched current-window tabs to checked with singular/plural close label', async () => {
    const queryCalls = [];
    const tabsApi = {
      async query(queryInfo) {
        queryCalls.push(queryInfo);
        return [
          { id: 10, title: 'Search 1', url: 'https://www.google.com/search?q=1', pinned: false, groupId: -1 },
          { id: 11, title: 'Search 2', url: 'https://www.google.com/search?q=2', pinned: false, groupId: 2 },
          { id: 12, title: 'Pinned Google', url: 'https://www.google.com/', pinned: true, groupId: -1 },
          { id: 13, title: 'Docs', url: 'https://docs.google.com/document/d/1', pinned: false, groupId: -1 },
        ];
      },
      async remove() {},
    };
    const storage = createMemoryStorage();
    const doc = createFakeDocument();

    const controller = createPopupController({ tabsApi, storage, doc });
    await controller.init();

    assert.deepEqual(queryCalls, [{ currentWindow: true }]);
    const state = controller.getState();
    assert.deepEqual(state.matchedTabs.map((t) => t.id), [10, 11]);
    assert.deepEqual([...state.checkedIds], [10, 11]);
    assert.equal(doc.elements['close-btn'].textContent, 'Close 2 tabs');
    assert.equal(doc.elements['close-btn'].disabled, false);
    assert.equal(doc.elements['empty-state'].hidden, true);

    const checkboxes = findInputs(doc.elements['tab-list']);
    assert.equal(checkboxes.length, 2);
    assert.equal(checkboxes.every((box) => box.checked), true);
  });

  it('updates count to singular, disables button at 0, and closes only checked tab IDs then refreshes', async () => {
    let openTabs = [
      { id: 101, title: 'Google 1', url: 'https://www.google.com/search?q=one', pinned: false, groupId: -1 },
      { id: 102, title: 'Google 2', url: 'https://www.google.com/search?q=two', pinned: false, groupId: 1 },
      { id: 103, title: 'Telegraph', url: 'https://telegraph.co.uk/news', pinned: false, groupId: -1 },
    ];
    const removedBatches = [];
    const tabsApi = {
      async query() {
        return openTabs;
      },
      async remove(ids) {
        removedBatches.push(ids);
        const idSet = new Set(Array.isArray(ids) ? ids : [ids]);
        openTabs = openTabs.filter((tab) => !idSet.has(tab.id));
      },
    };
    const storage = createMemoryStorage({
      [STORAGE_KEY]: {
        schemaVersion: 1,
        initialized: true,
        rules: [
          { id: 'r1', pattern: 'www.google.com', createdAt: 1 },
          { id: 'r2', pattern: '*.telegraph.co.uk', createdAt: 2 },
        ],
      },
    });
    const doc = createFakeDocument();

    const controller = createPopupController({ tabsApi, storage, doc });
    await controller.init();

    const checkboxes = findInputs(doc.elements['tab-list']);
    assert.equal(checkboxes.length, 3);
    assert.equal(doc.elements['close-btn'].textContent, 'Close 3 tabs');

    // Uncheck first and second tabs via DOM change events
    checkboxes[0].checked = false;
    await checkboxes[0].dispatchEvent({ type: 'change' });
    assert.equal(doc.elements['close-btn'].textContent, 'Close 2 tabs');
    assert.equal(doc.elements['close-btn'].disabled, false);

    checkboxes[1].checked = false;
    await checkboxes[1].dispatchEvent({ type: 'change' });
    assert.equal(doc.elements['close-btn'].textContent, 'Close 1 tab');
    assert.equal(doc.elements['close-btn'].disabled, false);

    // Uncheck last tab -> disabled at 0
    checkboxes[2].checked = false;
    await checkboxes[2].dispatchEvent({ type: 'change' });
    assert.equal(doc.elements['close-btn'].textContent, 'Close 0 tabs');
    assert.equal(doc.elements['close-btn'].disabled, true);

    // Re-check second tab only, then confirm close
    checkboxes[1].checked = true;
    await checkboxes[1].dispatchEvent({ type: 'change' });
    assert.equal(doc.elements['close-btn'].textContent, 'Close 1 tab');
    assert.equal(doc.elements['close-btn'].disabled, false);

    await doc.elements['close-btn'].dispatchEvent({ type: 'click' });

    assert.deepEqual(removedBatches, [[102]]);
    assert.deepEqual(controller.getState().matchedTabs.map((t) => t.id), [101, 103]);
    assert.equal(doc.elements['close-btn'].textContent, 'Close 2 tabs');
  });

  it('renders empty state when zero tabs match and tolerates stale tab removal errors', async () => {
    let openTabs = [
      { id: 201, title: 'Google A', url: 'https://www.google.com/a', pinned: false, groupId: -1 },
      { id: 202, title: 'Google B', url: 'https://www.google.com/b', pinned: false, groupId: -1 },
    ];
    const removeAttempts = [];
    const tabsApi = {
      async query() {
        return openTabs;
      },
      async remove(ids) {
        removeAttempts.push(ids);
        if (Array.isArray(ids)) {
          // Simulate batch failing because one tab already closed before click
          openTabs = openTabs.filter((tab) => tab.id !== 201);
          throw new Error('No tab with id: 201.');
        }
        if (ids === 201) {
          throw new Error('No tab with id: 201.');
        }
        openTabs = openTabs.filter((tab) => tab.id !== ids);
      },
    };
    const storage = createMemoryStorage();
    const doc = createFakeDocument();

    const controller = createPopupController({ tabsApi, storage, doc });
    await controller.init();
    await controller.confirmClose();

    assert.deepEqual(removeAttempts, [[201, 202], 201, 202]);
    assert.deepEqual(controller.getState().matchedTabs, []);
    assert.equal(doc.elements['empty-state'].hidden, false);
    assert.match(doc.elements['empty-state'].textContent, /no matching tabs/i);
    assert.equal(doc.elements['close-btn'].textContent, 'Close 0 tabs');
    assert.equal(doc.elements['close-btn'].disabled, true);
  });

  it('renders empty state immediately when initial window has zero matches and singular label for 1 match', async () => {
    const storage = createMemoryStorage();
    const emptyDoc = createFakeDocument();
    const emptyController = createPopupController({
      tabsApi: {
        async query() {
          return [{ id: 1, title: 'Docs', url: 'https://docs.google.com/document/d/1', pinned: false, groupId: -1 }];
        },
        async remove() {},
      },
      storage,
      doc: emptyDoc,
    });

    await emptyController.init();
    assert.equal(emptyDoc.elements['empty-state'].hidden, false);
    assert.match(emptyDoc.elements['empty-state'].textContent, /no matching tabs/i);
    assert.equal(emptyDoc.elements['close-btn'].textContent, 'Close 0 tabs');
    assert.equal(emptyDoc.elements['close-btn'].disabled, true);

    const oneMatchDoc = createFakeDocument();
    const oneController = createPopupController({
      tabsApi: {
        async query() {
          return [{ id: 2, title: 'Google', url: 'https://www.google.com/', pinned: false, groupId: -1 }];
        },
        async remove() {},
      },
      storage,
      doc: oneMatchDoc,
    });

    await oneController.init();
    assert.equal(oneMatchDoc.elements['empty-state'].hidden, true);
    assert.equal(oneMatchDoc.elements['close-btn'].textContent, 'Close 1 tab');
    assert.equal(oneMatchDoc.elements['close-btn'].disabled, false);
  });
});
