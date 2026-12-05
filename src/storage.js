/**
 * storage.js - the only file that reads and writes StillFixed's stored data.
 *
 * Forge gives every app its own key-value store, kept inside Atlassian's cloud.
 * Think of it as a dictionary that survives between runs: save a value under a
 * key, read it back later by the same key. Using it needs the `storage:app`
 * scope in manifest.yml.
 *
 * Keeping all storage calls in one small file means that if we change how data
 * is stored later, only this file changes.
 *
 * INDEX KEYS
 * The store can only search by "keys that begin with ..." and returns keys in
 * sorted order (https://developer.atlassian.com/platform/forge/storage-reference/kvs-api-query/).
 * So besides the check itself we keep small "index" keys per check (see
 * indexKeys in src/logic/schedule.js), and saveCheck keeps them in step:
 *   todo#<when>#<issueId>      lets the clock find due work without reading every check
 *   ask#<accountId>#<issueId>  lets "My confirmations" list one person's open questions
 *   proj#<projectId>#<issueId> lets the team page read one project's tickets
 *   req#<requesterId>#<issueId> lets the hidden-repeat detector read one person's tickets
 *
 * HISTORY (Tier 2): saveCheck also appends the ticket's history records
 *   event#<issueId>#<seq>      one per ask, answer, escalation, re-route ...
 * in the same transaction (see src/logic/history.js).
 */
import { kvs, WhereConditions } from '@forge/kvs';
import { indexChanges } from './logic/schedule';
import { withDefaults } from './logic/settings';
import { chainEvents, eventKey, historyEvents } from './logic/history';
import { claimKey, rootCauseTakeover } from './logic/claim';
import { randomUUID } from 'node:crypto';

// One record per ticket. The key looks like "check:10001".
const checkKey = (issueId) => `check:${issueId}`;
const settingsKey = (projectId) => `settings:${projectId}`;

/**
 * Read the stored check for a ticket.
 * @param {string} issueId - Jira's numeric issue id
 * @returns {Promise<object|null>} the check, or null if we are not tracking it
 */
export async function getCheck(issueId) {
  // kvs.get resolves to undefined when the key does not exist. We turn that
  // into null so callers have one clear "nothing here" value to test for.
  return (await kvs.get(checkKey(issueId))) ?? null;
}

/**
 * Save (create or replace) the check for a ticket, move its index keys, and
 * append what changed to its history.
 *
 * Everything happens in ONE transaction: the check, its index keys and its new
 * history records all change, or none of them do, so they can never disagree
 * (https://developer.atlassian.com/platform/forge/storage-reference/kvs-transactions/).
 * A transaction allows 25 operations; a save uses at most about 12.
 *
 * @param {object} check - a record produced by src/logic
 * @param {string} [actorId] - who caused this change: the account id Forge
 *   supplied for the caller, or 'app' for the clock and triggers
 * @returns {Promise<object>} the check as saved (with its new history head)
 */
export async function saveCheck(check, actorId = 'app') {
  // kvs.get is "strictly consistent": it always returns the latest value.
  const before = await getCheck(check.issueId);
  const { head, records } = chainEvents({
    head: before?.historyHead ?? null,
    events: historyEvents(before, check),
    issueId: check.issueId,
    actorId,
    now: Date.now(),
  });
  // The head always comes from what is stored, never from the caller's copy.
  const { historyHead: _ignored, ...rest } = check;
  const saved = head ? { ...rest, historyHead: head } : rest;
  const { deletes, sets } = indexChanges(before, saved);

  let tx = kvs.transact().set(checkKey(saved.issueId), saved);
  for (const key of deletes) tx = tx.delete(key);
  for (const [key, value] of [...sets, ...records]) tx = tx.set(key, value);
  await tx.execute();
  return saved;
}

/**
 * Every key/value under a prefix, page by page, up to maxPages pages of 100.
 * @returns {Promise<{values: any[], truncated: boolean}>}
 */
async function readPrefix(prefix, maxPages) {
  const values = [];
  let cursor;
  for (let page = 0; page < maxPages; page += 1) {
    let query = kvs.query().where('key', WhereConditions.beginsWith(prefix)).limit(100);
    if (cursor) query = query.cursor(cursor);
    const result = await query.getMany();
    values.push(...result.results.map((r) => r.value));
    cursor = result.nextCursor;
    if (!cursor) return { values, truncated: false };
  }
  return { values, truncated: true };
}

/**
 * The team rows (proj# keys) of one project, for the team page.
 * shortcut: reads at most 1000 tickets per page view; add a stored running total if a project outgrows that
 */
export function listTeamRows(projectId) {
  return readPrefix(`proj#${projectId}#`, 10);
}

/**
 * A ticket's history records, oldest first.
 * Queries are "eventually consistent", so a record saved a moment ago may be
 * missing from the query; any gap up to the check's head is filled by reading
 * those keys directly (kvs.get is strictly consistent).
 * @param {string} issueId
 * @param {{seq: number}|null|undefined} head - from the stored check
 */
export async function listHistory(issueId, head) {
  const { values } = await readPrefix(`event#${issueId}#`, 5);
  const bySeq = new Map(values.map((r) => [r.seq, r]));
  for (let seq = 1; seq <= Math.min(head?.seq ?? 0, 500); seq += 1) {
    if (!bySeq.has(seq)) {
      const record = await kvs.get(eventKey(issueId, seq));
      if (record) bySeq.set(seq, record);
    }
  }
  return [...bySeq.values()].sort((a, b) => a.seq - b.seq);
}

