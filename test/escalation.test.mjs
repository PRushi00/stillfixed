// Unit tests for src/logic/escalation.js (the escalation ladder). Run with: npm test

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ACTIVITY_GRACE_MS,
  applyReroute,
  canReroute,
  decideEscalation,
  durationText,
  fixerKindOf,
  holderSource,
  ladderComment,
  withCurrentFixer,
  markOwnUpdate,
  startLadder,
  topLevel,
  watchedIssue,
} from '../src/logic/escalation.js';
import { applyAnswer } from '../src/logic/answer.js';
import { DEFAULT_SETTINGS } from '../src/logic/settings.js';

const MIN = 60 * 1000;
const T0 = Date.UTC(2026, 11, 1, 9, 0, 0); // 1 Dec 2026 09:00 UTC
const iso = (ms) => new Date(ms).toISOString();

const twoLevels = { ...DEFAULT_SETTINGS }; // level 2 = project lead, no level 3
const threeLevels = { ...DEFAULT_SETTINGS, level2AccountId: 'boss-2', level3AccountId: 'boss-3' };

const asked = {
  issueId: '10001',
  issueKey: 'IT-7',
  projectId: '10000',
  requesterId: 'req-1',
  fixerId: 'fixer-1',
  state: 'asked',
  bounces: 0,
  level: 1,
  silenceMinutes: 60,
};

// A "No" as the answer resolver does it: applyAnswer, then startLadder.
const sayNo = (check, settings, now = T0) => {
  const result = applyAnswer({ check, answer: 'no', accountId: 'req-1', now });
  return startLadder(result.check, { now, settings });
};

test('ladder height: 2 levels unless the project chose a level-3 person', () => {
  assert.equal(topLevel(twoLevels), 2);
  assert.equal(topLevel(threeLevels), 3);
  assert.equal(topLevel(undefined), 2);
});

test('who holds each level: fixer, chosen person or project lead, chosen person', () => {
  assert.deepEqual(holderSource(1, asked, threeLevels), { accountId: 'fixer-1' });
  assert.deepEqual(holderSource(2, asked, threeLevels), { accountId: 'boss-2' });
  assert.deepEqual(holderSource(2, asked, twoLevels), { projectLead: true });
  assert.deepEqual(holderSource(3, asked, threeLevels), { accountId: 'boss-3' });
  assert.deepEqual(holderSource(3, asked, twoLevels), { accountId: null });
});

test('first "No": level 1 and a silence timer one silence period away', () => {
  const failed = sayNo(asked, twoLevels);
  assert.equal(failed.state, 'failed');
  assert.equal(failed.bounces, 1);
  assert.equal(failed.level, 1);
  assert.equal(failed.topLevel, 2);
  assert.equal(failed.lastActivityAt, iso(T0));
  assert.equal(failed.escalateAt, iso(T0 + 60 * MIN));
  assert.equal(failed.stuck, false);
});

test('second "No" goes straight to level 2, third to level 3 (SPEC 2.2), never past the top', () => {
  assert.equal(sayNo({ ...asked, bounces: 1 }, threeLevels).level, 2);
  assert.equal(sayNo({ ...asked, bounces: 2 }, threeLevels).level, 3);
  assert.equal(sayNo({ ...asked, bounces: 2 }, twoLevels).level, 2);
  // A level reached by silence earlier is kept on the next "No".
  assert.equal(sayNo({ ...asked, bounces: 0, level: 2 }, threeLevels).level, 2);
});

test('older checks without silenceMinutes wait the default 3 days', () => {
  const { silenceMinutes, ...old } = asked;
  assert.equal(silenceMinutes, 60);
  const failed = sayNo(old, twoLevels);
  assert.equal(failed.escalateAt, iso(T0 + 3 * 24 * 60 * MIN));
});

