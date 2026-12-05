/**
 * schedule.js - the clock's decisions: what is the next timed step for a check,
 * and is it due now?
 *
 * The life of a check, with the gap G taken from the project's settings:
 *   waiting  --(dueAt reached)-->        asked       (post the question)
 *   asked    --(askedAt + G reached)-->  asked + remindedAt (post ONE reminder)
 *   asked    --(remindedAt + G)-->       unconfirmed (stop; never a third ask)
 *   failed   --(escalateAt reached)-->   look for silence; maybe climb one level (Tier 2,
 *                                         decided in src/logic/escalation.js)
 *
 * Plain JavaScript with no Forge imports, tested with `npm test`.
 */
import { DEFAULT_REMINDER_DAYS, SAFE_ID } from './settings.js';

const MINUTE_MS = 60 * 1000;

// A step counts as due if it falls due within this much of "now". The clock
// runs every five minutes, but each run can start a moment BEFORE a step that
// the previous run scheduled exactly one gap later (seen on 22 Nov: due
// 12:58:12.115, run started 12:58:10). Without this grace the step would slip
// a whole run. Being up to a minute early is harmless for timers of days.
export const DUE_GRACE_MS = 60 * 1000;

// Is a step at ISO time `at` due at `now`? An unreadable time is never due.
const isDue = (at, now, graceMs = DUE_GRACE_MS) => Date.parse(at) <= now + graceMs;

// Older checks (saved before reminders existed) have no gap; use the default.
const gapMsOf = (check) => (check.gapMinutes ?? DEFAULT_REMINDER_DAYS * 24 * 60) * MINUTE_MS;

/**
 * The grace for one check: a tenth of its timer, at most DUE_GRACE_MS. Try-it
 * samples run on 1-minute timers, where a 60 s grace fired a step up to a whole
 * timer early (BUG-018: a ladder climbed 7 s after "No"); they get 6 s. The gap
 * stands for every timer: wait, gap and silence are equal in testing and sample
 * mode, and all days long otherwise (then the 60 s cap applies).
 */
export const graceMsOf = (check) => Math.min(DUE_GRACE_MS, gapMsOf(check) / 10);

/**
 * When is this check's next timed step due?
 * @returns {string|null} an ISO time, or null when nothing more is scheduled
 */
export function nextActionAt(check) {
  const at = stepAt(check);
  // After a failed Jira call the step waits until retryAt (BUG-037), never earlier than its own time.
  return at && check.retryAt && check.retryAt > at ? check.retryAt : at;
}

function stepAt(check) {
  if (check?.state === 'waiting') return check.dueAt;
  if (check?.state === 'asked') {
    const from = check.remindedAt ?? check.askedAt;
    return new Date(Date.parse(from) + gapMsOf(check)).toISOString();
  }
  // The fix came back: the ladder looks for silence at escalateAt (null once it ends).
  if (check?.state === 'failed') return check.escalateAt ?? null;
  return null; // confirmed, partly, unconfirmed, skipped: finished
}

// How long the clock waits before trying a ticket again after Jira did not answer (BUG-037).
export const RETRY_MS = 15 * MINUTE_MS;

/**
 * Jira did not answer (or refused the comment): try this step again RETRY_MS
 * later, not every run, so a few broken tickets cannot hold the oldest slots of
 * the clock's 20-per-run queue (BUG-037).
 */
export const backOff = (check, now) => ({ ...check, retryAt: new Date(now + RETRY_MS).toISOString() });

/**
 * Jira says the ticket no longer exists (HTTP 404): stop chasing it, so it leaves
 * the queue (BUG-037). A fix that came back keeps its "came back" count; only its
 * ladder ends.
 */
export const markGone = (check) =>
  check.state === 'failed' ? { ...check, escalateAt: null, escalationEnded: 'ticket-deleted' } : markSkipped(check, 'deleted');

/**
 * Decide what the clock should do with one check right now.
 *
 * SAFE TO RUN TWICE: Forge may, rarely, run the clock twice. The decision looks
 * only at the check's own state and times, and every step moves the check to a
 * state whose next step is later, so a second run finds nothing to do.
 *
 * @param {object} args
 * @param {object} args.check    - the stored check
 * @param {number} args.now      - current time in milliseconds
 * @param {boolean} args.enabled - is the app switched on for this project?
 * @returns {'ask'|'remind'|'unconfirm'|'escalate'|'stop'|'none'}
 */
