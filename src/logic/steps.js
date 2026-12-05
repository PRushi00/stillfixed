/**
 * steps.js - what Try-it's "Next step now" just did, in plain words (BUG-034).
 * `step` from the tryItNext resolver is runAction's `logged` value (src/scheduler.js):
 * ask / remind / unconfirm, or for a fix that came back the ladder's real decision
 * (decideEscalation's kinds, plus 'no-jira' when Jira did not answer).
 * No imports: the panel (src/frontend/index.jsx) imports this file too.
 */
export const STEP_DONE = {
  ask: 'Done: the question was asked in a comment.',
  remind: 'Done: the one reminder was sent.',
  unconfirm: 'Done: no answer, so it is now marked unconfirmed.',
  escalate: 'Done: no update on the ticket, so it moved up one level.',
  stuck: 'Done: no update at the top level, so StillFixed stopped moving it up and marked it stuck.',
  active: 'Done: someone updated the ticket, so the timer restarted from that update instead of moving it up.',
  ended: 'Done: the follow-up ticket is done, so the escalation ended.',
  gone: 'Done: Jira says the ticket being watched no longer exists, so the escalation ended.', // BUG-037
};

/** @returns {{appearance: 'success'|'warning', text: string}} */
export function stepDone(step) {
  if (step === 'no-jira') return { appearance: 'warning', text: 'Jira did not answer, so nothing changed. Press “Next step now” again.' };
  return { appearance: 'success', text: STEP_DONE[step] ?? 'Done.' };
}
