// Unit tests for src/logic/view.js (the panel's admin-dependent controls, BUG-033). Run with: npm test

import test from 'node:test';
import assert from 'node:assert/strict';
import { needsAdmin, panelFlags } from '../src/logic/view.js';

const failed = { state: 'failed', level: 1, escalateAt: '2026-12-05T05:00:00.000Z', fixerId: 'fixer-1' };

test('panelFlags: a running or stuck ladder offers Re-route to an admin in every reply, not only getCheck (BUG-033)', () => {
  assert.equal(panelFlags({ check: failed, accountId: 'admin-1', isAdmin: true }).canReroute, true);
  assert.equal(panelFlags({ check: { ...failed, stuck: true, escalateAt: null }, accountId: 'admin-1', isAdmin: true }).canReroute, true);
  assert.equal(panelFlags({ check: failed, accountId: 'someone', isAdmin: false }).canReroute, false);
  // An ended ladder has nothing to re-route (BUG-027).
  assert.equal(panelFlags({ check: { ...failed, escalationEnded: 'outside-warranty' }, accountId: 'admin-1', isAdmin: true }).canReroute, false);
  assert.equal(panelFlags({ check: null, accountId: 'admin-1', isAdmin: true }).canReroute, false);
});

test('panelFlags: the workaround toggle follows the same rule as before (fixer or admin, until answered)', () => {
  const waiting = { state: 'waiting', fixerId: 'fixer-1', dueAt: '2026-12-10T00:00:00.000Z', closedAt: '2026-12-03T00:00:00.000Z' };
  assert.equal(panelFlags({ check: waiting, accountId: 'fixer-1', isAdmin: false }).canMarkWorkaround, true);
  assert.equal(panelFlags({ check: waiting, accountId: 'admin-1', isAdmin: true }).canMarkWorkaround, true);
  assert.equal(panelFlags({ check: waiting, accountId: 'someone', isAdmin: false }).canMarkWorkaround, false);
  assert.equal(panelFlags({ check: failed, accountId: 'admin-1', isAdmin: true }).canMarkWorkaround, false);
});

test('needsAdmin: Jira is asked only when re-route or the toggle depends on it', () => {
  assert.equal(needsAdmin(failed, 'fixer-1'), true); // re-route is admins only, even for the fixer
  assert.equal(needsAdmin({ state: 'confirmed', fixerId: 'fixer-1' }, 'someone'), false);
  assert.equal(needsAdmin(null, 'someone'), false);
});
