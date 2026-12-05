import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { validatePattern, matchTabs } from '../extension/matcher.js';

describe('AC-4: Pattern normalization and guardrails', () => {
  it('normalizes trimmed lowercase valid patterns', () => {
    assert.deepEqual(validatePattern('  WWW.Google.COM  '), {
      valid: true,
      pattern: 'www.google.com',
    });
    assert.deepEqual(validatePattern(' *.Telegraph.CO.UK '), {
      valid: true,
      pattern: '*.telegraph.co.uk',
    });
    assert.deepEqual(validatePattern('Docs.Google.com/Document/*'), {
      valid: true,
      pattern: 'docs.google.com/document/*',
    });
    assert.deepEqual(validatePattern('news.bbc.co.uk/sport'), {
      valid: true,
      pattern: 'news.bbc.co.uk/sport',
    });
  });

  it('rejects overly broad patterns, public suffixes, schemes, empty inputs, and invalid wildcards', () => {
    const invalidInputs = [
      '',
      '   ',
      '*',
      '*.*',
      '*.com',
      '*.org',
      '*.net',
      '*.co.uk',
      '*.org.uk',
      '*.com.au',
      '*google*',
      'foo.*.com',
      '*example.com',
      'www.google.*',
      'https://www.google.com',
      'http://telegraph.co.uk',
      '*.com/path/*',
      'localhost',
      'foo..bar.com',
    ];

    for (const input of invalidInputs) {
      const result = validatePattern(input);
      assert.equal(result.valid, false, `Expected "${input}" to be rejected`);
      assert.equal(typeof result.error, 'string', `Expected error message for "${input}"`);
      assert.ok(result.error.length > 0, `Expected non-empty error message for "${input}"`);
    }
  });
});

describe('AC-3: Tab matching for exact hosts, apex-inclusive wildcards, and path globs', () => {
  it('matches ungrouped and grouped non-pinned HTTP/HTTPS tabs while excluding pinned and internal tabs', () => {
    const rules = [
      { pattern: 'www.google.com' },
      { pattern: '*.telegraph.co.uk' },
      { pattern: 'docs.google.com/document/*' },
    ];

    const tabs = [
      { id: 1, url: 'https://www.google.com/search?q=test', pinned: false, groupId: -1 },
      { id: 2, url: 'https://www.google.com/maps', pinned: false, groupId: 0 },
      { id: 3, url: 'https://www.google.com/search?q=pinned', pinned: true, groupId: -1 },
      { id: 4, url: 'https://telegraph.co.uk/', pinned: false, groupId: 3 },
      { id: 5, url: 'https://www.telegraph.co.uk/news/1', pinned: false, groupId: -1 },
      { id: 6, url: 'http://sport.telegraph.co.uk/football', pinned: false, groupId: 2 },
      { id: 7, url: 'https://docs.google.com/document/d/1', pinned: false, groupId: -1 },
      { id: 8, url: 'https://docs.google.com/spreadsheets/d/1', pinned: false, groupId: -1 },
      { id: 9, url: 'chrome://extensions', pinned: false, groupId: -1 },
      { id: 10, url: 'about:blank', pinned: false, groupId: -1 },
      { id: 11, url: 'https://mytelegraph.co.uk/news', pinned: false, groupId: -1 },
      { id: 12, url: 'https://telegraph.co.uk.evil.com/', pinned: false, groupId: -1 },
      { id: 13, url: 'https://mail.google.com/mail/u/0', pinned: false, groupId: -1 },
    ];

    const matched = matchTabs(tabs, rules);
    assert.deepEqual(
      matched.map((tab) => tab.id),
      [1, 2, 4, 5, 6, 7],
    );
  });

  it('matches host + path globs without matching siblings or duplicating multi-rule hits', () => {
    const rules = [
      { pattern: 'docs.google.com/document/*' },
      { pattern: 'docs.google.com/document/d/*' },
      { pattern: 'example.org/blog/2026' },
    ];

    const tabs = [
      { id: 21, url: 'https://docs.google.com/document/d/abc', pinned: false, groupId: -1 },
      { id: 22, url: 'https://docs.google.com/document/', pinned: false, groupId: -1 },
      { id: 23, url: 'https://docs.google.com/doc', pinned: false, groupId: -1 },
      { id: 24, url: 'https://example.org/blog/2026', pinned: false, groupId: -1 },
      { id: 25, url: 'https://example.org/blog/2026/extra', pinned: false, groupId: -1 },
      { id: 26, url: 'chrome-extension://id/popup.html', pinned: false, groupId: -1 },
      { id: 27, url: '', pinned: false, groupId: -1 },
    ];

    const matched = matchTabs(tabs, rules);
    assert.deepEqual(
      matched.map((tab) => tab.id),
      [21, 22, 24],
    );
  });
});
