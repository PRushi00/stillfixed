// Unit tests for src/logic/claim.js (do-it-once reservations). Run with: npm test

import test from 'node:test';
import assert from 'node:assert/strict';
import { claimKey, PENDING_STALE_MS, rootCauseTakeover } from '../src/logic/claim.js';

// An in-memory store with the same get/set shape as @forge/kvs. `pause` lets a
// test hold one call between two storage steps, to stage a race.
const fakeStore = () => {
  const data = new Map();
  return {
    data,
    get: async (key) => data.get(key),
    set: async (key, value) => {
      data.set(key, value);
    },
  };
};

const NOW = Date.UTC(2026, 11, 2, 9, 0, 0);

test('the first call takes an empty key; a later call sees it taken and stops', async () => {
  const store = fakeStore();
  assert.deepEqual(await claimKey(store, 'k', { state: 'pending' }, { token: 'a' }), { ok: true });
  const second = await claimKey(store, 'k', { state: 'pending' }, { token: 'b' });
  assert.equal(second.ok, false);
  assert.equal(second.existing.claimToken, 'a');
});

test('two calls racing: both read "empty" and both write, but only the last writer goes ahead', async () => {
  const store = fakeStore();
  // Order: A reads, B reads, A writes, B writes, then both read back.
  let writes = 0;
  let bothWritten;
  const barrier = new Promise((resolve) => {
    bothWritten = resolve;
  });
  const racingStore = {
    get: store.get,
    set: async (key, value) => {
      await store.set(key, value);
      writes += 1;
      if (writes === 2) bothWritten();
      await barrier; // nobody reads back until both have written
    },
  };
  const results = await Promise.all([
    claimKey(racingStore, 'k', { n: 1 }, { token: 'a' }),
    claimKey(racingStore, 'k', { n: 2 }, { token: 'b' }),
  ]);
  assert.equal(results.filter((r) => r.ok).length, 1, 'exactly one winner');
  assert.equal(results[1].ok, true); // B wrote last
});

test('known limit (documented in claim.js): a call that reads, writes and reads back entirely between the other call\'s read and write also goes ahead', async () => {
  const store = fakeStore();
  let releaseA;
  const aHeld = new Promise((resolve) => {
    releaseA = resolve;
  });
  const slowStore = {
    get: store.get,
    set: async (key, value) => {
      await aHeld; // A has read "empty" but is slow to write
      await store.set(key, value);
    },
  };
  const a = claimKey(slowStore, 'k', {}, { token: 'a' });
  const b = await claimKey(store, 'k', {}, { token: 'b' }); // B does everything meanwhile
  releaseA();
  // Both go ahead. Only an atomic "write if absent" (@forge/kvs 2.x keyPolicy FAIL_IF_EXISTS) closes this.
  assert.deepEqual([(await a).ok, b.ok], [true, true]);
});

test('the "same problem?" question: an event delivered twice asks once', async () => {
  const store = fakeStore();
  const suggestion = { issueId: '20001', state: 'suggested' };
  const posts = [];
  const handle = async (token) => {
    if ((await claimKey(store, 'repeat#20001', suggestion, { token })).ok) posts.push(token);
  };
  await handle('first');
  await handle('second');
  assert.deepEqual(posts, ['first']);
});

test('root cause: a raised ticket is never taken over; a pending one only once it is stale', () => {
  const canTake = rootCauseTakeover(NOW);
  assert.equal(canTake({ state: 'raised', issueKey: 'ITS-9' }), false);
  assert.equal(canTake({ state: 'pending', pendingAt: new Date(NOW - 10 * 1000).toISOString() }), false);
  assert.equal(canTake({ state: 'pending', pendingAt: new Date(NOW - PENDING_STALE_MS - 1).toISOString() }), true);
  assert.equal(canTake({ state: 'pending', pendingAt: 'garbage' }), false);
});

test('root cause: a double click raises one ticket; a stale reservation from a crash can be retried', async () => {
  const store = fakeStore();
  const value = { state: 'pending', pendingAt: new Date(NOW).toISOString() };
  const first = await claimKey(store, 'rootcause#1#10005.none', value, { token: 'a', canTake: rootCauseTakeover(NOW) });
  const second = await claimKey(store, 'rootcause#1#10005.none', value, { token: 'b', canTake: rootCauseTakeover(NOW) });
  assert.equal(first.ok, true);
  assert.equal(second.ok, false);
  assert.equal(second.existing.state, 'pending'); // the screen says "in progress"

  const later = NOW + PENDING_STALE_MS + 1000; // the first call crashed and never saved
  const retry = await claimKey(store, 'rootcause#1#10005.none', value, { token: 'c', canTake: rootCauseTakeover(later) });
  assert.equal(retry.ok, true);
});
