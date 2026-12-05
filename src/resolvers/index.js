/**
 * resolvers/index.js - backend functions the screen (frontend) can call.
 *
 * The UI cannot read app storage or change tickets directly. It calls
 * `invoke('name')`, Forge routes that call here, and whatever we return is sent
 * back to the screen.
 *
 * SECURITY, for every function below: the ticket id and the caller's account id
 * come from `req.context`, which Forge fills in itself. We never accept either
 * from the screen, because anything the screen sends could be forged.
 */
import Resolver from '@forge/resolver';
import {
  getCheck,
  getRepeat,
  listRepeats,
  claimRootCause,
  getRootCause,
  getSettings,
  listHistory,
  listOpenQuestionsFor,
  listTeamRows,
  markSample,
  saveCheck,
  saveRepeat,
  releaseRootCause,
  saveRootCause,
  saveSettings,
} from '../storage';
import { answerComment, applyAnswer, refusedView, sentIssueId } from '../logic/answer';
import { applyReroute, canReroute, rerouteComment, startLadder, topLevel } from '../logic/escalation';
import { verifyChain } from '../logic/history';
import { teamStats } from '../logic/stats';
import { OPEN_STATES, decideRepeat, markReturned, openRepeatsFor, returnedComment } from '../logic/repeat';
import { tryItAction } from '../logic/tryit';
import { isGroupKey, repeatOffenders, rootCauseFields } from '../logic/offenders';
import { hasPermission, isProjectAdmin, validateSettings } from '../logic/settings';
import { applyWorkaround, mayMarkWorkaround, needsAdminCheck, workaroundComparison } from '../logic/workaround';
import { costOfRepeats } from '../logic/cost';
import {
  assignAsUser,
  closeAsUser,
  createFollowUp,
  createAsUser,
  createSampleIssue,
  getMyEditPermission,
  getMyBrowsePermission,
  getMyProjectPermissions,
  getProjectIssueTypes,
  getSummaries,
  linkAllAsUser,
  linkIssues,
  standardTypeAsUser,
  postComment,
  reopenIssue,
} from '../jira';
import { askQuestion, currentFixer, holderOf, noteOwnUpdate, runAction } from '../scheduler';
import { handleIssueCreated, handleIssueUpdate } from '../trigger';

const resolver = new Resolver();

const issueIdOf = (req) => {
  const id = req.context?.extension?.issue?.id;
  return id ? String(id) : null;
};

// The panel's ticket from Forge's context; only when there is none (My confirmations) the digits-only id the page sent.
const issueIdOrSent = (req) => issueIdOf(req) ?? sentIssueId(req.payload?.issueId);

/**
 * May the caller change this project's StillFixed settings, or re-route its
 * failed fixes? (SPEC section 10) The project id comes from Forge's context
 * (the settings page) or from our own stored check (re-route), never from the
 * screen, and Jira itself answers, asked AS THE USER, whether they administer it.
 * @returns {Promise<{projectId: string} | {error: string}>}
 */
async function requireProjectAdmin(projectId) {
  if (!projectId) return { error: 'no-project' };
  const permissions = await getMyProjectPermissions(String(projectId));
  if (!permissions) return { error: 'jira-error' };
  if (!isProjectAdmin(permissions)) return { error: 'not-allowed' };
  return { projectId: String(projectId) };
}

/**
 * Turn a stored check into what the screen is allowed to see.
 * Always an object with `tracked` true/false - never a bare null, which the
 * screen could not tell apart from "no answer yet". Account ids stay here on
 * the server; the screen only learns whether THIS viewer may answer.
 */
