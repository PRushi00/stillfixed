// Unit tests for src/logic/schedule.js (the clock's decisions). Run with: npm test

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  decideScheduled,
  dueIssueIds,
  indexChanges,
  indexKeys,
  markReminded,
  markUnconfirmed,
  nextActionAt,
  runSummary,
  DUE_GRACE_MS,
  graceMsOf,
  globalPageUrl,
  questionDoc,
} from '../src/logic/schedule.js';
import { markAsked } from '../src/logic/answer.js';

const MIN = 60 * 1000;
const T0 = Date.UTC(2026, 10, 23, 9, 0, 0); // 23 Nov 2026 09:00 UTC
const iso = (ms) => new Date(ms).toISOString();

const waiting = {
  issueId: '10001',
  issueKey: 'IT-7',
  requesterId: '557058:abc-123',
  state: 'waiting',
  dueAt: iso(T0),
  gapMinutes: 60,
};

test('a waiting check is asked once its due time has come, not before', () => {
  assert.equal(decideScheduled({ check: waiting, now: T0 - 2 * MIN, enabled: true }), 'none');
  assert.equal(decideScheduled({ check: waiting, now: T0, enabled: true }), 'ask');
});

test('the full life: ask, one reminder after the gap, then unconfirmed, then nothing', () => {
  const asked = markAsked(waiting, T0);
  assert.equal(decideScheduled({ check: asked, now: T0 + 58 * MIN, enabled: true }), 'none');
  assert.equal(decideScheduled({ check: asked, now: T0 + 60 * MIN, enabled: true }), 'remind');

  const reminded = markReminded(asked, T0 + 60 * MIN);
  assert.equal(reminded.state, 'asked'); // still answerable after the reminder
  assert.equal(decideScheduled({ check: reminded, now: T0 + 118 * MIN, enabled: true }), 'none');
  assert.equal(decideScheduled({ check: reminded, now: T0 + 120 * MIN, enabled: true }), 'unconfirm');

  const unconfirmed = markUnconfirmed(reminded, T0 + 120 * MIN);
  assert.equal(unconfirmed.state, 'unconfirmed');
  // Never a third ask: an unconfirmed check has no next step at all.
  assert.equal(nextActionAt(unconfirmed), null);
  assert.equal(decideScheduled({ check: unconfirmed, now: T0 + 999 * MIN, enabled: true }), 'none');
});

test('safe to run twice: after a step, a second run at the same moment does nothing', () => {
  const asked = markAsked(waiting, T0);
  assert.equal(decideScheduled({ check: asked, now: T0, enabled: true }), 'none');
  const reminded = markReminded(asked, T0 + 60 * MIN);
  assert.equal(decideScheduled({ check: reminded, now: T0 + 60 * MIN, enabled: true }), 'none');
});

test('answered checks are finished', () => {
  for (const state of ['confirmed', 'failed', 'skipped']) {
    assert.equal(decideScheduled({ check: { ...waiting, state }, now: T0 + 999 * MIN, enabled: true }), 'none');
  }
});

test('a running check in a switched-off project is stopped', () => {
  assert.equal(decideScheduled({ check: waiting, now: T0 - 1, enabled: false }), 'stop');
  assert.equal(decideScheduled({ check: { ...waiting, state: 'confirmed' }, now: T0, enabled: false }), 'none');
});

test('checks saved before reminders existed use the default 3-day gap', () => {
  const old = markAsked({ ...waiting, gapMinutes: undefined }, T0);
  assert.equal(nextActionAt(old), iso(T0 + 3 * 24 * 60 * MIN));
});

test('index keys: todo key while a step is due, ask key only while the question is open', () => {
  assert.deepEqual(indexKeys(waiting), { todo: `todo#${iso(T0)}#10001`, ask: null, proj: null, req: 'req#557058:abc-123#10001' });
  const asked = markAsked(waiting, T0);
  assert.deepEqual(indexKeys(asked), {
    todo: `todo#${iso(T0 + 60 * MIN)}#10001`,
    ask: 'ask#557058:abc-123#10001',
    proj: null,
    req: 'req#557058:abc-123#10001',
  });
  assert.deepEqual(indexKeys({ ...asked, state: 'confirmed' }), { todo: null, ask: null, proj: null, req: 'req#557058:abc-123#10001' });
  assert.deepEqual(indexKeys(null), { todo: null, ask: null, proj: null, req: null });
});

test('index keys refuse ids that could break a storage key', () => {
  assert.equal(indexKeys({ ...markAsked(waiting, T0), requesterId: 'a#b' }).ask, null);
  assert.deepEqual(indexKeys({ ...waiting, issueId: '1/2' }), { todo: null, ask: null, proj: null, req: null });
});

// The req# key (Tier 3) is tested on its own below; these older tests look at the other keys.
const noReq = (pairs) => pairs.filter(([k]) => !k.startsWith('req#'));

