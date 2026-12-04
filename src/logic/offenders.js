/**
 * offenders.js - repeat offenders and the root-cause ticket (SPEC 3.2).
 *
 * One fix that comes back is bad luck. Several fixes of the SAME KIND that keep
 * coming back point at a deeper cause nobody has fixed. This groups the team's
 * failed fixes by kind (issue type + first component) and, when a group is big
 * enough, the team page offers to raise one root-cause ticket listing them all.
 *
 * Team-level only, like the rest of the team page: groups are by kind of work,
 * never by person (SPEC 13, item 9).
 *
 * Plain JavaScript with no Forge imports, tested with `npm test`.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
export const OFFENDER_WINDOW_DAYS = 90; // only recent failures count
export const MAX_GROUPS = 5;
export const MAX_TICKETS_PER_GROUP = 20;

/** "<issueTypeId>.<componentId or none>". Safe in a storage key. */
export const groupKeyOf = (row) => `${row.issueTypeId}.${row.componentId ?? 'none'}`;
export const isGroupKey = (value) => typeof value === 'string' && /^\d{1,18}\.(\d{1,18}|none)$/.test(value);

/**
 * The repeat-offender groups among a project's team rows.
 * @param {object[]} rows - team rows (proj# values)
 * @param {object} args
 * @param {number} args.now
 * @param {number} args.threshold - settings.offenderThreshold
 * @returns {Array<{groupKey, issueTypeId, issueType, componentId, componentName, count, issueIds: string[]}>}
 */
export function repeatOffenders(rows, { now, threshold }) {
  const groups = new Map();
  for (const row of rows ?? []) {
    const closedMs = Date.parse(row?.closedAt ?? '');
    const recent = now - closedMs <= OFFENDER_WINDOW_DAYS * DAY_MS;
    // Rows without an issue type id cannot be grouped reliably (stored before Tier 2).
    if (!row?.issueTypeId || !/^\d+$/.test(String(row.issueTypeId)) || (row.bounces ?? 0) < 1 || !recent) continue;
    const key = groupKeyOf(row);
    if (!groups.has(key)) {
      groups.set(key, {
        groupKey: key,
        issueTypeId: String(row.issueTypeId),
        issueType: row.issueType ?? null,
        componentId: row.componentId ?? null,
        componentName: row.componentName ?? null,
        rows: [],
      });
    }
    groups.get(key).rows.push(row);
  }

  return [...groups.values()]
    .filter((g) => g.rows.length >= threshold)
    .sort((a, b) => b.rows.length - a.rows.length || a.groupKey.localeCompare(b.groupKey))
    .slice(0, MAX_GROUPS)
    .map(({ rows: members, ...group }) => ({
      ...group,
      count: members.length,
      workarounds: members.filter((r) => r.workaround === true).length, // marked "workaround only" (Tier 3.3)
      issueIds: members
        .sort((a, b) => String(b.closedAt).localeCompare(String(a.closedAt)))
        .slice(0, MAX_TICKETS_PER_GROUP)
        .map((r) => r.issueId),
    }));
}

const text = (value) => ({ type: 'text', text: value });
const paragraph = (...content) => ({ type: 'paragraph', content });

/** "Root cause: 4 Bug fixes in Printers did not hold" (Jira summaries max 255). */
export function rootCauseSummary(group) {
  const where = group.componentName ? ` in ${group.componentName}` : '';
  return `Root cause: ${group.count} ${group.issueType ?? 'ticket'} fixes${where} did not hold`.slice(0, 255);
}

/**
 * The fields for the root-cause ticket (POST /rest/api/3/issue).
 * @param {object} args
 * @param {Array<{key: string, summary: string}>} args.tickets - only ones the caller can see
 * @param {boolean} args.withComponent - Jira refuses components not on the create
 *   screen, so the caller retries once with false
 */
export function rootCauseFields({ projectId, issueTypeId, group, tickets, withComponent }) {
  const fields = {
    project: { id: String(projectId) },
    issuetype: { id: String(issueTypeId) },
    summary: rootCauseSummary(group),
    description: {
      type: 'doc',
      version: 1,
      content: [
        paragraph(
          text(
            `StillFixed found ${group.count} fixes of this kind that did not hold in the last ` +
              `${OFFENDER_WINDOW_DAYS} days. Fixing them one by one has not worked, so this ticket is for the cause they share.`
          )
        ),
        {
          type: 'bulletList',
          content: tickets.map((t) => ({ type: 'listItem', content: [paragraph(text(`${t.key}: ${t.summary}`))] })),
        },
      ].filter((node) => node.type !== 'bulletList' || node.content.length > 0),
    },
  };
  if (withComponent && group.componentId) fields.components = [{ id: String(group.componentId) }];
  return fields;
}
