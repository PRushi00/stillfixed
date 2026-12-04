// Unit tests for src/logic/history.js (the tamper-evident history). Run with: npm test

import test from 'node:test';
import assert from 'node:assert/strict';
import { chainEvents, eventKey, GENESIS, historyEvents, verifyChain } from '../src/logic/history.js';

const T0 = Date.UTC(2026, 11, 1, 9, 0, 0);
const kinds = (events) => events.map((e) => e.kind);

const waiting = { issueId: '10001', closedAt: 'c1', dueAt: 'd1', state: 'waiting', level: 1 };
const asked = { ...waiting, state: 'asked', askedAt: 'a1' };

test('events: new warranty, ask, reminder, answer, unconfirmed', () => {
  assert.deepEqual(historyEvents(null, waiting), [{ kind: 'warranty-started', detail: { dueAt: 'd1' } }]);
  assert.deepEqual(kinds(historyEvents(waiting, asked)), ['asked']);
  assert.deepEqual(kinds(historyEvents(asked, { ...asked, remindedAt: 'r1' })), ['reminded']);
  assert.deepEqual(historyEvents(asked, { ...asked, state: 'partly' }), [{ kind: 'answered', detail: { answer: 'partly' } }]);
  assert.deepEqual(kinds(historyEvents(asked, { ...asked, state: 'unconfirmed' })), ['unconfirmed']);
});

test('events: an undone ask or reminder (Jira refused the comment) is recorded too', () => {
  assert.deepEqual(kinds(historyEvents(asked, waiting)), ['ask-undone']);
  assert.deepEqual(kinds(historyEvents({ ...asked, remindedAt: 'r1' }, asked)), ['reminder-undone']);
});

test('events: re-saving an unchanged check records nothing', () => {
  assert.deepEqual(historyEvents(asked, asked), []);
});

test('events: "No", then reopen with the first holder, then silence, re-route, stuck', () => {
  const failed = { ...asked, state: 'failed', bounces: 1 };
  assert.deepEqual(historyEvents(asked, failed), [{ kind: 'answered', detail: { answer: 'no' } }]);

  const held = { ...failed, reopened: true, followUpKey: null, holderId: 'fixer-1' };
  assert.deepEqual(historyEvents(failed, held), [
    { kind: 'reopened', detail: { reopened: true, followUpKey: null } },
    { kind: 'escalated', detail: { fromLevel: null, toLevel: 1, holderId: 'fixer-1' } },
  ]);

  const up = { ...held, level: 2, holderId: 'lead-1' };
  assert.deepEqual(historyEvents(held, up), [{ kind: 'escalated', detail: { fromLevel: 1, toLevel: 2, holderId: 'lead-1' } }]);

  const routed = { ...up, holderId: 'other-1', reroutedAt: 't' };
  assert.deepEqual(historyEvents(up, routed), [{ kind: 'rerouted', detail: { holderId: 'other-1' } }]);

  assert.deepEqual(historyEvents(routed, { ...routed, stuck: true }), [{ kind: 'stuck', detail: { level: 2 } }]);
  assert.deepEqual(historyEvents(routed, { ...routed, escalationEnded: 'project-off' }), [
    { kind: 'escalation-ended', detail: { reason: 'project-off' } },
  ]);
});

test('events: closing again after a failed fix starts a new warranty, nothing else', () => {
  const failed = { ...asked, state: 'failed', escalateAt: 'e', holderId: 'f' };
  assert.deepEqual(kinds(historyEvents(failed, { ...waiting, closedAt: 'c2' })), ['warranty-started']);
  assert.deepEqual(historyEvents(null, { ...waiting, state: 'skipped', skipReason: 'resolution' }), [
    { kind: 'skipped', detail: { reason: 'resolution' } },
  ]);
});