const toView = (check, accountId) => {
  if (!check) return { tracked: false };
  return {
    tracked: true,
    state: check.state,
    closedAt: check.closedAt,
    dueAt: check.dueAt,
    askedAt: check.askedAt ?? null,
    remindedAt: check.remindedAt ?? null,
    answeredAt: check.answeredAt ?? null,
    unconfirmedAt: check.unconfirmedAt ?? null,
    skipReason: check.skipReason ?? null,
    testing: check.testing === true,
    reopened: check.reopened ?? null,
    followUpKey: check.followUpKey ?? null,
    canAnswer: check.state === 'asked' && Boolean(accountId) && accountId === check.requesterId,
    // Tier 2: where a fix that came back stands on the escalation ladder.
    bounces: check.bounces ?? 0,
    level: check.level ?? 1,
    topLevel: check.topLevel ?? 2,
    holderAccountId: check.holderId ?? null,
    stuck: check.stuck === true,
    escalateAt: check.escalateAt ?? null,
    escalationEnded: check.escalationEnded ?? null,
    canReroute: false, // only getCheck works this out (it costs a Jira call)
    sample: check.sample === true, // Try-it sample ticket (Tier 3.7)
    returnedAs: check.returnedAs ?? null, // came back as this new ticket (Tier 3.1)
    workaround: check.workaround === true, // fixer said "workaround only" (Tier 3.3)
    canMarkWorkaround: false, // only getCheck / markWorkaround work this out (it may cost a Jira call)
  };
};

/**
 * Is this viewer a project or Jira admin of the check's project, for the
 * workaround marker? Asks Jira only when it matters: the check can still be
 * marked and the viewer is not the stored fixer (who may mark anyway).
 */
const isAdminOf = async (check, accountId) =>
  needsAdminCheck(check, accountId) && !(await requireProjectAdmin(check.projectId)).error;

/** canMarkWorkaround for a view. Every resolver whose answer REPLACES the panel's view sets it, or the toggle would vanish. */
const canMarkFor = async (check, accountId) =>
  mayMarkWorkaround({ check, accountId, isAdmin: await isAdminOf(check, accountId) });

/**
 * May this person answer "is this the same problem?" on a new ticket? The
 * reporter may (identity from Forge, compared with the reporter Jira gave the
 * trigger), and so may anyone Jira says can edit the ticket (agents triaging).
 */
async function mayAnswerRepeat(suggestion, accountId) {
  if (!accountId) return false;
  if (accountId === suggestion.requesterId) return true;
  return hasPermission(await getMyEditPermission(suggestion.issueId), 'EDIT_ISSUES');
}

/** The "same problem?" part of the panel, for any ticket (also untracked ones). */
async function repeatView(issueId, accountId) {
  const suggestion = await getRepeat(issueId);
  if (!suggestion) return null;
  return {
    originalIssueKey: suggestion.originalIssueKey,
    inWarranty: suggestion.inWarranty === true,
    state: suggestion.state,
    canAnswer: suggestion.state === 'suggested' && (await mayAnswerRepeat(suggestion, accountId)),
  };
}

/**
 * A failed fix's ladder height from TODAY's settings, which the clock uses for its
 * next step. The stored topLevel is from when the ladder last moved, so after an
 * admin removed Level 3 the panel would still say "Level 3 of 3".
 */
const withCurrentTop = async (view, check) =>
  check?.state === 'failed' ? { ...view, topLevel: topLevel(await getSettings(check.projectId)) } : view;

/** Return the warranty status for the ticket the user is looking at. */
resolver.define('getCheck', async (req) => {
  const issueId = issueIdOf(req);
  if (!issueId) return { tracked: false };
  const check = await getCheck(issueId);
  const view = await withCurrentTop(toView(check, req.context.accountId), check);
  // Re-route (SPEC 2.4) is offered to project admins, only while the ladder of a fix that came back runs (BUG-027).
  if (canReroute(check)) view.canReroute = !(await requireProjectAdmin(check.projectId)).error;
  // Workaround marker (Tier 3.3): the stored fixer, or a project admin, until the requester answers.
  view.canMarkWorkaround = await canMarkFor(check, req.context.accountId);
  view.repeat = await repeatView(issueId, req.context.accountId); // Tier 3.1
  console.log(`StillFixed: getCheck issue ${issueId} tracked=${view.tracked}`);
  return view;
});

