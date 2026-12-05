// Unit tests for src/logic/answer.js. Run with: npm test

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  answerComment,
  applyAnswer,
  cleanNote,
  followUpFields,
  markAsked,
  NOTE_MAX_LENGTH,
  pickFollowUpType,
  pickLinkType,
  pickReopenTransition,
  refusedView,
  sentIssueId,
} from '../src/logic/answer.js';

const NOW = Date.UTC(2026, 10, 23, 9, 0, 0);

const askedCheck = { state: 'asked', requesterId: 'requester-1', bounces: 0 };

test('markAsked moves a waiting check to asked without changing the original', () => {
  const waiting = { state: 'waiting', bounces: 0 };
  const asked = markAsked(waiting, NOW);
  assert.equal(asked.state, 'asked');
  assert.equal(asked.askedAt, '2026-11-23T09:00:00.000Z');
  assert.equal(waiting.state, 'waiting');
});

test('"yes" from the requester confirms the fix and does not reopen', () => {
  const result = applyAnswer({ check: askedCheck, answer: 'yes', accountId: 'requester-1', now: NOW });
  assert.equal(result.ok, true);
  assert.equal(result.reopen, false);
  assert.equal(result.check.state, 'confirmed');
  assert.equal(result.check.bounces, 0);
});

test('"no" from the requester fails the fix, counts it and asks for a reopen', () => {
  const result = applyAnswer({ check: askedCheck, answer: 'no', accountId: 'requester-1', now: NOW });
  assert.equal(result.ok, true);
  assert.equal(result.reopen, true);
  assert.equal(result.check.state, 'failed');
  assert.equal(result.check.bounces, 1);
});

test('someone who did not raise the ticket cannot answer', () => {
  const result = applyAnswer({ check: askedCheck, answer: 'no', accountId: 'someone-else', now: NOW });
  assert.deepEqual(result, { ok: false, reason: 'not-requester' });
});

test('a missing caller id is refused', () => {
  const result = applyAnswer({ check: askedCheck, answer: 'yes', accountId: undefined, now: NOW });
  assert.deepEqual(result, { ok: false, reason: 'not-requester' });
});

test('an answer is refused when no question is open', () => {
  const waiting = { state: 'waiting', requesterId: 'requester-1', bounces: 0 };
  assert.deepEqual(
    applyAnswer({ check: waiting, answer: 'yes', accountId: 'requester-1', now: NOW }),
    { ok: false, reason: 'not-asked' }
  );
  assert.deepEqual(
    applyAnswer({ check: null, answer: 'yes', accountId: 'requester-1', now: NOW }),
    { ok: false, reason: 'not-asked' }
  );
});

test('anything other than yes or no is refused', () => {
  const result = applyAnswer({ check: askedCheck, answer: 'maybe', accountId: 'requester-1', now: NOW });
  assert.deepEqual(result, { ok: false, reason: 'bad-answer' });
});

test('pickReopenTransition prefers a move into "in progress"', () => {
  const transitions = [
    { id: '1', to: { statusCategory: { key: 'done' } } },
    { id: '2', to: { statusCategory: { key: 'new' } } },
    { id: '3', to: { statusCategory: { key: 'indeterminate' } } },
  ];
  assert.equal(pickReopenTransition(transitions), '3');
});

test('pickReopenTransition falls back to "to do", and to null when nothing reopens', () => {
  assert.equal(pickReopenTransition([{ id: '2', to: { statusCategory: { key: 'new' } } }]), '2');
  assert.equal(pickReopenTransition([{ id: '1', to: { statusCategory: { key: 'done' } } }]), null);
  assert.equal(pickReopenTransition(undefined), null);
});

// --- Follow-up 22 Nov: "partly", notes, comments, follow-up ticket ----------


const answerAs = (answer, note) => applyAnswer({ check: askedCheck, answer, note, accountId: 'requester-1', now: NOW });
const textsOf = (doc) => doc.content.flatMap((p) => p.content.filter((c) => c.type === 'text').map((c) => c.text)).join('');
const mentionsOf = (doc) => doc.content.flatMap((p) => p.content.filter((c) => c.type === 'mention').map((c) => c.attrs.id));

test('"partly" records state partly, does not reopen and is not counted as a failure', () => {
  const result = answerAs('partly');
  assert.equal(result.ok, true);
  assert.equal(result.reopen, false);
  assert.equal(result.check.state, 'partly');
  assert.equal(result.check.bounces, 0);
});

test('the note is trimmed, returned with the answer, and never stored on the check', () => {
  const result = answerAs('no', '  printer jams again  ');
  assert.equal(result.note, 'printer jams again');
  assert.equal('note' in result.check, false);
  assert.equal(answerAs('yes', '   ').note, null); // blank = no note
  assert.equal(answerAs('yes').note, null);
});

test('cleanNote refuses non-text and over-long notes; exactly the limit is fine', () => {
  assert.deepEqual(cleanNote(42), { ok: false });
  assert.deepEqual(cleanNote({ text: 'x' }), { ok: false });
  assert.deepEqual(cleanNote('x'.repeat(NOTE_MAX_LENGTH + 1)), { ok: false });
  assert.equal(cleanNote('x'.repeat(NOTE_MAX_LENGTH)).ok, true);
  assert.deepEqual(answerAs('partly', 'x'.repeat(501)), { ok: false, reason: 'bad-note' });
});

test('the requester rule still comes first, for partly too', () => {
  const result = applyAnswer({ check: askedCheck, answer: 'partly', accountId: 'someone-else', now: NOW });
  assert.deepEqual(result, { ok: false, reason: 'not-requester' });
});