test('silence: no update since StillFixed acted -> one level up, timer restarts', () => {
  const failed = sayNo(asked, threeLevels);
  const now = T0 + 60 * MIN;
  const step = decideEscalation({ check: failed, now, activity: { updatedMs: T0 + 5000, done: false }, settings: threeLevels });
  assert.equal(step.kind, 'escalate');
  assert.equal(step.check.level, 2);
  assert.equal(step.check.lastActivityAt, iso(now));
  assert.equal(step.check.escalateAt, iso(now + 60 * MIN));
});

test('our own reopen/comment a few seconds after the "No" is not mistaken for a person acting', () => {
  const failed = sayNo(asked, twoLevels);
  const ours = { updatedMs: T0 + ACTIVITY_GRACE_MS, done: false };
  assert.equal(decideEscalation({ check: failed, now: T0 + 60 * MIN, activity: ours, settings: twoLevels }).kind, 'escalate');
});

test('someone updated the ticket -> no climb; the timer restarts from that update', () => {
  const failed = sayNo(asked, twoLevels);
  const updatedMs = T0 + 30 * MIN;
  const step = decideEscalation({ check: failed, now: T0 + 60 * MIN, activity: { updatedMs, done: false }, settings: twoLevels });
  assert.equal(step.kind, 'active');
  assert.equal(step.check.level, 1);
  assert.equal(step.check.lastActivityAt, iso(updatedMs));
  assert.equal(step.check.escalateAt, iso(updatedMs + 60 * MIN));
});

test('the full climb: level 1 -> 2 -> 3 -> stuck, then the ladder stops', () => {
  let check = sayNo(asked, threeLevels);
  const quiet = { updatedMs: T0, done: false };
  const levels = [];
  for (let i = 1; i <= 3; i += 1) {
    const step = decideEscalation({ check, now: T0 + i * 60 * MIN, activity: quiet, settings: threeLevels });
    levels.push(step.kind);
    check = step.check;
  }
  assert.deepEqual(levels, ['escalate', 'escalate', 'stuck']);
  assert.equal(check.level, 3);
  assert.equal(check.stuck, true);
  assert.equal(check.escalateAt, null);
});

test('the follow-up ticket is done -> the ladder ends without "stuck"', () => {
  const failed = { ...sayNo(asked, twoLevels), followUpKey: 'IT-8' };
  const step = decideEscalation({ check: failed, now: T0 + 60 * MIN, activity: { updatedMs: T0, done: true }, settings: twoLevels });
  assert.equal(step.kind, 'ended');
  assert.equal(step.check.escalateAt, null);
  assert.equal(step.check.escalationEnded, 'follow-up-done');
});

test('a ticket that could not be reopened (still Done, no follow-up) keeps climbing', () => {
  const failed = { ...sayNo(asked, twoLevels), reopened: false, followUpKey: null };
  const step = decideEscalation({ check: failed, now: T0 + 60 * MIN, activity: { updatedMs: T0, done: true }, settings: twoLevels });
  assert.equal(step.kind, 'escalate');
});

test('re-route: only for a failed fix, only a well-formed account id; clears stuck, restarts the timer', () => {
  const stuck = { ...sayNo(asked, twoLevels), level: 2, stuck: true, escalateAt: null, holderId: 'lead-1' };
  const now = T0 + 5 * 60 * MIN;
  const result = applyReroute({ check: stuck, accountId: '557058:new-person', now });
  assert.equal(result.ok, true);
  assert.equal(result.check.holderId, '557058:new-person');
  assert.equal(result.check.level, 2);
  assert.equal(result.check.stuck, false);
  assert.equal(result.check.reroutedAt, iso(now));
  assert.equal(result.check.escalateAt, iso(now + 60 * MIN));

  assert.deepEqual(applyReroute({ check: asked, accountId: 'x', now }), { ok: false, reason: 'not-failed' });
  assert.deepEqual(applyReroute({ check: stuck, accountId: 'a#b', now }), { ok: false, reason: 'bad-account' });
  assert.deepEqual(applyReroute({ check: stuck, accountId: undefined, now }), { ok: false, reason: 'bad-account' });
});