export function decideScheduled({ check, now, enabled }) {
  const at = nextActionAt(check);
  if (!at) return 'none';
  if (!enabled) return 'stop'; // project switched off while this check was running
  if (!isDue(at, now, graceMsOf(check))) return 'none';
  if (check.state === 'waiting') return 'ask';
  if (check.state === 'failed') return 'escalate';
  return check.remindedAt ? 'unconfirm' : 'remind';
}

export function markReminded(check, now) {
  return { ...check, remindedAt: new Date(now).toISOString() };
}

export function markUnconfirmed(check, now) {
  return { ...check, state: 'unconfirmed', unconfirmedAt: new Date(now).toISOString() };
}

export function markSkipped(check, skipReason) {
  return { ...check, state: 'skipped', skipReason };
}

/**
 * The address of "My confirmations" (the app's jira:globalPage), documented as
 * /jira/apps/{appId}/{envId}: https://developer.atlassian.com/platform/forge/manifest-reference/modules/jira-global-page/
 * The env id differs between development and production, so it is never hard-coded.
 * @returns {string|null} null when any part is missing or the site address is not https
 */
export function globalPageUrl(baseUrl, appId, environmentId) {
  if (typeof baseUrl !== 'string' || !/^https:\/\/[^/\s]+\/?$/.test(baseUrl) || !appId || !environmentId) return null;
  return `${baseUrl.replace(/\/$/, '')}/jira/apps/${appId}/${environmentId}`;
}

export const CONFIRMATIONS_PAGE = 'StillFixed - My confirmations'; // the global page's title in manifest.yml

/**
 * The question (or the one reminder) as a Jira comment (ADF), mentioning the
 * person who raised the ticket so Jira notifies them. A Forge issue panel only
 * opens when its button is clicked, and only people who can edit the ticket see
 * that button (https://developer.atlassian.com/platform/forge/manifest-reference/modules/jira-issue-panel/),
 * so the comment also names My confirmations, linked when its address is known (BUG-023).
 */
export function questionDoc({ requesterId, reminder = false, confirmationsUrl = null }) {
  const text = (value, marks) => ({ type: 'text', text: value, ...(marks ? { marks } : {}) });
  const start = reminder
    ? 'Reminder: is this still fixed? One click in the StillFixed panel on this ticket'
    : 'Is this still fixed? Please answer with one click in the StillFixed panel on this ticket';
  const content = [
    ...(requesterId ? [{ type: 'mention', attrs: { id: requesterId } }, text(' ')] : []),
    text(`${start} (click the StillFixed button under the ticket's title to open it), or in Apps > `),
    text(CONFIRMATIONS_PAGE, confirmationsUrl ? [{ type: 'link', attrs: { href: confirmationsUrl } }] : null),
    text(reminder ? '. We will not ask again.' : '.'),
  ];
  return { type: 'doc', version: 1, content: [{ type: 'paragraph', content }] };
}

/**
 * The index keys a check should have in storage right now (see the Data
 * model in the team notes). `#` separates the parts because it never appears
 * in an account id, an issue id or an ISO time.
 *   todo#<when>#<issueId>       - the clock finds due work by reading these in order
 *   ask#<accountId>#<issueId>   - "My confirmations" lists one person's open questions
 *   proj#<projectId>#<issueId>  - the team page reads one project's tickets (Tier 2)
 *   req#<requesterId>#<issueId> - the hidden-repeat detector reads one person's tickets (Tier 3)
 * @returns {{todo: string|null, ask: string|null, proj: string|null, req: string|null}}
 */
export function indexKeys(check) {
  if (!check || !SAFE_ID.test(String(check.issueId))) return { todo: null, ask: null, proj: null, req: null };
  const at = nextActionAt(check);
  const askOpen = check.state === 'asked' && SAFE_ID.test(check.requesterId ?? '');
  const hasProject = SAFE_ID.test(String(check.projectId ?? ''));
  return {
    todo: at ? `todo#${at}#${check.issueId}` : null,
    ask: askOpen ? `ask#${check.requesterId}#${check.issueId}` : null,
    proj: hasProject ? `proj#${check.projectId}#${check.issueId}` : null,
    req: SAFE_ID.test(check.requesterId ?? '') ? `req#${check.requesterId}#${check.issueId}` : null,
  };
}

