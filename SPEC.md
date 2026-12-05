# SPEC - StillFixed (working name; "Fix Warranty" is the other candidate)

Status: **draft for approval, 2026-11-13.** No code is written until this is approved.
Background research: `notes/01-platform.md`, `notes/02-research.md`, `notes/03-ideas.md`.

---

## 1. The problem

Teams count work as finished when the ticket closes. Nobody goes back to check that
the problem actually went away. Failed fixes stay hidden and return as new tickets.

Service management calls this **failure demand**: work that arrives only because
something was not done right the first time.

Evidence (details and sources in `notes/03-ideas.md`):
- 15% to 24% of fixes for released bugs in large operating systems were wrong
  (peer-reviewed study).
- 6% to 10% of bugs get reopened, mostly because the fix was wrong (peer-reviewed).
- 29% to 80% of incoming demand was failure demand in measured service
  organisations (call centre, health care).
- Reopen counts understate it, because people raise a new ticket instead.
- **Why now:** since May 2026, Jira lets tickets be assigned to AI agents, which
  close work on their own. Nothing checks whether those closures held. One vendor
  reports 76% of AI conversations "resolved"; in a survey of 2,000 consumers only
  24% said AI alone fully resolved their last issue (both figures from companies in
  that business, measuring different things).

## 2. Who it is for

**Any team that does work for someone else and tracks it in Jira.** IT help desks,
HR, facilities, finance, software teams fixing bugs.

Three people use it:
| Person | What they want |
|---|---|
| **Requester** (raised the ticket) | To say "it is not fixed" with one click, without starting over |
| **Fixer** (did the work) | To know early when a fix did not hold |
| **Team lead** | To see which kinds of work keep coming back, and to be told when something is stuck |

## 3. What it does, in one line

**It makes sure the fix really held, and if it did not, it makes sure someone deals
with it.** Every feature below must serve that sentence. Anything else is cut.

**In everyday words: every fix comes with a warranty.** The waiting time before we
ask is the warranty period. A problem that returns inside it is a warranty return
and goes straight back to whoever fixed it. This wording is used throughout the
app because anyone, in any field, understands it in five seconds.

## 4. Features

Tiers set the build order. A tier must work end to end before the next starts.

### Tier 1 - Ask (must have)

| # | Feature | Plain description |
|---|---|---|
| 1.1 | Detect closing | When a ticket moves to a Done status, start a follow-up check for it |
| 1.2 | Wait, then ask | After a set number of days, ask the requester on the ticket: "Is it still fixed?" |
| 1.3 | One-click answer | Yes / No / Partly buttons on the ticket. A short note is optional. **Decided 22 Nov (lead, reversible):** "Partly" sets state `partly`, does not reopen, does not count as a failed fix, and posts one comment that mentions the fixer, with the note. The note is at most 500 characters, checked on the server. With "Yes" the note goes in a confirmation comment (no comment without a note) |
| 1.4 | "No" reopens | The ticket reopens and StillFixed posts a comment, mentioning the fixer, with the note. If the workflow has no reopen step, create a linked follow-up ticket instead: same project, same issue type (or the first standard type), summary "Came back: <original summary>", linked to the original, reporter = the original requester when Jira allows it, the note in the description. Its key is recorded as `followUpKey` |
| 1.5 | Timing by kind of work | Wait time is set per issue type (for example 3 days for a hardware fix, 14 for a software fix) |
| 1.6 | One reminder, then stop | No reply: one reminder, then mark "unconfirmed". Never ask a third time |
| 1.7 | My confirmations page | One place listing everything waiting for my answer, so answers can be given in a batch |
| 1.8 | Skip rules | Do not ask for duplicates, "won't do", or issue types the project has switched off |
| 1.9 | Project settings | Per project: on/off, wait times, reminder gap, skip rules |
| 1.10 | Warranty badge | The ticket shows "Under warranty until 28 Nov", then "Confirmed fixed", "Came back" or "Unconfirmed" |

### Tier 2 - Act (must have)

