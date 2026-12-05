/**
 * agent.js - what the Rovo agent and the MCP tools are told (SPEC 3.5, 3.6).
 *
 * Rovo is Atlassian's AI assistant. StillFixed gives it a few READ-ONLY
 * "actions" (Forge functions an AI may call). The same actions are offered to
 * other AI assistants as MCP tools. This file decides what each action returns.
 * The Jira and storage calls live in the handler file, src/rovo.js.
 *
 * SAFETY RULES this file enforces (SPEC section 10, "AI safety"):
 * - What the AI sends us (action "inputs") can be made up by the model, so an
 *   input is only ever used to FIND a ticket or project. Whether the person may
 *   see it is decided by Jira, asked as that person, in the handler.
 * - Who is asking comes only from Forge's `context`, never from an input.
 * - No account ids and no names go to the AI: team-level numbers, ticket keys
 *   and kinds of work only. Ranking people by failed fixes was rejected on
 *   purpose (SPEC 13, item 9).
 * - Ticket summaries are text written by users. They are passed in a field
 *   whose name says so, and the agent's prompt says to treat them as data.
 * - Every list is capped, so an answer stays far below Rovo's size limit.
 *
 * Plain JavaScript with no Forge imports, tested with `npm test`.
 */
import { teamStats, outcomeOf } from './stats.js';
import { isAccountId } from './settings.js';
import { workaroundComparison } from './workaround.js';
import { costOfRepeats } from './cost.js';

const DAY_MS = 24 * 60 * 60 * 1000;
export const MAX_LIST = 20; // tickets per list in any answer
export const MAX_STEPS = 50; // history steps per answer (the newest ones)
export const DEFAULT_DAYS = 30;

// Jira keys: project key = a capital letter then capitals, digits or "_"; issue key = project key, "-", number.
const PROJECT_KEY = /^[A-Z][A-Z0-9_]{0,254}$/;
const ISSUE_KEY = /^[A-Z][A-Z0-9_]{0,254}-[1-9]\d{0,17}$/;
const DIGITS = /^\d{1,18}$/;

/** Clean one text input: trimmed and upper-cased (models often write "its-12"), or null. */
const upper = (value) => (typeof value === 'string' ? value.trim().toUpperCase() : null);
/** A Forge context id may arrive as a number (see the Jira issue example in the action docs). */
const idText = (value) => (value == null ? null : String(value));

/**
 * Which ticket the AI is asking about.
 * Order, as the action docs suggest: a valid `issueKey` input first (the user
 * may ask about another ticket than the one on screen), else the ticket on
 * screen from Forge's context. Either way it only picks WHICH ticket; the
 * handler then reads it from Jira as the user, which fails if they cannot see it.
 * https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-action/
 * @returns {{issueIdOrKey: string} | {error: 'no-ticket'}}
 */
export function pickIssue(payload) {
  const input = upper(payload?.issueKey);
  if (input && ISSUE_KEY.test(input)) return { issueIdOrKey: input };
  const jira = payload?.context?.jira;
  const id = idText(jira?.issueId);
  if (id && DIGITS.test(id)) return { issueIdOrKey: id };
  const key = upper(idText(jira?.issueKey));
  if (key && ISSUE_KEY.test(key)) return { issueIdOrKey: key };
  return { error: 'no-ticket' };
}

/**
 * Which project the AI is asking about: a valid `projectKey` input, else the
 * project on screen. Same rule as pickIssue: it only picks; Jira decides access.
 * @returns {{projectIdOrKey: string} | {error: 'no-project'}}
 */
export function pickProject(payload) {
  const input = upper(payload?.projectKey);
  if (input && PROJECT_KEY.test(input)) return { projectIdOrKey: input };
  const jira = payload?.context?.jira;
  const id = idText(jira?.projectId);
  if (id && DIGITS.test(id)) return { projectIdOrKey: id };
  const key = upper(idText(jira?.projectKey));
  if (key && PROJECT_KEY.test(key)) return { projectIdOrKey: key };
  return { error: 'no-project' };
}

