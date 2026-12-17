'use strict';

const path = require('path');
const fs = require('fs');

const SKILL_DIR = path.join(__dirname, '..', '..');

/**
 * Verifies that the required packages are installed. NEVER installs anything:
 * dependency installation is an explicit user step (`npm install` in the skill dir).
 * Only called AFTER argument validation and policy checks have passed.
 */
function assertDependencies({ pkgs }) {
  const paths = [SKILL_DIR, __dirname, process.cwd()];
  const missing = pkgs.filter((name) => {
    try { require.resolve(name, { paths }); return false; } catch (_) { return true; }
  });
  if (missing.length === 0) return;
  const e = new Error(`${missing.join(', ')} ${missing.length > 1 ? 'are' : 'is'} not installed.`);
  e.detail = `Review package.json, then install dependencies explicitly: cd ${SKILL_DIR} && npm install`;
  throw e;
}

/** Loads the first existing .env (explicit → cwd → skill dir). */
function loadEnv({ envFilePath, debugVar, tag }) {
  const candidates = [
    envFilePath,
    path.join(process.cwd(), '.env'),
    path.join(__dirname, '..', '..', '.env'),
  ].filter(Boolean);

  for (const p of candidates) {
    if (fs.existsSync(p)) {
      require('dotenv').config({ path: p });
      if (process.env[debugVar] === 'true') process.stderr.write(`[${tag}] Loaded .env from: ${p}\n`);
      return true;
    }
  }
  return false;
}

module.exports = { assertDependencies, loadEnv };
