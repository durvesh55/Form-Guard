/**
 * Unit tests for the on-device logic. Run with:   node --test tests/
 * (uses Node's built-in test runner — no install needed)
 */
const test = require('node:test');
const assert = require('node:assert');
const { regexToEnglish } = require('../extension/lib/regexToEnglish.js');
const { sanitizeText, buildSafePayload } = require('../extension/lib/sanitizer.js');
const { explain, findRule } = require('../extension/lib/ruleEngine.js');
const { RULES } = require('../extension/lib/rules.js');

test('regexToEnglish: common Indian patterns', () => {
  assert.strictEqual(regexToEnglish('[0-9]{6}').text, 'exactly 6 digits');
  assert.strictEqual(regexToEnglish('\\d{6}').text, 'exactly 6 digits');
  assert.strictEqual(regexToEnglish('[6-9][0-9]{9}').text, '1 digit from 6 to 9, then 9 digits');
  assert.strictEqual(regexToEnglish('[A-Z]{5}[0-9]{4}[A-Z]{1}').text,
    '5 uppercase letters, then 4 digits, then 1 uppercase letter');
  assert.strictEqual(regexToEnglish('^[A-Z]{4}0[A-Z0-9]{6}$').text,
    '4 uppercase letters, then the character "0", then 6 uppercase letters or digits');
  assert.strictEqual(regexToEnglish('[A-Za-z ]+').text, 'one or more letters or spaces');
  const pw = regexToEnglish('(?=.*\\d)(?=.*[a-z])(?=.*[A-Z]).{8,}');
  assert.strictEqual(pw.text, 'at least 8 characters; must contain at least one digit; must contain at least one lowercase letter; must contain at least one uppercase letter');
  assert.strictEqual(pw.minLength, 8);
  assert.strictEqual(regexToEnglish('(\\+91)?[6-9]\\d{9}').text.startsWith('optionally'), true);
});

test('regexToEnglish: lengths and fallbacks', () => {
  const r = regexToEnglish('[0-9]{6}');
  assert.deepStrictEqual([r.minLength, r.maxLength], [6, 6]);
  assert.strictEqual(regexToEnglish('[0-9]{4,8}').text, 'exactly 4 to 8 digits'.replace('exactly ', ''));
  assert.match(regexToEnglish('([a-z').text, /must match the format/);   // invalid regex
  assert.strictEqual(regexToEnglish('').text, '');
});

test('sanitizer removes PII', () => {
  const s = sanitizeText("'rahul@gmail.com' is invalid, phone 9876543210, aadhaar 2345 6789 0123, PAN ABCDE1234F");
  assert.ok(!/rahul|9876543210|2345|ABCDE1234F/.test(s.clean), s.clean);
  const types = s.removed.map((r) => r.type);
  assert.ok(types.includes('aadhaar') && types.includes('phone') && types.includes('pan'));
});

test('safe payload contains ONLY whitelisted keys', () => {
  const { payload } = buildSafePayload({ label: 'PIN', type: 'text', pattern: '\\d{6}', errorText: 'bad', valueLength: 4, value: 'SECRET', name: 'x' });
  assert.deepStrictEqual(Object.keys(payload).sort(), ['errorText', 'label', 'pattern', 'type', 'valueLength']);
  assert.ok(!JSON.stringify(payload).includes('SECRET'));
});

test('rule matching', () => {
  assert.strictEqual(findRule({ label: 'PIN Code' }).rule.id, 'pincode');
  assert.strictEqual(findRule({ label: 'Login PIN' }).rule.id, 'mpin');
  assert.strictEqual(findRule({ nameAttr: 'txtMobileNo' }).rule.id, 'mobile');
  assert.strictEqual(findRule({ label: 'Confirm Password', type: 'password' }).rule.id, 'confirm-password');
  assert.strictEqual(findRule({ label: 'Password', type: 'password' }).rule.id, 'password');
  assert.strictEqual(findRule({ label: 'User Name' }).rule.id, 'username');
  assert.strictEqual(findRule({ label: 'Company' }).rule.id, 'company'); // "pan" must not match inside "company"
  assert.strictEqual(findRule({ label: 'IFSC Code' }).rule.id, 'ifsc');
  assert.ok(RULES.length >= 15);
});

test('forms labelled in Hindi are recognised', () => {
  const id = (label) => { const m = findRule({ label, type: 'text' }); return m ? m.rule.id : null; };
  const cases = {
    'मोबाइल नंबर': 'mobile', 'फोन नंबर': 'mobile', 'आधार संख्या *': 'aadhaar', 'पिन कोड': 'pincode', 'पूरा नाम': 'name',
    'पिता का नाम': 'name', 'ई-मेल': 'email', 'जन्म तिथि': 'date', 'पासवर्ड': 'password', 'पासवर्ड की पुष्टि करें': 'confirm-password',
    'यूज़र नाम': 'username', 'खाता संख्या': 'bank-account', 'पैन नंबर': 'pan', 'ओटीपी': 'otp',
  };
  for (const [label, want] of Object.entries(cases)) assert.strictEqual(id(label), want, label);
  assert.strictEqual(id('उपनाम'), null);   // no match inside another word
  assert.strictEqual(id('आधारभूत जानकारी'), null);
});

