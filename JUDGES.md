# StillFixed: setup and test guide for judges

StillFixed is a Forge app for Jira. Some days after a ticket closes, it asks the person who
raised it: "Is it still fixed?" A "No" reopens the ticket and sends it back to whoever fixed it.
If nobody acts, it escalates.

You can see the whole loop in about five minutes with **Try it**, without waiting days.

Sections 2 to 5 were last run on a brand-new Jira site, with the production install link, on
6 December 2026: install, Try it, the question, reopen, both escalation levels, stuck, and a
verified history. Sections 6 and 7 were tested on the development site.

## 1. Before you install

- **Rovo:** if your site has Rovo, make sure it is switched on **before** you install StillFixed.
  If Rovo is turned on after an app is installed, a known Atlassian issue (ROVO-1239) can keep the
  app's Rovo agent hidden. Everything else in StillFixed works with or without Rovo.
- You need to be a **Jira admin** on the site (to install) and an admin of one project (for Try
  it and settings).
- No other integrations, accounts, keys or outside services are needed. StillFixed makes no calls
  outside Atlassian.

## 2. Install

1. Open the install link: https://developer.atlassian.com/console/install/d683eeec-4c48-4f03-9e0b-c995cd0949ba?signature=AYABeKov53L7ILhzBbW3MoNkSVIAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBqUkOVo01Dfw9pjcyRB0X9gAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDHDvVu%2FYZSMnYJJ3hAIBEIA7dk45N9OREHhGVVbn2DOWd8Va3e276B%2BuVoalBypRcuQJCI8to2HE4TnSiISXEiMnQAEvJ89JRrYRxP8AB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgECt6LTg9EaaLAVJyRhvtLOAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMh8Hhx1DwBh6Et%2BvPAgEQgDsB4ffkKUYrjlVDTKdnAlp0pj0wDnM4SfdmoWaNKtubvQ%2FWTp2k%2F6AtA8zL3Y5BVfVhjY%2FwBEICSQEWWQAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAQ%2BPs5M%2FQI8j9zkWJmmFl%2B4AAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAxM7CwMySJ1VnvhQYECARCAO6Tgojaf%2BGwMgrw04NyJ0wDS0SEGf11BJjUfMa0wcMj2nd1uBl57HaAvbRR3KzjN%2FH7KDhqqiPxHuICfAgAAAAAMAAAQAAAAAAAAAAAAAAAAAE4SWg1QCO2ArcMUM8VnlBz%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADLEAK1bhbJb6IF4vNrLksEobqRkmkfBzhaao1jgWJ8biu540o8cK0VjaQ1S9Xs5rNUsG9Y4AdUwGhQjcPFI21Q6fOk%3D&product=jira
2. Click **Get app**, choose your site, and click **Install**.
3. StillFixed asks for three permissions: view Jira issue data, create and manage issues, and app
   storage. The [privacy policy](PRIVACY.md) explains what each is used for.

## 3. Use any Jira project

Use an existing project, or create one: **Spaces > + > Kanban** (any template works). No project
setup is needed. StillFixed starts working on every project with default settings.

## 4. Watch the whole loop with Try it (about 5 minutes)

1. In the project, open the **StillFixed team** tab at the top. On a narrow screen it may be
   under **More**.
2. Click **Try it**. StillFixed creates one ticket titled "StillFixed sample: ...", labelled
   `stillfixed-sample`, assigned to you, closes it, and starts a one-minute warranty. Real tickets
   are never changed.
3. Open the sample ticket (it is the newest ticket in the project).
4. Open the StillFixed panel: under the ticket title, click the **View app actions** icon (it
   shows its name when you hover), then **StillFixed**.
   - Jira admins can make the panel show on every ticket: the panel's **...** menu >
     **Show for all work items**.
5. The panel shows **Under warranty**. Click **Next step now** to skip the wait (otherwise
   StillFixed's clock runs every 5 minutes).
6. The panel now asks **Is this still fixed?** with three answers:
   - **Yes, still fixed**: the fix is confirmed.
   - **Partly fixed**: the fixer is told, and the ticket stays closed.
   - **No, it came back**: the ticket is **reopened**, the fixer is mentioned in a comment, and the
     panel shows **Level 1 of 2** and who must act.
7. After "No", click **Next step now** again. With no update on the ticket, it moves up to
   **Level 2** (the project lead by default). At the top level with no update, it is marked
   **stuck**.
8. Click **Show history** in the panel. Every step is listed, and **History verified** means the
   hash-chained record is intact.

You can press **Try it** again for a fresh sample at any time.

## 5. Other screens to look at

| Screen | Where | What it shows |
|---|---|---|
| Team page | Project > **StillFixed team** tab | How many fixes held or came back, by issue type, by month, people vs AI agents, workarounds, kinds of fix that keep coming back, estimated hours lost |
| My confirmations | Sidebar > **Apps** > **StillFixed - My confirmations** | Every question waiting for your answer, so you can answer in one place |
| Settings | Project > **Space settings** > **Apps** > **StillFixed** | Waiting days per issue type, reminder gap, skip rules, the escalation ladder, AI agent accounts, a short test wait |
| Rovo agent | Ask Rovo > agent chooser > search "StillFixed" | Read-only answers, for example "What is stuck right now?" (needs Rovo) |

## 6. Test with real tickets instead of Try it (optional)

1. In **Space settings > Apps > StillFixed**, set **Short wait for testing** to `1` minute and click
   **Save settings**.
2. Create a ticket, then move it to **Done**.
3. Within about 5 minutes the question appears on the ticket's StillFixed panel and in
   **My confirmations** for the person who raised it. Only that person can answer.
4. Clear the test wait afterwards for normal use (days, not minutes).

## 7. Rovo agent and MCP tools (optional, needs Rovo)

- **Agent:** on any ticket, open **Ask Rovo**, choose the agent **StillFixed**, and try a
  conversation starter such as "Is this ticket still fixed?" or "What is stuck right now?".
- **MCP tools:** in Rovo Studio, create an agent, then **Add tools > Connected apps > StillFixed**.
  The same five read-only tools are listed. Delete the draft agent when you are done.
- All agent actions and MCP tools are read-only. They read Jira as the person asking, so they only
  show what that person can already see.

## 8. Cleaning up

Sample tickets carry the label `stillfixed-sample` and can be deleted like any ticket. Uninstall
StillFixed from **Apps > Manage apps**. See the [privacy policy](PRIVACY.md) for what happens to
its data.
