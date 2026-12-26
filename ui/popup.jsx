/** The "Errors" and "Chatbot" tabs of the toolbar popup. Builds into extension/popup/tabs.js. */
import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import Icon from './Icon.jsx';

const TEXT = {
  en: { errors: 'Errors', chat: 'Chatbot', none: 'No problems found on this page.', show: 'Show this box', example: 'Example', send: 'Send',
    ask: 'Ask about a box', note: 'Answered on this device. Nothing is saved or sent.',
    aiNote: 'Questions go to an AI service. Do not write personal details. AI can make mistakes.', wait: 'Thinking…',
    fail: { setup: 'The AI server has no working key.', busy: 'The AI is busy.', offline: 'The AI server is not running. Start it with "npm run server", or turn off AI chatbot in settings.', refused: 'The AI could not answer that.', error: 'The AI did not answer.' },
    instead: 'Here is FormGuard\'s own answer:' },
  hi: { errors: 'गलतियाँ', chat: 'चैटबॉट', none: 'इस पेज पर कोई गलती नहीं मिली।', show: 'यह खाना दिखाइए', example: 'उदाहरण', send: 'भेजें',
    ask: 'किसी खाने के बारे में पूछिए', note: 'जवाब इसी डिवाइस पर बनते हैं। कुछ भी सेव या भेजा नहीं जाता।',
    aiNote: 'AI चैटबॉट चालू है: आपके सवाल AI सेवा को भेजे जाते हैं। निजी जानकारी मत लिखिए। AI से गलती हो सकती है।', wait: 'सोच रहा हूँ…',
    fail: { setup: 'AI सर्वर में सही key नहीं है।', busy: 'AI अभी व्यस्त है।', offline: 'AI सर्वर चालू नहीं है। उसे "npm run server" से चालू कीजिए, या सेटिंग में AI चैटबॉट बंद कीजिए।', refused: 'AI इसका जवाब नहीं दे सका।', error: 'AI ने जवाब नहीं दिया।' },
    instead: 'FormGuard का अपना जवाब:' },
};

/** Ask every frame of the tab for its problems (forms are often inside iframes). */
async function loadErrors(tabId) {
  const key = 'frames_' + tabId;
  const frames = Object.keys((await chrome.storage.session.get(key))[key] || { 0: 1 }).map(Number).sort((a, b) => a - b);
  const lists = await Promise.all(frames.map((frameId) => chrome.tabs.sendMessage(tabId, { type: 'LIST' }, { frameId })
    .then((list) => (list || []).map((x) => ({ ...x, frameId }))).catch(() => [])));
  return lists.flat();
}

function Solution({ e, T }) {
  return (
    <>
      {e.lines.map((l, i) => <p key={i} className={'sol ' + l.kind}>{i === 0 && <Icon name="bulb" />}<span>{l.text}</span></p>)}
      {e.example && <p className="ex">{T.example}: <code>{e.example}</code></p>}
    </>
  );
}

function Errors({ errors, T, onShow }) {
  const [openKey, setOpenKey] = useState(null);
  const openRow = useRef(null);
  useEffect(() => { if (openRow.current) openRow.current.scrollIntoView({ block: 'nearest' }); }, [openKey]); // show the whole solution
  if (!errors.length) return <p className="empty">{T.none}</p>;
  return (
    <ol className="errs">
      {errors.map((e, i) => {
        const key = e.frameId + ':' + e.id, open = key === openKey;
        return (
          <li key={key} ref={open ? openRow : null}>
            <button type="button" className="err" aria-expanded={open} onClick={() => setOpenKey(open ? null : key)}>
              <span className="bang">{i + 1}</span><span><b>{e.title}</b><small>{e.headline}</small></span><span className={'arrow' + (open ? ' down' : '')}><Icon name="chevron" /></span>
            </button>
            {open && <div className="detail"><Solution e={e} T={T} /><button type="button" onClick={() => onShow(e)}><Icon name="target" size={15} /> {T.show}</button></div>}
          </li>
        );
      })}
    </ol>
  );
}

