/**
 * rovo.js - the Rovo agent's actions, also offered as MCP tools (SPEC 3.5, 3.6).
 *
 * Each export below is a Forge function that Rovo (Atlassian's AI assistant)
 * may call. manifest.yml lists them as `action` modules; the `rovo:agent` and
 * `rovo:mcp` modules point at those actions. All five are READ-ONLY.
 * https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-action/
 *
 * An action function is NOT a resolver: Forge calls it as (payload, context).
 * `payload` holds the inputs the AI chose plus `payload.context.jira` (the ticket
 * or project on screen). `context` is built by Forge and holds who is asking.
 *
 * SECURITY, for every action:
 * - An input (or the screen context) only picks WHICH ticket/project. The ticket
 *   is then read from Jira AS THE USER: if Jira says 403/404, we refuse. We never
 *   fall back to asApp(), which would show data the person may not see.
 * - Who is asking comes only from Forge's `context` argument (callerOf).
 * - All decisions and wording live in src/logic/agent.js (tested, no Forge imports).
 */
import api, { route } from '@forge/api';
import { getCheck, getRootCause, getSettings, listHistory, listOpenQuestionsFor, listTeamRows } from './storage';
import { getSummaries } from './jira';
import { verifyChain } from './logic/history';
import { topLevel } from './logic/escalation';
import { repeatOffenders } from './logic/offenders';
import {
  callerOf,
  clampInt,
  DEFAULT_DAYS,
  ladderReport,
  myQuestions,
  offenderReport,
  pickIssue,
  pickProject,
  refusal,
  showVisible,
  teamReport,
  ticketHistory,
  ticketStatus,
} from './logic/agent';

// Read from Jira AS THE PERSON CHATTING: Jira answers 404/403 if they may not see it. Never asApp here.
async function readAsUser(path) {
  try {
    const res = await api.asUser().requestJira(path, { headers: { Accept: 'application/json' } });
    if (res.status === 403 || res.status === 404) return { error: 'not-found' };
    return res.ok ? { body: await res.json() } : { error: 'jira-error' };
  } catch {
    return { error: 'jira-error' }; // e.g. an external MCP client without user consent: refuse, do not fall back
  }
}

/** The ticket the AI asked about, if this person can see it (read:jira-work). */
async function visibleTicket(payload) {
  const pick = pickIssue(payload);
  if (pick.error) return pick;
  const r = await readAsUser(route`/rest/api/3/issue/${pick.issueIdOrKey}?fields=summary,project`);
  return r.error ? r : { issueId: String(r.body.id), issueKey: r.body.key, summary: r.body.fields?.summary ?? '' };
}

/** The project the AI asked about, if this person can browse it (read:jira-work). */
async function visibleProject(payload) {
  const pick = pickProject(payload);
  if (pick.error) return pick;
  const r = await readAsUser(route`/rest/api/3/project/${pick.projectIdOrKey}`);
  return r.error ? r : { projectId: String(r.body.id), projectKey: r.body.key };
}

// Summaries read as the user, so tickets they cannot see drop out. null = Jira did not answer.
const summariesOf = async (ids) => (ids.length ? getSummaries([...new Set(ids)]) : new Map());

/** "Is ITS-12 still fixed?" */
export async function rovoTicketStatus(payload) {
  const t = await visibleTicket(payload);
  if (t.error) return refusal(t.error);
  const check = await getCheck(t.issueId);
  const top = check?.state === 'failed' ? topLevel(await getSettings(check.projectId)) : undefined;
  console.log(`StillFixed: rovo ticket-status ${t.issueKey}`);
  return ticketStatus(check, t, top, Date.now());
}

/** "Why did this ticket escalate?" */
export async function rovoTicketHistory(payload) {
  const t = await visibleTicket(payload);
  if (t.error) return refusal(t.error);
  const check = await getCheck(t.issueId);
  const records = check ? await listHistory(t.issueId, check.historyHead) : [];
  console.log(`StillFixed: rovo ticket-history ${t.issueKey}`);
  return ticketHistory(records, verifyChain(records, check?.historyHead ?? null), t);
}

/** "Which fixes did not hold this month, and what do they have in common?" */
export async function rovoTeamNumbers(payload) {
  const p = await visibleProject(payload);
  if (p.error) return refusal(p.error);
  const now = Date.now();
  const days = clampInt(payload?.days, { min: 1, max: 365, fallback: DEFAULT_DAYS });
  const settings = await getSettings(p.projectId);
  const { values, truncated } = await listTeamRows(p.projectId);
  const { cameBackIssueIds, ...report } = teamReport(values, { now, days, hoursPerRepeat: settings.hoursPerRepeat });
  const groups = repeatOffenders(values, { now, threshold: settings.offenderThreshold });
  const seen = await summariesOf([...cameBackIssueIds, ...groups.flatMap((g) => g.issueIds.slice(0, 5))]);
  if (!seen) return refusal('jira-error');
  const rootKeys = new Map();
  for (const g of groups) rootKeys.set(g.groupKey, (await getRootCause(p.projectId, g.groupKey))?.issueKey ?? null);
  console.log(`StillFixed: rovo team-numbers ${p.projectKey} days=${days}`);
  return {
    projectKey: p.projectKey,
    ...report,
    cameBack: showVisible(cameBackIssueIds.map((issueId) => ({ issueId })), seen),
    repeatOffenders: offenderReport(groups, seen, rootKeys),
    truncated,
  };
}

/** "What is stuck?" */
export async function rovoStuckTickets(payload) {
  const p = await visibleProject(payload);
  if (p.error) return refusal(p.error);
  const { values } = await listTeamRows(p.projectId);
  // shortcut: reads the first 50 failed checks of a project; page if a team has more fixes on the ladder at once
  const checks = await Promise.all(values.filter((r) => r.state === 'failed').slice(0, 50).map((r) => getCheck(r.issueId)));
  // Today's ladder height, as the panel uses (withCurrentTop): the clock's next step depends on it (BUG-028).
  const top = topLevel(await getSettings(p.projectId));
  const { stuck, climbing } = ladderReport(checks, { now: Date.now(), top });
  const seen = await summariesOf([...stuck, ...climbing].map((x) => x.issueId));
  if (!seen) return refusal('jira-error');
  console.log(`StillFixed: rovo stuck-tickets ${p.projectKey}`);
  return { projectKey: p.projectKey, stuck: showVisible(stuck, seen), climbing: showVisible(climbing, seen) };
}

/** "What is waiting for my answer?" Identity from Forge only, never from an input. */
export async function rovoMyQuestions(payload, context) {
  const me = callerOf(context);
  if (!me) {
    // Keys only, never values: shows where Forge puts the caller if this ever refuses (F13 in the notes).
    console.warn(`StillFixed: rovo my-questions without a caller; context keys: ${Object.keys(context ?? {}).join(',')}`);
    return refusal('no-user');
  }
  const open = await listOpenQuestionsFor(me);
  const seen = await summariesOf(open.map((q) => q.issueId));
  if (!seen) return refusal('jira-error');
  console.log(`StillFixed: rovo my-questions open=${open.length}`);
  return myQuestions(open, seen, clampInt(payload?.limit, { min: 1, max: 50, fallback: 20 }));
}
