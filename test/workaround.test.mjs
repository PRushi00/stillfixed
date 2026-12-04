// Unit tests for src/logic/workaround.js (fixed-or-workaround marker, SPEC 3.3). Run with: npm test

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyWorkaround,
  comparisonSentence,
  latestOutcome,
  mayMarkWorkaround,
  needsAdminCheck,
  soonerDueAt,
  workaroundComparison,
  workaroundEvents,
} from '../src/logic/workaround.js';
import { indexKeys } from '../src/logic/schedule.js';

const FIXER = '557058:fixer';
const LATEST_ONLY =
  'This counts only the latest close of each ticket, so it can be lower than the number of tickets that ever came back.';
const OTHER = '557058:someone-else';
const check = (extra = {}) => ({
  issueId: '10001',
  issueKey: 'ITS-1',
  projectId: '10000',
  fixerId: FIXER,
  requesterId: '557058:requester',
  state: 'waiting',
  closedAt: '2026-12-01T00:00:00.000Z',
  dueAt: '2026-12-08T00:00:00.000Z',
  ...extra,
});

test('the fixer may mark a waiting check; it is then asked half-way through the wait', () => {
  const r = applyWorkaround({ check: check(), value: true, accountId: FIXER, isAdmin: false });
  assert.equal(r.ok, true);
  assert.equal(r.changed, true);
  assert.equal(r.check.workaround, true);
  assert.equal(r.check.dueAt, '2026-12-04T12:00:00.000Z');
});

test('the sooner date moves the clock key too (todo# follows dueAt)', () => {
  const r = applyWorkaround({ check: check(), value: true, accountId: FIXER, isAdmin: false });
  assert.equal(indexKeys(r.check).todo, 'todo#2026-12-04T12:00:00.000Z#10001');
});

test('a project admin who is not the fixer may mark; anyone else may not', () => {
  assert.equal(applyWorkaround({ check: check(), value: true, accountId: OTHER, isAdmin: true }).ok, true);
  assert.deepEqual(applyWorkaround({ check: check(), value: true, accountId: OTHER, isAdmin: false }), {
    ok: false,
    reason: 'not-allowed',
  });
  assert.equal(applyWorkaround({ check: check(), value: true, accountId: undefined, isAdmin: true }).ok, false);
});

test('once asked, marking keeps the date (the question is already out)', () => {
  const asked = check({ state: 'asked', askedAt: '2026-12-08T00:00:00.000Z' });
  const r = applyWorkaround({ check: asked, value: true, accountId: FIXER, isAdmin: false });
  assert.equal(r.check.workaround, true);
  assert.equal(r.check.dueAt, asked.dueAt);
});

test('after the requester answered, the marker is locked (no re-labelling a failure)', () => {
  for (const state of ['failed', 'confirmed', 'partly', 'unconfirmed', 'skipped']) {
    const r = applyWorkaround({ check: check({ state }), value: true, accountId: FIXER, isAdmin: true });
    assert.deepEqual(r, { ok: false, reason: 'not-open' }, state);
  }
});

test('clearing the marker never moves the question later', () => {
  const marked = applyWorkaround({ check: check(), value: true, accountId: FIXER, isAdmin: false }).check;
  const r = applyWorkaround({ check: marked, value: false, accountId: FIXER, isAdmin: false });
  assert.equal(r.check.workaround, false);
  assert.equal(r.check.dueAt, '2026-12-04T12:00:00.000Z');
});

test('on, off, on again: still half-way to the NORMAL question time, never a quarter (BUG-024)', () => {
  const mark = (c, value) => applyWorkaround({ check: c, value, accountId: FIXER, isAdmin: false }).check;
  const on = mark(check(), true);
  const again = mark(mark(on, false), true);
  assert.equal(again.dueAt, '2026-12-04T12:00:00.000Z');
  assert.equal(mark(mark(again, false), true).dueAt, '2026-12-04T12:00:00.000Z');
});

