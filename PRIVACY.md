# StillFixed privacy policy

Last updated: 6 December 2026

StillFixed is a Forge app for Jira Cloud. It was built by one independent developer, Paruchuri
Nandan Naga Rushi, for the Atlassian Codegeist 2026 hackathon. In this policy, "we" means that developer.
Contact: nandanparuchuri2008@gmail.com

**We, not Atlassian, are responsible for the privacy, security and integrity of the data that
StillFixed processes.** Atlassian runs the platform StillFixed runs on, and Atlassian's own
privacy policy covers Jira itself.

## What StillFixed stores

StillFixed keeps its data in Forge hosted storage. This is the app's own storage, run by Atlassian
for your Jira site. It holds:

- **Atlassian account IDs** of:
  - the person who raised a ticket and the person who fixed it;
  - the person currently asked to follow up;
  - whoever answered or re-routed a question;
  - the people chosen in project settings (escalation levels and AI agent accounts);
  - the person who raised a root-cause ticket.

  Account IDs are also part of some storage key names.
- **Ticket and project data:**
  - Jira issue IDs and keys, project IDs and issue-type IDs;
  - the name of a ticket's first component;
  - each ticket's StillFixed state (for example waiting, asked, confirmed, came back);
  - dates and times, escalation levels, and whether a fix was marked "workaround only".
- **Per-project settings:** waiting times, skip rules, the escalation people, and hours per repeat.
- **A history of each check.** It is append-only and hash-chained so that changes can be detected.

StillFixed does **not** store:
- names, email addresses or avatars;
- ticket summaries or descriptions;
- the optional note a person writes when answering.

Screens read names and ticket text live from Jira, as the person viewing them. An answer note is
posted straight to the ticket as a Jira comment. StillFixed never keeps the note or writes it to
its logs.

## What StillFixed does in your Jira site

Acting as the app, StillFixed can:

- post comments on tickets (the "Is it still fixed?" question, reminders and answer notes);
- reopen a ticket when the requester says the problem came back;
- create follow-up and root-cause tickets and link them;
- create, assign and close tickets labelled as samples, but only when someone presses "Try it".

All of this stays inside your Jira site, under Jira's normal permissions and notifications.

## Where the data is stored

Forge hosted storage is kept in the same location as your Jira site. It moves with the site if an
admin moves the site's data to another location. See
[Data residency](https://developer.atlassian.com/platform/forge/data-residency/).
StillFixed makes no network calls outside Atlassian. It has no external servers, analytics,
advertising or tracking.

## Who can see the data

- **People in your Jira site.** StillFixed's screens and Rovo actions show its data to people in
  your site. The limits are described under "Security" below.
- **Atlassian Rovo.** If someone in your site uses the StillFixed Rovo agent or its MCP tools,
  StillFixed returns ticket states and numbers to Rovo so that it can answer. Atlassian processes
  this under its own terms.
- **The developer, through app logs.** Forge gives app developers access to the app's logs from
  sites where it is installed. StillFixed's own log lines contain ticket and project keys or IDs,
  workflow status names, StillFixed states and error codes. They were written to leave out account
  IDs, names, emails, ticket text and answer notes. When something fails, the error message from
  Jira or the platform is logged as it was received. We use logs only to fix problems.
- **Nobody else.** We do not sell, share or rent any data. We do not use it for marketing.

A site admin can turn off log access for the developer at admin.atlassian.com: open **Apps**, then
**Connected apps**, select StillFixed, and use **Logs access** on the **Details** tab.

## How long data is kept

StillFixed keeps its records while the app is installed. It does not delete them on a schedule.

When the app is uninstalled, Atlassian soft-deletes StillFixed's own storage. Atlassian keeps it
for its standard retention period and then destroys it. If a support request is raised within 21
days of the uninstall, a reinstall can be relinked to the old data. See
[Data lifecycle for Forge-hosted storage](https://developer.atlassian.com/platform/forge/storage-reference/hosted-storage-data-lifecycle/).

**What stays in Jira after an uninstall.** Everything StillFixed wrote into your Jira site stays
there, because it is now ordinary Jira content. That includes:

- its comments, which mention people;
- tickets it reopened;
- the follow-up, root-cause and sample tickets it created;
- the links between tickets.

Delete or edit these in Jira if you no longer want them.

**Known limit.** Each ticket's history is append-only, so deleting a record would show as a broken
chain. StillFixed has no step that removes account IDs from its history when someone closes their
Atlassian account. They are removed only when StillFixed's storage is deleted after an uninstall.

## Security

All data stays on Atlassian's platform. StillFixed asks only for the permissions it needs
(`read:jira-work`, `write:jira-work`, `storage:app`). It takes the ticket and the person from what
Jira and Forge supply, not from what a screen sends. Settings, Re-route and Try it need Jira
project admin rights. The team page needs permission to browse the project. A root-cause ticket is
created as the person who asks for it, so Jira applies their own create permission. Ticket summaries
are read from Jira as the person viewing, so tickets they cannot see are left out. Only the person
who raised a ticket can answer its "Is it still fixed?" question.

## Your choices

- An admin can switch StillFixed off for a project in its project settings.
- An admin can uninstall StillFixed at any time. Its data is then deleted as described above.
- To ask about your data, email nandanparuchuri2008@gmail.com.

## Changes

If StillFixed starts handling data differently, we will update this policy and change the date at
the top.
