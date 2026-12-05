/**
 * jira.js - every call StillFixed makes to Jira's REST API.
 *
 * The first part is what StillFixed DOES to a ticket (ask, remind, comment,
 * reopen, create a follow-up);
 * those run as the app, see below. The last part only READS, and runs as the
 * signed-in user (`asUser`), so Jira itself applies that person's permissions.
 *
 * WHY THESE RUN "AS THE APP"
 * - The question should appear as coming from StillFixed, not from whoever
 *   happened to press a button.
 * - The person who raised a ticket often has no permission to reopen it
 *   themselves (a customer on a help desk, for example). So the app reopens it
 *   for them. Because the app is using its own power on someone's behalf, the
 *   caller MUST first check that the person is allowed to ask for it. That
 *   check is `applyAnswer` in src/logic/answer.js.
 *
 * Both need the `write:jira-work` scope in manifest.yml.
 */
import api, { getAppContext, route } from '@forge/api';
import { followUpFields, pickFollowUpType, pickLinkType, pickReopenTransition } from './logic/answer';
import { isDone, parseJiraDate } from './logic/closure';
import { globalPageUrl, questionDoc } from './logic/schedule';
import { pickCloseTransition, sampleIssueFields } from './logic/tryit';

const JSON_HEADERS = { Accept: 'application/json', 'Content-Type': 'application/json' };

/**
 * The full address of the "My confirmations" page, or null. App and environment
 * ids come from Forge (getAppContext,
 * https://developer.atlassian.com/platform/forge/runtime-reference/app-context-api/);
 * the site address from GET /rest/api/3/serverInfo (needs no scope). Never throws:
 * the question is posted without the link rather than not at all.
 * Built on EVERY call, never kept in a module variable: Forge may reuse a warm
 * function instance for another site, so a cached address could leak one
 * customer's site into another's comments (BUG-035,
 * https://developer.atlassian.com/platform/forge/runtime-reference/legacy-runtime-migrating/).
 */
export async function myConfirmationsUrl() {
  try {
    const { appAri, environmentAri } = getAppContext();
    const res = await api.asApp().requestJira(route`/rest/api/3/serverInfo`, { headers: { Accept: 'application/json' } });
    const baseUrl = res.ok ? (await res.json()).baseUrl : null;
    return globalPageUrl(baseUrl, appAri?.appId, environmentAri?.environmentId);
  } catch (e) {
    console.warn(`StillFixed: no link to My confirmations (${e?.name ?? 'error'})`);
    return null;
  }
}

/**
 * Post the question (or the one reminder) on the ticket, mentioning the
 * requester so Jira sends them its normal notification. The words and the
 * comment's ADF (Jira's document format) are built in logic/schedule.js.
 * @returns {Promise<boolean>} true if Jira accepted the comment
 */
export async function postQuestion(issueId, requesterId, { reminder = false } = {}) {
  return postComment(issueId, questionDoc({ requesterId, reminder, confirmationsUrl: await myConfirmationsUrl() }));
}

/**
 * Post any ADF document as a comment on the ticket, as the app.
 * POST /rest/api/3/issue/{id}/comment, scope write:jira-work.
 * @returns {Promise<boolean>} true if Jira accepted it
 */
export async function postComment(issueId, body) {
  const response = await api.asApp().requestJira(route`/rest/api/3/issue/${issueId}/comment`, {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify({ body }),
  });
  if (!response.ok) {
    console.error(`StillFixed: could not post a comment on issue ${issueId} (HTTP ${response.status})`);
  }
  return response.ok;
}

/**
 * Move a ticket back to an open status.
 * @returns {Promise<'reopened'|'no-transition'|'failed'>}
 *   'no-transition' means the workflow has no move to an open status, which is
 *   when the caller creates a follow-up ticket instead (SPEC 1.4).
 */
