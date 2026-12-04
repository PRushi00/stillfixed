# 02 - Competitive and judge research (Phase 2)

Written 2026-11-13. Labels: **[FACT]** = read on the linked page, **[COMMUNITY]** =
one person's forum report, **[JUDGMENT]** = my opinion, **[UNKNOWN]** = could not verify.

## 0. What I could not do (read this first)

- **The official 2026 project gallery is unreadable to me.** Devpost returns a bot
  check (HTTP 403) on the gallery and on every `devpost.com/software/...` page. I do
  not bypass bot checks. So I have **no submission count** and no view of drafts.
- **Substitute used:** public GitHub repos that say "Codegeist 2026" in their
  description. This is a biased sample: it only shows people who build in public and
  start early. Real competition is larger and partly invisible.
- **Winning demo videos were not watched.** They are linked from Devpost pages I
  cannot open. What I say about video structure is inference, marked as such.
- **Judges are not named** anywhere I could reach, for 2026 or 2025.

---

## 1. Codegeist 2026 entries found in public (20 projects)

All found via web search of GitHub on 2026-11-13. Descriptions are the authors' own.

### Cluster A - "Decision memory / decision drift" (5) - VERY CROWDED
| Project | One line |
|---|---|
| Precedent (Wayo2003) | Decision memory with Rovo agent + MCP for coding agents |
| Precedent (zouhirmahjoubi) | Remembers decisions, flags new Jira work that contradicts them; 7 actions, 2 skills, MCP |
| Decision Drift Radar (Blop77) | Catches Confluence/Jira decisions not reflected in affected work |
| Accord (ZNLong2203) | Evidence-backed decision drift for releases |
| ANTICIPATE (toskaman) | "The Decision Firewall for Software Teams" |

Two different people even picked the same name. Avoid this space completely.

### Cluster B - "Gates and verdicts before shipping" (5) - VERY CROWDED
| Project | One line |
|---|---|
| Blast Radius (W1nnnd) | Release go/no-go verdict from Teamwork Graph; agent + MCP + issue panel; 141 tests |
| ReadyGate | Rovo agent gating issues against a Definition of Ready |
| merge-gate-explainer | Rovo agent explaining Bitbucket merge-policy verdicts |
| TraceGuard | Requirement -> test -> risk matrix and release verdict (Specialized Industries) |
| ContextShip | Rovo agent turning ticket/PR/release context into a checklist |

This is the most literal reading of "ship with confidence", so everyone went there.

### Cluster C - "Governing AI agents" (3) - CROWDED, and it is security-flavoured
| Project | One line |
|---|---|
| Agent Change Gate (mubudot) | Approval gate between AI agents and Jira writes; 67 commits, 201 tests, 2:44 video done |
| permis-forge | Permit registry + hash-chained ledger for coding agents |
| MCP Sentinel | Scans MCP tool lists for tool poisoning; 16 rules, agent + MCP |

**Bad news for my security edge:** the obvious "AI security" ideas are already taken,
and Agent Change Gate is far along.

### Cluster D - "Briefings and status" (5) - CROWDED
MeetBrief (pre-meeting brief), Handoff Brief (Business Teams, Teamwork Graph),
brief-forge (briefs for coding agents via MCP), Standup Compass, Porchlight.

### Singles
- change-suspects: ranks what changed before an incident started.
- golden-set: shows which JSM support answers break when a help article is edited.

### What the sample tells us

1. **Everyone found the same stack.** Deterministic scoring engine + `rovo:agent` +
   `rovo:mcp` + Teamwork Graph reads + UI Kit panel + "no egress, read-only" +
   100-200 tests. The stack I called "cheapest multi-bonus" in Phase 1 is the default
   entry this year. **It will not differentiate us. Only the problem and polish will.**
2. **Most public entries look AI-built solo projects** (single author, huge test
   counts, one says so in its README). Volume of competent-looking entries will be high.
   Judges will see dozens of near-identical "context -> verdict" apps.
