# StillFixed design (UI Kit, native Jira)

Direction (one line): **look like part of Jira.** One status lozenge plus one or two plain sentences on the ticket, and a single-column form in the style of Jira's own project settings. No custom colours, fonts or icons.

Written 22 Nov 2026 by frontend-agent (adopt mode, Tier 1). The UI type is fixed: Forge UI Kit, `render: native`, components only from `@forge/react` 12.5.0.

## References looked at (on one-atlas-bpbr, in the built-in browser)
| Reference | What we took | What we avoided |
|---|---|---|
| Jira issue view: status lozenges and other panels (ITS-6265, ITS-6266) | One lozenge for state, sentence text under it, no heading inside the panel (Jira already prints "StillFixed") | Cards, icons and coloured backgrounds inside the panel |
| Jira project settings > Details (IT Support) | Single column, label above field, helper text below, primary button bottom-left | Multi-column layouts, tabs |
| Jira list pages (Apps > global page frame) | DynamicTable with a key link first column, actions last | Custom cards per row |

Not used: the hallmark / apple-design / taste passes and design-teardown measurements. In a native UI Kit app Atlassian draws every component, so there is nothing to tune beyond picking components, wording and layout.

## Tokens
There is no tokens file. UI Kit components only accept Atlassian design tokens, and we use them only through component props:
- Spacing: `space.050` (label to field), `space.100` (inside the panel, between buttons), `space.150`/`space.200` (between fields), `space.300` (between form sections).
- Text: `Text` default size; `size="small"` for the testing note; `weight="semibold"` for the question.
- Colour: lozenge `appearance` values only (below). No raw colours. `xcss` is used in two places only: `minWidth: 'max-content'` on the ticket key cell of My confirmations, and the 44 px answer buttons (`src/frontend/tallButton.jsx`, colours from design tokens only; see Layout and widths).

## Warranty badge (issue panel, SPEC 1.10)
| State (from getCheck) | Lozenge text | Appearance | Sentence |
|---|---|---|---|
| not tracked | none | none | "No fix is being tracked yet. The warranty starts when this ticket is closed." |
| waiting | Under warranty | `inprogress` (blue) | "Under warranty until <date>. Then the person who raised it is asked whether it is still fixed." No button on real tickets: "Ask now (testing)" was removed (BUG-036, anyone could cut a warranty short); only Try-it samples have "Next step now". Once <date> has passed: "The warranty period is over. The person who raised it is asked whether it is still fixed when StillFixed’s clock next runs (every 5 minutes)." (BUG-021) |
| asked | Question open | `new` (purple) | "Asked on <date>[, reminder sent on <date>]." Requester: "Is this still fixed?", an optional note, and Yes / Partly / No. Others: "Waiting for the person who raised this ticket to answer." |
| confirmed | Confirmed fixed | `success` (green) | "The person who raised this ticket confirmed the fix held on <date>." |
| partly | Partly fixed | `accent-magenta` (pink) | "The person who raised this ticket said it is only partly fixed on <date>. StillFixed told the person who fixed it in a comment." |
| failed, reopened | Came back | `removed` (red) | "The fix did not hold. This ticket was reopened." |
| failed, followUpKey | Came back | `removed` (red) | "The workflow could not reopen this ticket, so follow-up ticket <KEY> was created." (KEY links to /browse/KEY) |
| failed, neither | Came back | `removed` (red) | "StillFixed could not reopen this ticket, so reopen it by hand." |
| unconfirmed | Unconfirmed | `default` (grey) | "No answer to the question or the one reminder, so StillFixed stopped asking." |
| skipped | Not checked | `default` (grey) | Reason in plain words (resolution, issue type, no requester, reopened, project off, deleted: "Jira says this ticket no longer exists, so StillFixed stopped following it.", BUG-037) |
| any, testing = true | extra "Testing mode" | `warning` (orange) | Dates also show the time |

All lozenges use `isBold`. Colour rule: blue = running, purple = waiting on a person, green = held, pink = partly held, red = came back, grey = ended without a result, orange = testing only. Partly uses `accent-magenta`, not `accent-orange`: Jira's current colours draw `warning` (used for "Testing mode") and `accent-orange` with the same tokens (background #FCE4A6, text #693200, checked 22 Nov 2026 on one-atlas-bpbr), and `isBold` does not change them, so the two looked identical side by side (BUG-001). `accent-yellow` was also too close to that orange. Pink sits next to red only across different tickets, never in the same panel.

