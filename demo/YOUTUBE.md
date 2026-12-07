# YouTube upload text (P. Rushi uploads by hand)

File: `demo/out/build/stillfixed-demo.mp4` (4:49, 1080p). Chapter times come from `build.py`'s
output; if the video is rebuilt with different timing, paste the new ones. Visibility: **Public** (contest rule).
Audience: "No, it's not made for kids". Captions are burned into the video.

## Title

StillFixed: every fix comes with a warranty (Atlassian Codegeist 2026)

## Description

Closed doesn't always mean fixed. StillFixed is a Jira app, built on Atlassian Forge, that checks
whether a fix really held. Days after a ticket is closed, it asks the person who raised it "Is this
still fixed?". If the answer is "No", it reopens the ticket, sends it back to the fixer, and
escalates until someone acts.

Everything in the live part is real Jira on the development site. For the demo, waits were shortened
to 1 minute with StillFixed's own testing setting (normally days), and the time spent waiting for
StillFixed's 5-minute clock was cut out.

Chapters
0:00 Closed. But is it fixed?
0:14 What StillFixed is
0:50 The problem: failure demand
1:21 Real damage
2:21 Live in Jira
3:46 What the team lead sees
4:12 Just ask (Rovo agent)
4:32 Built on Forge

Code: https://github.com/PRushi00/stillfixed
Judge setup guide: https://github.com/PRushi00/stillfixed/blob/master/JUDGES.md

Sources (the article passages shown in the video are screenshots of these pages)
- Log4Shell: https://en.wikipedia.org/wiki/Log4Shell
- Log4j fix incomplete (CVE-2021-45046), fixes 2.15.0 (10 Dec 2021), 2.16.0 (14 Dec), 2.17.0 (18 Dec): https://nvd.nist.gov/vuln/detail/cve-2021-45046
- Spectre, Intel fix that caused reboots: https://en.wikipedia.org/wiki/Spectre_(security_vulnerability)
- Intel told customers to stop installing it (Jan 2018): https://www.theverge.com/2018/1/22/16919426/intel-advises-pause-deployment-of-spectre-patch
- Post Office Horizon scandal: https://en.wikipedia.org/wiki/British_Post_Office_scandal and https://www.postalmuseum.org/collections/post-office-horizon-scandal/
- 15–24% of fixes incorrect: Yin et al., "How do fixes become bugs?", FSE 2011: https://www.eecg.utoronto.ca/~yuan/papers/incorrect_fix_abstract.html
- Failure demand: https://en.wikipedia.org/wiki/Failure_demand

Wikipedia text is CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/); highlights added.
NVD text is a US government work. The Jira screens and logo are from the real Jira site the demo ran on.

Voice: Kokoro text-to-speech (Apache 2.0), generated locally. Music: generated in code.
Built for Atlassian Codegeist 2026.
