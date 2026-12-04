/**
 * cost.js - "cost of repeats" on the team page (SPEC 3.4, PLAN week 4 item 6).
 *
 * The simplest honest version: a project admin sets ONE estimate, "hours lost
 * per fix that came back" (default 2). The team page multiplies it by how many
 * times a fix came back, and shows the formula, so nobody mistakes the result
 * for a measurement. Hours only: no money (we would have to guess a currency
 * and a rate) and nothing per person (SPEC 13, item 9).
 *
 * Plain JavaScript with no Forge imports, tested with `npm test`.
 */
import { outcomeOf } from './stats.js';

export const DEFAULT_HOURS_PER_REPEAT = 2;
export const MAX_HOURS_PER_REPEAT = 40; // one working week

/** Settings check: a whole number of hours, 0 to 40. 0 switches the estimate off. */
export const isHoursPerRepeat = (value) =>
  Number.isInteger(value) && value >= 0 && value <= MAX_HOURS_PER_REPEAT;

// How many times this ticket's fix came back. `bounces` counts every "No" and
// every confirmed hidden repeat; a failed row always counts at least once.
const timesOf = (row) => Math.max(row.bounces ?? 0, row.state === 'failed' ? 1 : 0);

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/**
 * @param {object[]} rows - team rows (proj# values) of one project
 * @param {number} hoursPerRepeat - settings.hoursPerRepeat (validated, 0-40)
 * @returns {object} see "Tier 3 items 5-6" in the API contract
 */
export function costOfRepeats(rows, hoursPerRepeat) {
  if (!isHoursPerRepeat(hoursPerRepeat) || hoursPerRepeat === 0) return { off: true, hoursPerRepeat: 0 };

  let timesCameBack = 0;
  let tickets = 0;
  let samplesIncluded = 0;
  const byMonth = new Map();
  for (const row of rows ?? []) {
    // Same tickets as the rest of the team page: skipped ones are left out.
    if (!outcomeOf(row)) continue;
    const times = timesOf(row);
    if (times === 0) continue;
    timesCameBack += times;
    tickets += 1;
    if (row.sample) samplesIncluded += 1;
    const month = typeof row.closedAt === 'string' ? row.closedAt.slice(0, 7) : 'unknown';
    byMonth.set(month, (byMonth.get(month) ?? 0) + times);
  }

  const hoursLost = timesCameBack * hoursPerRepeat;
  return {
    off: false,
    hoursPerRepeat,
    timesCameBack,
    tickets,
    hoursLost,
    byMonth: [...byMonth.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([month, times]) => ({ month, timesCameBack: times, hoursLost: times * hoursPerRepeat })),
    samplesIncluded,
    formula:
      `${plural(timesCameBack, 'time', 'times')} a fix came back (on ${plural(tickets, 'ticket', 'tickets')}) ` +
      `× ${plural(hoursPerRepeat, 'hour', 'hours')} each (your estimate) = ${plural(hoursLost, 'hour', 'hours')}`,
    // Same known limit as the month rows on the team page and the Rovo agent's window.
    periodMeans: 'Months are by each ticket\'s LAST close. A fix closed earlier that came back recently counts in its last close\'s month.',
  };
}
