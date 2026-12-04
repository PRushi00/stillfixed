# 03 - Candidate problems (Phase 3)

Written 2026-11-13. Nothing is chosen yet. The choice is the user's.
Labels: **[FACT]** read on a linked page, **[VENDOR]** a number from a company that
sells a related product (treat as indicative), **[JUDGMENT]** my opinion,
**[UNKNOWN]** not verified.

Problem statement format: **who** has it, **what** they struggle with, **what they do
today**, **what it costs**.

Scores are 1-5 against the five judging criteria (each worth 20%).

---

## A. Nobody owns the vulnerability  (Apps for Software Teams)

**Problem.** A security lead at a mid-size software company gets security findings
as Jira issues. Nobody is clearly the owner, so they chase people over chat, and
fixes sit for weeks.

**How we know it is real.**
- 38% of 300 IT/security leaders said remediation ownership "depends" or is unclear;
  only 18% said the team that finds a problem can fix it without involving others.
  [VENDOR: Vicarius 2026 survey, via Help Net Security]
- High/critical application vulnerabilities took about 55 days to fix on average in
  2025. [VENDOR: Edgescan]

**Today.** Scanner connectors (ArmorCode, AppSOC, Edgescan...) create the tickets,
then stop. Assignment is a spreadsheet plus chat.

**What we would build.** On each security issue, a panel suggests the owner and says
why (component lead, who fixed the last similar issue, their team), sets a fix-by
date from severity, and assigns in one click. A project page lists unowned and
overdue items. A Rovo agent answers "what is overdue and who owns it".

**Bonus fit.** Agents, MCP, Teamwork Graph (people, teams, work items) - all natural.

| Tech | Design | Impact | Innovation | Presentation | Total |
|---|---|---|---|---|---|
| 4 | 4 | 4 | 3 | 4 | 19 |

- Feasibility (solo, 5 weeks): medium. Owner suggestion depends on data we may not have.
- Biggest risk: Teamwork Graph may hold little useful data on a demo site. Fallback is
  Jira-only signals, which weakens the Teamwork Graph story.
- Learn first: Teamwork Graph curated queries; Jira issue and component REST APIs.
- Demo story: Priya, a security lead, opens Monday's list: 40 findings, 22 with no
  owner. She clicks one, sees "suggested owner: Arjun, because he fixed the last three
  issues in this component", assigns it, and the fix-by date appears. She asks the
  agent what is overdue and gets five names.
- First 30 seconds: a list of security tickets with "Unassigned" down the whole column.
- Why it would NOT win: it is still "context in, recommendation out", the same shape
  as the crowd. Vulnerability management sounds like big-vendor territory. Software
  Teams is the most crowded category.

Sources:
- https://www.helpnetsecurity.com/2026/07/16/ciso-vulnerability-remediation-gap/
- https://marketplace.atlassian.com/apps/1231986/armorcode-connect

---

## B. The fix from the last incident never happened  (Apps for Software Teams)

**Problem.** After an outage, an engineering team writes a postmortem page with
action items. The items are forgotten in the document, and the same incident
happens again.

**How we know it is real.**
- One informal analysis of 200 incident postmortems: 43% were repeats or preventable
  by an earlier postmortem's actions. [Informal blog analysis, method not published]
- One team reported 15% action-item completion when items lived in documents.
  [Anecdote]
- Evidence here is weaker than for A and C.

**Today.** Action items live in a Confluence page. Jira Service Management has some
built-in post-incident review linking. **[UNKNOWN]** how much it already covers.

**What we would build.** Read postmortem pages, turn each action item into a tracked
Jira issue with owner and due date, show completion per incident, and when a new
incident opens, warn: "similar incident on 3 March; 2 of its 5 fixes are still open".

**Bonus fit.** Agents, MCP, Teamwork Graph (page - issue - incident links).

| Tech | Design | Impact | Innovation | Presentation | Total |
|---|---|---|---|---|---|
| 4 | 3 | 4 | 3 | 5 | 19 |

- Feasibility: low-medium. Reading free-form Confluence pages reliably is hard.
  "Similar incident" matching without our own AI model is weak.
- Biggest risk: Atlassian's own product may already do half of it.
- Learn first: Confluence page format (ADF), JSM incident APIs.
- Demo story: an outage at 2 a.m. The on-call engineer opens the incident and sees
  "this happened in March; the fix was never done". The team lead opens the
  scoreboard: 31% of postmortem actions completed. One click turns the rest into
  tracked work.
