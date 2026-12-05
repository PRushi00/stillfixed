// Unit tests for src/logic/repeat.js (the hidden-repeat detector, SPEC 3.1). Run with: npm test

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  decideRepeat,
  findOriginal,
  markReturned,
  newSuggestion,
  openRepeatsFor,
  repeatQuestion,
  returnedComment,
} from '../src/logic/repeat.js';
import { historyEvents } from '../src/logic/history.js';
import { DEFAULT_SETTINGS } from '../src/logic/settings.js';

const DAY = 24 * 60 * 60 * 1000;
const T0 = Date.UTC(2026, 11, 10, 9, 0, 0); // the new ticket is created at 10 Dec 09:00
const iso = (ms) => new Date(ms).toISOString();

const newIssue = {
  id: '20001',
  key: 'ITS-20',
  fields: {
    created: '2026-12-10T09:00:00.000+0000',
    project: { id: '10000' },
    issuetype: { id: '10005' },
    reporter: { accountId: 'req-1' },
  },
};

const row = (extra) => ({
  issueId: '10001',
  issueKey: 'ITS-12',
  projectId: '10000',
  issueTypeId: '10005',
  state: 'unconfirmed',
  closedAt: iso(T0 - 10 * DAY),
  dueAt: iso(T0 - 3 * DAY),
  ...extra,
});

test('match: same requester, project and type, closed but unconfirmed, inside the window', () => {
  const found = findOriginal({ issue: newIssue, rows: [row()], windowDays: 30 });
  assert.equal(found.row.issueKey, 'ITS-12');
  assert.equal(found.inWarranty, false); // its question was due 3 days ago
});

test('no match: other project, other type, confirmed or failed already, too old, or the ticket itself', () => {
  for (const extra of [
    { projectId: '99' },
    { issueTypeId: '99' },
    { state: 'confirmed' },
    { state: 'failed' },
    { state: 'skipped' },
    { closedAt: iso(T0 - 31 * DAY) },
    { closedAt: iso(T0 + DAY) }, // closed after the new ticket was raised
    { issueId: '20001' },
  ]) {
    assert.equal(findOriginal({ issue: newIssue, rows: [row(extra)], windowDays: 30 }), null, JSON.stringify(extra));
  }
  assert.equal(findOriginal({ issue: { ...newIssue, fields: { ...newIssue.fields, created: 'x' } }, rows: [row()], windowDays: 30 }), null);
});

test('BUG-019: samples and real tickets never match each other; a sample matches only its own original', () => {
  const sampleRow = row({ issueId: '10009', issueKey: 'ITS-6281', sample: true });
  // A real ticket is never asked about a Try-it sample (seen live: ITS-6286 asked about ITS-6281).
  assert.equal(findOriginal({ issue: newIssue, rows: [sampleRow], windowDays: 30 }), null);
  assert.equal(findOriginal({ issue: newIssue, rows: [sampleRow, row()], windowDays: 30 }).row.issueKey, 'ITS-12');
  // A sample raised "again" matches the sample it came from, not a real ticket or another sample.
  const other = row({ issueId: '10010', issueKey: 'ITS-6282', sample: true, closedAt: iso(T0 - DAY) });
  const again = { sample: true, originalIssueId: '10009' };
  assert.equal(findOriginal({ issue: newIssue, rows: [row(), other, sampleRow], windowDays: 30, ...again }).row.issueKey, 'ITS-6281');
  assert.equal(findOriginal({ issue: newIssue, rows: [row(), other], windowDays: 30, ...again }), null);
  // A sample seen by the created trigger (no original given) matches nothing.
  assert.equal(findOriginal({ issue: newIssue, rows: [row(), sampleRow], windowDays: 30, sample: true }), null);
});

test('several matches: the most recently closed one wins', () => {
  const older = row({ issueId: '1', issueKey: 'ITS-1', closedAt: iso(T0 - 20 * DAY) });
  const newer = row({ issueId: '2', issueKey: 'ITS-2', closedAt: iso(T0 - 2 * DAY), state: 'partly' });
  assert.equal(findOriginal({ issue: newIssue, rows: [older, newer], windowDays: 30 }).row.issueKey, 'ITS-2');
});

