/**
 * repeat.js - the hidden-repeat detector (SPEC 3.1).
 *
 * Reopen counts miss a common case: the fix did not hold, but instead of
 * reopening the old ticket the person simply raises a new one. When someone
 * raises a ticket soon after one of theirs that closed but was never confirmed
 * fixed, StillFixed asks on the new ticket: "Is this the same problem as X?"
 * One click links them and counts the old fix as failed. If the old ticket was
 * still under warranty (its question not yet due), it is a WARRANTY RETURN: the
 * old ticket's escalation ladder starts at once and the original fixer is told.
 *
 * Plain JavaScript with no Forge imports, tested with `npm test`. The trigger
 * and resolvers that use it are src/trigger.js and src/resolvers/index.js.
 */
import { parseJiraDate } from './closure.js';
import { startLadder, stopLadder } from './escalation.js';
import { CONFIRMATIONS_PAGE } from './schedule.js';

const DAY_MS = 24 * 60 * 60 * 1000;

// "Closed but not confirmed fixed": still waiting, question open, never
// answered, or answered "partly". Confirmed and already-failed ones are not.
export const OPEN_STATES = ['waiting', 'asked', 'unconfirmed', 'partly'];

/**
 * Find the earlier ticket a newly created one may repeat.
 * @param {object} args
 * @param {object} args.issue  - the NEW issue from Jira REST (fields reporter, project, issuetype, created)
 * @param {object[]} args.rows - the reporter's earlier tickets (req# rows, see requesterRow)
 * @param {number} args.windowDays - settings.repeatWindowDays
 * @param {boolean} [args.sample] - the new ticket is a Try-it sample
 * @param {string} [args.originalIssueId] - for a sample: the sample it was raised "again" from
 * @returns {{row: object, inWarranty: boolean} | null}
 *   inWarranty: created before the old ticket's question was due, or the
 *   question has not been asked yet (the warranty period ends with the question).
 */
export function findOriginal({ issue, rows, windowDays, sample = false, originalIssueId = null }) {
  const fields = issue?.fields ?? {};
  const createdMs = parseJiraDate(fields.created);
  if (Number.isNaN(createdMs)) return null;
  const projectId = String(fields.project?.id ?? '');
  const typeId = String(fields.issuetype?.id ?? '');

  // Samples and real tickets never match each other, and a sample only matches the
  // sample its "Raise the same problem again" was pressed on (BUG-019).
  const sameKind = (row) => (sample ? row.issueId === String(originalIssueId) : row.sample !== true);
  const matches = (rows ?? []).filter((row) => {
    const closedMs = Date.parse(row?.closedAt ?? '');
    return (
      sameKind(row) &&
      row.issueId !== String(issue.id) &&
      String(row.projectId) === projectId &&
      String(row.issueTypeId) === typeId &&
      OPEN_STATES.includes(row.state) &&
      closedMs <= createdMs &&
      createdMs - closedMs <= windowDays * DAY_MS
    );
  });
  if (matches.length === 0) return null;
  const row = matches.sort((a, b) => Date.parse(b.closedAt) - Date.parse(a.closedAt))[0];
  return { row, inWarranty: row.state === 'waiting' || createdMs < Date.parse(row.dueAt) };
}

/** The suggestion stored on the new ticket (the value of its repeat# key). */
export function newSuggestion({ issue, original, inWarranty, now }) {
  return {
    issueId: String(issue.id),
    issueKey: issue.key,
    projectId: String(issue.fields?.project?.id ?? ''),
    requesterId: issue.fields?.reporter?.accountId ?? null,
    originalIssueId: original.issueId,
    originalIssueKey: original.issueKey,
    inWarranty,
    createdAt: new Date(now).toISOString(),
    state: 'suggested',
  };
}

