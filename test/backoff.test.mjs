// Unit tests for the clock's back-off and deleted-ticket handling (BUG-037). Run with: npm test

import test from 'node:test';
import assert from 'node:assert/strict';
import { RETRY_MS, backOff, decideScheduled, indexKeys, markGone, nextActionAt } from '../src/logic/schedule.js';
import { historyEvents } from '../src/logic/history.js';

const NOW = Date.UTC(2026, 11, 5, 6, 0, 0);
const iso = (ms) => new Date(ms).toISOString();
const waiting = { issueId: '501', issueKey: 'ITS-501', projectId: '1', state: 'waiting', dueAt: iso(NOW - 60000), closedAt: iso(NOW - 864e5) };
const failed = { ...waiting, state: 'failed', bounces: 1, level: 1, escalateAt: iso(NOW - 60000) };

test('backOff: after Jira did not answer, the step waits RETRY_MS instead of taking a slot every run', () => {
  assert.equal(decideScheduled({ check: waiting, now: NOW, enabled: true }), 'ask');
  const later = backOff(waiting, NOW);
  assert.equal(nextActionAt(later), iso(NOW + RETRY_MS));
  assert.equal(decideScheduled({ check: later, now: NOW, enabled: true }), 'none');
  assert.equal(decideScheduled({ check: later, now: NOW + RETRY_MS, enabled: true }), 'ask');
  assert.equal(indexKeys(later).todo, `todo#${iso(NOW + RETRY_MS)}#501`); // the queue key moves back too
  assert.equal(nextActionAt(backOff(failed, NOW)), iso(NOW + RETRY_MS));
});

test('backOff: an old retry time never makes a later step earlier', () => {
  const step = { ...waiting, dueAt: iso(NOW + 864e5), retryAt: iso(NOW) };
  assert.equal(nextActionAt(step), step.dueAt);
});

test('markGone: a deleted ticket leaves the queue; a fix that came back keeps its count', () => {
  const gone = markGone(waiting);
  assert.equal(gone.state, 'skipped');
  assert.equal(gone.skipReason, 'deleted');
  assert.equal(nextActionAt(gone), null);
  assert.equal(indexKeys(gone).todo, null);
  const ended = markGone(failed);
  assert.equal(ended.state, 'failed');
  assert.equal(ended.bounces, 1);
  assert.equal(ended.escalationEnded, 'ticket-deleted');
  assert.equal(nextActionAt(ended), null);
});

test('backOff writes no history record (a retry is not an event)', () => {
  assert.deepEqual(historyEvents(waiting, backOff(waiting, NOW)), []);
});
