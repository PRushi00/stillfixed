/**
 * workaround.js - the "fixed or workaround?" marker (SPEC 3.3, PLAN week 4 item 5).
 *
 * Sometimes a ticket is closed with a workaround (restart the router, clear the
 * cache) rather than a real fix. The fixer knows that; the numbers did not.
 * With this marker the fixer (or a project admin) says "workaround only" on the
 * ticket's StillFixed panel. Then:
 *   1. the question "is it still fixed?" comes sooner (half the waiting time),
 *      because a workaround is more likely to wear off;
 *   2. the team page compares how often marked workarounds came back with how
 *      often unmarked fixes came back (team level only, never per person).
 *
 * HONESTY RULE: the marker can only be set or cleared BEFORE the requester
 * answers (state 'waiting' or 'asked'). Otherwise a fix that came back could be
 * re-labelled "only a workaround" afterwards, and the comparison would mean
 * nothing.
 *
 * Plain JavaScript with no Forge imports, tested with `npm test`.
 */

// Before the requester answers, the outcome is not known yet, so marking is fair.
export const MARKABLE_STATES = ['waiting', 'asked'];

// With fewer finished checks than this in a group, we show counts but no percentage.
export const MIN_FINISHED_TO_COMPARE = 3;

/** May the marker be changed on this check at all (ignoring who is asking)? */
export const isMarkable = (check) => Boolean(check) && MARKABLE_STATES.includes(check.state);

/**
 * Does the panel need to ask Jira "is this viewer a project admin?" to know
 * whether to show the marker? Only when it could be changed and the viewer is
 * not the fixer (the fixer may always mark). Saves a Jira call on most loads.
 */
export const needsAdminCheck = (check, accountId) =>
  isMarkable(check) && Boolean(accountId) && accountId !== check.fixerId;

/**
 * May this viewer set or clear the marker? The fixer is the ticket's assignee
 * WHEN IT CLOSED (stored on the check by the trigger), not today's assignee:
 * site automation can reassign a ticket later (BUG-016).
 * @param {object} args
 * @param {object|null} args.check
 * @param {string|undefined} args.accountId - from Forge's context, never the screen
 * @param {boolean} args.isAdmin - Jira's answer, asked as the user
 */
export function mayMarkWorkaround({ check, accountId, isAdmin }) {
  if (!isMarkable(check) || !accountId) return false;
  return accountId === check.fixerId || isAdmin === true;
}

/**
 * The earlier question time for a workaround: half-way between closing and the
 * NORMAL question time (normalDueAt, kept from before the first mark), never
 * from an already-moved dueAt: on, off, on must not halve it again (BUG-024).
 * @returns {string} ISO time
 */
export function soonerDueAt(check) {
  const closed = Date.parse(check.closedAt);
  const due = Date.parse(check.normalDueAt ?? check.dueAt);
  if (Number.isNaN(closed) || Number.isNaN(due) || due <= closed) return check.dueAt;
  return new Date(closed + Math.floor((due - closed) / 2)).toISOString();
}

/**
 * Set or clear the marker (resolver `markWorkaround`).
 *
 * SECURITY: `value` is the only thing taken from the screen. The ticket comes
 * from Forge's context, the caller from Forge's context, and admin rights from
 * Jira. Everything else is decided here.
 *
 * @param {object} args
 * @param {object|null} args.check - the stored check
 * @param {unknown} args.value - from the screen: must be true or false
 * @param {string|undefined} args.accountId
 * @param {boolean} args.isAdmin
 * @returns {{ok: true, changed: boolean, check: object} | {ok: false, reason: string}}
 *   reasons: 'not-tracked', 'bad-value', 'not-open' (already answered or not
 *   checked), 'not-allowed'. changed=false means it already had this value:
 *   nothing to save, no history record.
 */