/**
 * Check an answer to "is this the same problem?" and record it on the suggestion.
 * SECURITY: the caller must already have decided the person may answer (the
 * reporter, or someone Jira says may edit the ticket). `same` comes from the
 * screen, so it must be a real boolean.
 * @returns {{ok: true, suggestion: object} | {ok: false, reason: 'no-repeat'|'not-open'|'bad-answer'}}
 */
export function decideRepeat({ suggestion, same, accountId, now }) {
  if (!suggestion) return { ok: false, reason: 'no-repeat' };
  if (suggestion.state !== 'suggested') return { ok: false, reason: 'not-open' };
  if (typeof same !== 'boolean') return { ok: false, reason: 'bad-answer' };
  return {
    ok: true,
    suggestion: {
      ...suggestion,
      state: same ? 'linked' : 'dismissed',
      decidedBy: accountId,
      decidedAt: new Date(now).toISOString(),
    },
  };
}

/**
 * The OLD check after "yes, the same problem": the fix failed (counted), and
 * the new ticket is where the work now happens, so the ladder watches it
 * (followUpKey). In warranty, the ladder starts now; otherwise it is recorded
 * but not chased. Returns null when the old check is no longer open (someone
 * answered it meanwhile), so a stale suggestion cannot overwrite a newer answer.
 */
export function markReturned(check, { newIssueKey, inWarranty, now, settings }) {
  if (!check || !OPEN_STATES.includes(check.state)) return null;
  const failed = {
    ...check,
    state: 'failed',
    bounces: (check.bounces ?? 0) + 1,
    answeredAt: new Date(now).toISOString(),
    reopened: false,
    followUpKey: newIssueKey,
    returnedAs: newIssueKey,
  };
  const laddered = startLadder(failed, { now, settings });
  return inWarranty ? laddered : stopLadder(laddered, 'outside-warranty');
}

// --- Comments (ADF: Jira's document format) ----------------------------------

const text = (value) => ({ type: 'text', text: value });
const mention = (id) => (id ? [{ type: 'mention', attrs: { id } }, text(' ')] : []);
const doc = (...content) => ({ type: 'doc', version: 1, content: [{ type: 'paragraph', content }] });

/**
 * "Same problem?" questions waiting for one person on My confirmations (BUG-029):
 * still open, on tickets THEY raised, oldest first. Someone who can only edit the
 * ticket answers on its panel instead.
 * @param {object[]} suggestions - repeat# records
 * @param {string} accountId - from Forge's context, never from the screen
 */
export function openRepeatsFor(suggestions, accountId) {
  if (!accountId) return [];
  return (suggestions ?? [])
    .filter((s) => s?.state === 'suggested' && s.requesterId === accountId)
    .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
}

/**
 * The question on the new ticket, mentioning the person who raised it. The panel
 * opens only from its button, which only people who can edit the ticket see
 * (BUG-023), so it also names My confirmations, linked when its address is known (BUG-029).
 */
export function repeatQuestion({ requesterId, originalIssueKey, confirmationsUrl = null }) {
  const link = confirmationsUrl ? [{ type: 'link', attrs: { href: confirmationsUrl } }] : null;
  return doc(
    ...mention(requesterId),
    text(
      `StillFixed: is this the same problem as ${originalIssueKey}? ` +
        "Answer with one click in the StillFixed panel on this ticket (click the StillFixed button under the ticket's title to open it), or in Apps > "
    ),
    { ...text(CONFIRMATIONS_PAGE), ...(link ? { marks: link } : {}) },
    text('.')
  );
}

/** The comment on the new ticket once it is confirmed as the same problem. */
export function returnedComment({ originalIssueKey, inWarranty, fixerId }) {
  const what = inWarranty
    ? `Warranty return: this is the same problem as ${originalIssueKey}, which was still under warranty. ` +
      'StillFixed linked the two tickets, counted that fix as one that did not hold, and started its escalation.'
    : `This is the same problem as ${originalIssueKey}. StillFixed linked the two tickets and counted that fix as one that did not hold.`;
  return doc(...mention(fixerId), text(`StillFixed: ${what}`));
}
