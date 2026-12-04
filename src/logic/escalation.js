/**
 * escalation.js - the escalation ladder (SPEC Tier 2: features 2.2, 2.3, 2.4).
 *
 * When a fix comes back ("No"), someone must deal with it. The ladder says who:
 *   level 1 = the fixer: the assignee when the ticket closed, re-read from Jira
 *             when the fix is judged (withCurrentFixer, BUG-016)
 *   level 2 = a person the project chose, or else the project lead
 *   level 3 = a person the project chose (if none is chosen, there is no level 3)
 * A second "No" on the same ticket starts at level 2, a third at level 3.
 *
 * ESCALATE ON SILENCE: while the fix is "failed", the clock looks at the ticket
 * every `silenceMinutes`. If nobody has updated it since StillFixed last acted,
 * it climbs one level and the new person is mentioned in a comment. At the top
 * it is marked "stuck" and the ladder stops. Any update by a person restarts
 * the timer; closing the ticket again starts a fresh warranty, which ends it.
 *
 * Plain JavaScript with no Forge imports, tested with `npm test`. The Jira
 * calls (read the ticket, find the project lead, post the comment) are in
 * src/scheduler.js and src/resolvers/index.js.
 */
import { DEFAULT_SILENCE_DAYS, isAccountId } from './settings.js';

const MINUTE_MS = 60 * 1000;

// StillFixed's own steps (reopen, comments, follow-up ticket) also change the
// ticket's "updated" time. After each step the caller reads Jira's "updated"
// and stores it as seenUpdatedAt (markOwnUpdate): anything later is a person.
// Only if that read failed does this window apply instead: updates up to 60 s
// after lastActivityAt are then treated as ours (BUG-009).
export const ACTIVITY_GRACE_MS = 60 * 1000;

const iso = (ms) => new Date(ms).toISOString();
const silenceMsOf = (check) => (check.silenceMinutes ?? DEFAULT_SILENCE_DAYS * 24 * 60) * MINUTE_MS;

/** How many levels this project's ladder has: 3 if it chose a level-3 person, else 2. */
export function topLevel(settings) {
  return settings?.level3AccountId ? 3 : 2;
}

/**
 * Who holds a ticket at a level, as far as the logic can tell without Jira.
 * Level 2 without a chosen person means "the project lead", which the caller
 * looks up in Jira (GET /rest/api/3/project/{id}).
 * @returns {{accountId: string|null} | {projectLead: true}}
 */
export function holderSource(level, check, settings) {
  if (level <= 1) return { accountId: check.fixerId ?? null };
  if (level === 2) return settings?.level2AccountId ? { accountId: settings.level2AccountId } : { projectLead: true };
  return { accountId: settings?.level3AccountId ?? null };
}

/**
 * Start (or restart) the ladder after a "No". The check already has its new
 * `bounces` count from applyAnswer. Level = the failure count, but never lower
 * than the level it already reached and never above the top.
 * The caller then fills in `holderId` for the returned level.
 */
export function startLadder(check, { now, settings }) {
  const top = topLevel(settings);
  const level = Math.min(top, Math.max(check.level ?? 1, check.bounces ?? 1));
  return {
    ...check,
    level,
    topLevel: top,
    stuck: false,
    escalationEnded: null,
    lastActivityAt: iso(now),
    seenUpdatedAt: null, // set by markOwnUpdate once our reopen/comment is written
    escalateAt: iso(now + silenceMsOf(check)),
  };
}

/**
 * Record Jira's own "updated" time, read right after StillFixed's last write on
 * the watched ticket. Later updates are a person (or another app) acting.
 * Jira's clock on both sides, so no allowance for clock differences is needed.
 */
export function markOwnUpdate(check, updatedMs) {
  return { ...check, seenUpdatedAt: iso(updatedMs) };
}

