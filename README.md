# StillFixed

**Every fix comes with a warranty.** StillFixed is a Forge app for Jira. Some days after a ticket
closes, it asks the person who raised it: "Is it still fixed?" One click answers.

- **Yes:** the fix is confirmed.
- **Partly:** the person who fixed it is told.
- **No:** the ticket reopens and goes back to whoever fixed it. If nobody acts, it escalates one
  level at a time until someone does, and shows as stuck at the top.

Teams count work as done when the ticket closes, but nobody checks that the problem went away.
Failed fixes come back as new tickets and stay invisible. StillFixed makes them visible, for
fixes done by people and by AI agents alike.

Built for the Atlassian Codegeist 2026 hackathon by one developer.

## Try it

- **Demo video (4:49):** https://www.youtube.com/watch?v=C_-D0CtMNk4
- **Install and test:** follow [JUDGES.md](JUDGES.md). It has the install link and a five-minute
  walkthrough using **Try it**, which creates one labelled sample ticket.
- **What it adds to Jira:** a panel on every ticket, a **StillFixed team** page per project,
  **My confirmations** in the Apps menu, project settings, a read-only **Rovo agent**, and the same
  five read-only tools over **MCP** (`rovo:mcp`).
- **Permissions:** `read:jira-work`, `write:jira-work`, `storage:app`. No calls outside Atlassian.

## For developers

- Decision logic lives in `src/logic/` as plain JavaScript with no Forge imports, covered by unit
  tests: `npm test` (Node's built-in test runner).
- Forge wiring: `src/index.js`, resolvers in `src/resolvers/`, screens in `src/frontend/`
  (UI Kit), the Rovo actions in `src/rovo.js`, and `manifest.yml`.
- To run your own copy: `forge register`, `forge deploy`, `forge install`
  ([Forge setup](https://developer.atlassian.com/platform/forge/set-up-forge/)).
- `skill/stillfixed/SKILL.md` tells an AI agent how to use StillFixed's MCP tools.
- License: [MIT](LICENSE).

## Data and privacy

By installing or using StillFixed you agree to the [end-user terms](TERMS.md). The full [privacy policy](PRIVACY.md) covers storage location, logs, Rovo and what happens on uninstall. Short version:

What StillFixed stores, all in Forge storage (the app's own key-value store, hosted by Atlassian; scope `storage:app`). Nothing is sent outside Atlassian: the app makes no external network calls.

- **Atlassian account ids** of the person who raised a ticket, the person who fixed it, the person currently chased on the escalation ladder, whoever answered or re-routed, the people picked in project settings (Level 2/3, AI agent accounts), and the person who raised a root-cause ticket. Account ids are also part of storage key names (`ask#<accountId>#…`, `req#<accountId>#…`).
- **Ticket and project data:** Jira issue ids and keys, project ids, issue-type ids, the first component's name, states (waiting, asked, confirmed, came back and so on), dates and times, escalation levels, and whether a ticket was marked "workaround only".
- **Settings** per project (waits, skip rules, ladder people, hours per repeat).

Not stored: names, email addresses, avatars, ticket summaries or descriptions (read live from Jira, as the viewer, when a screen needs them), and the optional answer note. A note goes straight into a Jira comment on the ticket and is never kept by StillFixed or written to logs.

Known limit: each ticket's history is append-only and hash-chained, so it can show whether anything was changed. Its records keep the account ids of the people involved, and StillFixed has no step that removes them when someone closes their Atlassian account; deleting a record would show as a broken chain.
