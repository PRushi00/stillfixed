# 01 - Platform notes (Phase 1)

Written 2026-11-13. Everything here was checked against the linked pages on that
date unless marked otherwise. Labels: **[FACT]** = read in official docs,
**[COMMUNITY]** = one developer's forum report, **[JUDGMENT]** = my opinion,
**[UNKNOWN]** = not verified.

---

## 1. How this project fits together

Three pieces, wired together by `manifest.yml`.

| File | Job | Plain-English version |
|---|---|---|
| `manifest.yml` | The app's "ID card + wiring diagram" | Tells Atlassian what the app adds to the product, which code to run, and what it is allowed to touch |
| `src/frontend/index.jsx` | The UI (UI Kit) | What the user sees inside the Jira issue |
| `src/resolvers/index.js` | The backend functions | Code that runs on Atlassian's servers when the UI asks for something |
| `src/index.js` | One-line re-export | Makes `index.handler` in the manifest point at the resolver |

### The flow, step by step

1. A user opens a Jira issue.
2. Jira sees `jira:issuePanel` in the manifest and shows a panel titled `hello-codegeist`.
3. The panel loads `resource: main` -> `src/frontend/index.jsx`. `render: native`
   means UI Kit: Atlassian draws real Atlassian components from our description.
   We never write HTML.
4. The UI calls `invoke('getText', {...})` from `@forge/bridge`.
5. Forge routes that to the function with key `resolver` -> `handler: index.handler`
   -> `src/index.js` -> `src/resolvers/index.js`.
6. `resolver.define('getText', ...)` runs and returns `'Hello, world!'`.
7. The UI stores it in React state and shows it in a `<Text>`.

### Things worth noticing in the current manifest

- **No `permissions` block at all.** The app has zero scopes, so it cannot read any
  Jira data yet. Every scope we add later is a deliberate, defensible choice.
- `runtime: nodejs24.x`, `memoryMB: 256`, `arm64`. Docs say default is 512 MB, max 1,024 MB.
- `console.log(req)` in the resolver logs the whole request object. Fine for hello
  world, remove before any real build (it logs account IDs and context).
- `app.id` is the app's unique identity. It is not a secret, but it ties deploys to
  the account that registered it.

### Two ways to reach product data

- **Frontend:** `requestJira` / `requestConfluence` from `@forge/bridge`. Runs as the
  current user. Simplest. No resolver needed.
- **Backend:** `api.asUser().requestJira(...)` in a resolver (respects that user's
  permissions) or `api.asApp()` (runs as the app; we must do our own permission checks).

Rule for this project: `asUser()` by default. `asApp()` only with a written reason.

---

## 2. Rovo modules

### 2.1 `action` - the building block for everything Rovo

An action = one backend function + a description the AI reads to decide when to call it.

- Properties: `key`, `name`, `function` (or `endpoint` for Forge Remote),
  `actionVerb` (`GET` | `CREATE` | `UPDATE` | `DELETE` | `TRIGGER`), `description`, `inputs`.
