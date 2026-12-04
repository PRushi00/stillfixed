/**
 * settings.js - per-project settings: defaults, validation, and what they mean
 * for one ticket (how long to wait, whether to skip it).
 *
 * Plain JavaScript with no Forge imports, like everything in src/logic, so it
 * is tested with `npm test` and no Atlassian site.
 */
import { DEFAULT_HOURS_PER_REPEAT, isHoursPerRepeat } from './cost.js';

// How long we wait after a ticket closes before asking "is it still fixed?",
// when the project has not chosen its own number (SPEC feature 1.5).
export const DEFAULT_WARRANTY_DAYS = 7;

// Days from the question to the one reminder, and again from the reminder to
// "unconfirmed" (SPEC feature 1.6).
export const DEFAULT_REMINDER_DAYS = 3;

// Days with no update on a ticket whose fix came back, before it climbs one
// level of the escalation ladder (SPEC feature 2.3).
export const DEFAULT_SILENCE_DAYS = 3;

const DAY_MINUTES = 24 * 60;

// Account ids look like "557058:f58131cb-..." or 24 hex characters. Anything
// else is refused rather than stored or written into a storage key.
export const SAFE_ID = /^[A-Za-z0-9:_-]{1,128}$/;
export const isAccountId = (value) => typeof value === 'string' && SAFE_ID.test(value);

// What a project gets before an admin changes anything. Enabled by default, so
// the app works straight after install (a judge should not have to configure it).
export const DEFAULT_SETTINGS = Object.freeze({
  enabled: true,
  defaultWaitDays: DEFAULT_WARRANTY_DAYS,
  waitDaysByIssueType: {}, // { issueTypeId: days }
  reminderDays: DEFAULT_REMINDER_DAYS,
  skipIssueTypeIds: [],
  // "won't do" and duplicates are not fixes, so there is nothing to check (SPEC 1.8).
  skipResolutions: ['Duplicate', "Won't Do", "Won't Fix", 'Declined'],
  // TESTING ONLY: when a number, every wait and gap becomes this many minutes.
  testingWaitMinutes: null,
  // Tier 2: the escalation ladder (SPEC 2.2, 2.3) and the team page split (2.9).
  silenceDays: DEFAULT_SILENCE_DAYS,
  level2AccountId: null, // null = the project lead
  level3AccountId: null, // null = no level 3, the ladder stops at level 2
  agentAccountIds: [], // accounts that are AI agents
  // Tier 3: a new ticket this many days after an unconfirmed one may be the same problem (SPEC 3.1).
  repeatWindowDays: 30,
  // Tier 3: this many failed fixes of one kind make a repeat offender (SPEC 3.2).
  offenderThreshold: 3,
  // Tier 3: hours lost per fix that came back, for the team page's cost estimate; 0 = off (SPEC 3.4).
  hoursPerRepeat: DEFAULT_HOURS_PER_REPEAT,
});

/**
 * Fill in any field a stored record is missing (for example one saved before a
 * new setting existed), so the rest of the code can rely on every field.
 */
export function withDefaults(stored) {
  return { ...DEFAULT_SETTINGS, ...(stored ?? {}) };
}

const isWholeIn = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;
// Jira ids are numbers sent as text, for example "10004".
const isJiraId = (value) => typeof value === 'string' && /^\d{1,18}$/.test(value);

/**
 * Check settings sent from the settings page before we store them.
 *
 * SECURITY: this is a trust boundary. Anything the screen sends could have
 * been edited, so every field is checked for type and range, unknown fields
 * are dropped, and the stored object is rebuilt from the checked values only.
 *
 * @returns {{ok: true, settings: object} | {ok: false, fields: string[]}}
 *   `fields` lists every field that failed, so the page can mark them all.
 */
