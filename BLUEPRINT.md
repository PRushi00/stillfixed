# StillFixed - Project Blueprint

Written 15 November 2026. One document that covers the whole project from start to
submission. Detail lives in `SPEC.md` (what we build) and `PLAN.md` (when).

Labels used: **[DONE]** built and seen working, **[PLANNED]** agreed but not built,
**[VERIFIED]** read in an official source, **[UNVERIFIED]** from a summary or
another entrant, not the official page.

---

## 1. The project in one page

**Name:** StillFixed. Tagline: *every fix comes with a warranty.*

**The problem.** Teams count work as finished when a ticket closes. Nobody goes back
to check the problem really went away. Failed fixes stay hidden and come back as new
tickets.

**The idea.** Some days after a ticket closes, ask the person who raised it one
question: "Is it still fixed?" If the answer is no, reopen it and make sure someone
deals with it.

**Who it is for.** Any team that does work for someone else and tracks it in Jira:
IT help desks, HR, facilities, finance, software teams.

**The contest.** Atlassian Codegeist 2026, on Devpost. Build an app on Atlassian's
Forge platform. Internal deadline Sunday 20 December 2026. Official deadline
Wednesday 23 December, 1:30 AM IST. Nothing can be edited after that.

**Where we are today.** The app exists, is installed on a test site, and its first
real piece works: it notices a ticket closing and starts a warranty.

---

## 2. What the app does

### 2.1 Works today [DONE]

| What | How you can see it |
|---|---|
| Notices when any ticket is resolved, cancelled or declined | Log line `decision=start-warranty` |
| Stores a warranty record for that ticket, due 7 days later | Stored in Forge storage |
| Shows the status on the ticket | Panel: "Under warranty" and the date |
| Ignores old closed tickets that are merely edited | Log line `decision=skip (closed-earlier)` |
| 7 automated tests for the decision logic | `npm test` |

### 2.2 Still to build [PLANNED]

**Ask (weeks 1-2)**
- Ask "Is it still fixed?" on the ticket, with one-click Yes / No / Partly.
- "No" reopens the ticket with the person's note.
- Wait time depends on the kind of work.
- One reminder, then mark "unconfirmed". Never nag.
- A page listing everything waiting for my answer.
- Per-project settings.

**Act (week 3)**
- Count how many times a ticket's fix has failed.
- Escalation ladder: second failure goes to the project lead, third to a chosen person.
- Escalate on silence: a reopened ticket nobody touches climbs by itself.
- An admin can re-route a failed fix to a different team.
- A history that shows tampering.
- Team page with the numbers.
- People and AI agents shown side by side.

**Learn (week 4)**
- Hidden-repeat detector: spots the same problem coming back as a new ticket.
- Repeat offenders: groups fixes that keep failing into one root-cause ticket.
- "Fixed" or "workaround only" marker.
- Estimated time lost to fixes that did not hold.
- A Rovo assistant that answers "which fixes did not hold this month?"
- The same questions available to outside AI tools (MCP).
- Try-it mode: sample tickets and a fast clock, so a judge sees it all in 2 minutes.

**Stretch, only if ahead on 3 December**
- "What actually worked last time" shown on similar new tickets.
- Private answers. Answering from the customer portal.

### 2.3 On purpose, not building
Predicting failures, AI deciding root causes, satisfaction surveys, email or Slack
integrations, custom visual design, ranking individual people.

---

## 3. How it works

```
A ticket closes
   -> Atlassian calls our watcher        (src/trigger.js)
   -> it reads the ticket from Jira
   -> plain logic decides                (src/logic/closure.js)
   -> a warranty record is saved         (src/storage.js)

Someone opens the ticket
   -> the panel asks our backend         (src/frontend/index.jsx)
   -> the backend reads the record       (src/resolvers/index.js)
   -> the panel shows the status
```

| File | Job |
|---|---|
| `manifest.yml` | The wiring: what the app adds to Jira, which code runs, which permissions it has |
| `src/trigger.js` | Runs on every ticket update |
| `src/logic/closure.js` | The decision, in plain JavaScript that can be tested without a site |
| `src/storage.js` | The only file that reads and writes stored data |
| `src/resolvers/index.js` | Backend functions the screen can call |
| `src/frontend/index.jsx` | The panel on the ticket |
| `test/closure.test.mjs` | The tests |

**How it knows a ticket just closed.** Jira records on every ticket the moment its
status last moved between "to do", "in progress" and "done". If a ticket is done and
that moment was within the last ten minutes, it was just closed.

---

## 4. The security story (for judges, and for a future CISO)

- **Two permissions only today:** read tickets, and use the app's own storage.
- **No data leaves Atlassian.** Forge itself reports the app as eligible for
  "Runs on Atlassian".
