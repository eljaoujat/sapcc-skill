#!/usr/bin/env node
'use strict';

/**
 * sapcc-skill – setup.js
 *
 * Setup checker and onboarding assistant. Read-only unless --init is given.
 *
 *   node setup.js                 human-readable checklist
 *   node setup.js --json          machine-readable report (for agents)
 *   node setup.js --init          create .env from .env.example if absent (never overwrites)
 *   node setup.js --env-file <p>  inspect / initialise this .env instead of ./.env
 *
 * Secret values are never printed. Exit code: 0 = ready (HAC and/or Portal usable), 1 = not ready.
 */

const path = require('path');
const fs = require('fs');
const envCheck = require('./lib/env-check');

const skillDir = path.dirname(__dirname);
const argv = process.argv.slice(2);
const asJson = argv.includes('--json');
const doInit = argv.includes('--init');
const envFlagIdx = argv.indexOf('--env-file');
const explicitEnv = envFlagIdx >= 0 ? argv[envFlagIdx + 1] : undefined;
if (envFlagIdx >= 0 && !explicitEnv) {
  console.error('--env-file requires a path');
  process.exit(2);
}

const TEMPLATE = path.join(skillDir, '.env.example');
const MIN_NODE_MAJOR = 18;

function checkNode() {
  const [major] = process.versions.node.split('.').map(Number);
  return { ok: major >= MIN_NODE_MAJOR, version: process.version };
}

function checkPackage(name) {
  const paths = [skillDir, process.cwd()];
  try {
    const pkgPath = require.resolve(`${name}/package.json`, { paths });
    return { name, ok: true, version: require(pkgPath).version };
  } catch (_) {
    try {
      require.resolve(name, { paths });
      return { name, ok: true, version: null };
    } catch (_e) {
      return { name, ok: false };
    }
  }
}

/** Resolution order identical to the CLIs: explicit → cwd → skill dir. */
function locateEnvFile() {
  const candidates = [explicitEnv, path.join(process.cwd(), '.env'), path.join(skillDir, '.env')].filter(Boolean);
  return candidates.find((p) => fs.existsSync(p)) || null;
}

/** Creates the .env from the template. Never overwrites. Restrictive permissions (secrets). */
function initEnvFile() {
  const target = path.resolve(explicitEnv || path.join(process.cwd(), '.env'));
  if (fs.existsSync(target)) return { created: false, path: target, reason: 'already exists (left untouched)' };
  fs.copyFileSync(TEMPLATE, target, fs.constants.COPYFILE_EXCL);
  try { fs.chmodSync(target, 0o600); } catch (_) { /* best effort (e.g. Windows) */ }
  return { created: true, path: target };
}

function buildNextSteps({ node, packages, envFile, env, ready }) {
  const steps = [];
  if (!node.ok) steps.push(`Install Node.js >= ${MIN_NODE_MAJOR}.`);
  if (packages.some((p) => !p.ok)) {
    steps.push(`Dependencies are missing. After reviewing package.json, ask the user to approve, then run: cd ${skillDir} && npm install`);
  }
  if (!envFile) {
    steps.push(`No .env found. Create it from the template: node ${path.join(skillDir, 'scripts/setup.js')} --init (or cp ${TEMPLATE} ./.env), then ask the user to fill it.`);
  }
  const incomplete = (label, section) => {
    const todo = section.vars.filter((v) => v.status !== 'ok');
    if (todo.length) steps.push(`${label}: fill ${todo.map((v) => `${v.name} (${v.status})`).join(', ')} in ${envFile || '.env'}. Secrets must be typed by the user directly into the file.`);
  };
  if (envFile) {
    incomplete('HAC (Groovy/FlexSearch)', env.hac);
    incomplete('Cloud Portal', env.portal);
  }
  if (ready) {
    steps.push('Verify connectivity: node scripts/execute.js --health-check and/or node scripts/portal.js --health-check');
  } else if (envFile && !env.hac.ready && env.portal.ready) {
    steps.push('Portal is configured. To find the correct HAC_URL: node scripts/portal.js endpoints list <environmentCode>. See references/setup-guide.md.');
  } else if (envFile) {
    steps.push('After editing .env, re-run: node scripts/setup.js (see references/setup-guide.md for where to find each value).');
  }
  return steps;
}

function collect() {
  const node = checkNode();
  const packages = ['sapcc-hac-client', 'sapcc-portal-cli', 'dotenv'].map(checkPackage);
  const envFile = locateEnvFile();
  const env = envCheck.inspectEnv(envFile ? envCheck.parseEnvText(fs.readFileSync(envFile, 'utf8')) : {});
  const ready = node.ok && packages.every((p) => p.ok) && Boolean(envFile) && (env.hac.ready || env.portal.ready);
  return { node, packages, envFile, env, ready };
}

const ICON = { ok: '✔', missing: '✘', placeholder: '⚠' };

function printHuman(report, init, steps) {
  const { node, packages, envFile, env, ready } = report;
  console.log('\n🔍  Checking sapcc-skill setup...\n');
  console.log(`  ${node.ok ? '✔' : '✘'}  Node.js ${node.version}${node.ok ? '' : ` (>= ${MIN_NODE_MAJOR} required)`}`);
  for (const p of packages) console.log(`  ${p.ok ? '✔' : '✘'}  ${p.name}${p.version ? ` v${p.version}` : ''}${p.ok ? '' : ' (not installed)'}`);
  if (init) console.log(`  ${init.created ? '✔' : 'ℹ'}  .env ${init.created ? `created at ${init.path} (mode 600)` : `${init.path}: ${init.reason}`}`);
  console.log(`  ${envFile ? '✔' : '✘'}  .env ${envFile ? `found at ${envFile}` : 'not found'}`);
  if (envFile) {
    for (const [label, section] of [['HAC', env.hac], ['Cloud Portal', env.portal]]) {
      console.log(`\n  ${label} ${section.ready ? '(ready)' : '(incomplete)'}`);
      for (const v of section.vars) {
        const shown = v.status === 'ok' ? (v.secret ? '***' : v.value) : v.status;
        console.log(`    ${ICON[v.status]}  ${v.name} = ${shown}`);
      }
    }
  }
  console.log('');
  if (ready) console.log('✅  Ready.' + (env.hac.ready && env.portal.ready ? '' : ` Only ${env.hac.ready ? 'HAC' : 'Cloud Portal'} is configured.`));
  else console.error('❌  Not ready yet.');
  if (steps.length) {
    console.log('\nNext steps:');
    steps.forEach((s, i) => console.log(`  ${i + 1}. ${s}`));
  }
  console.log('');
}

function main() {
  const init = doInit ? initEnvFile() : null;
  const report = collect();
  const steps = buildNextSteps(report);
  if (asJson) {
    const { node, packages, envFile, env, ready } = report;
    console.log(JSON.stringify({ success: ready, node, packages, envFile, hac: env.hac, portal: env.portal, init, nextSteps: steps }, null, 2));
  } else {
    printHuman(report, init, steps);
  }
  if (!report.ready) process.exitCode = 1;
}

try { main(); } catch (e) {
  console.error(asJson ? JSON.stringify({ success: false, error: e.message }) : `Setup failed: ${e.message}`);
  process.exit(1);
}
