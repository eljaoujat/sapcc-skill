#!/usr/bin/env node
'use strict';

/**
 * sapcc-skill – portal.js
 *
 * Cloud Portal (CCv2 DevOps) entry point, delegating to sapcc-portal-cli.
 * READ-ONLY BY DEFAULT: any write needs SAPCC_ALLOW_WRITE=true exported by the user's shell.
 * Production targets need --allow-prod; destructive actions need --confirm <target>.
 *
 *   node portal.js <resource> <action> [positional args] [--flags]
 *   node portal.js --help          full command list
 *   node portal.js ... --dry-run   show risk + required approvals, no credentials, no API call
 *   node portal.js --health-check
 *
 * Exit codes: 0 ok · 1 error · 2 usage error · 3 blocked by safety policy
 */

const path = require('path');
const { parseCli, describe, usageText } = require('./lib/portal-commands');
const { PolicyError } = require('./lib/errors');
const policyLib = require('./lib/policy');
const { print, fail } = require('./lib/cli');
const envCheck = require('./lib/env-check');

const DEFAULT_API_URL = 'https://portalapi.commerce.ondemand.com/v2';

function ok(data, extra = {}) { print({ success: true, ...extra, ...(data !== undefined ? { data } : {}) }); }

async function main() {
  // Snapshot the policy BEFORE any .env is loaded: a .env can never relax it.
  const policy = policyLib.readPolicy(process.env);
  const parsed = parseCli(process.argv.slice(2));

  if (parsed.kind === 'help') { console.log(parsed.def ? `Usage: node portal.js ${parsed.def.usage}` : usageText()); return; }

  // ── Phase 1: validation and policy (no install, no network) ──────────────
  const isCommand = parsed.kind === 'command';
  const action = isCommand ? describe(parsed) : null;
  const flags = parsed.flags;
  const violations = isCommand ? policyLib.evaluatePortalGuards(action, flags, policy) : [];

  if (flags['dry-run']) {
    ok(isCommand ? { command: parsed.key, ...action, violations, wouldBeBlocked: violations.length > 0 } : { command: 'health-check' }, { dryRun: true });
    return;
  }
  if (violations.length) throw new PolicyError(violations);

  // ── Phase 2: dependencies, credentials, endpoint policy ──────────────────
  const { assertDependencies, loadEnv } = require('./lib/deps');
  assertDependencies({ pkgs: ['sapcc-portal-cli', 'dotenv'] });
  const envLoaded = loadEnv({ envFilePath: flags['env-file'], debugVar: 'PORTAL_DEBUG', tag: 'sapcc-skill' });
  envCheck.assertConfigured(process.env, { label: 'Cloud Portal', names: envCheck.PORTAL_VARS, envLoaded });

  policyLib.assertAllowedUrl(process.env.PORTAL_API_URL || DEFAULT_API_URL, { label: 'PORTAL_API_URL', suffixes: ['commerce.ondemand.com'], policy });
  if (process.env.PORTAL_TOKEN_ENDPOINT) {
    policyLib.assertAllowedUrl(process.env.PORTAL_TOKEN_ENDPOINT, { label: 'PORTAL_TOKEN_ENDPOINT', suffixes: ['ondemand.com'], policy });
  }

  let createClient;
  try {
    ({ createClient } = require(require.resolve('sapcc-portal-cli', { paths: [__dirname, path.join(__dirname, '..'), process.cwd()] })));
  } catch (_) {
    const e = new Error('sapcc-portal-cli is not installed.');
    e.detail = `Install dependencies explicitly: cd ${path.join(__dirname, '..')} && npm install`;
    throw e;
  }

  let client;
  try { client = createClient({ envPath: flags['env-file'] }); } catch (e) {
    e.detail = 'Set PORTAL_SUBSCRIPTION_CODE, PORTAL_TOKEN_ENDPOINT, PORTAL_CLIENT_ID, PORTAL_CLIENT_SECRET and PORTAL_RESOURCE in your .env file (run scripts/setup.js for a guided checklist).';
    throw e;
  }

  // ── Phase 3: execution ───────────────────────────────────────────────────
  if (parsed.kind === 'health') {
    try { await client.listEnvironments({}); } catch (e) {
      const err = new Error(`Health check failed: ${e.message}`);
      err.detail = envCheck.connectionHint(e.message) || undefined;
      throw err;
    }
    ok(undefined, { message: 'Authentication successful', apiUrl: process.env.PORTAL_API_URL || DEFAULT_API_URL, subscriptionCode: process.env.PORTAL_SUBSCRIPTION_CODE, envLoaded });
    return;
  }

  if (parsed.def.lateEnvironments) {
    // Environment only known from the remote object (e.g. deployment decision): re-check guards.
    const environments = await parsed.def.lateEnvironments(client, parsed.positionals);
    const late = policyLib.evaluatePortalGuards({ ...action, environments }, flags, policy);
    if (late.length) throw new PolicyError(late);
  }

  let result;
  try { result = await parsed.def.run(client, parsed.positionals, parsed.flags); } catch (e) {
    const err = new Error(`Portal API error: ${e.message}`);
    err.detail = envCheck.connectionHint(e.message) || undefined;
    throw err;
  }
  ok(result);
}

main().catch(fail);
