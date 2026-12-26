/**
 * features.test.js — real-browser tests. Chromium loads the extension (test build) and drives test/test-form.html.
 *   cd e2e && npm test
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { start } = require('../harness');

const DEVANAGARI = /[ऀ-ॿ]/;
let h;
test.before(async () => { h = await start(); });
test.after(async () => { if (h) await h.stop(); });

/** Run a test body on a fresh page of the test site, then close the page. */
async function onPage(path, body) {
  const page = await h.open(path);
  try { await body(page); } finally { await page.close(); }
}
const joined = (texts) => texts.join(' | ');

test('A. native validation: every wrong field gets a tooltip, in plain words', { timeout: 60000 }, async () => {
  await h.setSettings({ lang: 'en' });
  await onPage('/test-form.html', async (page) => {
    await page.getByRole('button', { name: 'Submit A' }).click();
    await page.waitForFunction(() => document.querySelector('formguard-root') !== null);
    await page.waitForTimeout(1200);
    const tips = joined(await h.tipTexts(page));
    assert.match(tips, /PIN code: 2 more numbers needed/);
    assert.match(tips, /Mobile number: 5 more numbers needed/);
    // "1234 5678" is 8 digits + a space: must say 4 more, not 3
    assert.match(tips, /Aadhaar number: 4 more numbers needed/);
    assert.strictEqual((await h.tipTexts(page)).length, 12);
    assert.strictEqual(await h.badge(page), '12');
  });
});

test('Hindi: the same page, explained in Hindi', { timeout: 60000 }, async () => {
  await h.setSettings({ lang: 'hi' });
  try {
    await onPage('/test-form.html', async (page) => {
      await page.getByRole('button', { name: 'Submit A' }).click();
      await page.waitForTimeout(1500);
      const tips = await h.tipTexts(page);
      assert.ok(tips.length >= 10, 'tooltips: ' + tips.length);
      assert.match(joined(tips), /पिन कोड: 2 अंक और चाहिए/);
      assert.ok(tips.every((t) => DEVANAGARI.test(t)), 'every chip should contain Hindi: ' + joined(tips.filter((t) => !DEVANAGARI.test(t))));
    });
  } finally { await h.setSettings({ lang: 'en' }); }
});

test('E. a banner for the whole form is explained as a sign-in problem', { timeout: 60000 }, async () => {
  await onPage('/test-form.html', async (page) => {
    await page.locator('#e-user').fill('someone');
    await page.locator('#loginE').click();
    await page.waitForTimeout(1500);
    assert.match(joined(await h.tipTexts(page)), /Sign-in problem/);
  });
});

test('a server-rendered error banner is found right after a reload, but a permanent red legend is not', { timeout: 60000 }, async () => {
  await onPage('/login-error.html', async (page) => {
    await page.locator('formguard-root .mark').first().waitFor({ timeout: 8000 });
    assert.match(joined(await h.tipTexts(page)), /Sign-in problem/);
  });
  await onPage('/static-legend.html', async (page) => {
    await page.waitForTimeout(1500);
    assert.strictEqual((await h.tipTexts(page)).length, 0, 'a mandatory-fields legend is not an error');
  });
});

test('live counter: "5 of 10 numbers", turns into a tick when the count is right', { timeout: 60000 }, async () => {
  await onPage('/test-form.html', async (page) => {
    const mobile = page.locator('#a-mobile');
    await mobile.fill('');
    await mobile.pressSequentially('98765');
    const hint = page.locator('formguard-root .hint');
    await hint.waitFor({ timeout: 5000 });
    assert.match(await hint.innerText(), /Mobile number: 5 of 10 numbers/);
    assert.ok(await hint.evaluate((n) => n.offsetHeight) < 34, 'the counter stays on one line');
    await mobile.pressSequentially('43210');
    assert.match(await hint.innerText(), /✓ 10 numbers/);
    assert.ok(await hint.evaluate((n) => n.classList.contains('ok')), 'counter should turn green');
    await page.locator('#a-name').focus();                       // leaving the field hides the counter
    await page.waitForTimeout(300);
    assert.strictEqual(await page.locator('formguard-root .hint').count(), 0);
  });
});

