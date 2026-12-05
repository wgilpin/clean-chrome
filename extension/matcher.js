/**
 * Pure pattern normalization, guardrails, and tab matching helpers.
 * @module matcher
 */

/**
 * Common two-label public suffixes that must not be used directly as `*.<suffix>` wildcards.
 * @type {Set<string>}
 */
const TWO_LABEL_PUBLIC_SUFFIXES = new Set([
  'co.uk', 'org.uk', 'me.uk', 'net.uk', 'ac.uk', 'gov.uk', 'ltd.uk', 'plc.uk', 'sch.uk',
  'com.au', 'net.au', 'org.au', 'edu.au', 'gov.au', 'asn.au', 'id.au',
  'co.nz', 'net.nz', 'org.nz', 'govt.nz', 'ac.nz',
  'co.jp', 'ne.jp', 'or.jp', 'ac.jp', 'go.jp',
  'co.kr', 'ne.kr', 'or.kr',
  'com.br', 'net.br', 'org.br',
  'com.cn', 'net.cn', 'org.cn', 'gov.cn',
  'com.hk', 'com.tw', 'com.sg', 'com.my',
  'co.in', 'net.in', 'org.in',
  'co.za', 'org.za',
  'com.mx', 'com.ar', 'com.tr', 'co.id', 'co.il',
  'com.ua', 'com.pl', 'com.es', 'com.pt', 'com.fr',
  'co.th', 'com.vn', 'com.ph', 'com.ng', 'co.ke',
  'uk.com', 'us.com', 'eu.com', 'de.com', 'gb.com',
]);

const HOST_LABEL_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

/**
 * @typedef {{ valid: true, pattern: string } | { valid: false, error: string }} ValidationResult
 * @typedef {{ id?: number, url?: string, pinned?: boolean, groupId?: number, title?: string }} TabLike
 * @typedef {{ pattern: string }} RuleLike
 */

/**
 * Validate and normalize a kill-list pattern.
 * Supports:
 * - Exact host: `www.google.com`
 * - Apex-inclusive subdomain wildcard: `*.telegraph.co.uk`
 * - Host + path glob: `docs.google.com/document/*`
 *
 * @param {string} raw
 * @returns {ValidationResult}
 */
export function validatePattern(raw) {
  const pattern = String(raw ?? '').trim().toLowerCase();

  if (!pattern) {
    return { valid: false, error: 'Pattern cannot be empty.' };
  }

  if (pattern.includes('://')) {
    return {
      valid: false,
      error: 'Remove the URL scheme (such as https://) and enter a domain pattern.',
    };
  }

  if (/\s/.test(pattern)) {
    return { valid: false, error: 'Pattern cannot contain spaces.' };
  }

  const slashIndex = pattern.indexOf('/');
  const hostPart = slashIndex === -1 ? pattern : pattern.slice(0, slashIndex);
  const pathPart = slashIndex === -1 ? null : pattern.slice(slashIndex);

  if (!hostPart || hostPart === '*' || hostPart === '*.*') {
    return {
      valid: false,
      error: 'Pattern is too broad; specify a concrete domain.',
    };
  }

  if (hostPart.includes(':')) {
    return {
      valid: false,
      error: 'Ports are not supported in domain patterns.',
    };
  }

  const isSubdomainWildcard = hostPart.startsWith('*.');
  const baseHost = isSubdomainWildcard ? hostPart.slice(2) : hostPart;

  if (baseHost.includes('*') || (!isSubdomainWildcard && hostPart.includes('*'))) {
    return {
      valid: false,
      error: 'Wildcards in hostnames must only appear as a leading "*." prefix.',
    };
  }

  if (isSubdomainWildcard && pathPart !== null) {
    return {
      valid: false,
      error: 'Wildcard subdomains cannot be combined with a path pattern.',
    };
  }

  const labels = baseHost.split('.');
  if (labels.length < 2 || labels.some((label) => !HOST_LABEL_RE.test(label))) {
    return {
      valid: false,
      error: 'Enter a valid domain such as www.google.com or *.telegraph.co.uk.',
    };
  }

  if (isSubdomainWildcard && TWO_LABEL_PUBLIC_SUFFIXES.has(baseHost)) {
    return {
      valid: false,
      error: `Pattern "*.${baseHost}" is too broad because "${baseHost}" is a public suffix.`,
    };
  }

  if (pathPart !== null && pathPart.includes('#')) {
    return {
      valid: false,
      error: 'URL fragments (#...) are not supported in path patterns.',
    };
  }

  return { valid: true, pattern };
}