## Tier 2: escalation, re-route, history (issue panel; added 30 Nov 2026, dev 3.18.0)
Under the "Came back" badge and its reopened / follow-up sentence:
| Case | What shows |
|---|---|
| always | "This fix has come back once." / "...N times." (`bounces`) |
| ladder running | **"Level X of Y:"** (semibold) + `User` (name and avatar from Jira) + "must act."; then "If nothing happens on the ticket, it moves up to level X+1 on <date>." (or "it is marked stuck" at the top level). A time already passed reads "when StillFixed’s clock next runs (every 5 minutes)"; samples never show a time: "when StillFixed’s clock next runs (within about 5 minutes), or at once with “Next step now”" (BUG-021). No `escalateAt` (fixes that came back before Tier 2): "No escalation is scheduled." |
| no holder | "No one set for level X" in place of the `User` |
| stuck | Red bold lozenge "Stuck at level X" (`removed`) + "No update at the top level, so StillFixed stopped moving it up. Must act:" + `User` |
| escalationEnded | "Escalation ended: the follow-up ticket is done." / "...StillFixed was switched off for this project." / "No escalation: the same problem came back after the warranty had ended." / "Escalation ended: Jira says the ticket being watched no longer exists." (BUG-037) No Re-route control on an ended ladder (BUG-027); a stuck one keeps it |
| canReroute (project admins, ladder not ended) | `UserPicker` "Re-route to" (its own label and description) + `TallButton` "Re-route", disabled until someone is picked. Success: green SectionMessage "Re-routed. StillFixed posted a comment naming the new person." Refusals (`not-failed`, `not-running` "There is no escalation on this fix, so there is nothing to re-route.", `not-allowed`, `bad-account`, `jira-error`) use the same warning SectionMessage as answer refusals |

History (every state, at the bottom of the panel): a lozenge, then a `TallButton` "Show history (N)" / "Hide history". UI Kit has no expand/collapse component, so the button toggles a list (folded by default to keep the panel short). Lozenge: green `success` "History verified", or red bold `removed` "History has been altered at #n" plus one sentence saying a record from #n on was changed, deleted or reordered. Each row: small subtlest "#seq <date time>", a short sentence per event kind (warranty started, question asked, reminder sent, answered: still fixed / partly fixed / came back, reopened / follow-up created, moved up from level a to b, re-routed, stuck at level n, escalation ended, marked unconfirmed, changed from x to y, and "could not be posted; will try again" for the undone kinds), then `User` for the person named (`detail.holderId`) and "by" + `User` when the actor is a person rather than the app. Tickets with no history records (before Tier 2) show nothing. The list reloads after every action on the panel.