test('warranty return: raised before the question was due, or while the question is not yet asked', () => {
  const inside = row({ state: 'waiting', closedAt: iso(T0 - DAY), dueAt: iso(T0 + 6 * DAY) });
  assert.equal(findOriginal({ issue: newIssue, rows: [inside], windowDays: 30 }).inWarranty, true);
  const askedLate = row({ state: 'asked', dueAt: iso(T0 - DAY) });
  assert.equal(findOriginal({ issue: newIssue, rows: [askedLate], windowDays: 30 }).inWarranty, false);
  const notAskedYet = row({ state: 'waiting', dueAt: iso(T0 - 60 * 1000) }); // due, the clock has not run
  assert.equal(findOriginal({ issue: newIssue, rows: [notAskedYet], windowDays: 30 }).inWarranty, true);
});

test('answering: only an open suggestion, only a real boolean; records who and when', () => {
  const s = newSuggestion({ issue: newIssue, original: row(), inWarranty: true, now: T0 });
  assert.equal(s.state, 'suggested');
  assert.equal(s.requesterId, 'req-1');
  assert.deepEqual(decideRepeat({ suggestion: null, same: true, accountId: 'a', now: T0 }), { ok: false, reason: 'no-repeat' });
  assert.deepEqual(decideRepeat({ suggestion: s, same: 'yes', accountId: 'a', now: T0 }), { ok: false, reason: 'bad-answer' });
  const yes = decideRepeat({ suggestion: s, same: true, accountId: 'agent-7', now: T0 });
  assert.equal(yes.suggestion.state, 'linked');
  assert.equal(yes.suggestion.decidedBy, 'agent-7');
  assert.equal(decideRepeat({ suggestion: s, same: false, accountId: 'a', now: T0 }).suggestion.state, 'dismissed');
  assert.deepEqual(decideRepeat({ suggestion: yes.suggestion, same: false, accountId: 'a', now: T0 }), { ok: false, reason: 'not-open' });
});

const oldCheck = {
  issueId: '10001',
  issueKey: 'ITS-12',
  projectId: '10000',
  fixerId: 'fixer-1',
  state: 'waiting',
  bounces: 0,
  level: 1,
  silenceMinutes: 60,
  closedAt: 'c1',
};

test('same problem, in warranty: the old fix counts as failed and its ladder starts, watching the new ticket', () => {
  const after = markReturned(oldCheck, { newIssueKey: 'ITS-20', inWarranty: true, now: T0, settings: DEFAULT_SETTINGS });
  assert.equal(after.state, 'failed');
  assert.equal(after.bounces, 1);
  assert.equal(after.followUpKey, 'ITS-20');
  assert.equal(after.returnedAs, 'ITS-20');
  assert.equal(after.reopened, false);
  assert.equal(after.level, 1);
  assert.equal(after.escalateAt, iso(T0 + 60 * 60 * 1000));
});

test('same problem, after the warranty: counted as failed, the ladder is not started', () => {
  const after = markReturned({ ...oldCheck, state: 'unconfirmed' }, { newIssueKey: 'ITS-20', inWarranty: false, now: T0, settings: DEFAULT_SETTINGS });
  assert.equal(after.state, 'failed');
  assert.equal(after.bounces, 1);
  assert.equal(after.escalateAt, null);
  assert.equal(after.escalationEnded, 'outside-warranty');
});

test('a stale suggestion cannot overwrite a newer answer', () => {
  for (const state of ['confirmed', 'failed', 'skipped']) {
    assert.equal(markReturned({ ...oldCheck, state }, { newIssueKey: 'X', inWarranty: true, now: T0, settings: DEFAULT_SETTINGS }), null);
  }
});

