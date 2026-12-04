# PLAN - StillFixed (working name; "Fix Warranty" is the other candidate)

Written 2026-11-14. Goes with `SPEC.md`. Nothing is built until both are approved.

## Progress log

- **14 Nov:** Spec and plan approved. Name decided: StillFixed.
- **14 Nov:** App created with `forge create -t jira-issue-panel-ui-kit -d stillfixed StillFixed`
  in developer space `rushi-dev`. Folder: `C:\Users\nanda\dev\stillfixed`.
  It is the unmodified starter (one issue panel, one resolver). No code written yet.
- **14 Nov:** Demo site already existed: `https://one-atlas-bpbr.atlassian.net`,
  active, expires 2027-02-11 (covers judging, which ends 3 Feb 2027).
- **15 Nov: walking skeleton step 1 works on the demo site.** Closing ticket
  ITS-6265 produced `decision=start-warranty` in the logs and a stored check due
  seven days later. Deployed to development, installed in Jira with scopes
  `read:jira-work` and `storage:app`. Forge reports the app as eligible for
  "Runs on Atlassian". 7 unit tests pass.
- **Learned on 15 Nov:**
  - Closing is detected from the ticket's own `statuscategorychangedate` field
    (read via REST), not from the event payload, whose shape is not fully documented.
  - The update trigger does fire for Jira Service Management tickets.
  - A resolver must return an object, never a bare null, or the panel shows blank.
  - "Canceled", "Declined" and "Resolved" all count as Done on the sample workflow.
  - A code-only change needs `forge deploy` only. `forge install` is for the first
    install or when scopes change.
  - Never run `npm audit fix`. It downgrades the Forge packages. The warnings are
    inside Atlassian's own libraries; re-check before submission.
  - The demo site has an "Ask Rovo" button, so Rovo is present (agent not yet tested).
- **22 Nov: walking skeleton works end to end (on schedule).** Version 3.3.0 on
  the demo site. On ITS-6266: panel showed "Under warranty"; "Ask now" posted a
  StillFixed comment mentioning @P. Rushi; the panel showed "Question open" with
  Yes / No; "No, it came back" moved the ticket Resolved -> In Progress. Logs:
  `question asked on ITS-6266`, `answered, state=failed, bounces=1, reopened=true`.
  17 unit tests pass. Scope `write:jira-work` added (major version 3.0.0).
- **Learned on 22 Nov:**
  - A blank Forge panel with zero resolver logs was LOCAL DNS: the Wi-Fi DNS
    server refused `*.cdn.prod.atlassian-dev.net`. Fixed by setting Wi-Fi DNS to
    1.1.1.1 / 8.8.8.8. Check `Resolve-DnsName cdn.prod.atlassian-dev.net` first.
  - The app was created from a "next" template with prerelease packages. Now on
    stable `@forge/react 12.5.0` and `@forge/bridge 7.3.0` (exact).
  - From 22 Nov Claude runs the dev loop itself (tests, development deploy, logs,
    browser check on the demo site), per CLAUDE.md Permissions. Forge login comes
    from the user's Windows user-level variables.
- **Next:** Tier 1 (Ask), week 2.

## Environment notes (this Windows machine)

- `forge login` fails with "couldn't securely store your login credentials in a
  local keychain". Known problem; workaround from Atlassian's docs is to set two
  values in each new PowerShell window before any `forge` command:
  1. `$env:FORGE_EMAIL = "<the user's Atlassian email>"`
  2. `$t = Read-Host -AsSecureString` (then paste the token; it shows as dots)
  3. `$env:FORGE_API_TOKEN = [Net.NetworkCredential]::new('', $t).Password`
  4. `forge whoami` to confirm.
- The token must never be typed inside a command, pasted into chat, or saved in a
  file. One token was exposed this way on 14 Nov and had to be revoked.
- Before any screenshot: run `cls`, and check nothing starting with `ATATT` is visible.

## Fixed dates

| Date | What |
|---|---|
| Sat 14 Nov | Today. Spec and plan written |
| Tue 17 Nov, 10:30 PM IST | Atlassian live build session (worth attending) |
| **Sun 22 Nov** | **Walking skeleton works end to end** |
| Sun 29 Nov | Tier 1 (Ask) complete |
| Sun 6 Dec | Tier 2 (Act) complete |
| **Thu 10 Dec** | **Feature freeze.** Tier 3 done or cut. No new features after this |
| Tue 15 Dec | Clean-site install test passed; demo video recorded |
| Thu 17 Dec | Devpost text drafted |
| **Fri 18 - Sun 20 Dec** | **Submit** (my internal deadline) |
| Wed 23 Dec, 1:30 AM IST | Official deadline. Buffer only. Do not plan to use it |

After the deadline nothing can be edited, so the last three days are buffer, not work time.

## How we work each step

1. I write a small piece and explain what it does and why.
2. I tell you the exact command to run and what you should see.
3. You run it (I never run deploy, install or tunnel, and never touch your login).
4. If it fails, you paste the output and we fix it before moving on.
5. I add a test where the logic can be tested without a site.

## Before any code (Sat 14 - Sun 15 Nov)

| # | Step | Who |
|---|---|---|
| 0.1 | Approve `SPEC.md` and this plan | You |
| 0.2 | Decide the name. Check "StillFixed" is not already an app | Me to check, you to decide |
| 0.3 | Decide: fresh app or reuse this hello-world folder (see below) | You |
| 0.4 | Get a site that has Rovo: `forge site provision` | You run |
| 0.5 | Confirm the age and eligibility rules apply to you | You |