/**
 * The account id of the person using the agent, from Forge's context ONLY
 * (the handler's SECOND argument, which Forge builds; the model cannot write it).
 * Function Arguments documents context.principal.accountId
 * (https://developer.atlassian.com/platform/forge/function-reference/arguments/); the
 * action page says "the context contains the user's accountId", so a plain
 * context.accountId is accepted as the fallback until the first live call shows which.
 * @returns {string|null}
 */
export function callerOf(context) {
  const id = context?.principal?.accountId ?? context?.accountId;
  return isAccountId(id) ? id : null;
}

/** A whole number from the AI, kept inside [min, max]; anything else gives the default. */
export function clampInt(value, { min, max, fallback }) {
  const n = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  return Number.isInteger(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

const REFUSALS = {
  'no-ticket': 'Say which ticket, for example ITS-12, or ask from the ticket itself.',
  'no-project': 'Say which project, for example ITS, or ask from inside the project.',
  'not-found': 'That ticket or project does not exist, or you do not have permission to see it.',
  'no-user': 'StillFixed could not tell who is asking, so it cannot list personal questions.',
  'jira-error': 'Jira did not answer. Try again in a moment.',
};

/** A refusal the agent can pass on in plain words. Unknown codes fall back to jira-error. */
export function refusal(code) {
  const known = Object.hasOwn(REFUSALS, code) ? code : 'jira-error';
  return { error: known, message: REFUSALS[known] };
}

const STATUS_TEXT = {
  waiting: 'Under warranty: StillFixed will ask the requester whether it is still fixed when the warranty ends.',
  asked: 'Question open: the requester has been asked whether it is still fixed and has not answered yet.',
  confirmed: 'Confirmed fixed by the requester.',
  partly: 'Partly fixed, says the requester. The fixer was told; it was not reopened.',
  failed: 'Came back: the requester said it is not fixed.',
  unconfirmed: 'Unconfirmed: the requester did not answer the question or the one reminder.',
  skipped: 'Not checked: a project rule says this kind of ticket is not followed up.',
};

const SKIP_TEXT = {
  resolution: 'closed as a duplicate or "won\'t do" style resolution',
  'issue-type': 'this issue type is switched off for StillFixed',
  'no-requester': 'the ticket has no requester to ask',
  reopened: 'the ticket was open again when the question was due',
  'project-off': 'StillFixed is switched off for this project',
  deleted: 'Jira says the ticket no longer exists',
};

const ENDED_TEXT = {
  'follow-up-done': 'the follow-up ticket is done',
  'project-off': 'StillFixed was switched off for this project',
  'outside-warranty': 'the same problem came back after the warranty had ended, so nobody was chased',
  'ticket-deleted': 'Jira says the ticket being watched no longer exists',
};

/**
 * Warranty status of one ticket (action "stillfixed-ticket-status").
 * @param {object|null} check - the stored check, or null when not followed
 * @param {{issueKey: string, summary: string}} ticket - as Jira returned it to the user
 * @param {number} [currentTop] - today's ladder height from settings (see withCurrentTop in the resolvers)
 * @param {number} [now] - for the ladder's next step (BUG-028)
 */
export function ticketStatus(check, ticket, currentTop, now = Date.now()) {
  const base = { issueKey: ticket.issueKey, summaryWrittenByUser: ticket.summary ?? '' };
  if (!check) {
    return {
      ...base,
      tracked: false,
      status: 'StillFixed is not following this ticket: it has not been closed since StillFixed was installed.',
    };
  }
  const failed = check.state === 'failed';
  return {
    ...base,
    tracked: true,
    state: check.state,
    status: STATUS_TEXT[check.state] ?? check.state,
    skippedBecause: check.state === 'skipped' ? SKIP_TEXT[check.skipReason] ?? check.skipReason ?? null : null,
    sampleTicket: check.sample === true,
    closedAt: check.closedAt ?? null,
    warrantyEndsAt: check.dueAt ?? null,
    askedAt: check.askedAt ?? null,
    reminderSent: Boolean(check.remindedAt),
    answeredAt: check.answeredAt ?? null,
    timesCameBack: check.bounces ?? 0,
    reopened: check.reopened ?? null,
    followUpTicket: check.returnedAs ? null : check.followUpKey ?? null,
    cameBackAsTicket: check.returnedAs ?? null,
    escalation: failed
      ? {
          level: check.level ?? 1,
          levels: currentTop ?? check.topLevel ?? 2,
          stuck: check.stuck === true,
          ...ladderNext(check, currentTop ?? check.topLevel ?? 2, now),
          endedBecause: check.escalationEnded ? ENDED_TEXT[check.escalationEnded] ?? check.escalationEnded : null,
        }
      : null,
  };
}

const ANSWER_TEXT = { yes: 'yes, still fixed', partly: 'partly fixed', no: 'no, it came back' };

/** One history record as a plain sentence. Mirrors describeEvent in src/frontend/index.jsx. */
export function stepText({ kind, detail = {} }) {
  switch (kind) {
    case 'warranty-started':
      return `Ticket closed; warranty started, question due ${detail.dueAt ?? 'later'}`;
    case 'skipped':
      return `Not checked (${SKIP_TEXT[detail.reason] ?? 'skip rule'})`;
    case 'asked':
      return 'Requester asked whether it is still fixed';
    case 'ask-undone':
      return 'Jira refused the question comment; StillFixed will try again';
    case 'reminded':
      return 'One reminder sent';
    case 'reminder-undone':
      return 'Jira refused the reminder comment; StillFixed will try again';
    case 'answered':
      return `Requester answered: ${ANSWER_TEXT[detail.answer] ?? detail.answer}`;
    case 'reopened':
      if (detail.reopened) return 'Ticket reopened';
      return detail.followUpKey
        ? `The workflow could not reopen it, so follow-up ticket ${detail.followUpKey} was created`
        : 'StillFixed could not reopen the ticket';
    case 'escalated':
      return detail.fromLevel == null
        ? `Sent to level ${detail.toLevel} of the escalation ladder`
        : `Nobody updated it in time, so it moved up from level ${detail.fromLevel} to level ${detail.toLevel}`;
    case 'rerouted':
      return 'A project admin re-routed it to another person';
    case 'stuck':
      return `Still no update at the top level (${detail.level}): marked stuck`;
    case 'escalation-ended':
      return `Escalation ended: ${ENDED_TEXT[detail.reason] ?? detail.reason}`;
    case 'unconfirmed':
      return 'No answer after the reminder: marked unconfirmed';
    case 'repeat-linked':
      return `The same problem came back as ${detail.issueKey}${detail.inWarranty ? ', inside the warranty period' : ''}`;
    case 'workaround':
      return detail.workaround ? 'Marked as a workaround only, so the question comes sooner' : 'Workaround mark removed';
    case 'state':
      return `Changed from ${detail.from} to ${detail.to}`;
    default:
      return `Other step (${kind})`;
  }
}

/**
 * A ticket's history as plain steps (action "stillfixed-ticket-history"), for
 * "why did this escalate?". Who did each step is "StillFixed" or "a person":
 * never an account id.
 * @param {object[]} records - history records, oldest first (storage.listHistory)
 * @param {{verified: boolean, brokenAt: number|null}} verify - from verifyChain
 */
export function ticketHistory(records, verify, ticket) {
  const steps = (records ?? []).map((r) => ({
    at: r.at,
    by: r.actorId === 'app' ? 'StillFixed (automatic)' : 'a person',
    step: stepText(r),
  }));
  return {
    issueKey: ticket.issueKey,
    summaryWrittenByUser: ticket.summary ?? '',
    steps: steps.slice(-MAX_STEPS),
    olderStepsLeftOut: Math.max(0, steps.length - MAX_STEPS),
    historyIntact: verify.verified,
    integrity: verify.verified
      ? 'Every record checks out: none was changed, deleted or reordered.'
      : `Record ${verify.brokenAt} and later do not check out: something was changed, deleted or reordered.`,
  };
}

const kindName = (row) => `${row.issueType ?? 'Unknown type'} / ${row.componentName ?? 'no component'}`;

/**
 * Team numbers for the last `days` days (action "stillfixed-team-numbers"):
 * how many fixes held and came back, by kind of work and by who closed them
 * (people or AI agents), and what the fixes that came back have in common.
 * Counts cover every followed ticket in the project, like the team page; the
 * ticket LIST is cut to what the user may see later (showVisible).
 * Workarounds (SPEC 3.3) and the cost estimate (SPEC 3.4) use the same window,
 * so no all-time number sits next to "last N days" numbers.
 * @param {object[]} rows - team rows (proj# values)
 * @param {{now: number, days: number, hoursPerRepeat?: number}} opts - hoursPerRepeat from settings (0/absent = off)
 * @returns {object} with `cameBackIssueIds` for the handler to resolve
 */
export function teamReport(rows, { now, days, hoursPerRepeat }) {
  const from = now - days * DAY_MS;
  const recent = (rows ?? []).filter((r) => Date.parse(r?.closedAt ?? '') >= from);
  const { overall, byIssueType, byFixerKind, samples } = teamStats(recent);

  const cameBack = recent
    .filter((r) => outcomeOf(r) === 'cameBack')
    .sort((a, b) => String(b.closedAt).localeCompare(String(a.closedAt)));
  const kinds = new Map();
  for (const row of cameBack) kinds.set(kindName(row), (kinds.get(kindName(row)) ?? 0) + 1);

  const drop = ({ issueTypeId: _id, ...rest }) => rest;
  return {
    days,
    numbers: {
      overall,
      byIssueType: byIssueType.slice(0, 10).map(drop),
      byWhoClosedIt: { people: byFixerKind.person, aiAgents: byFixerKind.agent, unknown: byFixerKind.unknown },
    },
    sampleTicketsIncluded: samples,
    cameBackIssueIds: cameBack.slice(0, MAX_LIST).map((r) => r.issueId),
    whatTheyHaveInCommon: [...kinds.entries()]
      .filter(([, count]) => count >= 2)
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 5)
      .map(([kind, count]) => ({ kind, count })),
    workarounds: workaroundComparison(recent),
    costEstimate: costOfRepeats(recent, hoursPerRepeat),
    heldMeans: 'heldPercent = confirmed fixed, out of the checks that have finished (open ones are left out).',
    windowMeans: `Tickets whose LAST close was in the last ${days} days. A fix closed earlier that came back recently is not counted here.`,
  };
}

// The clock (a 5-minute scheduled trigger) does every timed step, so a time already passed waits for its next run.
const CLOCK_NEXT_RUN = "when StillFixed's clock next runs (every 5 minutes)";

/**
 * A running ladder's next timed step, for the AI (BUG-028). movesUpAt is a time
 * still ahead for a move UP only: null at the top level (the next step marks it
 * stuck) and null once the time has passed (the clock does it at its next run).
 * nextStep says the same in a sentence the AI can repeat.
 * @param {number} top - today's ladder height (topLevel of the project's settings)
 */
export function ladderNext(check, top, now) {
  const at = Date.parse(check.escalateAt ?? '');
  if (check.stuck || check.escalationEnded) return { movesUpAt: null, nextStep: null };
  const level = check.level ?? 1;
  if (Number.isNaN(at)) {
    // No timer (came back before Tier 2): the panel says "No escalation is scheduled"; say it too, or the AI fills the gap (BUG-031).
    const who = check.holderId ? '' : ` (no one is set for level ${level})`;
    return { movesUpAt: null, nextStep: `No escalation is scheduled${who}, so it will not move up on its own.` };
  }
  const atTop = level >= top;
  const step = atTop ? `it is marked stuck (level ${level} is the top level)` : `it moves up to level ${level + 1}`;
  return {
    movesUpAt: !atTop && at > now ? check.escalateAt : null,
    nextStep: `If nothing happens on the ticket, ${step} ${at > now ? `at ${check.escalateAt}` : CLOCK_NEXT_RUN}.`,
  };
}

/**
 * Fixes that came back and are still being chased (action "stillfixed-stuck-tickets").
 * @param {object[]} checks - stored checks of the project's failed tickets
 * @param {{now: number, top?: number}} args - top: today's ladder height from settings
 * @returns {{stuck: object[], climbing: object[]}} each item still has issueId for showVisible
 */
export function ladderReport(checks, { now, top } = {}) {
  const failed = (checks ?? []).filter((c) => c?.state === 'failed' && !c.escalationEnded);
  const stuck = failed
    .filter((c) => c.stuck)
    .sort((a, b) => String(a.lastActivityAt ?? a.closedAt).localeCompare(String(b.lastActivityAt ?? b.closedAt)))
    .slice(0, MAX_LIST)
    .map((c) => ({ issueId: c.issueId, level: c.level ?? 1, quietSince: c.lastActivityAt ?? null }));
  const climbing = failed
    .filter((c) => !c.stuck)
    .sort((a, b) => String(a.escalateAt).localeCompare(String(b.escalateAt)))
    .slice(0, MAX_LIST)
    .map((c) => {
      const levels = top ?? c.topLevel ?? 2;
      return { issueId: c.issueId, level: c.level ?? 1, levels, ...ladderNext(c, levels, now) };
    });
  return { stuck, climbing };
}

/**
 * Keep only the tickets the user can see, and swap our internal id for the key
 * and summary Jira returned TO THAT USER.
 * @param {Array<{issueId: string}>} items
 * @param {Map<string,{key: string, summary: string}>|null} seen - from getSummaries (asUser)
 */
export function showVisible(items, seen) {
  return (items ?? [])
    .filter((item) => seen?.has(String(item.issueId)))
    .map(({ issueId, ...rest }) => ({
      issueKey: seen.get(String(issueId)).key,
      summaryWrittenByUser: seen.get(String(issueId)).summary ?? '',
      ...rest,
    }));
}

/**
 * Repeat offenders (SPEC 3.2) for the agent: kinds of work whose fixes keep
 * coming back, with a few visible tickets each and any root-cause ticket raised.
 * @param {object[]} groups - repeatOffenders() output
 * @param {Map|null} seen - getSummaries, as the user
 * @param {Map<string,string>} rootCauseKeys - groupKey -> root-cause issue key
 */
export function offenderReport(groups, seen, rootCauseKeys) {
  return (groups ?? []).map((g) => ({
    kind: kindName(g),
    fixesThatCameBack: g.count,
    examples: showVisible(g.issueIds.map((issueId) => ({ issueId })), seen).slice(0, 5),
    rootCauseTicket: rootCauseKeys?.get(g.groupKey) ?? null,
  }));
}

/**
 * Questions waiting for the person asking (action "stillfixed-my-questions"),
 * oldest first, from the same data as the "My confirmations" page.
 * @param {Array<{issueId, askedAt}>} open - storage.listOpenQuestionsFor(caller)
 * @param {Map|null} seen - getSummaries, as the user
 */
export function myQuestions(open, seen, limit) {
  const items = showVisible(
    [...(open ?? [])]
      .sort((a, b) => String(a.askedAt).localeCompare(String(b.askedAt)))
      .map((q) => ({ issueId: q.issueId, askedAt: q.askedAt })),
    seen
  );
  return {
    waiting: items.length,
    questions: items.slice(0, limit),
    howToAnswer:
      "Answer with one click in the StillFixed panel on each ticket (click the StillFixed button under the ticket's title to open it), or on the 'StillFixed - My confirmations' page in the Apps menu.",
  };
}