3. **By category:** about 17 of 20 are Software Teams. Business Teams: 1-2.
   Specialized Industries: 1. **[JUDGMENT]** Software Teams is the hardest category
   to place in. The other two are much emptier.
4. **By product:** almost all are Jira-first. JSM: 1. Bitbucket: 1. Confluence-first: 0.
5. **Nobody in the sample is doing classic security work for humans** (vulnerability
   ownership and triage, security review of ordinary work, compliance evidence).
   The security-flavoured entries are all about AI agents.

Sources:
- https://github.com/W1nnnd/blast-radius
- https://github.com/mubudot/agent-change-gate
- https://github.com/bluetomlee/codegeist-mcp-sentinel
- https://github.com/shaon5775/traceguard
- https://github.com/Wayo2003/precedent and https://github.com/zouhirmahjoubi/precedent
- https://github.com/Blop77/Codegeist
- https://github.com/ZNLong2203/Accord-codegeist-2026
- https://github.com/toskaman/anticipate-codegeist-2026
- https://github.com/congptvinadic-debug/readygate
- https://github.com/vigohan95/merge-gate-explainer
- https://github.com/er-s-an/contextship
- https://github.com/Sourendas/ayra-meetbrief-forge
- https://github.com/DesignMaster-Solutions/handoff-brief
- https://github.com/BaptisteFaisy/brief-forge and https://github.com/BaptisteFaisy/permis-forge
- https://github.com/Wwang1119/standup-compass-codegeist-2026
- https://github.com/dzaffren/porchlight
- https://github.com/HyunsikParker/change-suspects
- https://github.com/DmitriyTopka/golden-set

---

## 2. Past winners - what was rewarded

### Codegeist 2025 (same three categories as 2026)  [FACT]

| Place | Software Teams | Business Teams | Specialized Industries |
|---|---|---|---|
| 1st | Secure Notes for Jira (encrypted notes on issues) | Frank. (HR info + onboarding + Rovo) | FleetOps (fleet incident reporting) |
| 2nd | Sherlock Sync (links code and docs) | Sidekick4All (Jira + calendars) | YardMaster (yard logistics) |
| 3rd | AI Backlog for Jira | File Field (attachments) | Compliant Workflows for Jira |

Bonus "Best Rovo Apps" winners: AI Backlog, FleetOps, Frank., Sidekick4All,
Smart Data Generator, YardMaster. **Five of six also took a podium place.**

Source: https://www.atlassian.com/blog/developer/meet-the-winners-of-codegeist-2025-atlassian-williams-racing-edition

### Codegeist 2024  [FACT]
1st places: Images for Confluence, Compass Whiteboard, Runbook Rabbit (JSM runbooks +
Rovo), Campaign Analyser. Atlassian says over 150 apps were built in 2024.

Source: https://www.atlassian.com/blog/development/codegeist-2024-winners

### Patterns  [JUDGMENT, from the lists above]

1. **Winners are things, not analyses.** Secure Notes, File Field, Images for
   Confluence, Booking, Whiteboard: each gives the user a concrete new capability
   you can name in four words. Almost none is "AI reads your data and gives a score".
   That is the opposite of this year's crowd.
2. **A security app won Software Teams last year.** Secure Notes for Jira: client-side
   encryption, access control, audit trail. Security is a credible winning theme with
   these judges. But it was built by three experienced people who work at an Atlassian
   vendor, and the direct "secure notes" idea is now taken.
3. **Specialized Industries rewards a named vertical.** Fleet, yard logistics,
   regulated compliance. A specific industry and a specific job, not generic tooling.
4. **Rovo is a booster, not the product.** Frank., FleetOps, Runbook Rabbit: a real
   workflow app that also has an agent. Agent-only apps mostly took bonus prizes.
5. **Podium + bonus doubling is common.** A strong main entry tends to collect a bonus too.
6. **Many winners are professionals.** Marketplace vendors and their staff (Tempo
   people, Apwide, Deiser, Avisi, Capable). They bring polish and Forge experience.
   A solo first-time Forge developer is the underdog. Be honest about that.
7. **Winners' own advice:** start from a problem you personally have, solve one
   problem well, build an MVP, short well-edited video, good screenshots.