test('comment: a plain yes says nothing; yes with a note posts the note', () => {
  assert.equal(answerComment({ answer: 'yes', note: null, notifyId: 'fixer-1' }), null);
  const doc = answerComment({ answer: 'yes', note: 'all good', notifyId: 'fixer-1' });
  assert.match(textsOf(doc), /confirmed it is still fixed/);
  assert.match(textsOf(doc), /all good/);
});

test('comment: partly mentions the fixer, with the note', () => {
  const doc = answerComment({ answer: 'partly', note: 'slow but works', notifyId: 'fixer-1' });
  assert.deepEqual(mentionsOf(doc), ['fixer-1']);
  assert.match(textsOf(doc), /only partly fixed.*slow but works/);
});

test('comment: no says what happened - reopened, follow-up, or neither', () => {
  const reopened = answerComment({ answer: 'no', note: null, notifyId: 'fixer-1', reopenOutcome: 'reopened' });
  assert.deepEqual(mentionsOf(reopened), ['fixer-1']);
  assert.match(textsOf(reopened), /came back\. StillFixed reopened it\./);

  const followed = answerComment({ answer: 'no', note: 'n', notifyId: null, reopenOutcome: 'no-transition', followUpKey: 'ITS-9' });
  assert.deepEqual(mentionsOf(followed), []); // no fixer: no mention
  assert.match(textsOf(followed), /created the follow-up ticket ITS-9/);

  const neither = answerComment({ answer: 'no', note: null, notifyId: 'fixer-1', reopenOutcome: 'failed' });
  assert.match(textsOf(neither), /could not reopen it or create a follow-up/);
});

test('a note that looks like markup stays plain text in the comment', () => {
  const doc = answerComment({ answer: 'partly', note: '<b>[link](http://x)</b>', notifyId: null });
  const noteNode = doc.content[1].content[1];
  assert.deepEqual(noteNode, { type: 'text', text: '<b>[link](http://x)</b>' });
});

test('follow-up type: same type if it is a standard type, else the first standard type', () => {
  const types = [{ id: '10001', name: 'Task' }, { id: '10004', name: 'Bug' }];
  assert.equal(pickFollowUpType(types, '10004'), '10004');
  assert.equal(pickFollowUpType(types, '10009'), '10001'); // e.g. a sub-task type, not in the level-0 list
  assert.equal(pickFollowUpType([], '10004'), null);
  assert.equal(pickFollowUpType(null, '10004'), null);
});

test('link type: Relates when present, else the first one, else none', () => {
  assert.equal(pickLinkType([{ name: 'Blocks' }, { name: 'Relates' }]), 'Relates');
  assert.equal(pickLinkType([{ name: 'Blocks' }]), 'Blocks');
  assert.equal(pickLinkType(undefined), null);
});

test('follow-up fields: same project, "Came back:" summary, note in description, reporter optional', () => {
  const check = { issueKey: 'ITS-7', projectId: '10000', requesterId: 'requester-1' };
  const withRep = followUpFields({ check, summary: 'Printer offline', note: 'again', issueTypeId: '10004', withReporter: true });
  assert.deepEqual(withRep.project, { id: '10000' });
  assert.deepEqual(withRep.issuetype, { id: '10004' });
  assert.equal(withRep.summary, 'Came back: Printer offline');
  assert.deepEqual(withRep.reporter, { id: 'requester-1' });
  assert.match(JSON.stringify(withRep.description), /ITS-7.*Their note: .*again/);

  const without = followUpFields({ check, summary: '', note: null, issueTypeId: '10004', withReporter: false });
  assert.equal('reporter' in without, false);
  assert.equal(without.summary, 'Came back: ITS-7'); // no summary read: fall back to the key
  assert.equal(without.description.content.length, 1); // no note paragraph

  const long = followUpFields({ check, summary: 'x'.repeat(400), note: null, issueTypeId: '1', withReporter: false });
  assert.equal(long.summary.length, 255);
});

test('a repeat "No" says which escalation level it went to; a first one does not', () => {
  const first = answerComment({ answer: 'no', note: null, notifyId: 'f', reopenOutcome: 'reopened' });
  assert.doesNotMatch(JSON.stringify(first), /level/);
  const second = answerComment({ answer: 'no', note: null, notifyId: 'lead-1', reopenOutcome: 'reopened', level: 2 });
  assert.match(second.content[0].content.at(-1).text, /escalation level 2./);
  assert.equal(second.content[0].content[0].attrs.id, 'lead-1');
});

test('sentIssueId: only Jira numeric ids from the screen pass (My confirmations, BUG-029)', () => {
  assert.equal(sentIssueId('10266'), '10266');
  assert.equal(sentIssueId(10266), '10266');
  for (const bad of [undefined, null, '', 'ITS-1', '12a', '../1', '1 OR 1=1', '1'.repeat(19), {}, ['1']]) {
    assert.equal(sentIssueId(bad), null, String(bad));
  }
});

test('refusedView: a refused call on a screen-sent id returns the error only, never the ticket (BUG-032)', () => {
  const view = { tracked: true, state: 'asked', dueAt: '2026-12-01T00:00:00.000Z', holderAccountId: 'acc-9', escalateAt: null };
  assert.deepEqual(refusedView('not-requester', null), { tracked: false, error: 'not-requester' });
  assert.equal(JSON.stringify(refusedView('not-asked', null)).includes('acc-9'), false);
  // On the panel the ticket came from Forge's context, so its view may go back with the error.
  assert.deepEqual(refusedView('bad-note', view), { ...view, error: 'bad-note' });
});