/**
 * Ask the question now, without waiting for the warranty period to end.
 * It does exactly what the clock does when the wait is over (askQuestion).
 * shortcut: anyone who can see the ticket may press this, testing only; replace with Try-it mode (Tier 3.7)
 */
resolver.define('askNow', async (req) => {
  const issueId = issueIdOf(req);
  if (!issueId) return { tracked: false };

  let check = await getCheck(issueId);

  // Only a waiting check can be asked. Pressing twice does nothing the second time.
  if (check?.state === 'waiting') {
    check = await askQuestion(check, Date.now(), req.context.accountId);
    console.log(`StillFixed: ask now on ${check.issueKey}, state=${check.state}`);
  }

  return { ...toView(check, req.context.accountId), canMarkWorkaround: await canMarkFor(check, req.context.accountId) };
});

/**
 * Record the requester's answer: "yes", "partly" or "no", with an optional note.
 * "No" reopens the ticket (or creates a linked follow-up). "Partly" tells the
 * fixer in a comment. The note is posted as a Jira comment, never stored.
 *
 * On the ticket panel the ticket comes from Forge's context. On the "My
 * confirmations" page there is no ticket in the context, so the page sends
 * `issueId`. That is safe because the id is only used to FIND the check:
 * whether the caller may answer is decided by applyAnswer, which compares the
 * check's stored requester with the account id Forge supplies.
 */
resolver.define('answer', async (req) => {
  const issueId = issueIdOrSent(req);
  if (!issueId) return { tracked: false, error: 'bad-issue' };

  const accountId = req.context.accountId;
  const check = await getCheck(issueId);

  // The rules (who may answer, which answers and notes are valid) live in tested logic.
  const { answer, note } = req.payload ?? {};
  const result = applyAnswer({ check, answer, note, accountId, now: Date.now() });

  if (!result.ok) {
    console.warn(`StillFixed: answer refused on issue ${issueId} (${result.reason})`);
    // A screen-sent id gets the error only, never the ticket's view (BUG-032).
    return refusedView(result.reason, issueIdOf(req) ? toView(check, accountId) : null);
  }

  // "No" also starts the escalation ladder (Tier 2). Its level and silence
  // timer go into the very first save, so the clock chases the ticket even if
  // a later step here fails.
  const settings = await getSettings(check.projectId);
  const first = result.reopen ? startLadder(result.check, { now: Date.now(), settings }) : result.check;

  // Save the answer FIRST, so a second click (or a slow Jira) cannot record it twice:
  // the check is no longer 'asked', and applyAnswer refuses a second answer.
  let updated = await saveCheck(first, accountId);
  // Name the fixer Jira shows NOW, in the ladder and the comment: site automation
  // may have reassigned the ticket after it closed (BUG-016).
  const fixer = await currentFixer(updated, settings);
  if (fixer !== updated) updated = await saveCheck(fixer, accountId);

  // "No": reopen; if the workflow has no way back to open, a linked follow-up
  // ticket instead (SPEC 1.4). Then find who holds it at its level.
  let reopenOutcome;
  if (result.reopen) {
    reopenOutcome = await reopenIssue(issueId);
    const followUpKey = reopenOutcome === 'no-transition' ? await createFollowUp(updated, result.note) : null;
    const holderId = await holderOf(updated, settings);
    updated = await saveCheck({ ...updated, reopened: reopenOutcome === 'reopened', followUpKey, holderId }, accountId);
  }

  // One comment with what happened and the note, if there is anything to say.
  // After a "No" it mentions whoever holds it on the ladder (the fixer at level 1).
  const comment = answerComment({
    answer,
    note: result.note,
    notifyId: result.reopen ? updated.holderId : updated.fixerId,
    reopenOutcome,
    followUpKey: updated.followUpKey,
    level: updated.level ?? 1,
  });
  if (comment) await postComment(issueId, comment);
  // Our reopen / follow-up / comment changed "updated": remember Jira's time so it is not taken for a person (BUG-009).
  if (result.reopen) updated = await noteOwnUpdate(updated, accountId);

  // The note itself is never logged: it is the user's own words.
  console.log(
    `StillFixed: ${updated.issueKey} answered, state=${updated.state}, bounces=${updated.bounces}, ` +
      `note=${result.note ? 'yes' : 'no'}` +
      (result.reopen ? `, reopen=${reopenOutcome}, followUp=${updated.followUpKey ?? 'none'}` : '')
  );

  return toView(updated, accountId);
});

