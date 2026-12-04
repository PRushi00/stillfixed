// Unit tests for src/logic/offenders.js (repeat offenders, SPEC 3.2). Run with: npm test

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  groupKeyOf,
  isGroupKey,
  MAX_GROUPS,
  MAX_TICKETS_PER_GROUP,
  repeatOffenders,
  rootCauseFields,
  rootCauseSummary,
} from '../src/logic/offenders.js';
import { decideOnUpdate } from '../src/logic/closure.js';
import { teamRow } from '../src/logic/schedule.js';

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 10, 9, 0, 0);
const iso = (ms) => new Date(ms).toISOString();

let n = 0;
const row = (extra = {}) => {
  n += 1;
  return {
    issueId: String(n),
    issueKey: `ITS-${n}`,
    state: 'failed',
    bounces: 1,
    issueTypeId: '10005',
    issueType: 'Bug',
    componentId: '10020',
    componentName: 'Printers',
    closedAt: iso(NOW - n * 60 * 1000),
    ...extra,
  };
};

test('a kind of fix (type + first component) that came back threshold times is a repeat offender', () => {
  const rows = [row(), row(), row(), row({ componentId: null, componentName: null })];
  const groups = repeatOffenders(rows, { now: NOW, threshold: 3 });
  assert.equal(groups.length, 1);
  assert.equal(groups[0].groupKey, '10005.10020');
  assert.equal(groups[0].count, 3);
  assert.equal(groups[0].componentName, 'Printers');
  assert.equal(repeatOffenders(rows, { now: NOW, threshold: 4 }).length, 0);
});

test('only fixes that came back, recently, with a known issue type count', () => {
  const rows = [
    row(),
    row(),
    row({ bounces: 0, state: 'confirmed' }), // held
    row({ closedAt: iso(NOW - 91 * DAY) }), // too old
    row({ issueTypeId: null }), // cannot be grouped
    row({ issueTypeId: 'name:Bug' }), // stored before ids were kept
  ];
  assert.equal(repeatOffenders(rows, { now: NOW, threshold: 3 }).length, 0);
  assert.equal(repeatOffenders(rows, { now: NOW, threshold: 2 })[0].count, 2);
});

test('no component is its own group; largest groups first; caps on groups and tickets', () => {
  const rows = [];
  for (let i = 0; i < 25; i += 1) rows.push(row({ componentId: null, componentName: null }));
  for (let g = 0; g < 6; g += 1) for (let i = 0; i < 2; i += 1) rows.push(row({ componentId: String(100 + g) }));
  const groups = repeatOffenders(rows, { now: NOW, threshold: 2 });
  assert.equal(groups.length, MAX_GROUPS);
  assert.equal(groups[0].groupKey, '10005.none');
  assert.equal(groups[0].count, 25);
  assert.equal(groups[0].issueIds.length, MAX_TICKETS_PER_GROUP);
  // Newest close first.
  const firstRow = rows.find((r) => r.issueId === groups[0].issueIds[0]);
  assert.ok(groups[0].issueIds.every((id) => rows.find((r) => r.issueId === id).closedAt <= firstRow.closedAt));
});

test('group keys: built from ids only, and checked before use', () => {
  assert.equal(groupKeyOf({ issueTypeId: '10005', componentId: null }), '10005.none');
  assert.equal(isGroupKey('10005.10020'), true);
  assert.equal(isGroupKey('10005.none'), true);
  for (const bad of ['10005', 'a.b', '10005.none#x', '', null, 42]) assert.equal(isGroupKey(bad), false, String(bad));
});

test('root-cause ticket: summary, the listed tickets, component only when asked', () => {
  const group = { count: 4, issueType: 'Bug', componentId: '10020', componentName: 'Printers' };
  assert.equal(rootCauseSummary(group), 'Root cause: 4 Bug fixes in Printers did not hold');
  assert.equal(rootCauseSummary({ ...group, componentName: null }), 'Root cause: 4 Bug fixes did not hold');
  const tickets = [{ key: 'ITS-31', summary: 'Printer offline again' }];
  const fields = rootCauseFields({ projectId: '10000', issueTypeId: '10005', group, tickets, withComponent: true });
  assert.deepEqual(fields.components, [{ id: '10020' }]);
  assert.match(JSON.stringify(fields.description), /ITS-31: Printer offline again/);
  assert.equal('components' in rootCauseFields({ projectId: '1', issueTypeId: '2', group, tickets, withComponent: false }), false);
  // Nobody can see any of them: no empty list in the description.
  const none = rootCauseFields({ projectId: '1', issueTypeId: '2', group, tickets: [], withComponent: false });
  assert.equal(none.description.content.length, 1);
});

test('the component is recorded at close and carried into the team row', () => {
  const issue = {
    id: '1',
    key: 'ITS-1',
    fields: {
      status: { statusCategory: { key: 'done' } },
      statuscategorychangedate: iso(NOW),
      project: { id: '10000' },
      issuetype: { id: '10005', name: 'Bug' },
      reporter: { accountId: 'r' },
      components: [{ id: 10020, name: 'Printers' }, { id: 10021, name: 'Scanners' }],
    },
  };
  const { check } = decideOnUpdate({ issue, existingCheck: null, now: NOW });
  assert.equal(check.componentId, '10020');
  assert.equal(check.componentName, 'Printers');
  const r = teamRow(check);
  assert.equal(r.componentId, '10020');
  assert.equal(r.issueKey, 'ITS-1');
});

test('Tier 3.3: each group says how many of its fixes were marked "workaround only"; the row carries the mark', () => {
  const rows = [row({ workaround: true }), row(), row({ workaround: true }), row({ workaround: false })];
  assert.equal(repeatOffenders(rows, { now: NOW, threshold: 3 })[0].workarounds, 2);
  assert.equal(teamRow({ issueId: '1', state: 'waiting', workaround: true }).workaround, true);
  assert.equal(teamRow({ issueId: '1', state: 'waiting' }).workaround, false);
});
