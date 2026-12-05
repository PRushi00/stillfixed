/**
 * scheduler.js - the clock. Forge runs `onSchedule` every five minutes
 * (manifest.yml, module `scheduledTrigger`, interval `fiveMinute`):
 * https://developer.atlassian.com/platform/forge/manifest-reference/modules/scheduled-trigger/
 *
 * Each run: find checks whose next step is due, and do that step:
 *   waiting -> post the question; asked -> one reminder; reminded -> unconfirmed;
 *   failed  -> the escalation ladder: climb a level if nobody acted (Tier 2).
 *
 * WHY THIS RUNS "AS THE APP"
 * A scheduled run has no user at all, so every Jira call here uses asApp()
 * (SPEC section 10). It only touches checks the app itself created, in
 * projects where the app is switched on.
 *
 * TWO PLATFORM FACTS THIS FILE IS BUILT AROUND (same doc page as above)
 * - "There is a small chance of duplicated invocations": every step below
 *   re-reads the check and its state decides; a finished step is never redone.
 * - "If the function throws an error ... the function invocation will not be
 *   retried": one failing ticket is caught and logged so the others still run,
 *   and anything left undone is simply picked up five minutes later.
 */
import { getCheck, getSettings, indexOldChecksOnce, listTodoKeys, saveCheck } from './storage';
import { getActivity, getAssignee, getProjectLeadId, isStillDone, postComment, postQuestion } from './jira';
import { markAsked } from './logic/answer';
import {
  decideEscalation,
  holderSource,
  ladderComment,
  markOwnUpdate,
  stopLadder,
  watchedIssue,
  withCurrentFixer,
} from './logic/escalation';
import {
  backOff,
  decideScheduled,
  dueIssueIds,
  markGone,
  markReminded,
  markSkipped,
  markUnconfirmed,
  nextActionAt,
  runSummary,
} from './logic/schedule';

// SPEC 10 "a maximum number of tickets processed per run". Each ticket takes a
// few Jira calls; 20 stays well inside the default 55-second run time.
const MAX_PER_RUN = 20;

/**
 * Ask the question on a waiting check. Shared by the clock and Try-it's "Next step now".
 *
 * The new state is saved BEFORE the comment is posted. If the clock ever runs
 * twice at the same moment, the second run then sees "asked" and stops, which
 * narrows the double-post window to a few milliseconds. (Plain key-value
 * storage has no "save only if unchanged" operation, so it cannot be zero.)
 * If Jira refuses the comment, the old state is put back and the next run tries again.
 *
 * @param {string} [actorId] - who pressed "Next step now", or 'app' for the clock (history)
 * @returns {Promise<object>} the check as it now stands
 */
export async function askQuestion(check, now, actorId = 'app') {
  const stillDone = await isStillDone(check.issueId);
  if (stillDone === 'gone') return saveCheck(markGone(check), actorId); // deleted: stop chasing it (BUG-037)
  if (stillDone === null) return saveCheck(backOff(check, now), actorId); // Jira did not answer: try again later, not every run
  if (!stillDone) {
    // Someone reopened it before we asked. Do not ask; a later close starts a fresh warranty.
    return saveCheck(markSkipped(check, 'reopened'), actorId);
  }

  const asked = await saveCheck(markAsked(check, now), actorId);
  if (await postQuestion(check.issueId, check.requesterId)) return asked;
  return saveCheck(backOff(check, now), actorId); // put the old state back; try again later (BUG-037)
}

/**
 * Who holds a ticket at its current level: a chosen person, the fixer, or the
 * project lead (looked up in Jira). Shared by the clock and the "No" answer.
 * @returns {Promise<string|null>} an account id, or null if nobody is found
 */
export async function holderOf(check, settings) {
  const source = holderSource(check.level ?? 1, check, settings);
  return source.projectLead ? getProjectLeadId(check.projectId) : source.accountId;
}

/**
 * The check with its fixer as Jira's Assignee field shows it now (BUG-016).
 * Shared by the "No"/"Partly" answer and the "same problem" answer.
 * @returns {Promise<object>} the same object when nothing changed (not saved here)
 */
export async function currentFixer(check, settings) {
  return withCurrentFixer(check, await getAssignee(check.issueId), settings);
}

/**
 * After StillFixed's own write on a failed fix (reopen, follow-up, comment), store
 * Jira's "updated" time of the watched ticket, so only LATER updates count as a
 * person acting (BUG-009). If Jira does not answer, the 60 s fallback applies.
 * Shared by the clock, the "No" answer and re-route.
 */
export async function noteOwnUpdate(check, actorId = 'app') {
  const activity = await getActivity(watchedIssue(check));
  return activity && !activity.gone ? saveCheck(markOwnUpdate(check, activity.updatedMs), actorId) : check;
}

/**
 * The ladder's clock step for a failed fix (SPEC 2.3). Reads the watched
 * ticket (the follow-up or returned ticket if there is one, else this one) and
 * lets decideEscalation choose. Its comments go on that watched ticket too. Saves BEFORE commenting, like askQuestion; then
 * noteOwnUpdate stores the comment's own update time so it is not mistaken
 * for a person acting. A comment Jira refuses is logged, not retried: the
 * level change still shows on the ticket panel.
 */
