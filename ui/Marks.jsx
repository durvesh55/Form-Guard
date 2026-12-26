/** What FormGuard draws on the page: an error symbol per wrong box, and the card of the box being pointed at. */
import { useLayoutEffect, useRef, useState } from 'react';
import Icon from './Icon.jsx';

function Speak({ s, ui }) {
  const [on, setOn] = useState(false);
  const [msg, setMsg] = useState('');
  const synth = globalThis.speechSynthesis;
  if (!synth || !globalThis.SpeechSynthesisUtterance) return null;
  // ONLY voices installed on this device: online voices would send the text to a server
  const click = () => {
    if (synth.speaking) { synth.cancel(); setOn(false); return; }
    const local = synth.getVoices().filter((v) => v.localService && v.lang.toLowerCase().startsWith(s.lang === 'hi' ? 'hi' : 'en'));
    const voice = local.find((v) => /-in$/i.test(v.lang)) || local[0];
    if (!voice) { setMsg(ui.noVoice); return; }
    const u = new SpeechSynthesisUtterance(s.lines.map((l) => l.text).join(' '));
    u.voice = voice; u.lang = voice.lang; u.rate = 0.9;
    u.onend = u.onerror = () => setOn(false);
    setMsg(''); setOn(true); synth.speak(u);
  };
  return (
    <>
      <button className="speak" onClick={click}><Icon name={on ? 'stop' : 'sound'} size={15} />{on ? (ui.stop || 'Stop') : (ui.read || 'Read aloud')}</button>
      {msg && <div className="status err">{msg}</div>}
    </>
  );
}

function Action({ a, ui }) {
  const [state, setState] = useState({ busy: false, text: '', err: false });
  const run = async () => {
    setState({ busy: true, text: ui.working || 'Working…', err: false });
    try { setState({ busy: true, text: (await a.onClick((t) => setState({ busy: true, text: t, err: false }))) || 'Done.', err: false }); }
    catch (e) { setState({ busy: false, text: e.message || String(e), err: true }); }
  };
  return (
    <div>
      <button className="btn" disabled={state.busy} onClick={run}>{a.label}</button>
      {state.text && <div className={'status' + (state.err ? ' err' : '')}>{state.text}</div>}
    </div>
  );
}

function Card({ item, place, open, onClose }) {
  const { s, kind, actions } = item;
  const ui = s.ui || {};
  const [more, setMore] = useState(false);
  const ref = useRef(null);
  // keep the whole card on screen
  useLayoutEffect(() => {
    if (!open) return;
    const n = ref.current;
    n.style.top = place.top + 'px';
    const over = n.getBoundingClientRect().bottom - (document.documentElement.clientHeight - 8);
    if (over > 0 && !place.below) n.style.top = Math.max(globalThis.scrollY + 8, place.top - over) + 'px';
  });
  const hasMore = !!(s.summary || (s.points && s.points.length));
  return (
    <div ref={ref} role="note" className={'tip' + (kind === 'file' ? ' file' : '') + (open ? '' : ' closed')}
      style={{ left: place.left, width: place.width }}>
      <div className="head">
        <span><span className="ttl">{s.title}</span>{s.headline && <span className="headline"><i>: </i>{s.headline}</span>}</span>
        <button className="close" title={ui.dismiss} aria-label={ui.dismiss} onClick={onClose}><Icon name="close" /></button>
      </div>
      {(s.lines || []).map((l, i) => <p key={i} className={'line ' + l.kind}>{i === 0 && <Icon name="bulb" />}<span>{l.text}</span></p>)}
      {s.example && <div className="example">{(ui.example || 'Example') + ': '}<code>{s.example}</code></div>}
      {(actions || []).map((a) => <Action key={a.label} a={a} ui={ui} />)}
      {s.lines && <Speak s={s} ui={ui} />}
      {hasMore && <button className="morebtn" onClick={() => setMore(!more)}>{more ? ui.less : ui.more}</button>}
      {more && (
        <div>
          {s.summary && <p className="summary">{s.summary}</p>}
          {s.points && <ul>{s.points.map((p, i) => <li key={i}>{p}</li>)}</ul>}
        </div>
      )}
      {String(s.source || '').startsWith('ai') && <div className="foot">AI fallback (sanitised metadata)</div>}
    </div>
  );
}

export default function Marks({ rows, active, onEnter, onClose }) {
  return rows.map(({ item, mark, card }) => (
    <div key={item.id}>
      {mark && (
        <button className={'mark' + (item.problem ? '' : ' ok')} style={mark} aria-label={`${item.s.title}: ${item.s.headline || ''}`}
          onMouseEnter={() => onEnter(item)} onClick={() => onEnter(item, true)}>{item.problem ? '!' : '✓'}</button>
      )}
      <Card item={item} place={card} open={!!mark && item.id === active} onClose={onClose} />
    </div>
  ));
}
