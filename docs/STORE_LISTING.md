# Chrome Web Store listing (draft)

## Name
FormGuard – Private Form Error Helper

## Summary (max 132 characters)
Explains form errors in simple English or हिन्दी, fixes photo and signature uploads on your device. Never reads what you type.

## Category
Productivity (or Accessibility)

## Single purpose (the Web Store asks for this)
Help users understand and fix errors on web forms, including file-upload size and type problems, without reading or sending what they type in the form.

## Description
Government and bank forms often say only "Invalid input". FormGuard tells you what is wrong, in simple words, and what to do.

**What it does**
- Explains each form error in plain English or हिन्दी: "PIN code has 6 numbers. You typed 4. Add 2 more."
- Puts a small red symbol on each wrong box. Point at the box to see the explanation beside it.
- Lists every problem on the page, with its solution, when you click the FormGuard icon.
- Answers questions like "What is IFSC?" in a built-in chatbot that works on your device.
- Shows a live counter while you type: "Mobile number: 6 of 10 numbers".
- Understands Indian forms: Aadhaar, PAN, IFSC, mobile, PIN code, OTP, GSTIN, UPI, passport and more.
- Fixes photo and signature uploads: makes them the right size in KB and in pixels, right on your device.
- Explains banners like "Incorrect username or password" and warns before an account gets locked.
- Reads advice aloud, using a voice already on your device.
- Larger text and high-contrast options.

**Private by design**
- It never reads, stores or sends what you type in a form, and makes no network requests in its default setting.
- No account, no analytics, no ads.
- A built-in privacy report shows the real numbers (zero requests) and how to verify them yourself.
- An optional AI helper for unknown errors is OFF by default. When on, it sends field names, format rules, error text and how many characters were typed, never what you typed.
- An optional AI chatbot is also OFF by default. When on, your chat messages and the list of problems on the page are sent to an AI service. ID numbers, emails and phone numbers are removed first; names and other text are not.

**Works on** forms in normal pages, iframes and web components. It starts by itself on every site once you allow it once, or only on the tab you click.

## Screenshots (1280×800)
`cd e2e && npm run screenshots` takes all of these into `docs/screenshots/`.
1. Section A of the test page: a symbol on each wrong box, one card open, English.
2. The same page in Hindi.
3. A card with **More help** open.
4. The live counter turning green.
5. The file card with "Make it smaller for me", and the success note.
6. The popup: Errors list and Chatbot. These are 380×600; place them on a 1280×800 background before uploading.
7. The privacy report showing "0 requests".

## Permission justifications (the Web Store asks for each)
| Permission | Justification |
|---|---|
| `activeTab` | Lets FormGuard work on the page the user is looking at, only after the user clicks the extension icon. |
| `scripting` | Starts the helper script on that page to read field labels and error messages. |
| `storage` | Saves the user's settings and an activity log on the user's own device. |
| Optional host access (`http://*/*`, `https://*/*`) | Requested only when the user presses "Turn on help for all websites", so FormGuard can start automatically on every site. Can be removed any time. |

## Privacy practices form
- Collects user data: **decide before submitting.** Nothing is sent in the default setting, but with the optional AI chatbot on, chat messages leave the device. Check Google's current definitions; "No" is probably wrong while that option is in the published version.
- Sells data / uses it for unrelated purposes / for creditworthiness: **No**.
- Remote code: **No**.
- Privacy policy URL: host `docs/PRIVACY.md` (for example as a GitHub Pages page) and paste the link.

## Before you submit
- [ ] Fill in the contact details in `docs/PRIVACY.md`.
- [ ] Decide how the AI options work for the public: they need a server, and the default address is the user's own computer (`localhost`).
- [ ] Have a Hindi speaker review the Hindi wording (`lib/rulesText.js`, `lib/i18n.js`, `popup/popupText.js`).
- [ ] Run `npm test` and `cd e2e && npm test`.
- [ ] Zip the `extension` folder (not the repo root) for upload.
