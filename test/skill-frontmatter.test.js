'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

/**
 * `npx skills add` rejects a SKILL.md whose YAML front matter does not parse.
 * Unquoted single-line scalars must not contain ": " or " #" (YAML mapping / comment syntax).
 */
const raw = fs.readFileSync(path.join(__dirname, '..', 'SKILL.md'), 'utf8');
const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n/);

test('SKILL.md has a front matter block', () => {
  assert.ok(match, 'missing --- front matter ---');
});

test('front matter plain scalars are valid YAML', () => {
  const fields = {};
  for (const line of match[1].split(/\r?\n/)) {
    const m = line.match(/^([A-Za-z][\w-]*):(?: (.*))?$/);
    assert.ok(m, `unexpected front matter line: ${line}`);
    fields[m[1]] = m[2] || '';
    const value = m[2] || '';
    if (/^["'{[|>]/.test(value)) continue; // quoted / flow / block: different rules
    assert.ok(!value.includes(': '), `"${m[1]}" contains ": " in an unquoted value`);
    assert.ok(!/\s#/.test(value), `"${m[1]}" contains " #" in an unquoted value`);
  }
  assert.ok(fields.name && fields.description, 'name and description are required');
  assert.ok(fields.description.length <= 1024, 'description must be <= 1024 chars');
});

test('metadata is valid JSON (flow mapping)', () => {
  const line = match[1].split(/\r?\n/).find((l) => l.startsWith('metadata:'));
  assert.ok(line);
  assert.doesNotThrow(() => JSON.parse(line.slice('metadata:'.length).trim()));
});
