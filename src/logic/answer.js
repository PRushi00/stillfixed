/**
 * answer.js - the rules for asking the question and handling the answer.
 *
 * Plain JavaScript with no Forge imports, like everything in src/logic, so it
 * can be tested with `npm test` and no Atlassian site.
 */

/**
 * Mark a check as "asked": the question has been posted on the ticket.
 * Returns a new object; the original is not changed.
 */
export function markAsked(check, now) {
  return { ...check, state: 'asked', askedAt: new Date(now).toISOString() };
}

export const NOTE_MAX_LENGTH = 500;

/**
 * What a REFUSED answer returns (BUG-032). On the panel the ticket comes from
 * Forge's context, so its view may go back with the error. When the id came from
 * the screen (My confirmations), pass null: a refused caller learns nothing about
 * a ticket they picked by id.
 * @param {string} error - refusal code
 * @param {object|null} panelView - the ticket's view, or null for a screen-sent id
 */
export const refusedView = (error, panelView) => (panelView ? { ...panelView, error } : { tracked: false, error });

/**
 * An issue id sent by the "My confirmations" page (it has no issue in Forge's
 * context). SECURITY: screen input, so only Jira's numeric ids pass; the id only
 * FINDS a record, and the caller's right to answer is checked separately.
 * @returns {string|null}
 */
export const sentIssueId = (value) =>
  ['string', 'number'].includes(typeof value) && /^\d{1,18}$/.test(String(value)) ? String(value) : null;

/**
 * Check the optional note sent with an answer.
 *
 * SECURITY: a trust boundary. The note is free text from the screen, so it must
 * be a string of at most NOTE_MAX_LENGTH characters after trimming. It is only
 * ever placed in a Jira comment as a plain "text" piece, which Jira shows as
 * text and never runs as markup.
 * @returns {{ok: true, note: string|null} | {ok: false}}  null = no note
 */
export function cleanNote(note) {
  if (note === undefined || note === null) return { ok: true, note: null };
  if (typeof note !== 'string') return { ok: false };
  const trimmed = note.trim();
  if (trimmed.length > NOTE_MAX_LENGTH) return { ok: false };
  return { ok: true, note: trimmed || null };
}

/**
 * Apply someone's answer to a check.
 *
 * SECURITY: this is where "only the person who raised the ticket may answer" is
 * enforced. `accountId` must be the id Forge supplied for the caller, never a
 * value sent by the screen.
 *
 * The note is returned, NOT stored on the check: notes are posted as a normal
 * Jira comment, so they follow Jira's own permissions (SPEC section 9).
 *
 * @param {object} args
 * @param {object|null} args.check  - the stored check
 * @param {string} args.answer      - 'yes' (still fixed), 'partly', or 'no' (came back)
 * @param {*} [args.note]           - optional free text from the screen
 * @param {string} args.accountId   - who is answering, as supplied by Forge
 * @param {number} args.now         - current time in milliseconds
 * @returns {{ok: true, check: object, reopen: boolean, note: string|null} | {ok: false, reason: string}}
 *   `reason` is 'not-asked', 'not-requester', 'bad-answer' or 'bad-note'.
 */
export function applyAnswer({ check, answer, note, accountId, now }) {
  if (!check || check.state !== 'asked') return { ok: false, reason: 'not-asked' };
  if (!accountId || accountId !== check.requesterId) return { ok: false, reason: 'not-requester' };
  if (!['yes', 'partly', 'no'].includes(answer)) return { ok: false, reason: 'bad-answer' };
  const cleaned = cleanNote(note);
  if (!cleaned.ok) return { ok: false, reason: 'bad-note' };

  const answeredAt = new Date(now).toISOString();
  const done = (state, reopen, extra = {}) => ({
    ok: true,
    reopen,
    note: cleaned.note,
    check: { ...check, state, answeredAt, ...extra },
  });

  if (answer === 'yes') return done('confirmed', false);
  // "Partly": better but not fully fixed. Not a failure, so no reopen and no
  // bounce; the fixer is told in a comment (SPEC 1.3, lead decision 22 Nov).
  if (answer === 'partly') return done('partly', false);
  // "No": the fix did not hold. Count the failure; the caller reopens the ticket.
  return done('failed', true, { bounces: (check.bounces ?? 0) + 1 });
}

// --- Comments posted after an answer (ADF: Jira's document format) ---------

const text = (value) => ({ type: 'text', text: value });
const mention = (accountId) => [{ type: 'mention', attrs: { id: accountId } }, text(' ')];
const paragraph = (...content) => ({ type: 'paragraph', content });
const notePart = (note) => (note ? [paragraph(text('Their note: '), text(note))] : []);

