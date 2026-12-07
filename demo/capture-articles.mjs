// Screenshot the real article passages shown in the "Real damage" section, with the key words
// highlighted. Headless Chromium, no login, no cookies kept. Run: node capture-articles.mjs
// Output: out/art/<name>.png (the paragraph) and out/art/<name>-title.png (the page heading).
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const WIKI = { title: 'h1#firstHeading .mw-page-title-main', hide: ['sup.reference', '.mw-editsection'] };
const CAPTURES = [
  { name: 'log4j-severe', url: 'https://en.wikipedia.org/wiki/Log4Shell', ...WIKI, block: 'p',
    find: 'the single biggest, most critical vulnerability ever',
    marks: ['the single biggest, most critical vulnerability ever', 'arguably the most severe vulnerability ever'] },
  { name: 'log4j-nvd', url: 'https://nvd.nist.gov/vuln/detail/cve-2021-45046',
    title: '[data-testid="page-header-vuln-id"]', hide: [], block: '[data-testid="vuln-description"]',
    find: 'was incomplete', marks: ['the fix to address CVE-2021-44228 in Apache Log4j 2.15.0 was incomplete'] },
  { name: 'spectre', url: 'https://en.wikipedia.org/wiki/Spectre_(security_vulnerability)', ...WIKI, block: 'p',
    find: 'disabled the problematic Intel Microcode fix',
    marks: ['caused reboots, system instability, and data loss or corruption'] },
  { name: 'postoffice', url: 'https://en.wikipedia.org/wiki/British_Post_Office_scandal', ...WIKI, block: 'p',
    find: 'more than 900 subpostmasters were wrongfully convicted',
    marks: ['more than 900 subpostmasters were wrongfully convicted', 'imprisonments'] },
];

mkdirSync('out/art', { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1000, height: 1200 }, deviceScaleFactor: 2 });
for (const c of CAPTURES) {
  await page.goto(c.url, { waitUntil: 'networkidle', timeout: 90000 });
  await page.waitForSelector(c.block, { state: 'attached', timeout: 30000 });
  const found = await page.evaluate(({ block, find, marks, hide }) => {
    for (const sel of hide) document.querySelectorAll(sel).forEach((e) => e.remove());
    const el = [...document.querySelectorAll(block)].find((e) => e.textContent.includes(find));
    if (!el) return false;
    // Wrap each marked phrase, even when it spans links, by splitting the text nodes it covers.
    for (const m of marks) {
      const nodes = [];
      const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      while (w.nextNode()) nodes.push(w.currentNode);
      const full = nodes.map((n) => n.data).join('');
      const a = full.indexOf(m);
      if (a < 0) continue;
      const b = a + m.length;
      let pos = 0;
      for (const n of nodes) {
        const s = pos, e = pos + n.data.length;
        pos = e;
        if (e <= a || s >= b) continue;
        const r = document.createRange();
        r.setStart(n, Math.max(a, s) - s);
        r.setEnd(n, Math.min(b, e) - s);
        const mark = document.createElement('mark');
        mark.style.cssText = 'background:#ffd84d;color:#000;padding:1px 2px;border-radius:3px';
        r.surroundContents(mark);
      }
    }
    el.style.cssText += ';font-size:21px;line-height:1.65;margin:0;padding:18px 24px;background:#fff';
    el.id = 'sf-target';
    return true;
  }, c);
  if (!found) { console.log(`MISSING ${c.name}`); continue; }
  const target = page.locator('#sf-target');
  await target.scrollIntoViewIfNeeded();
  await target.screenshot({ path: `out/art/${c.name}.png` });
  await page.locator(c.title).first().screenshot({ path: `out/art/${c.name}-title.png` });
  console.log(`ok ${c.name}`);
}
await browser.close();

