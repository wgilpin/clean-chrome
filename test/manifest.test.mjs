import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, access } from 'node:fs/promises';
import { resolve } from 'node:path';

const EXTENSION_DIR = resolve(import.meta.dirname, '..', 'extension');

describe('AC-1: Extension manifest and module structure', () => {
  it('declares MV3 with tabs and storage permissions only and popup.html as default_popup', async () => {
    const raw = await readFile(resolve(EXTENSION_DIR, 'manifest.json'), 'utf8');
    const manifest = JSON.parse(raw);

    assert.equal(manifest.manifest_version, 3);
    assert.ok(typeof manifest.name === 'string' && manifest.name.length > 0);
    assert.ok(typeof manifest.version === 'string' && manifest.version.length > 0);
    assert.deepEqual(manifest.permissions, ['tabs', 'storage']);
    assert.equal(manifest.host_permissions, undefined);
    assert.equal(manifest.content_scripts, undefined);
    assert.equal(manifest.action?.default_popup, 'popup.html');
  });

  it('includes required popup assets and clean ES module imports', async () => {
    const requiredFiles = ['popup.html', 'popup.css', 'popup.js', 'matcher.js', 'store.js'];
    for (const file of requiredFiles) {
      await access(resolve(EXTENSION_DIR, file));
    }

    const html = await readFile(resolve(EXTENSION_DIR, 'popup.html'), 'utf8');
    assert.match(html, /<script[^>]+type="module"[^>]+src="popup\.js"/);
    assert.match(html, /<link[^>]+href="popup\.css"/);

    const [matcher, store, popup] = await Promise.all([
      import('../extension/matcher.js'),
      import('../extension/store.js'),
      import('../extension/popup.js'),
    ]);

    assert.equal(typeof matcher.validatePattern, 'function');
    assert.equal(typeof matcher.matchTabs, 'function');
    assert.equal(typeof store.loadKillList, 'function');
    assert.equal(typeof popup.createPopupController, 'function');
  });
});