test('history: one "repeat-linked" record, not an "answered" or "reopened" one', () => {
  const after = markReturned(oldCheck, { newIssueKey: 'ITS-20', inWarranty: true, now: T0, settings: DEFAULT_SETTINGS });
  assert.deepEqual(historyEvents(oldCheck, after), [{ kind: 'repeat-linked', detail: { issueKey: 'ITS-20', inWarranty: true } }]);
  const outside = markReturned(oldCheck, { newIssueKey: 'ITS-20', inWarranty: false, now: T0, settings: DEFAULT_SETTINGS });
  assert.deepEqual(historyEvents(oldCheck, outside).map((e) => e.kind), ['repeat-linked', 'escalation-ended']);
});

test('BUG-022: after the warranty, history has the repeat and "no escalation", never "sent to level 1"', () => {
  // What answerRepeat saves: the returned check plus a holder only if the ladder runs.
  const outside = markReturned(oldCheck, { newIssueKey: 'ITS-20', inWarranty: false, now: T0, settings: DEFAULT_SETTINGS });
  const events = historyEvents(oldCheck, { ...outside, holderId: 'fixer-1' });
  assert.deepEqual(events, [
    { kind: 'repeat-linked', detail: { issueKey: 'ITS-20', inWarranty: false } },
    { kind: 'escalation-ended', detail: { reason: 'outside-warranty' } },
  ]);
  // In warranty the first holder is still recorded.
  const inside = markReturned(oldCheck, { newIssueKey: 'ITS-20', inWarranty: true, now: T0, settings: DEFAULT_SETTINGS });
  assert.deepEqual(historyEvents(oldCheck, { ...inside, holderId: 'fixer-1' }).map((e) => e.kind), ['repeat-linked', 'escalated']);
});

test('comments: the question mentions the requester; the warranty return mentions the fixer', () => {
  const q = repeatQuestion({ requesterId: 'req-1', originalIssueKey: 'ITS-12' });
  assert.equal(q.content[0].content[0].attrs.id, 'req-1');
  const words = q.content[0].content.map((p) => p.text ?? '').join('');
  assert.match(words, /same problem as ITS-12\?/);
  assert.match(words, /StillFixed button under the ticket's title/); // BUG-023
  assert.match(words, /or in Apps > StillFixed - My confirmations\.$/); // BUG-029: answerable without edit rights
  assert.ok(!JSON.stringify(q).includes('"link"')); // address unknown: plain text
  const linked = repeatQuestion({ requesterId: 'req-1', originalIssueKey: 'ITS-12', confirmationsUrl: 'https://x.atlassian.net/jira/apps/a/e' });
  const page = linked.content[0].content.find((p) => p.text === 'StillFixed - My confirmations');
  assert.deepEqual(page.marks, [{ type: 'link', attrs: { href: 'https://x.atlassian.net/jira/apps/a/e' } }]);
  const w = returnedComment({ originalIssueKey: 'ITS-12', inWarranty: true, fixerId: 'fixer-1' });
  assert.equal(w.content[0].content[0].attrs.id, 'fixer-1');
  assert.match(w.content[0].content.at(-1).text, /Warranty return/);
  assert.doesNotMatch(JSON.stringify(returnedComment({ originalIssueKey: 'ITS-12', inWarranty: false, fixerId: null })), /mention/);
});

test('openRepeatsFor: only open questions on tickets this person raised, oldest first (BUG-029)', () => {
  const s = (issueId, requesterId, state, createdAt) => ({ issueId, requesterId, state, createdAt });
  const all = [
    s('3', 'me', 'suggested', '2026-12-05T10:00:00.000Z'),
    s('1', 'me', 'suggested', '2026-12-04T10:00:00.000Z'),
    s('2', 'me', 'linked', '2026-12-03T10:00:00.000Z'), // already answered
    s('4', 'other', 'suggested', '2026-12-02T10:00:00.000Z'), // someone else's ticket
    null,
  ];
  assert.deepEqual(openRepeatsFor(all, 'me').map((x) => x.issueId), ['1', '3']);
  assert.deepEqual(openRepeatsFor(all, null), []); // no signed-in person: nothing, never everyone's
  assert.deepEqual(openRepeatsFor(undefined, 'me'), []);
});
