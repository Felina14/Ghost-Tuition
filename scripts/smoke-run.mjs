#!/usr/bin/env node
// Browser smoke check for Photo Run (Felina's review after photo-run-polish task 9, point 7). Not part of `npm test`.
//
// Usage: start the dev server (`npm run dev`), then `npm run smoke:run`, optionally with the address: `npm run smoke:run -- http://localhost:5173`.
// It opens #/run in a real headless browser at 1280x720, picks the first sample scene, presses Play, checks that the road canvas is visible
// with a non-zero size and that road pixels are drawn, starts the run, plays without moving until the end overlay, and saves screenshots.
// Screenshots: smoke-run-setup.png, smoke-run-start.png and smoke-run-end.png in SMOKE_OUT (default: the system temporary folder).
// It uses Playwright only if it is installed; otherwise it prints how to install it and exits with code 2. Nothing is sent anywhere.

const base = (process.argv[2] ?? process.env.SMOKE_URL ?? 'http://localhost:5173').replace(/\/$/, '');
// Screenshots go to the system's temporary folder unless SMOKE_OUT names another, so the repository stays clean.
const outDir = process.env.SMOKE_OUT ?? (await import('node:os')).tmpdir();
const VIEW = { width: 1280, height: 720 };

let chromium;
try {
  ({ chromium } = await import('playwright'));
} catch {
  console.log('Playwright is not installed, so the browser smoke check cannot run.');
  console.log('Install it once (not saved to package.json):  npm install --no-save playwright && npx playwright install chromium');
  console.log('Then start the dev server (npm run dev) and run:   npm run smoke:run');
  process.exit(2);
}

const fail = (msg) => {
  console.error(`SMOKE FAIL: ${msg}`);
  process.exitCode = 1;
};

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: VIEW });
  await page.goto(`${base}/#/run`);
  await page.waitForSelector('.run-work .scene-button', { timeout: 20000 });
  await page.click('.run-work .scene-button');
  const play = page.locator('.run-work button.primary', { hasText: 'Play' }).first();
  await play.waitFor({ state: 'visible', timeout: 30000 });
  await page.waitForFunction(() => {
    const b = [...document.querySelectorAll('.run-work button.primary')].find((x) => x.textContent === 'Play');
    return b && !b.disabled;
  }, null, { timeout: 30000 });
  await page.screenshot({ path: `${outDir}/smoke-run-setup.png` });
  await play.click();

  const canvas = page.locator('.run-work .playfield canvas').first();
  await canvas.waitFor({ state: 'visible', timeout: 10000 });
  const box = await canvas.boundingBox();
  if (!box || box.width < 100 || box.height < 60) fail(`the road canvas is not visible with a real size: ${JSON.stringify(box)}`);
  else console.log(`road canvas: ${Math.round(box.width)} x ${Math.round(box.height)} at ${Math.round(box.x)}, ${Math.round(box.y)}`);
  if (box && (box.y + box.height > VIEW.height || box.x + box.width > VIEW.width)) fail(`the road canvas runs off the screen: ${JSON.stringify(box)}`);

  // Road pixels: the bottom middle of the canvas is the road (purple), not the night background.
  await page.waitForTimeout(500);
  const drawn = await page.evaluate(() => {
    const c = document.querySelector('.run-work .playfield canvas');
    const ctx = c?.getContext('2d');
    if (!c || !ctx) return null;
    const px = ctx.getImageData(Math.floor(c.width / 2), Math.floor(c.height * 0.95), 1, 1).data;
    return [px[0], px[1], px[2], px[3]];
  });
  if (!drawn || drawn[3] === 0 || (drawn[0] < 30 && drawn[1] < 30 && drawn[2] < 50)) fail(`no road drawn at the bottom of the canvas (pixel ${JSON.stringify(drawn)})`);
  else console.log(`road pixel at the bottom middle: rgba(${drawn.join(', ')})`);

  // Bones's demo, then the start overlay with its button.
  const start = page.locator('.run-work button.primary', { hasText: 'Start the run' });
  await start.waitFor({ state: 'visible', timeout: 60000 });
  const startBox = await start.boundingBox();
  // The hero stands in its own (middle) lane at the start overlay, not where Bones's demo ended.
  if (!startBox || startBox.y + startBox.height > VIEW.height) fail(`"Start the run" is not fully on screen: ${JSON.stringify(startBox)}`);
  await page.screenshot({ path: `${outDir}/smoke-run-start.png` });
  await start.click();

  // Play without moving until the end overlay.
  await page.waitForFunction(() => /Caught!|You made it!/.test(document.querySelector('.run-work [aria-atomic="true"]')?.textContent ?? ''), null, { timeout: 180000 });
  const again = page.locator('.run-work button.primary', { hasText: 'Play again' });
  await again.waitFor({ state: 'visible', timeout: 5000 }).catch(() => fail('"Play again" is not shown at the end overlay'));
  // Nothing may cover it: the element at its centre is the button itself.
  const onTop = await page.evaluate(() => {
    const b = [...document.querySelectorAll('.run-work button.primary')].find((x) => x.textContent === 'Play again');
    if (!b) return false;
    const r = b.getBoundingClientRect();
    return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === b && r.bottom <= window.innerHeight;
  });
  if (!onTop) fail('"Play again" is covered or off the screen');
  await page.screenshot({ path: `${outDir}/smoke-run-end.png` });
  console.log(`screenshots saved: ${outDir}/smoke-run-setup.png, smoke-run-start.png, smoke-run-end.png`);
} catch (error) {
  fail(error instanceof Error ? error.message : String(error));
} finally {
  await browser.close();
}
if (!process.exitCode) console.log('SMOKE OK');