test('clicking a button only marks ITS part of the page, not every form', { timeout: 60000 }, async () => {
  await onPage('/test-form.html', async (page) => {
    await page.getByRole('button', { name: /Generate 300 KB image/ }).click();
    await page.waitForTimeout(1500);
    const tips = joined(await h.tipTexts(page));
    assert.doesNotMatch(tips, /PIN code|Mobile number|Aadhaar/, 'section A must stay quiet: ' + tips);
  });
});

test('a button in a part of the page with no fields does not mark the other forms', { timeout: 60000 }, async () => {
  await onPage('/test-form.html', async (page) => {
    await page.locator('#loadStep2').click();                   // its section has no fields yet
    await page.waitForTimeout(1500);
    assert.deepStrictEqual(await h.tipTexts(page), []);
  });
});

test('I. a form labelled in Hindi is recognised', { timeout: 60000 }, async () => {
  await h.setSettings({ lang: 'hi' });
  try {
    await onPage('/test-form.html', async (page) => {
      await page.locator('#hindiSubmit').click();
      await page.waitForTimeout(1500);
      const tips = joined(await h.tipTexts(page));
      assert.match(tips, /मोबाइल नंबर: 5 अंक और चाहिए/);
      assert.match(tips, /आधार नंबर/);
      assert.match(tips, /पिन कोड[\s\S]*2 अंक/);
    });
  } finally { await h.setSettings({ lang: 'en' }); }
});

test('demo site: every step of the demo story works', { timeout: 120000 }, async () => {
  await onPage('/demo.html', async (page) => {
    // step 1: one box correct, one empty, the rest wrong
    await page.locator('#fillMistakes').click();
    await page.locator('#name').fill('Rahul Kumar');
    await page.locator('#email').fill('');
    await page.locator('#save').click();
    await page.waitForTimeout(1500);
    let tips = await h.tipTexts(page);
    const all = joined(tips);
    assert.strictEqual(tips.length, 5, all);                       // no note on the correct name, no fake banner
    assert.doesNotMatch(all, /Name|Problem with this form/);
    assert.match(all, /Mobile number/);
    assert.match(all, /Aadhaar number: 1 more number needed/);
    assert.match(all, /IFSC code: 1 more letter or number needed/);

    // the site and FormGuard both in Hindi
    await h.setSettings({ lang: 'hi' });
    await page.getByRole('button', { name: 'हिन्दी' }).click();
    await page.waitForTimeout(1500);
    tips = await h.tipTexts(page);
    assert.match(joined(tips), /मोबाइल नंबर/);
    assert.ok(tips.every((x) => DEVANAGARI.test(x)), joined(tips));
    await h.setSettings({ lang: 'en' });
    await page.getByRole('button', { name: 'English' }).click();

    // step 2: wrong photo, fixed in one click
    await page.locator('#samplePhoto').click();
    const fix = page.locator('formguard-root .tip button.btn', { hasText: 'Fix the picture size' });
    await fix.waitFor({ timeout: 10000 });
    await fix.click();
    await page.waitForFunction(() => !document.getElementById('photoErr').textContent, null, { timeout: 15000 });

    // step 3: one banner for the whole form
    // the mouse is already on the box when the error appears: the card must open without moving it again.
    // (The red banner pushes the boxes down, so User ID ends up where Password was.)
    await page.locator('.steps [data-step="3"]').click();
    await page.locator('#pass').hover();
    await page.evaluate(() => document.getElementById('fillLogin').click());
    await page.locator('formguard-root .tip:not(.closed)', { hasText: 'Sign-in problem' }).waitFor({ timeout: 5000 });

    // the presenter's button fills in the right login, and the application goes through
    await page.locator('#fixAll').click();
    await page.locator('#loginBtn').click();
    assert.ok(await page.locator('#step4').isVisible());
  });
});

test('G. a form inside an iframe is detected, and the badge adds the frames up', { timeout: 60000 }, async () => {
  await onPage('/test-form.html', async (page) => {
    const frame = page.frameLocator('#formFrame');
    await frame.locator('#iframeSubmit').click();
    await frame.locator('formguard-root .mark').first().waitFor({ timeout: 8000 });
    const tips = joined(await frame.locator('formguard-root .tip').allInnerTexts());
    assert.match(tips, /Mobile number/);
    assert.match(tips, /PIN code/);
    await page.waitForTimeout(600);
    assert.strictEqual(await h.badge(page), '2');
  });
});