/**
 * The comment StillFixed posts after an answer, or null when there is nothing
 * to say (a plain "yes" with no note).
 *   yes + note -> the note, as a confirmation
 *   partly     -> tells the fixer, with the note
 *   no         -> tells whoever holds it on the escalation ladder (the fixer
 *                 at level 1) that it came back and what StillFixed did
 *                 (reopened / follow-up ticket / neither), with the note
 *
 * @param {object} args
 * @param {string} args.answer
 * @param {string|null} args.note       - already cleaned by cleanNote
 * @param {string|null} args.notifyId   - who is mentioned: the fixer, or for
 *                                        "no" the ladder's holder (Tier 2)
 * @param {number} [args.level]          - escalation level after a "no"
 * @param {'reopened'|'no-transition'|'failed'} [args.reopenOutcome]
 * @param {string|null} [args.followUpKey]
 * @returns {object|null} an ADF document
 */
export function answerComment({ answer, note, notifyId, reopenOutcome, followUpKey, level = 1 }) {
  const toFixer = notifyId ? mention(notifyId) : [];
  let first;

  if (answer === 'yes') {
    if (!note) return null;
    first = paragraph(text('StillFixed: the person who raised this ticket confirmed it is still fixed.'));
  } else if (answer === 'partly') {
    first = paragraph(...toFixer, text('StillFixed: the person who raised this ticket says it is only partly fixed.'));
  } else {
    let what = 'StillFixed could not reopen it or create a follow-up ticket, so please act on it here.';
    if (reopenOutcome === 'reopened') {
      what = 'StillFixed reopened it.';
    } else if (followUpKey) {
      what = `This workflow cannot reopen it, so StillFixed created the follow-up ticket ${followUpKey}.`;
    }
    // A repeat failure starts higher up the ladder (SPEC 2.2); say so.
    if (level > 1) what += ` This fix has failed before, so it went straight to escalation level ${level}.`;
    first = paragraph(...toFixer, text(`StillFixed: the person who raised this ticket says it came back. ${what}`));
  }

  return { type: 'doc', version: 1, content: [first, ...notePart(note)] };
}

// --- Follow-up ticket when the workflow cannot reopen (SPEC 1.4) -----------

/**
 * Which issue type the follow-up ticket gets: the original one if the project
 * offers it as a standard type, otherwise the project's first standard type.
 * `types` must come from GET /rest/api/3/issuetype/project?level=0, which lists
 * only standard types, so a sub-task type (it needs a parent) is never chosen.
 * @returns {string|null} issue type id
 */
export function pickFollowUpType(types, originalTypeId) {
  const list = Array.isArray(types) ? types : [];
  const chosen = list.find((t) => String(t.id) === String(originalTypeId)) ?? list[0];
  return chosen ? String(chosen.id) : null;
}

/** Link type for the follow-up: "Relates" if the site has it, else the first one. */
export function pickLinkType(types) {
  const list = Array.isArray(types) ? types : [];
  return (list.find((t) => t.name === 'Relates') ?? list[0])?.name ?? null;
}

/**
 * The fields for creating the follow-up ticket (POST /rest/api/3/issue).
 * @param {boolean} args.withReporter - make the original requester the reporter.
 *   Jira refuses this when the reporter field is not on the create screen or the
 *   app may not set reporters, so the caller retries with false.
 */
export function followUpFields({ check, summary, note, issueTypeId, withReporter }) {
  const fields = {
    project: { id: String(check.projectId) },
    issuetype: { id: String(issueTypeId) },
    summary: `Came back: ${summary || check.issueKey}`.slice(0, 255), // Jira's summary limit
    description: {
      type: 'doc',
      version: 1,
      content: [
        paragraph(
          text(
            `The person who raised ${check.issueKey} says the fix did not hold. ` +
              'The workflow of that ticket cannot reopen it, so StillFixed created this follow-up.'
          )
        ),
        ...notePart(note),
      ],
    },
  };
  if (withReporter && check.requesterId) fields.reporter = { id: check.requesterId };
  return fields;
}

/**
 * From the moves Jira allows on a ticket, pick the one that reopens it.
 *
 * Every workflow names its steps differently ("Reopen", "Back to in progress"),
 * so we look at where each move LEADS: any status that is not in the Done
 * category counts as open. We prefer "in progress" over "to do".
 *
 * @param {Array} transitions - the `transitions` array from Jira's REST API
 * @returns {string|null} the transition id to use, or null if none reopens it
 */
export function pickReopenTransition(transitions) {
  const reopening = (transitions ?? []).filter((t) => {
    const key = t.to?.statusCategory?.key;
    return key && key !== 'done';
  });
  const best = reopening.find((t) => t.to.statusCategory.key === 'indeterminate') ?? reopening[0];
  return best?.id ?? null;
}