export function applyWorkaround({ check, value, accountId, isAdmin }) {
  if (!check) return { ok: false, reason: 'not-tracked' };
  if (typeof value !== 'boolean') return { ok: false, reason: 'bad-value' };
  if (!isMarkable(check)) return { ok: false, reason: 'not-open' };
  if (!mayMarkWorkaround({ check, accountId, isAdmin })) return { ok: false, reason: 'not-allowed' };
  if ((check.workaround === true) === value) return { ok: true, changed: false, check };

  const next = { ...check, workaround: value };
  // Ask sooner only while still waiting; once asked, the question is already out.
  // Clearing the marker does NOT move the date back: a date is never moved later.
  if (value && check.state === 'waiting') {
    const sooner = soonerDueAt(check);
    if (Date.parse(sooner) < Date.parse(check.dueAt)) {
      next.dueAt = sooner;
      next.normalDueAt = check.normalDueAt ?? check.dueAt; // stored once; a new close builds a fresh check without it
    }
  }
  return { ok: true, changed: true, check: next };
}

/**
 * The history record for a marker change, to be added by history.historyEvents
 * (same check, same close; a new close starts a fresh check without the marker).
 * Detail stays flat because the history fingerprint needs that.
 * @returns {Array<{kind: 'workaround', detail: {workaround: boolean, dueAt: string|null}}>}
 */
export function workaroundEvents(before, after) {
  if (!before || before.closedAt !== after?.closedAt) return [];
  if ((before.workaround === true) === (after.workaround === true)) return [];
  return [{ kind: 'workaround', detail: { workaround: after.workaround === true, dueAt: after.dueAt ?? null } }];
}

/**
 * How THIS warranty ended for one team row (the latest close only).
 * Unlike the team page's main numbers ("ever came back"), the marker belongs to
 * one close, so the comparison uses that close's own result: an earlier failure
 * of an unmarked fix is not blamed on a later workaround.
 * @returns {'cameBack'|'held'|'open'|null} null = not counted (skipped)
 */
export function latestOutcome(row) {
  if (!row || row.state === 'skipped') return null;
  if (row.state === 'failed') return 'cameBack';
  if (['confirmed', 'partly', 'unconfirmed'].includes(row.state)) return 'held';
  if (['waiting', 'asked'].includes(row.state)) return 'open';
  return null;
}

const emptyGroup = () => ({ checked: 0, open: 0, cameBack: 0 });

const finish = (g) => {
  const finished = g.checked - g.open;
  return {
    ...g,
    finished,
    cameBackPercent: finished >= MIN_FINISHED_TO_COMPARE ? Math.round((100 * g.cameBack) / finished) : null,
  };
};

/**
 * Team page: how often fixes marked "workaround only" came back, next to fixes
 * that were not marked. "Not marked" is NOT called "real fix": older tickets
 * and tickets nobody marked are in it too.
 * "Held" here means did not come back (confirmed, partly or unconfirmed).
 * @param {object[]} rows - team rows (proj# values) of one project
 */
export function workaroundComparison(rows) {
  const marked = emptyGroup();
  const notMarked = emptyGroup();
  for (const row of rows ?? []) {
    const outcome = latestOutcome(row);
    if (!outcome) continue;
    const g = row.workaround === true ? marked : notMarked;
    g.checked += 1;
    if (outcome === 'open') g.open += 1;
    if (outcome === 'cameBack') g.cameBack += 1;
  }
  const result = { marked: finish(marked), notMarked: finish(notMarked) };
  return { ...result, sentence: comparisonSentence(result) };
}

const part = (label, g) => {
  if (g.finished === 0) return `${label}: none finished yet.`;
  const pct = g.cameBackPercent === null ? ' (too few to compare yet)' : ` (${g.cameBackPercent}%)`;
  return `${label}: ${g.cameBack} of ${g.finished} came back${pct}.`;
};

// The team total counts a ticket as "came back" if it EVER did (stats.outcomeOf); this comparison
// uses the latest close only, so the two numbers differ and the page must say why (BUG-026).
const LATEST_ONLY =
  'This counts only the latest close of each ticket, so it can be lower than the number of tickets that ever came back.';

/** One plain sentence for the team page (and Rovo), e.g. "Marked workaround: 2 of 4 came back (50%). Not marked: ..." */
export function comparisonSentence({ marked, notMarked }) {
  const counts = `${part('Marked workaround', marked)} ${part('Not marked', notMarked)}`;
  return marked.finished + notMarked.finished > 0 ? `${counts} ${LATEST_ONLY}` : counts;
}