test('F. a form inside an open Shadow DOM is detected', { timeout: 60000 }, async () => {
  await onPage('/test-form.html', async (page) => {
    await page.locator('#s-check').click();                      // Playwright pierces open shadow roots
    await page.locator('formguard-root .mark').first().waitFor({ timeout: 8000 });
    assert.match(joined(await h.tipTexts(page)), /Mobile number/);
  });
});

test('D. signature upload: card keeps its button, fix works, an "attached" chip stays', { timeout: 90000 }, async () => {
  await onPage('/test-form.html', async (page) => {
    await page.getByRole('button', { name: /Generate 300 KB image/ }).click();
    const fix = page.locator('formguard-root .tip button.btn');
    await fix.waitFor({ timeout: 8000 });
    assert.match(await fix.innerText(), /Make it smaller for me \(under 20 KB\)/);
    await fix.click();
    await page.locator('formguard-root').getByText('Upload or Submit').first().waitFor({ timeout: 10000 });
    const file = await page.evaluate(() => { const f = document.getElementById('d-sign').files[0]; return { name: f.name, size: f.size }; });
    assert.ok(file.size <= 20 * 1024, `signature should be <= 20 KB, got ${file.size}`);
    assert.match(file.name, /_resized\.jpg$/);
    // the real input is hidden, so FormGuard leaves a visible "attached" note after the success card fades
    await page.locator('formguard-root').getByText('File attached').first().waitFor({ timeout: 15000 });
  });
});