test('"+91" in a mobile box is not counted as part of the number', () => {
  const { liveHint } = require('../extension/lib/ruleEngine.js');
  // "+91 98765 4321": 15 characters, 11 digits, but only 9 of them are the number
  const ctx = { label: 'Mobile No.', type: 'text', valueLength: 15, digitCount: 11, countryCode: true };
  const s = explain(ctx);
  assert.ok(s.lines.some((l) => l.text.startsWith('Remove +91')), JSON.stringify(s.lines));
  assert.ok(s.lines.some((l) => l.text === 'You typed 9. Add 1 more number.'), JSON.stringify(s.lines));
  assert.strictEqual(liveHint(ctx).text, 'Mobile number: 9 of 10 numbers');
  const full = explain({ ...ctx, valueLength: 14, digitCount: 12 });
  assert.strictEqual(full.headline, 'remove +91');
});

test('one-line summary: not cut at a symbol list, title not repeated', () => {
  const name = explain({ label: 'पूरा नाम', type: 'text', valueLength: 5, lang: 'hi' });
  assert.ok(!/#\s*\.$/.test(name.headline), name.headline);
  const pw = explain({ label: 'Password', type: 'password', valueLength: 8 });
  assert.ok(!pw.headline.startsWith('Password:'), pw.headline);
});

test('Hindi login banner and Hindi pixel sizes', () => {
  const s = explain({ label: 'यूज़र आईडी', type: 'text', formLevel: true, lang: 'hi', errorText: 'गलत यूज़र आईडी या पासवर्ड। आपके पास 2 प्रयास बाकी हैं।' });
  assert.strictEqual(s.title, 'लॉगिन में समस्या');
  assert.ok(s.lines.some((l) => l.text.includes('लॉक')), texts(s));
  const { parseDimensionText: P } = require('../extension/content/fileAssist.js');
  assert.deepStrictEqual(P('सिर्फ़ JPG · 200 × 230 पिक्सल · ज़्यादा से ज़्यादा 50 KB'), { w: 200, h: 230, mode: 'exact' });
});

test('the visible label beats a misleading hidden name', () => {
  // SuccessFactors-style: label says "Email Address:" but the input is named "username"
  const m = findRule({ label: 'Email Address:', nameAttr: 'username fbclc_userName', type: 'text' });
  assert.strictEqual(m.rule.id, 'email');
  assert.strictEqual(findRule({ label: 'Mobile No.', nameAttr: 'txtPin' }).rule.id, 'mobile');
  // no useful label -> the hidden name still works
  assert.strictEqual(findRule({ label: 'Enter value', nameAttr: 'txtAadhaarNumber' }).rule.id, 'aadhaar');
  assert.strictEqual(findRule({ label: '', nameAttr: 'user_name' }).rule.id, 'username');
  const s = explain({ label: 'Email Address:', nameAttr: 'username', type: 'text', required: true, valueLength: 0 });
  assert.strictEqual(s.ruleId, 'email');
  assert.ok(s.lines[0].text.includes('name@gmail.com'), s.lines[0].text);
});

const texts = (s) => [...s.lines.map((l) => l.text), ...s.points, s.summary].join(' | ');
const DEVANAGARI = /[\u0900-\u097F]/;

test('length feedback uses plain words and says what to do', () => {
  const s = explain({ label: 'PIN Code', type: 'text', errorText: 'Invalid input', valueLength: 4 });
  assert.ok(s.lines.some((l) => l.kind === 'action' && l.text === 'You typed 4. Add 2 more numbers.'), texts(s));
  assert.strictEqual(s.lines[0].kind, 'main');
  assert.ok(s.lines[0].text.includes('exactly 6 numbers'), s.lines[0].text);
  assert.ok(s.points[0].startsWith('The site only said'));
  const t = explain({ label: 'Mobile', type: 'tel', valueLength: 12 });
  assert.ok(t.lines.some((l) => l.text === 'You typed 12. Remove 2 numbers.'), texts(t));
  const one = explain({ label: 'PIN Code', type: 'text', valueLength: 5 });
  assert.ok(one.lines.some((l) => l.text.includes('Add 1 more number.')), texts(one)); // singular
});

test('digit fields count digits only, not spaces or dashes', () => {
  // "1234 5678" = 8 digits + 1 space (valueLength 9) -> 4 more numbers, not 3
  const a = explain({ label: 'Aadhaar number', type: 'text', valueLength: 9, digitCount: 8 });
  assert.ok(a.lines.some((l) => l.text === 'You typed 8. Add 4 more numbers.'), texts(a));
  assert.ok(a.lines.some((l) => l.text.startsWith('Remove spaces and dashes')), texts(a));
  assert.ok(a.headline.startsWith('4 more'), a.headline);
  // right count but separators: "1234 5678 9012" -> only the separator advice
  const c = explain({ label: 'Aadhaar number', type: 'text', valueLength: 14, digitCount: 12 });
  assert.ok(c.lines.some((l) => l.text.startsWith('Remove spaces and dashes')), texts(c));
  assert.ok(!c.lines.some((l) => /Add \d+ more/.test(l.text)), texts(c));
  // no separators -> same count either way
  const b = explain({ label: 'Aadhaar number', type: 'text', valueLength: 8, digitCount: 8 });
  assert.ok(b.lines.some((l) => l.text === 'You typed 8. Add 4 more numbers.'), texts(b));
  assert.ok(!b.lines.some((l) => l.text.startsWith('Remove spaces')), texts(b));
});

test('form-level banner is explained as a sign-in problem, not a username-format rule', () => {
  const s = explain({ label: 'Username', type: 'text', formLevel: true, valueLength: 3,
    errorText: 'Incorrect UserName or Password. If you have recently changed it, use the latest one. You have 3 attempts remaining.' });
  assert.strictEqual(s.ruleId, 'form-level');
  assert.strictEqual(s.title, 'Sign-in problem');
  assert.strictEqual(s.needsAI, false);
  assert.ok(s.lines.some((l) => l.kind === 'action' && l.text.includes('lock the account')), texts(s));
});

test('simple card: short main line + one action, long detail kept for "More help"', () => {
  const s = explain({ label: 'PIN Code', type: 'text', valueLength: 4 });
  assert.ok(s.lines.length <= 3, 'too many big lines: ' + s.lines.length);
  assert.ok(s.lines[0].text.length < 80, s.lines[0].text);
  assert.ok(s.ui && s.ui.more === 'More help');
  assert.ok(!/regex|rule:|digits? from/i.test(s.lines.map((l) => l.text).join(' ')), 'no jargon in the big lines');
});

test('Hindi: every part of the card is in Hindi', () => {
  const s = explain({ label: 'PIN Code', type: 'text', valueLength: 4, lang: 'hi' });
  assert.strictEqual(s.title, 'पिन कोड');
  assert.ok(DEVANAGARI.test(s.lines[0].text), s.lines[0].text);
  assert.ok(s.lines.some((l) => l.text === 'आपने 4 अंक डाले हैं। 2 अंक और डालिए।'), texts(s));
  assert.ok(DEVANAGARI.test(s.headline) && s.headline.includes('2 अंक'), s.headline);
  assert.strictEqual(s.ui.more, 'और मदद');
  assert.strictEqual(s.lang, 'hi');
  // no English leaks into the big lines or the chip
  assert.ok(!/[A-Za-z]{4,}/.test(s.lines.map((l) => l.text).join(' ') + s.headline), texts(s));
});

test('Hindi: digits-only counting, empty field, form-level banner, unknown field', () => {
  const a = explain({ label: 'Aadhaar number', type: 'text', valueLength: 9, digitCount: 8, lang: 'hi' });
  assert.ok(a.lines.some((l) => l.text === 'आपने 8 अंक डाले हैं। 4 अंक और डालिए।'), texts(a));
  assert.ok(a.lines.some((l) => l.text.includes('खाली जगह')), texts(a));
  const e = explain({ label: 'Full Name', type: 'text', required: true, valueLength: 0, lang: 'hi' });
  assert.ok(e.lines.some((l) => l.text.startsWith('यह खाना खाली है')), texts(e));
  const f = explain({ label: 'Username', type: 'text', formLevel: true, lang: 'hi',
    errorText: 'Incorrect UserName or Password. You have 1 attempts remaining.' });
  assert.strictEqual(f.title, 'लॉगिन में समस्या');
  assert.ok(f.lines.some((l) => l.text.includes('लॉक')), texts(f));
  const u = explain({ label: 'Widget code', type: 'text', errorText: 'Invalid', lang: 'hi' });
  assert.ok(DEVANAGARI.test(u.lines[0].text) && u.title === 'Widget code', texts(u));
});

test('every rule has Hindi wording, and unknown languages fall back to English', () => {
  const { RULE_TEXT } = require('../extension/lib/rulesText.js');
  for (const r of RULES) {
    const x = RULE_TEXT[r.id];
    assert.ok(x && x.simple, `rule ${r.id} has no simple English line`);
    assert.ok(x.hi && x.hi.title && DEVANAGARI.test(x.hi.simple), `rule ${r.id} has no Hindi wording`);
  }
  const s = explain({ label: 'PIN Code', type: 'text', valueLength: 4, lang: 'fr' });
  assert.strictEqual(s.lang, 'en');
  assert.strictEqual(s.title, 'PIN code');
});

test('site switch clears read/local notes but never sent/blocked entries', () => {
  const { pruneForSiteSwitch } = require('../extension/lib/auditLog.js');
  const log = [
    { kind: 'read', host: 'a.com' }, { kind: 'local', host: 'a.com' },
    { kind: 'sent', host: 'a.com', bytes: 104 }, { kind: 'blocked', host: 'a.com' }, { kind: 'read', host: 'a.com' },
  ];
  const { kept, removed } = pruneForSiteSwitch(log);
  assert.strictEqual(removed, 3);
  assert.deepStrictEqual(kept.map((e) => e.kind), ['sent', 'blocked']);
  assert.deepStrictEqual(pruneForSiteSwitch(undefined), { kept: [], removed: 0 });
  assert.strictEqual(pruneForSiteSwitch([{ kind: 'sent' }]).removed, 0);
});

test('popup + welcome text: English and Hindi have the same keys, and every data-i18n key exists', () => {
  require('../extension/popup/popupText.js');
  const { S } = globalThis.FG_UI;
  assert.deepStrictEqual(Object.keys(S.hi).sort(), Object.keys(S.en).sort());
  for (const k of Object.keys(S.hi)) {
    if (typeof S.hi[k] === 'string') assert.ok(DEVANAGARI.test(S.hi[k]), `Hindi text for "${k}" has no Hindi: ${S.hi[k]}`);
  }
  const fs = require('node:fs');
  for (const f of ['popup/popup.html', 'welcome/welcome.html']) {
    const html = fs.readFileSync(require('node:path').join(__dirname, '..', 'extension', f), 'utf8');
    for (const m of html.matchAll(/data-i18n="(\w+)"/g)) assert.ok(m[1] in S.en, `${f}: unknown text key ${m[1]}`);
  }
  assert.strictEqual(globalThis.FG_UI.t('hi', 'stProblems', { n: 2 }), '2 गलती मिली');
  assert.strictEqual(globalThis.FG_UI.t('en', 'stProblems', { n: 1 }), '1 problem found');
  assert.strictEqual(globalThis.FG_UI.t('fr', 'stOk'), 'No problems found');   // unknown language -> English
});

test('tooltip speech labels exist in both languages', () => {
  const a = explain({ label: 'PIN Code', type: 'text', valueLength: 4, lang: 'en' }).ui;
  const b = explain({ label: 'PIN Code', type: 'text', valueLength: 4, lang: 'hi' }).ui;
  assert.strictEqual(a.read, 'Read aloud');
  assert.ok(DEVANAGARI.test(b.read) && DEVANAGARI.test(b.stop) && DEVANAGARI.test(b.noVoice));
});

test('tooltip sentences: English and Hindi have identical keys, and file messages read well', () => {
  const I = require('../extension/lib/i18n.js');
  assert.deepStrictEqual(Object.keys(I._S.hi).sort(), Object.keys(I._S.en).sort());
  const en = I.t('en', 'faFixed', { from: '97 KB', to: '19 KB' });
  assert.ok(/Upload or Submit/.test(en) && !/nothing was uploaded/i.test(en), en);   // must not read like a failure
  assert.ok(DEVANAGARI.test(I.t('hi', 'faFixed', { from: '97 KB', to: '19 KB' })));
  assert.ok(I.t('en', 'faAttached', { name: 'sig.jpg', size: '19 KB' }).includes('sig.jpg'));
  assert.ok(I.t('hi', 'faTooBig', { size: '97 KB', max: '20 KB', guess: true }).includes('अंदाज़ा'));
  assert.ok(!I.t('en', 'faTooBig', { size: '97 KB', max: '20 KB', guess: false }).includes('guess'));
});

test('live counter: counts digits, goes green at the right length, stays silent for unknown or free-length fields', () => {
  const { liveHint } = require('../extension/lib/ruleEngine.js');
  assert.deepStrictEqual(liveHint({ label: 'Mobile number', type: 'tel', valueLength: 6, digitCount: 6 }), { text: 'Mobile number: 6 of 10 numbers', ok: false });
  assert.deepStrictEqual(liveHint({ label: 'Mobile number', type: 'tel', valueLength: 10, digitCount: 10 }), { text: 'Mobile number: ✓ 10 numbers', ok: true });
  assert.strictEqual(liveHint({ label: 'Mobile number', type: 'tel', valueLength: 12, digitCount: 12 }).text, 'Mobile number: 12 numbers — remove 2');
  // spaces/dashes are not counted: "1234 5678" is 8 numbers
  assert.strictEqual(liveHint({ label: 'Aadhaar number', type: 'text', valueLength: 9, digitCount: 8 }).text, 'Aadhaar number: 8 of 12 numbers');
  assert.strictEqual(liveHint({ label: 'Password', type: 'password', valueLength: 5 }).text, 'Password: 5 characters (at least 8)');
  assert.ok(liveHint({ label: 'Aadhaar number', type: 'text', valueLength: 9, digitCount: 8, lang: 'hi' }).text.startsWith('आधार नंबर: 12 अंक में से 8'));
  assert.strictEqual(liveHint({ label: 'Full Name', type: 'text', valueLength: 4 }), null);        // free length
  assert.strictEqual(liveHint({ label: 'Email address', type: 'email', valueLength: 4 }), null);
  assert.strictEqual(liveHint({ label: 'Widget code', type: 'text', valueLength: 4 }), null);      // unknown field
  assert.strictEqual(liveHint({ label: 'Date of Birth', type: 'date', valueLength: 0 }), null);    // not countable
  assert.strictEqual(liveHint({ label: 'PIN Code', type: 'text', valueLength: 3, maxLength: 4, minLength: 4 }).text, 'PIN code: 3 of 4 numbers'); // site attribute wins
});

test('OTP and captcha: the practical next step is the big "do this" line', () => {
  const o = explain({ label: 'OTP', type: 'text', valueLength: 6, validity: { patternMismatch: true } });
  assert.ok(o.lines.some((l) => l.kind === 'action' && l.text.includes('Resend OTP')), texts(o));
  assert.ok(!o.points.some((p) => p.includes('Resend OTP')), 'must not repeat it in More help');
  const c = explain({ label: 'Captcha', type: 'text', valueLength: 5, lang: 'hi', validity: { patternMismatch: true } });
  assert.ok(c.lines.some((l) => l.kind === 'action' && l.text.includes('रिफ़्रेश')), texts(c));
});

test('picture size rule is read from the site text, but not from file sizes or centimetres', () => {
  const { parseDimensionText: P } = require('../extension/content/fileAssist.js');
  assert.deepStrictEqual(P('Photo size 200 x 230 pixels'), { w: 200, h: 230, mode: 'exact' });
  assert.deepStrictEqual(P('Max 140×60 px'), { w: 140, h: 60, mode: 'max' });
  assert.deepStrictEqual(P('width 140 px, height 60 px'), { w: 140, h: 60, mode: 'exact' });
  assert.deepStrictEqual(P('Dimensions: min 300 x 300'), { w: 300, h: 300, mode: 'min' });
  assert.strictEqual(P('Upload photo 20 KB to 50 KB'), null);
  assert.strictEqual(P('size 3.5 x 4.5 cm'), null);
  assert.strictEqual(P('Image should be 20 x 50 KB'), null);
  assert.strictEqual(P(''), null);
});

test('file size limits: minimum, maximum and ranges in the wording sites use', () => {
  const { parseSizeText: P } = require('../extension/content/fileAssist.js');
  const K = 1024;
  const cases = [
    ['Max 50 KB', { max: 50 * K }],
    ['Upload photo (max 50 KB). Format: JPG', { max: 50 * K }],
    ['File size should be less than 100kb', { max: 100 * K }],
    ['Size should not be more than 50 KB', { max: 50 * K }],
    ['File must not exceed 2 MB', { max: 2048 * K }],
    ['Size should not be less than 20 KB', { min: 20 * K }],
    ['At least 10 KB', { min: 10 * K }],
    ['Minimum 20 KB, maximum 50 KB', { min: 20 * K, max: 50 * K }],
    ['Min. 20KB and Max. 50KB', { min: 20 * K, max: 50 * K }],
    ['20 KB minimum, 50 KB maximum', { min: 20 * K, max: 50 * K }],
    ['Maximum 50 KB, minimum 20 KB', { min: 20 * K, max: 50 * K }],
    ['Size 20 KB to 50 KB', { min: 20 * K, max: 50 * K }],
    ['20KB - 50KB', { min: 20 * K, max: 50 * K }],
    ['Photo size 20-50 KB', { min: 20 * K, max: 50 * K }],
    ['between 10 and 200 KB', { min: 10 * K, max: 200 * K }],
    // "to" inside "Photo" is not a range, and a second field's limit is not a minimum
    ['Photo max 100 KB. Signature max 20 KB', { max: 100 * K }],
    // the size of the chosen file, then the real limit
    ['Your file is 2 MB. Maximum allowed is 50 KB', { max: 50 * K }],
    ['No size named here', {}],
  ];
  for (const [text, want] of cases) assert.deepStrictEqual(P(text), want, text);
});

test('sanitizer: apostrophes are not quotes, and curly or straight quoted values are removed', () => {
  const plain = "You can't use this, it isn't allowed";
  assert.strictEqual(sanitizeText(plain).clean, plain);
  assert.strictEqual(sanitizeText('You can’t use this, it isn’t allowed').clean, 'You can’t use this, it isn’t allowed');
  for (const t of ["'Rahul' is not valid", '"Rahul" is not valid', '‘Rahul’ is not valid', '“Rahul” is not valid', "Name 'O'Brien' is not valid"]) {
    const s = sanitizeText(t);
    assert.ok(!/Rahul|Brien/.test(s.clean), `${t} -> ${s.clean}`);
    assert.ok(s.clean.endsWith('is not valid'), s.clean);
  }
});

test('unknown field asks for AI only when nothing local matches', () => {
  assert.strictEqual(explain({ label: 'Widget code', type: 'text', errorText: 'Invalid' }).needsAI, true);
  assert.strictEqual(explain({ label: 'Widget code', type: 'text', pattern: '[0-9]{3}' }).needsAI, false);
});

test('empty required box with no matching rule says it needs an answer, not "did not say what"', () => {
  for (const lang of ['en', 'hi']) {
    const r = explain({ lang, type: 'textarea', label: 'Tell us about your project', required: true, valueLength: 0, validity: { valueMissing: true } });
    assert.ok(!/did not say|कारण नहीं बताया/.test(r.lines[0].text), r.lines[0].text);
    assert.equal(r.needsAI, false);
  }
});

test('vague form banner says what to fill in the box under it', () => {
  const ctx = { label: 'Email', type: 'email', formLevel: true, errorText: 'An error occurred. Please try again.' };
  const empty = explain({ ...ctx, valueLength: 0 });
  assert.match(empty.lines[1].text, /"Email" box is empty.*@/);
  assert.match(empty.headline, /fill the "Email" box/);
  assert.match(explain({ ...ctx, valueLength: 9 }).lines[1].text, /^Check what you typed/);
});

test('every labelled box gets told what to fill', () => {
  const empty = { type: 'text', required: true, valueLength: 0, validity: { valueMissing: true } };
  const city = explain({ ...empty, label: 'Location (City)*' });
  assert.equal(city.ruleId, 'city');
  assert.match(city.lines[0].text, /city/i);
  const other = explain({ ...empty, label: 'What is your notice period?*' });
  assert.equal(other.lines[0].text, 'Write your answer for "What is your notice period?" in this box.');
  assert.equal(findRule({ label: 'Email Address', type: 'text' }).rule.id, 'email');
  assert.equal(findRule({ label: 'Company name', type: 'text' }).rule.id, 'company');
});

test('chatbot answers from the page problems and the rules, and admits what it does not know', () => {
  const { answer } = require('../extension/lib/chat.js');
  const errors = [{ id: 1, title: 'First Name', headline: 'required, but empty', lines: [{ kind: 'main', text: 'A' }] },
    { id: 2, title: 'Last Name', headline: 'required, but empty', lines: [{ kind: 'main', text: 'B' }] }];
  assert.match(answer('What is wrong?', { errors }).text, /1\. First Name\n2\. Last Name/);
  assert.equal(answer('how do I fill last name', { errors }).error.id, 2);
  assert.equal(answer('2', { errors }).error.id, 2);
  assert.match(answer('What is IFSC?').text, /IFSC/);
  assert.match(answer('How do I write my mobile number?').text, /10 numbers/);
  assert.match(answer('मोबाइल नंबर कैसे लिखें?', { lang: 'hi' }).text, /10 अंक/);
  assert.match(answer('who won the cricket match').text, /do not know/);
  assert.match(answer('i want an project description').text, /what the project does/);
  assert.match(answer('प्रोजेक्ट का विवरण कैसे लिखें?', { lang: 'hi' }).text, /प्रोजेक्ट क्या करता है/);
  assert.match(answer('what to write in skills').text, /4 to 6 skills/);
  assert.match(answer('how to write a complaint').text, /what happened/);
});

test('AI chat: personal data is removed, websites are refused, and failures are reported', async () => {
  const { buildChatPayload } = require('../extension/lib/sanitizer.js');
  const { chat, originAllowed } = require('../server/chat.js');
  const raw = { question: 'My PAN is ABCDE1234F and mobile 9876543210. How do I fill "First Name"?', secret: 'x',
    errors: [{ box: 'PAN', problem: 'wrong', advice: 'ok', value: 'TYPED' }] };
  const text = JSON.stringify(buildChatPayload(raw).payload);
  assert.doesNotMatch(text, /ABCDE1234F|9876543210|TYPED|secret/);
  assert.match(text, /fill First Name\?/);

  assert.equal(originAllowed('https://evil.example'), false);
  assert.equal(originAllowed('chrome-extension://' + 'a'.repeat(32)), true);

  let sent;
  const ai = (reply) => ({ beta: { messages: { create: async (req) => { sent = req; if (reply instanceof Error) throw reply; return reply; } } } });
  const good = await chat(raw, ai({ stop_reason: 'end_turn', content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: 'Write your name.' }] }));
  assert.deepEqual(good, { ok: true, answer: 'Write your name.' });
  assert.doesNotMatch(JSON.stringify(sent), /ABCDE1234F|9876543210/);
  assert.equal((await chat(raw, ai({ stop_reason: 'refusal', content: [] }))).reason, 'refused');
  assert.equal((await chat(raw, ai(Object.assign(new Error('no'), { status: 401 })))).reason, 'setup');
  assert.equal((await chat({ question: ' ' }, ai(new Error('must not be called')))).reason, 'empty');
});