- First 30 seconds: a postmortem page with five unticked action items, dated eight
  months ago.
- Why it would NOT win: sits next to the crowded "decision drift" group; fragile
  parsing could break in a judge's hands.

Source: https://aws.plainenglish.io/we-analyzed-200-production-incident-postmortems-heres-what-we-found-12d7b7f324b7

---

## C. Security exceptions that never expire  (Apps for Specialized Industries - regulated companies)

**Problem.** A security or compliance manager at a regulated company (bank, fintech,
health) approves "exceptions" - for example "we cannot patch this server until
March". Approvals happen in email and spreadsheets, exceptions never expire, and at
audit time nobody can show who approved what.

**How we know it is real.**
- Practitioner guides say PCI DSS, HIPAA, ISO 27001 and SOC 2 all expect documented,
  approved decisions on control gaps, with a named approver. [Vendor guides, not the
  standards themselves]
- Named as the most common audit finding in this area: expired exceptions still
  treated as active. [VENDOR guide]
- Large security tools (Rapid7, ArmorCode) each have their own exception feature,
  which shows the need is real. [FACT: their docs exist]

**Today.** Email approvals and a spreadsheet. Or an exception feature locked inside
one expensive scanner, away from where the work is tracked.

**Existing Atlassian apps.** One Marketplace search found general risk registers
(SoftComply, LiveRisk, GRC) and access-review tools, but **no app for security
exceptions with approval and expiry**. One search is not proof. Check again before
committing. A standalone product called "Security Risk and Exception Manager" exists
outside Atlassian. [FACT: site exists; not examined]

**What we would build.** A "Request exception" button on any Jira issue: reason,
what protects us meanwhile, who accepts the risk, expiry date. The named approver
approves. A daily check flags and reopens expired ones. A register page lists all
exceptions and exports an evidence pack for auditors. A Rovo agent answers "which
exceptions expire this month" and "show me the evidence for this one".

**Bonus fit.** Agents and MCP are natural. Teamwork Graph is **not** natural here.
Do not force it.

| Tech | Design | Impact | Innovation | Presentation | Total |
|---|---|---|---|---|---|
| 3 | 4 | 4 | 3 | 4 | 18 |

- Feasibility: high. Storage, a daily scheduled job, forms and tables. All stable
  Forge features. No dependence on preview features for the core.
- Biggest risk: judges see "a form with a table". Tech score is the tie-breaker and
  this idea is the plainest technically.
- Learn first: Forge storage, scheduled triggers, Jira issue panel and project page.
- Demo story: an auditor asks Meera, a compliance manager at a fintech, to prove who
  approved leaving a server unpatched. Last year that took two days of email
  searching. Now she opens the register, filters, and exports the approval, the
  reason and the expiry in ten seconds. Then an exception expires on screen and the
  ticket reopens by itself.
- First 30 seconds: an inbox search for "exception approved" returning 214 emails.
- Why it would NOT win: lowest novelty feel; only two bonus categories; "regulated
  companies" as a Specialized Industry rests on one precedent (Compliant Workflows
  for Jira, 3rd place 2025).

Sources:
- https://www.v-comply.com/security-exceptions-vs-risk-acceptance/
- https://docs.rapid7.com/insightvm/working-with-vulnerability-exceptions/
- https://www.armorcode.com/blog/vulnerability-exceptions-management-why-the-goal-isnt-zero-exceptions
- https://marketplace.atlassian.com/apps/1216361/softcomply-risk-manager-for-product-risk-management

---

## D. Work left behind when someone leaves  (Apps for Business Teams - IT/HR)

**Problem.** When an employee leaves, IT switches off the account, but their open
tickets, pages and lead roles stay attached to a dead account. Work silently stalls.

**How we know it is real.**
- Atlassian's own community has repeated threads asking how to clean up after
  leavers. [FACT]
- 48-64% of former employees keep some access after leaving. [VENDOR surveys; about
  access in general, not Jira]

**Today.** Manual bulk edits in Jira. Confluence page ownership is harder.

