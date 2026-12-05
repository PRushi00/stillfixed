/**
 * frontend/confirmations.jsx - "My confirmations", a page in Jira's Apps menu
 * (SPEC 1.7). It lists every "Is it still fixed?" question waiting for the
 * person looking at it, so they can answer several at once, and every open
 * "same problem as X?" question on a ticket they raised (BUG-029: people who
 * cannot edit a ticket never see its StillFixed panel button).
 *
 * Whose list it is comes only from Forge's context on the backend. The page
 * sends an issue id with each answer, but the backend only uses it to find the
 * question; it checks that this person really raised the ticket before saving.
 */
import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Box,
  ButtonGroup,
  DynamicTable,
  EmptyState,
  HelperMessage,
  Inline,
  Label,
  Link,
  SectionMessage,
  Spinner,
  Stack,
  Text,
  TextArea,
  xcss,
} from '@forge/react';
import { invoke } from '@forge/bridge';
import TallButton from './tallButton';

// "22 Nov 2026" in the viewer's own language and time zone.
const formatDate = (iso) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

// What to say when the backend refuses an answer (error codes from the `answer` resolver).
const ANSWER_ERRORS = {
  'not-requester': 'only the person who raised the ticket can answer.',
  'not-asked': 'this question is no longer open.',
  'bad-note': 'the note must be text of at most 500 characters.',
  'bad-answer': 'that answer was not recognised. Reload the page and try again.',
};

// Refusals from the `answerRepeat` resolver ("same problem?" questions, BUG-029).
const REPEAT_ERRORS = {
  'not-open': 'this question was already answered.',
  'no-repeat': 'StillFixed has no such question on this ticket.',
  'not-allowed': 'only the person who raised the ticket can answer here.',
  'bad-answer': 'that answer was not recognised. Reload the page and try again.',
  'bad-issue': 'that ticket was not recognised. Reload the page and try again.',
};

// The backend refuses longer notes too (bad-note); this limit just stops typing at 500.
const NOTE_MAX = 500;

// What was recorded, in plain words, from the CheckView the `answer` resolver returns.
const outcomeOf = (key, view) => {
  if (view.state === 'confirmed') return { appearance: 'success', text: `${key}: thanks, recorded as still fixed.` };
  if (view.state === 'partly') {
    return { appearance: 'information', text: `${key}: recorded as partly fixed, and the person who fixed it was told.` };
  }
  if (view.reopened) return { appearance: 'information', text: `${key}: recorded as came back, and the ticket was reopened.` };
  if (view.followUpKey) {
    return {
      appearance: 'information',
      text: `${key}: recorded as came back. The workflow could not reopen it, so follow-up ticket ${view.followUpKey} was created.`,
    };
  }
  return { appearance: 'warning', text: `${key}: recorded as came back, but StillFixed could not reopen it, so reopen it by hand.` };
};

// The ticket key is one token: never let a narrow column break it at the hyphen ("ITS-" / "6265").
const keyStyle = xcss({ minWidth: 'max-content' });

// Two columns, not four: at 390 px four columns plus 44 px buttons overflowed the page (BUG-005).
// The ticket column stacks key, summary and date instead.
const head = {
  cells: [
    { key: 'ticket', content: 'Ticket' },
    { key: 'answer', content: 'Is it still fixed?', width: 50 },
  ],
};
// The same two columns for "same problem?" questions (BUG-029).
const repeatHead = { cells: [head.cells[0], { key: 'answer', content: 'Same problem?', width: 50 }] };

// Key link, one-line summary and a small date: the Ticket cell of both tables.
const ticketCell = (item, dateText) => (
  <Stack space="space.050">
    <Box xcss={keyStyle}>
      <Link href={`/browse/${item.issueKey}`}>{item.issueKey}</Link>
    </Box>
    {/* One line with an ellipsis: maxLines={1} also breaks long tokens (URLs, paths), which otherwise
        widened this column and pushed the answers off a phone screen (BUG-006). */}
    <Text maxLines={1}>{item.summary}</Text>
    <Text size="small" color="color.text.subtlest">{dateText}</Text>
  </Stack>
);

