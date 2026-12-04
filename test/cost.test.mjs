// Unit tests for src/logic/cost.js (cost of repeats, SPEC 3.4). Run with: npm test

import test from 'node:test';
import assert from 'node:assert/strict';
import { costOfRepeats, DEFAULT_HOURS_PER_REPEAT, isHoursPerRepeat } from '../src/logic/cost.js';

const rows = [
  { state: 'failed', bounces: 2, closedAt: '2026-11-20T00:00:00.000Z' },
  { state: 'confirmed', bounces: 1, closedAt: '2026-12-02T00:00:00.000Z', sample: true }, // came back once, then held
  { state: 'failed', bounces: 0, closedAt: '2026-12-03T00:00:00.000Z' }, // failed always counts once
  { state: 'confirmed', bounces: 0, closedAt: '2026-12-03T00:00:00.000Z' }, // held: no cost
  { state: 'skipped', bounces: 3, closedAt: '2026-12-03T00:00:00.000Z' }, // left out like the rest of the page
];

test('hours lost = times a fix came back x the project estimate, with the formula in words', () => {
  const c = costOfRepeats(rows, 2);
  assert.equal(c.off, false);
  assert.equal(c.timesCameBack, 4);
  assert.equal(c.tickets, 3);
  assert.equal(c.hoursLost, 8);
  assert.equal(c.samplesIncluded, 1);
  assert.equal(c.formula, '4 times a fix came back (on 3 tickets) × 2 hours each (your estimate) = 8 hours');
  assert.deepEqual(c.byMonth, [
    { month: '2026-11', timesCameBack: 2, hoursLost: 4 },
    { month: '2026-12', timesCameBack: 2, hoursLost: 4 },
  ]);
  assert.match(c.periodMeans, /LAST close/);
});

test('singular wording', () => {
  const c = costOfRepeats([{ state: 'failed', bounces: 1, closedAt: '2026-12-01T00:00:00.000Z' }], 1);
  assert.equal(c.formula, '1 time a fix came back (on 1 ticket) × 1 hour each (your estimate) = 1 hour');
});

test('nothing came back: zero hours, still with the formula', () => {
  const c = costOfRepeats([{ state: 'confirmed', bounces: 0 }], 2);
  assert.equal(c.hoursLost, 0);
  assert.deepEqual(c.byMonth, []);
  assert.equal(c.formula, '0 times a fix came back (on 0 tickets) × 2 hours each (your estimate) = 0 hours');
});

test('0 hours switches the estimate off; a bad setting never produces numbers', () => {
  assert.deepEqual(costOfRepeats(rows, 0), { off: true, hoursPerRepeat: 0 });
  assert.deepEqual(costOfRepeats(rows, -1), { off: true, hoursPerRepeat: 0 });
  assert.deepEqual(costOfRepeats(rows, '2'), { off: true, hoursPerRepeat: 0 });
});

test('setting check: whole hours 0 to 40, default 2', () => {
  assert.equal(DEFAULT_HOURS_PER_REPEAT, 2);
  for (const ok of [0, 1, 2, 40]) assert.equal(isHoursPerRepeat(ok), true, String(ok));
  for (const bad of [-1, 41, 1.5, '2', null, undefined, NaN]) assert.equal(isHoursPerRepeat(bad), false, String(bad));
});
