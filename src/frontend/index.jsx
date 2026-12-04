/**
 * frontend/index.jsx - the StillFixed panel shown on a Jira ticket.
 *
 * This is UI Kit: we describe the screen with components from @forge/react and
 * Atlassian draws them. Plain HTML tags such as <div> are not allowed here.
 *
 * The panel is the "warranty badge" (SPEC 1.10): one coloured lozenge for the
 * state of the check, then one or two plain sentences saying what it means.
 * Colours follow DESIGN.md: blue = still running, green = held, red = came
 * back, grey = finished without an answer or not checked.
 */
import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  HelperMessage,
  Inline,
  Label,
  Link,
  Lozenge,
  SectionMessage,
  Spinner,
  Stack,
  Text,
  TextArea,
  Toggle,
  User,
  UserPicker,
} from '@forge/react';
import { invoke } from '@forge/bridge';
import TallButton from './tallButton';

// "29 Nov 2026" in the viewer's own language and time zone. Testing mode waits
// minutes, not days, so it also shows the time.
const formatDate = (iso, withTime = false) =>
  new Date(iso).toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    ...(withTime ? { hour: 'numeric', minute: '2-digit' } : {}),
  });

// When the next timed step happens, in words. StillFixed's clock runs every 5 minutes,
// so a sample's 1-minute timer, or any time already passed, waits for its next run:
// a precise time would read as a deadline still ahead when it has passed (BUG-021).
const nextStepWhen = (at, check) => {
  if (check.sample) return 'when StillFixed’s clock next runs (within about 5 minutes), or at once with “Next step now”';
  if (!(Date.parse(at) > Date.now())) return 'when StillFixed’s clock next runs (every 5 minutes)';
  return `on ${formatDate(at, check.testing)}`;
};

// Why a ticket was not followed up, in plain words (skipReason codes come from the backend).
const SKIP_REASONS = {
  resolution: 'It was closed with a resolution this project skips, such as Duplicate or Won’t Do, so there is no fix to check.',
  'issue-type': 'This project does not check this type of ticket.',
  'no-requester': 'Nobody is named as the person who raised it, so there is no one to ask.',
  reopened: 'The ticket was open again when the question was due, so there was nothing to confirm.',
  'project-off': 'StillFixed is turned off for this project.',
};

// What to say when the backend refuses an answer (error codes from the `answer` resolver).
const ANSWER_ERRORS = {
  'not-requester': 'Only the person who raised this ticket can answer.',
  'not-asked': 'This question is no longer open, so the answer was not recorded.',
  'bad-note': 'The note must be text of at most 500 characters.',
  'bad-answer': 'That answer was not recognised. Reload the page and try again.',
  // From `reroute` (Tier 2).
  'not-failed': 'This fix is no longer marked as came back, so there is nothing to re-route.',
  'not-running': 'There is no escalation on this fix, so there is nothing to re-route.',
  'not-allowed': 'Only administrators of this project can re-route.',
  'bad-account': 'That person could not be used. Pick someone from the list.',
  'jira-error': 'Jira did not answer. Try again.',
};

// Plain words for the escalation and history codes from the backend.
const ENDED = {
  'follow-up-done': 'Escalation ended: the follow-up ticket is done.',
  'project-off': 'Escalation ended: StillFixed was switched off for this project.',
  'outside-warranty': 'No escalation: the same problem came back after the warranty had ended.',
};
// The same, short, for history rows.
const ENDED_HISTORY = {
  'follow-up-done': 'Escalation ended: follow-up ticket done',
  'project-off': 'Escalation ended: project switched off',
  'outside-warranty': 'No escalation: came back after the warranty had ended',
};