/**
 * Re-route a failed fix to another person (SPEC 2.4). Project admins only.
 * The ticket comes from Forge's context and its project from OUR stored check,
 * so the screen cannot aim this at another project. The new person's account
 * id comes from the screen (a user picker): only its format is checked.
 */
resolver.define('reroute', async (req) => {
  const issueId = issueIdOf(req);
  if (!issueId) return { tracked: false };
  const accountId = req.context.accountId;
  const check = await getCheck(issueId);
  if (!check) return { tracked: false };

  const allowed = await requireProjectAdmin(check.projectId);
  if (allowed.error) return { ...toView(check, accountId), error: allowed.error };

  const result = applyReroute({ check, accountId: req.payload?.accountId, now: Date.now() });
  if (!result.ok) return { ...toView(check, accountId), canReroute: canReroute(check), error: result.reason };

  let saved = await saveCheck(result.check, accountId);
  await postComment(issueId, rerouteComment(saved));
  saved = await noteOwnUpdate(saved, accountId); // BUG-009

  console.log(`StillFixed: ${saved.issueKey} re-routed at level ${saved.level}`);
  return { ...(await withCurrentTop(toView(saved, accountId), saved)), canReroute: true };
});

/**
 * "Workaround only" marker (SPEC 3.3): the fixer (or a project admin) says the
 * ticket was closed with a workaround, so the question comes sooner and the team
 * page can compare. Only `workaround` (true/false) comes from the screen; the
 * ticket and the caller come from Forge, admin rights from Jira (as the user).
 * Locked once the requester answers (applyWorkaround refuses with not-open).
 */
resolver.define('markWorkaround', async (req) => {
  const issueId = issueIdOf(req);
  if (!issueId) return { tracked: false };
  const accountId = req.context.accountId;
  const first = await getCheck(issueId);
  const isAdmin = first ? await isAdminOf(first, accountId) : false; // slow Jira call; depends only on project + fixer
  // Re-read AFTER the Jira call: if the clock asked meanwhile, applyWorkaround sees 'asked' and keeps the date.
  // shortcut: no storage lock; the race window is one read + one save. Add a KVS transaction check if it ever bites.
  const check = await getCheck(issueId);
  const result = applyWorkaround({ check, value: req.payload?.workaround, accountId, isAdmin });
  if (!result.ok) {
    return { ...toView(check, accountId), canMarkWorkaround: mayMarkWorkaround({ check, accountId, isAdmin }), error: result.reason };
  }
  const saved = result.changed ? await saveCheck(result.check, accountId) : check;
  console.log(`StillFixed: ${saved.issueKey} workaround=${saved.workaround === true}, question due ${saved.dueAt}`);
  return { ...toView(saved, accountId), canMarkWorkaround: true };
});

/**
 * The ticket's history, checked link by link (SPEC 2.7). Anyone who can see
 * the ticket panel may read it. verified=false means a record was changed,
 * deleted or reordered; brokenAt is the first bad one.
 */
resolver.define('getHistory', async (req) => {
  const issueId = issueIdOf(req);
  const empty = { events: [], verified: true, brokenAt: null };
  if (!issueId) return empty;
  const check = await getCheck(issueId);
  if (!check) return empty;

  const records = await listHistory(issueId, check.historyHead);
  const { verified, brokenAt } = verifyChain(records, check.historyHead);
  if (!verified) console.warn(`StillFixed: history of ${check.issueKey} does not verify (seq ${brokenAt})`);
  return {
    events: records.slice(0, 500).map(({ seq, at, kind, actorId, detail }) => ({ seq, at, kind, actorId, detail })),
    verified,
    brokenAt,
  };
});