async function escalate(check, now, settings, actorId = 'app') {
  const activity = await getActivity(watchedIssue(check));
  if (!activity) return { kind: 'no-jira', check: await saveCheck(backOff(check, now), actorId) }; // try again later (BUG-037)
  if (activity.gone) return { kind: 'gone', check: await saveCheck(markGone(check), actorId) }; // watched ticket deleted

  const { kind, check: decided } = decideEscalation({ check, now, activity, settings });
  const manual = actorId !== 'app'; // Try-it's "Next step now", not the clock (BUG-018, BUG-020)
  let result = decided;
  if (kind === 'escalate') result = { ...result, holderId: await holderOf(result, settings) };
  result = await saveCheck(result, actorId);
  // On the watched ticket (the new one after a return), where people are working on it.
  if (kind === 'escalate' || kind === 'stuck') await postComment(watchedIssue(result), ladderComment({ kind, check: result, manual }));
  if (kind === 'escalate') result = await noteOwnUpdate(result, actorId);
  console.log(`StillFixed ${manual ? 'Try-it next step (manual)' : 'clock'}: ${check.issueKey} ladder=${kind} level=${result.level}`);
  return { kind, check: result };
}

/** Send the one reminder, with the same save-first order as askQuestion. */
async function remind(check, now, actorId = 'app') {
  const reminded = await saveCheck(markReminded(check, now), actorId);
  if (await postQuestion(check.issueId, check.requesterId, { reminder: true })) return reminded;
  return saveCheck(backOff(check, now), actorId); // put the old state back; try again later (BUG-037)
}

/**
 * Do one step for one check. Shared by the clock and Try-it's "Next step now".
 * @param {string} action - from decideScheduled (clock) or tryItAction (Try-it)
 * @param {string} [actorId] - who pressed "Next step now", or 'app' for the clock
 * @returns {Promise<{logged: string, check: object}>} what was done (for a failed
 *   fix, the ladder's real decision, BUG-015) and the check afterwards
 */
export async function runAction(check, action, now, settings, actorId = 'app') {
  if (action === 'ask') return { logged: action, check: await askQuestion(check, now, actorId) };
  if (action === 'remind') return { logged: action, check: await remind(check, now, actorId) };
  if (action === 'unconfirm') {
    return { logged: action, check: await saveCheck(markUnconfirmed(check, now), actorId) }; // never a third ask (SPEC 1.6)
  }
  if (action === 'escalate') {
    const { kind, check: result } = await escalate(check, now, settings, actorId);
    return { logged: kind, check: result };
  }
  if (action === 'stop') {
    // Project switched off: a failed fix keeps its "came back" state, only its ladder stops.
    const stopped = check.state === 'failed' ? stopLadder(check, 'project-off') : markSkipped(check, 'project-off');
    return { logged: action, check: await saveCheck(stopped, actorId) };
  }
  return { logged: action, check }; // 'none': nothing to do yet
}

/** Do the due step for one ticket. Returns the check as it stands afterwards (null if gone). */
async function runOne(issueId, now, settingsByProject) {
  const check = await getCheck(issueId); // fresh read: the query index can lag behind
  if (!check) return null;

  if (!settingsByProject.has(check.projectId)) {
    settingsByProject.set(check.projectId, await getSettings(check.projectId));
  }
  const settings = settingsByProject.get(check.projectId);
  // Try-it samples run even in a project where StillFixed is switched off (Tier 3.7).
  const enabled = settings.enabled || check.sample === true;

  const action = decideScheduled({ check, now, enabled });
  const { logged, check: result } = await runAction(check, action, now, settings);

  // Ticket key and states only: no account ids or ticket text in the logs.
  console.log(`StillFixed clock: ${check.issueKey} action=${logged} state=${check.state}->${result.state}`);
  return result;
}

export async function onSchedule() {
  const now = Date.now();

  const indexed = await indexOldChecksOnce();
  if (indexed) console.log(`StillFixed clock: indexed ${indexed} checks saved before v4`);

  const todoKeys = await listTodoKeys(MAX_PER_RUN);
  const issueIds = dueIssueIds(todoKeys, now);
  const settingsByProject = new Map(); // read each project's settings once per run

  // For each due ticket, when its NEXT step is now scheduled (null = finished).
  const afterTimes = [];
  for (const [i, issueId] of issueIds.entries()) {
    try {
      const after = await runOne(issueId, now, settingsByProject);
      afterTimes.push(after ? nextActionAt(after) : null);
    } catch (error) {
      console.error(`StillFixed clock: issue ${issueId} failed: ${error.message}`);
      afterTimes.push(todoKeys[i].split('#')[1]); // unchanged: still due, retried next run
    }
  }

  // One short line per run, so `forge logs` proves the clock is ticking. The
  // numbers are AFTER this run's work: pending = steps still scheduled among the
  // keys read, next = the earliest (todo keys hold no personal data).
  const { pending, next } = runSummary(todoKeys, issueIds.length, afterTimes);
  console.log(`StillFixed clock: run done, due=${issueIds.length} pending=${pending} next=${next ?? 'none'}`);
}