test('dueIssueIds keeps due keys in order and stops at the first future one', () => {
  const keys = [`todo#${iso(T0 - MIN)}#1`, `todo#${iso(T0)}#2`, `todo#${iso(T0 + 2 * MIN)}#3`, `todo#${iso(T0 - MIN)}#4`];
  assert.deepEqual(dueIssueIds(keys, T0), ['1', '2']);
  assert.deepEqual(dueIssueIds(['todo#garbage#5'], T0), []);
  assert.deepEqual(dueIssueIds([], T0), []);
});

test('indexChanges: re-saving an unchanged old check still writes its index key (the bug fixed in 3.5.0)', () => {
  const { deletes, sets } = indexChanges(waiting, waiting);
  assert.deepEqual(deletes, []);
  assert.deepEqual(noReq(sets), [[`todo#${iso(T0)}#10001`, '10001']]);
});

test('indexChanges: asking moves the todo key and adds the ask key; answering removes both', () => {
  const asked = markAsked(waiting, T0);
  const onAsk = indexChanges(waiting, asked);
  assert.deepEqual(onAsk.deletes, [`todo#${iso(T0)}#10001`]);
  assert.deepEqual(noReq(onAsk.sets), [
    [`todo#${iso(T0 + 60 * MIN)}#10001`, '10001'],
    ['ask#557058:abc-123#10001', { issueId: '10001', issueKey: 'IT-7', askedAt: iso(T0) }],
  ]);

  const onAnswer = indexChanges(asked, { ...asked, state: 'confirmed' });
  assert.deepEqual(onAnswer.deletes, [`todo#${iso(T0 + 60 * MIN)}#10001`, 'ask#557058:abc-123#10001']);
  assert.deepEqual(noReq(onAnswer.sets), []);
});

test('indexChanges: a brand-new check (nothing stored yet) gets its todo key', () => {
  assert.deepEqual(noReq(indexChanges(null, waiting).sets), [[`todo#${iso(T0)}#10001`, '10001']]);
});

// --- Follow-up 22 Nov: the due grace and the end-of-run summary -------------

test('grace: a step due a moment after the run starts is done in that run (the 12:58:12 slip)', () => {
  // Seen live: reminder due 12:58:12.115, run started 12:58:10.
  const due = Date.UTC(2026, 10, 22, 12, 58, 12, 115);
  const runStart = Date.UTC(2026, 10, 22, 12, 58, 10);
  const asked = { ...markAsked(waiting, due - 60 * MIN), gapMinutes: 60 };
  assert.equal(decideScheduled({ check: asked, now: runStart, enabled: true }), 'remind');
  assert.deepEqual(dueIssueIds([`todo#${iso(due)}#10001`], runStart), ['10001']);
});

test('grace is about a minute: more than that early is still not due', () => {
  assert.equal(DUE_GRACE_MS, 60 * 1000);
  assert.equal(decideScheduled({ check: waiting, now: T0 - DUE_GRACE_MS, enabled: true }), 'ask');
  assert.equal(decideScheduled({ check: waiting, now: T0 - DUE_GRACE_MS - 1, enabled: true }), 'none');
  assert.deepEqual(dueIssueIds([`todo#${iso(T0)}#1`], T0 - DUE_GRACE_MS - 1), []);
});

test('BUG-018: a 1-minute sample step is not done 7 s after "No"; the grace is a tenth of the timer', () => {
  // Seen live 3 Dec: "No" at 22:13:04.850 -> silence timer due 22:14:04.850; clock ran 22:13:11.931 and climbed.
  const no = Date.UTC(2026, 11, 3, 22, 13, 4, 850);
  const run = Date.UTC(2026, 11, 3, 22, 13, 11, 931);
  const sample = { ...waiting, state: 'failed', gapMinutes: 1, silenceMinutes: 1, escalateAt: iso(no + MIN) };
  assert.equal(graceMsOf(sample), 6 * 1000);
  assert.equal(decideScheduled({ check: sample, now: run, enabled: true }), 'none');
  assert.equal(decideScheduled({ check: sample, now: no + MIN - 6 * 1000, enabled: true }), 'escalate');
  assert.equal(decideScheduled({ check: sample, now: no + MIN - 6 * 1000 - 1, enabled: true }), 'none');
  // A waiting sample is not asked seconds after Try-it either.
  const fresh = { ...waiting, gapMinutes: 1, dueAt: iso(T0) };
  assert.equal(decideScheduled({ check: fresh, now: T0 - 30 * 1000, enabled: true }), 'none');
  // Timers of days (and older checks with no gap) keep the full minute.
  assert.equal(graceMsOf({ ...waiting, gapMinutes: 3 * 24 * 60 }), DUE_GRACE_MS);
  assert.equal(graceMsOf({ state: 'waiting' }), DUE_GRACE_MS);
});

test('an unreadable due time is never due, even with the grace', () => {
  assert.equal(decideScheduled({ check: { ...waiting, dueAt: 'not a date' }, now: T0, enabled: true }), 'none');
});

