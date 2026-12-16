# Development guide

Technical details, file map, tests and evaluation plan for FormGuard. See the [README](../README.md) for the overview.

A privacy-preserving Chrome (Manifest V3) extension that detects form errors on any page, explains them in plain language, and helps fix file-upload problems (size, type, image dimensions) on your device. Two optional AI features are off by default. Built for ISRO problem statement PS 26171.

## Quick start

```
npm install       # only needed to change the UI (esbuild, React)
npm run build:ui  # rebuild the UI after changing anything in ui/
npm test          # 33 unit tests (node --test, no dependencies)
npm run test-page # serves test/test-form.html and test/demo.html on localhost
npm run icons     # regenerate extension/icons
npm run server    # optional AI help + AI chatbot server on http://localhost:3000
```

Load the extension: `chrome://extensions` → enable **Developer mode** → **Load unpacked** → select the `extension/` folder. Open the test page, and click the FormGuard toolbar icon: it checks the page straight away.

The built UI files are committed, so the extension loads without running `npm install`.

## How it works

1. **Detect** — `content/detector.js` finds fields in an error state (`aria-invalid`, `:user-invalid`, red border, site error text). No polling: it rescans only after DOM mutations or user events.
2. **Identify** — `lib/ruleEngine.js` scores each field's label / name / id / placeholder against `lib/rules.js` (Aadhaar, PAN, IFSC, mobile, PIN code, GSTIN, UPI, etc.).
3. **Explain** — a red **!** symbol sits on each wrong box. Pointing at the box, reaching it with Tab, or clicking the symbol opens a card on its right (Shadow DOM, so page CSS can't break it). The card shows one short sentence of what the field needs, one "do this" line (e.g. *You typed 4. Add 2 more numbers.*), and a **fake** example. Longer help sits behind a **More help** button. Language: **English or हिन्दी**, chosen at the top of the popup. If the site supplied a regex `pattern`, `lib/regexToEnglish.js` translates it to English.
4. **Files** — `content/fileAssist.js` reads only file size, MIME type and extension, extracts limits like "Max 50 KB" from nearby text, and `content/imageResize.js` can resize/compress an image in a canvas ("Make it smaller for me") and put it back into the input.
5. **List and chat** — the popup shows every problem with its solution, and a chatbot (`lib/chat.js`) that answers from the same local rules.
6. **Optional AI** — two switches, both off by default: *AI help for unknown errors* (used only if no local rule matches) and *AI chatbot*.

## File map

| Path | Purpose |
|---|---|
| `extension/manifest.json` | MV3 manifest, minimal permissions |
| `extension/background.js` | Service worker: audit log, toolbar badge, the **only** network code, auto-run registration |
| `extension/lib/sanitizer.js` | Strips PII (Aadhaar, PAN, phone, email, card-like numbers…) from any outgoing payload |
| `extension/lib/rules.js` | JSON-style rule table for Indian form fields |
| `ui/index.jsx`, `ui/Marks.jsx`, `ui/Icon.jsx`, `ui/style.js` | React source of the symbols, cards and live counter on the page |
| `ui/popup.jsx` | React source of the popup's Errors and Chatbot tabs |
| `tools/build-ui.js` | Bundles `ui/` with esbuild (`npm run build:ui`) |
| `extension/lib/chat.js` | The on-device chatbot (rules, not AI) |
| `extension/popup/popupText.js` | Every word of the popup and welcome page, English + Hindi |
| `extension/welcome/` | One-time first-run page: pick a language, turn on help for all websites |
| `extension/lib/rulesText.js` | Plain-language one-liners and Hindi wording for each rule, keyed by rule id |
| `extension/lib/i18n.js` | Every sentence the engine can say, in English and Hindi |
| `extension/lib/ruleEngine.js` | Matches a field to a rule and checks the value shape by length only |
| `extension/lib/regexToEnglish.js` | Converts HTML `pattern` regexes to readable text |
| `extension/content/dom.js` | Label / error-text / hint discovery. Never reads `element.value` |
| `extension/content/detector.js` | Orchestrates scanning, cards, audit entries; answers the popup's `LIST` and `JUMP` messages |
| `extension/content/tooltip.js` | **Generated** from `ui/index.jsx`. Do not edit |
| `extension/content/fileAssist.js` | File metadata checks and limit parsing |
| `extension/content/imageResize.js` | On-device image resize/compress |
| `extension/popup/popup.*` | Toolbar popup: page status, settings, activity log, turn on for all websites |
| `extension/popup/tabs.js` | **Generated** from `ui/popup.jsx`. Do not edit |
| `server/server.js` | Optional Express server: `/explain` (rule-based hints) and `/chat` |
| `server/chat.js` | The AI chatbot's call to Claude |
| `test/test-form.html`, `test/demo.html`, `test/serve.js` | Manual test page, demo portal and their static server |
| `tests/unit.test.js` | Unit tests |

## Permissions — and why

| Permission | Reason |
|---|---|
| `activeTab` | Run on the current tab only when you click the icon |
| `scripting` | Inject the content scripts on that click |
| `storage` | Save your toggles and the local audit log |
| `optional_host_permissions` (`http(s)://*/*`) | **Optional.** Requested only when you press "Turn on help for all websites", so FormGuard can start by itself everywhere (including inside iframes). You can remove it any time in `chrome://extensions` |

No `tabs`, no `webRequest`, no `history`, no remote code. Nothing is granted at install time beyond the three basic permissions.

## Privacy model

- The extension **never reads what you type**. Only the *length* of a value is used. File **contents** are never uploaded.
- Network access exists in one file, `background.js`: `explainWithAI` and `chatWithAI`. Each refuses to run while its own switch is OFF, which is the default.
- **AI help** ON: only `{ label, type, pattern, errorText, valueLength }` is sent, sanitised twice (extension and server). The server rejects any other key and does not store anything, but prints the sanitised payload to its own console.
- **AI chatbot** ON: chat messages are sent too. See [AI chatbot](#ai-chatbot-optional).
- The audit log (last 300 events, `chrome.storage.local`) records local actions and every request with its size, so you can verify the claims yourself. When you move to a new website the per-field notes are cleared automatically, but `sent` / `blocked` entries are always kept.
- A **live privacy report** (popup → More settings → Open privacy report) shows requests sent, bytes sent, speed in milliseconds, permissions and how to verify it in DevTools.
- Picture width × height is read only when a site's text asks for pixel sizes, decoded in memory and forgotten. Boxes no rule understood are listed on this device only (label / type / name — never a value) and can be saved to a file if you choose.

## Automated tests

| Command | What it checks |
|---|---|
| `npm test` | 33 fast unit tests: rules, wording in English and Hindi, live counter, size parsing, audit-log pruning |
| `npm run e2e` | 20 **real-browser** tests: Chromium loads the extension and drives `test/test-form.html` sections A–I (symbols and cards, the popup's Errors and Chatbot tabs, AI chatbot with a fake server, Hindi, iframe, Shadow DOM, live counter, file fixes, popup, privacy report, zero network requests). First run downloads Chromium (`cd e2e && npm run setup`) |
| `cd e2e && npm run screenshots` | Retakes the pictures in `docs/screenshots/` |
| `npm run e2e:sweep` | Visits real Indian portals listed in `e2e/sites.json` and writes a compatibility table to `docs/COMPATIBILITY.md` |

`tools/make-test-build.js` makes the test copy of the extension (it starts by itself, because a robot cannot click the toolbar icon). The real `extension/` folder is never changed by it.

## Documents

- [`docs/PRIVACY.md`](PRIVACY.md) — privacy policy
- [`docs/DEMO.md`](DEMO.md) — panel demo and technical walkthrough
- [`docs/STORE_LISTING.md`](STORE_LISTING.md) — Chrome Web Store draft, permission justifications, screenshot list
- [`docs/COMPATIBILITY.md`](COMPATIBILITY.md) — browsers, page types, real-portal sweep

## Manual test checklist

Open `npm run test-page` and verify:

- [ ] Typing a bad PIN code / Aadhaar / PAN and blurring shows a red symbol; pointing at the box shows the card with the right rule, on its right.
- [ ] With several errors at once, only one card is open at a time; clicking a symbol keeps its card open.
- [ ] Popup → Errors lists every problem; **Show this box** scrolls to the box and opens its card.
- [ ] Popup → Chatbot answers "What is IFSC?" with nothing in DevTools → Network.
- [ ] Toolbar badge shows the error count.
- [ ] Uploading the 2 MB test photo into a "Max 50 KB" input opens a card with a size warning; **Make it smaller for me** produces a compliant file.
- [ ] Wrong file type (e.g. PDF into a JPG-only input) is flagged.
- [ ] Popup settings (pause, live counter, text size, high contrast) take effect.
- [ ] AI help OFF: audit log shows `blocked`, nothing leaves the browser (check DevTools → Network).
- [ ] AI help ON + server running: unknown field gets a `server-heuristic` explanation, log shows `sent` with the sanitised payload.
- [ ] "Turn on help for all websites" prompts once; removing the permission in `chrome://extensions` stops auto-run.
- [ ] Section F (Shadow DOM), G (iframe) and H (picture 200 × 230 px) show symbols / the fix button.
- [ ] Focus a Mobile field and type: a counter "5 of 10 numbers" turns green at 10.

## IRCTC guide

The rules include IRCTC-flavoured hints: user ID 3–35 characters (letters, digits, `_`, `.`), password 8–15 characters with upper/lower/digit/special, a captcha that is case-sensitive and refreshes on failure, and OTPs that expire quickly. To try it: turn on help for all websites once, then open the IRCTC page and press LOGIN with empty or wrong fields (or click the FormGuard icon, then **Check again**). Photo/signature uploads with tight KB limits are where **Make it smaller for me** helps most.

## Phase 9 — Evaluation plan

| Metric | How to measure |
|---|---|
| Detection recall | Collect 20–30 real forms; count fields in error that FormGuard flagged / total fields in error |
| Rule accuracy | For each flagged field, was the matched rule correct? (precision) |
| Explanation usefulness | 5–10 users fix the same broken form with and without FormGuard; compare time-to-success and attempts |
| File-fix success | % of oversized images that pass the site's validation after **Make it smaller for me** |
| Privacy | Inspect DevTools → Network with AI OFF (expect 0 requests); review audit log with AI ON; run sanitizer tests on synthetic PII |
| Performance | Scan time per mutation (Performance panel) and memory on a 100-field page |

## Swapping in a real model (Transformers.js)

The fallback is deliberately pluggable:

- **On-device (preferred for privacy):** bundle Transformers.js plus a small text2text model (e.g. a quantised FLAN-T5-small) as an extension asset, load it in an offscreen document or the service worker, and call it from `explainWithAI` instead of `fetch`. Nothing then leaves the device and `serverUrl` becomes unnecessary. MV3 forbids remote code, so the model and runtime must ship inside the extension package (mind the package size).
- **Server-side:** replace the body of `explain()` in `server/server.js` with a call to your model, passing **only** the sanitised payload `p` in the prompt.

Keep the sanitiser in front of either path.

## Notes

- Edit files with an editor that keeps UTF-8 (on Windows PowerShell 5.1, `Get-Content`/`Set-Content` can corrupt non-ASCII characters).
- Add rules by appending to `RULES` in `extension/lib/rules.js`, and add its `simple` + `hi` wording in `extension/lib/rulesText.js` (a unit test fails if a rule has no Hindi wording).
- Add a language: copy the `en` block in `extension/lib/i18n.js`, translate it, add `hi`-style wording per rule in `rulesText.js`, and add an `<option>` in `popup/popup.html`.

## AI chatbot (optional)

Off by default. The popup's chatbot normally answers on the device (`extension/lib/chat.js`). With **More settings → AI chatbot** on, questions go: popup → `background.js → chatWithAI` → `server/chat.js` → Claude.

```
ant auth login         # or set ANTHROPIC_API_KEY (Claude Console account; usage is billed to it)
npm run server
```

- The credential stays on the server. Never put it in `extension/`: anyone can read an extension's files.
- Sent: the chat question, the last 6 chat messages, and the names, problems and advice of the wrong boxes. ID numbers, emails and phone numbers are removed first, in the extension and again on the server. Names and free text in a question are not removed.
- `/chat` refuses requests that come from websites.
- If the AI fails, the on-device answer is shown, with the reason.
