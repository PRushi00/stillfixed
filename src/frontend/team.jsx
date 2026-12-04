/**
 * frontend/team.jsx - the StillFixed team page, a tab in the Jira project
 * (SPEC 2.8, 2.9). It shows how many fixes in this project held, came back or
 * got no answer: overall, per issue type, people versus AI agents, and per month.
 *
 * Team-level numbers only. The backend sends no names, and this page shows
 * none, so it cannot be used to rank people.
 * Which project, and whether this person may see it, come from Forge's context
 * on the backend. This page sends nothing.
 */
import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Box,
  DynamicTable,
  EmptyState,
  Heading,
  Inline,
  Link,
  Lozenge,
  SectionMessage,
  Spinner,
  Stack,
  StackBarChart,
  Text,
  xcss,
} from '@forge/react';
import { invoke } from '@forge/bridge';
import TallButton from './tallButton';

// A ticket key is one token: never break it at the hyphen in a narrow row (as on My confirmations).
const keyStyle = xcss({ minWidth: 'max-content' });

// Errors that replace the page (codes from getTeamStats).
const PAGE_ERRORS = {
  'not-allowed': {
    appearance: 'warning',
    title: 'You cannot see this project',
    text: 'The team page is shown to people who can browse this project.',
  },
  'no-project': { appearance: 'error', title: 'No project found', text: 'Open this page from a project.' },
};
const GENERIC_ERROR = {
  appearance: 'error',
  title: 'StillFixed could not load the team numbers',
  text: 'Jira or the StillFixed backend did not answer. Reload the page to try again.',
};

// heldPercent is null when nothing has finished its warranty yet.
const percent = (b) => (b.heldPercent == null ? 'None finished' : `${b.heldPercent}%`);

// "2026-11" -> "Nov 2026". The backend counts in UTC months, so format in UTC too.
const monthName = (ym) =>
  new Date(`${ym}-01T00:00:00Z`).toLocaleDateString(undefined, { month: 'short', year: 'numeric', timeZone: 'UTC' });

// Four short columns, so the table fits a 390 px phone screen without scrolling sideways.
const head = (first) => ({
  cells: [
    { key: 'group', content: first },
    { key: 'checked', content: 'Checked' },
    { key: 'held', content: 'Held' },
    { key: 'back', content: 'Came back' },
  ],
});
// rows: [{ key, label, bucket }]. maxLines={1} keeps a long issue type name from widening the table.
const table = (caption, first, rows) => (
  <DynamicTable
    caption={caption}
    head={head(first)}
    rows={rows.map(({ key, label, bucket }) => ({
      key,
      // Cell keys are column names: numeric keys collided (checked 10 and held 10%), and React then mixed cells up.
      cells: [
        { key: 'group', content: <Text maxLines={1}>{label}</Text> },
        { key: 'checked', content: String(bucket.checked) },
        { key: 'held', content: percent(bucket) },
        { key: 'back', content: String(bucket.cameBack) },
      ],
    }))}
  />
);

// Tier 3.3: fixes marked "workaround only" against the rest. "-" when too few have finished to compare.
const workaroundTable = (w) => (
  <DynamicTable
    label="Workaround marks compared"
    head={{
      cells: [
        { key: 'group', content: 'Marked as' },
        { key: 'finished', content: 'Finished' },
        { key: 'back', content: 'Came back' },
        { key: 'pct', content: '%' },
      ],
    }}
    rows={[
      ['marked', 'Marked workaround', w.marked],
      ['notMarked', 'Not marked', w.notMarked],
    ].map(([key, label, g]) => ({
      key,
      cells: [
        { key: 'group', content: label },
        { key: 'finished', content: String(g.finished) },
        { key: 'back', content: String(g.cameBack) },
        { key: 'pct', content: g.cameBackPercent == null ? '-' : `${g.cameBackPercent}%` },
      ],
    }))}
  />
);

// Tier 3.4: hours per month. 'unknown' = closed without a recorded close date (cost.js), not a month.
const costTable = (months) => (
  <DynamicTable
    label="Cost by month closed"
    head={{
      cells: [
        { key: 'month', content: 'Month' },
        { key: 'times', content: 'Came back' },
        { key: 'hours', content: 'Hours (estimate)' },
      ],
    }}
    rows={months.map((m) => ({
      key: m.month,
      cells: [
        { key: 'month', content: m.month === 'unknown' ? 'Unknown' : monthName(m.month) },
        { key: 'times', content: String(m.timesCameBack) },
        { key: 'hours', content: String(m.hoursLost) },
      ],
    }))}
  />
);

