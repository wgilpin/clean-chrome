/**
 * Local storage wrapper for Clean Chrome kill-list state.
 * @module store
 */

import { validatePattern } from './matcher.js';

/** @type {string} */
export const STORAGE_KEY = 'killList';

/** @type {string} */
export const DEFAULT_RULE_PATTERN = 'www.google.com';

/**
 * @typedef {{ id: string, pattern: string, createdAt: number }} Rule
 * @typedef {{ schemaVersion: number, initialized: boolean, rules: Rule[] }} KillListState
 * @typedef {{ get: (keys?: string | string[] | null) => Promise<Record<string, any>>, set: (items: Record<string, any>) => Promise<void> }} StorageArea
 */

/**
 * Resolve the Chrome local storage area when not injected.
 * @returns {StorageArea}
 */
function getDefaultStorage() {
  const local = globalThis.chrome?.storage?.local;
  if (!local) {
    throw new Error('chrome.storage.local is unavailable');
  }
  return local;
}

/**
 * Generate a unique rule identifier.
 * @returns {string}
 */
function createRuleId() {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return `rule-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

/**
 * Validate and normalize a rule pattern, throwing on guardrail violations.
 * @param {string} rawPattern
 * @returns {string}
 */
function requireValidPattern(rawPattern) {
  const result = validatePattern(rawPattern);
  if (!result.valid) {
    throw new Error(result.error);
  }
  return result.pattern;
}

/**
 * Load kill-list state from storage, seeding default rule once on first run.
 * @param {StorageArea} [storage]
 * @returns {Promise<KillListState>}
 */
export async function loadKillList(storage = getDefaultStorage()) {
  const result = await storage.get(STORAGE_KEY);
  const existing = result?.[STORAGE_KEY];

  if (!existing || existing.initialized !== true) {
    /** @type {KillListState} */
    const seeded = {
      schemaVersion: 1,
      initialized: true,
      rules: [
        {
          id: createRuleId(),
          pattern: DEFAULT_RULE_PATTERN,
          createdAt: Date.now(),
        },
      ],
    };
    await storage.set({ [STORAGE_KEY]: seeded });
    return seeded;
  }

  return {
    schemaVersion: existing.schemaVersion ?? 1,
    initialized: true,
    rules: Array.isArray(existing.rules) ? existing.rules : [],
  };
}

/**
 * Persist kill-list state to storage.
 * @param {KillListState} state
 * @param {StorageArea} [storage]
 * @returns {Promise<KillListState>}
 */
export async function saveKillList(state, storage = getDefaultStorage()) {
  /** @type {KillListState} */
  const next = {
    schemaVersion: 1,
    initialized: true,
    rules: Array.isArray(state.rules) ? state.rules : [],
  };
  await storage.set({ [STORAGE_KEY]: next });
  return next;
}

/**
 * Add a rule pattern to the persisted kill list.
 * @param {string} rawPattern
 * @param {StorageArea} [storage]
 * @returns {Promise<KillListState>}
 */
export async function addRule(rawPattern, storage = getDefaultStorage()) {
  const pattern = requireValidPattern(rawPattern);

  const state = await loadKillList(storage);
  if (state.rules.some((rule) => rule.pattern.toLowerCase() === pattern)) {
    return state;
  }

  /** @type {Rule} */
  const rule = {
    id: createRuleId(),
    pattern,
    createdAt: Date.now(),
  };

  return saveKillList({ ...state, rules: [...state.rules, rule] }, storage);
}

/**
 * Update an existing rule pattern by id.
 * @param {string} id
 * @param {string} rawPattern
 * @param {StorageArea} [storage]
 * @returns {Promise<KillListState>}
 */
export async function updateRule(id, rawPattern, storage = getDefaultStorage()) {
  const pattern = requireValidPattern(rawPattern);

  const state = await loadKillList(storage);
  const index = state.rules.findIndex((rule) => rule.id === id);
  if (index === -1) {
    throw new Error(`Rule not found: ${id}`);
  }

  const duplicateExists = state.rules.some(
    (rule) => rule.id !== id && rule.pattern.toLowerCase() === pattern,
  );
  const rules = duplicateExists
    ? state.rules.filter((rule) => rule.id !== id)
    : state.rules.map((rule) => (rule.id === id ? { ...rule, pattern } : rule));
  return saveKillList({ ...state, rules }, storage);
}

/**
 * Remove a rule by id from the persisted kill list.
 * @param {string} id
 * @param {StorageArea} [storage]
 * @returns {Promise<KillListState>}
 */
export async function removeRule(id, storage = getDefaultStorage()) {
  const state = await loadKillList(storage);
  const rules = state.rules.filter((rule) => rule.id !== id);
  return saveKillList({ ...state, rules }, storage);
}
