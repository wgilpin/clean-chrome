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
    value: '',
    checked: false,
    disabled: false,
    hidden: false,
    dataset: {},
    children: [],
    focus() {},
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
        await handler({ target: this, preventDefault() {}, ...event });
      }
    },
  };
  return el;
}

function createFakeDocument() {
  const elements = {
    'quick-kill-btn': createFakeElement('button', 'quick-kill-btn'),
    'tab-list': createFakeElement('ul', 'tab-list'),
    'empty-state': createFakeElement('p', 'empty-state'),
    'close-btn': createFakeElement('button', 'close-btn'),
    'status-message': createFakeElement('p', 'status-message'),
    'add-rule-form': createFakeElement('form', 'add-rule-form'),
    'rule-input': createFakeElement('input', 'rule-input'),
    'add-rule-btn': createFakeElement('button', 'add-rule-btn'),
    'rule-error': createFakeElement('p', 'rule-error'),
    'rule-list': createFakeElement('ul', 'rule-list'),
    'rules-empty-state': createFakeElement('p', 'rules-empty-state'),
  };
  elements['quick-kill-btn'].disabled = true;
  elements['empty-state'].hidden = true;
  elements['close-btn'].disabled = true;
  elements['rule-error'].hidden = true;
  elements['rules-empty-state'].hidden = true;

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

function findByClass(node, className) {
  const out = [];
  const classes = String(node.className || '').split(/\s+/).filter(Boolean);
  if (classes.includes(className)) {
    out.push(node);
  }
  for (const child of node.children ?? []) {
    out.push(...findByClass(child, className));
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

describe('Epic 02 AC-1 & AC-2: Quick-kill active domain', () => {
  it('AC-1: saves exact active host, closes all non-pinned matching tabs, leaves pinned untouched, and refreshes preview', async () => {
    let openTabs = [
      { id: 1, title: 'Doc 1', url: 'https://docs.google.com/document/d/123', active: true, pinned: false, groupId: -1 },
      { id: 2, title: 'Doc 2', url: 'https://docs.google.com/spreadsheets/d/456', active: false, pinned: false, groupId: 1 },
      { id: 3, title: 'Pinned Doc', url: 'https://docs.google.com/document/d/pinned', active: false, pinned: true, groupId: -1 },
      { id: 4, title: 'Search', url: 'https://www.google.com/search?q=clean', active: false, pinned: false, groupId: -1 },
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
    const storage = createMemoryStorage();
    const doc = createFakeDocument();

    const controller = createPopupController({ tabsApi, storage, doc });
    await controller.init();

    assert.equal(doc.elements['quick-kill-btn'].disabled, false);
    assert.equal(doc.elements['quick-kill-btn'].textContent, 'Add docs.google.com & close all');

    await doc.elements['quick-kill-btn'].dispatchEvent({ type: 'click' });

    const stored = await storage.get(STORAGE_KEY);
    const savedPatterns = stored[STORAGE_KEY].rules.map((r) => r.pattern);
    assert.deepEqual(savedPatterns, ['www.google.com', 'docs.google.com']);
    assert.deepEqual(removedBatches, [[1, 2]]);
    assert.deepEqual(openTabs.map((t) => t.id), [3, 4]);
    assert.deepEqual(controller.getState().matchedTabs.map((t) => t.id), [4]);

    // Repeat quick-kill when docs.google.com is already saved still closes new tabs without creating duplicate rules
    openTabs.push({ id: 5, title: 'Doc 3', url: 'https://docs.google.com/document/d/789', active: true, pinned: false, groupId: -1 });
    openTabs = openTabs.map((t) => ({ ...t, active: t.id === 5 }));
    await controller.refresh();
    await doc.elements['quick-kill-btn'].dispatchEvent({ type: 'click' });

    const storedAfterRepeat = await storage.get(STORAGE_KEY);
    assert.deepEqual(
      storedAfterRepeat[STORAGE_KEY].rules.map((r) => r.pattern),
      ['www.google.com', 'docs.google.com'],
    );
    assert.deepEqual(removedBatches[1], [5]);
  });

  it('AC-2: disables quick-kill with a clear non-web-page label on chrome:// and about:blank and cannot add a rule', async () => {
    for (const url of ['chrome://extensions', 'about:blank']) {
      const storage = createMemoryStorage({
        [STORAGE_KEY]: { schemaVersion: 1, initialized: true, rules: [] },
      });
      const doc = createFakeDocument();
      const removed = [];
      const controller = createPopupController({
        tabsApi: {
          async query() {
            return [{ id: 9, title: 'System', url, active: true, pinned: false, groupId: -1 }];
          },
          async remove(ids) {
            removed.push(ids);
          },
        },
        storage,
        doc,
      });

      await controller.init();

      assert.equal(doc.elements['quick-kill-btn'].disabled, true, `Expected disabled for ${url}`);
      assert.match(doc.elements['quick-kill-btn'].textContent, /non-web page/i);

      await doc.elements['quick-kill-btn'].dispatchEvent({ type: 'click' });
      await controller.quickKillActiveHost();

      const stored = await storage.get(STORAGE_KEY);
      assert.deepEqual(stored[STORAGE_KEY].rules, []);
      assert.deepEqual(removed, []);
    }
  });
});

describe('Epic 02 AC-3: Rules editor add, edit, and guardrail errors', () => {
  it('adds *.telegraph.co.uk via rules form, refreshes preview immediately, and shows inline error without saving on unsafe patterns', async () => {
    const openTabs = [
      { id: 1, title: 'Google', url: 'https://www.google.com/search?q=1', active: true, pinned: false, groupId: -1 },
      { id: 2, title: 'Telegraph Apex', url: 'https://telegraph.co.uk/', active: false, pinned: false, groupId: -1 },
      { id: 3, title: 'Telegraph News', url: 'https://www.telegraph.co.uk/news/1', active: false, pinned: false, groupId: 2 },
    ];
    const storage = createMemoryStorage();
    const doc = createFakeDocument();
    const controller = createPopupController({
      tabsApi: {
        async query() {
          return openTabs;
        },
        async remove() {},
      },
      storage,
      doc,
    });

    await controller.init();

    // Initial seeded rule rendered, preview matches only Google tab
    assert.deepEqual(
      findByClass(doc.elements['rule-list'], 'rule-pattern').map((el) => el.textContent),
      ['www.google.com'],
    );
    assert.deepEqual(controller.getState().matchedTabs.map((t) => t.id), [1]);

    // Unsafe patterns must show inline error without saving
    for (const unsafe of ['*.co.uk', '*']) {
      doc.elements['rule-input'].value = unsafe;
      await doc.elements['add-rule-form'].dispatchEvent({ type: 'submit' });

      assert.equal(doc.elements['rule-error'].hidden, false);
      assert.ok(doc.elements['rule-error'].textContent.length > 0);
      const stored = await storage.get(STORAGE_KEY);
      assert.deepEqual(stored[STORAGE_KEY].rules.map((r) => r.pattern), ['www.google.com']);
    }

    // Valid wildcard pattern adds, clears error + input, and immediately refreshes preview
    doc.elements['rule-input'].value = '  *.Telegraph.co.uk ';
    await doc.elements['add-rule-form'].dispatchEvent({ type: 'submit' });

    assert.equal(doc.elements['rule-error'].hidden, true);
    assert.equal(doc.elements['rule-error'].textContent, '');
    assert.equal(doc.elements['rule-input'].value, '');
    assert.deepEqual(
      findByClass(doc.elements['rule-list'], 'rule-pattern').map((el) => el.textContent),
      ['www.google.com', '*.telegraph.co.uk'],
    );
    assert.deepEqual(controller.getState().matchedTabs.map((t) => t.id), [1, 2, 3]);
    assert.equal(doc.elements['close-btn'].textContent, 'Close 3 tabs');
  });

  it('edits an existing rule inline, refreshes preview immediately, and rejects unsafe edits inline without saving', async () => {
    const openTabs = [
      { id: 10, title: 'Docs', url: 'https://docs.google.com/document/d/1', active: true, pinned: false, groupId: -1 },
      { id: 11, title: 'Sheets', url: 'https://docs.google.com/spreadsheets/d/1', active: false, pinned: false, groupId: -1 },
    ];
    const storage = createMemoryStorage({
      [STORAGE_KEY]: {
        schemaVersion: 1,
        initialized: true,
        rules: [{ id: 'rule-1', pattern: 'docs.google.com/spreadsheets/*', createdAt: 1 }],
      },
    });
    const doc = createFakeDocument();
    const controller = createPopupController({
      tabsApi: {
        async query() {
          return openTabs;
        },
        async remove() {},
      },
      storage,
      doc,
    });

    await controller.init();
    assert.deepEqual(controller.getState().matchedTabs.map((t) => t.id), [11]);

    // Enter edit mode on rule-1
    const editButtons = findByClass(doc.elements['rule-list'], 'rule-edit-btn');
    assert.equal(editButtons.length, 1);
    await editButtons[0].dispatchEvent({ type: 'click' });

    const editInputs = findByClass(doc.elements['rule-list'], 'rule-edit-input');
    assert.equal(editInputs.length, 1);
    assert.equal(editInputs[0].value, 'docs.google.com/spreadsheets/*');

    // Attempt invalid edit -> inline error, edit mode stays open, storage unchanged
    editInputs[0].value = '*.co.uk';
    const saveButtonsBefore = findByClass(doc.elements['rule-list'], 'rule-save-btn');
    await saveButtonsBefore[0].dispatchEvent({ type: 'click' });

    assert.equal(doc.elements['rule-error'].hidden, false);
    assert.match(doc.elements['rule-error'].textContent, /public suffix/i);
    assert.equal(findByClass(doc.elements['rule-list'], 'rule-edit-input').length, 1);
    const storedInvalid = await storage.get(STORAGE_KEY);
    assert.equal(storedInvalid[STORAGE_KEY].rules[0].pattern, 'docs.google.com/spreadsheets/*');

    // Save valid edit -> updates storage, closes edit mode, clears error, refreshes preview
    const editInputsRetry = findByClass(doc.elements['rule-list'], 'rule-edit-input');
    editInputsRetry[0].value = 'docs.google.com/document/*';
    const saveButtonsRetry = findByClass(doc.elements['rule-list'], 'rule-save-btn');
    await saveButtonsRetry[0].dispatchEvent({ type: 'click' });

    assert.equal(doc.elements['rule-error'].hidden, true);
    assert.equal(findByClass(doc.elements['rule-list'], 'rule-edit-input').length, 0);
    assert.deepEqual(
      findByClass(doc.elements['rule-list'], 'rule-pattern').map((el) => el.textContent),
      ['docs.google.com/document/*'],
    );
    assert.deepEqual(controller.getState().matchedTabs.map((t) => t.id), [10]);
  });
});

describe('Epic 02 AC-4: Deleting rules without resurrection', () => {
  it('removes a deleted rule including www.google.com immediately, updates preview, and does not resurrect on reload', async () => {
    const openTabs = [
      { id: 1, title: 'Google', url: 'https://www.google.com/search?q=1', active: true, pinned: false, groupId: -1 },
      { id: 2, title: 'Telegraph', url: 'https://www.telegraph.co.uk/news/1', active: false, pinned: false, groupId: -1 },
    ];
    const storage = createMemoryStorage();
    const doc = createFakeDocument();
    const tabsApi = {
      async query() {
        return openTabs;
      },
      async remove() {},
    };

    const controller = createPopupController({ tabsApi, storage, doc });
    await controller.init();
    await controller.addNewRule('*.telegraph.co.uk');

    assert.deepEqual(controller.getState().matchedTabs.map((t) => t.id), [1, 2]);
    assert.deepEqual(
      findByClass(doc.elements['rule-list'], 'rule-pattern').map((el) => el.textContent),
      ['www.google.com', '*.telegraph.co.uk'],
    );

    // Delete www.google.com (first rule)
    const deleteButtons = findByClass(doc.elements['rule-list'], 'rule-delete-btn');
    assert.equal(deleteButtons.length, 2);
    await deleteButtons[0].dispatchEvent({ type: 'click' });

    const storedAfterFirstDelete = await storage.get(STORAGE_KEY);
    assert.deepEqual(
      storedAfterFirstDelete[STORAGE_KEY].rules.map((r) => r.pattern),
      ['*.telegraph.co.uk'],
    );
    assert.deepEqual(
      findByClass(doc.elements['rule-list'], 'rule-pattern').map((el) => el.textContent),
      ['*.telegraph.co.uk'],
    );
    assert.deepEqual(controller.getState().matchedTabs.map((t) => t.id), [2]);
    assert.equal(doc.elements['close-btn'].textContent, 'Close 1 tab');

    // Delete last remaining rule
    const remainingDeleteButtons = findByClass(doc.elements['rule-list'], 'rule-delete-btn');
    await remainingDeleteButtons[0].dispatchEvent({ type: 'click' });

    assert.equal(doc.elements['rules-empty-state'].hidden, false);
    assert.deepEqual(controller.getState().matchedTabs, []);
    assert.equal(doc.elements['close-btn'].textContent, 'Close 0 tabs');

    // Reload fresh popup controller against the same storage: www.google.com must NOT resurrect
    const reloadedDoc = createFakeDocument();
    const reloadedController = createPopupController({ tabsApi, storage, doc: reloadedDoc });
    await reloadedController.init();

    assert.deepEqual(reloadedController.getState().rules, []);
    assert.equal(reloadedDoc.elements['rules-empty-state'].hidden, false);
    assert.deepEqual(reloadedController.getState().matchedTabs, []);
  });
});