// Tier 3, Try-it mode: what "Next step now" just did (`step` from tryItNext), and its refusals.
const STEP_DONE = {
  ask: 'Done: the question was asked in a comment.',
  remind: 'Done: the one reminder was sent.',
  unconfirm: 'Done: no answer, so it is now marked unconfirmed.',
  escalate: 'Done: the silence check ran as if the waiting time had passed.',
};
const TRY_ERRORS = {
  'not-sample': 'This is not a Try-it sample ticket, so StillFixed will not hurry it.',
  'nothing-to-do': 'Nothing to hurry: this sample is finished, or the next step is an answer.',
  'not-open': 'This sample has already come back or been confirmed. Start a new Try-it from the team page.',
  'create-failed': 'Jira refused to create the ticket. A required field on the create screen may be the cause.',
};
// Tier 3, hidden-repeat question: refusals from answerRepeat.
const REPEAT_ERRORS = {
  'no-repeat': 'StillFixed has no question about a repeat on this ticket.',
  'not-open': 'This question was already answered.',
  'bad-answer': 'That answer was not recognised. Reload the page and try again.',
  'not-allowed': 'Only the person who raised this ticket, or someone who can edit it, can answer.',
  'jira-error': 'Jira did not answer. Try again.',
};
// Tier 3.3, "Workaround only" toggle: refusals from markWorkaround (its own words, not re-route's).
const WORKAROUND_ERRORS = {
  'not-open': 'Locked: the person who raised it has already answered.',
  'not-allowed': 'Only the person who fixed this ticket, or a project admin, can mark it as a workaround.',
  'bad-value': 'That choice was not recognised. Reload the page and try again.',
  'not-tracked': 'No fix is being tracked on this ticket, so there is nothing to mark.',
};
// The states in which a sample can be raised "again" (contract: tryItRepeat).
const REPEATABLE = ['waiting', 'asked', 'unconfirmed', 'partly'];
const STATE_WORDS = {
  waiting: 'under warranty',
  asked: 'question open',
  confirmed: 'confirmed fixed',
  partly: 'partly fixed',
  failed: 'came back',
  unconfirmed: 'unconfirmed',
  skipped: 'not checked',
};
const ANSWER_WORDS = { yes: 'still fixed', partly: 'partly fixed', no: 'came back' };

// One history record -> a short sentence (event kinds: Data model, Tier 2 additions).
const describeEvent = ({ kind, detail = {} }) => {
  switch (kind) {
    case 'warranty-started':
      return `Warranty started; question due ${formatDate(detail.dueAt)}`;
    case 'skipped':
      return 'Not checked (skip rule)';
    case 'asked':
      return 'Question asked';
    case 'ask-undone':
      return 'Question could not be posted; will try again';
    case 'reminded':
      return 'Reminder sent';
    case 'reminder-undone':
      return 'Reminder could not be posted; will try again';
    case 'answered':
      return `Answered: ${ANSWER_WORDS[detail.answer] ?? detail.answer}`;
    case 'reopened':
      if (detail.reopened) return 'Ticket reopened';
      return detail.followUpKey ? `Follow-up ticket ${detail.followUpKey} created` : 'Could not reopen the ticket';
    case 'escalated':
      // fromLevel is null on the first step after a "No" (history.js); stored records stay as written (hash chain).
      return detail.fromLevel == null
        ? `Sent to level ${detail.toLevel}`
        : `Moved up from level ${detail.fromLevel} to ${detail.toLevel}`;
    case 'rerouted':
      return 'Re-routed';
    case 'stuck':
      return `Stuck at level ${detail.level}`;
    case 'escalation-ended':
      // Every reason in its own words (BUG-022: 'outside-warranty' read as "project switched off").
      return ENDED_HISTORY[detail.reason] ?? 'Escalation ended';
    case 'unconfirmed':
      return 'Marked unconfirmed (no answer)';
    case 'repeat-linked':
      return `Came back as ${detail.issueKey} (same problem${detail.inWarranty ? ', under warranty' : ''})`;
    case 'workaround':
      return detail.workaround
        ? 'Marked as a workaround only, so the question comes sooner'
        : 'Workaround mark removed';
    case 'state':
      return `Changed from ${STATE_WORDS[detail.from] ?? detail.from} to ${STATE_WORDS[detail.to] ?? detail.to}`;
    default:
      return kind;
  }
};

/**
 * The ticket's history (SPEC 2.7): an integrity badge, then a list that is
 * folded away until asked for, so the panel stays short. UI Kit has no
 * expand/collapse component, so a button toggles it.
 * `refreshKey` changes after every action on the panel, which reloads the list.
 */
