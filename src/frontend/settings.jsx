/**
 * frontend/settings.jsx - the StillFixed page under Project settings (SPEC 1.9).
 *
 * Project admins choose: on/off, how long to wait after closing, a different
 * wait per issue type, the reminder gap, what to skip, and a TESTING-ONLY
 * short wait. Only UI Kit components from @forge/react are used.
 *
 * Which project, and whether this person may change it, are decided by the
 * backend from Forge's context. This page never sends a project id.
 */
import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  CheckboxGroup,
  ErrorMessage,
  Form,
  FormFooter,
  FormSection,
  HelperMessage,
  Label,
  SectionMessage,
  Spinner,
  Stack,
  Text,
  Textfield,
  Toggle,
  UserPicker,
} from '@forge/react';
import { invoke } from '@forge/bridge';
import TallButton from './tallButton';

// The message shown under each field when saveSettings lists it in `fields`.
// The ranges match the backend's validateSettings (src/logic/settings.js).
const FIELD_ERRORS = {
  enabled: 'Choose on or off.',
  defaultWaitDays: 'Enter a whole number of days from 1 to 90.',
  waitDaysByIssueType: 'Each wait must be blank or a whole number of days from 1 to 90.',
  reminderDays: 'Enter a whole number of days from 1 to 30.',
  skipIssueTypeIds: 'Choose at most 50 issue types.',
  skipResolutions: 'List at most 20 resolutions, separated by commas, each up to 60 characters.',
  testingWaitMinutes: 'Leave blank, or enter a whole number of minutes from 1 to 60.',
  // Tier 2: the field name is the error code.
  silenceDays: 'Enter a whole number of days from 1 to 30.',
  level2AccountId: 'Pick a person from the list, or leave it empty for the project lead.',
  level3AccountId: 'Pick a person from the list, or leave it empty for no level 3.',
  agentAccountIds: 'Pick at most 50 accounts from the list.',
  // Tier 3.
  repeatWindowDays: 'Enter a whole number of days from 1 to 90.',
  offenderThreshold: 'Enter a whole number from 2 to 20.',
  // Tier 3.4: 0 switches the team page's cost estimate off, so 0 is valid.
  hoursPerRepeat: 'Enter a whole number of hours from 0 to 40.',
};

// Errors that replace the whole form (codes from getSettings / saveSettings).
const PAGE_ERRORS = {
  'not-allowed': {
    appearance: 'warning',
    title: 'Only project admins can change these settings',
    text: 'Ask an administrator of this project to change how StillFixed follows up closed tickets.',
  },
  'no-project': {
    appearance: 'error',
    title: 'No project found',
    text: 'Open this page from a project’s settings.',
  },
};
const GENERIC_ERROR = {
  appearance: 'error',
  title: 'StillFixed could not load its settings',
  text: 'Jira or the StillFixed backend did not answer. Reload the page to try again.',
};

// Text fields hold text; the backend wants numbers. Blank becomes null.
// Anything that is not a number is sent as typed, so the backend rejects it
// and the field gets its error message (instead of silently becoming "blank").
const toNumber = (text) => {
  const trimmed = String(text ?? '').trim();
  if (trimmed === '') return null;
  return Number.isFinite(Number(trimmed)) ? Number(trimmed) : trimmed;
};

// Stored settings -> what the form fields show (all text, except toggle and checkboxes).
const toForm = (s) => ({
  enabled: s.enabled,
  defaultWaitDays: String(s.defaultWaitDays),
  waitDaysByIssueType: Object.fromEntries(
    Object.entries(s.waitDaysByIssueType ?? {}).map(([id, days]) => [id, String(days)])
  ),
  reminderDays: String(s.reminderDays),
  skipIssueTypeIds: [...(s.skipIssueTypeIds ?? [])],
  skipResolutions: (s.skipResolutions ?? []).join(', '),
  testingWaitMinutes: s.testingWaitMinutes == null ? '' : String(s.testingWaitMinutes),
  // Tier 2: account ids are kept as the backend sends them (null = nobody picked).
  silenceDays: String(s.silenceDays ?? 3),
  level2AccountId: s.level2AccountId ?? null,
  level3AccountId: s.level3AccountId ?? null,
  agentAccountIds: [...(s.agentAccountIds ?? [])],
  // Tier 3 (defaults from the contract if an older record lacks them).
  repeatWindowDays: String(s.repeatWindowDays ?? 30),
  offenderThreshold: String(s.offenderThreshold ?? 3),
  // `??` not `||`: 0 is a real value here (estimate off).
  hoursPerRepeat: String(s.hoursPerRepeat ?? 2),
});

