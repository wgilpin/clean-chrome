/**
 * Popup sweep preview controller and DOM entrypoint.
 * @module popup
 */

import { matchTabs, validatePattern } from './matcher.js';
import { addRule, loadKillList, removeRule, updateRule } from './store.js';

/**
 * @typedef {{ id?: number, title?: string, url?: string, active?: boolean, pinned?: boolean, groupId?: number }} TabLike
 * @typedef {{ id: string, pattern: string, createdAt: number }} Rule
 * @typedef {{ query: (queryInfo: { currentWindow: boolean }) => Promise<TabLike[]>, remove: (tabIds: number | number[]) => Promise<void> }} TabsApi
 * @typedef {{ matchedTabs: TabLike[], checkedIds: Set<number>, rules: Rule[], activeHost: string | null, editingRuleId: string | null, ruleError: string, isBusy: boolean, errorMessage: string }} PopupState
 */

/**
 * Extract a valid exact host from an HTTP/HTTPS tab, or null for non-web pages.
 * @param {TabLike | null | undefined} tab
 * @returns {string | null}
 */
export function extractActiveHost(tab) {
  const rawUrl = tab?.url || '';
  if (!rawUrl) {
    return null;
  }
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    const validation = validatePattern(parsed.hostname);
    return validation.valid ? validation.pattern : null;
  } catch {
    return null;
  }
}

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
    rules: [],
    activeHost: null,
    editingRuleId: null,
    ruleError: '',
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
      quickKillBtn: doc.getElementById('quick-kill-btn'),
      tabList: doc.getElementById('tab-list'),
      emptyState: doc.getElementById('empty-state'),
      closeBtn: doc.getElementById('close-btn'),
      statusMessage: doc.getElementById('status-message'),
      addRuleForm: doc.getElementById('add-rule-form'),
      ruleInput: doc.getElementById('rule-input'),
      addRuleBtn: doc.getElementById('add-rule-btn'),
      ruleError: doc.getElementById('rule-error'),
      ruleList: doc.getElementById('rule-list'),
      rulesEmptyState: doc.getElementById('rules-empty-state'),
    };
  }

  function renderRuleError() {
    const els = getElements();
    if (!els?.ruleError) {
      return;
    }
    els.ruleError.textContent = state.ruleError;
    els.ruleError.hidden = !state.ruleError;
  }

  function renderSummary() {
    const els = getElements();
    if (!els) {
      return;
    }

    if (els.quickKillBtn) {
      if (state.activeHost) {
        els.quickKillBtn.textContent = `Add ${state.activeHost} & close all`;
        els.quickKillBtn.disabled = state.isBusy;
      } else {
        els.quickKillBtn.textContent = 'Unavailable on non-web page';
        els.quickKillBtn.disabled = true;
      }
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

    renderRules();
    renderSummary();
  }

  function createRuleRow(rule) {
    const item = doc.createElement('li');
    item.className = 'rule-item';
    item.dataset.ruleId = rule.id;

    if (state.editingRuleId === rule.id) {
      const editInput = doc.createElement('input');
      editInput.type = 'text';
      editInput.className = 'rule-edit-input';
      editInput.value = rule.pattern;
      editInput.addEventListener('keydown', (event) => {
        if (event?.key === 'Enter') {
          event?.preventDefault?.();
          return editRule(rule.id, editInput.value);
        }
        if (event?.key === 'Escape') {
          state.editingRuleId = null;
          state.ruleError = '';
          renderRules();
        }
        return undefined;
      });

      const saveBtn = doc.createElement('button');
      saveBtn.type = 'button';
      saveBtn.className = 'rule-save-btn';
      saveBtn.textContent = 'Save';
      saveBtn.addEventListener('click', () => editRule(rule.id, editInput.value));

      const cancelBtn = doc.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'rule-cancel-btn';
      cancelBtn.textContent = 'Cancel';
      cancelBtn.addEventListener('click', () => {
        state.editingRuleId = null;
        state.ruleError = '';
        renderRules();
      });

      item.append(editInput, saveBtn, cancelBtn);
      return item;
    }

    const patternEl = doc.createElement('span');
    patternEl.className = 'rule-pattern';
    patternEl.textContent = rule.pattern;

    const editBtn = doc.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'rule-edit-btn';
    editBtn.textContent = 'Edit';
    editBtn.addEventListener('click', () => {
      state.editingRuleId = rule.id;
      state.ruleError = '';
      renderRules();
    });

    const deleteBtn = doc.createElement('button');
    deleteBtn.type = 'button';
    deleteBtn.className = 'rule-delete-btn';
    deleteBtn.textContent = 'Delete';
    deleteBtn.addEventListener('click', () => deleteRule(rule.id));

    item.append(patternEl, editBtn, deleteBtn);
    return item;
  }

  function renderRules() {
    const els = getElements();
    if (!els) {
      return;
    }

    const hasRules = state.rules.length > 0;
    if (els.rulesEmptyState) {
      els.rulesEmptyState.hidden = hasRules;
    }

    if (els.ruleList) {
      const rows = state.rules.map((rule) => createRuleRow(rule));
      els.ruleList.replaceChildren(...rows);
    }

    renderRuleError();
  }

  function bindStaticListeners() {
    if (listenersBound) {
      return;
    }
    const els = getElements();
    if (els?.closeBtn) {
      els.closeBtn.addEventListener('click', () => confirmClose());
    }
    if (els?.quickKillBtn) {
      els.quickKillBtn.addEventListener('click', () => quickKillActiveHost());
    }
    if (els?.addRuleForm) {
      els.addRuleForm.addEventListener('submit', (event) => {
        event?.preventDefault?.();
        return addNewRule(els.ruleInput?.value ?? '');
      });
    }
    if (els?.ruleInput) {
      els.ruleInput.addEventListener('input', () => {
        if (state.ruleError) {
          state.ruleError = '';
          renderRuleError();
        }
      });
    }
    listenersBound = true;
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

    const activeTab = windowTabs.find((tab) => tab?.active === true) ?? null;
    state.activeHost = extractActiveHost(activeTab);
    state.rules = killList.rules;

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
   * Save the active tab's exact host and immediately close all matching non-pinned tabs in this window.
   * @returns {Promise<PopupState>}
   */
  async function quickKillActiveHost() {
    const host = state.activeHost;
    if (!host || state.isBusy) {
      return getState();
    }

    state.isBusy = true;
    renderSummary();

    try {
      await addRule(host, storage);
      const windowTabs = await tabsApi.query({ currentWindow: true });
      const tabsToClose = matchTabs(windowTabs, [{ pattern: host }]);
      const idsToClose = tabsToClose
        .map((tab) => tab.id)
        .filter((id) => typeof id === 'number');
      await removeTabsSafely(tabsApi, idsToClose);
    } finally {
      state.isBusy = false;
    }

    return refresh();
  }

  /**
   * Validate a rule pattern, persist it, and surface guardrail or storage errors inline.
   * @param {string} rawPattern
   * @param {(pattern: string) => Promise<unknown>} persist
   * @param {string} fallbackError
   * @returns {Promise<boolean>}
   */
  async function persistValidatedPattern(rawPattern, persist, fallbackError) {
    const validation = validatePattern(rawPattern);
    if (!validation.valid) {
      state.ruleError = validation.error;
      renderRuleError();
      return false;
    }

    try {
      await persist(validation.pattern);
    } catch (error) {
      state.ruleError = error instanceof Error ? error.message : fallbackError;
      renderRuleError();
      return false;
    }

    return true;
  }

  /**
   * Validate and add a new rule pattern, then refresh the popup preview and rules list.
   * @param {string} rawPattern
   * @returns {Promise<PopupState>}
   */
  async function addNewRule(rawPattern) {
    if (state.isBusy) {
      return getState();
    }
    const saved = await persistValidatedPattern(
      rawPattern,
      (pattern) => addRule(pattern, storage),
      'Unable to save rule.',
    );
    if (!saved) {
      return getState();
    }

    state.ruleError = '';
    const els = getElements();
    if (els?.ruleInput) {
      els.ruleInput.value = '';
    }
    return refresh();
  }

  /**
   * Validate and save an updated rule pattern, then refresh the popup preview and rules list.
   * @param {string} id
   * @param {string} rawPattern
   * @returns {Promise<PopupState>}
   */
  async function editRule(id, rawPattern) {
    if (state.isBusy) {
      return getState();
    }
    const saved = await persistValidatedPattern(
      rawPattern,
      (pattern) => updateRule(id, pattern, storage),
      'Unable to update rule.',
    );
    if (!saved) {
      return getState();
    }

    state.editingRuleId = null;
    state.ruleError = '';
    return refresh();
  }

  /**
   * Delete a rule by id and refresh the popup preview and rules list.
   * @param {string} id
   * @returns {Promise<PopupState>}
   */
  async function deleteRule(id) {
    if (state.isBusy) {
      return getState();
    }
    await removeRule(id, storage);
    if (state.editingRuleId === id) {
      state.editingRuleId = null;
    }
    state.ruleError = '';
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
      rules: [...state.rules],
      activeHost: state.activeHost,
      editingRuleId: state.editingRuleId,
      ruleError: state.ruleError,
      isBusy: state.isBusy,
      errorMessage: state.errorMessage,
    };
  }

  return {
    init,
    refresh,
    toggleTab,
    confirmClose,
    quickKillActiveHost,
    addNewRule,
    editRule,
    deleteRule,
    getState,
  };
}

if (typeof document !== 'undefined') {
  const controller = createPopupController();
  controller.init();
}
