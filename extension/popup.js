/**
 * Popup sweep preview controller and DOM entrypoint.
 * @module popup
 */

import { matchTabs } from './matcher.js';
import { loadKillList } from './store.js';

/**
 * @typedef {{ id?: number, title?: string, url?: string, pinned?: boolean, groupId?: number }} TabLike
 * @typedef {{ query: (queryInfo: { currentWindow: boolean }) => Promise<TabLike[]>, remove: (tabIds: number | number[]) => Promise<void> }} TabsApi
 * @typedef {{ matchedTabs: TabLike[], checkedIds: Set<number>, isBusy: boolean, errorMessage: string }} PopupState
 */

/**
 * Format the primary sweep button label for a checked tab count.
 * @param {number} count
 * @returns {string}
 */
export function formatCloseLabel(count) {
  return count === 1 ? 'Close 1 tab' : `Close ${count} tabs`;
}

/**
 * Safely close a batch of tab IDs, tolerating stale/already-closed tabs.
 * @param {TabsApi} tabsApi
 * @param {number[]} tabIds
 * @returns {Promise<void>}
 */
async function removeTabsSafely(tabsApi, tabIds) {
  if (tabIds.length === 0) {
    return;
  }
  try {
    await tabsApi.remove(tabIds);
  } catch {
    for (const id of tabIds) {
      try {
        await tabsApi.remove(id);
      } catch {
        // Ignore missing/already-closed tab errors.
      }
    }
  }
}

/**
 * Create a sweep preview popup controller.
 * @param {{ tabsApi?: TabsApi, storage?: { get: Function, set: Function }, doc?: Document | null }} [options]
 */
export function createPopupController(options = {}) {
  const tabsApi = options.tabsApi ?? globalThis.chrome?.tabs;
  const storage = options.storage;
  const doc = options.doc !== undefined
    ? options.doc
    : (typeof document !== 'undefined' ? document : null);

  /** @type {PopupState} */
  const state = {
    matchedTabs: [],
    checkedIds: new Set(),
    isBusy: false,
    errorMessage: '',
  };

  let listenersBound = false;
  /** @type {Map<number, any>} */
  const checkboxByTabId = new Map();

  function getElements() {
    if (!doc) {
      return null;
    }
    return {
      tabList: doc.getElementById('tab-list'),
      emptyState: doc.getElementById('empty-state'),
      closeBtn: doc.getElementById('close-btn'),
      statusMessage: doc.getElementById('status-message'),
    };
  }

  function renderSummary() {
    const els = getElements();
    if (!els) {
      return;
    }

    const checkedCount = state.checkedIds.size;
    if (els.closeBtn) {
      els.closeBtn.textContent = formatCloseLabel(checkedCount);
      els.closeBtn.disabled = state.isBusy || checkedCount === 0;
    }
    if (els.statusMessage) {
      if (state.errorMessage) {
        els.statusMessage.textContent = state.errorMessage;
      } else {
        const count = state.matchedTabs.length;
        els.statusMessage.textContent = count === 1 ? '1 match' : `${count} matches`;
      }
    }
  }

  function createTabRow(tab) {
    const item = doc.createElement('li');
    item.className = 'tab-item';

    const label = doc.createElement('label');
    const checkbox = doc.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.checked = typeof tab.id === 'number' && state.checkedIds.has(tab.id);
    if (typeof tab.id === 'number') {
      checkboxByTabId.set(tab.id, checkbox);
    }
    checkbox.addEventListener('change', (event) => {
      if (typeof tab.id === 'number') {
        toggleTab(tab.id, Boolean(event.target?.checked));
      }
    });

    const meta = doc.createElement('div');
    meta.className = 'tab-meta';

    const title = doc.createElement('span');
    title.className = 'tab-title';
    title.textContent = tab.title || tab.url || 'Untitled tab';

    const url = doc.createElement('span');
    url.className = 'tab-url';
    url.textContent = tab.url || '';

    meta.append(title, url);
    label.append(checkbox, meta);
    item.append(label);
    return item;
  }

  function renderList() {
    const els = getElements();
    if (!els) {
      return;
    }

    const hasMatches = state.matchedTabs.length > 0;
    if (els.emptyState) {
      els.emptyState.hidden = hasMatches;
      if (!hasMatches) {
        els.emptyState.textContent = 'No matching tabs in this window.';
      }
    }

    if (els.tabList) {
      checkboxByTabId.clear();
      const rows = state.matchedTabs.map((tab) => createTabRow(tab));
      els.tabList.replaceChildren(...rows);
    }

    renderSummary();
  }

  function bindStaticListeners() {
    if (listenersBound) {
      return;
    }
    const els = getElements();
    if (els?.closeBtn) {
      els.closeBtn.addEventListener('click', () => confirmClose());
      listenersBound = true;
    }
  }

  /**
   * Reload kill-list rules and matching current-window tabs.
   * @returns {Promise<PopupState>}
   */
  async function refresh() {
    if (!tabsApi) {
      throw new Error('chrome.tabs API is unavailable');
    }

    const [killList, windowTabs] = await Promise.all([
      loadKillList(storage),
      tabsApi.query({ currentWindow: true }),
    ]);

    const matched = matchTabs(windowTabs, killList.rules);
    state.matchedTabs = matched;
    state.checkedIds = new Set(
      matched
        .map((tab) => tab.id)
        .filter((id) => typeof id === 'number'),
    );
    state.errorMessage = '';

    renderList();
    return getState();
  }

  /**
   * Initialize listeners and load the initial sweep preview.
   * @returns {Promise<PopupState>}
   */
  async function init() {
    bindStaticListeners();
    return refresh();
  }

  /**
   * Toggle a matched tab's checked status.
   * @param {number} tabId
   * @param {boolean} [checked]
   * @returns {PopupState}
   */
  function toggleTab(tabId, checked) {
    const nextChecked = checked !== undefined ? checked : !state.checkedIds.has(tabId);
    if (nextChecked) {
      state.checkedIds.add(tabId);
    } else {
      state.checkedIds.delete(tabId);
    }
    const checkbox = checkboxByTabId.get(tabId);
    if (checkbox) {
      checkbox.checked = nextChecked;
    }
    renderSummary();
    return getState();
  }

  /**
   * Close all currently checked tabs in the current window and refresh the preview.
   * @returns {Promise<PopupState>}
   */
  async function confirmClose() {
    const idsToClose = state.matchedTabs
      .map((tab) => tab.id)
      .filter((id) => typeof id === 'number' && state.checkedIds.has(id));

    if (idsToClose.length === 0 || state.isBusy) {
      return getState();
    }

    state.isBusy = true;
    renderSummary();

    try {
      await removeTabsSafely(tabsApi, idsToClose);
    } finally {
      state.isBusy = false;
    }

    return refresh();
  }

  /**
   * Return a snapshot of current controller state.
   * @returns {PopupState}
   */
  function getState() {
    return {
      matchedTabs: [...state.matchedTabs],
      checkedIds: new Set(state.checkedIds),
      isBusy: state.isBusy,
      errorMessage: state.errorMessage,
    };
  }

  return {
    init,
    refresh,
    toggleTab,
    confirmClose,
    getState,
  };
}

if (typeof document !== 'undefined') {
  const controller = createPopupController();
  controller.init();
}