test('an ended ladder cannot be re-routed, so no ladder starts on it (BUG-027); a stuck one still can', () => {
  for (const reason of ['outside-warranty', 'follow-up-done', 'project-off']) {
    const ended = { state: 'failed', level: 1, escalateAt: null, escalationEnded: reason };
    assert.equal(canReroute(ended), false, reason);
    assert.deepEqual(applyReroute({ check: ended, accountId: '557058:new-person', now: T0 }), {
      ok: false,
      reason: 'not-running',
    });
  }
  assert.equal(canReroute({ state: 'failed', level: 2, stuck: true, escalationEnded: null }), true);
  assert.equal(canReroute({ state: 'asked' }), false);
  assert.equal(canReroute(null), false);
});

test('person or AI agent: app accounts and listed accounts are agents', () => {
  const settings = { ...DEFAULT_SETTINGS, agentAccountIds: ['bot-9'] };
  assert.equal(fixerKindOf(null, settings), 'unknown');
  assert.equal(fixerKindOf({ accountId: 'u1', accountType: 'atlassian' }, settings), 'person');
  assert.equal(fixerKindOf({ accountId: 'u2', accountType: 'app' }, settings), 'agent');
  assert.equal(fixerKindOf({ accountId: 'bot-9', accountType: 'atlassian' }, settings), 'agent');
});

test('ladder comments mention the new holder, or say nobody is set', () => {
  const check = { ...sayNo(asked, threeLevels), level: 2, topLevel: 3, holderId: 'boss-2' };
  const up = ladderComment({ kind: 'escalate', check });
  assert.equal(up.content[0].content[0].attrs.id, 'boss-2');
  assert.match(up.content[0].content.at(-1).text, /no update for 60 minutes, so it moved to escalation level 2 of 3\./);

  const nobody = ladderComment({ kind: 'escalate', check: { ...check, holderId: null } });
  assert.equal(nobody.content[0].content[0].type, 'text');
  assert.match(nobody.content[0].content[0].text, /No one is set for level 2/);

  const stuck = ladderComment({ kind: 'stuck', check: { ...check, level: 3, holderId: 'boss-3' } });
  assert.match(stuck.content[0].content.at(-1).text, /marked stuck/);
});

test('BUG-018: after "Next step now" the ladder comment does not claim the silence period passed', () => {
  const check = { ...sayNo(asked, threeLevels), level: 2, topLevel: 3, holderId: 'boss-2', silenceMinutes: 1 };
  for (const kind of ['escalate', 'stuck']) {
    const auto = ladderComment({ kind, check }).content[0].content.at(-1).text;
    const manual = ladderComment({ kind, check, manual: true }).content[0].content.at(-1).text;
    assert.match(auto, /no update for 1 minute/);
    assert.doesNotMatch(manual, /no update for/);
    assert.match(manual, /"Next step now" was pressed in Try-it mode without waiting/);
  }
  assert.match(ladderComment({ kind: 'escalate', check, manual: true }).content[0].content.at(-1).text, /moved to escalation level 2 of 3./);
});

test('durationText: whole days in days, anything else in minutes', () => {
  assert.equal(durationText(3 * 24 * 60), '3 days');
  assert.equal(durationText(24 * 60), '1 day');
  assert.equal(durationText(5), '5 minutes');
  assert.equal(durationText(1), '1 minute');
});

test('BUG-009: once Jira\'s own time of our last write is known, a person acting 10 s later counts', () => {
  const failed = sayNo(asked, twoLevels);
  const ours = T0 + 3000; // Jira's "updated" read right after our reopen + comment
  const known = markOwnUpdate(failed, ours);
  assert.equal(known.seenUpdatedAt, iso(ours));
  const person = { updatedMs: ours + 10 * 1000, done: false };
  const step = decideEscalation({ check: known, now: T0 + 60 * MIN, activity: person, settings: twoLevels });
  assert.equal(step.kind, 'active');
  assert.equal(step.check.seenUpdatedAt, iso(ours + 10 * 1000));
  // The same update is not counted twice: next time it is "seen", so silence resumes.
  const later = decideEscalation({ check: step.check, now: T0 + 200 * MIN, activity: person, settings: twoLevels });
  assert.equal(later.kind, 'escalate');
});