// The five outcome counts each bucket carries, in the order the chart stacks them.
const OUTCOMES = [
  ['confirmed', 'Held'],
  ['partly', 'Partly fixed'],
  ['cameBack', 'Came back'],
  ['unconfirmed', 'No answer'],
  ['open', 'Still open'],
];

// Tier 3 refusals, in plain words (codes from startTryIt and raiseRootCause).
const ACTION_ERRORS = {
  'no-project': 'Open this page from a project.',
  'not-allowed': 'You do not have permission for this in this project. Try-it needs a project admin.',
  'jira-error': 'Jira did not answer. Try again.',
  'create-failed': 'Jira refused to create the ticket. A required field on the create screen may be the cause.',
  'bad-group': 'That kind of fix was not recognised. Reload the page.',
  'no-group': 'This kind of fix is no longer over the limit. Reload the page.',
  // Double-press guard: another press (maybe someone else's) is raising it right now.
  'in-progress': 'Already being raised. Refresh in a moment.',
  failed: 'StillFixed did not answer. Try again.',
};
const keyLink = (key) => <Link href={`/browse/${key}`}>{key}</Link>;

/**
 * Try-it mode (SPEC 3.7): one button that creates a labelled sample ticket in
 * this project, closes it and starts a one-minute warranty, so anyone can walk
 * the whole loop in minutes. Only sample tickets are ever touched.
 * `onDone` reloads the numbers, which now include the sample.
 */
const TryIt = ({ onDone }) => {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);

  const start = () => {
    setBusy(true);
    invoke('startTryIt')
      .then((res) => {
        setResult(res);
        if (!res.error) onDone();
      })
      .catch(() => setResult({ error: 'failed' }))
      .finally(() => setBusy(false));
  };

  return (
    <Stack space="space.100">
      <Heading as="h2" size="small">Try it</Heading>
      <Text>
        Creates one sample ticket here (titled “StillFixed sample: …”), closes it, and starts a one-minute warranty, so
        you can walk through the whole loop in a few minutes. Real tickets are never changed.
      </Text>
      {result?.issueKey && result.closed && (
        <SectionMessage appearance="success">
          <Text>
            {/* A Forge issue panel opens only from its button, so say where it is (BUG-023). */}
            Sample ticket {keyLink(result.issueKey)} was created and closed. Open it, click the StillFixed button under
            the ticket’s title (hover over the icons to find it) to open the StillFixed panel, then press “Next step
            now” to see the question. If you are a Jira admin, the panel’s More actions (⋯) menu also offers “Show for
            all work items”.
          </Text>
        </SectionMessage>
      )}
      {result?.issueKey && !result.closed && (
        <SectionMessage appearance="warning">
          <Text>
            Sample ticket {keyLink(result.issueKey)} was created, but the workflow would not let StillFixed close it.
            Close {result.issueKey} yourself; StillFixed takes over from there.
          </Text>
        </SectionMessage>
      )}
      {result?.error && (
        <SectionMessage appearance="warning">
          <Text>{ACTION_ERRORS[result.error] ?? ACTION_ERRORS.failed}</Text>
        </SectionMessage>
      )}
      <Inline>
        <TallButton appearance="primary" onClick={start} isDisabled={busy}>
          {busy ? 'Creating the sample...' : 'Try it'}
        </TallButton>
      </Inline>
    </Stack>
  );
};

/**
 * Repeat offenders (SPEC 3.2): kinds of fix (same issue type and component)
 * that keep coming back, each with one button to raise a single root-cause
 * ticket that lists and links them. Only the group key is sent; the backend
 * works out the group again from its own records.
 */