// Build a chain of n records the way saveCheck does, one save at a time.
const build = (n) => {
  let head = null;
  const records = [];
  for (let i = 0; i < n; i += 1) {
    const out = chainEvents({ head, events: [{ kind: `k${i}`, detail: { i } }], issueId: '10001', actorId: 'app', now: T0 + i });
    head = out.head;
    records.push(...out.records.map(([, r]) => r));
  }
  return { head, records };
};

test('chain: seq counts up, each record points at the one before, keys sort in order', () => {
  const { head, records } = build(3);
  assert.deepEqual(records.map((r) => r.seq), [1, 2, 3]);
  assert.equal(records[0].prevHash, GENESIS);
  assert.equal(records[1].prevHash, records[0].hash);
  assert.deepEqual(head, { seq: 3, hash: records[2].hash });
  assert.equal(eventKey('10001', 12), 'event#10001#000012');
});

test('chain: no events keeps the head as it was', () => {
  const { head } = build(2);
  assert.deepEqual(chainEvents({ head, events: [], issueId: '10001', actorId: 'app', now: T0 }), { head, records: [] });
  assert.deepEqual(chainEvents({ head: null, events: [], issueId: '1', actorId: 'app', now: T0 }), { head: null, records: [] });
});

test('verify: an intact chain verifies; no history at all verifies', () => {
  const { head, records } = build(4);
  assert.deepEqual(verifyChain(records, head), { verified: true, brokenAt: null });
  assert.deepEqual(verifyChain([], undefined), { verified: true, brokenAt: null });
});

test('verify: a changed record is caught at that record', () => {
  const { head, records } = build(4);
  const edited = records.map((r) => ({ ...r }));
  edited[1].detail = { i: 99 }; // someone changed what happened
  assert.deepEqual(verifyChain(edited, head), { verified: false, brokenAt: 2 });
});

test('verify: a deleted middle record, a deleted newest record, and reordering are caught', () => {
  const { head, records } = build(4);
  assert.deepEqual(verifyChain([records[0], records[2], records[3]], head), { verified: false, brokenAt: 2 });
  assert.deepEqual(verifyChain(records.slice(0, 3), head), { verified: false, brokenAt: 4 });
  assert.deepEqual(verifyChain([records[1], records[0], records[2], records[3]], head), { verified: false, brokenAt: 1 });
});

test('verify: a record rewritten with a fresh hash still breaks the next link', () => {
  const { head, records } = build(3);
  const forged = chainEvents({
    head: { seq: 1, hash: records[0].hash },
    events: [{ kind: 'answered', detail: { answer: 'yes' } }],
    issueId: '10001',
    actorId: 'app',
    now: T0,
  }).records[0][1];
  assert.deepEqual(verifyChain([records[0], forged, records[2]], head), { verified: false, brokenAt: 3 });
});

test('verify: a record read back from storage with its detail keys reordered still verifies', () => {
  const { head, records } = chainEvents({
    head: null,
    events: [{ kind: 'reopened', detail: { reopened: true, followUpKey: null } }],
    issueId: '10001',
    actorId: 'app',
    now: T0,
  });
  // Forge storage returned {followUpKey, reopened} for a record written as {reopened, followUpKey}.
  const readBack = records.map(([, r]) => ({ ...r, detail: { followUpKey: r.detail.followUpKey, reopened: r.detail.reopened } }));
  assert.deepEqual(verifyChain(readBack, head), { verified: true, brokenAt: null });
});

test('events: setting and clearing "workaround only" are recorded with the question date; a new close is not', () => {
  assert.deepEqual(historyEvents(waiting, { ...waiting, workaround: true, dueAt: 'd0' }), [
    { kind: 'workaround', detail: { workaround: true, dueAt: 'd0' } },
  ]);
  assert.deepEqual(kinds(historyEvents({ ...asked, workaround: true }, asked)), ['workaround']);
  assert.deepEqual(historyEvents({ ...waiting, workaround: true }, { ...waiting, workaround: true }), []);
  assert.deepEqual(kinds(historyEvents({ ...waiting, workaround: true }, { ...waiting, closedAt: 'c2' })), ['warranty-started']);
});