export async function reopenIssue(issueId) {
  // Ask Jira which moves are possible from the ticket's current status.
  const list = await api
    .asApp()
    .requestJira(route`/rest/api/3/issue/${issueId}/transitions`, { headers: { Accept: 'application/json' } });

  if (!list.ok) {
    console.error(`StillFixed: could not list transitions for issue ${issueId} (HTTP ${list.status})`);
    return 'failed';
  }

  const { transitions } = await list.json();
  const transitionId = pickReopenTransition(transitions);

  if (!transitionId) {
    console.warn(`StillFixed: issue ${issueId} has no transition that reopens it`);
    return 'no-transition';
  }

  const response = await api.asApp().requestJira(route`/rest/api/3/issue/${issueId}/transitions`, {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify({ transition: { id: transitionId } }),
  });

  if (!response.ok) {
    console.error(`StillFixed: could not reopen issue ${issueId} (HTTP ${response.status})`);
    return 'failed';
  }
  return 'reopened';
}

/**
 * Create a linked follow-up ticket for a fix that came back on a ticket whose
 * workflow cannot reopen it (SPEC 1.4). Runs as the app, for the same reason
 * as reopenIssue: the requester often may not create tickets in the project.
 * The caller has already checked that the requester answered (applyAnswer).
 * All calls need only scopes the app already has:
 *   GET  /rest/api/3/issue/{id}?fields=summary          read:jira-work
 *   GET  /rest/api/3/issuetype/project?projectId&level=0 read:jira-work (standard types only)
 *   POST /rest/api/3/issue                               write:jira-work
 *   GET  /rest/api/3/issueLinkType                       read:jira-work
 *   POST /rest/api/3/issueLink                           write:jira-work
 * Reference: https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-issues/#api-rest-api-3-issue-post
 * and https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-issue-links/#api-rest-api-3-issuelink-post
 *
 * @returns {Promise<string|null>} the new ticket's key, or null if it could not be created
 */
export async function createFollowUp(check, note) {
  const get = async (path) => {
    const r = await api.asApp().requestJira(path, { headers: { Accept: 'application/json' } });
    return r.ok ? r.json() : null;
  };

  const original = await get(route`/rest/api/3/issue/${check.issueId}?fields=summary`);
  const types = await get(route`/rest/api/3/issuetype/project?projectId=${check.projectId}&level=0`);
  const issueTypeId = pickFollowUpType(types, check.issueTypeId);
  if (!issueTypeId) {
    console.error(`StillFixed: no issue type for a follow-up to ${check.issueKey}`);
    return null;
  }

  // Try with the original requester as reporter first; Jira may refuse that
  // (reporter not on the create screen), so then try once without it.
  let created = null;
  for (const withReporter of [true, false]) {
    const fields = followUpFields({ check, summary: original?.fields?.summary, note, issueTypeId, withReporter });
    const response = await api.asApp().requestJira(route`/rest/api/3/issue`, {
      method: 'POST',
      headers: JSON_HEADERS,
      body: JSON.stringify({ fields }),
    });
    if (response.ok) {
      created = await response.json(); // { id, key, self }
      break;
    }
    console.warn(`StillFixed: follow-up create refused (withReporter=${withReporter}, HTTP ${response.status})`);
  }
  if (!created) return null;

  await linkIssues(created.key, check.issueKey);
  return created.key;
}

/**
 * Link two tickets with "Relates" (or the site's first link type).
 * GET /rest/api/3/issueLinkType (read:jira-work), POST /rest/api/3/issueLink (write:jira-work)
 * https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-issue-links/#api-rest-api-3-issuelink-post
 * @param {boolean} [asUser] - true = with the signed-in user's permissions, else as the app
 * @returns {Promise<boolean>} true if linked
 */
export async function linkIssues(inwardKey, outwardKey, asUser = false) {
  const as = asUser ? api.asUser() : api.asApp();
  const types = await as.requestJira(route`/rest/api/3/issueLinkType`, { headers: { Accept: 'application/json' } });
  const linkName = pickLinkType(types.ok ? (await types.json()).issueLinkTypes : null);
  if (!linkName) return false;
  const link = await as.requestJira(route`/rest/api/3/issueLink`, {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify({ type: { name: linkName }, inwardIssue: { key: inwardKey }, outwardIssue: { key: outwardKey } }),
  });
  if (!link.ok) console.warn(`StillFixed: could not link ${inwardKey} to ${outwardKey} (HTTP ${link.status})`);
  return link.ok;
}