const Offenders = ({ groups, onDone }) => {
  const [busyKey, setBusyKey] = useState(null);
  // Per group: { issueKey, linked } or { error, issueKey? }.
  const [results, setResults] = useState({});

  const raise = (groupKey) => {
    setBusyKey(groupKey);
    invoke('raiseRootCause', { groupKey })
      .then((res) => {
        setResults((prev) => ({ ...prev, [groupKey]: res }));
        if (!res.error) onDone();
      })
      .catch(() => setResults((prev) => ({ ...prev, [groupKey]: { error: 'failed' } })))
      .finally(() => setBusyKey(null));
  };

  return (
    <Stack space="space.200">
      <Heading as="h2" size="small">Kinds of fix that keep coming back</Heading>
      {groups.length === 0 && (
        <Text>
          None right now. A kind of fix (same issue type and component) is listed here when several of its fixes came
          back in the last 90 days; the number is set in project settings.
        </Text>
      )}
      {groups.map((g) => {
        const res = results[g.groupKey];
        // A key from a successful raise, or the existing one when someone raised it first.
        const rootKey = g.rootCauseKey ?? res?.issueKey;
        const hidden = g.count - (g.tickets ?? []).length;
        return (
          <Stack key={g.groupKey} space="space.100">
            <Text weight="semibold">
              {`${g.issueType}, ${g.componentName ?? 'no component'}: ${g.count} fixes came back`}
            </Text>
            {g.workarounds > 0 && (
              <Text size="small">
                {g.workarounds === 1 ? '1 marked as a workaround' : `${g.workarounds} marked as workarounds`}
              </Text>
            )}
            {(g.tickets ?? []).map((t) => (
              <Inline key={t.issueKey} space="space.100" alignBlock="center">
                <Box xcss={keyStyle}>{keyLink(t.issueKey)}</Box>
                <Text maxLines={1}>{t.summary}</Text>
              </Inline>
            ))}
            {hidden > 0 && <Text size="small">{`and ${hidden} you cannot see`}</Text>}
            {res?.error && res.error !== 'already-raised' && (
              <SectionMessage appearance="warning">
                <Text>{ACTION_ERRORS[res.error] ?? ACTION_ERRORS.failed}</Text>
              </SectionMessage>
            )}
            {res?.linked != null && (
              <SectionMessage appearance="success">
                <Text>
                  Root-cause ticket {keyLink(res.issueKey)} raised and linked to {String(res.linked)} tickets.
                </Text>
              </SectionMessage>
            )}
            {rootKey ? (
              <Text>Root-cause ticket {keyLink(rootKey)}</Text>
            ) : (
              <Inline>
                <TallButton onClick={() => raise(g.groupKey)} isDisabled={busyKey !== null}>
                  Raise one root-cause ticket
                </TallButton>
              </Inline>
            )}
          </Stack>
        );
      })}
    </Stack>
  );
};

