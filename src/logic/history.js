/**
 * history.js - the tamper-evident history (SPEC feature 2.7).
 *
 * Every ask, answer, escalation and re-route is written down as a small record
 * with who and when. Records are numbered per ticket (seq 1, 2, 3 ...) and
 * each one carries a fingerprint (SHA-256 hash) of itself AND of the record
 * before it. Change, delete or reorder any record and the chain no longer
 * adds up, which verifyChain reports. The check keeps the newest seq and hash
 * (`historyHead`), so deleting the newest records shows up too.
 *
 * Honest limit (SPEC 10): tamper-EVIDENT, not tamper-proof. Someone with full
 * access to the app's storage could rewrite the whole chain consistently.
 *
 * WHERE EVENTS COME FROM: nobody has to remember to log. storage.saveCheck
 * compares the check before and after every save (historyEvents below), so
 * every state change made anywhere in the app is recorded the same way.
 *
 * Plain JavaScript; `node:crypto` is Node's built-in library, not a Forge
 * import, and the Forge Node.js runtime supports built-in modules
 * (https://developer.atlassian.com/platform/forge/function-reference/nodejs-runtime/).
 */
import { createHash } from 'node:crypto';
import { workaroundEvents } from './workaround.js';

/** The "previous hash" of the first record. */
export const GENESIS = '0'.repeat(64);

const ANSWER_OF = { confirmed: 'yes', partly: 'partly', failed: 'no' };

/**
 * What happened between two versions of a check, as history events.
 * @param {object|null} before - as stored before this save (null = new)
 * @param {object} after       - what is being saved
 * @returns {Array<{kind: string, detail: object}>} in the order they happened
 */
export function historyEvents(before, after) {
  const events = [];
  const add = (kind, detail = {}) => events.push({ kind, detail });

  // A new warranty: the first close, or the ticket closed again after a failed fix.
  if (!before || before.closedAt !== after.closedAt) {
    if (after.state === 'skipped') add('skipped', { reason: after.skipReason ?? null });
    else if (after.state === 'waiting') add('warranty-started', { dueAt: after.dueAt });
    return events;
  }

  // Hidden repeat (Tier 3): a new ticket was confirmed as the same problem.
  const returned = Boolean(after.returnedAs) && after.returnedAs !== before.returnedAs;
  if (returned) add('repeat-linked', { issueKey: after.returnedAs, inWarranty: after.escalationEnded !== 'outside-warranty' });

  if (before.state !== after.state && !returned) {
    if (after.state === 'asked') add('asked');
    else if (before.state === 'asked' && after.state === 'waiting') add('ask-undone');
    else if (ANSWER_OF[after.state] && before.state === 'asked') add('answered', { answer: ANSWER_OF[after.state] });
    else if (after.state === 'unconfirmed') add('unconfirmed');
    else if (after.state === 'skipped') add('skipped', { reason: after.skipReason ?? null });
    else add('state', { from: before.state, to: after.state });
  }

  if (!before.remindedAt && after.remindedAt) add('reminded');
  if (before.remindedAt && !after.remindedAt) add('reminder-undone');

  const reopenNew = after.reopened != null && before.reopened == null;
  if (!returned && (reopenNew || (after.followUpKey && after.followUpKey !== before.followUpKey))) {
    add('reopened', { reopened: after.reopened === true, followUpKey: after.followUpKey ?? null });
  }

  // The ladder only means something while the fix is "failed".
  if (after.state === 'failed') {
    const fromLevel = before.state === 'failed' ? before.level ?? 1 : null;
    if (after.reroutedAt && after.reroutedAt !== before.reroutedAt) {
      add('rerouted', { holderId: after.holderId ?? null });
    } else if (fromLevel !== null && (after.level ?? 1) > fromLevel) {
      add('escalated', { fromLevel, toLevel: after.level, holderId: after.holderId ?? null });
    } else if (after.holderId && !before.holderId && !after.escalationEnded) {
      // The first holder, set straight after a "No". Not when the ladder never ran:
      // a repeat found after the warranty chases nobody, so nobody was "sent" (BUG-022).
      add('escalated', { fromLevel: null, toLevel: after.level ?? 1, holderId: after.holderId });
    }
    if (after.stuck && !before.stuck) add('stuck', { level: after.level ?? 1 });
    if (after.escalationEnded && after.escalationEnded !== before.escalationEnded) {
      add('escalation-ended', { reason: after.escalationEnded });
    }
  }
  events.push(...workaroundEvents(before, after)); // "workaround only" set or cleared (Tier 3.3)
  return events;
}

/**
 * The fingerprint of one record. Field order is fixed by the array.
 * `detail` is hashed with its keys sorted because Forge storage gives objects
 * back with their keys in a different order than they were written (seen live
 * 30 Nov: {reopened, followUpKey} came back as {followUpKey, reopened}), and
 * JSON.stringify depends on key order. Details are flat (no nested objects).
 */
export function hashOf({ seq, at, issueId, kind, actorId, detail, prevHash }) {
  const sortedDetail = Object.fromEntries(Object.entries(detail ?? {}).sort(([a], [b]) => (a < b ? -1 : 1)));
  return createHash('sha256')
    .update(JSON.stringify([seq, at, issueId, kind, actorId, sortedDetail, prevHash]))
    .digest('hex');
}

/** The storage key of one record; seq is padded so keys sort in order. */
export const eventKey = (issueId, seq) => `event#${issueId}#${String(seq).padStart(6, '0')}`;

/**
 * Turn events into chained records, continuing from `head` (the newest
 * stored record, or null for a ticket with no history yet).
 * @param {object} args
 * @param {{seq: number, hash: string}|null} args.head
 * @param {Array<{kind: string, detail: object}>} args.events
 * @param {string} args.issueId
 * @param {string} args.actorId - an account id from Forge, or 'app'
 * @param {number} args.now
 * @returns {{head: object|null, records: Array<[string, object]>}} key/record pairs
 */
export function chainEvents({ head, events, issueId, actorId, now }) {
  let seq = head?.seq ?? 0;
  let prevHash = head?.hash ?? GENESIS;
  const at = new Date(now).toISOString();
  const records = [];
  for (const { kind, detail } of events) {
    seq += 1;
    const record = { seq, at, issueId, kind, actorId, detail, prevHash };
    record.hash = hashOf(record);
    records.push([eventKey(issueId, seq), record]);
    prevHash = record.hash;
  }
  return { head: seq ? { seq, hash: prevHash } : head ?? null, records };
}

/**
 * Recompute the chain and say whether it is intact.
 * @param {object[]} records - the ticket's records, sorted by seq
 * @param {{seq: number, hash: string}|null|undefined} head - from the check
 * @returns {{verified: boolean, brokenAt: number|null}} brokenAt = first bad seq
 */
export function verifyChain(records, head) {
  let prevHash = GENESIS;
  for (const [i, record] of records.entries()) {
    const expectedSeq = i + 1;
    if (record?.seq !== expectedSeq || record.prevHash !== prevHash || hashOf(record) !== record.hash) {
      return { verified: false, brokenAt: expectedSeq };
    }
    prevHash = record.hash;
  }
  // The newest records were deleted (or extra ones added) if the head disagrees.
  const headSeq = head?.seq ?? 0;
  if (headSeq !== records.length || (headSeq > 0 && head.hash !== prevHash)) {
    return { verified: false, brokenAt: Math.min(records.length, headSeq) + 1 };
  }
  return { verified: true, brokenAt: null };
}