- Input types: `string`, `integer`, `number`, `boolean` only. No arrays or objects.
- The function gets `payload` (the inputs, plus page context such as `issueKey`,
  `projectKey` when called from an issue) and `context` (includes the user's `accountId`).
  **Correction 4 Dec [FACT]:** the documented place is `context.principal.accountId`
  (https://developer.atlassian.com/platform/forge/function-reference/arguments/). It is a
  plain `(payload, context)` function, not a `@forge/resolver` definition. Context ids in
  `payload.context.jira` may be numbers.
- **Security [FACT]:** inputs can be hallucinated by the model. Docs: never rely on
  inputs for authorization. Read `accountId` from `context`.
- Agents triggered by Automation rules will **not** call `CREATE`/`UPDATE`/`DELETE`/`TRIGGER` actions.
- Limits: 55 s timeout, 5 MB data **[FACT]**. In real Rovo chat about 1 MB and
  about 20 s were the practical ceilings **[COMMUNITY]**. Plan for < 1 MB and < 20 s.

Source: https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-action/

### 2.2 `rovo:agent` - an AI assistant shipped inside the app

- Properties: `key`, `name` (max 30 chars), `prompt` (required; inline or a resource
  file), `description`, `icon`, `conversationStarters`, `actions`, `skills` (Preview),
  `followUpPrompt`.
- Where users meet it: Rovo Chat side panel in Jira/Confluence, `/ai` in editors,
  Automation rules, or opened from our own UI via the Rovo bridge API.
- **Scopes:** the module itself needs none. Scopes come from what the actions do
  (for example `read:jira-work` if an action reads issues).
- We do not pick or pay for the model. Rovo runs it; the customer's org pays Rovo credits.
- Data access is limited to the workspace where the app is installed.
- Status: not labelled Preview on the reference page (treat as GA) **[FACT]**.

Source: https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-agent/

### 2.3 `rovo:skill` - reusable instructions (Preview)

- A folder with a `SKILL.md` (name, description, instructions) plus optional
  reference files, and optional `dependencies.tools` = action keys from the same app.
- An agent lists skills under `skills:`. The agent picks one from its description.
- Limits: `SKILL.md` body <= 500 lines, folder <= 100 MB, no scripts, no skill-to-skill deps.
- No extra scopes. Deployable to production during Preview.

Source: https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-skill/

### 2.4 `rovo:mcp` - expose our actions as tools (Preview)

- Properties: `key`, `name` (max 30), `tools` (list of action keys, max 50, each key < 64 chars).
- **One `rovo:mcp` module per app.**
- Tools become usable by custom agents in Rovo Studio, and by external MCP clients.
- External access is **off by default**. A site/org admin must enable it per
  installation: Atlassian Administration > Apps > Sites > [site] > Connected apps.
- Endpoint: `https://mcp.atlassian.com/forge/<appId>` (the UUID part of `app.id`). Auth is OAuth 2.1.
  Tools run with the invoking user's permissions.
- No extra scopes listed.
- **New 4 Dec [FACT]:** from 5 Jan 2027, apps with `rovo:mcp` must also define `app.rovo`
  (tag <= 8 chars, description <= 100, keywords <= 50 combined) or deploys are blocked
  (https://developer.atlassian.com/platform/forge/manifest-reference/). Known issue: `asUser()`
  from an external MCP client can fail without a consent entry; docs suggest `asApp()`. StillFixed
  refuses instead (https://developer.atlassian.com/platform/forge/read-jira-issues-with-a-rovo-mcp-tool/).
- **Cheap to add [JUDGMENT]:** if we already have good actions for the agent, the MCP
  module is a few lines of YAML on top. So "Rovo agent + MCP" is a natural pair, not bolted on.

Do not confuse with the **Forge MCP Server**, which is a docs server for coding
assistants. That one helps *me* write Forge code; it is not part of our app.

Source: https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-mcp/

### 2.5 `rovo:agentConnector` - bring an external agent into Jira

- Needs an agent hosted on **our own server** speaking A2A 1.0 over JSON-RPC 2.0.
  Jira only. Requires `read:jira-work` and a `remotes` entry.
- **Not for us [JUDGMENT]:** needs external hosting, means data leaves Atlassian, and
  adds a server to keep alive through Feb judging. Skip.

Source: https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-agent-connector/

---

## 3. Teamwork Graph (TWG)

Two completely different integrations. The bonus prize reportedly accepts either
(not confirmed against the official rules text - see section 7).

### 3.1 Reading the graph - `requestTeamworkGraph` (Preview)

- GraphQL, **read-only**. Frontend: `requestTeamworkGraph(query, variables)` from
  `@forge/bridge` (UI Kit and Custom UI). Backend: `api.asUser().requestTeamworkGraph(...)`.
- **Always runs as the current user. There is no `asApp()`.** Consequence: no
  scheduled/background graph reads. A person must be present.
- Scopes are one per object type: `read:graph:<object>:<product>`, for example
  `read:graph:issue:jira`, `read:graph:page:confluence`, `read:graph:user:atlassian`,
  `read:graph:team:atlassian`, `read:graph:pull-request:external`,
  `read:graph:vulnerability:external`. The old broad `read:graph:jira` is being retired.
- Forge caps an app at 50 scopes.
- **A missing scope does not error. Rows silently disappear.** Biggest debugging trap.
- **Installing an app with TWG scopes requires an organization admin**, not just a site admin.
- Only for apps installed into Jira or Confluence.
- Atlassian recommends "Runs on Atlassian" (no egress) for TWG apps and plans rules
  to stop graph data leaving the platform. So: TWG data must never be sent to an outside LLM.
- Breaking changes possible with 1 month notice.

Sources:
- https://developer.atlassian.com/platform/forge/apis-reference/ui-api-bridge/requestTeamworkGraph/
- https://developer.atlassian.com/platform/teamwork-graph/scopes/
- https://developer.atlassian.com/platform/teamwork-graph/limitations-and-considerations/

### 3.2 Field report from a developer who built exactly this (2 Nov 2026) [COMMUNITY]

- **Raw Cypher at request time is refused.** Use either *curated queries* (ready-made,
  e.g. `atlassianUserAssignedJiraWorkItems`, `atlassianTeamMembers`) or *persisted
  queries* registered once at setup time (TWG Labs query builder, logged-in browser
  session; API token did not work).
- Operation names must look like `company_operation` (company >= 3 chars, operation
  >= 4). A bad name returns **HTTP 200 with an error inside**. Check `errors`, not `res.ok`.
- Rate limit hit at about 128 calls in 20 s. A rate-limited call can return zero rows,
  which looks the same as "nothing found".
- Curated queries page at 25 rows. Keep paging until `hasNextPage` is false.
- Scope change = major version = must `forge deploy` then `forge install --upgrade`.
- Each action took 0.8-2.6 s. No allowlisting needed as of Oct 2026.
- Curated queries answered on a free site, but Rovo chat was missing there.

Source: https://community.developer.atlassian.com/t/reading-the-teamwork-graph-api-from-a-forge-rovo-agent-the-failures-that-return-http-200-or-an-empty-list/103629

### 3.3 Writing to the graph - `graph:connector`

- Pushes data from an outside tool into the graph using `@forge/teamwork-graph`.
- Needs `key`, `name`, a handler, and write/read/delete `object:jira` scopes.
- Must declare capabilities and maintain docs on data scope, permissions, sync, deletion.
- Jira installs only. Usually implies calling an external system (egress).
- **[JUDGMENT]** Heavier than reading. Only worth it if our idea is *about* bringing
  an outside data source (for example security scanner findings) into the graph.
  Note the graph already has an `ExternalVulnerability` object type - relevant to a
  security idea in Phase 3.

Source: https://developer.atlassian.com/platform/forge/manifest-reference/modules/teamwork-graph-connector/

---

## 4. Limits that shape what we can build

### 4.1 Time and size  [FACT]

| Thing | Limit |
|---|---|
| UI / resolver function | **25 s** |
| Web trigger, Rovo action | 55 s (plan for 20 s in Rovo chat) |
| Scheduled trigger / async event consumer | 55 s default, up to **900 s** with `timeoutSeconds` |
| Memory | 512 MB default, 1,024 MB max |
| `invoke()` request from UI | 500 KB |
| `invoke()` response to UI | 5 MB |
| Invocations | 1,200/min per user; 7,000/min per install |
| External (egress) requests | 100 per runtime-minute per invocation |
| Logs | 100 lines per runtime-minute, 200 KB per invocation |

Meaning: anything slow (bulk analysis, LLM calls) must not sit in a resolver.
Push it to an async queue consumer and let the UI poll.

Source: https://developer.atlassian.com/platform/forge/limits-invocation/

### 4.2 Storage  [FACT]

- KVS: key <= 500 chars, value <= 240 KiB, 4,000 reads/min and 4,000 writes/min per install.
- Custom Entities: max 20 entities/app, 50 attributes, 7 indexes each.
- Transactions: max 25 operations, 4 MB.
- Forge SQL exists (limits not read yet - check before choosing it).
- Storage has **no client-side API**. Backend only, called `asApp`.
- Jira/Confluence entity properties are an alternative: stored on the issue/page via REST.

Source: https://developer.atlassian.com/platform/forge/limits-kvs-ce/

### 4.3 Cost  [FACT]

Free monthly allowance per app: 200,000 GB-seconds compute, 0.1 GB KVS reads,
0.1 GB KVS writes, 1 GB logs, 100,000 SQL requests. A hackathon app will not get
near these.

- **Forge LLMs API has a free allowance of 0.** Every call is billed to the developer.
- Rovo agent usage is billed to the customer's org as Rovo credits, not to us.
- **Decision this forces [JUDGMENT]:** do AI work through a Rovo agent, not the Forge
  LLMs API. Costs us nothing and matches the "never spend money" rule.

Source: https://developer.atlassian.com/platform/forge/forge-platform-pricing/

### 4.4 Egress (calling outside servers)  [FACT]

- Any outside domain must be declared in `permissions.external.fetch.backend`.
  Undeclared calls fail. `forge lint` catches them.
- Adding egress = major version = admins re-consent, and it can remove
  "Runs on Atlassian" eligibility.
- **Decision this forces [JUDGMENT]:** aim for **zero egress**. It is a clean security
  story for judges ("your data never leaves Atlassian"), it fits my CISO angle, and it
  is what Atlassian wants for TWG apps.

Source: https://developer.atlassian.com/platform/forge/runtime-egress-permissions/

### 4.5 UI Kit vs Custom UI

- **UI Kit** (what we have, and what AGENTS.md requires): only `@forge/react`
  components. No HTML, no CSS files, no DOM access, no outside React component libraries.
  Looks native automatically, which helps the Design score.
- Charts available in UI Kit: BarChart, LineChart, PieChart, StackBarChart,
  HorizontalBarChart, SingleValueChart, plus DynamicTable (there is no `Table`).
- **Limit on ideas:** no custom visuals (no node-link graph drawing, no custom
  canvas). Any idea whose "wow" is a fancy graph picture is a bad fit.
- Workflow condition/validator/post-function modules do not support UI Kit.

Source: https://developer.atlassian.com/platform/forge/ui-kit/

### 4.6 Maturity summary

| Feature | Status | Risk for us |
|---|---|---|
| `rovo:agent` + `action` | GA | Low |
| `rovo:skill` | Preview | Medium |
| `rovo:mcp` | Preview; external needs admin toggle | Medium |
| TWG read API | Preview; silent failures | **High** - prototype in week 1 |
| `graph:connector` | Available; heavier | Medium-high |
| `rovo:agentConnector` | Needs external server | Skip |
| Forge LLMs API | Paid, no free tier | Skip |

---

## 5. Environment problems to solve before building

1. **Rovo is probably not on the free developer site [COMMUNITY].** Codegeist
   entrants report no Chat button and 0 agents there. Fix per official docs: a
   **Forge demo site** - `forge site provision`, then `forge install --demo-site`.
   Includes enterprise Jira, Confluence, JSM and Rovo. One per developer, lasts
   **90 days**, pool can be full (retry). Provisioned mid-November it runs to about
   mid-February, which covers judging.
   Docs: https://developer.atlassian.com/platform/forge/provision-a-demo-development-site/
2. **Org admin needed** to install anything with TWG scopes. Fine on our own demo
   site; must be written into judge setup instructions.
3. **Judge install link** = deploy to **production**, then developer console >
   Distribution > "Sharing" > copy link. Installer must be a site admin.
   Docs: https://developer.atlassian.com/platform/forge/distribute-your-apps/
4. **Marketplace bonus conflict [FACT]:** once an app is submitted for Marketplace
   listing it **cannot be shared by install link**. Workaround in the docs: keep a
   separate unlicensed copy for sharing. Investigate properly in Phase 2.

---

## 6. What this means for idea selection (input to Phase 3)  [JUDGMENT]

- Cheapest multi-bonus stack: **actions -> `rovo:agent` -> `rovo:mcp`** (same
  actions reused) **+ TWG read** inside those actions. Three bonus categories from
  one coherent design. Only one bonus can pay out, but eligibility in three raises the odds.
- TWG read is user-present only, so the product must be "someone asks / opens a
  page", not "a nightly robot".
- Zero egress + `asUser()` + minimal scopes = a security story I can defend.
- UI Kit means the win has to come from clarity and usefulness, not visuals.

---

## 7. Codegeist rules - verification status

**Update 7 Dec 2026: the official rules page (codegeist2026.devpost.com/rules) loaded in the
built-in browser and was checked first-hand against the entry.** Verified: submission period
27 Oct 2026 9:00 am PT to 22 Dec 2026 12:00 pm PT; judging 5 Jan to 3 Feb 2027; five criteria
(Technological Implementation, Design, Potential Impact, Innovation/Idea, Presentation), ties
broken in that order; video under 5 minutes, public on YouTube, shows the app working, no
third-party trademarks or copyrighted material without permission; install link plus full
setup instructions required; Best Agents covers apps with `rovo:agent` or reusable
`rovo:action` modules; a submission can win one grand prize and one bonus prize; entrants must
be of age of majority at entry. No rule on AI coding tools was found on the page. The notes
below are the earlier, second-hand picture.

**I could not read the official rules.** `codegeist2026.devpost.com` and `/rules`
return a bot-check page (HTTP 403) to both my fetch tool and the built-in browser.
I do not bypass bot checks. Everything below comes from the brief plus third-party
summaries, so it is **not** verified first-hand.

### 7.1 Update 2026-11-13: rules summary document supplied by the user

File: `Downloads/Codegeist_2026_Rules_and_Claude_Code_Guide.docx`. It calls itself a
"working summary", **not** the rules text, and says the live rules win on any
conflict. So it is a better secondary source, still not first-hand.

What it adds or settles:

- **AI tools:** "The Official Rules do not expressly describe generative AI or AI
  coding assistants by name." The clause that matters instead: third-party technical
  help is allowed only where the submission stays solely the entrant's work product,
  comes from the entrant's ideas and creativity, and the entrant owns all rights.
  **[JUDGMENT]** AI help is not banned, but it is not explicitly blessed either.
  Safe practice: the user makes the product decisions, reviews and can explain all
  code, and we keep a record. Optional: ask the organizers in writing.
- **Age:** must be at least the age of majority where they reside **at the time of entry**.
- **Tie-break:** scores compared in the listed criterion order (Technological
  Implementation first), then a judge vote. Now reported by two sources.
- **TWG bonus:** "connects data into Teamwork Graph **and/or** consumes data from the
  Teamwork Graph API". This contradicts the other entrant's "not both". Read-only
  qualifies either way, which is our plan.
- **MCP bonus:** tools exposed via `rovo:mcp`; "may also combine with open-source
  skill.md files for third-party agents".
- **Agents bonus:** `rovo:agent`, `rovo:agentConnector`, or reusable `rovo:skill`
  and `rovo:action` modules that other agents can invoke.
- **Marketplace bonus:** published or submitted for listing; give the listing link or
  the Marketplace review ticket.
- **Video:** under 5 minutes; judges "not required to watch beyond five minutes"
  (the other entrant's notes said 3 minutes - conflict, unresolved). Must show the
  app really working. No third-party trademarks or copyrighted music.
- **No edits after the deadline** except removing infringing/personal content.
- **Everything in English.**
- **Publicity:** sponsor may use contributors' name, likeness, voice and image for
  the event and three years after.
- **Must not misrepresent functionality** or demo features that do not work
  (disqualification risk). So: no mocked features in the video.
- Judging descriptions as summarized:
  - Tech: skillful Forge use plus one Atlassian capability; genuine, working, non-trivial.
  - Design: a complete, coherent product experience, not only a proof of concept.
  - Impact: a specific real problem and audience; evidence the solution addresses it.
  - Innovation: creativity, novelty, differentiation from existing concepts.
  - Presentation: clear end-to-end demo and pitch explaining problem, user, value.

Still unverified first-hand: everything, strictly speaking. Still unknown: judges'
names, the exact excluded-country list, the 3-vs-5-minute video point.

The document also contains a section titled "Claude Code - mandatory project
guardrails" that says to copy it in as project constraints. Treated as data, not
acted on. It overlaps the user's own brief; fold into `CLAUDE.md` in Phase 4 if the
user agrees.

| Claim | Source | Status |
|---|---|---|
| Must have reached age of majority in country of residence | Internshala listing | Third-party |
| Excluded: Brazil, Belarus, Iran, Russia, Quebec. India not excluded | Internshala listing | Third-party |
| Deadline 22 Dec 2026 12:00 PM PT; judging 5 Jan - 3 Feb 2027; winners 15 Feb | Internshala + brief | Consistent |
| 5 criteria x 20%, Stage 1 pass/fail | Brief + another entrant's notes | Consistent |
| Ties broken in listed order, so Technological Implementation decides first | Another entrant's notes | Unverified |
| Video: judges may stop watching after 3 minutes; no copyrighted music or third-party trademarks | Another entrant's notes | Unverified |
| TWG bonus accepts either reading via API or writing via connector | Another entrant's notes | Unverified |
| First 300 eligible submissions get a swag pack | Internshala listing | Third-party |
| **Any rule on AI coding tools** | Nothing found in any source | **UNKNOWN** |
| Judges' names | Not found | UNKNOWN (Phase 2) |

Third-party sources:
- https://internshala.com/competitions/codegeist-2026-build-with-context-ship-with-confidence/
- https://github.com/JannetEkka/DSProjects/issues/86

**To close this:** open https://codegeist2026.devpost.com/rules in a normal browser,
select all, and paste the text into the chat (or save it as `notes/rules-raw.txt`).
**Done 5 Dec 2026:** the official rules are in `notes/rules-raw.txt`. The check against the items above is recorded in the team's requirements-and-notes "Constraints" section. Everything in this section matched; the only new facts are the Participation Prize (first 300 submissions) and the required bonus write-up.

---

## 8. Not yet checked

- Forge SQL limits, async events limits, scheduled trigger frequency.
- Forge LLMs API reference (URL I tried was a 404). Low priority since we plan to avoid it.
- TWG rate-limit page and the full list of curated queries / relationship types.
- Whether Rovo works for a judge on a site without paid Rovo.
- Bitbucket Forge modules (not needed unless an idea requires them).
