/**
 * screenshots.js — captures the Chrome Web Store screenshots (1280×800) from the real extension in Chromium.
 *   cd e2e && npm run screenshots        -> ../docs/screenshots/*.png
 * The popup is captured too: it is opened as a page, sized like the real popup, and told which tab it belongs to.
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { start } = require('./harness');

const OUT = path.join(__dirname, '..', 'docs', 'screenshots');

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const h = await start();
  const shot = async (page, name) => { await page.screenshot({ path: path.join(OUT, name) }); console.log('  saved', name); };
  const id = new URL(h.worker.url()).host;
  /** Scroll so that the form starts near the top, then point at one box: its card opens on the right. */
  const pointAt = async (page, box) => {
    await page.evaluate(() => window.scrollTo(0, document.getElementById('formA').getBoundingClientRect().top + window.scrollY - 140));
    await page.evaluate(() => document.activeElement.blur());   // closes Chrome's own "match the format" bubble
    await page.mouse.move(5, 5);
    await page.waitForTimeout(400);
    await page.locator(box).hover();
    await page.waitForTimeout(500);
  };
  try {
    await h.setSettings({ lang: 'en', liveHint: true });

    // 0: the demo scholarship portal (the README's main picture)
    const demo = await h.open('/demo.html');
    await demo.setViewportSize({ width: 1280, height: 720 });
    await demo.locator('#fillMistakes').click();
    await demo.locator('#save').click();
    await demo.waitForTimeout(1500);
    await demo.evaluate(() => { document.activeElement.blur(); document.getElementById('presenter').hidden = true; });
    await demo.locator('#mobile').hover();
    await demo.waitForTimeout(500);
    await shot(demo, '0-demo-portal.png');
    await demo.close();

    // 1 + 3: every wrong box has a symbol; pointing at a box shows its explanation on the right
    let page = await h.open('/test-form.html');
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.getByRole('button', { name: 'Submit A' }).click();
    await page.waitForTimeout(1500);
    await pointAt(page, '#a-pin');
    await shot(page, '1-english-notes.png');
    await pointAt(page, '#a-aadhaar');
    await page.locator('formguard-root .tip:not(.closed) .morebtn').click();
    await page.waitForTimeout(400);
    await shot(page, '3-card-expanded.png');

    // 6: the popup, looking at that same page
    const popup = await h.context.newPage();
    await popup.setViewportSize({ width: 380, height: 600 });
    await popup.addInitScript((url) => {
      const query = chrome.tabs.query.bind(chrome.tabs);
      chrome.tabs.query = async () => (await query({})).filter((t) => t.url === url);
    }, page.url());
    await popup.goto(`chrome-extension://${id}/popup/popup.html`);
    await popup.locator('.errs li').first().waitFor({ timeout: 8000 });
    await popup.waitForTimeout(500);
    await shot(popup, '6-popup-errors.png');
    await popup.locator('#tab-chat').click();
    await popup.locator('.chat input').fill('What is IFSC?');
    await popup.locator('.chat form button').click();
    await popup.waitForTimeout(800);
    await shot(popup, '6b-popup-chatbot.png');
    await popup.close();

    // 2: the same page in Hindi
    await h.setSettings({ lang: 'hi' });
    await page.waitForTimeout(1200);
    await pointAt(page, '#a-pin');
    await shot(page, '2-hindi-notes.png');
    await h.setSettings({ lang: 'en' });
    await page.close();

    // 4: live counter, green
    page = await h.open('/test-form.html');
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.evaluate(() => window.scrollTo(0, document.getElementById('formA').getBoundingClientRect().top + window.scrollY - 140));
    const mobile = page.locator('#a-mobile');
    await mobile.fill('');
    await mobile.pressSequentially('9876543210');
    await page.waitForTimeout(500);
    await shot(page, '4-live-counter.png');
    await page.close();

    // 5: file card with the fix button, then the success note
    page = await h.open('/test-form.html');
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.getByRole('button', { name: /Generate 300 KB image/ }).click();
    await page.locator('formguard-root .tip button.btn').waitFor({ timeout: 8000 });
    await page.evaluate(() => window.scrollTo(0, document.getElementById('d-sign').parentElement.getBoundingClientRect().top + window.scrollY - 200));
    await page.waitForTimeout(500);
    await shot(page, '5-file-fix-button.png');
    await page.locator('formguard-root .tip button.btn').click();
    await page.locator('formguard-root').getByText('Upload or Submit').first().waitFor({ timeout: 10000 });
    await page.waitForTimeout(500);
    await shot(page, '5b-file-fixed.png');
    await page.close();

    // 7: privacy report
    page = await h.context.newPage();
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`chrome-extension://${id}/report/report.html`);
    await page.waitForTimeout(800);
    await shot(page, '7-privacy-report.png');
    await page.close();
  } finally { await h.stop(); }
  console.log('Screenshots in', OUT);
})().catch((e) => { console.error('SCREENSHOTS FAILED:', e.message); process.exit(1); });