/**
 * The team page's project, if the caller may browse it (Jira answers, as the user).
 * @returns {Promise<{projectId: string} | {error: string}>}
 */
async function requireBrowse(req) {
  const projectId = req.context?.extension?.project?.id;
  if (!projectId) return { error: 'no-project' };
  const permissions = await getMyBrowsePermission(String(projectId));
  if (!permissions) return { error: 'jira-error' };
  if (!hasPermission(permissions, 'BROWSE_PROJECTS')) return { error: 'not-allowed' };
  return { projectId: String(projectId) };
}

/** Repeat-offender groups (Tier 3.2) for a project, from its team rows. */
async function offendersOf(projectId, rows, settings) {
  const s = settings ?? (await getSettings(projectId));
  return repeatOffenders(rows, { now: Date.now(), threshold: s.offenderThreshold });
}

/**
 * Team page (SPEC 2.8, 2.9, 3.2): how many fixes held, came back or got no answer,
 * and which kinds of fix keep coming back, for the project the page is shown in.
 * Anyone who may browse the project.
 */
resolver.define('getTeamStats', async (req) => {
  const allowed = await requireBrowse(req);
  if (allowed.error) return { error: allowed.error };
  const projectId = allowed.projectId;

  const { values, truncated } = await listTeamRows(String(projectId));
  const { stuckIssueIds, ...stats } = teamStats(values, truncated); // includes samples (Tier 3.7)

  // Which tickets are stuck, as links (BUG-010). Read as this user, so tickets they
  // cannot see drop out. shortcut: lists the 20 oldest; add paging if a team has more stuck.
  const ids = stuckIssueIds.slice(0, 20);
  const found = ids.length > 0 ? await getSummaries(ids) : null;
  const stuckTickets = ids.filter((id) => found?.has(id)).map((id) => ({ issueKey: found.get(id).key, summary: found.get(id).summary }));

  // Repeat offenders (Tier 3.2), with the tickets this viewer can see and any root-cause ticket raised.
  const settings = await getSettings(projectId);
  const groups = await offendersOf(projectId, values, settings);
  const groupIds = groups.flatMap((g) => g.issueIds);
  const seen = groupIds.length > 0 ? await getSummaries(groupIds) : null;
  const offenders = [];
  for (const g of groups) {
    const rootCause = await getRootCause(projectId, g.groupKey);
    offenders.push({
      groupKey: g.groupKey,
      issueType: g.issueType,
      componentName: g.componentName,
      count: g.count,
      workarounds: g.workarounds, // how many were marked "workaround only" (Tier 3.3)
      tickets: g.issueIds.filter((id) => seen?.has(id)).map((id) => ({ issueKey: seen.get(id).key, summary: seen.get(id).summary })),
      rootCauseKey: rootCause?.issueKey ?? null,
    });
  }
  // Workarounds vs not marked (Tier 3.3) and the cost-of-repeats estimate (Tier 3.4), from the same rows.
  return {
    ...stats,
    stuckTickets,
    offenders,
    workarounds: workaroundComparison(values),
    cost: costOfRepeats(values, settings.hoursPerRepeat),
  };
});

/**
 * Raise ONE root-cause ticket for a kind of fix that keeps coming back (SPEC 3.2).
 * Only `groupKey` comes from the screen; the group itself is recomputed from
 * storage, so the screen cannot make up a list. Created and linked AS THE USER,
 * so Jira applies their own create and link permissions, and only tickets they
 * can see are listed.
 */