/**
 * Match a string against a simple `*` glob pattern without regex.
 * @param {string} pattern
 * @param {string} value
 * @returns {boolean}
 */
function matchGlob(pattern, value) {
  const segments = pattern.split('*');
  if (segments.length === 1) {
    return value === pattern;
  }
  if (!value.startsWith(segments[0])) {
    return false;
  }

  let cursor = segments[0].length;
  for (let i = 1; i < segments.length - 1; i += 1) {
    const segment = segments[i];
    const index = value.indexOf(segment, cursor);
    if (index === -1) {
      return false;
    }
    cursor = index + segment.length;
  }

  const tail = segments[segments.length - 1];
  if (tail.length === 0) {
    return true;
  }
  return value.endsWith(tail) && value.length - tail.length >= cursor;
}

/**
 * Compile a validated rule pattern into a structured matcher.
 * @param {string} rawPattern
 * @returns {{ kind: 'exact' | 'wildcard' | 'path', host: string, path: string | null } | null}
 */
function compileRule(rawPattern) {
  const validation = validatePattern(rawPattern);
  if (!validation.valid) {
    return null;
  }

  const normalized = validation.pattern;
  const slashIndex = normalized.indexOf('/');
  if (slashIndex !== -1) {
    return {
      kind: 'path',
      host: normalized.slice(0, slashIndex),
      path: normalized.slice(slashIndex),
    };
  }

  if (normalized.startsWith('*.')) {
    return {
      kind: 'wildcard',
      host: normalized.slice(2),
      path: null,
    };
  }

  return {
    kind: 'exact',
    host: normalized,
    path: null,
  };
}

/**
 * Check whether a parsed HTTP(S) URL matches a compiled rule.
 * @param {URL} parsedUrl
 * @param {{ kind: 'exact' | 'wildcard' | 'path', host: string, path: string | null }} rule
 * @returns {boolean}
 */
function matchesRule(parsedUrl, rule) {
  const hostname = parsedUrl.hostname.toLowerCase();

  if (rule.kind === 'exact') {
    return hostname === rule.host;
  }

  if (rule.kind === 'wildcard') {
    return hostname === rule.host || hostname.endsWith(`.${rule.host}`);
  }

  if (hostname !== rule.host || rule.path === null) {
    return false;
  }

  const targetPath = rule.path.includes('?')
    ? `${parsedUrl.pathname}${parsedUrl.search}`
    : parsedUrl.pathname;
  return matchGlob(rule.path, targetPath);
}

/**
 * Parse a tab URL if it is an HTTP or HTTPS URL.
 * @param {string | undefined} rawUrl
 * @returns {URL | null}
 */
function parseHttpUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl) {
    return null;
  }
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Filter tabs matching any rule in the kill list.
 * Excludes pinned tabs and non-HTTP/HTTPS tabs; includes ungrouped and grouped tabs.
 * @param {TabLike[]} tabs
 * @param {RuleLike[]} rules
 * @returns {TabLike[]}
 */
export function matchTabs(tabs, rules) {
  if (!Array.isArray(tabs) || !Array.isArray(rules) || rules.length === 0) {
    return [];
  }

  const compiled = rules
    .map((rule) => compileRule(rule?.pattern))
    .filter((entry) => entry !== null);

  if (compiled.length === 0) {
    return [];
  }

  return tabs.filter((tab) => {
    if (!tab || tab.pinned === true) {
      return false;
    }
    const parsedUrl = parseHttpUrl(tab.url);
    if (!parsedUrl) {
      return false;
    }
    return compiled.some((rule) => matchesRule(parsedUrl, rule));
  });
}