test('chatbot: a long question pasted from the form is kept whole and answered', () => {
  const { answer } = require('../extension/lib/chat.js');
  const { buildChatPayload } = require('../extension/lib/sanitizer.js');
  const q = 'As Stripe grows, we are always aiming to expand our recruitment presence at conferences and gatherings. Please let us know of any conferences you’re planning to attend this year or have previously attended to help inform our team about future recruitment opportunities. Please also name the city and the company that sent you.';
  const errors = [{ id: 1, title: 'First Name', headline: 'x', lines: [] }];
  assert.match(answer(q, { errors }).text, /conferences or events/);
  assert.ok(q.length > 300);
  assert.ok(buildChatPayload({ question: q }).payload.question.endsWith('sent you.'));
});

// ---------------- ZIP files: made smaller on the device ----------------------------------------
const zlib = require('node:zlib');

/** A small ZIP built by hand: [{ name, data, deflate }] (+ optional data in front and a comment). */
function makeZip(files, { prefix = Buffer.alloc(0), comment = '' } = {}) {
  const parts = [prefix], central = [];
  let offset = prefix.length;
  for (const f of files) {
    const name = Buffer.from(f.name), raw = Buffer.from(f.data || '');
    const body = f.deflate ? zlib.deflateRawSync(raw) : raw;
    const h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0800, 6); h.writeUInt16LE(f.deflate ? 8 : 0, 8);
    h.writeUInt32LE(zlib.crc32(raw), 14); h.writeUInt32LE(body.length, 18); h.writeUInt32LE(raw.length, 22); h.writeUInt16LE(name.length, 26);
    parts.push(h, name, body);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(0x031e, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8); c.writeUInt16LE(f.deflate ? 8 : 0, 10);
    c.writeUInt32LE(zlib.crc32(raw), 16); c.writeUInt32LE(body.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(name.length, 28);
    c.writeUInt32LE(0o644 << 16, 38); c.writeUInt32LE(offset - prefix.length, 42);
    central.push(c, name);
    offset += 30 + name.length + body.length;
  }
  const cd = Buffer.concat(central), e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(files.length, 8); e.writeUInt16LE(files.length, 10);
  e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(offset - prefix.length, 16); e.writeUInt16LE(Buffer.byteLength(comment), 20);
  return new File([...parts, cd, e, Buffer.from(comment)], 'project.zip', { type: 'application/zip' });
}