const App = () => {
  // 'loading', 'ready' or 'failed'.
  const [phase, setPhase] = useState('loading');
  const [items, setItems] = useState([]);
  // "Same problem as X?" questions on tickets this person raised (BUG-029).
  const [repeats, setRepeats] = useState([]);
  // The issueId whose answer is on its way, so its buttons cannot be pressed twice.
  const [busyId, setBusyId] = useState(null);
  // The outcome of the last answer: { appearance, text }.
  const [notice, setNotice] = useState(null);
  // Optional notes typed per question: { [issueId]: text }. Sent with the answer, never stored by StillFixed.
  const [notes, setNotes] = useState({});

  useEffect(() => {
    invoke('getMyConfirmations')
      .then((res) => {
        if (res.error) return setPhase('failed');
        setItems(res.items ?? []);
        setRepeats(res.repeats ?? []);
        setPhase('ready');
      })
      .catch(() => setPhase('failed'));
  }, []);

  const answer = (item, value) => {
    setBusyId(item.issueId);
    invoke('answer', { answer: value, note: notes[item.issueId] ?? '', issueId: item.issueId })
      .then((view) => {
        if (view.error) {
          setNotice({ appearance: 'warning', text: `${item.issueKey} was not recorded: ${ANSWER_ERRORS[view.error] ?? 'try again.'}` });
          // A question that is no longer open should leave the list too.
          if (view.error === 'not-asked') setItems((prev) => prev.filter((i) => i.issueId !== item.issueId));
          return;
        }
        setItems((prev) => prev.filter((i) => i.issueId !== item.issueId));
        setNotice(outcomeOf(item.issueKey, view));
      })
      .catch(() => setNotice({ appearance: 'error', text: `${item.issueKey} was not recorded: StillFixed did not answer. Try again.` }))
      .finally(() => setBusyId(null));
  };

  // "Same problem?": the backend checks this person raised the ticket (or may edit it) before saving.
  const answerRepeat = (item, same) => {
    setBusyId(item.issueId);
    const drop = () => setRepeats((prev) => prev.filter((i) => i.issueId !== item.issueId));
    invoke('answerRepeat', { same, issueId: item.issueId })
      .then((view) => {
        if (view.error) {
          setNotice({ appearance: 'warning', text: `${item.issueKey} was not recorded: ${REPEAT_ERRORS[view.error] ?? 'try again.'}` });
          if (view.error === 'not-open') drop();
          return;
        }
        drop();
        setNotice(
          view.repeat?.state === 'linked'
            ? { appearance: 'information', text: `${item.issueKey}: linked to ${item.originalIssueKey} as the same problem, and that fix was counted as not held.` }
            : { appearance: 'success', text: `${item.issueKey}: thanks, recorded as a different problem from ${item.originalIssueKey}.` }
        );
      })
      .catch(() => setNotice({ appearance: 'error', text: `${item.issueKey} was not recorded: StillFixed did not answer. Try again.` }))
      .finally(() => setBusyId(null));
  };

  if (phase === 'loading') {
    return <Spinner label="Loading your confirmations" />;
  }

  if (phase === 'failed') {
    return (
      <SectionMessage appearance="error" title="StillFixed could not load your questions">
        <Text>Jira or the StillFixed backend did not answer. Reload the page to try again.</Text>
      </SectionMessage>
    );
  }

  const rows = items.map((item) => ({
    key: item.issueId,
    cells: [
      { key: item.issueKey, content: ticketCell(item, `Asked ${formatDate(item.askedAt)}`) },
      {
        key: 'answer',
        content: (
          <Stack space="space.100">
            <Stack space="space.050">
              <Label labelFor={`note-${item.issueId}`}>{`Note for ${item.issueKey} (optional)`}</Label>
              <TextArea
                id={`note-${item.issueId}`}
                maxLength={NOTE_MAX}
                value={notes[item.issueId] ?? ''}
                isDisabled={busyId !== null}
                onChange={(e) => setNotes((prev) => ({ ...prev, [item.issueId]: e.target.value }))}
              />
              <HelperMessage>{`${(notes[item.issueId] ?? '').length} of ${NOTE_MAX} characters`}</HelperMessage>
            </Stack>
            {/* UI Kit Button and Pressable have no aria-label, so each button sits in a ButtonGroup named after the
                ticket: a screen reader says "Answer for ITS-1, group" before each button. One group per
                button, because a group around all three would stop them wrapping on a narrow screen. */}
            <Inline space="space.100" rowSpace="space.100" shouldWrap>
              <ButtonGroup label={`Answer for ${item.issueKey}`}>
                <TallButton appearance="primary" onClick={() => answer(item, 'yes')} isDisabled={busyId !== null}>
                  Yes, still fixed
                </TallButton>
              </ButtonGroup>
              <ButtonGroup label={`Answer for ${item.issueKey}`}>
                <TallButton onClick={() => answer(item, 'partly')} isDisabled={busyId !== null}>
                  Partly fixed
                </TallButton>
              </ButtonGroup>
              <ButtonGroup label={`Answer for ${item.issueKey}`}>
                <TallButton onClick={() => answer(item, 'no')} isDisabled={busyId !== null}>
                  No, it came back
                </TallButton>
              </ButtonGroup>
            </Inline>
          </Stack>
        ),
      },
    ],
  }));

  // Same two columns and 44 px buttons as above; one ButtonGroup per button names the ticket (BUG-004).
  const repeatRows = repeats.map((item) => ({
    key: item.issueId,
    cells: [
      { key: item.issueKey, content: ticketCell(item, `Raised ${formatDate(item.askedAt)}`) },
      {
        key: 'answer',
        content: (
          <Stack space="space.100">
            <Text>
              Same problem as <Link href={`/browse/${item.originalIssueKey}`}>{item.originalIssueKey}</Link>?{' '}
              {item.inWarranty
                ? '“Yes” links the two, counts that fix as not held, and tells the person who fixed it at once.'
                : '“Yes” links the two and counts that fix as not held.'}
            </Text>
            <Inline space="space.100" rowSpace="space.100" shouldWrap>
              <ButtonGroup label={`Answer for ${item.issueKey}`}>
                <TallButton appearance="primary" onClick={() => answerRepeat(item, true)} isDisabled={busyId !== null}>
                  Yes, same problem
                </TallButton>
              </ButtonGroup>
              <ButtonGroup label={`Answer for ${item.issueKey}`}>
                <TallButton onClick={() => answerRepeat(item, false)} isDisabled={busyId !== null}>
                  No, a different problem
                </TallButton>
              </ButtonGroup>
            </Inline>
          </Stack>
        ),
      },
    ],
  }));

  return (
    <Stack space="space.200">
      <Text>
        Tickets you raised that were closed a while ago. Tell the team whether each fix held. “Partly” and “No” tell the person who fixed it, and “No” also reopens the ticket.
        {repeats.length > 0 && ' StillFixed also asks here whether a new ticket you raised is the same problem as an earlier one.'}
      </Text>
      {notice && (
        <SectionMessage appearance={notice.appearance}>
          <Text>{notice.text}</Text>
        </SectionMessage>
      )}
      {items.length === 0 && repeats.length === 0 && (
        <EmptyState
          header="Nothing waiting for your answer"
          description="When a ticket you raised has been closed for a while, StillFixed asks here whether the fix held."
        />
      )}
      {items.length > 0 && <DynamicTable caption="Waiting for your answer" head={head} rows={rows} rowsPerPage={20} />}
      {repeats.length > 0 && (
        <DynamicTable caption="Is this the same problem again?" head={repeatHead} rows={repeatRows} rowsPerPage={20} />
      )}
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
