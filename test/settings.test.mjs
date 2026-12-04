// Unit tests for src/logic/settings.js. Run with: npm test

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_SETTINGS,
  hasPermission,
  isProjectAdmin,
  skipReasonFor,
  timingFor,
  validateSettings,
  withDefaults,
} from '../src/logic/settings.js';

const DAY = 24 * 60;
const valid = () => ({ ...DEFAULT_SETTINGS, waitDaysByIssueType: { 10004: 3 } });

test('defaults: switched on, 7-day wait, 3-day reminder gap, no testing wait', () => {
  assert.deepEqual(timingFor(undefined, '10004'), {
    waitMinutes: 7 * DAY,
    gapMinutes: 3 * DAY,
    silenceMinutes: 3 * DAY,
    testing: false,
  });
  assert.equal(withDefaults(null).enabled, true);
});

test('wait time is set per issue type, falling back to the project default', () => {
  const s = { ...DEFAULT_SETTINGS, defaultWaitDays: 14, waitDaysByIssueType: { 10004: 3 } };
  assert.equal(timingFor(s, '10004').waitMinutes, 3 * DAY);
  assert.equal(timingFor(s, '10005').waitMinutes, 14 * DAY);
});

test('the testing-only wait replaces both the wait and the reminder gap', () => {
  const s = { ...DEFAULT_SETTINGS, testingWaitMinutes: 5, waitDaysByIssueType: { 10004: 3 } };
  assert.deepEqual(timingFor(s, '10004'), { waitMinutes: 5, gapMinutes: 5, silenceMinutes: 5, testing: true });
});

test('a stored record missing newer fields gets their defaults', () => {
  assert.equal(withDefaults({ enabled: false }).reminderDays, 3);
  assert.equal(withDefaults({ enabled: false }).enabled, false);
});

test('skip rules: no requester, switched-off issue type, skipped resolution (any case)', () => {
  const s = { ...DEFAULT_SETTINGS, skipIssueTypeIds: ['10009'] };
  const base = { issueTypeId: '10004', resolution: 'Done', requesterId: 'r-1' };
  assert.equal(skipReasonFor(s, base), null);
  assert.equal(skipReasonFor(s, { ...base, requesterId: null }), 'no-requester');
  assert.equal(skipReasonFor(s, { ...base, issueTypeId: '10009' }), 'issue-type');
  assert.equal(skipReasonFor(s, { ...base, resolution: 'duplicate' }), 'resolution');
  assert.equal(skipReasonFor(s, { ...base, resolution: "Won't Do" }), 'resolution');
  assert.equal(skipReasonFor(s, { ...base, resolution: null }), null);
});

test('validateSettings accepts good settings and drops unknown fields', () => {
  const result = validateSettings({ ...valid(), isAdmin: true, skipResolutions: ['  Duplicate '] });
  assert.equal(result.ok, true);
  assert.equal('isAdmin' in result.settings, false);
  assert.deepEqual(result.settings.skipResolutions, ['Duplicate']);
});

test('validateSettings lists every bad field', () => {
  const result = validateSettings({
    ...valid(),
    enabled: 'yes',
    defaultWaitDays: 0,
    reminderDays: 2.5,
    waitDaysByIssueType: { 'not-an-id': 3 },
    skipIssueTypeIds: ['10004', 7],
    skipResolutions: [''],
    testingWaitMinutes: 61,
  });
  assert.deepEqual(result, {
    ok: false,
    fields: [
      'enabled',
      'defaultWaitDays',
      'reminderDays',
      'waitDaysByIssueType',
      'skipIssueTypeIds',
      'skipResolutions',
      'testingWaitMinutes',
    ],
  });
});

test('validateSettings refuses a missing payload and arrays posing as objects', () => {
  assert.equal(validateSettings(undefined).ok, false);
  assert.deepEqual(validateSettings({ ...valid(), waitDaysByIssueType: [] }).fields, ['waitDaysByIssueType']);
});