test('runSummary reports what is pending AFTER the run did its work', () => {
  const keys = [`todo#${iso(T0 - MIN)}#1`, `todo#${iso(T0)}#2`, `todo#${iso(T0 + 30 * MIN)}#3`];
  // 1 was asked (next step in 60 min), 2 became unconfirmed (finished).
  assert.deepEqual(runSummary(keys, 2, [iso(T0 + 60 * MIN), null]), { pending: 2, next: iso(T0 + 30 * MIN) });
  assert.deepEqual(runSummary(keys, 3, [null, null, null]), { pending: 0, next: null });
  assert.deepEqual(runSummary([], 0, []), { pending: 0, next: null });
});

// --- Tier 2: the ladder's clock step and the team-page index ----------------

test('a failed check with a silence timer is due for "escalate"; without one it is finished', () => {
  const failed = { ...waiting, state: 'failed', escalateAt: iso(T0) };
  assert.equal(nextActionAt(failed), iso(T0));
  assert.equal(decideScheduled({ check: failed, now: T0 - 5 * MIN, enabled: true }), 'none');
  assert.equal(decideScheduled({ check: failed, now: T0, enabled: true }), 'escalate');
  assert.equal(decideScheduled({ check: failed, now: T0, enabled: false }), 'stop');
  assert.equal(nextActionAt({ ...failed, escalateAt: null }), null);
  assert.equal(indexKeys(failed).todo, `todo#${iso(T0)}#10001`);
});

test('proj key: written with a small team row whenever the check has a project', () => {
  const inProject = { ...waiting, projectId: '10000', issueTypeId: '10005', issueType: 'Bug', fixerKind: 'agent', closedAt: iso(T0) };
  assert.equal(indexKeys(inProject).proj, 'proj#10000#10001');
  const { sets } = indexChanges(null, inProject);
  assert.deepEqual(sets.find(([k]) => k === 'proj#10000#10001')[1], {
    issueId: '10001', issueKey: 'IT-7', state: 'waiting', bounces: 0, issueTypeId: '10005', issueType: 'Bug',
    fixerKind: 'agent', closedAt: iso(T0), stuck: false, sample: false, componentId: null, componentName: null, workaround: false,
  });
  assert.equal(indexKeys({ ...inProject, projectId: 'x#y' }).proj, null);
});

test('req key (Tier 3): one per check with a requester, carrying what the repeat detector needs', () => {
  const check = { ...waiting, projectId: '10000', issueTypeId: '10005', closedAt: iso(T0 - 60 * MIN) };
  const { sets } = indexChanges(null, check);
  assert.deepEqual(sets.find(([k]) => k.startsWith('req#')), [
    'req#557058:abc-123#10001',
    { issueId: '10001', issueKey: 'IT-7', projectId: '10000', issueTypeId: '10005', state: 'waiting', closedAt: iso(T0 - 60 * MIN), dueAt: iso(T0), sample: false },
  ]);
  assert.equal(indexChanges(null, { ...check, sample: true }).sets.find(([k]) => k.startsWith('req#'))[1].sample, true);
  assert.equal(indexKeys({ ...check, requesterId: null }).req, null);
  assert.equal(indexKeys({ ...check, requesterId: 'a#b' }).req, null);
});

test('question and reminder point to the panel button AND to My confirmations, linked when known (BUG-023)', () => {
  const url = globalPageUrl('https://example.atlassian.net/', 'd683eeec-4c48-4f03-9e0b-c995cd0949ba', 'd6d86222-83f8-44f3-ad9a-6e89f92e9503');
  assert.equal(url, 'https://example.atlassian.net/jira/apps/d683eeec-4c48-4f03-9e0b-c995cd0949ba/d6d86222-83f8-44f3-ad9a-6e89f92e9503');
  assert.equal(globalPageUrl(undefined, 'a', 'b'), null);
  assert.equal(globalPageUrl('https://example.atlassian.net', undefined, 'b'), null);
  assert.equal(globalPageUrl('javascript:alert(1)//', 'a', 'b'), null);

  const q = questionDoc({ requesterId: 'req-1', confirmationsUrl: url });
  const parts = q.content[0].content;
  assert.deepEqual(parts[0], { type: 'mention', attrs: { id: 'req-1' } });
  const words = parts.map((p) => p.text ?? '').join('');
  assert.match(words, /^ Is this still fixed\? .*StillFixed button.*Apps > StillFixed - My confirmations/);
  const link = parts.find((p) => p.marks);
  assert.deepEqual(link, { type: 'text', text: 'StillFixed - My confirmations', marks: [{ type: 'link', attrs: { href: url } }] });

  // No URL (lookup failed): the same words, no link, so the comment is still posted.
  const plain = questionDoc({ requesterId: null, reminder: true, confirmationsUrl: null }).content[0].content;
  assert.equal(plain.some((p) => p.marks || p.type === 'mention'), false);
  assert.match(plain.map((p) => p.text).join(''), /^Reminder: is this still fixed\?.*Apps > StillFixed - My confirmations.*We will not ask again\.$/);
});