/** Read every file back out of a ZIP and check its CRC: { name: text }. */
async function unzip(file) {
  const { analyse } = require('../extension/content/zipShrink.js');
  const buf = Buffer.from(await file.arrayBuffer());
  const out = {};
  for (const e of (await analyse(file)).entries) {
    const start = e.offset + 30 + buf.readUInt16LE(e.offset + 26) + buf.readUInt16LE(e.offset + 28);
    const body = buf.subarray(start, start + e.csize);
    const raw = e.method === 8 ? zlib.inflateRawSync(body) : body;
    assert.equal(zlib.crc32(raw), e.crc, 'CRC of ' + e.name);
    assert.equal(raw.length, e.usize);
    out[e.name] = raw.toString();
  }
  return out;
}

test('zip: finds folders a project does not need', async () => {
  const { analyse, junkOf } = require('../extension/content/zipShrink.js');
  assert.equal(junkOf('app/node_modules/react/index.js'), 'node_modules');
  assert.equal(junkOf('app/.git/HEAD'), '.git');
  assert.equal(junkOf('__MACOSX/app/._a.js'), '__MACOSX');
  assert.equal(junkOf('app/src/.DS_Store'), '.DS_Store');
  assert.equal(junkOf('app/src/x.pyc'), '.pyc files');
  assert.equal(junkOf('app/src/node_modules.md'), null);
  assert.equal(junkOf('app/src/index.js'), null);
  const info = await analyse(makeZip([
    { name: 'app/index.js', data: 'console.log(1);\n'.repeat(500) },
    { name: 'app/node_modules/big/lib.js', data: 'x'.repeat(9000) },
    { name: 'app/.git/HEAD', data: 'ref: refs/heads/main' },
  ]));
  assert.equal(info.encrypted, false);
  assert.deepEqual(info.junk.map((g) => g.name), ['node_modules', '.git']);
  assert.equal(info.junkBytes, 9000 + 20);
  assert.equal(info.storedBytes, 16 * 500);
});

