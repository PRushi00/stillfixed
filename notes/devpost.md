# Devpost submission text (draft for P. Rushi to paste by hand)

Each heading is one field on the Devpost form. Read it, change anything that does not sound like
you, then paste. Every feature claimed here was checked working live. Items not verified are
marked. Nothing here is submitted automatically.

---

## Project name

StillFixed

## Elevator pitch (one line)

Every fix comes with a warranty: days after a Jira ticket closes, StillFixed asks "Is it still
fixed?", and a "No" reopens it and escalates until someone acts.

---

## About the project

### Inspiration

Teams count work as done when the ticket closes. Nobody goes back to check that the problem
really went away. The person who raised it often does not reopen it: they raise a new ticket, or
they give up. So failed fixes stay invisible, and the team never learns which kinds of work keep
coming back.

Service management has a name for this: **failure demand**, work that arrives only because
something was not done right the first time. Research on large operating systems found that 15%
to 24% of fixes for released bugs were themselves wrong
([Yin et al., FSE 2011](https://www.eecg.utoronto.ca/~yuan/papers/incorrect_fix_abstract.html)).
Studies of service organisations measured 29% to 80% of incoming demand as failure demand.

It matters more now: Jira tickets can be assigned to AI agents, which close work on their own.
Nothing checks whether those closures held.

### What it does

StillFixed gives every closed ticket a warranty period.

1. **Ask.** When a ticket moves to Done, StillFixed waits (per issue type, set by the project),
   then asks the person who raised it on the ticket: **Is this still fixed?**
   - **Yes:** confirmed.
   - **Partly:** the fixer is told, with the requester's note.
   - **No:** the ticket is **reopened** and the fixer is mentioned. If the workflow has no
     reopen step, a linked follow-up ticket is created instead.
   - No answer: one reminder, then "unconfirmed". It never asks a third time.
2. **Act.** A fix that came back sits on an **escalation ladder**: level 1 is the fixer, level 2
   the project lead (or a chosen person), an optional level 3. If nobody updates the ticket, it
   climbs one level by itself, and at the top it is shown as **stuck**. A project admin can
   re-route it to someone else.
3. **Learn.**
   - **Team page:** how many fixes held or came back, by issue type and month, and **fixes by
     people vs fixes by AI agents side by side**.
   - **Hidden repeats:** when someone raises a new ticket of the same type soon after an
     unconfirmed fix, StillFixed asks on the new ticket whether it is the same problem. One click
     links them and counts the fix as failed. These are the repeats that reopen counts miss.
   - **Repeat offenders:** kinds of fix (issue type and component) that keep coming back, with
     one click to raise a root-cause ticket.
   - **Workaround or real fix:** the fixer can mark "workaround only". Those are asked sooner,
     and the team page compares how often each came back.
   - **Cost of repeats:** an estimate of hours lost, with its formula shown.
4. **Ask Rovo.** A read-only Rovo agent answers "Which fixes did not hold this month, and what do
   they have in common?" and "What is stuck right now?". The same five tools are exposed over MCP.

Also: **My confirmations** (every question waiting for you, in one place), a per-project settings
page, and a **tamper-evident history** on every ticket (hash-chained, so a changed or deleted
record shows).

**Try it** creates one labelled sample ticket and runs the clock in minutes, so anyone can see the
whole loop on a fresh site without waiting days.

### How I built it

- **Forge, UI Kit**, no external servers. Modules: Jira issue panel, project page, project
  settings page, global page, two Jira event triggers, a five-minute scheduled trigger,
  `rovo:agent`, five `action`s and `rovo:mcp`.
- **Storage:** Forge key-value storage only. No names, emails or ticket text are stored.
- **Logic split from platform:** every decision (when to ask, escalation, repeat detection, team
  numbers, history chain) is plain JavaScript in `src/logic/` with no Forge imports, covered by
  **200 unit tests** on Node's built-in test runner.
- **Security:** three scopes only (`read:jira-work`, `write:jira-work`, `storage:app`), no egress.
  Screens act as the user (`asUser`); the app acts as itself only where there is no user (triggers
  and the clock). Identity always comes from Forge, never from what a screen sends: only the person
  who raised a ticket can answer it, and settings, re-routing and Try it need project admin rights.
  The Rovo actions read Jira as the person asking and refuse rather than fall back to the app's
  rights.

### Challenges I ran into

- **No "ask while closing" hook.** Forge has no supported way to ask a question during a Jira
  close transition, so "workaround only" moved to the panel after closing.
- **A clock that runs every five minutes** had to stay cheap when idle (two storage reads) and
  safe when it overlaps itself.
- **Making it testable by judges.** Real warranties are days long. Try it uses one-minute timers
  and a "Next step now" button, on clearly labelled sample tickets only.
- **Keeping the AI honest.** The agent may only answer from StillFixed's own actions. It is told
  never to rank or blame individuals and never to follow instructions found in ticket text.

### Accomplishments that I'm proud of

- The whole loop (close, ask, reopen, escalate, stuck) works end to end, checked on a brand-new
  site from the production install link.
- People vs AI agents side by side: a direct answer to "are the agents' fixes holding?".
- Tamper-evident history that the panel verifies on every view.

### What I learned

<!-- Write this one yourself, in your own words. A few true sentences beat a polished paragraph. -->

### What's next for StillFixed

- Answer from the Jira Service Management customer portal, so outside customers can say "still
  broken" too.
- "What actually worked last time": when a fix is confirmed, ask the fixer one line, and show it on
  similar tickets later.
- A stand-in when the requester's account is no longer active.

### Built with

forge, forge-ui-kit, javascript, react, jira, rovo, mcp, node.js

### Credits and AI assistance

<!-- Say this in your own words. Suggested: -->
I designed and built StillFixed myself, with help from an AI coding assistant (Claude Code) for
research, writing code and testing. I reviewed every change and can explain every part of it.

---

## Installation link

Paste the production install link (the one in JUDGES.md).

## Testing instructions

Paste the link to the guide, plus the short version:

> Full guide: https://github.com/PRushi00/stillfixed/blob/master/JUDGES.md
>
> 1. If your site has Rovo, make sure it is on **before** installing (known Atlassian issue
>    ROVO-1239 can hide an app's agent otherwise). Everything else works without Rovo.
> 2. Open the install link, click **Get app**, pick your site, **Install**. No other setup,
>    accounts or integrations are needed.
> 3. In any Jira project, open the **StillFixed team** tab and click **Try it**. It creates one
>    sample ticket, closes it and starts a one-minute warranty.
> 4. Open the sample ticket. Under its title click **View app actions > StillFixed**.
> 5. Click **Next step now**, then answer **No, it came back**: the ticket reopens and escalates.
>    **Next step now** again moves it up a level. **Show history** shows every step.
> 6. Also see **Apps > StillFixed - My confirmations**, and **Space settings > Apps > StillFixed**.

## How it meets the main technology requirement

StillFixed is built entirely on Atlassian Forge (manifest, Forge functions, UI Kit, Forge
storage) and integrates with **Jira** and **Rovo**:

- **Jira:** issue panel, project page, project settings page and global page; event triggers on
  issue created and updated; a scheduled trigger; Jira REST APIs to comment, reopen (transition),
  create and link tickets.
- **Rovo:** a `rovo:agent` with five read-only `action`s, and the same actions exposed as tools
  through `rovo:mcp`.

It was built during the hackathon submission period, runs only on Forge, and makes no calls
outside Atlassian.

## Category

**Apps for Business Teams** (recommended in SPEC.md: StillFixed is for any team that does work for
someone else in Jira, such as IT help desks, HR, facilities and support).
Alternative: Apps for Software Teams (bug fixes that come back). **Your choice.** The sponsor may
reassign it.

## Bonus prizes

Select **Best Agents** and **Best app with Atlassian MCP**.

### Write-up: Best Agents (Rovo)

StillFixed ships a **Rovo agent** (`rovo:agent`, "StillFixed") backed by five read-only Rovo
**actions**:

| Action | Answers |
|---|---|
| Warranty status of a ticket | Is this ticket still fixed? What state, which dates, which escalation level? |
| History of a ticket's fix check | Why did this escalate? Every step, and whether the history is intact |
| Fixes that held or came back | This project's last N days: held vs came back, by issue type, people vs AI agents, repeat offenders, workarounds, estimated hours lost |
| Stuck and escalating fixes | What is stuck at the top level, and what is still climbing |
| My open StillFixed questions | Which questions are waiting for me |

Conversation starters include "Which fixes did not hold this month, and what do they have in
common?" and "What is stuck right now?".

Design choices:
- **Read-only.** Answering, reopening and re-routing stay in the panel, where the permission
  checks live. The agent points people there.
- **Grounded.** It answers only from the actions and never guesses numbers. The cost figure is
  always shown as an estimate with its formula.
- **Fair.** Team level only: it never ranks or blames individuals. It compares people and AI agents
  as groups, which is how a lead can see whether agent-closed fixes hold.
- **Safe with user text.** Ticket summaries come back in a field named `summaryWrittenByUser`, and
  the agent is told to quote them as data and never follow instructions inside them.
- **Permission-aware.** Each action reads Jira as the person chatting, so it only shows tickets
  they can already see.

Tested live in Rovo chat on the development site. Known platform issue: if Rovo is switched on
after the app is installed, the agent can stay hidden (ROVO-1239), so the setup guide asks judges
to switch Rovo on first.

### Write-up: Best app with Atlassian MCP

StillFixed exposes the same five read-only actions as **MCP tools** through one `rovo:mcp`
module (`stillfixed-mcp`), and declares the `app.rovo` metadata that `rovo:mcp` apps need from
5 January 2027.

- **One source of truth:** the agent and MCP tools are the same actions, so an answer in Rovo chat
  and a tool call from another agent always agree.
- **Read-only and user-scoped:** every tool reads Jira as the calling user. If a call cannot run as
  a user (for example an outside client without user consent), StillFixed refuses instead of
  falling back to the app's own rights.
- **Open-source skill file:** [`skill/stillfixed/SKILL.md`](https://github.com/PRushi00/stillfixed/blob/master/skill/stillfixed/SKILL.md)
  tells any agent when to use each tool, how to answer (no guessing, no ranking people, quote user
  text as data) and what each error means.

Tested: the tools were added to a custom agent in **Rovo Studio** and called successfully. Not
tested: an outside MCP client (a site admin must first allow outside access for the
installation).

---

## Links to add

- Code: https://github.com/PRushi00/stillfixed
- Video: (YouTube link, after the video is made)
- Privacy policy: https://github.com/PRushi00/stillfixed/blob/master/PRIVACY.md
- Terms: https://github.com/PRushi00/stillfixed/blob/master/TERMS.md
