/**
 * closure.js - decides whether a ticket update should start a "warranty".
 *
 * WHY THIS FILE HAS NO FORGE IMPORTS
 * Everything in src/logic is plain JavaScript: data in, decision out. It never
 * talks to Jira or to storage. That means we can test it on a laptop with
 * `npm test`, with no Atlassian site involved. The files that DO talk to Jira
 * (trigger.js, storage.js) stay thin and simply call into here.
 */

import { DEFAULT_SETTINGS, skipReasonFor, timingFor } from './settings.js';
import { fixerKindOf } from './escalation.js';

// Re-exported because the tests import it from this file.
export { DEFAULT_WARRANTY_DAYS } from './settings.js';

// A ticket counts as "just closed" if its status moved into Done within this
// many minutes. Jira tells us about an update within seconds, so ten minutes is
// generous. The point of the window is to ignore old tickets that were closed
// long ago and are merely being edited today.
export const JUST_CLOSED_MINUTES = 10;

const MINUTE_MS = 60 * 1000;

/**
 * Is this ticket in a "Done" kind of status?
 *
 * Every Jira status belongs to one of three categories: "new" (to do),
 * "indeterminate" (in progress) or "done". Teams rename statuses freely
 * ("Closed", "Resolved", "Declined"), but the category key stays the same, so
 * we test the category and not the status name.
 *
 * @param {object} fields - the `fields` object of a Jira issue from the REST API
 * @returns {boolean}
 */
export function isDone(fields) {
  return fields?.status?.statusCategory?.key === 'done';
}

/**
 * Turn a Jira timestamp into milliseconds.
 *
 * Jira writes time zones as "+0000" (no colon). The strict standard format is
 * "+00:00". Most JavaScript engines accept both, but we insert the colon
 * ourselves so the result never depends on which engine is running.
 *
 * @param {string} text - e.g. "2026-11-16T09:00:00.000+0000"
 * @returns {number} milliseconds since 1970, or NaN if the text is unusable
 */
export function parseJiraDate(text) {
  if (typeof text !== 'string') return NaN;
  return Date.parse(text.replace(/([+-]\d{2})(\d{2})$/, '$1:$2'));
}

/**
 * Decide what to do when Jira tells us a ticket was updated.
 *
 * HOW WE KNOW A TICKET WAS JUST CLOSED
 * Jira keeps a field on every ticket called `statuscategorychangedate`: the
 * moment its status last moved between the three categories. If a ticket is in
 * Done and that moment was a few minutes ago, the update we are looking at is
 * the one that closed it. We rely on Jira's own record here, not on the shape
 * of the event message.
 *
 * A warranty starts only when ALL of these are true:
 *   1. the ticket is in a Done status,
 *   2. we are not already tracking it,
 *   3. it moved into Done within the last JUST_CLOSED_MINUTES,
 *   4. the app is switched on for the ticket's project,
 *   5. no skip rule matches (SPEC 1.8). If one does, we still return a check,
 *      in state 'skipped', so the ticket panel can say why it is not checked.
 *
 * @param {object}  args
 * @param {object}  args.issue          - the issue as returned by Jira REST
 * @param {object|null} args.existingCheck - a check we already stored, if any
 * @param {number}  args.now            - current time in milliseconds
 * @param {object} [args.settings]      - the project's settings (src/logic/settings.js)
 * @param {boolean} [args.sample]       - a Try-it sample ticket (src/logic/tryit.js)
 * @returns {{start: boolean, reason?: string, check?: object}}
 *   `check` is present when there is something to store. `reason` is a short
 *   code for the logs: 'not-done', 'already-tracked', 'closed-earlier',
 *   'project-off', or 'skip-<skipReason>'.
 */
export function decideOnUpdate({ issue, existingCheck, now, settings = DEFAULT_SETTINGS, sample = false }) {
  const fields = issue?.fields;

  if (!isDone(fields)) return { start: false, reason: 'not-done' };
  // A check that is still running blocks a new one. A finished check (answered,
  // or failed and reopened) does not: closing the ticket again starts a fresh
  // warranty, and the failure count is carried forward below.
  const stillRunning = ['waiting', 'asked'].includes(existingCheck?.state);
  if (stillRunning) return { start: false, reason: 'already-tracked' };

  const closedAtMs = parseJiraDate(fields.statuscategorychangedate);
  const justClosed = now - closedAtMs <= JUST_CLOSED_MINUTES * MINUTE_MS;

  // If the date is missing or unreadable, closedAtMs is NaN and the comparison
  // above is false, so we safely do nothing.
  if (!justClosed) return { start: false, reason: 'closed-earlier' };

  // Switched off for this project: store nothing at all (SPEC 10, "only touch
  // tickets in projects where the app is switched on").
  if (settings.enabled === false) return { start: false, reason: 'project-off' };

  const issueTypeId = fields.issuetype?.id ?? null;
  const requesterId = fields.reporter?.accountId ?? null; // the person we will ask
  const resolution = fields.resolution?.name ?? null;
  const { waitMinutes, gapMinutes, silenceMinutes, testing } = timingFor(settings, issueTypeId);

  // We store account IDs only - never names or email addresses (SPEC section 10).
  const check = {
    issueId: String(issue.id),
    issueKey: issue.key,
    projectId: fields.project?.id ?? null,
    issueType: fields.issuetype?.name ?? null,
    issueTypeId,
    // First component, for grouping repeat offenders by kind of work (SPEC 3.2).
    componentId: fields.components?.[0]?.id ? String(fields.components[0].id) : null,
    componentName: fields.components?.[0]?.name ?? null,
    resolution,
    requesterId,
    fixerId: fields.assignee?.accountId ?? null, // the person who did the work
    fixerKind: fixerKindOf(fields.assignee, settings), // person / agent / unknown (SPEC 2.9)
    closedAt: new Date(closedAtMs).toISOString(),
    dueAt: new Date(closedAtMs + waitMinutes * MINUTE_MS).toISOString(),
    gapMinutes, // time to the reminder, then to "unconfirmed"
    silenceMinutes, // if the fix comes back: quiet time before it climbs a level
    testing, // true when the testing-only short wait was used
    state: 'waiting', // waiting -> asked -> confirmed / failed / unconfirmed
    bounces: existingCheck?.bounces ?? 0, // how many times this ticket's fix has failed
    level: existingCheck?.level ?? 1, // escalation level reached so far (src/logic/escalation.js)
    ...(sample ? { sample: true } : {}), // Try-it sample ticket (Tier 3.7)
  };

  const skipReason = skipReasonFor(settings, { issueTypeId, resolution, requesterId });
  if (skipReason) {
    return { start: false, reason: `skip-${skipReason}`, check: { ...check, state: 'skipped', skipReason } };
  }

  return { start: true, check };
}
