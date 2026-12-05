// Unit tests for src/logic/steps.js (what "Next step now" just did, BUG-034). Run with: npm test

import test from 'node:test';
import assert from 'node:assert/strict';
import { STEP_DONE, stepDone } from '../src/logic/steps.js';
import { decideEscalation } from '../src/logic/escalation.js';
import { DEFAULT_SETTINGS } from '../src/logic/settings.js';

// Every value tryItNext can return as `step`: tryItAction's actions, and for 'escalate' the ladder's decision.
const STEPS = ['ask', 'remind', 'unconfirm', 'escalate', 'stuck', 'active', 'ended', 'gone'];

test('stepDone: every step "Next step now" can take has its own sentence, never the bare "Done."', () => {
  for (const step of STEPS) {
    const { appearance, text } = stepDone(step);
    assert.equal(appearance, 'success', step);
    assert.match(text, /^Done: .+\.$/, step);
  }
  assert.equal(stepDone('stuck').text, 'Done: no update at the top level, so StillFixed stopped moving it up and marked it stuck.');
  assert.equal(stepDone('no-jira').appearance, 'warning'); // Jira did not answer: nothing changed
});

test('stepDone: the list covers every kind decideEscalation can return', () => {
  const now = Date.UTC(2026, 11, 5, 5, 0, 0);
  const base = { state: 'failed', level: 1, lastActivityAt: new Date(now - 864e5).toISOString(), followUpKey: 'ITS-2' };
  const kinds = new Set([
    decideEscalation({ check: base, now, activity: { updatedMs: 0, done: true }, settings: DEFAULT_SETTINGS }).kind,
    decideEscalation({ check: base, now, activity: { updatedMs: now, done: false }, settings: DEFAULT_SETTINGS }).kind,
    decideEscalation({ check: base, now, activity: { updatedMs: 0, done: false }, settings: DEFAULT_SETTINGS }).kind,
    decideEscalation({ check: { ...base, level: 9 }, now, activity: { updatedMs: 0, done: false }, settings: DEFAULT_SETTINGS }).kind,
  ]);
  assert.deepEqual([...kinds].sort(), ['active', 'ended', 'escalate', 'stuck']);
  for (const kind of kinds) assert.ok(STEP_DONE[kind], kind);
});