test('zip: the smaller ZIP opens, keeps every needed file, and leaves out the rest', async () => {
  const { analyse, shrink } = require('../extension/content/zipShrink.js');
  const code = 'function add(a, b) { return a + b; }\n'.repeat(400);
  const readme = 'FraudShield project\n'.repeat(50);
  const zip = makeZip([
    { name: 'app/', data: '' },
    { name: 'app/index.js', data: code },                       // stored: will be compressed
    { name: 'app/README.md', data: readme, deflate: true },     // already compressed: copied as it is
    { name: 'app/node_modules/big/lib.js', data: 'y'.repeat(50000) },
    { name: '__MACOSX/app/._index.js', data: 'junk' },
  ], { prefix: Buffer.from('MZ-data-in-front'), comment: 'made by a zip tool' });
  const info = await analyse(zip);
  let ticks = 0;
  const r = await shrink(zip, info, {}, () => ticks++);
  assert.ok(r.to < r.from / 5, `${r.from} -> ${r.to}`);
  assert.deepEqual(r.removed, ['node_modules', '__MACOSX']);
  assert.equal(r.file.name, 'project.zip');
  assert.ok(ticks >= 1);
  const files = await unzip(r.file);
  assert.deepEqual(Object.keys(files), ['app/', 'app/index.js', 'app/README.md']);
  assert.equal(files['app/index.js'], code);
  assert.equal(files['app/README.md'], readme);
  const again = await analyse(r.file);
  assert.equal(again.entries[1].method, 8);                      // index.js is compressed now
  assert.equal(again.entries[1].extAttr, 0o644 << 16);            // file permissions are kept
  assert.equal(again.junk.length, 0);
});