const App = () => {
  // null = loading; then the stats, or { error }.
  const [stats, setStats] = useState(null);

  const load = () =>
    invoke('getTeamStats')
      .then(setStats)
      .catch(() => setStats({ error: 'failed' }));

  useEffect(() => {
    load();
  }, []);

  if (!stats) return <Spinner label="Loading team numbers" />;

  if (stats.error) {
    const err = PAGE_ERRORS[stats.error] ?? GENERIC_ERROR;
    return (
      <SectionMessage appearance={err.appearance} title={err.title}>
        <Text>{err.text}</Text>
      </SectionMessage>
    );
  }

  const o = stats.overall;
  // An empty project still offers Try-it: that is how a new site sees StillFixed work.
  if (!o || o.checked === 0) {
    return (
      <Stack space="space.300">
        <EmptyState
          header="No checked fixes yet"
          description="Numbers appear here once tickets in this project have been closed and StillFixed has followed them up."
        />
        <TryIt onDone={load} />
      </Stack>
    );
  }

  const kinds = stats.byFixerKind ?? {};
  const months = stats.byMonth ?? [];
  // Long form for the chart: one row per month and outcome. Zero rows are left out.
  const chartData = months.flatMap((m) =>
    OUTCOMES.filter(([field]) => m[field] > 0).map(([field, label]) => ({
      month: monthName(m.month),
      count: m[field],
      outcome: label,
    }))
  );

  return (
    <Stack space="space.300">
      <Text>Team totals for this project only. StillFixed does not rank or name people here.</Text>

      {stats.truncated && (
        <SectionMessage appearance="information">
          <Text>This project has more than 1,000 followed-up tickets. The numbers cover the first 1,000.</Text>
        </SectionMessage>
      )}

      <Stack space="space.100">
        <Heading as="h2" size="medium">
          {o.heldPercent == null ? 'No fix has finished its warranty yet' : `${o.heldPercent}% of finished fixes held`}
        </Heading>
        <Text>
          {`${o.checked} checked: ${o.confirmed} held, ${o.partly} partly fixed, ${o.cameBack} came back at least once, ` +
            `${o.unconfirmed} got no answer, ${o.open} still open.`}
        </Text>
        {stats.samples > 0 && (
          <Text size="small">
            {stats.samples === 1
              ? 'Includes 1 sample ticket from Try-it.'
              : `Includes ${stats.samples} sample tickets from Try-it.`}
          </Text>
        )}
        <Inline space="space.100" alignBlock="center" shouldWrap>
          {stats.stuck > 0 ? (
            <Lozenge appearance="removed" isBold>{`${stats.stuck} stuck now`}</Lozenge>
          ) : (
            <Lozenge appearance="success">None stuck</Lozenge>
          )}
          <Text size="small">Stuck = came back, reached the top level, and still no update.</Text>
        </Inline>
        {/* Which tickets are stuck (BUG-010): oldest first, at most 20, only ones this viewer can see. */}
        {(stats.stuckTickets ?? []).map((t) => (
          <Inline key={t.issueKey} space="space.100" alignBlock="center">
            <Box xcss={keyStyle}>
              <Link href={`/browse/${t.issueKey}`}>{t.issueKey}</Link>
            </Box>
            <Text maxLines={1}>{t.summary}</Text>
          </Inline>
        ))}
      </Stack>

      {stats.workarounds && (
        <Stack space="space.100">
          <Heading as="h2" size="small">Workarounds</Heading>
          <Text>{stats.workarounds.sentence}</Text>
          {workaroundTable(stats.workarounds)}
        </Stack>
      )}

      {stats.cost && (
        <Stack space="space.100">
          <Heading as="h2" size="small">Cost of repeats (estimate)</Heading>
          {stats.cost.off ? (
            <Text>Switched off in project settings.</Text>
          ) : (
            <Stack space="space.100">
              <Text>{stats.cost.formula}</Text>
              {stats.cost.samplesIncluded > 0 && (
                <Text size="small">
                  {stats.cost.samplesIncluded === 1
                    ? 'Includes 1 sample ticket from Try-it.'
                    : `Includes ${stats.cost.samplesIncluded} sample tickets from Try-it.`}
                </Text>
              )}
              {stats.cost.byMonth?.length > 0 && costTable(stats.cost.byMonth)}
              <Text size="small">{stats.cost.periodMeans}</Text>
            </Stack>
          )}
        </Stack>
      )}

      <Offenders groups={stats.offenders ?? []} onDone={load} />

      {/* Each table's caption is its visible title and its name for screen readers, so no separate heading. */}
      {table(
        'By issue type',
        'Issue type',
        (stats.byIssueType ?? []).map((t) => ({ key: t.issueTypeId, label: t.name, bucket: t }))
      )}

      <Stack space="space.100">
        {table(
          'People and AI agents',
          'Fixed by',
          [
            ['person', 'People'],
            ['agent', 'AI agents'],
            ['unknown', 'Unknown'],
          ]
            .filter(([k]) => kinds[k]?.checked > 0)
            .map(([k, label]) => ({ key: k, label, bucket: kinds[k] }))
        )}
        <Text size="small">
          {'AI agents are the accounts listed in project settings, or app accounts in Jira.' +
            (kinds.unknown?.checked > 0
              ? ' Unknown = closed with nobody assigned, or before StillFixed recorded who fixed it.'
              : '')}
        </Text>
      </Stack>

      {months.length > 0 && (
        <Stack space="space.100">
          <StackBarChart
            data={chartData}
            xAccessor="month"
            yAccessor="count"
            colorAccessor="outcome"
            height={280}
            title="Outcomes by month closed"
          />
          {table(
            'By month closed',
            'Month',
            months.map((m) => ({ key: m.month, label: monthName(m.month), bucket: m }))
          )}
        </Stack>
      )}

      <TryIt onDone={load} />
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
