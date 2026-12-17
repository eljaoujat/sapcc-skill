'use strict';

/**
 * Pure helpers to inspect the skill configuration (.env) and to turn common
 * connection failures into actionable hints. No I/O, no network, never prints values
 * of secret variables.
 */

const HAC_VARS = Object.freeze(['HAC_URL', 'HAC_USERNAME', 'HAC_PASSWORD']);
const PORTAL_VARS = Object.freeze([
  'PORTAL_SUBSCRIPTION_CODE', 'PORTAL_TOKEN_ENDPOINT', 'PORTAL_CLIENT_ID', 'PORTAL_CLIENT_SECRET', 'PORTAL_RESOURCE',
]);
const SECRET_VARS = Object.freeze(new Set(['HAC_PASSWORD', 'PORTAL_CLIENT_SECRET']));

/** Values copied verbatim from .env.example that the user has not replaced yet. */
const PLACEHOLDER_RE = /^your[_-]|^<[^>]+>$|^changeme$|^x{3,}$|\.your-instance\./i;

function isPlaceholder(value) {
  return PLACEHOLDER_RE.test(String(value));
}

/** @returns {'ok'|'missing'|'placeholder'} */
function statusOf(value) {
  if (value === undefined || value === null || String(value).trim() === '') return 'missing';
  return isPlaceholder(value) ? 'placeholder' : 'ok';
}

/** Per-variable status. The value itself is exposed only for non-secret variables. */
function inspectVars(env, names) {
  return names.map((name) => {
    const status = statusOf(env[name]);
    const secret = SECRET_VARS.has(name);
    return { name, status, secret, ...(status === 'ok' && !secret ? { value: env[name] } : {}) };
  });
}

function inspectEnv(env) {
  const hac = inspectVars(env, HAC_VARS);
  const portal = inspectVars(env, PORTAL_VARS);
  return {
    hac: { ready: hac.every((v) => v.status === 'ok'), vars: hac },
    portal: { ready: portal.every((v) => v.status === 'ok'), vars: portal },
  };
}

/** Minimal .env parser (KEY=VALUE, quotes, `# comments`) used when dotenv is not installed yet. */
function parseEnvText(text) {
  const out = {};
  for (const raw of String(text).split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq < 1) continue;
    const key = line.slice(0, eq).replace(/^export\s+/, '').trim();
    let value = line.slice(eq + 1).trim();
    const quote = value[0];
    if ((quote === '"' || quote === "'") && value.lastIndexOf(quote) > 0) {
      value = value.slice(1, value.lastIndexOf(quote));
    } else {
      value = value.replace(/\s+#.*$/, '');
    }
    out[key] = value;
  }
  return out;
}

/**
 * Throws an actionable error when required variables are missing or still placeholders.
 * Runs BEFORE any network access so that template credentials are never sent anywhere.
 */
function assertConfigured(env, { label, names, envLoaded }) {
  const problems = inspectVars(env, names).filter((v) => v.status !== 'ok');
  if (problems.length === 0) return;
  const list = problems.map((v) => `${v.name} (${v.status})`).join(', ');
  const e = new Error(`${label} configuration incomplete: ${list}.`);
  e.detail = [
    envLoaded ? 'The .env file is loaded but incomplete.' : 'No .env file was found.',
    'Ask the user to fill the values (secrets must be typed by the user into the file, not pasted in chat).',
    'Run `node scripts/setup.js` for a guided checklist (add `--init` to create .env from the template).',
  ].join(' ');
  throw e;
}

/** Turns a HAC/Portal connection failure message into a next-step hint (or null). */
function connectionHint(message) {
  const m = String(message);
  if (/csrf/i.test(m)) {
    return 'HAC_URL does not serve the HAC login page (/hac/login). The host may be the wrong aspect '
      + '(e.g. backoffice vs admin) or the endpoint may restrict access (IP allowlist). '
      + 'List the exposed URLs with `node scripts/portal.js endpoints list <environmentCode>`, then ask the user to confirm HAC_URL '
      + '(see references/setup-guide.md).';
  }
  if (/ENOTFOUND|ECONNREFUSED|ETIMEDOUT|ECONNRESET|EAI_AGAIN/i.test(m)) {
    return 'Network error: check the host name in HAC_URL / PORTAL_*, VPN or proxy requirements, and endpoint IP allowlists.';
  }
  if (/\b401\b|\b403\b|unauthori[sz]ed|forbidden|authentication failed|invalid credentials/i.test(m)) {
    return 'Authentication refused: ask the user to verify the username/password (HAC) or client id/secret and resource (Portal) in .env, '
      + 'and that the account has the required role.';
  }
  return null;
}

module.exports = {
  HAC_VARS, PORTAL_VARS, SECRET_VARS,
  isPlaceholder, inspectVars, inspectEnv, parseEnvText, assertConfigured, connectionHint,
};
