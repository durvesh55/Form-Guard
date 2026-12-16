<div align="center">

<img src="extension/icons/icon128.png" alt="FormGuard logo" width="96" height="96">

# FormGuard

**Form errors, explained in plain language. What you type in a form is never read or sent.**

[![Chrome MV3](https://img.shields.io/badge/Chrome-Manifest%20V3-4285F4?logo=googlechrome&logoColor=white)](extension/manifest.json)
[![Privacy](https://img.shields.io/badge/privacy-on--device%20by%20default-2ea44f)](docs/PRIVACY.md)
[![Languages](https://img.shields.io/badge/language-English%20%7C%20%E0%A4%B9%E0%A4%BF%E0%A4%A8%E0%A5%8D%E0%A4%A6%E0%A5%80-orange)](#features)
[![Tests](https://img.shields.io/badge/tests-unit%20%2B%20real--browser-blueviolet)](docs/DEVELOPMENT.md#automated-tests)
[![License: MIT](https://img.shields.io/badge/license-MIT-lightgrey)](LICENSE)

[Features](#features) · [Install](#install) · [Privacy](#privacy-by-design) · [Docs](#documentation)

<img src="docs/screenshots/0-demo-portal.png" alt="A scholarship form that only says Invalid input, with a red symbol on each wrong box and FormGuard explaining the mobile number box on its right" width="720">

</div>

---

## Why FormGuard?

Government and banking forms say things like *"Invalid input"* or *"File size exceeds limit"* and leave you guessing. FormGuard sits quietly in your browser, spots the field that went wrong, and tells you **what it needs, in one short sentence, with a fake example**. For photo and signature uploads it can even **fix the file for you**.

Built for ISRO problem statement **PS 26171**.

## Features

| | |
|---|---|
| 🔍 **Finds the error** | Puts a small red **!** on each wrong box, including forms in iframes and open Shadow DOM. |
| 👆 **Stays out of the way** | Point at a box to see its explanation on the right. Nothing covers the form until you do. |
| 🗣️ **Explains it simply** | One sentence, one "do this" line (*"You typed 4. Add 2 more numbers."*) and a fake example. |
| 📋 **Lists every error** | Click the toolbar icon to see all problems on the page, each with its solution and a **Show this box** button. |
| 💬 **Chatbot** | Ask "What is IFSC?" or "What do I write here?". It answers on your device. A real AI chatbot (Claude) is an optional setting, off by default. |
| 🇮🇳 **Knows Indian forms** | Aadhaar, PAN, IFSC, mobile, PIN code, GSTIN, UPI, IRCTC rules and more. For boxes it does not know, it uses the site's own rules and error text. |
| 🌐 **English & हिन्दी** | Switch language from the popup. |
| 🔢 **Live counter** | "5 of 10 numbers" turns green when you get it right. |
| 🖼️ **Fixes pictures** | Too big, wrong type or wrong pixel size? One button fixes it on your device. |
| 🔊 **Read aloud** | Hear the explanation. |
| 📊 **Privacy report** | See requests sent, bytes sent, and permissions — live. |

<div align="center">
<img src="docs/screenshots/6-popup-errors.png" alt="Popup listing every error on the page" width="260">
<img src="docs/screenshots/6b-popup-chatbot.png" alt="Popup chatbot answering a question about IFSC" width="260">
<br><br>
<img src="docs/screenshots/2-hindi-notes.png" alt="Explanation in Hindi" width="350">
<img src="docs/screenshots/5-file-fix-button.png" alt="Button that makes a too-big file smaller" width="350">
</div>

## Install

1. Clone or download this repo.
2. Open `chrome://extensions` and enable **Developer mode**.
3. Click **Load unpacked** and select the [`extension/`](extension) folder.
4. Open any form, click the FormGuard icon. It checks the page straight away.

Want it to start by itself everywhere? Press **Turn on help for all websites** (optional permission, removable any time).

To try it safely: `npm run test-page` serves a practice form with every kind of error (`/test-form.html`) and a demo scholarship portal for presentations (`/demo.html`).

## Privacy by design

- **Never reads what you type** — only the *length* of a value.
- **Files are never uploaded** — only size, type and extension are checked.
- **Zero requests by default**, verifiable in DevTools. All network code is in one file, [`background.js`](extension/background.js).
- **Two optional AI switches, both off by default.** *AI help* sends box names and error texts. *AI chatbot* sends your chat messages and the list of problems to an AI service. ID numbers, emails and phone numbers are removed first; names and other free text in a chat message are not. See the [privacy policy](docs/PRIVACY.md).
- **Local activity log** of recent actions, including how many bytes were sent.
- **Minimal permissions:** `activeTab`, `scripting`, `storage`. No `tabs`, `history` or `webRequest`.

<div align="center">
<img src="docs/screenshots/7-privacy-report.png" alt="Live privacy report" width="520">
</div>

## Quality

```bash
npm test            # fast unit tests (rules, English + Hindi wording, sanitizer…)
npm run e2e         # real Chromium loads the extension and drives the test page
npm run e2e:sweep   # compatibility sweep of real Indian portals
```

## Documentation

| Doc | What's inside |
|---|---|
| [Development guide](docs/DEVELOPMENT.md) | Architecture, file map, permissions, tests, evaluation plan |
| [Privacy policy](docs/PRIVACY.md) | What is and isn't collected |
| [Compatibility](docs/COMPATIBILITY.md) | Browsers, page types, real-portal sweep |
| [Demo script](docs/DEMO.md) | 5-minute panel demo and a technical walkthrough |
| [Store listing](docs/STORE_LISTING.md) | Chrome Web Store draft |

## Contributing

Add a rule in [`extension/lib/rules.js`](extension/lib/rules.js) plus its English and Hindi wording in [`rulesText.js`](extension/lib/rulesText.js) — a unit test fails if Hindi is missing. Pull requests welcome.

## License

[MIT](LICENSE) © 2026 Durvesh
