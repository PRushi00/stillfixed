// Unit tests for src/logic/tryit.js (Try-it mode, SPEC 3.7). Run with: npm test

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  pickCloseTransition,
  sampleIssueFields,
  sampleSettings,
  SAMPLE_LABEL,
  SAMPLE_MINUTES,
  tryItAction,
} from '../src/logic/tryit.js';
import { decideOnUpdate } from '../src/logic/closure.js';
import { DEFAULT_SETTINGS, timingFor } from '../src/logic/settings.js';
import { teamStats } from '../src/logic/stats.js';
import { teamRow } from '../src/logic/schedule.js';

const NOW = Date.UTC(2026, 11, 1, 9, 0, 0);

test('sample ticket fields: clearly marked as sample data, label only when asked', () => {
  const withLabel = sampleIssueFields({ projectId: '10000', issueTypeId: '10004', withLabel: true });
  assert.match(withLabel.summary, /^StillFixed sample: /);
  assert.deepEqual(withLabel.labels, [SAMPLE_LABEL]);
  assert.match(JSON.stringify(withLabel.description), /SAMPLE DATA/);
  // BUG-016: it must not claim the presser IS the fixer; a site rule may reassign it.
  assert.doesNotMatch(JSON.stringify(withLabel.description), /is both the requester and the fixer/);
  assert.match(JSON.stringify(withLabel.description), /treats the new assignee as the fixer/);
  assert.match(JSON.stringify(withLabel.description), /click the StillFixed button under the ticket's title/); // BUG-023
  assert.deepEqual(withLabel.project, { id: '10000' });
  assert.equal('labels' in sampleIssueFields({ projectId: '1', issueTypeId: '2', withLabel: false }), false);
});

test('sample settings: 1-minute timers, no skip rules, on even if the project is off', () => {
  const off = { ...DEFAULT_SETTINGS, enabled: false, skipIssueTypeIds: ['10004'], silenceDays: 9 };
  const s = sampleSettings(off);
  assert.equal(s.enabled, true);
  assert.deepEqual(s.skipIssueTypeIds, []);
  assert.deepEqual(s.skipResolutions, []);
  assert.deepEqual(timingFor(s, '10004'), {
    waitMinutes: SAMPLE_MINUTES,
    gapMinutes: SAMPLE_MINUTES,
    silenceMinutes: SAMPLE_MINUTES,
    testing: true,
  });
  assert.equal(off.enabled, false); // the project's own settings are not changed
});

test('a closed sample ticket gets a warranty marked sample, due a minute later, even when the project is off', () => {
  const issue = {
    id: '70001',
    key: 'ITS-7001',
    fields: {
      status: { statusCategory: { key: 'done' } },
      statuscategorychangedate: '2026-12-01T09:00:00.000+0000',
      project: { id: '10000' },
      issuetype: { id: '10004', name: 'Task' },
      reporter: { accountId: 'judge-1' },
      assignee: { accountId: 'judge-1' },
      resolution: { name: "Won't Do" }, // a skip rule would normally stop it
    },
  };
  const settings = sampleSettings({ ...DEFAULT_SETTINGS, enabled: false });
  const { start, check } = decideOnUpdate({ issue, existingCheck: null, now: NOW, settings, sample: true });
  assert.equal(start, true);
  assert.equal(check.sample, true);
  assert.equal(Date.parse(check.dueAt) - Date.parse(check.closedAt), 60 * 1000);
  // A normal ticket never carries the sample flag.
  assert.equal('sample' in decideOnUpdate({ issue, existingCheck: null, now: NOW }).check, false);
});

test('"Next step now": the step the clock would do next, without waiting', () => {
  assert.equal(tryItAction({ state: 'waiting' }), 'ask');
  assert.equal(tryItAction({ state: 'asked' }), 'remind');
  assert.equal(tryItAction({ state: 'asked', remindedAt: 'x' }), 'unconfirm');
  assert.equal(tryItAction({ state: 'failed', escalateAt: 'x' }), 'escalate');
  assert.equal(tryItAction({ state: 'failed', escalateAt: null, stuck: true }), 'none');
  for (const state of ['confirmed', 'partly', 'unconfirmed', 'skipped']) assert.equal(tryItAction({ state }), 'none');
  assert.equal(tryItAction(null), 'none');
});

test('closing: the first move that leads to a Done status', () => {
  const transitions = [
    { id: '11', to: { statusCategory: { key: 'indeterminate' } } },
    { id: '31', to: { statusCategory: { key: 'done' } } },
  ];
  assert.equal(pickCloseTransition(transitions), '31');
  assert.equal(pickCloseTransition([transitions[0]]), null);
  assert.equal(pickCloseTransition(undefined), null);
});

test('team page says how many counted tickets are samples', () => {
  const rows = [
    teamRow({ issueId: '1', state: 'confirmed', sample: true }),
    teamRow({ issueId: '2', state: 'confirmed' }),
    teamRow({ issueId: '3', state: 'skipped', sample: true }), // not counted at all
  ];
  assert.equal(teamStats(rows).samples, 1);
  assert.equal(teamStats(rows).overall.checked, 2);
});
