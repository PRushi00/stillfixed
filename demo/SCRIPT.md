# StillFixed demo video: script (draft 2, for approval)

**Length:** about 4 minutes 40 seconds. The rule says "less than five minutes", so it must stay
under 5:00.
**Audience:** anyone, including people who have never used Jira.
**Voice:** an AI voice reads the **Voice** column. Captions on screen show the same words, in short
lines, so it also works with the sound off.
**Live parts:** recorded in real Jira on the development site, nothing mocked. Waiting times are
shortened with StillFixed's own test setting (1 minute instead of days), and the video says so.
**No logos or brand images** of other companies (contest trademark rule). Sources for every fact
go in the YouTube description.

About 610 spoken words: about 4:05 of voice at a calm pace (150 words a minute), plus about 35
seconds of screen-only moments (intro, clicks, end card). Total about 4:40.

---

## 1. Hook (0:00 to 0:15)

**Screen:** a ticket being moved to "Done". A big caption appears: "Closed. But is it fixed?"

**Voice:**
> Every day, in thousands of companies, someone marks a problem as fixed. The ticket is closed.
> Everyone moves on. But here's a question nobody asks: did the fix actually work?

## 2. What StillFixed is (0:15 to 0:45)

**Screen:** an office printer breaks, a technician from the manufacturer repairs it, a warranty
shield appears; a software update brings the fault back, the technician returns and repairs it free.
Then the StillFixed name, Jira, and tickets with warranties.

**Voice:**
> Think of an office printer. It stops working, so the company calls the manufacturer.
> A technician comes, finds the fault, and repairs it. The repair comes with a warranty for a set
> period. Later, a software update brings the same problem back. The printer is still under
> warranty, so the manufacturer sends a technician again, and repairs it at no charge.
> StillFixed brings that idea to work. It's an app for Jira, the tool many teams use to track
> requests for help. These requests are called tickets. StillFixed gives every fixed ticket a
> warranty.

## 3. Why: the problem (0:45 to 1:15)

**Screen:** a closed ticket, then the same problem appearing as a brand-new ticket, then a counter
of "new" tickets that are really old problems.

**Voice:**
> Here's the problem. When a fix doesn't hold, people rarely reopen the old ticket. They raise a
> new one, or they just give up and live with it. So the failure is invisible. The team thinks the
> work is done, and the reports look great.
> Experts have a name for this: failure demand. It's work that only exists because something
> wasn't done right the first time.
> And now AI agents close tickets on their own, faster than ever. So who checks that their fixes
> held?

## 4. Real damage (1:15 to 2:05)

**Screen:** three simple cards, one per story, with the year and a one-line fact. No logos.

**Voice:**
> This isn't a small problem.
> In December 2021, the world found one of the most dangerous security flaws in years, in a piece
> of software running on millions of servers. A fix was released. It didn't fully work. It took
> three fixes in eight days, while attackers were already using the flaw.
> In 2018, a major chipmaker had to tell customers to stop installing its own security fix,
> because the fix made computers restart at random.
> And in the United Kingdom, Post Office branch owners reported the same accounting errors to a
> helpline for years. They were told nobody else had the problem. Nearly a thousand people were
> wrongly prosecuted. Some went to prison.
> Research on large software projects found that 15 to 24 percent of bug fixes were themselves
> wrong.
> When "closed" is treated as "fixed", problems stay hidden, and people pay for it.

**Captions on the cards:**
- Dec 2021: a security fix failed. 3 fixes in 8 days.
- 2018: a security fix made computers restart. Customers told to stop installing it.
- UK: errors reported for years. Nearly 1,000 people wrongly prosecuted.
- 15–24% of bug fixes were wrong (research study)

## 5. How it works, live in Jira (2:05 to 3:40)

**Screen:** real Jira, one ticket from start to finish.

| Screen | Voice |
|---|---|
| A ticket, "VPN drops every afternoon", is moved to Done. The StillFixed panel shows **Under warranty**. Caption: "Waits shortened to 1 minute for this demo. Normally days." | "Let's see it work. Here's a real ticket: someone's VPN keeps dropping. The fixer closes it. The moment it's closed, StillFixed starts the warranty." |
| The panel changes to **Is this still fixed?** with three buttons. | "When the warranty period ends, StillFixed asks the person who raised the ticket one simple question: is it still fixed? Yes, partly, or no. One click." |
| The **My confirmations** page, with the question listed. | "They can answer right on the ticket, or from one page that lists every question waiting for them." |
| Click **No, it came back**, type "Dropped again at 3 pm". The status changes to **In Progress**. A comment appears naming the fixer. | "Let's say the problem came back. One click on 'No'. StillFixed reopens the ticket and sends it straight back to the person who fixed it, with the note. No new ticket. No starting over." |
| The panel shows **Level 1 of 2** and who must act. | "Now the fixer has to act." |
| Time-skip caption. The panel shows **Level 2**, the project lead. Then **Stuck at level 2**. | "And if nobody does anything, StillFixed doesn't let it be forgotten. It moves up to the team lead. If it's still ignored, it's marked as stuck, so it can't hide." |
| **Show history**: every step with its time, and the **History verified** badge. | "Every step is written down with who and when, in a history that can't be quietly changed. If anyone edits or deletes a record, it shows." |

## 6. What the team lead sees (3:40 to 4:05)

**Screen:** the **StillFixed team** page, scrolling slowly.

**Voice:**
> For the team lead, StillFixed shows how many fixes held and how many came back, by type of
> work and by month. It puts fixes made by people and fixes made by AI agents side by side. And it
> spots the kinds of problems that keep coming back, so the team can fix the root cause, not just
> the symptom.

## 7. Just ask (4:05 to 4:25)

**Screen:** Ask Rovo, the StillFixed agent, the question "What is stuck right now?" typed, and the
answer appearing.

**Voice:**
> You can also just ask. StillFixed comes with an AI assistant in Atlassian's Rovo. It answers
> only from StillFixed's real data, it can only show what you're allowed to see, and it never
> changes anything.

## 8. Close (4:25 to 4:45)

**Screen:** short text: "Built on Atlassian Forge · No data leaves Atlassian · 200 automated
tests". Then the end card: StillFixed, "Every fix comes with a warranty",
github.com/PRushi00/stillfixed. Held 3 seconds.

**Voice:**
> StillFixed is built entirely on Atlassian Forge. Your data never leaves Atlassian.
> Because closed should mean fixed. StillFixed: every fix comes with a warranty.

---

## Sources (go in the YouTube description)

- Log4Shell fix incomplete (CVE-2021-45046): https://nvd.nist.gov/vuln/detail/cve-2021-45046 ;
  versions 2.15.0 (10 Dec 2021), 2.16.0 (14 Dec), 2.17.0 (18 Dec).
- Spectre patch pulled for reboots, 22 Jan 2018:
  https://www.theverge.com/2018/1/22/16919426/intel-advises-pause-deployment-of-spectre-patch
- Post Office Horizon scandal: https://www.postalmuseum.org/collections/post-office-horizon-scandal/
  and https://www.bbc.com/news/articles/cvgeq7z4ylyo
- 15–24% of fixes incorrect: Yin et al., "How do fixes become bugs?", FSE 2011,
  https://www.eecg.utoronto.ca/~yuan/papers/incorrect_fix_abstract.html
- Failure demand: https://en.wikipedia.org/wiki/Failure_demand
- Voice: Kokoro text-to-speech (Apache 2.0). Music: generated in code.