resolver.define('raiseRootCause', async (req) => {
  const allowed = await requireBrowse(req);
  if (allowed.error) return { error: allowed.error };
  const { projectId } = allowed;
  const groupKey = req.payload?.groupKey;
  if (!isGroupKey(groupKey)) return { error: 'bad-group' };

  const { values } = await listTeamRows(projectId);
  const group = (await offendersOf(projectId, values)).find((g) => g.groupKey === groupKey);
  if (!group) return { error: 'no-group' };

  // Reserve BEFORE creating anything in Jira: a second press (double click) stops here.
  const claim = await claimRootCause(projectId, groupKey, req.context.accountId);
  if (!claim.ok) {
    return claim.existing?.state === 'raised'
      ? { error: 'already-raised', issueKey: claim.existing.issueKey }
      : { error: 'in-progress' };
  }

  const seen = await getSummaries(group.issueIds);
  const tickets = seen ? group.issueIds.filter((id) => seen.has(id)).map((id) => seen.get(id)) : [];
  const issueTypeId = seen ? await standardTypeAsUser(projectId, group.issueTypeId) : null;
  if (!issueTypeId) {
    await releaseRootCause(projectId, groupKey); // nothing was created: free it for another try
    return { error: 'jira-error' };
  }
  const variants = [true, false].map((withComponent) =>
    rootCauseFields({ projectId, issueTypeId, group, tickets, withComponent })
  );
  const created = await createAsUser(variants, 'root-cause');
  if (!created) {
    await releaseRootCause(projectId, groupKey);
    return { error: 'create-failed' };
  }

  await saveRootCause(projectId, {
    groupKey,
    issueKey: created.key,
    issueId: created.id,
    issueIds: group.issueIds,
    createdAt: new Date().toISOString(),
    createdBy: req.context.accountId,
  });
  const linked = await linkAllAsUser(created.key, tickets.map((t) => t.key));
  console.log(`StillFixed: root-cause ${created.key} raised for group ${groupKey} (${group.count} fixes, ${linked} linked)`);
  return { issueKey: created.key, linked };
});

/**
 * Try-it mode (SPEC 3.7): create a SAMPLE ticket in this project, close it and
 * start its warranty at once, so a judge can walk the whole loop in minutes.
 * Project admins only (the project comes from Forge's context). Every Jira call
 * is made AS THE USER, so the caller becomes the requester and Jira applies
 * their own create / assign / close permissions on top of the admin check.
 */
resolver.define('startTryIt', async (req) => {
  const allowed = await requireProjectAdmin(req.context?.extension?.project?.id);
  if (allowed.error) return { error: allowed.error };
  const accountId = req.context.accountId;

  const created = await createSampleIssue(allowed.projectId);
  if (!created) return { error: 'create-failed' };
  // Marked as a sample BEFORE anything else happens to it, so every later step
  // (trigger, clock, "Next step now") treats it as one.
  await markSample({ issueId: created.id, issueKey: created.key, projectId: allowed.projectId, createdAt: new Date().toISOString() });

  await assignAsUser(created.id, accountId); // the caller is also the fixer; fine if refused
  const closed = await closeAsUser(created.id);
  // Start the warranty ourselves: Forge may not send us the "updated" event for a
  // change our own app made. If the trigger also runs, it finds it already tracked.
  const check = closed ? await handleIssueUpdate(created.id) : null;

  console.log(`StillFixed: Try-it sample ${created.key} created, closed=${closed}, state=${check?.state ?? 'none'}`);
  return { issueKey: created.key, issueId: created.id, closed, state: check?.state ?? null };
});

/**
 * Try-it mode: on a SAMPLE ticket, do the step the clock would do next, now.
 * Only sample tickets: on any other ticket this refuses and changes nothing.
 */