const History = ({ refreshKey }) => {
  const [history, setHistory] = useState(null); // null = loading, false = failed
  const [open, setOpen] = useState(false);

  useEffect(() => {
    invoke('getHistory')
      .then(setHistory)
      .catch(() => setHistory(false));
  }, [refreshKey]);

  if (history === null) return null; // the main badge is already on screen; no second spinner
  if (history === false) return <Text size="small">History could not be loaded.</Text>;
  const events = history.events ?? [];
  if (events.length === 0) return null; // tickets from before Tier 2 have no history

  return (
    <Stack space="space.100">
      <Inline space="space.100" alignBlock="center" shouldWrap>
        {history.verified ? (
          <Lozenge appearance="success">History verified</Lozenge>
        ) : (
          <Lozenge appearance="removed" isBold>{`History has been altered at #${history.brokenAt}`}</Lozenge>
        )}
        <TallButton onClick={() => setOpen(!open)}>
          {open ? 'Hide history' : `Show history (${events.length})`}
        </TallButton>
      </Inline>
      {!history.verified && (
        <Text size="small">
          A history record from #{String(history.brokenAt)} on was changed, deleted or reordered after it was written.
        </Text>
      )}
      {open && (
        <Stack space="space.075">
          {events.map((e) => (
            <Inline key={e.seq} space="space.100" alignBlock="center" shouldWrap>
              <Text size="small" color="color.text.subtlest">
                {`#${e.seq} ${formatDate(e.at, true)}`}
              </Text>
              <Text size="small">{describeEvent(e)}</Text>
              {/* Who was named (escalated / re-routed), and who acted when it was a person, not the app. */}
              {e.detail?.holderId && <User accountId={e.detail.holderId} />}
              {e.actorId && e.actorId !== 'app' && <Text size="small">by</Text>}
              {e.actorId && e.actorId !== 'app' && <User accountId={e.actorId} />}
            </Inline>
          ))}
        </Stack>
      )}
    </Stack>
  );
};

// The backend refuses longer notes too (bad-note); this limit just stops typing at 500.
const NOTE_MAX = 500;

