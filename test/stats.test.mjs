// Unit tests for src/logic/stats.js (the team page numbers). Run with: npm test

import test from 'node:test';
import assert from 'node:assert/strict';
import { outcomeOf, teamStats } from '../src/logic/stats.js';

const row = (state, extra = {}) => ({
  issueId: String(Math.random()),
  state,
  bounces: 0,
  issueTypeId: '10005',
  issueType: 'Bug',
  fixerKind: 'person',
  closedAt: '2026-11-20T10:00:00.000Z',
  stuck: false,
  ...extra,
});

test('outcome: a fix that ever came back counts as came back, even if a later fix held', () => {
  assert.equal(outcomeOf(row('confirmed')), 'confirmed');
  assert.equal(outcomeOf(row('confirmed', { bounces: 1 })), 'cameBack');
  assert.equal(outcomeOf(row('failed', { bounces: 1 })), 'cameBack');
  assert.equal(outcomeOf(row('waiting', { bounces: 2 })), 'cameBack');
  assert.equal(outcomeOf(row('partly')), 'partly');
  assert.equal(outcomeOf(row('unconfirmed')), 'unconfirmed');
  assert.equal(outcomeOf(row('asked')), 'open');
  assert.equal(outcomeOf(row('skipped')), null);
});

test('overall counts and held %: confirmed out of the finished ones; open ones not counted in the %', () => {
  const stats = teamStats([
    row('confirmed'),
    row('confirmed'),
    row('failed', { bounces: 1, stuck: true }),
    row('unconfirmed'),
    row('waiting'),
    row('skipped'),
  ]);
  assert.deepEqual(stats.overall, {
    checked: 5,
    confirmed: 2,
    partly: 0,
    cameBack: 1,
    unconfirmed: 1,
    open: 1,
    heldPercent: 50,
  });
  assert.equal(stats.stuck, 1);
  assert.equal(stats.truncated, false);
});

test('people and AI agents side by side (SPEC 2.9)', () => {
  const stats = teamStats([
    row('confirmed', { fixerKind: 'person' }),
    row('failed', { fixerKind: 'person', bounces: 1 }),
    row('confirmed', { fixerKind: 'agent' }),
    row('confirmed', { fixerKind: 'agent' }),
    row('confirmed', { fixerKind: undefined }),
  ]);
  assert.equal(stats.byFixerKind.person.heldPercent, 50);
  assert.equal(stats.byFixerKind.agent.heldPercent, 100);
  assert.equal(stats.byFixerKind.unknown.checked, 1);
});

test('by issue type (largest first) and by month (oldest first)', () => {
  const stats = teamStats([
    row('confirmed', { issueTypeId: '1', issueType: 'Task', closedAt: '2026-12-02T00:00:00.000Z' }),
    row('confirmed', { closedAt: '2026-11-02T00:00:00.000Z' }),
    row('unconfirmed', { closedAt: '2026-11-03T00:00:00.000Z' }),
  ]);
  assert.deepEqual(stats.byIssueType.map((t) => [t.name, t.checked]), [['Bug', 2], ['Task', 1]]);
  assert.deepEqual(stats.byMonth.map((m) => [m.month, m.checked, m.heldPercent]), [['2026-11', 2, 50], ['2026-12', 1, 100]]);
});

test('nothing finished yet: held % is null, not 0 or NaN', () => {
  const stats = teamStats([row('waiting'), row('asked')], true);
  assert.equal(stats.overall.heldPercent, null);
  assert.equal(stats.truncated, true);
  assert.deepEqual(teamStats([]).overall.checked, 0);
});

test('BUG-008: a row saved without issueTypeId counts under the type with the same name, not a second row', () => {
  const stats = teamStats([
    row('confirmed', { issueTypeId: undefined, issueType: 'Bug' }), // old row, before issueTypeId was stored
    row('confirmed'),
    row('unconfirmed', { issueTypeId: undefined, issueType: 'Story' }), // no row with an id for this name
    row('confirmed', { issueTypeId: undefined, issueType: 'Task' }),
  ]);
  assert.deepEqual(
    stats.byIssueType.map((t) => [t.issueTypeId, t.name, t.checked]),
    [['10005', 'Bug', 2], ['name:Story', 'Story', 1], ['name:Task', 'Task', 1]]
  );
});

test('BUG-010: the stuck tickets are listed by issue id (oldest close first), not just counted', () => {
  const stats = teamStats([
    row('failed', { issueId: '2', bounces: 1, stuck: true, closedAt: '2026-11-25T00:00:00.000Z' }),
    row('failed', { issueId: '1', bounces: 1, stuck: true, closedAt: '2026-11-20T00:00:00.000Z' }),
    row('failed', { issueId: '3', bounces: 1, stuck: false }),
    row('confirmed', { issueId: '4' }),
  ]);
  assert.equal(stats.stuck, 2);
  assert.deepEqual(stats.stuckIssueIds, ['1', '2']);
});
