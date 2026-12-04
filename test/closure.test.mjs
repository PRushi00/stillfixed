// Unit tests for src/logic/closure.js.
// Run with:  npm test
// Uses Node's built-in test runner, so there is nothing extra to install.

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  decideOnUpdate,
  isDone,
  parseJiraDate,
  DEFAULT_WARRANTY_DAYS,
} from '../src/logic/closure.js';
import { DEFAULT_SETTINGS } from '../src/logic/settings.js';

const NOW = Date.UTC(2026, 10, 16, 9, 0, 0); // 16 Nov 2026, 09:00 UTC

// A small fake Jira issue. Only the fields our logic reads are included.
// `changedAt` is when the status last moved between categories, in Jira's format.
const makeIssue = (categoryKey, changedAt = '2026-11-16T08:58:00.000+0000') => ({
  id: '10001',
  key: 'IT-7',
  fields: {
    status: { name: 'Whatever', statusCategory: { key: categoryKey } },
    statuscategorychangedate: changedAt,
    project: { id: '10000' },
    issuetype: { name: 'Task' },
    reporter: { accountId: 'requester-1' },
    assignee: { accountId: 'fixer-1' },
  },
});

test('isDone looks at the status category, not the status name', () => {
  assert.equal(isDone(makeIssue('done').fields), true);
  assert.equal(isDone(makeIssue('indeterminate').fields), false);
  assert.equal(isDone(undefined), false);
});

test('parseJiraDate reads Jira timestamps with or without a colon in the zone', () => {
  const expected = Date.UTC(2026, 10, 16, 8, 58, 0);
  assert.equal(parseJiraDate('2026-11-16T08:58:00.000+0000'), expected);
  assert.equal(parseJiraDate('2026-11-16T08:58:00.000+00:00'), expected);
  // 14:28 in India (+05:30) is the same moment as 08:58 UTC.
  assert.equal(parseJiraDate('2026-11-16T14:28:00.000+0530'), expected);
  assert.ok(Number.isNaN(parseJiraDate(undefined)));
});

test('starts a warranty when a ticket moved into Done a moment ago', () => {
  const decision = decideOnUpdate({ issue: makeIssue('done'), existingCheck: null, now: NOW });

  assert.equal(decision.start, true);
  const { check } = decision;
  assert.equal(check.issueKey, 'IT-7');
  assert.equal(check.state, 'waiting');
  assert.equal(check.requesterId, 'requester-1');
  assert.equal(check.fixerId, 'fixer-1');
  // closedAt is the moment Jira recorded, not the moment our code happened to run.
  assert.equal(check.closedAt, '2026-11-16T08:58:00.000Z');

  // The question is due exactly DEFAULT_WARRANTY_DAYS after closing.
  const waitedMs = Date.parse(check.dueAt) - Date.parse(check.closedAt);
  assert.equal(waitedMs, DEFAULT_WARRANTY_DAYS * 24 * 60 * 60 * 1000);
});

test('does nothing when the ticket is not in a Done status', () => {
  const decision = decideOnUpdate({
    issue: makeIssue('indeterminate'),
    existingCheck: null,
    now: NOW,
  });
  assert.deepEqual(decision, { start: false, reason: 'not-done' });
});

test('does nothing when the ticket is already being tracked', () => {
  const decision = decideOnUpdate({
    issue: makeIssue('done'),
    existingCheck: { state: 'waiting' },
    now: NOW,
  });
  assert.deepEqual(decision, { start: false, reason: 'already-tracked' });
});

test('a ticket that failed, was reopened and is closed again gets a new warranty', () => {
  const decision = decideOnUpdate({
    issue: makeIssue('done'),
    existingCheck: { state: 'failed', bounces: 1, level: 1 },
    now: NOW,
  });
  assert.equal(decision.start, true);
  assert.equal(decision.check.state, 'waiting');
  assert.equal(decision.check.bounces, 1); // the earlier failure is remembered
});

test('does nothing for an old closed ticket that is merely being edited', () => {
  const decision = decideOnUpdate({
    issue: makeIssue('done', '2026-10-01T10:00:00.000+0000'), // closed weeks ago
    existingCheck: null,
    now: NOW,
  });
  assert.deepEqual(decision, { start: false, reason: 'closed-earlier' });
});