test('isProjectAdmin: project admin or Jira admin, nobody else', () => {
  const perms = (a, b) => ({ permissions: { ADMINISTER_PROJECTS: { havePermission: a }, ADMINISTER: { havePermission: b } } });
  assert.equal(isProjectAdmin(perms(true, false)), true);
  assert.equal(isProjectAdmin(perms(false, true)), true);
  assert.equal(isProjectAdmin(perms(false, false)), false);
  assert.equal(isProjectAdmin(null), false);
  assert.equal(isProjectAdmin({ permissions: { ADMINISTER_PROJECTS: { havePermission: 'true' } } }), false);
});

// --- Tier 2 settings: the ladder and the AI-agent list ----------------------

test('Tier 2 defaults: 3 silent days, level 2 = project lead, no level 3, no agents listed', () => {
  const d = withDefaults(null);
  assert.equal(d.silenceDays, 3);
  assert.equal(d.level2AccountId, null);
  assert.equal(d.level3AccountId, null);
  assert.deepEqual(d.agentAccountIds, []);
  assert.equal(timingFor({ ...DEFAULT_SETTINGS, silenceDays: 5 }, '1').silenceMinutes, 5 * DAY);
});

test('validateSettings checks the Tier 2 fields and keeps good ones', () => {
  const good = validateSettings({
    ...valid(),
    silenceDays: 2,
    level2AccountId: '557058:abc-123',
    level3AccountId: '5b10ac8d82e05b22cc7d4ef5',
    agentAccountIds: ['712020:agent-1'],
  });
  assert.equal(good.ok, true);
  assert.equal(good.settings.level3AccountId, '5b10ac8d82e05b22cc7d4ef5');
  assert.deepEqual(good.settings.agentAccountIds, ['712020:agent-1']);

  const bad = validateSettings({
    ...valid(),
    silenceDays: 31,
    level2AccountId: 'a#b',
    level3AccountId: 42,
    agentAccountIds: ['ok-1', 'not ok'],
  });
  assert.deepEqual(bad.fields, ['silenceDays', 'level2AccountId', 'level3AccountId', 'agentAccountIds']);
});

test('hasPermission reads one key and only a real true counts', () => {
  const body = { permissions: { BROWSE_PROJECTS: { havePermission: true }, ADMINISTER: { havePermission: 'true' } } };
  assert.equal(hasPermission(body, 'BROWSE_PROJECTS'), true);
  assert.equal(hasPermission(body, 'ADMINISTER'), false);
  assert.equal(hasPermission(null, 'BROWSE_PROJECTS'), false);
});

test('Tier 3: repeat window defaults to 30 days and must be 1-90 whole days', () => {
  assert.equal(withDefaults(null).repeatWindowDays, 30);
  assert.equal(validateSettings({ ...valid(), repeatWindowDays: 90 }).ok, true);
  assert.deepEqual(validateSettings({ ...valid(), repeatWindowDays: 0 }).fields, ['repeatWindowDays']);
  assert.deepEqual(validateSettings({ ...valid(), repeatWindowDays: 7.5 }).fields, ['repeatWindowDays']);
});

test('Tier 3: repeat-offender threshold defaults to 3 and must be 2-20', () => {
  assert.equal(withDefaults(null).offenderThreshold, 3);
  assert.equal(validateSettings({ ...valid(), offenderThreshold: 20 }).ok, true);
  assert.deepEqual(validateSettings({ ...valid(), offenderThreshold: 1 }).fields, ['offenderThreshold']);
});

test('Tier 3: hours per repeat defaults to 2, must be 0-40 whole hours, and survives the rebuild', () => {
  assert.equal(withDefaults(null).hoursPerRepeat, 2);
  assert.equal(validateSettings({ ...valid(), hoursPerRepeat: 0 }).settings.hoursPerRepeat, 0); // 0 = estimate off
  assert.equal(validateSettings({ ...valid(), hoursPerRepeat: 40 }).settings.hoursPerRepeat, 40);
  for (const bad of [41, -1, 1.5, '2', null]) {
    assert.deepEqual(validateSettings({ ...valid(), hoursPerRepeat: bad }).fields, ['hoursPerRepeat'], String(bad));
  }
});