/**
 * The clock's decision when a failed check's silence timer is due.
 *
 * @param {object} args
 * @param {object} args.check    - the stored check, state 'failed'
 * @param {number} args.now      - current time in milliseconds
 * @param {{updatedMs: number, done: boolean}} args.activity - the WATCHED ticket
 *   (the follow-up ticket if there is one, else this one), read from Jira
 * @param {object} args.settings - the project's settings
 * @returns {{kind: 'ended'|'active'|'escalate'|'stuck', check: object}}
 *   ended    - the follow-up ticket is done: nothing left to chase
 *   active   - someone updated it: restart the timer from that update
 *   escalate - silent: one level up (the caller sets holderId and comments)
 *   stuck    - silent at the top level: mark stuck and stop (the caller comments)
 */
export function decideEscalation({ check, now, activity, settings }) {
  if (activity.done && check.followUpKey) return { kind: 'ended', check: stopLadder(check, 'follow-up-done') };

  const seen = Date.parse(check.seenUpdatedAt ?? '');
  const last = Date.parse(check.lastActivityAt ?? '');
  const quietUntil = Number.isNaN(seen) ? (Number.isNaN(last) ? 0 : last) + ACTIVITY_GRACE_MS : seen;
  if (activity.updatedMs > quietUntil) {
    return {
      kind: 'active',
      check: {
        ...check,
        lastActivityAt: iso(activity.updatedMs),
        seenUpdatedAt: iso(activity.updatedMs), // counted once; only a newer update counts again
        escalateAt: iso(Math.max(activity.updatedMs + silenceMsOf(check), now + MINUTE_MS)),
      },
    };
  }

  const top = topLevel(settings);
  const level = check.level ?? 1;
  if (level >= top) {
    return { kind: 'stuck', check: { ...check, topLevel: top, stuck: true, escalateAt: null } };
  }
  return {
    kind: 'escalate',
    check: {
      ...check,
      level: level + 1,
      topLevel: top,
      lastActivityAt: iso(now),
      seenUpdatedAt: null, // the caller marks it again after posting the comment
      escalateAt: iso(now + silenceMsOf(check)),
    },
  };
}

/** End the ladder without "stuck" (follow-up done, or project switched off). */
export function stopLadder(check, reason) {
  return { ...check, escalateAt: null, escalationEnded: reason };
}

/**
 * Is there a ladder to re-route? Only a failed fix whose ladder has not ENDED
 * (follow-up done, project off, came back after the warranty): re-routing one of
 * those would start a ladder the panel says will not run (BUG-027). A stuck
 * ladder counts as not ended: re-routing is how it gets moving again.
 */
export const canReroute = (check) => check?.state === 'failed' && !check.escalationEnded;

/**
 * A project admin sends a failed fix to someone else (SPEC 2.4). The new person
 * holds it at the current level; the silence timer restarts and "stuck" clears.
 *
 * SECURITY: the caller must already have checked that the person asking is a
 * project admin (Jira's permission API). `accountId` comes from the screen, so
 * only its format is trusted here.
 * @returns {{ok: true, check: object} | {ok: false, reason: 'not-failed'|'not-running'|'bad-account'}}
 */
export function applyReroute({ check, accountId, now }) {
  if (check?.state !== 'failed') return { ok: false, reason: 'not-failed' };
  if (!canReroute(check)) return { ok: false, reason: 'not-running' };
  if (!isAccountId(accountId)) return { ok: false, reason: 'bad-account' };
  return {
    ok: true,
    check: {
      ...check,
      holderId: accountId,
      reroutedAt: iso(now), // also tells the history this was a re-route
      stuck: false,
      escalationEnded: null,
      lastActivityAt: iso(now),
      seenUpdatedAt: null, // the caller marks it again after posting the comment
      escalateAt: iso(now + silenceMsOf(check)),
    },
  };
}

/**
 * Person or AI agent? (SPEC 2.9) Used to split the team page's numbers.
 * ASSUMPTION, not verified: Jira reports an AI agent assignee with
 * accountType "app" (the type Jira uses for app accounts). The project's own
 * list of agent accounts is the fallback that always works (PLAN kill criteria).
 * @param {object|null} assignee - the issue's `assignee` field from Jira REST
 * @returns {'person'|'agent'|'unknown'}
 */