test('zip: password-protected and damaged ZIPs are not changed', async () => {
  const { analyse, shrink } = require('../extension/content/zipShrink.js');
  const zip = makeZip([{ name: 'a.txt', data: 'secret' }]);
  const buf = Buffer.from(await zip.arrayBuffer());
  const cdAt = buf.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
  buf.writeUInt16LE(0x0801, cdAt + 8);                            // "encrypted" flag
  const locked = new File([buf], 'a.zip');
  const info = await analyse(locked);
  assert.equal(info.encrypted, true);
  await assert.rejects(shrink(locked, info), /locked/);
  await assert.rejects(analyse(new File([Buffer.from('not a zip at all, just text')], 'b.zip')), /bad/);
});

test('file sizes: "cannot exceed more than 100 MB" is a maximum', () => {
  const { parseSizeText: P } = require('../extension/content/fileAssist.js');
  assert.deepEqual(P('File size cannot exceed more than 100 MB'), { max: 100 * 1048576 });
  assert.deepEqual(P('File size cannot be more than 2 MB'), { max: 2 * 1048576 });
  assert.deepEqual(P("can't be larger than 5MB"), { max: 5 * 1048576 });
  assert.deepEqual(P('must not be less than 20 KB'), { min: 20 * 1024 });
  assert.deepEqual(P('must be more than 10 KB'), { min: 10 * 1024 });
});

test('chatbot: private card lines (names of files inside a ZIP) stay out of the copy that may go to the AI', () => {
  const { answer } = require('../extension/lib/chat.js');
  const errors = [{ id: 1, title: 'Build Name', headline: '281.7 MB, limit 100 MB', example: '',
    lines: [{ kind: 'main', text: 'Your file is 281.7 MB, but the limit is 100 MB.' },
      { kind: 'action', text: 'Biggest files inside: secret-dataset.csv (80 MB).', private: true }] }];
  const pub = errors.map((e) => ({ ...e, lines: e.lines.filter((l) => !l.private) }));   // as ui/popup.jsx does
  for (const q of ['What is wrong?', '1', 'How do I fill "Build Name"?']) {
    if (q !== 'What is wrong?') assert.match(answer(q, { errors }).text, /secret-dataset/, 'on screen: ' + q);
    assert.doesNotMatch(answer(q, { errors: pub }).text, /secret-dataset/, 'shared copy: ' + q);
  }
});