- **Identity comes from Atlassian, never from the screen.** Anything a screen sends
  can be faked.
- **The screen gets the minimum:** a status and two dates. Account IDs stay on the server.
- **Only the person who raised a ticket may answer for it.** [PLANNED]
- **History that shows tampering.** [PLANNED]
- **AI tools are read-only.** [PLANNED]
- **No names, emails or secrets stored.** Account IDs only.

---

## 5. Everything we must submit

### 5.1 Required

| # | Item | Source | Status |
|---|---|---|---|
| 1 | A working Forge app with a manifest and at least one module | Rules summary [UNVERIFIED] | Done, growing |
| 2 | **Installation link** that works on a judge's own site | Rules summary [UNVERIFIED] | Not yet. Needs a production deploy |
| 3 | **Setup instructions** for the judge's site | Rules summary [UNVERIFIED] | Not written |
| 4 | **Demo video**, under 5 minutes, public on YouTube | Rules summary [UNVERIFIED] | Not recorded |
| 5 | **Text description** of features and functionality | Rules summary [UNVERIFIED] | Not written |
| 6 | Explanation of how it meets the technology requirement | Rules summary [UNVERIFIED] | Not written |
| 7 | **Category** selection (one of three) | Rules summary [UNVERIFIED] | Leaning Business Teams |
| 8 | **Bonus prize** selections, each with a written justification | Rules summary [UNVERIFIED] | Agents and MCP planned |
| 9 | Everything in English | Rules summary [UNVERIFIED] | Yes |

### 5.2 Slides / PPT: not required this year

No source for Codegeist 2026 asks for a slide deck. An **older edition (Codegeist
Unleashed, 2023) did** ask for Google Slides and team photos, which is probably
where the memory of "a PPT" comes from. **[UNVERIFIED]** for 2026: check the
submission form itself when you open it.

A title card and a closing card inside the video are worth having. That is the only
"slide" work planned.

### 5.3 Likely asked for by the Devpost form (standard fields)

| Field | Notes |
|---|---|
| Project name | Up to about 60 characters |
| Short pitch | Up to about 200 characters |
| Thumbnail image and screenshots | 3 to 5 clear screenshots |
| "Built with" tags | Forge, Jira, Rovo, JavaScript, UI Kit |
| Links | Install link; public code link if we choose to share one |
| App ID | A forum post from an earlier year says to include it [UNVERIFIED] |

### 5.4 Still unknown
The official rules page blocks my reading tools. Before submitting, you open
`https://codegeist2026.devpost.com/rules` and the submission form, and we check
every field against this list.

---

## 6. The demo video

**Rules:** under 5 minutes; public on YouTube; shows the real app working; no
copyrighted music; no other companies' logos. One entrant's notes say judges may
stop watching after 3 minutes, so the whole story must land in the first 3.

**What it must make a judge understand, in this order**
1. The problem, in one sentence, with one real person.
2. The app solving it, live, with no slides.
3. Why it can be trusted.
4. Why Atlassian's own tools do not already do this.

**Timed plan**

| Time | On screen | Said |
|---|---|---|
| 0:00-0:15 | Title card: StillFixed, every fix comes with a warranty | "Teams close tickets. Nobody checks the problem actually went away." |
| 0:15-0:35 | A closed printer ticket; the same person raising a new one days later | "Ravi's printer was fixed on Monday. On Thursday it broke again. He did not reopen the ticket. He just gave up." |
| 0:35-1:15 | Close a ticket. Panel shows Under warranty. Fast-forward. The question appears | "StillFixed gives every fix a warranty. When it runs out, it asks one question." |
| 1:15-1:45 | Click No. The ticket reopens by itself with the note | "One click. No new ticket, no starting over." |
| 1:45-2:15 | The reopened ticket is ignored. It climbs to the lead, then the manager | "If nobody acts, it does not quietly die. It climbs." |
| 2:15-2:45 | Team page: fixed 81%, came back 9%. People versus AI agents | "Now the team can see which fixes hold, including the ones done by AI agents." |
| 2:45-3:00 | The new ticket recognised as the same problem | "And it catches the repeats that normal counts miss." |
| 3:00-3:40 | Ask the Rovo assistant a question | "Ask it what keeps coming back, and why." |
| 3:40-4:10 | The two permissions; "Runs on Atlassian"; history check | "Two permissions. Nothing leaves Atlassian. Every answer is on the record." |
| 4:10-4:30 | Closing card: name, tagline, install link | "StillFixed. Because closed does not mean fixed." |