**Existing Atlassian apps.** "Leaver Cleanup: Owner Reassignment for Jira" and at
least one Jira+Confluence offboarding app already do this. A Codegeist 2026 entry
("Handoff Brief") is nearby. **This space is taken.**

**What we would build.** Pick a person, see everything they own across Jira and
Confluence, reassign in bulk with a handover note.

**Bonus fit.** Agents, MCP, Teamwork Graph (very natural: everything around one person).

| Tech | Design | Impact | Innovation | Presentation | Total |
|---|---|---|---|---|---|
| 4 | 3 | 3 | 2 | 3 | 15 |

- Feasibility: medium-high.
- Why it would NOT win: existing apps do it; low novelty. Included mainly because it
  is the best Teamwork Graph fit.

Source: https://marketplace.atlassian.com/apps/1482306864/leaver-cleanup-owner-reassignment-for-jira

---

## Decision matrix

Weights are my judgment: half for the judges' score, the rest for things that decide
whether a solo newcomer can actually finish and stand out.

| Factor | Weight | A Owner | B Postmortem | C Exceptions | D Leavers |
|---|---|---|---|---|---|
| Judged score (total/25, scaled to 5) | 50% | 3.8 | 3.8 | 3.6 | 3.0 |
| Can one new Forge developer finish it | 20% | 3 | 2 | 5 | 4 |
| Few competitors (category + idea) | 15% | 3 | 2 | 5 | 2 |
| Bonus prizes it fits naturally | 10% | 5 | 5 | 3 | 4 |
| Uses the security background | 5% | 5 | 3 | 5 | 3 |
| **Weighted total** | | **3.70** | **3.25** | **4.10** | **3.15** |

## Recommendation: C, security exceptions that never expire

Why:
1. It is a **thing that does a job** (request, approve, expire, prove), like past
   winners, not another score.
2. Nobody in the 2026 sample is near it, and its category looks almost empty.
3. Lowest technical risk: the core uses only stable Forge features, so effort goes
   into polish.
4. It is real CISO-track work. The user can explain it to a judge with conviction.

Honest weaknesses:
1. It can look like "just a form". Design and demo must carry it.
2. Technological Implementation is the tie-breaker, and this is the plainest idea.
   It needs one piece of real engineering depth (for example a tamper-evident audit
   trail, or the agent/MCP tools verified from an outside client).
3. Only two bonus categories fit naturally.
4. My evidence for the problem comes from vendor guides, not a neutral survey.
5. Category fit rests on one precedent.
6. I have not proven no Marketplace app does this.

**Possible combination [JUDGMENT]:** A and C are two halves of one story. A
vulnerability gets an owner and a deadline (A); if it cannot be fixed in time, it
gets an approved, expiring exception (C). Build C first as the core. A's "fix-by
date" could be a later add-on, and would bring Teamwork Graph in naturally. Only if
ahead of schedule.

## Round 2 (same day): wider search

The user changed the brief: forget winning. The problem must be (1) unique - no
existing app, (2) real and important, (3) useful and reliable, (4) easy to build.
They also asked why only four problems, and wanted a wider look.

### Uniqueness test: 13 problems checked against the Atlassian Marketplace

| Problem | Existing app found? |
|---|---|
| Secrets / personal data in tickets | Yes, 8+ apps |
| Encrypted notes | Yes (2025 winner) |
| AI security review of tickets | Yes, 3 apps |
| Security questionnaire answers | Yes (Questionnaire Drafter) |
| Work left behind by leavers | Yes (Leaver Cleanup + another) |
| Shift handover | Yes (ShiftRelay, Passdown) |
| Jargon / acronym glossary in tickets | Yes (Smart Terms, Glossary for Jira) |
| Handover note when a ticket is reassigned | Partly (Handoff Receipt shows who held it, not why) |
| Reason when a due date slips | Yes, brand new (Change Context, 0 installs) |
| Only one person knows an area ("bus factor") | Not exactly (Component Steward and expert finders are adjacent) |
| **Security exceptions with approval and expiry** | **No** (2 searches; nearest are general approval tools) |
| **Reports from outside security researchers** | **No** (1 search) |
| **Student project teams: who did what** | **No** (1 search) |

Lesson [JUDGMENT]: the Marketplace has thousands of apps. Problems that are easy,
real and general are already solved. What is left is narrow: a specific audience
with a specific job. "Unique + important + easy" exists only in such niches.