| # | Feature | Plain description |
|---|---|---|
| 2.1 | Bounce count | Count how many times the same ticket has failed its check |
| 2.2 | Escalation ladder | Level 1 = the fixer. Level 2 = the project lead (default) or a chosen person. Level 3 = a chosen person. A second "No" goes to level 2, a third to level 3 |
| 2.3 | **Escalate on silence** | If a reopened ticket gets no update for a set number of days, it climbs one level by itself, and keeps climbing until someone acts. At the top level it is shown as "stuck" |
| 2.4 | Re-routing | A project admin can send a failed fix to a different person or team than the one that closed it |
| 2.5 | Tracking for the requester | The ticket shows where it stands: asked, answered, reopened, which level holds it |
| 2.6 | Stand-in (NOT BUILT) | If the requester's account is inactive, ask a named stand-in (the reporter's replacement chosen by the project admin) |
| 2.7 | Tamper-evident history | Every ask, answer, escalation and re-route is recorded with who and when. Records are chained so a changed or deleted record shows |
| 2.8 | Team page | Per project: share confirmed fixed, came back, unconfirmed; by issue type; over time |
| 2.9 | **People and AI agents, side by side** | The team page splits the numbers: fixes closed by people held X%, fixes closed by AI agents held Y%. Detected automatically if the platform says the ticket's owner is an agent; otherwise the project admin lists which accounts are agents |

### Tier 3 - Learn (should have)

| # | Feature | Plain description |
|---|---|---|
| 3.1 | **Hidden-repeat detector** | When someone raises a new ticket shortly after their closed-but-unconfirmed ticket of the same kind, ask: "Is this the same problem as PRJ-12?" One click links them and counts it as a failed fix. This catches the repeats that reopen counts miss. If it is inside the warranty period, it is marked a warranty return and sent straight to the original fixer |
| 3.2 | Repeat offenders | When fixes of the same kind keep failing (same issue type and component), group them and offer to raise one root-cause ticket listing them |
| 3.3 | Fixed or workaround | After closing, the fixer (or a project admin) can mark "workaround only" on the ticket's StillFixed panel, until the requester answers (then it locks). Marked tickets are asked sooner (halfway through the wait, if not yet asked); the team page compares how often workarounds vs unmarked fixes came back; repeat-offender groups show a workaround count. (Changed 4 Dec from "when closing": Forge has no supported way to ask during the close transition without another module.) |
| 3.4 | Cost of repeats | Team page shows an estimate of hours lost to fixes that came back: a per-project estimate (hours per fix that came back, default 2, 0 = off) times how many times a fix came back, with the formula shown. Team-level only, no money figures. (Changed 4 Dec from "days between first close and confirmed fix": the app stores only the last close date.) |
| 3.5 | Rovo agent | Answers "which fixes did not hold this month, and what do they have in common?" and "what is stuck?" Read-only |
| 3.6 | MCP tools | The same read-only questions, available to outside AI assistants |
| 3.7 | Try-it mode | A button that creates sample tickets and runs the clock fast, so a judge on a fresh site sees the whole loop in two minutes. Clearly labelled as sample data |

### Stretch (only if ahead of schedule on 3 December)

| # | Feature | Why it is stretch |
|---|---|---|
| S1 | **What actually worked last time.** When a fix is confirmed, ask the fixer one line: "What fixed it?" When a similar ticket arrives later (same issue type and component), show only the fixes that were confirmed to hold | Two to three days of work. Matching "similar" tickets well is the hard part; start with type and component only. Replaces the earlier "track record for how-to pages" idea, which depended on links that may not exist |
| S2 | Private answer: send the note to the team lead only | Needs careful permission design |
| S3 | Answer from the customer portal | Portal panel exists, but behaviour for outside customers is unverified |

## 5. Explicit cut list

Not building, on purpose:
- Predicting which fixes will fail.
- AI deciding root causes. The agent explains numbers; it does not judge.
- Satisfaction scores and general surveys. Atlassian already has those.
- Email, Slack or any outside integration. Zero external calls.
- Custom visual design. UI Kit only.
- Automatically reassigning tickets on escalation. Default is to mention and
  record; reassigning is a setting, off by default.
- Changing the answer after it is given. A new check can be asked; history stays.

## 6. How it works (architecture)

```
Ticket closes
   -> trigger (issue updated, status moved to Done)
   -> create a "check" record, due in N days

Hourly scheduled job
   -> checks due now      : post the question on the ticket, mark asked
   -> asked, no answer    : one reminder, later mark unconfirmed
   -> reopened, no update : escalate one level

Requester opens the ticket (or My confirmations page)
   -> clicks Yes / No / Partly
   -> resolver verifies it really is the requester
   -> records the answer; "No" reopens and may escalate

New ticket created
   -> trigger checks for a recent unconfirmed ticket of the same kind (3.1)
```

Three parts, as in the hello-world app: the **manifest** wires things up, the
**UI** (UI Kit) shows panels and pages, the **backend functions** do the work.

