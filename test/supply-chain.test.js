'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const lock = JSON.parse(fs.readFileSync(path.join(ROOT, 'package-lock.json'), 'utf8'));

test('direct dependencies are exact-pinned (no ^ ~ * ranges)', () => {
  for (const [name, range] of Object.entries(pkg.dependencies)) {
    assert.match(range, /^\d+\.\d+\.\d+$/, `${name}: "${range}" is not an exact version`);
  }
});

test('lockfile root matches package.json and every package has an integrity hash', () => {
  assert.deepEqual(lock.packages[''].dependencies, pkg.dependencies);
  for (const [name, info] of Object.entries(lock.packages)) {
    if (name === '') continue;
    assert.ok(info.integrity, `${name} has no integrity hash`);
    assert.match(info.resolved, /^https:\/\/registry\.npmjs\.org\//, `${name} resolved outside the npm registry`);
  }
});

test('runtime scripts never invoke a package manager', () => {
  const dir = path.join(ROOT, 'scripts');
  const files = [];
  (function walk(d) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      e.isDirectory() ? walk(p) : p.endsWith('.js') && files.push(p);
    }
  }(dir));
  for (const f of files) {
    const src = fs.readFileSync(f, 'utf8');
    assert.ok(!/child_process/.test(src), `${path.relative(ROOT, f)} uses child_process`);
  }
});

test('documentation points to the current GitHub owner', () => {
  const stale = [];
  for (const f of ['README.md', 'README_AR.md', 'SKILL.md', 'CONTRIBUTING.md', 'AGENTS.md', 'package.json']) {
    const txt = fs.readFileSync(path.join(ROOT, f), 'utf8');
    if (/github(\.com\/|:)eljoujat\b|\/eljoujat\/sapcc-skill/.test(txt)) stale.push(f);
  }
  assert.deepEqual(stale, []);
});