test('BUG-009: our own write (updated equals the time we stored) is not a person acting', () => {
  const known = markOwnUpdate(sayNo(asked, twoLevels), T0 + 3000);
  const step = decideEscalation({ check: known, now: T0 + 60 * MIN, activity: { updatedMs: T0 + 3000, done: false }, settings: twoLevels });
  assert.equal(step.kind, 'escalate');
});

test('BUG-009: every StillFixed step forgets the old time until it is read again; the 60 s window is only the fallback', () => {
  const known = markOwnUpdate(sayNo(asked, twoLevels), T0 + 3000);
  const climbed = decideEscalation({ check: known, now: T0 + 60 * MIN, activity: { updatedMs: T0 + 3000, done: false }, settings: threeLevels });
  assert.equal(climbed.check.seenUpdatedAt, null);
  assert.equal(sayNo(asked, twoLevels).seenUpdatedAt, null);
  const rerouted = applyReroute({ check: known, accountId: '5b10a2844c20165700ede21g', now: T0 });
  assert.equal(rerouted.check.seenUpdatedAt, null);
  // Fallback (read failed): our comment 20 s after the step is still not mistaken for a person.
  const fallback = decideEscalation({ check: climbed.check, now: T0 + 200 * MIN, activity: { updatedMs: T0 + 60 * MIN + 20000, done: false }, settings: threeLevels });
  assert.equal(fallback.kind, 'escalate');
});

test('BUG-016: the fixer is whoever Jira shows as assignee when the fix is judged', () => {
  const settings = { agentAccountIds: ['bot-9'] };
  const check = { issueId: '1', fixerId: 'presser-1', fixerKind: 'person' };
  // Site automation reassigned it after close: the new assignee is the fixer.
  assert.deepEqual(withCurrentFixer(check, { accountId: 'cassi-2', accountType: 'atlassian' }, settings), {
    ...check,
    fixerId: 'cassi-2',
    fixerKind: 'person',
  });
  assert.equal(withCurrentFixer(check, { accountId: 'bot-9', accountType: 'atlassian' }, settings).fixerKind, 'agent');
  // Same person, nobody assigned, Jira did not answer, or a malformed id: keep the stored fixer (same object).
  assert.equal(withCurrentFixer(check, { accountId: 'presser-1', accountType: 'atlassian' }, settings), check);
  assert.equal(withCurrentFixer(check, null, settings), check);
  assert.equal(withCurrentFixer(check, { accountId: 'bad id/../x' }, settings), check);
});

test('lead 4 Dec: ladder comments go on the watched ticket (the new one after a return) and name the old fix', () => {
  const check = { ...sayNo(asked, threeLevels), level: 2, topLevel: 3, holderId: 'boss-2' };
  assert.equal(watchedIssue(check), '10001'); // no new ticket: this one
  const returned = { ...check, followUpKey: 'IT-9', returnedAs: 'IT-9' };
  assert.equal(watchedIssue(returned), 'IT-9');
  for (const kind of ['escalate', 'stuck']) {
    assert.match(ladderComment({ kind, check: returned }).content[0].content.at(-1).text, /the fix of IT-7 came back as this ticket and the ticket has had no update/);
    assert.match(ladderComment({ kind, check }).content[0].content.at(-1).text, /: this fix came back and/);
  }
  assert.match(ladderComment({ kind: 'escalate', check: returned, manual: true }).content[0].content.at(-1).text, /the fix of IT-7 came back as this ticket and "Next step now"/);
});