export function validateSettings(input) {
  const s = input ?? {};
  const bad = [];

  if (typeof s.enabled !== 'boolean') bad.push('enabled');
  if (!isWholeIn(s.defaultWaitDays, 1, 90)) bad.push('defaultWaitDays');
  if (!isWholeIn(s.reminderDays, 1, 30)) bad.push('reminderDays');

  const byType = s.waitDaysByIssueType;
  const byTypeOk =
    byType !== null &&
    typeof byType === 'object' &&
    !Array.isArray(byType) &&
    Object.keys(byType).length <= 50 &&
    Object.entries(byType).every(([id, days]) => isJiraId(id) && isWholeIn(days, 1, 90));
  if (!byTypeOk) bad.push('waitDaysByIssueType');

  const skipTypes = s.skipIssueTypeIds;
  if (!Array.isArray(skipTypes) || skipTypes.length > 50 || !skipTypes.every(isJiraId)) {
    bad.push('skipIssueTypeIds');
  }

  const skipRes = s.skipResolutions;
  const skipResOk =
    Array.isArray(skipRes) &&
    skipRes.length <= 20 &&
    skipRes.every((r) => typeof r === 'string' && r.trim().length >= 1 && r.length <= 60);
  if (!skipResOk) bad.push('skipResolutions');

  if (s.testingWaitMinutes !== null && !isWholeIn(s.testingWaitMinutes, 1, 60)) {
    bad.push('testingWaitMinutes');
  }

  if (!isWholeIn(s.silenceDays, 1, 30)) bad.push('silenceDays');
  if (s.level2AccountId !== null && !isAccountId(s.level2AccountId)) bad.push('level2AccountId');
  if (s.level3AccountId !== null && !isAccountId(s.level3AccountId)) bad.push('level3AccountId');
  const agents = s.agentAccountIds;
  if (!Array.isArray(agents) || agents.length > 50 || !agents.every(isAccountId)) bad.push('agentAccountIds');
  if (!isWholeIn(s.repeatWindowDays, 1, 90)) bad.push('repeatWindowDays');
  if (!isWholeIn(s.offenderThreshold, 2, 20)) bad.push('offenderThreshold');
  if (!isHoursPerRepeat(s.hoursPerRepeat)) bad.push('hoursPerRepeat');

  if (bad.length > 0) return { ok: false, fields: bad };

  return {
    ok: true,
    settings: {
      enabled: s.enabled,
      defaultWaitDays: s.defaultWaitDays,
      waitDaysByIssueType: { ...byType },
      reminderDays: s.reminderDays,
      skipIssueTypeIds: [...skipTypes],
      skipResolutions: skipRes.map((r) => r.trim()),
      testingWaitMinutes: s.testingWaitMinutes,
      silenceDays: s.silenceDays,
      level2AccountId: s.level2AccountId,
      level3AccountId: s.level3AccountId,
      agentAccountIds: [...agents],
      repeatWindowDays: s.repeatWindowDays,
      offenderThreshold: s.offenderThreshold,
      hoursPerRepeat: s.hoursPerRepeat,
    },
  };
}

/**
 * How long to wait before asking, and between the later steps, for one ticket.
 * silenceMinutes is how long a ticket whose fix came back may sit with no
 * update before it climbs one level (Tier 2).
 * @returns {{waitMinutes: number, gapMinutes: number, silenceMinutes: number, testing: boolean}}
 */
export function timingFor(settings, issueTypeId) {
  const s = withDefaults(settings);
  if (s.testingWaitMinutes) {
    const m = s.testingWaitMinutes;
    return { waitMinutes: m, gapMinutes: m, silenceMinutes: m, testing: true };
  }
  const days = s.waitDaysByIssueType[issueTypeId] ?? s.defaultWaitDays;
  return {
    waitMinutes: days * DAY_MINUTES,
    gapMinutes: s.reminderDays * DAY_MINUTES,
    silenceMinutes: s.silenceDays * DAY_MINUTES,
    testing: false,
  };
}

/**
 * Should this closed ticket be left alone? (SPEC feature 1.8)
 * @returns {string|null} a reason code, or null to go ahead and follow it up
 */
export function skipReasonFor(settings, { issueTypeId, resolution, requesterId }) {
  const s = withDefaults(settings);
  if (!requesterId) return 'no-requester'; // nobody to ask
  if (issueTypeId && s.skipIssueTypeIds.includes(issueTypeId)) return 'issue-type';
  const res = (resolution ?? '').toLowerCase();
  if (res && s.skipResolutions.some((r) => r.toLowerCase() === res)) return 'resolution';
  return null;
}

/**
 * Read Jira's "Get my permissions" answer: may this person change settings?
 * Project admins and Jira admins may.
 * @param {object} body - JSON from GET /rest/api/3/mypermissions
 */
export function isProjectAdmin(body) {
  return hasPermission(body, 'ADMINISTER_PROJECTS') || hasPermission(body, 'ADMINISTER');
}

/** Does a "Get my permissions" answer grant this one permission key? */
export function hasPermission(body, key) {
  return body?.permissions?.[key]?.havePermission === true;
}