// Form fields -> the settings object saveSettings expects (every field required).
const fromForm = (f) => {
  const waitDaysByIssueType = {};
  for (const [id, text] of Object.entries(f.waitDaysByIssueType)) {
    const days = toNumber(text);
    if (days !== null) waitDaysByIssueType[id] = days; // blank = use the default wait
  }
  return {
    enabled: f.enabled,
    defaultWaitDays: toNumber(f.defaultWaitDays),
    waitDaysByIssueType,
    reminderDays: toNumber(f.reminderDays),
    skipIssueTypeIds: f.skipIssueTypeIds,
    skipResolutions: f.skipResolutions
      .split(',')
      .map((r) => r.trim())
      .filter((r) => r !== ''),
    testingWaitMinutes: toNumber(f.testingWaitMinutes),
    silenceDays: toNumber(f.silenceDays),
    level2AccountId: f.level2AccountId,
    level3AccountId: f.level3AccountId,
    agentAccountIds: f.agentAccountIds,
    repeatWindowDays: toNumber(f.repeatWindowDays),
    offenderThreshold: toNumber(f.offenderThreshold),
    hoursPerRepeat: toNumber(f.hoursPerRepeat),
  };
};

// UserPicker's onChange gives one user object (or nothing when cleared), or a list when isMulti.
const idOf = (user) => user?.id ?? null;
const idsOf = (users) => (Array.isArray(users) ? users.map((u) => u?.id).filter(Boolean) : []);

