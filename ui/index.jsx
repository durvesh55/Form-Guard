/**
 * Builds into extension/content/tooltip.js (npm run build:ui). Draws FormGuard's marks on the page:
 *   - an error symbol on the top corner of every wrong box
 *   - the explanation of ONE box, to its right, while the mouse is on that box (or it was reached with Tab)
 * The full list of problems lives in the toolbar popup, which asks for it with list().
 * Shadow DOM: the page's CSS cannot reach our UI and ours cannot break the page.
 */
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import Marks from './Marks.jsx';
import STYLE from './style.js';

(function (root) {
  const FG = (root.FormGuard = root.FormGuard || {});
  if (FG.Tooltip) return; // already loaded in this page

  const items = new Map(); // field -> { id, field, box, group, s, kind, problem, actions, signature }
  const hints = new Map(); // field -> box   (live counters while typing)
  let host = null, shadow = null, reactRoot = null, nextId = 1;
  let active = null, pinned = false, closeTimer = null, lastKey = '';
  let prefs = { scale: 1, contrast: false };

  function applyPrefs() {
    if (!host) return;
    host.style.setProperty('--s', String(prefs.scale));
    host.toggleAttribute('data-contrast', !!prefs.contrast);
  }

  function ensureHost() {
    if (host && host.isConnected) return;
    if (reactRoot) reactRoot.unmount();
    host = document.createElement('formguard-root');
    host.style.cssText = 'position:absolute;top:0;left:0;width:0;height:0;z-index:2147483647;';
    shadow = host.attachShadow({ mode: 'closed' }); // closed: page scripts cannot read our UI
    const style = document.createElement('style');
    style.textContent = STYLE;
    const mount = document.createElement('div');
    shadow.append(style, mount);
    document.documentElement.appendChild(host);
    reactRoot = createRoot(mount);
    applyPrefs();
    try { root.speechSynthesis.getVoices(); } catch (e) { /* no speech support */ }
  }

  /** The box the user SEES. Custom lists put a tiny borderless input inside a bordered wrapper. */
  function visibleBox(field) {
    if (field.type === 'checkbox' || field.type === 'radio') return field;
    const bordered = (n) => { const c = getComputedStyle(n); return parseFloat(c.borderBottomWidth) > 0 && c.borderBottomStyle !== 'none'; };
    let n = field;
    for (let depth = 0; n && depth < 6; depth++, n = n.parentElement) {
      if (n !== field && (n.offsetHeight > 120 || n.querySelectorAll('input:not([type=hidden]),select,textarea').length > 1)) break;
      if (bordered(n)) return n;
    }
    return field;
  }

  /** Where a box ends on the right. For tick boxes: where the words of the option end. */
  function rightEdge(it, r) {
    const label = /^(checkbox|radio)$/.test(it.field.type) && it.field.labels && it.field.labels[0];
    if (!label) return r.right;
    const range = document.createRange();
    range.selectNodeContents(label);
    return Math.max(r.right, range.getBoundingClientRect().right);
  }

  function placeOf(it) {
    const r = it.box.getBoundingClientRect();
    const page = document.documentElement.clientWidth, X = root.scrollX, Y = root.scrollY;
    const shown = it.box.isConnected && (r.width || r.height);
    const right = rightEdge(it, r);
    const tick = right !== r.right;
    const mark = shown ? { left: Math.min(tick ? right + 6 : right - 13, page - 24) + X, top: r.top - (tick ? 2 : 11) + Y } : null;
    const want = Math.min(310 * prefs.scale, page - 16);
    const start = right + (tick ? 36 : 16), room = page - start - 8;
    const card = room >= 210
      ? { left: start + X, top: r.top + Y, width: Math.min(want, room) }
      : { left: Math.max(8, Math.min(right, page - 8) - want) + X, top: r.bottom + 6 + Y, width: want, below: true }; // no room on the right
    return { item: it, mark, card };
  }

  function render() {
    if (!reactRoot) return;
    flushSync(() => reactRoot.render(
      <Marks rows={[...items.values()].map(placeOf)} active={active}
        onEnter={(it, pin) => { clearTimeout(closeTimer); active = it.id; pinned = !!pin; later(); }}
        onClose={() => { active = null; pinned = false; later(); }} />));
  }
  const later = () => setTimeout(render, 0); // never flush from inside React's own event handler

  function open(it, pin) { clearTimeout(closeTimer); active = it.id; pinned = !!pin; render(); }
  function closeSoon() {
    clearTimeout(closeTimer);
    if (active == null || pinned) return;
    closeTimer = setTimeout(() => { active = null; render(); }, 250); // time to move the mouse onto the card
  }

  /** Which problem does this spot of the page belong to? */
  function itemAt(path) {
    for (const it of items.values()) {
      if (path.includes(it.box) || path.includes(it.field)) return it;
      for (const f of it.group) if (path.includes(f) || (f.labels && [...f.labels].some((l) => path.includes(l)))) return it;
    }
    return null;
  }
  document.addEventListener('mouseover', (e) => {
    if (!items.size) return;
    if (e.target === host) { clearTimeout(closeTimer); return; }       // on our own card
    const it = itemAt(e.composedPath());
    if (!it) closeSoon();
    else if (it.id !== active) open(it);
    else clearTimeout(closeTimer);
  }, true);
  document.documentElement.addEventListener('mouseleave', closeSoon);
  // Keyboard users cannot hover: Tab into a box shows its card too.
  document.addEventListener('keydown', (e) => {
    lastKey = e.key;
    if (e.key === 'Escape' && active != null) { active = null; pinned = false; render(); }
  }, true);
  document.addEventListener('mousedown', (e) => {
    lastKey = '';
    if (e.target !== host && pinned) { pinned = false; closeSoon(); }
  }, true);
  document.addEventListener('focusin', (e) => {
    if (lastKey !== 'Tab' || e.target === host) return;
    const it = itemAt(e.composedPath());
    if (it) open(it); else closeSoon();
  }, true);

  /** Is a card open for a box that is still on screen? (A site may have moved on to its next step.) */
  const reading = () => [...items.values()].some((it) => it.id === active && it.box.isConnected && it.box.getClientRects().length);

  function show(field, s, opts = {}) {
    ensureHost();
    hideHint(field);
    const old = items.get(field);
    if (old && old.signature === opts.signature) return;
    const kind = opts.kind || 'error';
    const it = { id: old ? old.id : nextId++, field, box: opts.anchor || visibleBox(field), group: opts.group || [field], s, kind,
      problem: kind !== 'file' || s.source === 'file-check', actions: opts.actions, signature: opts.signature };
    items.set(field, it);
    // The user just chose a file: show the result and its fix button. But the later "attached" note (compact)
    // must not pop up over whatever the user is reading by then.
    if (kind === 'file' && !(opts.compact && old)) open(it, true);
    else if (!reading() && it.box.matches(':hover')) open(it);   // the mouse was already resting on this box
    else render();
  }

  function hide(field) {
    const it = items.get(field);
    if (!it) return;
    items.delete(field);
    if (active === it.id) { active = null; pinned = false; }
    render();
  }

  /** Live counter under a field while the user types, when it has no error. */
  function hint(field, text, ok) {
    if (items.has(field)) { hideHint(field); return; }
    ensureHost();
    let box = hints.get(field);
    if (!box) { box = document.createElement('div'); box.setAttribute('role', 'status'); shadow.appendChild(box); hints.set(field, box); }
    box.textContent = text;
    box.className = 'hint' + (ok ? ' ok' : '');
    positionHint(field, box);
  }
  function hideHint(field) {
    const box = hints.get(field);
    if (box) { box.remove(); hints.delete(field); }
  }
  function positionHint(field, box) {
    const r = field.getBoundingClientRect();
    box.style.display = field.isConnected && (r.width || r.height) ? '' : 'none';
    const maxLeft = document.documentElement.clientWidth - box.offsetWidth - 8;
    box.style.left = Math.max(8, Math.min(r.left, maxLeft)) + root.scrollX + 'px';
    box.style.top = r.bottom + root.scrollY + 4 + 'px';
  }
  let frame = false;
  function reposition() {
    if (frame || (!items.size && !hints.size)) return;
    frame = true;
    requestAnimationFrame(() => { frame = false; render(); for (const [f, box] of hints) positionHint(f, box); });
  }
  root.addEventListener('scroll', reposition, { passive: true, capture: true });
  root.addEventListener('resize', reposition, { passive: true });

  FG.Tooltip = {
    show, hide, hint, hideHint, reposition,
    hideAll() { for (const f of [...items.keys()]) hide(f); for (const f of [...hints.keys()]) hideHint(f); },
    cleanup() { for (const f of [...items.keys()]) if (!f.isConnected) hide(f); },
    setPrefs(p) { prefs = { ...prefs, ...p }; applyPrefs(); reposition(); },
    isShown: (f) => items.has(f),
    count: () => items.size,
    isOurNode: (n) => n === host,
    /** For the popup: every problem in this frame, top of the page first. Suggestions only, never a typed value. */
    list: () => [...items.values()].filter((it) => it.problem)
      .sort((a, b) => a.box.getBoundingClientRect().top - b.box.getBoundingClientRect().top)
      .map(({ id, s }) => ({ id, title: s.title, headline: s.headline, lines: s.lines || [], example: s.example || '' })),
    /** The user clicked a problem in the popup: go to its box and open the card. */
    jump(id) {
      const it = [...items.values()].find((x) => x.id === id);
      if (!it) return false;
      it.box.scrollIntoView({ block: 'center' });
      it.field.focus({ preventScroll: true });
      open(it, true);
      return true;
    },
  };
})(globalThis);