const App = () => {
  // `phase` says exactly where we are: 'loading', 'failed' or 'ready'.
  const [phase, setPhase] = useState('loading');
  const [check, setCheck] = useState(null);
  // `busy` is true while a button's request is on its way, so it cannot be pressed twice.
  const [busy, setBusy] = useState(false);
  // The optional note typed under the question. It is sent with the answer and
  // ends up in a Jira comment; StillFixed itself never stores it.
  const [note, setNote] = useState('');
  // Re-route (Tier 2): the account picked in the UserPicker, and whether the last re-route worked.
  const [rerouteTo, setRerouteTo] = useState(null);
  const [rerouted, setRerouted] = useState(false);
  // Bumped after every action, so the History list below reloads and shows the new record.
  const [historyKey, setHistoryKey] = useState(0);
  // Which resolver answered last, so an error code is explained in the right words.
  const [lastCall, setLastCall] = useState(null);
  // Try-it "Raise the same problem again": { issueKey, suggested } or { error }.
  const [repeatResult, setRepeatResult] = useState(null);

  // Try-it: create a second sample ticket and run the repeat detector on it.
  // It returns a small result, not this ticket's view, so it does not go through call().
  const raiseAgain = () => {
    setBusy(true);
    invoke('tryItRepeat')
      .then(setRepeatResult)
      .catch(() => setRepeatResult({ error: 'failed' }))
      .finally(() => setBusy(false));
  };

  // Send an answer ('yes', 'partly' or 'no') with the note, if any.
  const sendAnswer = (answer) => call('answer', { answer, note });

  // Re-route to the picked person. Only offered when the backend said canReroute.
  const reroute = () => call('reroute', { accountId: rerouteTo }).then(() => setRerouted(true));

  // One helper for every backend call: send it, then show whatever comes back.
  const call = (name, payload) => {
    setBusy(true);
    setRerouted(false);
    setLastCall(name);
    return invoke(name, payload)
      .then((result) => {
        setCheck(result);
        setPhase('ready');
        setHistoryKey((k) => k + 1);
      })
      .catch(() => setPhase('failed'))
      .finally(() => setBusy(false));
  };

  // Runs once when the panel appears: ask the backend for this ticket's status.
  useEffect(() => {
    call('getCheck');
  }, []);

  // Every state shows words, so the panel can never look empty.
  if (phase === 'loading') {
    return <Spinner label="Loading warranty status" />;
  }

  if (phase === 'failed') {
    return (
      <SectionMessage appearance="error" title="StillFixed could not load">
        <Text>Its backend did not answer. Reload the page to try again.</Text>
      </SectionMessage>
    );
  }

  // Hidden-repeat question (Tier 3): "Is this the same problem as <KEY>?". The
  // backend sends `repeat` on any ticket, also one StillFixed does not track yet
  // (a brand-new ticket), so this block is built before the `tracked` check.
  const rep = check?.repeat;
  const oldLink = rep && <Link href={`/browse/${rep.originalIssueKey}`}>{rep.originalIssueKey}</Link>;
  let repeatBlock = null;
  if (rep?.state === 'suggested' && rep.canAnswer) {
    repeatBlock = (
      <Stack space="space.100">
        <Text weight="semibold">Same problem as {oldLink}?</Text>
        <Text>
          {rep.inWarranty
            ? `You raised ${rep.originalIssueKey} recently and it was still under warranty. "Yes" links the two, counts that fix as not held, and tells the person who fixed it at once.`
            : `You raised ${rep.originalIssueKey} recently and nobody confirmed its fix held. "Yes" links the two and counts that fix as not held.`}
        </Text>
        {lastCall === 'answerRepeat' && check.error && (
          <SectionMessage appearance="warning">
            <Text>{REPEAT_ERRORS[check.error] ?? 'That did not work. Reload the page and try again.'}</Text>
          </SectionMessage>
        )}
        <Inline space="space.100" rowSpace="space.100" shouldWrap>
          <TallButton appearance="primary" onClick={() => call('answerRepeat', { same: true })} isDisabled={busy}>
            Yes, same problem
          </TallButton>
          <TallButton onClick={() => call('answerRepeat', { same: false })} isDisabled={busy}>
            No, a different problem
          </TallButton>
        </Inline>
      </Stack>
    );
  } else if (rep?.state === 'suggested') {
    repeatBlock = (
      <Text>StillFixed asked whether this is the same problem as {oldLink}. Waiting for the person who raised it.</Text>
    );
  } else if (rep?.state === 'linked') {
    repeatBlock = <Text>Linked to {oldLink} as the same problem.</Text>;
  } else if (rep?.state === 'dismissed') {
    repeatBlock = <Text>Not the same problem as {oldLink}.</Text>;
  }

  // Tier 3.3, "Workaround only": the toggle appears only while the requester has not answered
  // (the backend sends canMarkWorkaround). A refused press shows its message here, in every state.
  const workaroundError = lastCall === 'markWorkaround' && check.error;
  const workaroundBlock = (check.canMarkWorkaround || workaroundError) && (
    <Stack space="space.100">
      {workaroundError && (
        <SectionMessage appearance="warning">
          <Text>{WORKAROUND_ERRORS[check.error] ?? 'That did not work. Reload the page and try again.'}</Text>
        </SectionMessage>
      )}
      {check.canMarkWorkaround && (
        <Stack space="space.050">
          <Label labelFor="stillfixed-workaround">Workaround only (we ask sooner)</Label>
          {/* Never isDisabled: a disabled toggle leaves the tab order, so keyboard focus was lost after each
              press (BUG-025). Presses while a request runs are ignored instead. */}
          <Toggle
            id="stillfixed-workaround"
            isChecked={check.workaround === true}
            onChange={() => !busy && call('markWorkaround', { workaround: check.workaround !== true })}
          />
          <HelperMessage>
            {check.state === 'waiting'
              ? 'Moves the question to halfway between closing and its normal date. Locked once the person who raised it answers.'
              : 'The question is already out, so the mark cannot make it sooner. It still counts on the team page.'}
          </HelperMessage>
        </Stack>
      )}
    </Stack>
  );

  if (!check?.tracked) {
    return (
      <Stack space="space.200">
        {repeatBlock}
        <Text>No fix is being tracked yet. The warranty starts when this ticket is closed.</Text>
        {workaroundBlock}
      </Stack>
    );
  }

  // The badge: a lozenge, plus a second one when the short testing wait is in use,
  // so nobody mistakes a 5-minute demo wait for the real setting, and a third on
  // Try-it sample tickets. shouldWrap keeps all three on screen at 390 px.
  const badge = (appearance, label) => (
    <Inline space="space.100" rowSpace="space.100" alignBlock="center" shouldWrap>
      <Lozenge appearance={appearance} isBold>
        {label}
      </Lozenge>
      {/* Samples have their own lozenge: their short timers are not the project's testing wait (BUG-017). */}
      {check.testing && !check.sample && <Lozenge appearance="warning">Testing mode</Lozenge>}
      {check.sample && <Lozenge appearance="default">Sample ticket (Try-it mode)</Lozenge>}
      {/* Tier 3.3: teal, not blue (in use for "Under warranty") or grey (in use for "Not checked"). */}
      {check.workaround === true && <Lozenge appearance="accent-teal">Workaround only</Lozenge>}
    </Inline>
  );

  // Try-it tools, only on sample tickets: hurry the next step, or raise the same problem again.
  const ladderRunning = check.state === 'failed' && !check.stuck && !check.escalationEnded;
  const canHurry = ['waiting', 'asked'].includes(check.state) || ladderRunning;
  const sampleTools = check.sample && (
    <Stack space="space.100">
      {lastCall === 'tryItNext' && check.step && !check.error && (
        <SectionMessage appearance="success">
          <Text>{STEP_DONE[check.step] ?? 'Done.'}</Text>
        </SectionMessage>
      )}
      {lastCall === 'tryItNext' && check.error && (
        <SectionMessage appearance="warning">
          <Text>{TRY_ERRORS[check.error] ?? 'That did not work. Reload the page and try again.'}</Text>
        </SectionMessage>
      )}
      {repeatResult?.issueKey && (
        <SectionMessage appearance="success">
          <Text>
            Sample ticket <Link href={`/browse/${repeatResult.issueKey}`}>{repeatResult.issueKey}</Link> raised with
            the same problem.{' '}
            {repeatResult.suggested
              ? 'Open it and click the StillFixed button under the ticket’s title (hover over the icons to find it): the StillFixed panel there asks whether it is the same problem as this one.'
              : 'StillFixed did not flag it as a repeat.'}
          </Text>
        </SectionMessage>
      )}
      {repeatResult?.error && (
        <SectionMessage appearance="warning">
          <Text>{TRY_ERRORS[repeatResult.error] ?? 'That did not work. Reload the page and try again.'}</Text>
        </SectionMessage>
      )}
      {(canHurry || REPEATABLE.includes(check.state)) && (
      <Inline space="space.100" rowSpace="space.100" shouldWrap>
        {canHurry && (
          <TallButton onClick={() => call('tryItNext')} isDisabled={busy}>
            Next step now
          </TallButton>
        )}
        {REPEATABLE.includes(check.state) && !repeatResult?.issueKey && (
          <TallButton onClick={raiseAgain} isDisabled={busy}>
            Raise the same problem again
          </TallButton>
        )}
      </Inline>
      )}
      {/* Only next to the button it names (BUG-017: a finished sample has none). */}
      {canHurry && (
        <Text size="small">
          Try-it mode: sample tickets use one-minute timers, and StillFixed’s clock runs every 5 minutes. “Next step
          now” does the next step at once.
        </Text>
      )}
    </Stack>
  );

  // Shown under any state when the backend refused the last action. Try-it and
  // repeat refusals are shown in their own blocks above, in their own words.
  const refusal = check.error && !['tryItNext', 'answerRepeat', 'markWorkaround'].includes(lastCall) && (
    <SectionMessage appearance="warning">
      <Text>{ANSWER_ERRORS[check.error] ?? 'That did not work. Reload the page and try again.'}</Text>
    </SectionMessage>
  );

  // The history list goes at the bottom of every state.
  const history = <History refreshKey={historyKey} />;

  // Escalation ladder (SPEC 2.2, 2.3), only meaningful while the fix has come back.
  // Who must act is shown with Atlassian's User component (name and avatar from Jira).
  const holder = check.holderAccountId ? (
    <User accountId={check.holderAccountId} />
  ) : (
    <Text>{`No one set for level ${check.level}`}</Text>
  );
  let ladder = null;
  if (check.state === 'failed' && check.stuck) {
    ladder = (
      <Stack space="space.100">
        <Inline>
          <Lozenge appearance="removed" isBold>{`Stuck at level ${check.level}`}</Lozenge>
        </Inline>
        <Inline space="space.100" alignBlock="center" shouldWrap>
          <Text>No update at the top level, so StillFixed stopped moving it up. Must act:</Text>
          {holder}
        </Inline>
      </Stack>
    );
  } else if (check.state === 'failed' && check.escalationEnded) {
    ladder = <Text>{ENDED[check.escalationEnded] ?? 'Escalation ended.'}</Text>;
  } else if (check.state === 'failed') {
    const next = check.level < check.topLevel ? `it moves up to level ${check.level + 1}` : 'it is marked stuck';
    ladder = (
      <Stack space="space.050">
        <Inline space="space.100" alignBlock="center" shouldWrap>
          {/* Above the top: an admin removed that level since; the next step marks it stuck. */}
          <Text weight="semibold">
            {check.level > check.topLevel
              ? `Level ${check.level} (this project now has ${check.topLevel} levels):`
              : `Level ${check.level} of ${check.topLevel}:`}
          </Text>
          {holder}
          {check.holderAccountId && <Text>must act.</Text>}
        </Inline>
        <Text>
          {check.escalateAt
            ? `If nothing happens on the ticket, ${next} ${nextStepWhen(check.escalateAt, check)}.`
            : 'No escalation is scheduled.'}
        </Text>
      </Stack>
    );
  }

  if (check.state === 'waiting') {
    return (
      <Stack space="space.100">
        {repeatBlock}
        {badge('inprogress', 'Under warranty')}
        <Text>
          {!check.sample && Date.parse(check.dueAt) > Date.now()
            ? `Under warranty until ${formatDate(check.dueAt, check.testing)}. Then the person who raised it is asked whether it is still fixed.`
            : `${check.sample ? 'A sample’s warranty lasts one minute.' : 'The warranty period is over.'} The person who raised it is asked whether it is still fixed ${nextStepWhen(check.dueAt, check)}.`}
        </Text>
        {check.testing && !check.sample && <Text size="small">Testing mode uses the short wait set in project settings.</Text>}
        {/* Samples have "Next step now" instead (below), which does the same and more. */}
        {!check.sample && (
          <Inline>
            <TallButton onClick={() => call('askNow')} isDisabled={busy}>
              Ask now (testing)
            </TallButton>
          </Inline>
        )}
        {sampleTools}
        {workaroundBlock}
        {history}
      </Stack>
    );
  }

  if (check.state === 'asked') {
    return (
      <Stack space="space.100">
        {repeatBlock}
        {badge('new', 'Question open')}
        <Text>
          Asked on {formatDate(check.askedAt, check.testing)}
          {check.remindedAt ? `, reminder sent on ${formatDate(check.remindedAt, check.testing)}` : ''}.
        </Text>
        {refusal}
        {check.canAnswer ? (
          <Stack space="space.100">
            <Text weight="semibold">Is this still fixed?</Text>
            <Stack space="space.050">
              <Label labelFor="stillfixed-note">Note (optional)</Label>
              <TextArea
                id="stillfixed-note"
                minimumRows={2}
                maxLength={NOTE_MAX}
                value={note}
                isDisabled={busy}
                onChange={(e) => setNote(e.target.value)}
              />
              <HelperMessage>
                {`${note.length} of ${NOTE_MAX} characters. Added to a comment on this ticket with your answer.`}
              </HelperMessage>
            </Stack>
            {/* Inline with shouldWrap (not ButtonGroup) so three buttons wrap on a narrow screen. */}
            <Inline space="space.100" rowSpace="space.100" shouldWrap>
              <TallButton appearance="primary" onClick={() => sendAnswer('yes')} isDisabled={busy}>
                Yes, still fixed
              </TallButton>
              <TallButton onClick={() => sendAnswer('partly')} isDisabled={busy}>
                Partly fixed
              </TallButton>
              <TallButton onClick={() => sendAnswer('no')} isDisabled={busy}>
                No, it came back
              </TallButton>
            </Inline>
          </Stack>
        ) : (
          <Text>Waiting for the person who raised this ticket to answer.</Text>
        )}
        {sampleTools}
        {workaroundBlock}
        {history}
      </Stack>
    );
  }

  if (check.state === 'confirmed') {
    return (
      <Stack space="space.100">
        {repeatBlock}
        {badge('success', 'Confirmed fixed')}
        <Text>
          The person who raised this ticket confirmed the fix held
          {check.answeredAt ? ` on ${formatDate(check.answeredAt)}` : ''}.
        </Text>
        {sampleTools}
        {workaroundBlock}
        {history}
      </Stack>
    );
  }

  if (check.state === 'partly') {
    return (
      <Stack space="space.100">
        {/* Not orange: Jira draws `warning` ("Testing mode", shown beside it) with the same orange tokens. */}
        {badge('accent-magenta', 'Partly fixed')}
        <Text>
          The person who raised this ticket said it is only partly fixed
          {check.answeredAt ? ` on ${formatDate(check.answeredAt)}` : ''}. StillFixed told the person who fixed it in a
          comment.
        </Text>
        {sampleTools}
        {workaroundBlock}
        {history}
      </Stack>
    );
  }

  if (check.state === 'failed') {
    // Three outcomes after a "No": reopened, a linked follow-up ticket instead
    // (the workflow has no way back to open), or neither.
    let outcome = (
      <Text>The fix did not hold. StillFixed could not reopen this ticket, so reopen it by hand.</Text>
    );
    if (check.returnedAs) {
      // Tier 3: the same problem was raised again as a new ticket. followUpKey holds the
      // same key then, so the "follow-up ticket created" sentence must not be shown.
      outcome = (
        <Text>
          The fix did not hold: the same problem came back as{' '}
          <Link href={`/browse/${check.returnedAs}`}>{check.returnedAs}</Link>.
        </Text>
      );
    } else if (check.reopened) {
      outcome = <Text>The fix did not hold. This ticket was reopened.</Text>;
    } else if (check.followUpKey) {
      outcome = (
        <Text>
          The fix did not hold. The workflow could not reopen this ticket, so follow-up ticket{' '}
          <Link href={`/browse/${check.followUpKey}`}>{check.followUpKey}</Link> was created.
        </Text>
      );
    }
    return (
      <Stack space="space.100">
        {repeatBlock}
        {badge('removed', check.returnedAs ? `Came back as ${check.returnedAs}` : 'Came back')}
        {outcome}
        <Text>{check.bounces === 1 ? 'This fix has come back once.' : `This fix has come back ${check.bounces} times.`}</Text>
        {ladder}
        {refusal}
        {rerouted && !check.error && (
          <SectionMessage appearance="success">
            <Text>Re-routed. StillFixed posted a comment naming the new person.</Text>
          </SectionMessage>
        )}
        {check.canReroute && (
          <Stack space="space.100">
            <UserPicker
              label="Re-route to"
              name="reroute"
              placeholder="Choose a person"
              description="Project admins only. StillFixed names them in a comment and restarts the timer."
              onChange={(user) => setRerouteTo(user?.id ?? null)}
            />
            <Inline>
              <TallButton onClick={reroute} isDisabled={busy || !rerouteTo}>
                Re-route
              </TallButton>
            </Inline>
          </Stack>
        )}
        {sampleTools}
        {workaroundBlock}
        {history}
      </Stack>
    );
  }

  if (check.state === 'unconfirmed') {
    return (
      <Stack space="space.100">
        {repeatBlock}
        {badge('default', 'Unconfirmed')}
        <Text>No answer to the question or the one reminder, so StillFixed stopped asking. Nobody confirmed the fix.</Text>
        {sampleTools}
        {workaroundBlock}
        {history}
      </Stack>
    );
  }

  if (check.state === 'skipped') {
    return (
      <Stack space="space.100">
        {repeatBlock}
        {badge('default', 'Not checked')}
        <Text>{SKIP_REASONS[check.skipReason] ?? 'StillFixed did not follow up on this ticket.'}</Text>
        {sampleTools}
        {workaroundBlock}
        {history}
      </Stack>
    );
  }

  // A state this version of the panel does not know about yet.
  return <Text>Warranty status: {check.state}</Text>;
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