"No app found" means not found in one or two searches. It is not proof.

### Survivor 1 - Security exceptions that never expire
Same as idea C above. Easiest build. Two searches found no dedicated app.

### Survivor 2 - Security reports from outsiders get lost
**Problem.** A small software company or open-source project receives an email from
an outside researcher: "I found a security hole in your product." There is no
process. The email sits in an inbox, the researcher gets no reply, and after weeks
they publish the flaw publicly - or never report the next one.

**How we know it is real.**
- One in four ethical hackers did not report a flaw they found because the company
  had no channel for it. [VENDOR: HackerOne, cited 2018 - old]
- Consumer Reports could not find a security contact, or got no response, at 23% of
  75 connected-device companies. [FACT: Consumer Reports; date not shown]
- Researchers say reports sent by email and social media are "frequently ignored or
  misunderstood". [Press report]
- Paid platforms (HackerOne, Bugcrowd) solve this for companies with budget. Small
  teams have nothing.

**What we would build.** A report desk inside Jira: log the report, start the clocks
(reply within 3 days, decide within 7, fix or publish by day 90), ready-made replies
so the researcher is never left in silence, a credit list of thanked researchers,
and a page showing every report and how close each is to its deadline.

**Easy?** Yes at its core: a form, dates, templates, a list. All stable features.
**Bonus fit.** Rovo agent (draft the reply, summarize where each report stands) and
MCP are natural. Teamwork Graph is not.
**Category.** Software Teams.
**Weak points.** Evidence is old or from vendors. Theme fit ("context") is weaker.
How the report gets in from outside needs a simple answer (paste it in, or use the
Jira Service Management portal). The day counts above are common practice, not checked.

Sources:
- https://advocacy.consumerreports.org/research/consumer-reports-investigation-finds-many-major-iot-manufacturers-have-no-vulnerability-disclosure-programs
- https://databreaches.net/2018/01/18/25-per-cent-of-hackers-dont-report-bugs-due-to-lack-of-disclosure-policies/
- https://fedscoop.com/hackers-expect-replies-not-rewards-for-finding-bugs/

### Survivor 3 - In a student project team, nobody can tell who did what
**Problem.** A lecturer supervises many student project teams. At grading time they
cannot tell who actually did the work, so everyone gets the same mark and the
students who carried the team are treated the same as those who did nothing.

**How we know it is real.**
- A University of British Columbia paper on a 104-student project course reports
  that teaching assistants struggled to identify individual contribution. [FACT: paper]
- Universities do run courses on Jira (TU Munich ran a 100-student course on Jira,
  Bitbucket and Confluence). [FACT: case study]
- The user is a student and has first-hand experience of team projects.

**What we would build.** A page per team showing, per student, the work they
completed, the pages they wrote and when they were active, each line linking to the
real ticket or page. Presented as evidence for the lecturer, not as an automatic grade.