test('Z. project ZIP over the limit: node_modules is left out on the device and the ZIP fits', { timeout: 90000 }, async () => {
  const zlib = require('node:zlib');
  const crypto = require('node:crypto');
  const files = [['FraudShield/src/app.js', Buffer.from('console.log("FraudShield");\n'.repeat(200))],
    ['FraudShield/node_modules/big/lib.bin', crypto.randomBytes(1600 * 1024)]];
  const parts = [], central = [];
  let offset = 0;
  for (const [n, raw] of files) {
    const name = Buffer.from(n), h = Buffer.alloc(30), c = Buffer.alloc(46);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt32LE(zlib.crc32(raw), 14);
    h.writeUInt32LE(raw.length, 18); h.writeUInt32LE(raw.length, 22); h.writeUInt16LE(name.length, 26);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt32LE(zlib.crc32(raw), 16);
    c.writeUInt32LE(raw.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(name.length, 28); c.writeUInt32LE(offset, 42);
    parts.push(h, name, raw); central.push(c, name);
    offset += 30 + name.length + raw.length;
  }
  const cd = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(2, 8); end.writeUInt16LE(2, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  const buffer = Buffer.concat([...parts, cd, end]);

  await onPage('/test-form.html', async (page) => {
    await page.locator('#z-file').setInputFiles({ name: 'FraudShield.zip', mimeType: 'application/zip', buffer });
    const fix = page.locator('formguard-root .tip button.btn', { hasText: 'Make the ZIP smaller' });
    await fix.waitFor({ timeout: 10000 });
    assert.match(await fix.innerText(), /leave out node_modules/);
    assert.match(joined(await h.tipTexts(page)), /limit is 1\.0 MB/);
    await fix.click();
    await page.locator('formguard-root').getByText('Done! The ZIP is now').first().waitFor({ timeout: 20000 });
    const r = await page.evaluate(() => {
      const f = document.getElementById('z-file').files[0];
      return { name: f.name, size: f.size, err: document.getElementById('z-err').textContent };
    });
    assert.equal(r.name, 'FraudShield.zip');
    assert.ok(r.size < 1048576, 'size ' + r.size);
    assert.equal(r.err, '', 'the site accepts the smaller ZIP');
  });
});

test('H. pixel-size rule: wrong picture is detected and fixed to exactly 200 x 230 under 50 KB', { timeout: 90000 }, async () => {
  await onPage('/test-form.html', async (page) => {
    await page.getByRole('button', { name: /Generate 900 × 500 photo/ }).click();
    const fix = page.locator('formguard-root .tip button.btn', { hasText: 'Fix the picture size' });
    await fix.waitFor({ timeout: 10000 });
    assert.match(joined(await h.tipTexts(page)), /900×500 pixels, but the site wants 200×230/);
    await fix.click();
    await page.locator('formguard-root').getByText('200×230 pixels').first().waitFor({ timeout: 10000 });
    const r = await page.evaluate(async () => {
      const f = document.getElementById('h-photo').files[0];
      const b = await createImageBitmap(f);
      return { w: b.width, h: b.height, size: f.size };
    });
    assert.deepStrictEqual([r.w, r.h], [200, 230]);
    assert.ok(r.size <= 50 * 1024, 'size ' + r.size);
  });
});

test('popup: plain status, Hindi switch, and the settings are reachable', { timeout: 60000 }, async () => {
  const id = new URL(h.worker.url()).host;
  const popup = await h.context.newPage();
  try {
    await popup.goto(`chrome-extension://${id}/popup/popup.html`);
    await popup.locator('#statusTitle').waitFor();
    // opened as a normal tab, the popup is looking at a browser page: it must say so, in words
    assert.match(await popup.locator('#statusTitle').innerText(), /can't work on this page/);
    await popup.getByRole('button', { name: 'हिन्दी' }).click();
    await popup.waitForTimeout(400);
    assert.match(await popup.locator('#statusTitle').innerText(), DEVANAGARI);
    assert.strictEqual((await h.getStorage('lang')).lang, 'hi');
    await popup.locator('#gear').click();
    assert.ok(await popup.locator('#liveHint').isVisible());
    assert.ok(await popup.locator('#textSize').isVisible());
  } finally {
    await h.setSettings({ lang: 'en' });
    await popup.close();
  }
});

test('text size and high contrast reach the tooltip', { timeout: 60000 }, async () => {
  await h.setSettings({ textSize: 'xlarge', contrast: true });
  try {
    await onPage('/test-form.html', async (page) => {
      await page.getByRole('button', { name: 'Submit A' }).click();
      await page.waitForTimeout(1200);
      const host = page.locator('formguard-root');
      assert.strictEqual(await host.evaluate((n) => n.style.getPropertyValue('--s')), '1.4');
      assert.strictEqual(await host.evaluate((n) => n.hasAttribute('data-contrast')), true);
    });
  } finally { await h.setSettings({ textSize: 'normal', contrast: false }); }
});

test('privacy report page shows zero requests', { timeout: 60000 }, async () => {
  const id = new URL(h.worker.url()).host;
  const page = await h.context.newPage();
  try {
    await page.goto(`chrome-extension://${id}/report/report.html`);
    await page.locator('#netBody .big').waitFor();
    assert.match(await page.locator('#netBody .big').innerText(), /^0 requests · 0 bytes/);
  } finally { await page.close(); }
});

test('PRIVACY: after all of the above, FormGuard made no outside requests and sent nothing', async () => {
  const outside = h.requests.filter((r) => !r.url.startsWith(h.origin) && !r.url.startsWith('chrome-extension://')
    && !r.url.startsWith('data:') && !r.url.startsWith('blob:') && !r.url.startsWith('about:'));
  assert.deepStrictEqual(outside.map((r) => r.url), []);
  const { auditLog = [] } = await h.getStorage('auditLog');
  assert.strictEqual(auditLog.filter((e) => e.kind === 'sent').length, 0);
  assert.ok(auditLog.length > 5, 'the activity log should have recorded the reads');
});

test('each wrong box has an error symbol; only the box under the mouse is explained, to its right', { timeout: 60000 }, async () => {
  await onPage('/test-form.html', async (page) => {
    await page.getByRole('button', { name: 'Submit A' }).click();
    await page.locator('formguard-root .mark').first().waitFor({ timeout: 8000 });
    await page.waitForTimeout(800);
    const open = page.locator('formguard-root .tip:not(.closed)');
    assert.strictEqual(await page.locator('formguard-root .mark').count(), 12);
    assert.strictEqual(await open.count(), 0, 'nothing is explained until the user points at a box');
    await page.locator('#a-mobile').hover();
    await open.waitFor({ timeout: 3000 });
    assert.strictEqual(await open.count(), 1);
    assert.match(await open.innerText(), /Mobile number/);
    const box = await page.locator('#a-mobile').boundingBox(), card = await open.boundingBox();
    assert.ok(card.x >= box.x + box.width, 'the card is on the right of the box');
    await page.mouse.move(2, 2);
    await page.waitForTimeout(600);
    assert.strictEqual(await open.count(), 0);
    await page.locator('#a-mobile').fill('9876543210');
    await page.waitForTimeout(1200);
    assert.doesNotMatch(joined(await h.tipTexts(page)), /Mobile number/);
  });
});

test('popup: the Errors tab lists every problem with its solution, and the Chatbot answers', { timeout: 60000 }, async () => {
  await onPage('/test-form.html', async (page) => {
    await page.getByRole('button', { name: 'Submit A' }).click();
    await page.waitForTimeout(1200);
    const popup = await h.context.newPage();
    try {
      // a robot cannot open the real popup, so open it as a page and tell it which tab it belongs to
      await popup.addInitScript((url) => {
        const real = chrome.tabs.query.bind(chrome.tabs);
        chrome.tabs.query = async () => (await real({})).filter((t) => t.url === url);
        window.close = () => {};
      }, page.url());
      await popup.goto(`chrome-extension://${new URL(h.worker.url()).host}/popup/popup.html`);
      await popup.locator('.errs li').first().waitFor({ timeout: 8000 });
      assert.strictEqual(await popup.locator('.errs li').count(), 12);
      const row = popup.locator('.errs li', { hasText: 'Mobile number' });
      await row.locator('.err').click();
      assert.match(await row.locator('.detail').innerText(), /Add 5 more numbers/);
      if (process.env.SHOT) await popup.screenshot({ path: process.env.SHOT + '/errors.png' });
      await row.getByRole('button', { name: /Show this box/ }).click();
      await page.locator('formguard-root .tip:not(.closed)', { hasText: 'Mobile number' }).waitFor({ timeout: 3000 });
      if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT + '/page.png' });
      await popup.locator('#tab-chat').click();
      await popup.locator('.chat input').fill('What is IFSC?');
      await popup.locator('.chat form button').click();
      assert.match(await popup.locator('.msg').last().innerText(), /IFSC/);
      if (process.env.SHOT) await popup.screenshot({ path: process.env.SHOT + '/chat.png' });
    } finally { await popup.close(); }
  });
});

test('AI chatbot: nothing is sent while it is off; when on it answers, and falls back if the server is down', { timeout: 60000 }, async () => {
  const got = [];
  const server = require('node:http').createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; }).on('end', () => {
      got.push({ url: req.url, body });
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ ok: true, answer: 'Hello from the AI' }));
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const serverUrl = `http://127.0.0.1:${server.address().port}/explain`;
  const popup = await h.context.newPage();
  const ask = async (q) => {
    const before = await popup.locator('.msg').count();
    await popup.locator('.chat input').fill(q);
    await popup.locator('.chat form button').click();
    await popup.waitForFunction((n) => document.querySelectorAll('.msg').length > n && !document.querySelector('.msg.wait'), before);
    await popup.waitForTimeout(200);
    return popup.locator('.msg').last().innerText();
  };
  try {
    await h.setSettings({ serverUrl, aiChat: false });
    await popup.goto(`chrome-extension://${new URL(h.worker.url()).host}/popup/popup.html`);
    await popup.locator('#tab-chat').click();
    assert.match(await ask('What is IFSC?'), /IFSC/);
    assert.strictEqual(got.length, 0);

    await popup.locator('#gear').click();
    await popup.locator('#aiChat').check();
    await popup.locator('#gear').click();
    await popup.waitForTimeout(400);
    assert.match(await popup.locator('#privacyLine').innerText(), /AI chatbot is ON/);
    assert.match(await ask('Is 9876543210 a good number?'), /Hello from the AI/);
    assert.strictEqual(got[0].url, '/chat');
    assert.doesNotMatch(got[0].body, /9876543210/);
    const { auditLog } = await h.getStorage('auditLog');
    assert.ok(auditLog.some((e) => e.kind === 'sent' && /chat question/.test(e.detail)), 'sending is recorded');
    if (process.env.SHOT) await popup.screenshot({ path: process.env.SHOT + '/aichat.png', fullPage: true });

    server.closeAllConnections(); await new Promise((r) => server.close(r));
    const offline = await ask('What is IFSC?');
    assert.match(offline, /not running/);
    assert.match(offline, /11 characters/);
  } finally {
    await h.setSettings({ aiChat: false, serverUrl: 'http://localhost:3000/explain' });
    await popup.close();
    server.close();
  }
});