Sources:
- https://www.tempo.io/news/tempo-team-wins-at-codegeist-2025
- https://gocapable.com/blog/how-to-win-atlassian-codegeist-from-the-2024-winners
- https://www.atlassian.com/blog/developer/codegeist-2025-kickoff

### Demo video structure  [JUDGMENT - videos not watched]

Inferred from the judging text ("clear end-to-end demo and pitch explaining the
problem, user and value") and from the rule that judges need not watch past 5 minutes
(one entrant's notes say 3):

- 0:00-0:20 the problem, one real person, one painful moment.
- 0:20-2:30 one continuous real workflow, no slides, no mock-ups.
- 2:30-3:00 why it is trustworthy (permissions, no data leaves Atlassian).
- Everything essential done by 3:00. Extras after that.
- A competitor already has a finished 2:44 video on Nov 13. Short is the norm.

---

## 3. Judges  [UNKNOWN]

- No judge names found for 2026 or 2025. Atlassian's pages say only "a panel".
- The 2026 announcement was posted by forum user LarsKlint; the Nov 17 build session
  is hosted by Danny Thompson (Atlassian developer advocate, per the event page).
  Whether either judges is unknown.
- **Working assumption [JUDGMENT]:** judges are Atlassian developer-relations and
  product people. They know Forge well, will notice fake depth, care about showing
  off Teamwork Graph / Rovo / MCP (this year's bonus list is their wish list), and
  will be tired of near-identical "verdict" apps by the 30th one.
- Tie-break order puts Technological Implementation first (two secondary sources).

To close: the judges are normally listed on the Devpost main page. If you can see
them in your browser, paste the names.

---

## 4. Atlassian Marketplace - existing apps in security-flavoured spaces  [FACT: listings exist]

| Space | Existing apps | Verdict |
|---|---|---|
| Secrets / PII scanning in Jira | PII Guard, Secret Scanner & PII Detector, No More Secrets, Soteri Security for Jira, Nightfall DLP, Velum Privacy, Attachment Scanner, Data Protection Toolkit | **Saturated. Avoid.** |
| Encrypted / secure notes | Secure Notes for Jira (2025 winner), Secure Notes for JSM, Secure Custom Fields | Taken. Avoid. |
| AI threat modelling / security review of tickets | CyberSage, Palosade Security Review in Jira, Security Review Agent for Rovo | Occupied by 3+ apps. Hard to look novel. |
| Vulnerability scanner connectors | AppSOC, ArmorCode, DefenseEye, Edgescan, Dependency-Track, StackHawk, CVE issue panel | Many connectors, each tied to one paid external scanner. |

**Gap I can see [JUDGMENT]:** the scanner connectors push findings *into* Jira, then
stop. Nothing found that uses Teamwork Graph to answer the next question: "who
actually owns this, who last touched that code, what is it blocking, is it overdue".
Teamwork Graph has an `ExternalVulnerability` object type (Phase 1 notes), so the
platform expects this use. Needs checking in Phase 3: is that data present on a demo site?

Search result pages used:
- https://marketplace.atlassian.com/apps/3243381336/pii-guard-pii-secret-scanner-gdpr-dlp-for-jira
- https://marketplace.atlassian.com/apps/1267328525/secure-notes-for-jira
- https://marketplace.atlassian.com/apps/4012587960/palosade-security-review-in-jira
- https://marketplace.atlassian.com/apps/1231986/armorcode-connect

---

## 5. "Best Marketplace published app" bonus - the real extra effort

Rule (from the user's rules summary): published **or submitted for listing**; provide
the listing link or the Marketplace review ticket.

What it takes:

1. **Partner verification [COMMUNITY].** Arrives as an ECOHELP ticket with an
   identity form: business name, registration number, tax ID, address, date of birth,
   home address. One sole trader got through using a personal tax number. Another
   developer reports Atlassian told them individuals without a business entity
   "generally cannot publish". **Contradictory. Real risk for a student with no company.**
2. **Legal documents [FACT]:** End User Terms. A privacy policy and, if personal data
   is processed, a Data Processing Addendum. Atlassian offers a template agreement.
3. **Privacy & Security tab [FACT]:** you are legally responsible for its accuracy.
   Be ready to justify every scope and every external host.
4. **Listing assets:** logo, screenshots, descriptions (sizes not checked).
5. **Automated security scan** of the Forge app, plus a security questionnaire.
6. **Review time:** Atlassian aims for one week [FACT]; forum threads report months
   and one instant unexplained bot rejection [COMMUNITY]. "Submitted" is enough for
   the bonus, so the wait itself does not block eligibility.
7. **The install-link conflict [FACT]:** "Once your app is listed, you can't
   distribute it through the developer console." Judges need an install link. Fix in
   the docs: register a second, unlicensed copy of the app and share that one. So we
   would maintain two app registrations in the last week.
8. **Free vs paid:** one doc page says free or paid can be submitted; another says
   apps needing an Atlassian product are sold as paid listings. **[UNKNOWN]** which
   applies. Paid adds US tax forms (W-8BEN) and 30% default withholding.

**Effort estimate [JUDGMENT]:** 2-4 focused days plus an identity/tax disclosure to
Atlassian that only the user can decide to make, and a real chance of being stuck in
verification. **Upside:** this barrier scares most entrants off, so the six $1,500
prizes probably have the fewest contenders of any bonus.

**Recommendation:** do not plan around it. Decide at feature freeze (Dec 10). If the
app is solid and ahead of schedule, submit for listing then; a review ticket is
enough. Never let it touch the core timeline.

Sources:
- https://developer.atlassian.com/platform/marketplace/listing-forge-apps
- https://developer.atlassian.com/platform/forge/distribute-your-apps/
- https://community.developer.atlassian.com/t/individual-developer-no-registered-company-whats-the-minimum-verification-needed-to-publish-a-paid-via-atlassian-app/102404
- https://community.developer.atlassian.com/t/does-atlassian-no-longer-support-individual-developers-publishing-apps/97755
- https://community.developer.atlassian.com/t/two-forge-apps-stuck-in-marketplace-review-for-months-no-feedback-provided/99096

---

## 6. Honest odds  [JUDGMENT]

- 3,000+ registered. Typical hackathon conversion suggests a few hundred submissions;
  2024 had "over 150 apps". This year's AI coding tools push that number up. Unknown.
- 9 podium places. Many go to professional vendor teams.
- A generic Software Teams "context -> verdict" app from a solo newcomer: low single
  digits percent for a podium. I would not bet on it.
- What moves the odds:
  1. **Pick a less crowded category** if the idea honestly fits (Specialized
     Industries or Business Teams).
  2. **Be a concrete capability**, not another score.
  3. **Use the security background in a human workflow**, not in AI-agent governance.
  4. **Polish and a truthful, tight demo.** Most AI-built entries will be feature-rich
     and rough. A small app that feels finished stands out.
  5. **Bonus prizes are the realistic money.** 24 of them. Teamwork Graph done for
     real (many entrants have it commented out or untested) and MCP verified from a
     real external client (two strong competitors admit theirs is unverified) are
     both places where careful work beats speed.

---

## 7. Inputs for Phase 3

**Avoid:** decision memory, release/readiness/merge gates, AI-agent approval gates,
MCP scanners, meeting/standup/handoff briefs, secrets/PII scanners, secure notes,
AI threat modelling of tickets.

**Look at:**
- Security or compliance work for a named regulated industry (Specialized Industries).
- Vulnerability ownership and follow-through using Teamwork Graph.
- JSM or Confluence-first ideas (almost no one is there).
- A tool that *does* something (creates, tracks, enforces, records) with an agent as
  a second way in, rather than an agent that only explains.

**Open questions to resolve early in Phase 3:**
1. What Teamwork Graph data actually exists on a Forge demo site (PRs, vulnerabilities,
   teams)? If the graph is empty there, graph-heavy ideas cannot be demoed.
2. Will judges' sites have Rovo? Unanswered on the forum.
3. Who are the judges?