function Chat({ errors, info, T, log, setLog, busy, setBusy, onShow }) {
  const { lang, aiChat } = info;
  const [q, setQ] = useState('');
  const end = useRef(null);
  const Bot = globalThis.FormGuard.Chat;
  useEffect(() => { const m = end.current.previousElementSibling; if (m) m.scrollIntoView({ block: 'start' }); }, [log, busy]);
  const ask = async (text) => {
    if (!text.trim() || busy) return;
    const own = Bot.answer(text, { errors, lang, ai: aiChat });
    // Lines marked private (for example names of files inside a ZIP) are shown here but never sent to the AI.
    // Each on-device answer therefore keeps a "share" copy built without them; only that copy goes into history.
    const pub = errors.map((e) => ({ ...e, lines: e.lines.filter((l) => !l.private) }));
    const share = Bot.answer(text, { errors: pub, lang, ai: aiChat }).text;
    setQ('');
    if (!aiChat) { setLog((old) => [...old, { me: true, text }, { ...own, share }]); return; }
    setLog((old) => [...old, { me: true, text }]);
    setBusy(true);
    const payload = { question: text, lang,
      history: log.map((m) => ({ role: m.me ? 'user' : 'assistant', text: m.share !== undefined ? m.share : m.text })),
      errors: pub.map((e) => ({ box: e.title, problem: e.headline, advice: e.lines.map((l) => l.text).join(' ') })) };
    const res = await chrome.runtime.sendMessage({ type: 'AI_CHAT', payload, host: info.host }).catch(() => null);
    setBusy(false);
    // the AI failed: say so, and still help with the on-device answer
    setLog((old) => [...old, res && res.ok ? { text: res.answer, suggest: own.suggest, ai: true }
      : { ...own, text: `${T.fail[res && res.reason] || T.fail.error} ${T.instead}\n${own.text}`, share: `${T.fail[res && res.reason] || T.fail.error} ${T.instead}\n${share}` }]);
  };
  const shown = log.length ? log : [Bot.hello({ errors, lang })];
  const last = shown[shown.length - 1];
  return (
    <div className="chat">
      <div className="msgs" aria-live="polite">
        {shown.map((m, i) => (
          <div key={i} className={'turn' + (m.me ? ' me' : '')}>
            {!m.me && <img className="avatar" src="../icons/icon32.png" alt="" />}
            <div className={'msg' + (m.me ? ' me' : '')}>
            {m.ai && <small className="aitag">AI</small>}{m.text}
            {m.error && <div><button type="button" onClick={() => onShow(m.error)}><Icon name="target" size={15} /> {T.show}</button></div>}
            </div>
          </div>
        ))}
        {busy && <div className="turn"><img className="avatar" src="../icons/icon32.png" alt="" /><div className="msg wait" role="status" aria-label={T.wait}><i /><i /><i /></div></div>}
        <div ref={end} />
      </div>
      {!log.length && <div className="quick">{(last.suggest || []).map((x) => <button type="button" key={x} onClick={() => ask(x)}>{x}</button>)}</div>}
      <form onSubmit={(e) => { e.preventDefault(); ask(q); }}>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={T.ask} aria-label={T.ask} maxLength={1000} />
        <button type="submit" className="primary send" disabled={busy || !q.trim()} aria-label={T.send} title={T.send}><Icon name="send" size={18} /></button>
      </form>
      <p className="meta">{aiChat ? T.aiNote : T.note}</p>
    </div>
  );
}

function Tabs() {
  const [info, setInfo] = useState({ lang: 'en', tabId: null });
  const [errors, setErrors] = useState([]);
  const [tab, setTab] = useState('errors');
  const [log, setLog] = useState([]);   // kept in memory only: gone when the popup closes
  const [busy, setBusy] = useState(false);
  const T = TEXT[info.lang] || TEXT.en;

  useEffect(() => {
    const on = (e) => setInfo(e.detail);   // popup.js says which tab and language
    window.addEventListener('fg-page', on);
    return () => window.removeEventListener('fg-page', on);
  }, []);
  useEffect(() => {
    if (info.tabId == null) { setErrors([]); return undefined; }
    let live = true;
    const load = () => loadErrors(info.tabId).then((x) => { if (live) setErrors(x); });
    load();
    const t = setTimeout(load, 500);       // after a language change the page rewrites its suggestions
    const changed = (c, area) => { if (area === 'session' && c['frames_' + info.tabId]) load(); };
    chrome.storage.onChanged.addListener(changed);
    return () => { live = false; clearTimeout(t); chrome.storage.onChanged.removeListener(changed); };
  }, [info]);

  const show = async (e) => {
    const ok = await chrome.tabs.sendMessage(info.tabId, { type: 'JUMP', id: e.id }, { frameId: e.frameId }).catch(() => false);
    if (ok) window.close();                // get out of the way so the user sees the box
  };
  const button = (id, label) => (
    <button type="button" role="tab" id={'tab-' + id} aria-selected={tab === id} onClick={() => setTab(id)}>{label}</button>
  );
  return (
    <>
      <div className="tabs" role="tablist">{button('errors', <><Icon name="alert" /> {T.errors} {errors.length > 0 && <span className="pill">{errors.length}</span>}</>)}{button('chat', <><Icon name="chat" /> {T.chat}</>)}</div>
      <div role="tabpanel" aria-labelledby={'tab-' + tab}>
        {tab === 'errors' ? <Errors errors={errors} T={T} onShow={show} />
          : <Chat errors={errors} info={info} T={T} log={log} setLog={setLog} busy={busy} setBusy={setBusy} onShow={show} />}
      </div>
    </>
  );
}

createRoot(document.getElementById('tabs')).render(<Tabs />);