Pure decision logic (when to ask, when to escalate, is this a repeat, the record
chain) lives in plain JavaScript files with no Forge imports, so it can be unit
tested without a site.

## 7. Manifest modules

All verified in Forge docs on 2026-11-13 unless marked.

| Module | Purpose | Status |
|---|---|---|
| `jira:issuePanel` | Question, buttons, and tracking on the ticket | Stable |
| `jira:globalPage` | My confirmations | Stable (template exists; reference page not re-read) |
| `jira:projectPage` | Team page | Stable |
| `jira:projectSettingsPage` | Per-project settings, escalation ladder, re-routing | Stable (template exists; reference page not re-read) |
| `trigger` on `avi:jira:updated:issue`, `avi:jira:created:issue`, with `filter.ignoreSelf: true` | Detect closing; detect hidden repeats | Stable |
| `scheduledTrigger`, interval `fiveMinute` (changed from `hour` on 22 Nov so the testing-only short wait and Try-it mode work in minutes; an idle run is two storage reads; max one fiveMinute trigger per app, https://developer.atlassian.com/platform/forge/limits-scheduled-trigger/) | Ask, remind, escalate | Stable. May fire twice; not retried on failure |
| `jira:entityProperty` | Makes check status searchable in Jira | Stable |
| `rovo:agent` + `action` (GET only) | Tier 3.5 | Agent stable |
| `rovo:mcp` | Tier 3.6 | **Preview** |
| `jiraServiceManagement:portalRequestDetailPanel` | Stretch S3 | Stable module; customer behaviour unverified |

## 8. Scopes (least privilege)

| Scope | Why it is needed |
|---|---|
| `read:jira-work` | Receive ticket events; read status, reporter, type, project lead |
| `write:jira-work` | Post the question as a comment; reopen; create a follow-up or root-cause ticket; write the searchable property |
| `storage:app` | Store checks, history and settings |

Not requested: user profile scopes, admin scopes, Confluence scopes, any external
address. Stretch S1 would add `read:graph:*` scopes and need an organisation admin
to install, which is one more reason it is stretch.

Every added scope must be justified in this table before it goes in the manifest.

## 9. Data model

Stored with Forge storage (`@forge/kvs`), inside Atlassian.

**check** - one per closed ticket being followed up
| Field | Meaning |
|---|---|
| issueId, issueKey, projectId | Which ticket |
| issueType, component | Used for timing and grouping |
| requesterId, fixerId | Account IDs only. No names or emails |
| fixerKind | person / agent / unknown. Used for feature 2.9 |
| whatFixedIt | One line from the fixer, only if stretch S1 is built |
| closedAt, dueAt, askedAt, remindedAt, answeredAt | Timestamps |
| state | waiting / asked / confirmed / failed / partly / unconfirmed / skipped |
| bounces | How many times this ticket has failed |
| level | Current escalation level (1-3) |
| lastActivityAt | For escalate-on-silence |
| workaround | true if the fixer marked it a workaround |
| linkedRepeatOf | Ticket key, when the hidden-repeat detector linked it |

**event** - the history, append-only
| Field | Meaning |
|---|---|
| seq, at | Order and time |
| issueId, kind, actorId | What happened, to which ticket, by whom ("app" for automatic steps) |
| detail | Small structured data (old level, new level, answer) |
| prevHash, hash | Each record carries a fingerprint of the one before it |

**settings** - one per project: enabled, wait days per issue type, reminder gap,
silence days, escalation ladder, stand-ins, skip rules.

**Also on the ticket itself:** a small property (state, bounces, level) indexed so
people can search in Jira, for example "all tickets whose fix failed".

Free-text notes are posted as a normal Jira comment, so they follow Jira's own
permissions and are not copied into app storage. (Private answers, stretch S2,
would be the exception.)

Retention: check and event records expire after one year (the platform maximum).

Exact entity and index declarations are to be confirmed against the "Defining
entities" docs during the walking skeleton. **[Not yet verified]**

## 10. Security notes

**Who may do what**
- Only the requester may answer "is it still fixed?". The backend reads the
  ticket's reporter from Jira itself and compares it with the account ID Forge
  supplies for the caller. It never trusts an account ID sent by the screen; a
  ticket id sent by My confirmations only finds the record, and a refused call
  gets the error only, never the ticket's data. (The stand-in of 2.6 is not built.)
- "Same problem as X?" may be answered by the new ticket's reporter or by anyone
  Jira says may edit it (asked as the user).
- Only project admins may change settings, the ladder, or re-route. Checked on the
  backend against Jira's permission API, not just hidden in the UI.

**Running as the app**
- The triggers and the 5-minute clock (scheduledTrigger `fiveMinute`) have no
  user, so they run as the app. They only touch tickets in projects where the app
  is switched on (Try-it samples excepted).
- Some steps a person starts also write as the app, each only after a backend
  check of that person's right (see the src/jira.js header):
  - `answer`: the comment, the reopen, the follow-up ticket and its link run as
    the app, because the requester often may not reopen or comment on the
    ticket; `applyAnswer` first checks the caller is the stored requester.
  - `answerRepeat`: the link and the comment run as the app, after the
    reporter-or-edit-rights check.
  - `reroute`: the comment runs as the app, after the project-admin check.
  - `tryItNext`: the clock's own step, on a Try-it sample only (refused on any
    other ticket).