test('same value again: ok, nothing changed; bad values and missing checks are refused', () => {
  const r = applyWorkaround({ check: check({ workaround: true }), value: true, accountId: FIXER, isAdmin: false });
  assert.equal(r.ok, true);
  assert.equal(r.changed, false);
  assert.equal(applyWorkaround({ check: check(), value: false, accountId: FIXER, isAdmin: false }).changed, false);
  for (const value of ['true', 1, null, undefined, {}]) {
    assert.deepEqual(applyWorkaround({ check: check(), value, accountId: FIXER, isAdmin: false }), {
      ok: false,
      reason: 'bad-value',
    });
  }
  assert.deepEqual(applyWorkaround({ check: null, value: true, accountId: FIXER, isAdmin: false }), {
    ok: false,
    reason: 'not-tracked',
  });
});

test('soonerDueAt leaves unreadable or odd dates alone', () => {
  assert.equal(soonerDueAt(check({ closedAt: 'nonsense' })).toString(), '2026-12-08T00:00:00.000Z');
  assert.equal(soonerDueAt(check({ dueAt: '2026-11-30T00:00:00.000Z' })), '2026-11-30T00:00:00.000Z');
});

test('the panel asks Jira about admin rights only when it matters', () => {
  assert.equal(needsAdminCheck(check(), FIXER), false); // the fixer may anyway
  assert.equal(needsAdminCheck(check(), OTHER), true);
  assert.equal(needsAdminCheck(check({ state: 'failed' }), OTHER), false); // locked anyway
  assert.equal(needsAdminCheck(check(), undefined), false);
  assert.equal(mayMarkWorkaround({ check: check({ state: 'asked' }), accountId: FIXER, isAdmin: false }), true);
});

test('history: one "workaround" record per change, none on a new close or no change', () => {
  const before = check();
  const after = { ...before, workaround: true, dueAt: '2026-12-04T12:00:00.000Z' };
  assert.deepEqual(workaroundEvents(before, after), [
    { kind: 'workaround', detail: { workaround: true, dueAt: '2026-12-04T12:00:00.000Z' } },
  ]);
  assert.deepEqual(workaroundEvents(after, { ...after, workaround: false })[0].detail.workaround, false);
  assert.deepEqual(workaroundEvents(before, { ...before }), []);
  assert.deepEqual(workaroundEvents(null, after), []);
  assert.deepEqual(workaroundEvents(before, { ...after, closedAt: '2026-12-02T00:00:00.000Z' }), []);
});

test('latestOutcome uses only the latest warranty', () => {
  assert.equal(latestOutcome({ state: 'failed', bounces: 1 }), 'cameBack');
  assert.equal(latestOutcome({ state: 'confirmed', bounces: 2 }), 'held'); // came back before, held this time
  assert.equal(latestOutcome({ state: 'unconfirmed' }), 'held');
  assert.equal(latestOutcome({ state: 'asked' }), 'open');
  assert.equal(latestOutcome({ state: 'skipped' }), null);
  assert.equal(latestOutcome(null), null);
});

test('team comparison: marked workaround vs not marked, percentages only with enough data', () => {
  const rows = [
    { state: 'failed', workaround: true },
    { state: 'failed', workaround: true },
    { state: 'confirmed', workaround: true },
    { state: 'partly', workaround: true },
    { state: 'waiting', workaround: true },
    { state: 'confirmed' },
    { state: 'failed' },
    { state: 'skipped', workaround: true },
  ];
  const c = workaroundComparison(rows);
  assert.deepEqual(c.marked, { checked: 5, open: 1, cameBack: 2, finished: 4, cameBackPercent: 50 });
  assert.deepEqual(c.notMarked, { checked: 2, open: 0, cameBack: 1, finished: 2, cameBackPercent: null });
  assert.equal(
    c.sentence,
    'Marked workaround: 2 of 4 came back (50%). Not marked: 1 of 2 came back (too few to compare yet). ' +
      LATEST_ONLY
  );
});

test('the sentence says it counts the latest close only, so it can be below the "came back" total (BUG-026)', () => {
  // Came back at its first close, then closed again and held: "came back" in the team total, "held" here.
  const c = workaroundComparison([{ state: 'confirmed', bounces: 1 }]);
  assert.equal(c.notMarked.cameBack, 0);
  assert.equal(c.sentence, `Marked workaround: none finished yet. Not marked: 0 of 1 came back (too few to compare yet). ${LATEST_ONLY}`);
});

test('comparison with no data says so', () => {
  const c = workaroundComparison([]);
  assert.equal(c.sentence, 'Marked workaround: none finished yet. Not marked: none finished yet.');
  assert.equal(comparisonSentence(workaroundComparison(undefined)), c.sentence);
});