/**
 * The oldest todo keys, up to `limit` (storage returns at most 100 per call).
 * The clock reads them in time order and stops at the first one not yet due.
 * Note: queries are "eventually consistent" (a just-deleted key can still show
 * for a moment), which is fine because the clock re-reads each check before acting.
 * @returns {Promise<string[]>}
 */
export async function listTodoKeys(limit) {
  const { results } = await kvs.query().where('key', WhereConditions.beginsWith('todo#')).limit(limit).getMany();
  return results.map((r) => r.key);
}

/**
 * Open questions waiting for one person, from their ask# index keys.
 * @param {string} accountId - from Forge's context, never from the screen
 * @returns {Promise<Array<{issueId: string, issueKey: string, askedAt: string}>>}
 */
export async function listOpenQuestionsFor(accountId) {
  const { results } = await kvs
    .query()
    .where('key', WhereConditions.beginsWith(`ask#${accountId}#`))
    .limit(100)
    .getMany();
  return results.map((r) => r.value);
}

/**
 * Try-it mode (Tier 3.7): remember that a ticket is a sample StillFixed created.
 * Only startTryIt writes this key, so a real ticket can never become a sample.
 */
export async function markSample(record) {
  await kvs.set(`sample#${record.issueId}`, record);
}

/** Is this ticket a Try-it sample? @returns {Promise<boolean>} */
export async function isSample(issueId) {
  return Boolean(await kvs.get(`sample#${issueId}`));
}

/**
 * Hidden-repeat detector (Tier 3): one person's earlier tickets (req# rows).
 * shortcut: reads the first 100; a requester with more tracked tickets is only matched against those 100
 * @param {string} accountId - the new ticket's reporter, read from Jira
 */
export async function listRequesterRows(accountId) {
  return (await readPrefix(`req#${accountId}#`, 1)).values;
}

/** The "same problem?" suggestion stored on a new ticket, or null. */
export async function getRepeat(issueId) {
  return (await kvs.get(`repeat#${issueId}`)) ?? null;
}

/**
 * Every "same problem?" suggestion on the site, for My confirmations (BUG-029).
 * shortcut: scans all repeat# keys (up to 500) on each page view; add a per-requester index key if a site gets more
 */
export async function listRepeats() {
  return (await readPrefix('repeat#', 5)).values;
}

/** Store (update) a suggestion. Only call with output of src/logic/repeat.js. */
export async function saveRepeat(record) {
  await kvs.set(`repeat#${record.issueId}`, record);
}

/**
 * Store a NEW suggestion, unless this ticket already has one (Forge may deliver
 * the created event twice). Only the call that wins posts the question.
 * @returns {Promise<boolean>} true if this call created it
 */
export async function claimRepeat(record) {
  return (await claimKey(kvs, `repeat#${record.issueId}`, record, { token: randomUUID() })).ok;
}

/** Repeat offenders (Tier 3.2): the root-cause ticket raised for a group, or null. */
export async function getRootCause(projectId, groupKey) {
  return (await kvs.get(`rootcause#${projectId}#${groupKey}`)) ?? null;
}

/** Remember a raised root-cause ticket. groupKey must pass isGroupKey. */
export async function saveRootCause(projectId, record) {
  await kvs.set(`rootcause#${projectId}#${record.groupKey}`, { ...record, state: 'raised' });
}

/**
 * Reserve a group's root-cause ticket BEFORE creating it in Jira, so a double
 * click cannot raise two. A reservation left by a crashed call is taken over
 * after 2 minutes (src/logic/claim.js).
 * @returns {Promise<{ok: true} | {ok: false, existing: object|null}>}
 *   existing.state 'raised' = already done; 'pending' = another call is on it
 */
export function claimRootCause(projectId, groupKey, accountId) {
  const now = Date.now();
  return claimKey(
    kvs,
    `rootcause#${projectId}#${groupKey}`,
    { groupKey, state: 'pending', pendingAt: new Date(now).toISOString(), createdBy: accountId },
    { token: randomUUID(), canTake: rootCauseTakeover(now) }
  );
}

/** Give a reservation back (Jira refused to create the ticket), so it can be tried again. */
export async function releaseRootCause(projectId, groupKey) {
  await kvs.delete(`rootcause#${projectId}#${groupKey}`);
}

/** A project's settings, with defaults for anything not saved yet. */
export async function getSettings(projectId) {
  return withDefaults(projectId ? await kvs.get(settingsKey(projectId)) : null);
}

/** Store a project's settings. Only call with output of validateSettings. */
export async function saveSettings(projectId, settings) {
  await kvs.set(settingsKey(projectId), settings);
}

/**
 * One-off: give older checks the index keys they are missing (todo/ask from
 * v4, proj# from Tier 2, req# from Tier 3), so the clock, the team page and the
 * repeat detector can find them. Runs
 * once per site, then a flag stops it. Re-saving an unchanged check adds no
 * history records.
 * shortcut: reads every check:* key once, fine for the few pre-v4 checks on the dev site; delete after the final dev run
 */
export async function indexOldChecksOnce() {
  const FLAG = 'meta#index-v5'; // v4 req# rows had no sample flag (BUG-019); v3 no req# keys; v2 no proj# keys; v1 no keys (fixed in 3.5.0)
  if (await kvs.get(FLAG)) return 0;
  let cursor;
  let count = 0;
  do {
    let query = kvs.query().where('key', WhereConditions.beginsWith('check:')).limit(100);
    if (cursor) query = query.cursor(cursor);
    const page = await query.getMany();
    for (const { value } of page.results) {
      await saveCheck(value);
      count += 1;
    }
    cursor = page.nextCursor;
  } while (cursor);
  await kvs.set(FLAG, true);
  return count;
}
