/**
 * stats.js - the numbers on the team page (SPEC features 2.8 and 2.9).
 *
 * Input: one small row per ticket (the value of its proj# key, see teamRow in
 * schedule.js). Output: how many fixes held, came back, or got no answer -
 * overall, by issue type, by who closed it (person or AI agent), and by month.
 *
 * Team-level numbers only. Ranking individual people by failed fixes was
 * rejected on purpose (SPEC 13, item 9): it would stop honest answers.
 *
 * Plain JavaScript with no Forge imports, tested with `npm test`.
 */

/**
 * One ticket's outcome. A fix that ever came back counts as "came back", even
 * if a later fix held: the point is how often the first close was wrong.
 * @returns {'confirmed'|'partly'|'cameBack'|'unconfirmed'|'open'|null} null = not counted (skipped)
 */
export function outcomeOf(row) {
  if (!row || row.state === 'skipped') return null;
  if ((row.bounces ?? 0) > 0 || row.state === 'failed') return 'cameBack';
  if (['confirmed', 'partly', 'unconfirmed'].includes(row.state)) return row.state;
  if (['waiting', 'asked'].includes(row.state)) return 'open';
  return null;
}

const emptyBucket = () => ({ checked: 0, confirmed: 0, partly: 0, cameBack: 0, unconfirmed: 0, open: 0 });

// "Held" = confirmed, out of the checks that have finished (open ones have no result yet).
const withPercent = (b) => {
  const finished = b.checked - b.open;
  return { ...b, heldPercent: finished > 0 ? Math.round((100 * b.confirmed) / finished) : null };
};

/**
 * @param {object[]} rows - team rows for one project
 * @param {boolean} [truncated] - true when there were more rows than were read
 * @returns {object} the getTeamStats answer (see the API contract)
 */
export function teamStats(rows, truncated = false) {
  const overall = emptyBucket();
  const byType = new Map(); // issueTypeId -> { name, bucket }
  const byKind = { person: emptyBucket(), agent: emptyBucket(), unknown: emptyBucket() };
  const byMonth = new Map(); // "2026-11" -> bucket
  const stuckRows = []; // which tickets, so the team page can link them (BUG-010)
  let samples = 0; // Try-it sample tickets among the counted ones (Tier 3.7)
  // Rows saved before issueTypeId was stored have only the type's name: count them with the
  // id that has the same name, so one type never shows as two rows (BUG-008).
  const idByName = new Map(rows.filter((r) => r?.issueTypeId && r.issueType).map((r) => [r.issueType, r.issueTypeId]));

  for (const row of rows) {
    const outcome = outcomeOf(row);
    if (!outcome) continue;
    const count = (bucket) => {
      bucket.checked += 1;
      bucket[outcome] += 1;
    };

    count(overall);

    const typeId =
      row.issueTypeId ?? idByName.get(row.issueType) ?? (row.issueType ? `name:${row.issueType}` : 'none');
    if (!byType.has(typeId)) byType.set(typeId, { name: row.issueType ?? 'Unknown type', bucket: emptyBucket() });
    count(byType.get(typeId).bucket);

    count(byKind[row.fixerKind] ?? byKind.unknown);

    const month = typeof row.closedAt === 'string' ? row.closedAt.slice(0, 7) : 'unknown';
    if (!byMonth.has(month)) byMonth.set(month, emptyBucket());
    count(byMonth.get(month));

    if (row.stuck) stuckRows.push(row);
    if (row.sample) samples += 1;
  }

  return {
    overall: withPercent(overall),
    byIssueType: [...byType.entries()]
      .map(([issueTypeId, { name, bucket }]) => ({ issueTypeId, name, ...withPercent(bucket) }))
      .sort((a, b) => b.checked - a.checked),
    byFixerKind: {
      person: withPercent(byKind.person),
      agent: withPercent(byKind.agent),
      unknown: withPercent(byKind.unknown),
    },
    byMonth: [...byMonth.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([month, b]) => ({ month, ...withPercent(b) })),
    stuck: stuckRows.length,
    stuckIssueIds: stuckRows
      .sort((a, b) => String(a.closedAt ?? '').localeCompare(String(b.closedAt ?? '')))
      .map((r) => r.issueId),
    samples,
    truncated,
  };
}
