// What the screen can ask the backend to do (BUG-036). Run with: npm test
// No resolver may hurry a REAL ticket's warranty: only Try-it samples have
// "Next step now" (tryItNext refuses anything that is not a sample).

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const resolvers = readFileSync('src/resolvers/index.js', 'utf8');
const panel = readFileSync('src/frontend/index.jsx', 'utf8');
const defined = [...resolvers.matchAll(/resolver\.define\('([^']+)'/g)].map((m) => m[1]);

test('no "Ask now" on real tickets: no askNow resolver, no button calling it (BUG-036)', () => {
  assert.ok(defined.includes('tryItNext'));
  assert.equal(defined.includes('askNow'), false);
  assert.equal(/call\('askNow'|Ask now \(testing\)/.test(panel), false);
});

test('every resolver the panel calls exists', () => {
  const called = [...panel.matchAll(/call\('([^']+)'/g)].map((m) => m[1]);
  for (const name of new Set(called)) assert.ok(defined.includes(name), name);
});
