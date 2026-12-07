// Render the illustrated scenes in scenes.html to video, frame by frame, in headless Chromium (no window,
// no login). Timing comes from out/build/timing.json, written by build.py.
//   node render-scenes.mjs 1 2 3            -> out/build/scene-1.mp4 ...
//   node render-scenes.mjs --still 2 5 9.5  -> out/build/still-2-5.png, still-2-9.5.png (for checking)
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const FPS = 30;
const timing = JSON.parse(readFileSync('out/build/timing.json', 'utf8'));
const args = process.argv.slice(2);
const still = args[0] === '--still';

async function open(browser, sec) {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  await page.addInitScript((t) => { window.__T = t; }, timing[sec]);
  await page.goto(`${pathToFileURL('scenes.html').href}?s=${sec}`);
  await page.waitForFunction(() => window.__ready === true);
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].map((i) => i.decode().catch(() => { throw new Error(`image failed: ${i.src}`); })));
  });
  return page;
}

const browser = await chromium.launch();
if (still) {
  const [sec, ...times] = args.slice(1);
  const page = await open(browser, sec);
  for (const t of times) {
    await page.evaluate((s) => window.__seek(s), Number(t));
    await page.screenshot({ path: `out/build/still-${sec}-${t}.png` });
  }
} else {
  for (const sec of args) {
    const page = await open(browser, sec);
    const frames = Math.round(timing[sec].dur * FPS);
    const ff = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'image2pipe', '-c:v', 'mjpeg', '-r', String(FPS),
      '-i', '-', '-an', '-c:v', 'libx264', '-preset', 'fast', '-crf', '16', '-pix_fmt', 'yuv420p', '-r', String(FPS),
      `out/build/scene-${sec}.mp4`], { stdio: ['pipe', 'inherit', 'inherit'] });
    const done = new Promise((ok, fail) => ff.on('close', (c) => (c ? fail(new Error(`ffmpeg exit ${c}`)) : ok())));
    for (let f = 0; f < frames; f++) {
      await page.evaluate((s) => window.__seek(s), f / FPS);
      const jpg = await page.screenshot({ type: 'jpeg', quality: 92 });
      if (!ff.stdin.write(jpg)) await new Promise((r) => ff.stdin.once('drain', r));
    }
    ff.stdin.end();
    await done;
    await page.close();
    console.log(`scene ${sec}: ${frames} frames`);
  }
}
await browser.close();