**Fresh app or reuse (0.3).** I recommend a **fresh app** created with
`forge create -t jira-issue-panel-ui-kit <name>`. Reasons: judges see the app's
name when they install it; the project rules ask for new apps to be created that
way; and it leaves the hello-world untouched as a reference. The notes, spec and
plan move into the new folder. The alternative is to keep building here and rename
later; I have not verified that renaming is possible.

## Week 1 (Mon 16 - Sun 22 Nov): walking skeleton

The thinnest possible version of the whole loop, ugly but real.

- A ticket moves to Done -> a check record is stored.
- A "run now" button stands in for the waiting period.
- The app posts "Is it still fixed?" on the ticket, mentioning the requester.
- The ticket panel shows Yes / No.
- "No" reopens the ticket.

Also this week, three risky things get tested early:
- Does the demo site have Rovo chat? (decides Tier 3.5 and 3.6)
- Does storage work the way the spec assumes?
- Does a mention from the app actually notify the person?
- Can the app tell that a ticket's owner is an AI agent? (decides how feature 2.9 works)

**Done when:** you close a ticket on the demo site, press run now, answer No as
the requester, and watch it reopen.

## Week 2 (Mon 23 - Sun 29 Nov): Tier 1, Ask

- Real waiting with the hourly job (replaces "run now").
- Wait times per issue type; one reminder; "unconfirmed" state.
- Warranty badge on the ticket ("Under warranty until...").
- My confirmations page.
- Skip rules and project settings page.
- Safe to run twice; ignores its own events.
- Unit tests for timing and state changes.

**Done when:** a ticket closed on Monday is asked about on the configured day
without anyone pressing anything.

## Week 3 (Mon 30 Nov - Sun 6 Dec): Tier 2, Act

- Bounce count and the escalation ladder.
- Escalate on silence.
- Re-routing by a project admin.
- Tracking shown on the ticket.
- Tamper-evident history with a verify function.
- Team page with the numbers.
- People and AI agents shown side by side on the team page (about one day).
- Unit tests for escalation decisions and the history chain.

**Done when:** an ignored reopened ticket climbs to level 2 and then level 3 by
itself, and the history shows every step.

## Week 4 (Mon 7 - Thu 10 Dec): Tier 3, Learn, then freeze

Order matters. Stop wherever the freeze date lands.

1. Try-it mode (needed for judges, so it goes first).
2. Hidden-repeat detector.
3. Repeat offenders and root-cause ticket.
4. Rovo agent, then MCP tools.
5. Fixed-or-workaround marker.
6. Cost of repeats on the team page.

**Thu 10 Dec: feature freeze.** Also decide on the Marketplace bonus that day.

## Fri 11 - Tue 15 Dec: finish

- Fix bugs only. Tidy wording and empty states.
- Deploy to production. Create the install link.
- **Install on a completely clean site** using only the written instructions.
- Record the demo video (under 5 minutes; whole story inside the first 3).

## Wed 16 - Sun 20 Dec: package and submit

- Wed-Thu: project name, short pitch, description, setup instructions, category
  and bonus write-ups.
- Fri: hostile-judge review. Fix wording, not code.
- Sat or Sun: you submit. I draft; I never press submit.

## Kill criteria (decided now, so we do not argue with ourselves later)

| If, on this date... | Then |
|---|---|
| Sun 22 Nov: skeleton does not work end to end | Stop adding. Spend up to 3 more days on it. Tier 3 shrinks to Try-it mode and the hidden-repeat detector |
| Wed 25 Nov: skeleton still not working | Serious rethink with you: simplify to ask + reopen + team page only |
| Tue 1 Dec: no site with Rovo chat is available | Drop the agent and MCP. Submit without bonus entries rather than with untested ones |
| Sun 29 Nov: Tier 1 not complete | Cut My confirmations page and skip rules. Move on |
| Sun 6 Dec: escalation ladder not working | Reduce to one level (fixer -> project lead). Cut re-routing |
| Sun 22 Nov: the platform cannot tell an AI agent from a person | Use the fallback: the project admin lists which accounts are agents |
| Thu 3 Dec: not ahead of schedule | No stretch items at all ("what worked last time", private answers, portal) |
| Thu 10 Dec: any Tier 3 item unfinished | It is cut. Nothing half-built ships |
| Tue 15 Dec: clean-site install fails | Everything else stops until it passes. A judge who cannot install scores zero |

## What gets cut first, in order

1. Stretch items ("what worked last time" first to build, last to cut among
   these; then private answers, portal answers).
2. Cost of repeats.
3. Fixed-or-workaround marker.
4. MCP tools.
5. Rovo agent.
6. Repeat offenders.
7. Re-routing.
8. My confirmations page.

Never cut: the ask-answer-reopen loop, escalation (at least one level), the team
page, Try-it mode, and a working install link.

## Things only you can do

- Run every `forge` command and anything that needs your login.
- Create or provision sites.
- Decide the name, the category, and whether to try the Marketplace bonus.
- Record the video and press submit.
- Be able to explain every part of the code. I explain each piece as we build it;
  stop me whenever something is unclear.

## Open decisions

| Decision | Needed by |
|---|---|
| ~~Name~~ **Decided 14 Nov: StillFixed**, with the line "every fix comes with a warranty". No existing app found under either candidate name | Done |
| ~~Fresh app or reuse~~ **Decided 14 Nov: fresh app**, created with `forge create` in a sibling folder `C:\Users\nanda\dev\stillfixed` | Done |
| Category (Business Teams recommended) | Thu 17 Dec |
| Marketplace bonus | Thu 10 Dec |
| Whether to ask the organisers about AI-tool use in writing | This week |
