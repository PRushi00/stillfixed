/**
 * tryit.js - Try-it mode (SPEC 3.7): let a judge on a fresh site walk the whole
 * loop in minutes instead of days.
 *
 * Try-it only ever touches SAMPLE tickets: ones it created itself, titled
 * "StillFixed sample: ..." and labelled stillfixed-sample. A sample ticket uses
 * 1-minute timers, and its panel offers "Next step now", which does the step the
 * clock would do next without waiting for it.
 *
 * Plain JavaScript with no Forge imports, tested with `npm test`. The Jira calls
 * (create, assign, close) are in src/jira.js; the resolvers in src/resolvers.
 */
import { withDefaults } from './settings.js';

export const SAMPLE_LABEL = 'stillfixed-sample';
export const SAMPLE_SUMMARY = 'StillFixed sample: Wi-Fi drops every afternoon';
// Every timer of a sample ticket, in minutes. The clock still runs only every 5 minutes;
// "Next step now" is the fast path.
export const SAMPLE_MINUTES = 1;

const text = (value) => ({ type: 'text', text: value });
const paragraph = (value) => ({ type: 'paragraph', content: [text(value)] });

/**
 * The fields for creating a sample ticket (POST /rest/api/3/issue).
 * @param {boolean} args.withLabel - Jira refuses labels when the field is not on
 *   the create screen, so the caller retries once with false.
 */
export function sampleIssueFields({ projectId, issueTypeId, withLabel, summary = SAMPLE_SUMMARY }) {
  const fields = {
    project: { id: String(projectId) },
    issuetype: { id: String(issueTypeId) },
    summary,
    description: {
      type: 'doc',
      version: 1,
      content: [
        paragraph('SAMPLE DATA. Created by StillFixed Try-it mode to show how the app works. Safe to delete.'),
        // Not "is the fixer": a site's automation may reassign it after close (BUG-016).
        paragraph(
          'The person who pressed "Try it" raised this ticket, and StillFixed assigned it to them. ' +
            'If a rule on this site reassigns it, StillFixed treats the new assignee as the fixer.'
        ),
        // A Forge issue panel opens only from its button (BUG-023); Jira admins also get this menu option.
        paragraph(
          "To see StillFixed on this ticket, click the StillFixed button under the ticket's title (hover over the " +
            `icons to find it). If you are a Jira admin, the panel's More actions (⋯) menu also offers "Show for all work items".`
        ),
      ],
    },
  };
  if (withLabel) fields.labels = [SAMPLE_LABEL];
  return fields;
}

/**
 * The settings a sample ticket runs with: the project's own, but with 1-minute
 * timers, no skip rules, and switched on (Try-it must work even in a project
 * where StillFixed is off; it only ever touches its own sample tickets).
 */
export function sampleSettings(settings) {
  return {
    ...withDefaults(settings),
    enabled: true,
    testingWaitMinutes: SAMPLE_MINUTES,
    skipIssueTypeIds: [],
    skipResolutions: [],
  };
}

/**
 * The step "Next step now" does for a sample check, whatever its timers say.
 * Mirrors the clock (decideScheduled) without the "is it due yet?" test.
 * @returns {'ask'|'remind'|'unconfirm'|'escalate'|'none'}
 */
export function tryItAction(check) {
  if (check?.state === 'waiting') return 'ask';
  if (check?.state === 'asked') return check.remindedAt ? 'unconfirm' : 'remind';
  if (check?.state === 'failed' && check.escalateAt) return 'escalate';
  return 'none'; // finished, or waiting for an answer is the only way on
}

/**
 * From the moves Jira allows on a ticket, pick one that CLOSES it (leads to a
 * status in the Done category). The opposite of pickReopenTransition.
 * @returns {string|null} transition id
 */
export function pickCloseTransition(transitions) {
  return (transitions ?? []).find((t) => t.to?.statusCategory?.key === 'done')?.id ?? null;
}
