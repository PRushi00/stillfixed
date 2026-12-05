/**
 * trigger.js - runs every time any Jira ticket on the site is updated.
 *
 * A "trigger" is a function that Atlassian calls for us when something happens.
 * manifest.yml subscribes this one to the event `avi:jira:updated:issue`.
 *
 * WHY THIS RUNS "AS THE APP"
 * Nobody is sitting at a screen when a trigger fires, so there is no logged-in
 * user to act as. `api.asApp()` makes the request with the app's own identity.
 * That is the one place StillFixed is allowed to do this (SPEC section 10). It
 * only READS the ticket here; it changes nothing in Jira.
 */
import api, { route } from '@forge/api';
import { decideOnUpdate } from './logic/closure';
import { sampleSettings } from './logic/tryit';
import { findOriginal, newSuggestion, repeatQuestion } from './logic/repeat';
import { getNewIssue, myConfirmationsUrl, postComment } from './jira';
import {
  getCheck,
  getRepeat,
  claimRepeat,
  getSettings,
  isSample,
  listRequesterRows,
  saveCheck,
} from './storage';

/**
 * @param {object} event - the payload Atlassian sends for an updated issue
 */
export async function onIssueUpdated(event) {
  const issueId = event?.issue?.id;
  if (!issueId) {
    console.warn('StillFixed: received an update event with no issue id');
    return;
  }
  await handleIssueUpdate(String(issueId));
}

/**
 * Look at one ticket and start a warranty if it was just closed. Called by the
 * trigger, and directly by Try-it right after it closes a sample ticket (Forge
 * may not deliver that event to us, because the app itself caused it).
 * @returns {Promise<object|null>} the check stored, or null if nothing was stored
 */
export async function handleIssueUpdate(issueId) {

  // Ask Jira for the ticket's current state. We decide from Jira's own record
  // of the ticket, not from the contents of the event message. `route` safely
  // builds the URL so a strange id cannot alter the path. We request only the
  // fields we need.
  const response = await api
    .asApp()
    .requestJira(
      route`/rest/api/3/issue/${issueId}?fields=status,statuscategorychangedate,reporter,assignee,issuetype,project,resolution,components`,
      { headers: { Accept: 'application/json' } }
    );

  if (!response.ok) {
    console.error(`StillFixed: could not read issue ${issueId} (HTTP ${response.status})`);
    return null;
  }

  const issue = await response.json();
  // Our stored record for this ticket (if any), its project's settings (wait
  // times, skip rules) and whether it is a Try-it sample. The reads do not
  // depend on each other, so Promise.all runs them at the same time.
  const [existingCheck, projectSettings, sample] = await Promise.all([
    getCheck(String(issueId)),
    getSettings(issue.fields?.project?.id),
    isSample(String(issueId)),
  ]);
  // A sample ticket runs on 1-minute timers with no skip rules (src/logic/tryit.js).
  const settings = sample ? sampleSettings(projectSettings) : projectSettings;

  // All the actual deciding happens in plain, tested JavaScript.
  const decision = decideOnUpdate({ issue, existingCheck, now: Date.now(), settings, sample });

  // One log line per update, with no personal data: which ticket, what status,
  // and what we decided. `forge logs` shows these, which is how we debug.
  const status = issue.fields?.status;
  console.log(
    `StillFixed: update on ${issue.key} | status="${status?.name}" ` +
      `category=${status?.statusCategory?.key} | ` +
      (decision.start ? 'decision=start-warranty' : `decision=skip (${decision.reason})`)
  );

  // Nothing to store (not closed, already tracked, project switched off).
  if (!decision.check) return null;

  // Either a new warranty (state 'waiting') or a skipped one (state 'skipped',
  // so the ticket panel can say why this ticket is not being checked).
  const saved = await saveCheck(decision.check);
  if (decision.start) {
    console.log(
      `StillFixed: warranty started for ${decision.check.issueKey}, question due ${decision.check.dueAt}` +
        (sample ? ' (Try-it sample)' : decision.check.testing ? ' (testing wait)' : '')
    );
  }
  return saved;
}

// ---------------------------------------------------------------------------
// Hidden-repeat detector (SPEC 3.1): runs when any ticket is CREATED
// (manifest: trigger on avi:jira:created:issue, ignoreSelf, so follow-up
// tickets StillFixed creates itself are never treated as repeats).
// ---------------------------------------------------------------------------

/** @param {object} event - the payload Atlassian sends for a created issue */
export async function onIssueCreated(event) {
  const issueId = event?.issue?.id;
  if (!issueId) return;
  await handleIssueCreated(String(issueId));
}

/**
 * Is this new ticket maybe a repeat of one of its reporter's recent,
 * unconfirmed tickets? If so, store the suggestion and ask on the new ticket.
 * Also called directly by Try-it ("Raise the same problem again"), with the
 * sample it was raised from: a sample only ever matches that one (BUG-019).
 * Runs as the app (no user in a trigger); it only reads, plus one comment.
 * @returns {Promise<object|null>} the suggestion, or null when there is none
 */
export async function handleIssueCreated(issueId, originalIssueId = null) {
  if (await getRepeat(issueId)) return null; // already handled (quick check; claimRepeat below is the real guard)
  const issue = await getNewIssue(issueId);
  const reporterId = issue?.fields?.reporter?.accountId;
  if (!reporterId) return null;

  const [settings, rows, sample] = await Promise.all([
    getSettings(issue.fields?.project?.id),
    listRequesterRows(reporterId),
    isSample(issueId),
  ]);
  if (!settings.enabled && !sample) return null; // switched off; Try-it samples always run

  const match = findOriginal({ issue, rows, windowDays: settings.repeatWindowDays, sample, originalIssueId });
  if (!match) {
    console.log(`StillFixed: new ticket ${issue.key}: no recent unconfirmed ticket of the same kind`);
    return null;
  }

  const suggestion = newSuggestion({ issue, original: match.row, inWarranty: match.inWarranty, now: Date.now() });
  // Save first; only the call that created the record asks, so a twice-delivered event asks once.
  if (!(await claimRepeat(suggestion))) return null;
  const confirmationsUrl = await myConfirmationsUrl(); // BUG-029: the question also links My confirmations
  await postComment(issueId, repeatQuestion({ requesterId: reporterId, originalIssueKey: match.row.issueKey, confirmationsUrl }));
  console.log(
    `StillFixed: new ticket ${issue.key} may repeat ${match.row.issueKey} (inWarranty=${match.inWarranty})`
  );
  return suggestion;
}
