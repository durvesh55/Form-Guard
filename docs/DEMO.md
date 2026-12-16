# FormGuard demo script

Use this for a recording or a live demo. There are two ways to present:

- **For a panel:** use the demo scholarship portal, `/demo.html`. Follow [Panel demo](#panel-demo-5-minutes) below.
- **For a technical audience:** use the developer test page, `/test-form.html`. Follow [Steps](#steps); it also covers iframes, Shadow DOM and the Network tab.

## Before you start (2 minutes)
1. `npm run test-page`, then open the demo site URL it prints (usually `http://localhost:8080/demo.html`).
2. Load the extension: `chrome://extensions` → Developer mode → **Load unpacked** → the `extension` folder.
3. Open the FormGuard popup and click **Turn on help for all websites**, accept Chrome's prompt.
4. Open DevTools (F12) → **Network** tab → tick **Preserve log**. Leave it visible for the whole demo: this is the privacy proof.

## The story to tell
> "Government forms give errors like 'Invalid input'. Many people can't tell what is wrong, especially in a second language. FormGuard explains the mistake in simple words, on the user's own device, without ever reading what they type."

## Panel demo (5 minutes)

Open `/demo.html`. The dark **Presenter tools** box (bottom left) fills in mistakes for you, so you never type in front of the panel. Press **Alt+P** to hide or show it.

| # | Do this | Say | The panel sees |
|---|---|---|---|
| 1 | Press **1. Mistakes**, then the site's **Save and continue** | "The website only says *Invalid input*. Six times. What would you do?" | Six red boxes, each with FormGuard's symbol |
| 2 | Point at **Mobile number** | "FormGuard says exactly what is wrong, and what to type." | A card beside the box: remove +91, add 1 more number |
| 3 | Switch the site and the popup to **हिन्दी**, point at **आधार संख्या**, then switch back | "The same help in Hindi." | The card in Hindi |
| 4 | Click the FormGuard icon: **Errors**, then **Chatbot** → "What is IFSC?" | "All problems in one list, and a chatbot that answers on this computer." | The list of 6 problems, then an answer |
| 5 | Press **Correct it**, then **Save and continue** | "Once it is right, the symbols disappear." | Step 1 gets a tick, step 2 opens |
| 6 | Press **2. Photo**, then **Fix the picture size for me** | "The site wants 200 × 230 pixels and under 50 KB. The photo never leaves this computer." | The size under the photo changes from 720 × 800 to 200 × 230 |
| 7 | Press **3. Signature**, then **Make it smaller for me**, then **Upload documents** | "Same for the signature." | The signature drops under 20 KB, step 3 opens |
| 8 | Press **4. Bad login**, point at **User ID** | "It also warns before the account gets locked." | A "Sign-in problem" card |
| 9 | Press **Correct it**, then **Log in** | "From six errors to a finished application." | "Application received" |
| 10 | Popup → settings icon → **More settings** → **Open privacy report** | "And FormGuard sent nothing." | 0 requests, 0 bytes |

Press **Start again** to repeat. Practise once on the computer and projector you will use, at 100% zoom.

## Steps

| # | Do this | Say / point out | Expected result |
|---|---|---|---|
| 1 | Click **Submit A** | "Every field is wrong on purpose." | 12 red "!" symbols. Nothing covers the form. Point at the Mobile Number box: a card on its right says "5 more numbers needed". |
| 2 | Point at the **PIN code** box | "Big sentence first, one action line, an example. The long explanation is behind *More help*." | Card with "PIN code has exactly 6 numbers" and "You typed 4. Add 2 more numbers." |
| 3 | Point at **Aadhaar**: value is `1234 5678` | "It counts numbers, not spaces. 8 numbers, so 4 more." | A card titled "Aadhaar number": "4 more numbers needed" |
| 3b | Click the FormGuard icon → **Errors** → open **PAN** → **Show this box** | "Every problem on the page in one list, each with its solution." | 12 problems listed. The page scrolls to the PAN box and opens its card. |
| 3c | Popup → **Chatbot** → ask "What is IFSC?" | "Answered on this device. A real AI chatbot is an optional setting, off by default." | A short answer with an example. The Network tab stays empty. |
| 4 | Popup → **हिन्दी** | "One click. Every explanation is now Hindi, the popup too." | The cards and popup switch to Hindi, e.g. "पिन कोड", "2 अंक और चाहिए" |
| 5 | Click **सुनिए / Read aloud** on a card | "For people who find reading hard. Uses the device's own voice, so nothing is sent." | The sentence is spoken (needs an offline voice on the computer). |
| 5b | With हिन्दी still on, section **I**: click **जमा करें** | "The form itself can be in Hindi. FormGuard reads the Hindi labels." | Symbols on mobile, Aadhaar and PIN code; each card says how many numbers are missing. |
| 6 | Click into **Mobile Number**, clear it, type slowly | "Help *before* the mistake: a live counter." | "Mobile number: 3 of 10 numbers" → green "✓ 10 numbers" |
| 7 | Section **E**: click **Login** | "Many sites show one red banner for the whole form, like IRCTC." | A symbol on Username. Its card, "Sign-in problem", explains the banner, warning about attempts. |
| 8 | Section **G** (iframe) and **F** (web component) | "Forms hidden in iframes and shadow DOM are handled too." | Symbols appear inside both; the toolbar badge adds up the count. |
| 9 | Section **D**: **Generate 300 KB image → Signature**, then the blue **Make it smaller for me** button | "The site wants under 20 KB. FormGuard shrinks it right here, in memory." | The card opens by itself. After the button: "Done! The picture is now 19 KB…" and a green tick on the box. |
| 10 | Section **H**: **Generate 900 × 500 photo**, then **Fix the picture size** | "The site wants exactly 200 × 230 pixels and under 50 KB. One button does both." | "The picture is now 200×230 pixels and 38 KB". |
| 11 | Look at the **Network** tab | "Zero requests from FormGuard. Nothing left the device." | Only the test page's own files. |
| 12 | Popup → settings icon (top right) → **More settings** → **Open privacy report** | "Live numbers, not claims." | "0 requests · 0 bytes", speed in milliseconds, permissions, how to verify. |

## Optional extras (if time allows)
- **Text size → Extra large** and **High contrast** in More settings (accessibility).
- Open `chrome://extensions` → FormGuard → Details to show the short permission list.
- Run `cd e2e && npm test` to show 20 automated real-browser checks passing.
- Show a real site: open IRCTC login, press LOGIN with empty fields.

## If something does not appear
- No symbols at all: check the popup says "Active" or "Help is on", then press **Check again**.
- Read-aloud says "no offline voice": install the Hindi voice in Windows Settings → Time & language → Speech.
- File cards missing: the picture generators need the page to be served (`npm run test-page`), not opened as a file.
