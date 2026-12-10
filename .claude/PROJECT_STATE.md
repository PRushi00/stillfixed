# PROJECT STATE - StillFixed (Codegeist 2026)

Read this at the start of every session. Update it at every milestone.
Last updated: 7 Dec 2026 (submitted).

## Goal
A Forge app for Jira that, days after a ticket closes, asks the person who raised
it "Is it still fixed?", reopens it on "No", and escalates until someone acts.
Submit to Atlassian Codegeist 2026 as a working, polished product.

## Deadline
- Official: Tuesday 22 Dec 2026, 12:00 PM Pacific Standard Time (UTC-8).
- India: Wednesday 23 Dec 2026, 1:30 AM IST (UTC+5:30).
- Internal: submit by Sunday 20 Dec 2026. Nothing can be edited after the deadline.

## Guides
| Guide | Role | Loaded as |
|---|---|---|
| guide-core | Shared rules, approval gates, reporting | CLAUDE.md import |
| guide-hackathon | Main: rules, MVP, Forge, demo, submission | CLAUDE.md import |
| claude-build-playbook | Supporting: UI polish, demo video | CLAUDE.md import (the kickoff skill suggests on-demand to save context; user's choice) |
| guide-ai-engineering | Load later, if the Rovo agent / MCP tools are built (Tier 3) | Not loaded |

## Autonomy mode
GATED. Deploys, installs, credentials, sending, deleting and spending always need the user.
The user runs every `forge deploy / install / tunnel` command.

## Tool status (checked 16 Nov 2026, this session)
| Skill / MCP | Used for | Status |
|---|---|---|
| forge MCP (`plugin:forge-skills:forge`) | Forge docs, modules, scopes | connected (tools listed) |
| forge-skills: app-builder, debugger, app-review, security-review, cost-optimizer | Build, debug, pre-submit review | connected (skills listed) |
| Atlassian MCP (`plugin:human-resources:atlassian`) | Reading Jira test data directly | needs sign-in. Fallback in use: user tests in the browser |
| GitKraken MCP | Commits at milestones | connected, but folder is not a git repo |
| ads-mcp (Atlassian Design System) | UI Kit component lookups | not loaded (known). Use forge MCP / official docs |
| Built-in web search and fetch | Docs, research | connected. Devpost pages blocked by a bot check |

## Acceptance criteria (from the rules summary; official page never read first-hand)
1. Built on Forge, with a manifest and at least one module.
2. Integrates Jira (and adds Rovo agent + MCP tools for bonus prizes).
3. Installation link that works on a judge's own site.
4. Setup instructions that work on a fresh site.
5. Public YouTube demo video, under 5 minutes, showing the real app; whole story in the first 3 minutes.
6. Text description; explanation of the technology requirement.
7. Category chosen (lean: Apps for Business Teams) and bonus prizes justified.
8. All in English. No feature shown that does not work.
9. No slide deck required this year (2023 edition required one; re-check the form).
User must read the live rules page and form before submitting.

## Decisions (with reasons)
- Problem: "closed does not mean fixed" (failure demand). No existing app found in 5 searches.
- Name: StillFixed, tagline "every fix comes with a warranty". No clash found.
- Fresh Forge app in its own folder, created 14 Nov.
- Detect closing from the ticket's `statuscategorychangedate` field, not the event payload.
- Never run `npm audit fix` (it downgrades the Forge packages).
- Login on this Windows machine: env-var workaround, token only at a hidden prompt.
Full detail: SPEC.md, PLAN.md, BLUEPRINT.md, notes/.

## Current phase
Submission prep (updated 6 Dec 2026). App complete: all SPEC tiers built and verified, 200 tests.
- Production deployed (major version 2) and tested on a fresh site, stillfixed-judge.atlassian.net
  (install link, Try it, panel, reopen and escalate, history, My confirmations, settings): PASS.
- Public repo https://github.com/PRushi00/stillfixed: README, JUDGES.md (setup guide),
  PRIVACY.md, TERMS.md, notes/devpost.md (form text), skill/stillfixed/SKILL.md.
- Detail: ~/.claude/agents/hackathon-team/status.md.

## Demo video (done 7 Dec 2026)
- demo/out/build/stillfixed-demo.mp4: 4:49, 1080p, captions burned in. Voice: Kokoro, af_heart .6 +
  af_bella .4 blend, speed 0.93, pitch +1.2 st (tts.py). Built by `python build.py` in demo/.
- Upload text, chapters and sources: demo/YOUTUBE.md. Dev site test wait cleared (7 Dec).

## Submitted (7 Dec 2026)
- Devpost entry submitted by the user: https://devpost.com/software/stillfixed-2idpb3
  Category: Apps for Business Teams. Bonus: Best Agents - Rovo/Assignable agents.
- Video https://www.youtube.com/watch?v=C_-D0CtMNk4 (public, 4:50). Thumbnail and gallery image set.
- Official rules checked first-hand on 7 Dec (notes/01-platform.md section 7).
- Edits are still allowed until the deadline (22 Dec 2026 12:00 PM PT); none planned.

## Next action
Wait. Judging 5 Jan - 3 Feb 2027; winners on or around 15 Feb 2027.
Do not change production, the install link, the repo's JUDGES.md or the YouTube video until judging
ends (3 Feb 2027). After that: revoke the Forge token and delete the FORGE_ user variables.

## Environment
- App folder: C:\Users\nanda\dev\stillfixed
- Demo site: https://one-atlas-bpbr.atlassian.net (active until 11 Feb 2027)
- Developer space: rushi-dev

## Closure
CLOSED 9 Dec 2026: the user said "Okay, the project is over." Nothing is left to build. Keep
production, the install link, the repo, JUDGES.md and the YouTube video unchanged until judging
ends (3 Feb 2027).