resolver.define('tryItNext', async (req) => {
  const issueId = issueIdOf(req);
  if (!issueId) return { tracked: false };
  const accountId = req.context.accountId;
  const check = await getCheck(issueId);
  if (!check?.sample) return { ...toView(check, accountId), error: 'not-sample' };

  const action = tryItAction(check);
  if (action === 'none') return { ...toView(check, accountId), error: 'nothing-to-do' };

  const settings = await getSettings(check.projectId);
  const { logged, check: after } = await runAction(check, action, Date.now(), settings, accountId);
  console.log(`StillFixed: Try-it next step on ${check.issueKey}: ${logged}, state=${check.state}->${after.state}`);
  const view = await withCurrentTop(toView(after, accountId), after);
  return { ...view, canMarkWorkaround: await canMarkFor(after, accountId), step: logged };
});

/**
 * Hidden-repeat detector (SPEC 3.1): answer "is this the same problem as X?"
 * on the NEW ticket. "Yes" links the tickets and counts the old fix as failed;
 * in warranty, the old ticket's ladder starts and its fixer is told.
 * The new ticket comes from Forge's context on the panel; on My confirmations
 * (BUG-029) the page sends its digits-only id, used only to FIND the suggestion:
 * mayAnswerRepeat still decides, from the Forge account id, who may answer.
 * The old ticket comes from OUR stored suggestion, never from the screen.
 */
resolver.define('answerRepeat', async (req) => {
  const fromPanel = Boolean(issueIdOf(req));
  const issueId = issueIdOrSent(req);
  if (!issueId) return { tracked: false, error: 'bad-issue' };
  const accountId = req.context.accountId;
  const view = async () => ({ ...toView(await getCheck(issueId), accountId), repeat: await repeatView(issueId, accountId) });
  // A refused call from the page tells nothing about the ticket: its id came from the screen.
  const refuse = async (error) => refusedView(error, fromPanel ? await view() : null);

  const suggestion = await getRepeat(issueId);
  if (suggestion && !(await mayAnswerRepeat(suggestion, accountId))) return refuse('not-allowed');
  const result = decideRepeat({ suggestion, same: req.payload?.same, accountId, now: Date.now() });
  if (!result.ok) return refuse(result.reason);

  if (result.suggestion.state === 'linked') {
    const original = await getCheck(suggestion.originalIssueId);
    const settings = await getSettings(original?.projectId);
    const returned = markReturned(original, {
      newIssueKey: suggestion.issueKey,
      inWarranty: suggestion.inWarranty,
      now: Date.now(),
      settings,
    });
    if (returned) {
      // The fixer Jira shows now (BUG-016). Only a running ladder has a holder: after
      // the warranty nobody is chased, so no "Sent to level 1" record (BUG-022).
      const current = await currentFixer(returned, settings);
      const holderId = current.escalateAt ? await holderOf(current, settings) : null;
      // Count it first (saved), then link and tell the fixer.
      let saved = await saveCheck({ ...current, holderId }, accountId);
      await linkIssues(suggestion.issueKey, suggestion.originalIssueKey);
      await postComment(issueId, returnedComment({ ...suggestion, fixerId: saved.fixerId }));
      if (suggestion.inWarranty) saved = await noteOwnUpdate(saved, accountId); // BUG-009: our link/comment is not a person acting
    } else {
      // The old ticket was answered or closed again meanwhile: link only, count nothing.
      await linkIssues(suggestion.issueKey, suggestion.originalIssueKey);
    }
  }
  await saveRepeat(result.suggestion);
  console.log(`StillFixed: ${suggestion.issueKey} same problem as ${suggestion.originalIssueKey}? ${result.suggestion.state}`);
  return view();
});

/**
 * Try-it (Tier 3.7 + 3.1): on a SAMPLE ticket that is still open in the
 * warranty sense, raise a second sample ticket "the same problem again", as the
 * user, and run the repeat detector on it at once.
 */