**Recording rules for ourselves**
- Record only real behaviour. Showing a feature that does not work risks disqualification.
- Use Try-it mode so nothing has to wait seven real days.
- Zoom the browser so text is readable on a small screen.
- Before recording: clear the terminal, close other tabs, hide bookmarks.

---

## 7. The written submission

**Project name (draft):** StillFixed - every fix comes with a warranty

**Short pitch (draft):** StillFixed asks, days after a ticket closes, whether the
fix really held. If not, it reopens the ticket and escalates until someone acts.

**Description, section by section**

| Section | What it should say |
|---|---|
| Inspiration | The problem, named: failure demand. The evidence. A real-feeling story |
| What it does | The loop in four verbs: ask, reopen, escalate, learn |
| How we built it | Forge, UI Kit, triggers, scheduled jobs, storage, Rovo agent, MCP. Plain logic separated and tested |
| Challenges | The undocumented event shape and how we designed around it. The login problem on Windows |
| Accomplishments | Zero data leaving Atlassian. Two permissions. Tests. Works on any Jira project |
| What we learned | Forge itself; checking whether a flagged weakness is reachable before acting |
| What is next | The stretch items |

**How it meets the technology requirement:** built on Forge; integrates Jira (panel,
triggers, REST); adds a Rovo agent and MCP tools.

**Why not just Atlassian's own tools:** their survey asks "were you satisfied?" at
the moment of closing, only on paid service desks, and an admin must wire it up by
hand. StillFixed asks later whether the fix held, on any project, with one click,
and acts on the answer.

**Bonus justifications:** one short paragraph each for Best Agents and Best MCP App,
naming the exact modules used and what a user can do with them.

---

## 8. Setup instructions for judges (outline)

1. Open the install link and pick a Jira site where you are an admin.
2. Approve the permissions (listed with one line each on why).
3. Open any project and press **Try it** on the StillFixed page.
4. Follow the three sample tickets the app creates.
5. For the assistant: the site needs Rovo switched on.
6. For outside AI tools: an admin switches on external access in Atlassian
   Administration. Exact steps to be written once tested.

These must be tested on a completely clean site before the video is recorded.

---

## 9. Category and bonus prizes

| Choice | Decision | Why |
|---|---|---|
| Category | Apps for Business Teams (alternative: Software Teams) | Service work in any department; far fewer entries seen there |
| Best Agents | Enter | The assistant is a natural part of the app |
| Best Atlassian MCP | Enter | Same tools, exposed to outside AI assistants |
| Best Teamwork Graph | Only if the stretch item is built | Not natural otherwise; do not force it |
| Best Marketplace app | Decide on 10 December | Needs identity and tax details; your decision |

One submission can win at most one main prize and one bonus prize.

---

## 10. Start-to-end checklist

**Setup**
- [x] Research the platform, the competition and the idea
- [x] Choose the problem and agree the spec and plan
- [x] Create the app and get a test site
- [x] First piece working on a real site

**Build**
- [ ] Walking skeleton complete: ask, answer, "No" reopens (by 22 Nov)
- [ ] Ask tier complete (by 29 Nov)
- [ ] Act tier complete (by 6 Dec)
- [ ] Learn tier done or cut; feature freeze (10 Dec)

**Package**
- [ ] Deploy to production and create the install link
- [ ] Install on a clean site using only the written instructions (by 15 Dec)
- [ ] Record the demo video (by 15 Dec)
- [ ] Take 3-5 screenshots
- [ ] Write the Devpost text (by 17 Dec)
- [ ] Hostile-judge review

**Submit**
- [ ] You read the live rules page and the form, and we check every field
- [ ] You confirm you meet the eligibility rules
- [ ] You submit (18-20 Dec). I draft everything; I never press submit

---

## 11. Risks to keep in view

| Risk | What we do about it |
|---|---|
| A judge thinks Jira's own rules can do this | The demo states the difference in its first minute |
| The install link fails on a judge's site | Clean-site test is a hard gate before the video |
| Rovo is missing on a judge's site | The core app works without it; instructions say so |
| Running out of time | Tiers and kill criteria in `PLAN.md`; nothing half-built ships |
| Warnings in Atlassian's own packages | Never run `npm audit fix`; re-check before submitting |
| The login workaround leaks a token | Token only at the hidden prompt; never in a command, chat or screenshot |
| The rules were never read first-hand | You open the live page before submitting |

---

## 12. Where things are

| What | Where |
|---|---|
| The app | `C:\Users\nanda\dev\stillfixed` |
| Test site | `https://one-atlas-bpbr.atlassian.net` (until 11 Feb 2027) |
| What we build | `SPEC.md` |
| When, and what gets cut | `PLAN.md` |
| Rules for working together | `CLAUDE.md` |
| Research | `notes/` |