- Reads for the screens and the Rovo actions (summaries, permissions, issue
  types, ticket status) and Try-it's create / assign / close run as the user, so
  Jira applies that person's permissions.
- There is no "ask now" on real tickets (removed, BUG-036).

**History you can trust**
- The history is append-only. No function exists to edit or delete a record.
- Each record includes a fingerprint (SHA-256) of the previous one. A verify
  function recomputes the chain and reports any break.
- Honest limit: this is tamper-**evident**, not tamper-proof. It shows that
  something was changed; it cannot stop a platform administrator.

**Being a good citizen**
- The app ignores events caused by its own actions (`ignoreSelf`), so it cannot
  loop.
- The 5-minute clock is safe to run twice: each step checks the record's state first.
  A ticket Jira says is gone (404) is finished; any other Jira failure waits 15
  minutes before the next try, so a few broken tickets cannot block the queue.
- Caps: at most 20 tickets processed per clock run. There is no per-person weekly
  cap on questions (not built): each closed ticket is asked once plus one reminder.

**AI safety**
- Agent and MCP actions are read-only (`GET`).
- Action inputs can be invented by the model, so they are never used for
  permission decisions. The caller's identity comes from Forge.
- The agent receives numbers, ticket keys and categories. Requester notes are
  free text written by users and are passed as quoted data, never as instructions.

**Data**
- Account IDs only. No names, emails or passwords stored.
- No secrets in code. No external network calls, so nothing leaves Atlassian.
- No request logging of whole objects (the hello-world `console.log(req)` goes).

## 11. How we will know it works

- Unit tests for the pure logic: timing, escalation decisions, repeat detection,
  the history chain. Run with Node's built-in test runner, no extra packages.
- A written end-to-end checklist run on a clean site before the demo video.
- Try-it mode doubles as the judge's test path.

## 12. Submission fit

- **Technology requirement:** built on Forge; integrates Jira; adds Rovo (agent)
  and MCP.
- **Theme:** "Ship with confidence" - confidence that what was shipped worked.
- **Category:** recommend **Apps for Business Teams** (service work in any
  department; far fewer entries seen there). Software Teams is the alternative.
  Decide at submission.
- **Bonus prizes:** Best Agents and Best Atlassian MCP fit naturally. Teamwork
  Graph only if stretch S1 lands. Marketplace: decide at feature freeze.

## 13. Open questions and risks

| # | Item | When it gets answered |
|---|---|---|
| 1 | Does the demo site have Rovo? Without it, 3.5 and 3.6 cannot be shown | Week 1 |
| 2 | Exact storage entity and index syntax | Walking skeleton |
| 3 | Can an app comment mention reliably notify the requester? | Walking skeleton |
| 4 | Atlassian's Surveys feature: can it tie an answer to a ticket? Not documented | Test on the demo site in week 1 |
| 5 | A judge says "a Jira rule can do this" | Answered by Tier 2 and 3, and by the demo's first minute |
| 6 | Name clash: is "StillFixed" already an app? | Before the app is created |
| 7 | People ignore the question | One click, asked once, weekly batch page |
| 8 | Can the app tell that a ticket's owner is an AI agent? Not verified. Fallback: the admin lists agent accounts | Walking skeleton |
| 9 | Rejected on purpose: ranking individual people by failed fixes. It would stop honest answers. Team-level numbers only | Decided |

## 14. What "done" means

A person on a fresh Jira site can install the app from a link, press Try-it mode,
and within two minutes see: a ticket close, the question appear, a "No" reopen the
ticket, an ignored reopen climb the ladder, a new ticket get recognised as the same
problem, and the team page show the numbers.
