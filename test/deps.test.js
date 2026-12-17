'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { assertDependencies } = require('../scripts/lib/deps');

const NODE_MODULES = path.join(__dirname, '..', 'node_modules');

test('assertDependencies passes when nothing is required', () => {
  assert.doesNotThrow(() => assertDependencies({ pkgs: [] }));
});

test('assertDependencies throws with install guidance when a package is missing', () => {
  assert.throws(
    () => assertDependencies({ pkgs: ['definitely-not-installed-pkg-xyz'] }),
    (e) => /definitely-not-installed-pkg-xyz is not installed/.test(e.message) && /npm install/.test(e.detail),
  );
});

test('assertDependencies never creates node_modules or stamp files', () => {
  const existedBefore = fs.existsSync(NODE_MODULES);
  try { assertDependencies({ pkgs: ['definitely-not-installed-pkg-xyz'] }); } catch (_) { /* expected */ }
  assert.equal(fs.existsSync(NODE_MODULES), existedBefore);
});