/**
 * A newly created ticket as the repeat detector needs it. Runs as the app: the
 * created-issue trigger has no user. GET /rest/api/3/issue/{id}, read:jira-work.
 * @returns {Promise<object|null>}
 */
export async function getNewIssue(issueId) {
  const response = await api
    .asApp()
    .requestJira(route`/rest/api/3/issue/${issueId}?fields=reporter,project,issuetype,created`, {
      headers: { Accept: 'application/json' },
    });
  if (!response.ok) {
    console.error(`StillFixed: could not read new issue ${issueId} (HTTP ${response.status})`);
    return null;
  }
  return response.json();
}

/**
 * Is the ticket still in a Done status? The clock checks this just before
 * asking, so we never ask "is it still fixed?" on a ticket someone already
 * reopened. Runs as the app: the clock has no user (SPEC section 10).
 * @returns {Promise<boolean|'gone'|null>} true / false, 'gone' if Jira says it does not exist (404), or null if Jira did not answer
 */
export async function isStillDone(issueId) {
  const response = await api
    .asApp()
    .requestJira(route`/rest/api/3/issue/${issueId}?fields=status`, { headers: { Accept: 'application/json' } });
  if (response.status === 404) return 'gone'; // deleted, or no longer visible to the app (BUG-037)
  if (!response.ok) {
    console.error(`StillFixed: could not read status of issue ${issueId} (HTTP ${response.status})`);
    return null;
  }
  return isDone((await response.json()).fields);
}

/**
 * For the escalation ladder (Tier 2): when was the ticket last updated, and is
 * it done? Runs as the app: only the clock calls it.
 * GET /rest/api/3/issue/{idOrKey}?fields=updated,status, scope read:jira-work.
 * @param {string} issueIdOrKey - the ticket, or its follow-up ticket's key
 * @returns {Promise<{updatedMs: number, done: boolean}|{gone: true}|null>} gone on 404 (BUG-037), null if Jira did not answer
 */
export async function getActivity(issueIdOrKey) {
  const response = await api
    .asApp()
    .requestJira(route`/rest/api/3/issue/${issueIdOrKey}?fields=updated,status`, {
      headers: { Accept: 'application/json' },
    });
  if (response.status === 404) return { gone: true };
  if (!response.ok) {
    console.error(`StillFixed: could not read activity of ${issueIdOrKey} (HTTP ${response.status})`);
    return null;
  }
  const { fields } = await response.json();
  return { updatedMs: parseJiraDate(fields?.updated), done: isDone(fields) };
}

/**
 * Who Jira shows as the ticket's assignee now (BUG-016: site automation may have
 * reassigned it after close). Runs as the app, like getActivity: the requester
 * answering "No" may be a help-desk customer whom Jira does not let read the
 * ticket over REST. Only called after the caller decided the person may answer,
 * and only to name the fixer. GET /rest/api/3/issue/{id}?fields=assignee, read:jira-work.
 * @returns {Promise<object|null>} the assignee field, or null (nobody, or Jira did not answer)
 */
export async function getAssignee(issueId) {
  const response = await api
    .asApp()
    .requestJira(route`/rest/api/3/issue/${issueId}?fields=assignee`, { headers: { Accept: 'application/json' } });
  if (!response.ok) {
    console.error(`StillFixed: could not read assignee of issue ${issueId} (HTTP ${response.status})`);
    return null;
  }
  return (await response.json()).fields?.assignee ?? null;
}

/**
 * The project lead: level 2 of the ladder when the project chose nobody else.
 * Runs as the app, because the clock has no user and a requester answering
 * "No" may not be allowed to read project details.
 * GET /rest/api/3/project/{projectIdOrKey}, scope read:jira-work
 * (https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-projects/#api-rest-api-3-project-projectidorkey-get).
 * @returns {Promise<string|null>} the lead's account id, or null
 */