**Easy?** The easiest of all: read and display.
**Bonus fit.** Teamwork Graph fits naturally (Atlassian's own example query is
"pages and work items a user created"). Rovo agent ("summarize what each member
did, with links") and MCP fit too. Three bonuses.
**Category.** Specialized Industries (education). Almost empty.
**Weak points.** Less "important" than a security problem. Counting tickets is a
crude measure of contribution and can be gamed or unfair; must be framed as
evidence only. Small market. Privacy care needed with student data.

Sources:
- https://cmps-people.ok.ubc.ca/bowenhui/mypapers/CR_collab_PR_reports.pdf
- https://www.casestudies.com/company/jira-software/case-study/atlassian-enables-state-of-the-art-computer-science-education-at-tum

### Comparison on the user's four tests

| | Exceptions | Researcher reports | Student teams |
|---|---|---|---|
| Unique (no app found) | Yes, 2 searches | Yes, 1 search | Yes, 1 search |
| Real | Yes (vendor guides) | Yes (old/vendor data) | Yes (paper + first-hand) |
| Important | High for regulated companies | High: unanswered reports become public flaws | Medium |
| Easy to build | Easy | Easy | Easiest |
| User knows it first-hand | No | Partly (security student) | Yes |

Not chosen yet. The choice is the user's.

## Round 3 (same day): every field, not only security

User feedback on round 2: rejected all three. Do not limit to cybersecurity (security
should be built into whatever we make, not be the topic). "Simple" means **portable:
any team can use it** - not a trivial analyser or report. The problem should be simple
to state; the real work is in the implementation.

### Source 1: Atlassian's public request tracker
Pulled the 70 most-voted unresolved suggestions each for Jira (5,840 open),
Confluence (4,410) and Jira Service Management (4,742) from jira.atlassian.com.
Result: almost all are settings and layout requests (default field values 2,800
votes, card fields 2,459, font size 1,275, portal fields 1,725). Apps cannot change
those, or apps already exist. **Not a source of important problems.**

### Source 2: Atlassian's own research (State of Teams 2025, 12,000 workers, press coverage)
- About a quarter of the work week goes to searching for information.
- Half of workers say teams have unknowingly worked on the same thing.
- 55% (UK) get blocked waiting on other teams for information.
These are real and universal, but they are exactly what Rovo search and this year's
crowd already target.

### Uniqueness test, continued (problems any team has)

| Problem | Existing app found? |
|---|---|
| Duplicate work / duplicate tickets | Yes, 5+ apps |
| Questions in comments that nobody answers | Yes (PingMi, Tag Tracker) |
| Pages unreadable for people using screen readers | Yes, 4+ apps |
| Recovering deleted tickets, merging tickets, threaded comments | Yes |
| Everything is marked "High priority" | Measured (Count) and auto-set (Priority Matrix), but **nothing limits it** (1 search) |
| **Work is closed, nobody checks later that it really worked** | **No** (2 searches, one deep). Nearest: satisfaction surveys sent at the moment of closing; do-it-yourself automation rules |

Running total: about 20 problems tested, 5 with no dedicated app found.

### Survivor 4 - "Closed" does not mean "fixed"   <- current recommendation
**Problem.** A team marks a ticket Done and moves on. Nobody checks a week later
whether the problem really went away. People who still have it rarely reopen the
ticket; they give up or file a new one. The team's numbers look good while the
problems stay.

**Who has it.** Any team that does work for someone else: IT help desks, HR,
facilities, software teams fixing bugs, finance, security.

**How we know it is real.**
- Median reopen rate about 5% in a 2024 benchmark of 400+ companies. [VENDOR,
  secondhand]. The same sources say this undercounts, because people file a new
  ticket instead of reopening. [VENDOR]
- Jira Service Management's satisfaction survey is sent only at the moment of
  resolution, and that timing cannot be changed. [FACT: Atlassian support page +
  community answers]. It measures how the person felt, not whether the fix held.
- Guides recommend tagging the reporter to verify after a release, as a manual
  habit. [Vendor guides]. So people want this and do it by hand.
- Evidence is moderate, not strong. No neutral study found.

**What we would build.** Some days after a ticket closes, ask the person who raised
it one question: "Is it still fixed?" Yes / No / Partly, one click. "No" reopens the
ticket with their note. No reply gets one gentle reminder, then the ticket is marked
unconfirmed. A team page shows how much closed work was confirmed fixed, and which
kinds of work keep coming back. A Rovo agent answers "which fixes did not hold this
month, and what do they have in common?"

**Why it is not just a report.** It acts: it asks, it reopens, it reminds.

**Implementation depth.** Detecting closure; choosing whom to ask and when (by type
of work); answering inside Jira and, for customers, inside the service portal;
not nagging; reopening safely when a workflow has no reopen step; storing answers so
they can be searched; the summary page; the agent and MCP tools.

**Platform check [FACT, from Phase 1 notes].** All stable features: product event
triggers, scheduled triggers, Forge storage, issue panel, portal request panel
(template exists), Jira REST for comments and transitions. No preview feature is
needed for the core.

**Security built in, not bolted on.** Only the person who raised the ticket (or a
named participant) can confirm. Answers are recorded with who and when and cannot be
edited. Minimum scopes. No data leaves Atlassian. Natural extra: confirming that a
security fix stayed fixed.

**Theme fit.** "Ship with confidence" - this is the confidence that what you
shipped worked.

**Bonus fit.** Agents and MCP natural. Teamwork Graph optional (link confirmed
outcomes to team goals); do not force it.

**Weak points.**
- A basic version can be imitated with Jira's built-in automation (a scheduled
  comment). Our value is the one-click answer, the reopening, and the numbers.