## Tier 2: team page (`jira:projectPage`, src/frontend/team.jsx)
- Order: one line "Team totals for this project only. StillFixed does not rank or name people here."; `Heading` h2 "<n>% of finished fixes held" (or "No fix has finished its warranty yet"); one sentence with all six counts ("N came back at least once": a ticket counts if any of its closes came back, BUG-026); lozenge "N stuck now" (red) or "None stuck" (green) with a one-line definition.
- Three `DynamicTable`s with the same four columns (group, Checked, Held %, Came back), so each fits a 390 px phone (measured 310 px wide inside a 390 px viewport, no sideways scroll): "By issue type", "People and AI agents" (rows with zero checks left out), "By month closed". The caption is each table's visible title and accessible name, so there is no separate heading (a heading plus caption repeated the title). Group names use `Text maxLines={1}` like My confirmations.
- One chart: `StackBarChart` (https://developer.atlassian.com/platform/forge/ui-kit/components/stack-bar-chart/) "Outcomes by month closed", height 280, default palette, segments Held / Partly fixed / Came back / No answer / Still open. The table under it carries the same numbers as text for screen readers.
- `truncated`: information SectionMessage "...The numbers cover the first 1,000." Empty project: `EmptyState` "No checked fixes yet". Errors: `not-allowed` warning "You cannot see this project", others error SectionMessage.
- No names, no per-person rows: the backend sends none.

## Tier 2: settings
New `FormSection` "When a fix comes back": number field "Days without an update before moving up" (120 px, 1-30), `UserPicker` "Level 2" (placeholder "Project lead"), `UserPicker` "Level 3" (placeholder "No level 3"). New `FormSection` "AI agents": multi `UserPicker` "Accounts that are AI agents". UserPicker draws its own label and description (https://developer.atlassian.com/platform/forge/ui-kit/components/user-picker/), shows the stored person through `defaultValue`, and has a "clear" button, which sends null (checked 30 Nov: cleared Level 3, saved, "Settings saved"). Error codes are the field names; messages: "Enter a whole number of days from 1 to 30.", "Pick a person from the list, or leave it empty for the project lead.", "...for no level 3.", "Pick at most 50 accounts from the list."

## Answer controls (issue panel and My confirmations)
- Order: "Yes, still fixed" (primary), "Partly fixed", "No, it came back". They sit in an `Inline` with `shouldWrap`, so they wrap instead of overflowing at 390 px.
- Above the buttons: `Label` "Note (optional)", a `TextArea` with `maxLength={500}`, and a `HelperMessage` counter "N of 500 characters". On the panel the helper also says the note is added to a comment on the ticket.
- My confirmations keeps one note per row (`notes[issueId]`), so several answers can be given in one visit.
- My confirmations names the ticket in every row's controls, so a screen reader can tell rows apart (BUG-004): the label reads "Note for <KEY> (optional)", and each answer button sits in its own `ButtonGroup` with `label="Answer for <KEY>"` (announced as a group before the button). UI Kit `Button` has no `aria-label` prop, and one group around all three buttons would stop them wrapping, so it is one group per button.
- Refusals (`bad-note`, `bad-answer`, `not-asked`, `not-requester`): a warning SectionMessage on the panel, and a warning notice naming the ticket on My confirmations. `bad-note` text: "The note must be text of at most 500 characters."

## States on every screen
| Screen | Loading | Error | Empty | Disabled |
|---|---|---|---|---|
| Issue panel | `Spinner` "Loading warranty status" | SectionMessage error "StillFixed could not load" | "No fix is being tracked yet..." | buttons disabled while a request runs; refused answer shows a warning SectionMessage |
| Project settings | `Spinner` | Non-admin: warning "Only project admins can change these settings". No project / Jira error: error SectionMessage | "This project has no issue types Jira could list." | Save shows "Saving..." and is disabled |
| My confirmations | `Spinner` | error SectionMessage | `EmptyState` "Nothing waiting for your answer" (no warranty and no "same problem?" questions) | all answer buttons (both tables) disabled while one answer is sent |
| Team page | `Spinner` "Loading team numbers" | `not-allowed` warning; `no-project` / `jira-error` / failure error SectionMessage | `EmptyState` "No checked fixes yet" | none (read only) |
| Panel history | nothing extra (the badge is already shown) | small text "History could not be loaded." | nothing (no records) | none |

Validation: the settings page sends the form, and every field named in `saveSettings`'s `fields` gets an `ErrorMessage` under it with the allowed range, plus a "Settings not saved" banner. Success shows "Settings saved". The "Testing mode is on" warning reflects the stored value, not what is typed.

## Wording rules
- Say "the person who raised this ticket", not "requester" or "reporter".
- Buttons say the answer in full: "Yes, still fixed" / "Partly fixed" / "No, it came back".
- Anything for testing only says so in its label: "Testing only", "Testing mode".
- No jargon (no "check record", "state", "resolver") on screen.
- Where the panel is (BUG-023): a Forge issue panel opens only when its button is clicked, and only people who can edit the ticket see that button (https://developer.atlassian.com/platform/forge/manifest-reference/modules/jira-issue-panel/). The button is an icon with no text (tooltip "StillFixed") in the row under the ticket's title. Any text that sends someone to a ticket says: "click the StillFixed button under the ticket’s title (hover over the icons to find it)". Text for people who set up the demo may add: "If you are a Jira admin, the panel’s More actions (⋯) menu also offers “Show for all work items”" (name the option only; do not describe what it does).
- The question, the reminder and the "same problem?" comments also say "or in Apps > StillFixed - My confirmations", with the page name linked to `<site>/jira/apps/<appId>/<envId>` (the documented global page address, ids from `getAppContext`, site from `/rest/api/3/serverInfo`; plain text if that lookup fails). My confirmations lists both kinds of question (BUG-029), so a person who raised a ticket but cannot edit it (and so never sees the panel button) can still answer. Portal-only customers can open neither (known limit, SPEC stretch S3).

## Layout and widths
- Number fields are 120 px wide (`width={120}`), the default Jira compact width for small numbers.
- On My confirmations and the panel the answer buttons sit in an `Inline` with `shouldWrap`, so at 390 px they stack instead of overflowing (checked 22 Nov on 3.7.0 and 3.9.0).
- My confirmations: the ticket key link sits in a `Box` with `xcss({ minWidth: 'max-content' })`, so a narrow Ticket column cannot break it at the hyphen ("ITS-" / "6265", BUG-003).
- My confirmations, second table "Is this the same problem again?" (BUG-029, shown only when there is one): the same two columns, "Ticket" (key, one-line summary, "Raised <date>") and "Same problem?" (width 50) with "Same problem as <KEY>?" plus the warranty sentence from the panel, then `TallButton`s "Yes, same problem" (primary) / "No, a different problem", each in its own `ButtonGroup` "Answer for <KEY>" (BUG-004). Results: "<KEY>: linked to <OLD> as the same problem, and that fix was counted as not held." / "<KEY>: thanks, recorded as a different problem from <OLD>."; refusals name the ticket like answer refusals. The intro adds "StillFixed also asks here whether a new ticket you raised is the same problem as an earlier one." when the table shows; `EmptyState` only when both lists are empty. Checked 5 Dec on 3.34.0 at 390 px: both tables 310 px, no sideways scroll.
- My confirmations has two columns, not four (BUG-005): "Ticket" stacks the key link, the summary and a small subtlest "Asked <date>" line; "Is it still fixed?" (width 50) holds the note and the 44 px buttons. With four columns plus 44 px buttons the table was 377 px in a 310 px box at 390 px and the page scrolled sideways. Checked 22 Nov on 3.13.0: two rows at 390 px fit exactly (table 310 px, no scrolling); desktop 1280 px has two 600 px columns.
- The summary on My confirmations is one line with an ellipsis (`Text maxLines={1}`, BUG-006). A long unbroken token (URL, path, error code) otherwise set the column's minimum width and pushed the answers off a 390 px screen; Jira draws Text with overflow-wrap normal and XCSS has no overflowWrap/wordBreak. maxLines={1} also turns on break-all, which removes that minimum. Atlassian's Text docs recommend maxLines for user-generated text (https://developer.atlassian.com/platform/forge/ui-kit/components/text/). Cost: on a phone a normal summary shows about 20 characters ("Printer on floor 3 no..."); the full text stays in the page for screen readers and the key links to the ticket.
- Answer buttons (Yes / Partly / No on the panel and My confirmations) and "Next step now" are at least 44 px tall (BUG-002). UI Kit `Button` is fixed at 32 px with no height prop, so `TallButton` (src/frontend/tallButton.jsx) builds them from `Pressable`, Atlassian's primitive for custom buttons (https://developer.atlassian.com/platform/forge/ui-kit/components/pressable/), styled with XCSS (https://developer.atlassian.com/platform/forge/ui-kit/components/xcss/): `minHeight: 44px`, `minWidth: max-content`, `radius.medium` corners, `space.150` side padding, medium-weight text. Primary = `color.background.brand.bold` + `color.text.inverse`; default = `color.background.neutral.subtle` + `color.text.subtle` with a `border.width` `color.border` outline; both have :hover and :active token colours; disabled = `color.background.disabled` + `color.text.disabled`. These are the tokens Jira's own Button uses (measured 22 Nov: #1868DB, 6 px radius, 500 14 px). Pressable is a real <button>, so Tab / Enter / Space work and it keeps Atlassian's focus ring (2 px solid, 2 px offset). The settings page "Save settings" is a primary `TallButton` too (BUG-007); Pressable has no `type` prop, so it calls save on click (Enter in a field no longer submits the form).
- Settings page controls that stay under 44 px, because UI Kit offers no supported size for them (BUG-007, WONT_FIX candidate for the user): `Checkbox` rows 24 px (no size prop; https://developer.atlassian.com/platform/forge/ui-kit/components/checkbox/), `Toggle` 40x24 (only size regular/large; https://developer.atlassian.com/platform/forge/ui-kit/components/toggle/), `Textfield` 36 px (no height prop; `elemAfterInput` is typed as a string; https://developer.atlassian.com/platform/forge/ui-kit/components/textfield/). Each label is also clickable and sits right above its control. Tier 2 adds `UserPicker` (40 px tall control, no size prop) to the same WONT_FIX list; the panel's "Re-route" and "Show history" buttons are 44 px `TallButton`s.

## Tier 3: Try-it, hidden repeats, repeat offenders (added 4 Dec 2026, dev 3.26.0)
Written from the code, not yet seen in the browser (the built-in browser was on the Atlassian sign-in page on 4 Dec, so no render check was made; see status.md).

**Issue panel (`src/frontend/index.jsx`)**
| Case | What shows |
|---|---|
| sample ticket | Grey lozenge "Sample ticket (Try-it mode)" next to the state lozenge |
| sample, waiting / asked / ladder running | "Next step now" (`tryItNext`). After it: success line with the step done, one sentence per step kind from `src/logic/steps.js` (BUG-034): "Done: the question was asked in a comment.", "Done: the one reminder was sent.", "Done: no answer, so it is now marked unconfirmed.", "Done: no update on the ticket, so it moved up one level.", "Done: no update at the top level, so StillFixed stopped moving it up and marked it stuck.", "Done: someone updated the ticket, so the timer restarted from that update instead of moving it up.", "Done: the follow-up ticket is done, so the escalation ended."; Jira not answering is a warning "Jira did not answer, so nothing changed. Press “Next step now” again." Refusals in plain words (`TRY_ERRORS`). Every reply keeps "Re-route to" and the workaround toggle as a reload would show them (BUG-033) |
| sample, waiting / asked / unconfirmed / partly | "Raise the same problem again" (`tryItRepeat`). After it: success line linking the new sample key, "Open it and click the StillFixed button under the ticket’s title (hover over the icons to find it): the StillFixed panel there asks whether it is the same problem as this one." (BUG-023); the button is then hidden |
| sample, waiting / asked / ladder running (with "Next step now") | Small text: "Try-it mode: sample tickets use one-minute timers, and StillFixed’s clock runs every 5 minutes. “Next step now” does the next step at once." Not on finished samples, which have no such button (BUG-017). No "Testing mode" lozenge or project-settings sentence on samples (BUG-017); waiting sample: "A sample’s warranty lasts one minute. The person who raised it is asked whether it is still fixed when StillFixed’s clock next runs (within about 5 minutes), or at once with “Next step now”." |
| `repeat.state` suggested, `canAnswer` | Block "Same problem as <KEY>?" with the warranty sentence, "Yes, same problem" (primary) and "No, a different problem" (`answerRepeat`). Shown even when `tracked` is false |
| `repeat.state` suggested, not reporter | "Waiting for the person who raised it." |
| `repeat.state` linked / dismissed | "Linked to <KEY> as the same problem." / "Not the same problem as <KEY>." |
| `returnedAs` set | Badge "Came back as <KEY>"; outcome sentence links the key; the follow-up sentence is not shown |

**Team page (`src/frontend/team.jsx`)**
- "Try it" block (`startTryIt`) under the numbers. Success: link to the sample key, then "Open it, click the StillFixed button under the ticket’s title (hover over the icons to find it) to open the StillFixed panel, then press “Next step now” to see the question. If you are a Jira admin, the panel’s More actions (⋯) menu also offers “Show for all work items”." (BUG-023) `closed: false`: "Close <KEY> yourself; StillFixed takes over from there."
- "Includes 1 sample ticket from Try-it." / "Includes N sample tickets from Try-it." when `samples > 0`.
- Section "Kinds of fix that keep coming back" (`offenders`): per group a bold line "<type>, <component or no component>: N fixes came back", the tickets as key links, "and N you cannot see" when hidden, then either "Root-cause ticket <KEY>" (link) or "Raise one root-cause ticket" (`raiseRootCause`). Refusal codes map to plain words (`in-progress` = "Already being raised. Refresh in a moment.").

**Settings (`src/frontend/settings.jsx`)**: "Repeats" section with "Days to watch for the same problem raised again" (1-90) and "Fixes that came back before a kind is listed" (2-20). Field errors come from `saveSettings.fields`.

**Components used** (all checked against the forge MCP reference): Text (size, color, weight, maxLines), Heading (size, as), Lozenge (appearance incl. `accent-magenta`, `success`, `removed`, `default`), Link, SectionMessage, Stack, Inline, Box, DynamicTable, StackBarChart, EmptyState, TallButton (Pressable).

**Rules kept**: 44 px buttons via TallButton; `shouldWrap` on every button row so 390 px stacks; no new scopes; only the group key and the picked account id go to the backend.

## Tier 3 items 5-6: workaround mark, team Workarounds and Cost (added 4 Dec 2026, dev 3.32.0)
- Panel: lozenge "Workaround only" in `accent-teal` (not blue `inprogress`, not grey `default`), shown beside the state lozenge only when `workaround` is true. Toggle "Workaround only (we ask sooner)" (`Label` + `Toggle`) only when `canMarkWorkaround`, i.e. before the requester answers. The toggle is never `isDisabled` (a disabled Toggle leaves the tab order, so keyboard focus was lost, BUG-025); presses while saving are ignored. Halfway is measured to the normal question time, stored once as `normalDueAt`, so on/off/on does not move it again (BUG-024). Waiting helper: "Moves the question to halfway between closing and its normal date. Locked once the person who raised it answers." Asked helper: "The question is already out, so the mark cannot make it sooner. It still counts on the team page."
- Refusals (`markWorkaround`): own map `WORKAROUND_ERRORS` (not-open "Locked: the person who raised it has already answered.", not-allowed, bad-value, not-tracked). Shown in every tracked state and the untracked one.
- History line: "Marked as a workaround only, so the question comes sooner" / "Workaround mark removed".
- Team page: h2 "Workarounds" with `workarounds.sentence` (ends "This counts only the latest close of each ticket, so it can be lower than the number of tickets that ever came back." once anything finished, BUG-026; Rovo quotes the same sentence) and a DynamicTable (Marked as / Finished / Came back / %; "-" when null). h2 "Cost of repeats (estimate)" with `cost.formula`, sample note, byMonth table (Month / Came back / Hours (estimate); `unknown` shown as "Unknown"), and `periodMeans` as small text. `cost.off` shows "Switched off in project settings." Offender rows show "N marked as workarounds" when above 0.
- Settings: "Hours lost per fix that came back (estimate)", 120 px number field, 0-40, helper "Used only for the team page's cost estimate. 0 switches it off." `String(s.hoursPerRepeat ?? 2)` keeps 0.
- Fixed in passing: team table cell keys were numbers, so checked 10 and held 10% collided in React. Keys are now column names.
- Not verified live: the panel toggle and lozenge (see status.md). Colour of teal lozenge not yet checked by eye.

## App icon (BUG-030, 5 Dec 2026, dev 3.34.0)
The issue-panel button is an icon with no text, and Atlassian's default `issue-panel-icon.svg` is shared by every app that keeps it (on the demo site, hello-codegeist sat next to us with the same blue "A"). StillFixed has its own mark: `static/icons/stillfixed.svg`, 24x24 SVG, a green (#1F845A) warranty shield with a white check, drawn for this app (no Atlassian or third-party glyph, as the issue view guidelines ask: https://developer.atlassian.com/cloud/jira/platform/issue-view/). manifest.yml points `jira:issuePanel`, `jira:projectSettingsPage` and `jira:projectPage` at it with `resource:icons;stillfixed.svg` (https://developer.atlassian.com/platform/forge/custom-ui/#icons); `jira:globalPage` has no `icon` property. This is the one exception to "no custom icons": it sits in Jira's chrome, not inside our screens.

## Do / don't
- Do: one lozenge per state, one or two sentences, Atlassian components only.
- Don't: headings inside the issue panel, icons inside our screens, emojis, custom colours, or showing a feature that does not work.