export async function getProjectLeadId(projectId) {
  const response = await api
    .asApp()
    .requestJira(route`/rest/api/3/project/${projectId}`, { headers: { Accept: 'application/json' } });
  if (!response.ok) {
    console.error(`StillFixed: could not read project ${projectId} (HTTP ${response.status})`);
    return null;
  }
  return (await response.json()).lead?.accountId ?? null;
}

// ---------------------------------------------------------------------------
// Reads made AS THE SIGNED-IN USER. All need only `read:jira-work`.
// ---------------------------------------------------------------------------

const getAsUser = async (path) => {
  const response = await api.asUser().requestJira(path, { headers: { Accept: 'application/json' } });
  if (!response.ok) {
    console.error(`StillFixed: Jira read failed (HTTP ${response.status})`);
    return null;
  }
  return response.json();
};

/**
 * The caller's permissions in a project, from Jira's "Get my permissions".
 * https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-permissions/#api-rest-api-3-mypermissions-get
 * ADMINISTER_PROJECTS = project admin; ADMINISTER = Jira admin.
 * @returns {Promise<object|null>} the JSON body, read with isProjectAdmin()
 */
export function getMyProjectPermissions(projectId) {
  return getAsUser(
    route`/rest/api/3/mypermissions?projectId=${projectId}&permissions=ADMINISTER_PROJECTS,ADMINISTER`
  );
}

/** Same API for one ticket: may the caller edit it? (answering "same problem?"). Read with hasPermission(). */
export function getMyEditPermission(issueId) {
  return getAsUser(route`/rest/api/3/mypermissions?issueId=${issueId}&permissions=EDIT_ISSUES`);
}

/** Same API: may the caller see this project at all? (team page). Read with hasPermission(). */
export function getMyBrowsePermission(projectId) {
  return getAsUser(route`/rest/api/3/mypermissions?projectId=${projectId}&permissions=BROWSE_PROJECTS`);
}

// ---------------------------------------------------------------------------
// Try-it mode (Tier 3.7): creating and closing a SAMPLE ticket, AS THE USER.
// asUser on purpose: the person who pressed "Try it" becomes the reporter (the
// requester who answers), and Jira applies their own create / assign /
// transition permissions. Scopes: write:jira-work (create, assign, transition),
// read:jira-work (issue types, transition list).
// ---------------------------------------------------------------------------

/**
 * Create the sample ticket in a project, as the user.
 * POST /rest/api/3/issue (https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-issues/#api-rest-api-3-issue-post)
 * @param {object} [extra] - { summary } to override the sample summary (item 2: the repeat)
 * @returns {Promise<{id: string, key: string}|null>} null if Jira refused
 */
export async function createSampleIssue(projectId, extra = {}) {
  const issueTypeId = await standardTypeAsUser(projectId, extra.issueTypeId);
  if (!issueTypeId) return null;
  // With the label first; the create screen may not have the Labels field, so once without.
  return createAsUser(
    [true, false].map((withLabel) => sampleIssueFields({ projectId, issueTypeId, withLabel, summary: extra.summary })),
    'sample'
  );
}

/**
 * The issue type to create with: `wantedTypeId` if the project offers it as a
 * standard type (not a sub-task), else the project's first standard type. As the user.
 * GET /rest/api/3/issuetype/project?projectId&level=0, read:jira-work.
 * @returns {Promise<string|null>}
 */
export async function standardTypeAsUser(projectId, wantedTypeId) {
  const types = await getAsUser(route`/rest/api/3/issuetype/project?projectId=${projectId}&level=0`);
  return pickFollowUpType(types, wantedTypeId);
}

/**
 * Create a ticket AS THE USER, trying each set of fields in turn (later ones
 * leave out fields a create screen may refuse, such as labels or components).
 * POST /rest/api/3/issue, write:jira-work.
 * @param {object[]} fieldVariants
 * @param {string} what - for the log line
 * @returns {Promise<{id: string, key: string}|null>} null if Jira refused every variant
 */