- It depends on people answering. Survey fatigue is real.
- Evidence is from vendors.
- Two searches is not proof that no app exists.

### Survivor 5 - Everything is "High priority"
**Problem.** Every requester marks their ticket urgent, so the priority field stops
meaning anything and the team cannot see what truly matters.
**Evidence.** An Atlassian Community article ("When everything is high priority,
nothing is"); an analytics product exists just to measure it. Moderate.
**What we would build.** A fair-share limit: each person or team may hold a set
number of urgent items at once. To mark another one urgent, they must lower one.
Overrides by a manager are allowed and logged.
**Weak points.** Jira does not let an app block a field edit, so we could only undo
it afterwards, which feels clumsy. Less important than survivor 4. People may resent it.

Sources:
- https://jira.atlassian.com (public request tracker, REST search)
- https://support.atlassian.com/jira/kb/the-customer-satisfaction-survey-is-not-sent-when-a-service-management-request-is-resolved/
- https://community.atlassian.com/forums/Jira-Service-Management/Is-it-possible-to-change-the-timing-of-when-the-CSAT-survey-gets/qaq-p/3150794
- https://stealthagents.com/research/customer-support-ticket-reopen-rate-statistics-2026
- https://community.atlassian.com/t5/App-Central-articles/When-Everything-is-High-Priority-Nothing-Is/ba-p/2948969
- https://channellife.com.au/story/atlassian-report-finds-25-billion-work-hours-lost-to-poor-teamwork

## Round 4: deep dive on survivor 4 ("Closed" does not mean "fixed")

User said: "Yes, go deeper". Still not a final choice.

### One-sentence problem
Teams count work as finished when the ticket closes, but nobody goes back to check
that the problem actually went away, so failed fixes stay hidden and come back as
new tickets.

### The problem has a name: "failure demand"
Term from John Seddon (service management): work that arrives only because
something was not done, or not done right, the first time.

### Evidence (stronger than round 3)

| Finding | Source type |
|---|---|
| 14.8% to 24.4% of fixes for post-release bugs in large operating systems were incorrect and affected users | Peer-reviewed study (Yin et al., 2011) |
| Around 6-10% of bugs get reopened in four Eclipse projects; reopening is mostly due to an incorrect fix | Peer-reviewed (cited in a 2022 paper) |
| 80% of 1,200 calls to a council housing call centre were failure demand | Seddon's analysis, reported by The Open University |
| 56% and 29% failure demand in two health-care networks | University thesis |
| Repeat or failure demand in 32% of police incidents | UK study, via Wikipedia |
| Median reopen rate about 5% across 400+ companies, and it undercounts because people raise new tickets | Vendor benchmark, secondhand |

Honest reading: the software numbers are solid research. The service numbers vary
widely (29% to 80%) and come from call centres and public services, not IT help
desks. No study found for IT help desks specifically. The direction is clear; the
exact size is not.

Sources:
- https://www.eecg.utoronto.ca/~yuan/papers/incorrect_fix_abstract.html
- https://arxiv.org/abs/2202.08701
- https://www.open.edu/openlearn/society-politics-law/criminology/capacity-and-demand-management/content-section-12
- https://en.wikipedia.org/wiki/Failure_demand

### What already exists (5 searches in total now)

| Thing | What it does | What it does not do |
|---|---|---|
| Jira Service Management satisfaction survey (built in) | Asks "how satisfied were you?" at the moment of closing | Never asks later whether the fix held. Service desk only |
| JSM "Surveys" feature (new in 2026) | More question types | **[UNKNOWN]** whether it can be delayed or can reopen. Could not read the article. Must check |
| JSM automation: "reopen when a customer comments on a closed request" | Reopens if the customer speaks up | Waits for the customer to complain. Does not ask |
| Reopen Receipt (app) | Records reopens after they happen, and why | Does not ask anyone anything |
| Survey apps (Customer Satisfaction Survey for Jira, AdaptiveSurvey) | Custom satisfaction surveys at resolution | Not a later "did it hold?" check with reopening |
| A hand-built Jira automation rule | Could post "is it still fixed?" as a comment after 7 days | No one-click answer, no numbers, no reminders logic |

No app found that proactively asks later and acts on the answer. No Codegeist 2026
entry found doing it either (one search).

**The real competitor is the hand-built automation rule.** We must be clearly
better than that, or the idea is weak.

### How it would work (a day in the life)
1. Ravi's laptop cannot connect to the office printer. He raises a ticket.
2. IT fixes it and closes the ticket on Monday.
3. The following Monday the app asks Ravi, on the ticket: "Is it still fixed?"
4. He clicks **No** and types "stopped again on Thursday".
5. The ticket reopens by itself with his note at the top. IT did not have to wait
   for Ravi to give up and raise a new ticket.
6. At month end the IT lead opens the team page: 81% of closed tickets confirmed
   fixed, 9% came back, 10% no answer. Printer tickets come back three times more
   often than anything else. Now they know what to really fix.

### Platform check [FACT - Forge docs read today]
- **Knowing a ticket closed:** the "issue updated" event includes the status change
  and an event subtype such as `issue_resolved`. Needs only `read:jira-work`.
  https://developer.atlassian.com/platform/forge/events-reference/jira/
- **Checking daily for tickets due a follow-up:** scheduled triggers run every
  five minutes, hour, day or week; up to five per app; they may fire twice, so our
  code must tolerate duplicates; failures are not retried.
  https://developer.atlassian.com/platform/forge/manifest-reference/modules/scheduled-trigger/
- **Asking the person:** post a comment that mentions them (Jira then sends its
  normal notification) and show Yes / No / Partly buttons in a panel on the ticket.
- **Customers outside the company:** a service-portal request panel module exists
  (it is in the approved template list). Not yet tested.
- **Reopening:** Jira REST transition. Some workflows have no reopen step; then we
  create a linked follow-up ticket instead.
- **Remembering answers:** Forge storage, or properties stored on the ticket itself
  so they can be searched in Jira.
- Scheduled jobs have no user, so those calls run as the app. That is a justified
  use of app-level access and must be written down with its checks.

Everything above is a stable feature. Rovo agent and MCP sit on top as a second way
in; nothing in the core depends on preview features.

### What makes it more than an automation rule
1. One-click structured answer (Yes / No / Partly), not free text in a comment.
2. Only the person who raised it (or a named participant) can answer. Recorded with
   who and when. Cannot be edited afterwards.
3. Sensible asking: how long to wait depends on the kind of work; one reminder,
   then stop; never ask about the same thing twice.
4. Reopens safely, or creates a linked follow-up when reopening is not possible.
5. The numbers: share confirmed fixed, share that came back, share unanswered, by
   kind of work.
6. A Rovo agent that can answer "which fixes did not hold this month and what do
   they have in common?"

### What could kill it
- The new built-in JSM Surveys feature may already allow a delayed question. Check first.
- People ignore the question. Mitigation: one click, asked once, at a sensible time.
- A judge says "automation can do this". The demo must show the difference in the
  first minute.
- Reopening can annoy teams who are measured on closed tickets. That is the point,
  but it needs careful wording.

### Resolved: what Atlassian's 2026 "Surveys" feature really does

Read 2026-11-13 from Atlassian's support page on survey automation, plus one
third-party write-up.

**What it is [FACT]:** a general questionnaire builder inside Jira Service
Management. Multi-question forms with rating, choice and free-text answers.

**How it works [FACT]:**
- Service desk only, paid plans only.
- A survey is a **link**. It is not sent automatically. An admin must build an
  automation rule that emails or comments the link. Atlassian's own example sends it
  at the moment of resolution.
- Automation pieces available: triggers "Survey response submitted" and "Survey
  status updated"; actions "Get survey", "Update survey status", "Get survey response".
- Answers can be exported as a spreadsheet file.

**What the documentation does not show [UNKNOWN]:**
- Sending after a delay. (A scheduled rule could probably be built by hand.)
- Tying an answer back to the specific ticket, or reopening that ticket.
  The only "act on a response" example is "send an email to the team".

**Conclusion [JUDGMENT]:** it is a toolbox, not this product. A skilled admin on a
paid service desk could wire up something roughly similar from three or four rules.
Nobody gets it by default, and it does not exist at all for ordinary Jira projects.

**Where we are different, and it is real:**

| | Atlassian Surveys + hand-built rules | This app |
|---|---|---|
| Where it works | Paid service desks only | Any Jira project |
| Setup | Build a survey and several rules | Install, pick the wait time |
| How the person answers | Opens a link to a questionnaire | One click on the ticket |
| Tied to the exact ticket | Not shown in the docs | Yes, always |
| A "No" reopens the ticket | Not shown in the docs | Yes |
| Numbers on fixes that held | Spreadsheet export | Built-in page |
| Who may answer | Anyone with the link, as far as documented | Only the person who raised it |

**Remaining risk:** Atlassian could add "ask again later" to its own product at any
time. And judges are Atlassian staff who know this feature, so the demo must state
the difference in its first minute.

Sources:
- https://support.atlassian.com/jira-service-management-cloud/docs/use-survey-automation-actions/
- https://www.neteye-blog.com/blog/2026/06/23/customer-feedback-in-jira-service-management-csat-and-native-surveys-explained/
- https://support.atlassian.com/jira/kb/send-satisfaction-survey-at-any-point-of-time/

### Depth: capabilities beyond the basic loop (proposed 2026-11-13, not yet agreed)

The user is "70-80%" on the idea and asked for more depth, using their college
grievance system as the model: private reporting, status tracking, escalation up
the levels when unresolved, and an administrator who can re-route.

Organising rule: every capability must serve one sentence - **make sure the fix
really held, and if it did not, make sure someone deals with it.** Anything that
does not serve that is cut.

**Stage 1 - Ask (the basic loop, already described)**
- One-click "Is it still fixed?" on the ticket.
- Wait time depends on the kind of work (a printer fix: 3 days; a software fix:
  longer).
- Weekly bundle: "5 things we fixed for you - still good?" so nobody gets five
  separate messages.
- If the person has left or is away, ask a named stand-in.

**Stage 2 - Act (borrowed directly from the grievance system)**
- **Escalation ladder.** First "No": back to the person who fixed it. Second "No"
  on the same ticket: goes up to the team lead. Third: to the manager. Also climbs
  if a reopened ticket is ignored for a set number of days.
- **Re-routing.** An administrator can send a failed fix to a different team than
  the one that closed it ("maintenance closed it, but it is really a network fault").
- **Tracking.** The person who raised it can see where it is now and who holds it.
- **Private answer.** People hesitate to tell a colleague "your fix did not work".
  Option to send the note to the team lead only, not onto the open ticket.

**Stage 3 - Learn (this is where it becomes more than a reminder tool)**
- **Repeat-offender detection.** When fixes of the same kind keep failing (same
  category, same equipment, same component), group them and raise one root-cause
  ticket: "Printer, floor 3: six fixes failed in 30 days."
- **Proven fixes.** When a ticket was fixed by following a how-to page, record
  whether that fix held. Each how-to page earns a track record: "held 9 of 10
  times" or "failed 4 of 6". Bad guides get flagged for rewriting. This uses the
  links between tickets and pages, which is a natural Teamwork Graph use.
- **Team page.** Share of fixes that held, by kind of work, over time.
- **Rovo agent.** "Which fixes did not hold this month and what do they have in
  common?" Also drafts the root-cause ticket.

**Throughout - trust**
- Only the person who raised it (or the named stand-in) can answer.
- Every answer, escalation and re-route is recorded with who and when, and cannot
  be edited. Each record is chained to the one before so tampering shows.
- Smallest possible permissions. No data leaves Atlassian.

**Build order [JUDGMENT]:** Stage 1 complete -> escalation ladder -> repeat-offender
detection -> proven fixes -> agent and MCP -> the rest. Each stage must be finished
and demo-able before the next starts.

**Hardest pieces:** proven fixes (only works where tickets are actually linked to
pages; data may be thin) and repeat-offender grouping (needs a sensible way to say
two tickets are "the same kind"; start with category and component only).

**Cut list for now:** predicting which fixes will fail; automatic root-cause
analysis by AI; integrations with outside tools; satisfaction scoring.

### Category
Fits Apps for Business Teams (IT, HR, facilities service work) or Apps for Software
Teams (bug fixes). Business Teams is far less crowded in the sample from Phase 2.

### Still to check before committing
1. What the 2026 JSM Surveys feature can do.
2. One more Marketplace search using the words "outcome" and "verification".
3. Whether the portal panel works with UI Kit for outside customers.

## Before committing (whichever is chosen)

- Search the Marketplace two more ways for an existing app.
- If Teamwork Graph matters to the choice: check what data a Forge demo site holds.
- Find the judges' names.