const App = () => {
  // 'loading' -> 'ready', or an error code from PAGE_ERRORS / 'failed'.
  const [phase, setPhase] = useState('loading');
  const [form, setForm] = useState(null);
  // The testing wait as last stored, so the warning reflects what is saved, not what is typed.
  const [storedTesting, setStoredTesting] = useState(null);
  const [issueTypes, setIssueTypes] = useState([]);
  const [saving, setSaving] = useState(false);
  // After a save: { ok: true } or { ok: false, fields: [...] }.
  const [result, setResult] = useState(null);

  useEffect(() => {
    invoke('getSettings')
      .then((res) => {
        if (res.error) return setPhase(res.error);
        setForm(toForm(res.settings));
        setStoredTesting(res.settings.testingWaitMinutes);
        setIssueTypes(res.issueTypes ?? []);
        setPhase('ready');
      })
      .catch(() => setPhase('failed'));
  }, []);

  // Change one field; clears the old "saved" / error banner so it never goes stale.
  const set = (field, value) => {
    setForm((prev) => ({ ...prev, [field]: value }));
    setResult(null);
  };
  const setTypeWait = (id, value) => set('waitDaysByIssueType', { ...form.waitDaysByIssueType, [id]: value });

  const save = () => {
    setSaving(true);
    invoke('saveSettings', { settings: fromForm(form) })
      .then((res) => {
        if (res.error === 'invalid') return setResult({ ok: false, fields: res.fields ?? [] });
        if (res.error) return setPhase(res.error);
        setForm(toForm(res.settings)); // show exactly what was stored (e.g. trimmed names)
        setStoredTesting(res.settings.testingWaitMinutes);
        setResult({ ok: true });
      })
      .catch(() => setResult({ ok: false, fields: [] }))
      .finally(() => setSaving(false));
  };

  if (phase === 'loading') {
    return <Spinner label="Loading StillFixed settings" />;
  }

  if (phase !== 'ready') {
    const err = PAGE_ERRORS[phase] ?? GENERIC_ERROR;
    return (
      <SectionMessage appearance={err.appearance} title={err.title}>
        <Text>{err.text}</Text>
      </SectionMessage>
    );
  }

  // Is this field listed as invalid by the last save?
  const bad = (field) => result?.ok === false && result.fields.includes(field);
  const fieldError = (field) => bad(field) && <ErrorMessage>{FIELD_ERRORS[field]}</ErrorMessage>;
  const typeOptions = issueTypes.map((t) => ({ label: t.name, value: t.id }));

  return (
    <Form onSubmit={save}>
      <Stack space="space.300">
        <Text>
          StillFixed asks the person who raised a ticket, some days after it closes, whether the fix held. Changes
          apply to tickets closed after you save.
        </Text>

        {result?.ok === true && (
          <SectionMessage appearance="success" title="Settings saved">
            <Text>They apply to tickets closed from now on.</Text>
          </SectionMessage>
        )}
        {result?.ok === false && (
          <SectionMessage appearance="error" title="Settings not saved">
            <Text>
              {result.fields.length > 0
                ? 'Fix the fields marked below, then save again.'
                : 'The StillFixed backend did not answer. Try saving again.'}
            </Text>
          </SectionMessage>
        )}
        {storedTesting != null && (
          <SectionMessage appearance="warning" title="Testing mode is on">
            <Text>
              Tickets closed from now on wait {String(storedTesting)} minutes, not days. Clear the testing wait and
              save before real use.
            </Text>
          </SectionMessage>
        )}

        <FormSection title="Follow-up">
          <Stack space="space.200">
            <Stack space="space.050">
              <Label labelFor="enabled">Follow up closed tickets in this project</Label>
              <Toggle id="enabled" isChecked={form.enabled} onChange={() => set('enabled', !form.enabled)} />
              <HelperMessage>When off, StillFixed ignores this project and stops tickets already waiting.</HelperMessage>
              {fieldError('enabled')}
            </Stack>

            <Stack space="space.050">
              <Label labelFor="defaultWaitDays">Days to wait after closing</Label>
              <Textfield
                id="defaultWaitDays"
                type="number"
                width={120}
                value={form.defaultWaitDays}
                isInvalid={bad('defaultWaitDays')}
                onChange={(e) => set('defaultWaitDays', e.target.value)}
              />
              <HelperMessage>1 to 90 days. Used for every issue type without its own wait below.</HelperMessage>
              {fieldError('defaultWaitDays')}
            </Stack>

            <Stack space="space.050">
              <Label labelFor="reminderDays">Days before the one reminder</Label>
              <Textfield
                id="reminderDays"
                type="number"
                width={120}
                value={form.reminderDays}
                isInvalid={bad('reminderDays')}
                onChange={(e) => set('reminderDays', e.target.value)}
              />
              <HelperMessage>
                1 to 30 days. With no answer, one reminder is sent after this gap, and after the same gap again the
                ticket is marked unconfirmed.
              </HelperMessage>
              {fieldError('reminderDays')}
            </Stack>
          </Stack>
        </FormSection>

        <FormSection title="Wait per issue type" description="Leave blank to use the days to wait after closing.">
          <Stack space="space.150">
            {typeOptions.length === 0 && <Text>This project has no issue types Jira could list.</Text>}
            {typeOptions.map((t) => (
              <Stack space="space.050" key={t.value}>
                <Label labelFor={`wait-${t.value}`}>{t.label}</Label>
                <Textfield
                  id={`wait-${t.value}`}
                  type="number"
                  width={120}
                  placeholder="Default"
                  value={form.waitDaysByIssueType[t.value] ?? ''}
                  isInvalid={bad('waitDaysByIssueType')}
                  onChange={(e) => setTypeWait(t.value, e.target.value)}
                />
              </Stack>
            ))}
            {fieldError('waitDaysByIssueType')}
          </Stack>
        </FormSection>

        <FormSection title="Skip rules" description="StillFixed never asks about these tickets.">
          <Stack space="space.200">
            <Stack space="space.050">
              <Label labelFor="skipIssueTypeIds">Issue types to skip</Label>
              <CheckboxGroup
                name="skipIssueTypeIds"
                options={typeOptions}
                value={form.skipIssueTypeIds}
                onChange={(value) => set('skipIssueTypeIds', value ?? [])}
              />
              {fieldError('skipIssueTypeIds')}
            </Stack>

            <Stack space="space.050">
              <Label labelFor="skipResolutions">Resolutions to skip</Label>
              <Textfield
                id="skipResolutions"
                value={form.skipResolutions}
                isInvalid={bad('skipResolutions')}
                onChange={(e) => set('skipResolutions', e.target.value)}
              />
              <HelperMessage>Separate with commas. Not case-sensitive. Example: Duplicate, Won’t Do</HelperMessage>
              {fieldError('skipResolutions')}
            </Stack>
          </Stack>
        </FormSection>

        <FormSection
          title="When a fix comes back"
          description="If nobody updates a ticket whose fix came back, StillFixed moves it up one level and names the next person in a comment."
        >
          <Stack space="space.200">
            <Stack space="space.050">
              <Label labelFor="silenceDays">Days without an update before moving up</Label>
              <Textfield
                id="silenceDays"
                type="number"
                width={120}
                value={form.silenceDays}
                isInvalid={bad('silenceDays')}
                onChange={(e) => set('silenceDays', e.target.value)}
              />
              <HelperMessage>1 to 30 days. Level 1 is always the person who fixed it.</HelperMessage>
              {fieldError('silenceDays')}
            </Stack>

            <Stack space="space.050">
              {/* UserPicker draws its own label. defaultValue shows the stored person; the picker keeps its own selection after that. */}
              <UserPicker
                label="Level 2"
                name="level2AccountId"
                placeholder="Project lead"
                description="Leave empty to use the project lead."
                defaultValue={form.level2AccountId ?? undefined}
                onChange={(user) => set('level2AccountId', idOf(user))}
              />
              {fieldError('level2AccountId')}
            </Stack>

            <Stack space="space.050">
              <UserPicker
                label="Level 3"
                name="level3AccountId"
                placeholder="No level 3"
                description="Leave empty for a two-level ladder."
                defaultValue={form.level3AccountId ?? undefined}
                onChange={(user) => set('level3AccountId', idOf(user))}
              />
              {fieldError('level3AccountId')}
            </Stack>
          </Stack>
        </FormSection>

        <FormSection
          title="Repeats"
          description="Problems that come back as a new ticket, and kinds of fix that keep coming back."
        >
          <Stack space="space.200">
            <Stack space="space.050">
              <Label labelFor="repeatWindowDays">Days to watch for the same problem raised again</Label>
              <Textfield
                id="repeatWindowDays"
                type="number"
                width={120}
                value={form.repeatWindowDays}
                isInvalid={bad('repeatWindowDays')}
                onChange={(e) => set('repeatWindowDays', e.target.value)}
              />
              <HelperMessage>
                1 to 90 days. When the same person raises a new ticket of the same type within this many days of an
                unconfirmed fix closing, StillFixed asks on the new ticket whether it is the same problem.
              </HelperMessage>
              {fieldError('repeatWindowDays')}
            </Stack>

            <Stack space="space.050">
              <Label labelFor="offenderThreshold">Fixes that came back before a kind is listed</Label>
              <Textfield
                id="offenderThreshold"
                type="number"
                width={120}
                value={form.offenderThreshold}
                isInvalid={bad('offenderThreshold')}
                onChange={(e) => set('offenderThreshold', e.target.value)}
              />
              <HelperMessage>
                2 to 20. A kind of fix (same issue type and component) is listed on the team page once this many of its
                fixes came back in the last 90 days.
              </HelperMessage>
              {fieldError('offenderThreshold')}
            </Stack>

            <Stack space="space.050">
              <Label labelFor="hoursPerRepeat">Hours lost per fix that came back (estimate)</Label>
              <Textfield
                id="hoursPerRepeat"
                type="number"
                width={120}
                value={form.hoursPerRepeat}
                isInvalid={bad('hoursPerRepeat')}
                onChange={(e) => set('hoursPerRepeat', e.target.value)}
              />
              <HelperMessage>Used only for the team page&apos;s cost estimate. 0 switches it off.</HelperMessage>
              {fieldError('hoursPerRepeat')}
            </Stack>
          </Stack>
        </FormSection>

        <FormSection title="AI agents">
          <Stack space="space.050">
            <UserPicker
              isMulti
              label="Accounts that are AI agents"
              name="agentAccountIds"
              placeholder="None"
              description="Used only to split the team page into fixes by people and fixes by AI agents."
              defaultValue={form.agentAccountIds}
              onChange={(users) => set('agentAccountIds', idsOf(users))}
            />
            {fieldError('agentAccountIds')}
          </Stack>
        </FormSection>

        <FormSection title="Testing only">
          <Stack space="space.050">
            <Label labelFor="testingWaitMinutes">Short wait for testing, in minutes</Label>
            <Textfield
              id="testingWaitMinutes"
              type="number"
              width={120}
              value={form.testingWaitMinutes}
              isInvalid={bad('testingWaitMinutes')}
              onChange={(e) => set('testingWaitMinutes', e.target.value)}
            />
            <HelperMessage>
              Leave blank for real use. When set (1 to 60), it replaces every wait, the reminder gap and the time before moving up a level for tickets
              closed from then on. StillFixed checks every 5 minutes, so expect up to 5 minutes more.
            </HelperMessage>
            {fieldError('testingWaitMinutes')}
          </Stack>
        </FormSection>

        <FormFooter align="start">
          {/* 44 px tall (BUG-007). Pressable cannot be a submit button, so it calls save directly. */}
          <TallButton appearance="primary" onClick={save} isDisabled={saving}>
            {saving ? 'Saving...' : 'Save settings'}
          </TallButton>
        </FormFooter>
      </Stack>
    </Form>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