test('does nothing when Jira gives no usable status-change date', () => {
  const decision = decideOnUpdate({
    // null, not undefined: undefined would make makeIssue fall back to its
    // default date, and the test would no longer be testing a missing date.
    issue: makeIssue('done', null),
    existingCheck: null,
    now: NOW,
  });
  assert.deepEqual(decision, { start: false, reason: 'closed-earlier' });
});

// --- Tier 1: settings and skip rules -------------------------------------

const withFields = (extra) => {
  const issue = makeIssue('done');
  issue.fields = { ...issue.fields, issuetype: { id: '10004', name: 'Task' }, ...extra };
  return issue;
};

test('uses the wait time set for the issue type, and stores the reminder gap', () => {
  const settings = { ...DEFAULT_SETTINGS, waitDaysByIssueType: { 10004: 3 }, reminderDays: 2 };
  const { check } = decideOnUpdate({ issue: withFields({}), existingCheck: null, now: NOW, settings });
  assert.equal(Date.parse(check.dueAt) - Date.parse(check.closedAt), 3 * 24 * 60 * 60 * 1000);
  assert.equal(check.gapMinutes, 2 * 24 * 60);
  assert.equal(check.issueTypeId, '10004');
  assert.equal(check.testing, false);
});

test('the testing-only wait makes the question due minutes after closing', () => {
  const settings = { ...DEFAULT_SETTINGS, testingWaitMinutes: 5 };
  const { check } = decideOnUpdate({ issue: withFields({}), existingCheck: null, now: NOW, settings });
  assert.equal(Date.parse(check.dueAt) - Date.parse(check.closedAt), 5 * 60 * 1000);
  assert.equal(check.testing, true);
});

test('stores nothing when the project has switched the app off', () => {
  const settings = { ...DEFAULT_SETTINGS, enabled: false };
  assert.deepEqual(decideOnUpdate({ issue: withFields({}), existingCheck: null, now: NOW, settings }), {
    start: false,
    reason: 'project-off',
  });
});

test('a ticket closed as Duplicate is stored as skipped, never asked', () => {
  const decision = decideOnUpdate({
    issue: withFields({ resolution: { name: 'Duplicate' } }),
    existingCheck: null,
    now: NOW,
    settings: DEFAULT_SETTINGS,
  });
  assert.equal(decision.start, false);
  assert.equal(decision.reason, 'skip-resolution');
  assert.equal(decision.check.state, 'skipped');
  assert.equal(decision.check.skipReason, 'resolution');
});

test('an issue type the project switched off is skipped; so is a ticket with no reporter', () => {
  const settings = { ...DEFAULT_SETTINGS, skipIssueTypeIds: ['10004'] };
  assert.equal(decideOnUpdate({ issue: withFields({}), existingCheck: null, now: NOW, settings }).reason, 'skip-issue-type');
  assert.equal(
    decideOnUpdate({ issue: withFields({ reporter: null }), existingCheck: null, now: NOW, settings: DEFAULT_SETTINGS }).reason,
    'skip-no-requester'
  );
});

// --- Tier 2: what a new warranty records for the ladder and the team page ---

test('a new warranty records the silence period and whether a person or an AI agent fixed it', () => {
  const { check } = decideOnUpdate({ issue: makeIssue('done'), existingCheck: null, now: NOW });
  assert.equal(check.silenceMinutes, 3 * 24 * 60);
  assert.equal(check.fixerKind, 'person');

  const agentIssue = makeIssue('done');
  agentIssue.fields.assignee = { accountId: 'bot-1', accountType: 'app' };
  assert.equal(decideOnUpdate({ issue: agentIssue, existingCheck: null, now: NOW }).check.fixerKind, 'agent');

  const testing = { ...DEFAULT_SETTINGS, testingWaitMinutes: 5 };
  assert.equal(decideOnUpdate({ issue: makeIssue('done'), existingCheck: null, now: NOW, settings: testing }).check.silenceMinutes, 5);
});

test('closing again after a failed fix keeps the failure count and the level reached', () => {
  const existingCheck = { state: 'failed', bounces: 2, level: 3, stuck: true, holderId: 'boss-3' };
  const { check } = decideOnUpdate({ issue: makeIssue('done'), existingCheck, now: NOW });
  assert.equal(check.state, 'waiting');
  assert.equal(check.bounces, 2);
  assert.equal(check.level, 3);
  assert.equal(check.stuck, undefined); // the old ladder ends with the new warranty
  assert.equal(check.holderId, undefined);
});