/** What the hidden-repeat detector needs from a check (the value of its req# key). */
export function requesterRow(check) {
  return {
    issueId: check.issueId,
    issueKey: check.issueKey,
    projectId: check.projectId ?? null,
    issueTypeId: check.issueTypeId ?? null,
    state: check.state,
    closedAt: check.closedAt ?? null,
    dueAt: check.dueAt ?? null,
    sample: check.sample === true, // samples and real tickets never match each other (BUG-019)
  };
}

/** The few fields the team page needs from a check (the value of its proj# key). */
export function teamRow(check) {
  return {
    issueId: check.issueId,
    issueKey: check.issueKey ?? null,
    state: check.state,
    bounces: check.bounces ?? 0,
    issueTypeId: check.issueTypeId ?? null,
    issueType: check.issueType ?? null,
    fixerKind: check.fixerKind ?? 'unknown',
    closedAt: check.closedAt ?? null,
    stuck: check.stuck === true,
    sample: check.sample === true, // Try-it sample: the team page says how many
    componentId: check.componentId ?? null, // repeat offenders group by type + component (Tier 3.2)
    componentName: check.componentName ?? null,
    workaround: check.workaround === true, // "workaround only" marker (Tier 3.3)
  };
}

/**
 * Which index keys to delete and which to write when a check changes from
 * `before` (as stored now, or null) to `after`.
 *
 * The current keys are ALWAYS written, so a check whose keys are missing (one
 * saved before v4) gets them. An old key is deleted only when it differs,
 * because storage allows each key only once per transaction.
 * @returns {{deletes: string[], sets: Array<[string, any]>}}
 */
export function indexChanges(before, after) {
  const was = indexKeys(before);
  const now = indexKeys(after);
  const deletes = [];
  const sets = [];
  if (was.todo && was.todo !== now.todo) deletes.push(was.todo);
  if (was.ask && was.ask !== now.ask) deletes.push(was.ask);
  if (now.todo) sets.push([now.todo, after.issueId]);
  if (now.ask) sets.push([now.ask, { issueId: after.issueId, issueKey: after.issueKey, askedAt: after.askedAt }]);
  if (was.proj && was.proj !== now.proj) deletes.push(was.proj);
  if (now.proj) sets.push([now.proj, teamRow(after)]);
  if (was.req && was.req !== now.req) deletes.push(was.req);
  if (now.req) sets.push([now.req, requesterRow(after)]);
  return { deletes, sets };
}

/**
 * From todo keys (already sorted oldest first by storage), keep the issue ids
 * whose time has come (within DUE_GRACE_MS). Stops at the first future key.
 * Only a first sift: keys carry no timers, so decideScheduled then applies each
 * check's own, possibly shorter, grace (graceMsOf) and may answer 'none'.
 * @param {string[]} keys
 * @param {number} now
 * @returns {string[]} issue ids
 */
export function dueIssueIds(keys, now) {
  const ids = [];
  for (const key of keys) {
    const [, at, issueId] = key.split('#');
    if (!isDue(at, now)) break;
    ids.push(issueId);
  }
  return ids;
}

/**
 * The end-of-run log numbers, as they stand AFTER the run did its work.
 * @param {string[]} todoKeys  - the keys read at the start of the run
 * @param {number}   dueCount  - how many of them (from the front) were due
 * @param {Array<string|null>} afterTimes - for each due one: its next step's
 *   time after the run (null when it finished)
 * @returns {{pending: number, next: string|null}}
 *   pending = steps still scheduled among the keys read (at most one page);
 *   next = the earliest of them.
 */
export function runSummary(todoKeys, dueCount, afterTimes) {
  const untouched = todoKeys.slice(dueCount).map((key) => key.split('#')[1]);
  const times = [...untouched, ...afterTimes.filter(Boolean)].sort();
  return { pending: times.length, next: times[0] ?? null };
}
