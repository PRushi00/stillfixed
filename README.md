# Forge Hello World

This project contains a Forge app written in Javascript that displays `Hello World!` in a Jira issue panel. 

See [developer.atlassian.com/platform/forge/](https://developer.atlassian.com/platform/forge) for documentation and tutorials explaining Forge.

## Requirements

See [Set up Forge](https://developer.atlassian.com/platform/forge/set-up-forge/) for instructions to get set up.

## Quick start

- Modify your app frontend by editing the `src/frontend/index.jsx` file.

- Modify your app backend by editing the `src/resolvers/index.js` file to define resolver functions. See [Forge resolvers](https://developer.atlassian.com/platform/forge/runtime-reference/custom-ui-resolver/) for documentation on resolver functions.

- Build and deploy your app by running:
```
forge deploy
```

- Install your app in an Atlassian site by running:
```
forge install
```

- Develop your app by running `forge tunnel` to proxy invocations locally:
```
forge tunnel
```

### Notes
- Use the `forge deploy` command when you want to persist code changes.
- Use the `forge install` command when you want to install the app on a new site.
- Once the app is installed on a site, the site picks up the new app changes you deploy without needing to rerun the install command.

## Support

See [Get help](https://developer.atlassian.com/platform/forge/get-help/) for how to get help and provide feedback.

## Data and privacy

By installing or using StillFixed you agree to the [end-user terms](TERMS.md). The full [privacy policy](PRIVACY.md) covers storage location, logs, Rovo and what happens on uninstall. Short version:

What StillFixed stores, all in Forge storage (the app's own key-value store, hosted by Atlassian; scope `storage:app`). Nothing is sent outside Atlassian: the app makes no external network calls.

- **Atlassian account ids** of the person who raised a ticket, the person who fixed it, the person currently chased on the escalation ladder, whoever answered or re-routed, the people picked in project settings (Level 2/3, AI agent accounts), and the person who raised a root-cause ticket. Account ids are also part of storage key names (`ask#<accountId>#…`, `req#<accountId>#…`).
- **Ticket and project data:** Jira issue ids and keys, project ids, issue-type ids, the first component's name, states (waiting, asked, confirmed, came back and so on), dates and times, escalation levels, and whether a ticket was marked "workaround only".
- **Settings** per project (waits, skip rules, ladder people, hours per repeat).

Not stored: names, email addresses, avatars, ticket summaries or descriptions (read live from Jira, as the viewer, when a screen needs them), and the optional answer note. A note goes straight into a Jira comment on the ticket and is never kept by StillFixed or written to logs.

Known limit: each ticket's history is append-only and hash-chained, so it can show whether anything was changed. Its records keep the account ids of the people involved, and StillFixed has no step that removes them when someone closes their Atlassian account; deleting a record would show as a broken chain.