resolver.define('tryItRepeat', async (req) => {
  const issueId = issueIdOf(req);
  const check = issueId ? await getCheck(issueId) : null;
  if (!check?.sample) return { error: 'not-sample' };
  if (!OPEN_STATES.includes(check.state)) return { error: 'not-open' };

  const created = await createSampleIssue(check.projectId, {
    issueTypeId: check.issueTypeId,
    summary: 'StillFixed sample: Wi-Fi drops every afternoon (again)',
  });
  if (!created) return { error: 'create-failed' };
  await markSample({ issueId: created.id, issueKey: created.key, projectId: check.projectId, createdAt: new Date().toISOString() });
  // Forge may not deliver the "created" event for an issue our own app created, so run the detector now.
  const suggestion = await handleIssueCreated(created.id, check.issueId);
  console.log(`StillFixed: Try-it repeat ${created.key} of ${check.issueKey}, suggested=${Boolean(suggestion)}`);
  return { issueKey: created.key, suggested: Boolean(suggestion) };
});

/** Project settings page: read this project's settings and its issue types. */
resolver.define('getSettings', async (req) => {
  const allowed = await requireProjectAdmin(req.context?.extension?.project?.id);
  if (allowed.error) return { error: allowed.error };

  const [settings, issueTypes] = await Promise.all([
    getSettings(allowed.projectId),
    getProjectIssueTypes(allowed.projectId),
  ]);
  if (!issueTypes) return { error: 'jira-error' };
  return { settings, issueTypes };
});

/**
 * Project settings page: check and store new settings. Project admins only.
 * Fields missing from the payload keep their stored value, so a page that
 * does not know the Tier 2 fields yet cannot wipe them.
 */
resolver.define('saveSettings', async (req) => {
  const allowed = await requireProjectAdmin(req.context?.extension?.project?.id);
  if (allowed.error) return { error: allowed.error };

  const sent = req.payload?.settings;
  const isObject = sent !== null && typeof sent === 'object' && !Array.isArray(sent);
  const result = validateSettings(isObject ? { ...(await getSettings(allowed.projectId)), ...sent } : sent);
  if (!result.ok) return { error: 'invalid', fields: result.fields };

  await saveSettings(allowed.projectId, result.settings);
  console.log(
    `StillFixed: settings saved for project ${allowed.projectId}` +
      (result.settings.testingWaitMinutes ? ` (TESTING wait ${result.settings.testingWaitMinutes} min)` : '')
  );
  return { settings: result.settings };
});

/**
 * "My confirmations" page: the questions waiting for the person looking at it:
 * "is it still fixed?" (items) and "same problem as X?" on tickets they raised
 * (repeats, BUG-029). Whose list it is comes ONLY from Forge's context, so nobody
 * can read someone else's list.
 */
resolver.define('getMyConfirmations', async (req) => {
  const accountId = req.context?.accountId;
  if (!accountId) return { items: [], repeats: [] };

  const [open, allRepeats] = await Promise.all([listOpenQuestionsFor(accountId), listRepeats()]);
  // shortcut: at most 50 repeat questions per person, so one summary lookup (with up to 100 warranty questions) stays one page
  const mine = openRepeatsFor(allRepeats, accountId).slice(0, 50);
  if (open.length === 0 && mine.length === 0) return { items: [], repeats: [] };

  // Ticket summaries, read as this user: tickets they can no longer see drop out.
  const summaries = await getSummaries([...open, ...mine].map((q) => q.issueId));
  if (!summaries) return { items: [], repeats: [], error: 'jira-error' };

  const items = open
    .filter((q) => summaries.has(q.issueId))
    .map((q) => ({ issueId: q.issueId, issueKey: q.issueKey, summary: summaries.get(q.issueId).summary, askedAt: q.askedAt }))
    .sort((a, b) => a.askedAt.localeCompare(b.askedAt));
  const repeats = mine
    .filter((s) => summaries.has(s.issueId))
    .map((s) => ({
      issueId: s.issueId,
      issueKey: s.issueKey,
      summary: summaries.get(s.issueId).summary,
      askedAt: s.createdAt,
      originalIssueKey: s.originalIssueKey,
      inWarranty: s.inWarranty === true,
    }));
  return { items, repeats };
});

export const handler = resolver.getDefinitions();