export async function createAsUser(fieldVariants, what) {
  for (const [i, fields] of fieldVariants.entries()) {
    const response = await api.asUser().requestJira(route`/rest/api/3/issue`, {
      method: 'POST',
      headers: JSON_HEADERS,
      body: JSON.stringify({ fields }),
    });
    if (response.ok) {
      const { id, key } = await response.json();
      return { id: String(id), key };
    }
    console.warn(`StillFixed: ${what} create refused (try ${i + 1}, HTTP ${response.status})`);
  }
  return null;
}

/**
 * Link one ticket to many, AS THE USER (Jira applies their link permission).
 * Reads the link types once. Used for the root-cause ticket (Tier 3.2).
 * @returns {Promise<number>} how many links Jira accepted
 */
export async function linkAllAsUser(fromKey, toKeys) {
  const types = await getAsUser(route`/rest/api/3/issueLinkType`);
  const linkName = pickLinkType(types?.issueLinkTypes);
  if (!linkName) return 0;
  let linked = 0;
  for (const toKey of toKeys) {
    const response = await api.asUser().requestJira(route`/rest/api/3/issueLink`, {
      method: 'POST',
      headers: JSON_HEADERS,
      body: JSON.stringify({ type: { name: linkName }, inwardIssue: { key: fromKey }, outwardIssue: { key: toKey } }),
    });
    if (response.ok) linked += 1;
    else console.warn(`StillFixed: could not link ${fromKey} to ${toKey} (HTTP ${response.status})`);
  }
  return linked;
}

/**
 * Assign a ticket, as the user. PUT /rest/api/3/issue/{id}/assignee.
 * @returns {Promise<boolean>}
 */
export async function assignAsUser(issueId, accountId) {
  const response = await api.asUser().requestJira(route`/rest/api/3/issue/${issueId}/assignee`, {
    method: 'PUT',
    headers: JSON_HEADERS,
    body: JSON.stringify({ accountId }),
  });
  if (!response.ok) console.warn(`StillFixed: could not assign sample ${issueId} (HTTP ${response.status})`);
  return response.ok;
}

/**
 * Move a ticket to a Done status, as the user. Tries the plain move first, then
 * once with resolution "Done" (some workflows require a resolution on close).
 * GET + POST /rest/api/3/issue/{id}/transitions.
 * @returns {Promise<boolean>} true if it is now closed
 */
export async function closeAsUser(issueId) {
  const list = await getAsUser(route`/rest/api/3/issue/${issueId}/transitions`);
  const transitionId = pickCloseTransition(list?.transitions);
  if (!transitionId) {
    console.warn(`StillFixed: sample ${issueId} has no transition to Done`);
    return false;
  }
  for (const fields of [undefined, { resolution: { name: 'Done' } }]) {
    const response = await api.asUser().requestJira(route`/rest/api/3/issue/${issueId}/transitions`, {
      method: 'POST',
      headers: JSON_HEADERS,
      body: JSON.stringify({ transition: { id: transitionId }, ...(fields ? { fields } : {}) }),
    });
    if (response.ok) return true;
    console.warn(`StillFixed: sample close refused (withResolution=${Boolean(fields)}, HTTP ${response.status})`);
  }
  return false;
}

/** The project's issue types, as [{ id, name }] for the settings page. */
export async function getProjectIssueTypes(projectId) {
  const types = await getAsUser(route`/rest/api/3/issuetype/project?projectId=${projectId}`);
  return Array.isArray(types) ? types.map((t) => ({ id: String(t.id), name: t.name })) : null;
}

/**
 * Keys and summaries of the given tickets, keyed by issue id. Because this runs as the
 * user, tickets they can no longer see are simply left out.
 * @param {string[]} issueIds - digits only (they come from our own storage)
 * @returns {Promise<Map<string,{key: string, summary: string}>|null>}
 */
export async function getSummaries(issueIds) {
  const jql = `id in (${issueIds.join(',')})`;
  const body = await getAsUser(
    route`/rest/api/3/search/jql?jql=${jql}&fields=summary&maxResults=${issueIds.length}`
  );
  if (!body) return null;
  return new Map((body.issues ?? []).map((i) => [String(i.id), { key: i.key, summary: i.fields?.summary ?? '' }]));
}