export function fixerKindOf(assignee, settings) {
  if (!assignee?.accountId) return 'unknown';
  if (assignee.accountType === 'app') return 'agent';
  if ((settings?.agentAccountIds ?? []).includes(assignee.accountId)) return 'agent';
  return 'person';
}

/**
 * The fixer as Jira shows it NOW. The fixer is first read when the ticket closes,
 * but a site's automation can reassign a ticket seconds after that (seen on the
 * demo site, BUG-016), and the ladder and comments must name the same person as
 * the Assignee field. Called when the fix is judged ("No", "Partly", a repeat).
 * @param {object|null} assignee - the issue's `assignee` field, or null when Jira
 *   did not answer or nobody is assigned: then the stored fixer is kept
 * @returns {object} the same check object when nothing changed
 */
export function withCurrentFixer(check, assignee, settings) {
  if (!isAccountId(assignee?.accountId)) return check;
  const fixerKind = fixerKindOf(assignee, settings);
  if (assignee.accountId === check.fixerId && fixerKind === check.fixerKind) return check;
  return { ...check, fixerId: assignee.accountId, fixerKind };
}

/** "3 days", "1 day", "5 minutes": the silence period in words for comments. */
export function durationText(minutes) {
  const days = minutes / (24 * 60);
  if (Number.isInteger(days)) return `${days} day${days === 1 ? '' : 's'}`;
  return `${minutes} minute${minutes === 1 ? '' : 's'}`;
}

/**
 * The ticket the ladder watches AND comments on: the new ticket when the fix came
 * back as one (a warranty return, or a follow-up ticket StillFixed created),
 * else this ticket. The old ticket is Done, so nobody working the problem would
 * see a comment there (lead decision, 4 Dec).
 * @returns {string} an issue key or id (Jira accepts either)
 */
export const watchedIssue = (check) => check.followUpKey ?? check.issueId;

// --- Comments the ladder posts (ADF: Jira's document format) ---------------

const text = (value) => ({ type: 'text', text: value });
const doc = (holderId, sentence) => ({
  type: 'doc',
  version: 1,
  content: [
    {
      type: 'paragraph',
      content: [...(holderId ? [{ type: 'mention', attrs: { id: holderId } }, text(' ')] : []), text(sentence)],
    },
  ],
});

/**
 * The comment for a ladder step: 'escalate' or 'stuck'. Mentions the person
 * who now holds it, so Jira notifies them. No mention when nobody is set.
 * manual: Try-it's "Next step now" did the step without waiting, so the comment
 * must not claim the silence period passed (BUG-018).
 */
export function ladderComment({ kind, check, manual = false }) {
  const silence = durationText(check.silenceMinutes ?? DEFAULT_SILENCE_DAYS * 24 * 60);
  // On the new ticket, "this fix" would be wrong: it is the old ticket's fix that came back.
  const what = check.followUpKey ? `the fix of ${check.issueKey} came back as this ticket` : 'this fix came back';
  const why = manual
    ? `${what} and "Next step now" was pressed in Try-it mode without waiting`
    : `${what} and the ticket has had no update for ${silence}`;
  if (kind === 'stuck') {
    return doc(
      check.holderId,
      `StillFixed: ${why}, at the top escalation level (${check.level}). It is now marked stuck.`
    );
  }
  const who = check.holderId ? '' : ` No one is set for level ${check.level}, so please pick it up here.`;
  return doc(
    check.holderId,
    `StillFixed: ${why}, so it moved to escalation level ${check.level} of ${check.topLevel}.${who}`
  );
}

/** The comment after a project admin re-routes a failed fix. */
export function rerouteComment(check) {
  return doc(check.holderId, 'StillFixed: a project admin sent this failed fix to you. Please take a look.');
}
