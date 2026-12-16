/**
 * chat.js — the popup's chatbot. It is NOT an AI model: it looks up answers in FormGuard's own rules and in the
 * problems found on the current page. Everything runs on this device; questions are never stored or sent.
 *
 *   answer(question, { errors, lang }) -> { text, suggest[], error? }
 */
(function (root) {
  'use strict';
  const Engine = (root.FormGuard && root.FormGuard.RuleEngine) || (typeof require === 'function' ? require('./ruleEngine.js') : null);

  const S = {
    en: {
      hello: (n) => (n ? `Hello! I found ${n} ${n === 1 ? 'problem' : 'problems'} on this page. Ask me about any box.` : 'Hello! I see no problems on this page. You can still ask me about any box in a form.'),
      list: (rows) => `These boxes need fixing:\n${rows}\nAsk me about one, or type its number.`,
      noErrors: 'I see no problems on this page. If the website still refuses the form, press its button once and ask me again.',
      example: 'Example', qWrong: 'What is wrong?', qHow: (t) => `How do I fill "${t}"?`,
      defaults: ['What is IFSC?', 'How do I write my mobile number?'],
      unknown: 'Sorry, I do not know that one. I can explain the problems on this page and common form boxes, such as PAN, Aadhaar, IFSC, date or address. I can also say what to write for a project description, skills or a complaint.',
      privacy: 'FormGuard reads the box labels and how many characters you typed, not what you typed. This chat stays on your device and disappears when you close it.',
      open: 'This looks like an open question, so there is no single right answer. Answer each part in 2 or 3 short sentences, with a real example. If it does not apply to you, write "Not applicable".',
      privacyAI: 'FormGuard never reads what you type in a form. The AI chatbot is ON, so your chat questions are sent to an AI service. You can turn it off in More settings.',
      file: 'If a photo or file is refused, it is usually too big or the wrong type. Choose the file in the form: FormGuard shows the limit, and often a button that fixes a photo for you.',
      submit: 'If the button does nothing, a required box is usually empty or wrong. Look for the boxes marked with a red "!".',
    },
    hi: {
      hello: (n) => (n ? `नमस्ते! इस पेज पर ${n} गलतियाँ मिलीं। किसी भी खाने के बारे में पूछिए।` : 'नमस्ते! इस पेज पर कोई गलती नहीं मिली। फिर भी फ़ॉर्म के किसी भी खाने के बारे में पूछ सकते हैं।'),
      list: (rows) => `ये खाने ठीक करने हैं:\n${rows}\nकिसी एक के बारे में पूछिए या उसका नंबर लिखिए।`,
      noErrors: 'इस पेज पर कोई गलती नहीं दिख रही। अगर वेबसाइट फिर भी फ़ॉर्म न ले, तो उसका बटन एक बार दबाकर मुझसे दोबारा पूछिए।',
      example: 'उदाहरण', qWrong: 'क्या गलत है?', qHow: (t) => `"${t}" कैसे भरें?`,
      defaults: ['IFSC क्या है?', 'मोबाइल नंबर कैसे लिखें?'],
      unknown: 'माफ़ कीजिए, यह मुझे नहीं पता। मैं इस पेज की गलतियाँ और आम खाने समझा सकता हूँ, जैसे पैन, आधार, IFSC, तारीख या पता। प्रोजेक्ट का विवरण, कौशल या शिकायत में क्या लिखें, यह भी बता सकता हूँ।',
      privacy: 'FormGuard खाने का नाम और आपने कितने अक्षर लिखे, यही देखता है, यह नहीं कि क्या लिखा। यह बातचीत आपके डिवाइस पर रहती है और बंद करने पर मिट जाती है।',
      open: 'यह खुला सवाल लगता है, इसलिए इसका कोई एक सही जवाब नहीं है। हर हिस्से का जवाब 2-3 छोटे वाक्यों में, एक असली उदाहरण के साथ लिखिए। आप पर लागू न हो तो "Not applicable" लिखिए।',
      privacyAI: 'FormGuard फ़ॉर्म में आपका लिखा कभी नहीं पढ़ता। AI चैटबॉट चालू है, इसलिए आपके चैट के सवाल AI सेवा को भेजे जाते हैं। इसे More settings में बंद कर सकते हैं।',
      file: 'फ़ोटो या फ़ाइल न ली जाए तो वह अक्सर बहुत बड़ी या गलत प्रकार की होती है। फ़ॉर्म में फ़ाइल चुनिए: FormGuard सीमा बताएगा और अक्सर फ़ोटो ठीक करने का बटन भी देगा।',
      submit: 'बटन काम न करे तो अक्सर कोई ज़रूरी खाना खाली या गलत होता है। लाल "!" वाले खाने देखिए।',
    },
  };
  const STOP = new Set(('a an the is are was do does did i my me you your to in on of for and or how what why which when where should can '
    + 'fill write enter type box field form this that it with need problem error wrong please tell about have not').split(' '));
  const words = (s) => String(s || '').toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u).filter((w) => w.length > 1 && !STOP.has(w));

  function suggestions(errors, t) {
    return errors.length ? [t.qWrong, ...errors.slice(0, 2).map((e) => t.qHow(e.title))] : t.defaults;
  }
  const explainError = (e, t) => [`${e.title}: ${e.headline || ''}`, ...e.lines.map((l) => l.text), e.example && `${t.example}: ${e.example}`]
    .filter(Boolean).join('\n');

  /** The problem on this page that shares the most words with the question. */
  function findError(q, errors) {
    const asked = words(q);
    let best = null, top = 0;
    for (const e of errors) {
      const title = words(e.title);
      const n = title.filter((w) => asked.includes(w)).length;
      const score = n ? n + n / title.length : 0;
      // one shared word is not a match for a long title, or for a long question pasted from the form
      if (score > top && n / title.length >= (q.length > 60 ? 0.8 : 0.5)) { best = e; top = score; }
    }
    return best;
  }

  function hello({ errors = [], lang }) {
    const t = S[lang] || S.en;
    return { text: t.hello(errors.length), suggest: suggestions(errors, t) };
  }

  function answer(question, { errors = [], lang = 'en', ai = false } = {}) {
    const t = S[lang] || S.en, q = String(question || '').trim();
    const out = (text, error) => ({ text, error, suggest: suggestions(errors, t) });

    const num = /^\D{0,12}(\d{1,2})\D{0,3}$/.exec(q);                  // "2", "problem 2"
    if (num && errors[num[1] - 1]) return out(explainError(errors[num[1] - 1], t), errors[num[1] - 1]);
    if (/^(hi|hello|hey|namaste)\b|^नमस्ते/i.test(q)) return out(t.hello(errors.length));
    if (/privacy|private|safe|my data|track|गोपनीय|सुरक्षित/i.test(q)) return out(ai ? t.privacyAI : t.privacy);

    const err = findError(q, errors);
    if (err) return out(explainError(err, t), err);
    const tip = Engine.topicTip(q, lang);
    const long = q.length > 60;                       // a whole question pasted from the form
    if (long) return out(tip || t.open);
    if (/\b(photo|file|upload|image|signature|kb|mb)\b|फ़ोटो|फोटो|फ़ाइल/i.test(q)) return out(t.file);
    const hit = Engine.findRule({ label: q, type: '' });
    if (hit) {
      const r = Engine.ruleText(hit.rule, lang);
      return out([r.title + ': ' + r.simple, ...r.tips.slice(0, 2), r.example && `${t.example}: ${r.example}`].filter(Boolean).join('\n'));
    }
    if (tip) return out(tip);
    if (/\b(submit|button|next|continue)\b|बटन/i.test(q)) return out(t.submit);
    if (/wrong|error|problem|issue|mistake|fix|list|गलत|समस्या|ठीक/i.test(q)) {
      return out(errors.length ? t.list(errors.map((e, i) => `${i + 1}. ${e.title}`).join('\n')) : t.noErrors);
    }
    return out(t.unknown);
  }

  const api = { answer, hello };
  root.FormGuard = root.FormGuard || {};
  root.FormGuard.Chat = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
