'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const ec = require('../scripts/lib/env-check');

const SETUP = path.join(__dirname, '..', 'scripts', 'setup.js');
const TEMPLATE = path.join(__dirname, '..', '.env.example');

test('isPlaceholder flags template values but not real ones', () => {
  assert.ok(ec.isPlaceholder('your_secure_password'));
  assert.ok(ec.isPlaceholder('https://backoffice.your-instance.commerce.ondemand.com'));
  assert.ok(ec.isPlaceholder('<password>'));
  assert.ok(!ec.isPlaceholder('admin'));
  assert.ok(!ec.isPlaceholder('https://backoffice.c1-acme-s1-public.model-t.cc.commerce.ondemand.com'));
  assert.ok(!ec.isPlaceholder('my-your-pass_123'));
});

test('inspectEnv reports missing / placeholder / ok and hides secret values', () => {
  const env = ec.inspectEnv({ HAC_URL: 'https://h.commerce.ondemand.com', HAC_USERNAME: 'svc', HAC_PASSWORD: 'S3cret!', PORTAL_CLIENT_ID: 'your_client_id' });
  assert.equal(env.hac.ready, true);
  assert.equal(env.portal.ready, false);
  const pwd = env.hac.vars.find((v) => v.name === 'HAC_PASSWORD');
  assert.equal(pwd.status, 'ok');
  assert.equal(pwd.value, undefined);
  assert.equal(env.hac.vars.find((v) => v.name === 'HAC_URL').value, 'https://h.commerce.ondemand.com');
  assert.equal(env.portal.vars.find((v) => v.name === 'PORTAL_CLIENT_ID').status, 'placeholder');
  assert.equal(env.portal.vars.find((v) => v.name === 'PORTAL_RESOURCE').status, 'missing');
});

test('parseEnvText handles comments, quotes and inline comments', () => {
  const out = ec.parseEnvText('# c\nA=1   # inline\nexport B="x y"\nC=\n');
  assert.deepEqual(out, { A: '1', B: 'x y', C: '' });
});

test('assertConfigured throws an actionable error and never leaks values', () => {
  assert.throws(
    () => ec.assertConfigured({ HAC_URL: 'https://a.your-instance.b', HAC_PASSWORD: 'TopSecret' }, { label: 'HAC', names: ec.HAC_VARS, envLoaded: true }),
    (e) => /HAC_URL \(placeholder\)/.test(e.message) && /HAC_USERNAME \(missing\)/.test(e.message)
      && !/TopSecret/.test(e.message + e.detail) && /setup\.js/.test(e.detail),
  );
  assert.doesNotThrow(() => ec.assertConfigured({ HAC_URL: 'https://h', HAC_USERNAME: 'u', HAC_PASSWORD: 'p' }, { label: 'HAC', names: ec.HAC_VARS }));
});

test('connectionHint maps known failures', () => {
  assert.match(ec.connectionHint('Impossible d\'extraire le token CSRF'), /endpoints list/);
  assert.match(ec.connectionHint('getaddrinfo ENOTFOUND x'), /Network error/);
  assert.match(ec.connectionHint('HTTP 401'), /Authentication refused/);
  assert.equal(ec.connectionHint('something else'), null);
});

function runSetup(cwd, args = []) {
  const clean = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(SAPCC_|HAC_|PORTAL_)/.test(k)));
  const r = spawnSync(process.execPath, [SETUP, ...args], { cwd, env: clean, encoding: 'utf8' });
  let json = null;
  try { json = JSON.parse(r.stdout); } catch (_) { /* human output */ }
  return { ...r, json };
}

test('setup.js --init creates .env (mode 600) from the template and never overwrites it', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sapcc-setup-'));
  const first = runSetup(dir, ['--init', '--json']);
  assert.equal(first.json.init.created, true);
  const target = path.join(dir, '.env');
  assert.equal(fs.readFileSync(target, 'utf8'), fs.readFileSync(TEMPLATE, 'utf8'));
  if (process.platform !== 'win32') assert.equal(fs.statSync(target).mode & 0o777, 0o600);

  fs.writeFileSync(target, 'HAC_URL=keep-me\n');
  const second = runSetup(dir, ['--init', '--json']);
  assert.equal(second.json.init.created, false);
  assert.equal(fs.readFileSync(target, 'utf8'), 'HAC_URL=keep-me\n');
});

test('setup.js reports template placeholders as not ready and gives next steps', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sapcc-setup-'));
  fs.copyFileSync(TEMPLATE, path.join(dir, '.env'));
  const r = runSetup(dir, ['--json']);
  assert.equal(r.status, 1);
  assert.equal(r.json.success, false);
  assert.equal(r.json.hac.vars.find((v) => v.name === 'HAC_PASSWORD').status, 'placeholder');
  assert.ok(r.json.nextSteps.some((s) => /HAC_URL/.test(s)));
  assert.ok(!r.stdout.includes('your_secure_password'));
});

test('setup.js never prints secret values', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sapcc-setup-'));
  fs.writeFileSync(path.join(dir, '.env'), 'HAC_URL=https://x.commerce.ondemand.com\nHAC_USERNAME=u\nHAC_PASSWORD=Sup3rSecretValue\n');
  const human = runSetup(dir);
  const json = runSetup(dir, ['--json']);
  assert.ok(!human.stdout.includes('Sup3rSecretValue') && !human.stderr.includes('Sup3rSecretValue'));
  assert.ok(!json.stdout.includes('Sup3rSecretValue'));
});

test('execute.js refuses template credentials before any network access', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sapcc-setup-'));
  fs.copyFileSync(TEMPLATE, path.join(dir, '.env'));
  const clean = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(SAPCC_|HAC_|PORTAL_)/.test(k)));
  const r = spawnSync(process.execPath, [path.join(__dirname, '..', 'scripts', 'execute.js'), '--health-check'], { cwd: dir, env: clean, encoding: 'utf8', timeout: 20000 });
  // Without installed deps the dependency error comes first; with deps the config error must.
  const json = JSON.parse(r.stdout);
  assert.equal(json.success, false);
  assert.match(json.error, /not installed|configuration incomplete/);
});
