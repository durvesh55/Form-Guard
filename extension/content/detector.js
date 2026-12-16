/**
 * detector.js — the main content script. Loaded LAST (after lib/* and the
 * other content/* files).
 *
 * Flow:
 *   page changes ──► MutationObserver / events ──► debounced scan()
 *   scan(): for every visible field ─► detectError() ─► buildContext()
 *         ─► RuleEngine.explain() ─► Tooltip.show()  (+ audit log entry)
 *         ─► (optional) AI fallback via background, only sanitised metadata
 *   typing: focus / input ─► RuleEngine.liveHint() ─► small counter under the field
 *
 * Runs in every frame (iframes) and looks inside open shadow roots, because many portals
 * put their forms there. No polling: scans only run after a DOM mutation or a user event,
 * and are debounced (250 ms, max wait 1 s).
 */
(function () {
  'use strict';
  if (window.__formGuardActive) return; // injected twice? do nothing
  window.__formGuardActive = true;

  const FG = globalThis.FormGuard;
  const { Dom, Tooltip, RuleEngine, Sanitizer, FileAssist } = FG;
  const IS_TOP = window === window.top;

  const DEFAULTS = { enabled: true, tooltips: true, aiEnabled: false, lang: 'en', liveHint: true, textSize: 'normal', contrast: false };
  const TEXT_SCALE = { normal: 1, large: 1.2, xlarge: 1.4 };
  let settings = { ...DEFAULTS };

  const touched = new WeakSet();   // fields the user has interacted with
  const state = new WeakMap();     // field -> { aiSig, aiResult }
  const aiCache = new Map();       // safe-payload JSON -> explanation
  const loggedKeys = new Set();    // avoid flooding the audit log
  const reportedUnknown = new Set();
  let lastStatus = '';
  const getState = (el) => { let s = state.get(el); if (!s) state.set(el, (s = {})); return s; };

  // ---------------- messaging helpers (safe if extension was reloaded) -------------
  function alive() { try { return !!chrome.runtime && !!chrome.runtime.id; } catch (e) { return false; } }
  function send(msg) {
    if (!alive()) { shutdown(); return Promise.resolve(null); }
    return chrome.runtime.sendMessage(msg).catch(() => null);
  }

  /** Audit log entry. Never contains typed values; label text is sanitised. */
  function audit(evt) {
    const entry = { ...evt, field: Sanitizer.sanitizeText(evt.field || '').clean, host: location.hostname };
    const key = JSON.stringify([entry.kind, entry.field, entry.items, entry.ruleId, entry.detail]);
    if (entry.kind === 'read' && loggedKeys.has(key)) return; // log each distinct read once
    loggedKeys.add(key);
    send({ type: 'AUDIT', entry });
  }

  // ---------------- finding fields (including inside open shadow roots) ------------
  const shadowRoots = [];
  const watched = new WeakSet();

  /** All form fields on the page, plus any open shadow roots found on the way (which we then watch). */
  function allFields() {
    const found = Dom.queryAllDeep(Dom.FIELD_SELECTOR);
    for (const r of found.roots) watchRoot(r);
    return found.items;
  }

  /** The real element behind an event: inside a shadow root, `e.target` is only the host. */
  const realTarget = (e) => (e.composedPath && e.composedPath()[0]) || e.target;

  // ---------------- error detection ------------------------------------------------
  function safeMatches(el, sel) { try { return el.matches(sel); } catch (e) { return false; } }

  /**
   * Is this field in an error state? Returns { reasons[], errorText } or null.
   * Signals: aria-invalid, :user-invalid / :invalid (after touch), red border
   * (after touch), nearby error element.
   */
  function detectError(el) {
    const reasons = [];
    const isTouched = touched.has(el);
    if (el.getAttribute('aria-invalid') === 'true') reasons.push('aria-invalid');
    if (safeMatches(el, ':user-invalid')) reasons.push(':user-invalid');
    else if (isTouched && safeMatches(el, ':invalid')) reasons.push(':invalid');
    if (isTouched && Dom.hasRedBorder(el)) reasons.push('red-border');
    // Framework state classes (Angular/PrimeNG/Bootstrap). Angular marks untouched required fields
    // ng-invalid on load, so require the framework's own "touched/dirty" flag or our own touch.
    const cl = el.classList;
    if (cl.contains('ng-invalid') && (cl.contains('ng-touched') || cl.contains('ng-dirty') || isTouched)) reasons.push('ng-invalid');
    else if (cl.contains('is-invalid') || cl.contains('p-invalid')) reasons.push('invalid-class');
    const err = Dom.findErrorText(el);
    if (err && (err.strong || isTouched)) reasons.push('error-element');
    // Nothing on the field itself: look for a banner for the whole form ("Incorrect username or password")
    // (also right after a page reload, when nothing is "touched" yet: stricter rules apply then)
    if (!reasons.length && el.type !== 'file') {
      const fe = Dom.findFormError(el, { untouched: !isTouched });
      if (fe) return { reasons: ['form-banner'], errorText: fe.text, formLevel: true };
    }
    if (!reasons.length) return null;
    return { reasons, errorText: err ? err.text : '' };
  }

  /** Collect SAFE context. Only the LENGTH of the value is read — never the value. */
  function buildContext(el, errorText, group) {
    const tag = el.tagName;
    const type = tag === 'SELECT' ? 'select' : tag === 'TEXTAREA' ? 'textarea' : (el.getAttribute('type') || 'text').toLowerCase();
    const v = el.validity || {};
    const isTextLike = !['checkbox', 'radio', 'select', 'file', 'range', 'color'].includes(type);
    return {
      label: Dom.getLabelText(el),
      nameAttr: [el.getAttribute('name'), el.id].filter(Boolean).join(' '),
      placeholder: el.getAttribute('placeholder') || '',
      type,
      pattern: el.getAttribute('pattern') || '',
      minLength: el.minLength >= 0 ? el.minLength : null,   // property is -1 when not set
      maxLength: el.maxLength >= 0 && el.maxLength < 524288 ? el.maxLength : null,
      minAttr: el.getAttribute('min'),
      maxAttr: el.getAttribute('max'),
      required: el.required || el.getAttribute('aria-required') === 'true',
      autocomplete: el.getAttribute('autocomplete') || '',
      errorText,
      // LENGTH ONLY. For tick boxes: 1 if any option of the question is ticked
      valueLength: isTextLike ? String(el.value || '').length : (group && group.some((n) => n.checked) ? 1 : 0),
      options: group ? group.length : 0,
      // Starts with "+91"? Only this yes/no is kept, so the two extra digits are not counted as the number.
      countryCode: isTextLike && /^\s*\+\s*91/.test(String(el.value || '')),
      // Count of digit characters — still just a number, the value itself is never kept or sent.
      digitCount: isTextLike ? String(el.value || '').replace(/\D/g, '').length : 0,
      validity: {
        valueMissing: v.valueMissing, typeMismatch: v.typeMismatch, patternMismatch: v.patternMismatch,
        tooShort: v.tooShort, tooLong: v.tooLong, rangeUnderflow: v.rangeUnderflow,
        rangeOverflow: v.rangeOverflow, stepMismatch: v.stepMismatch, badInput: v.badInput,
      },
    };
  }

  // ---------------- the scan ------------------------------------------------------
  function scan() {
    scanTimer = null; firstPendingAt = 0;
    if (!alive()) return shutdown();
    if (!settings.enabled || !settings.tooltips) { Tooltip.hideAll(); return reportStatus(0, 0); }
    Tooltip.cleanup();

    let errors = 0, visible = 0;
    const fields = allFields();
    const asked = new Set(); // first option of each tick-box question that already has a suggestion
    for (let i = 0; i < fields.length && i < 400; i++) {
      const el = fields[i];
      const t0 = performance.now();
      if (!Dom.isVisible(el) && el.type !== 'file') { Tooltip.hide(el); continue; }
      visible++;

      // File inputs with a chosen file -> file assistant
      if (el.type === 'file' && el.files && el.files.length) {
        const err = Dom.findErrorText(el);
        if (FileAssist.evaluate(el, err ? err.text : '', audit)) errors++;
        continue;
      }

      const group = el.type === 'checkbox' || el.type === 'radio' ? Dom.groupOf(el) : null;
      // one suggestion per question, not one under every option
      const det = group && asked.has(group[0]) ? null : detectError(el);
      const st = getState(el);
      if (!det) { if (Tooltip.isShown(el)) Tooltip.hide(el); continue; }
      errors++;
      if (group) asked.add(group[0]);

      const ctx = buildContext(el, det.errorText, group);
      if (det.formLevel) ctx.formLevel = true;
      ctx.lang = settings.lang;   // wording language only — never part of the AI payload (sanitiser whitelist)
      const sig = JSON.stringify([det.reasons, det.errorText, ctx.valueLength, ctx.digitCount, ctx.validity, ctx.lang]);

      const s = RuleEngine.explain(ctx);
      if (st.aiSig === sig && st.aiResult) applyAI(s, st.aiResult);
      Tooltip.show(el, s, { signature: sig + (st.aiResult ? ':ai' : ''), group });

      audit({
        kind: 'read', field: ctx.label || ctx.nameAttr || ctx.type, ruleId: s.ruleId || s.source,
        items: ['label', 'type', ctx.pattern && 'pattern', ctx.minLength != null && 'minlength', ctx.maxLength != null && 'maxlength', det.errorText && `site error text (${det.errorText.length} chars, shown only on screen)`, 'value length'].filter(Boolean),
        blocked: ['typed value'], signals: det.reasons, latencyMs: Math.round((performance.now() - t0) * 10) / 10,
      });

      if (s.needsAI) reportUnknown(ctx);
      if (s.needsAI && settings.aiEnabled && st.aiSig !== sig) requestAI(el, ctx, sig, s, group);
    }
    Tooltip.reposition();   // the site's own messages may have moved the boxes
    reportStatus(errors, visible);
  }

  /**
   * A field no rule understood. Kept ONLY on this device (never sent) so the user can save a file of
   * them and share it to improve the rules. Holds label / type / name / placeholder — never a value.
   */
  function reportUnknown(ctx) {
    const field = {
      label: Sanitizer.sanitizeText(ctx.label || '').clean.slice(0, 80),
      type: ctx.type,
      name: Sanitizer.sanitizeText(ctx.nameAttr || '').clean.slice(0, 80),
      placeholder: Sanitizer.sanitizeText(ctx.placeholder || '').clean.slice(0, 80),
    };
    const key = [location.hostname, field.label, field.name].join('|');
    if (reportedUnknown.has(key)) return;
    reportedUnknown.add(key);
    send({ type: 'UNKNOWN_FIELD', host: location.hostname, field });
  }

  /** How many form fields the user can see — lets the popup say "No form on this page". */
  function visibleFieldCount() {
    let n = 0;
    const fields = allFields();
    for (let i = 0; i < fields.length && i < 400; i++) if (Dom.isVisible(fields[i])) n++;
    return n;
  }

  /** Tell the background how this FRAME is doing; it adds the frames up for the badge and the popup. */
  function reportStatus(errors, fields) {
    const key = errors + ':' + fields;
    if (key === lastStatus) return;
    lastStatus = key;
    send({ type: 'FRAME_STATUS', errors, fields });
  }

  /** Optional AI fallback — only sanitised metadata goes to the background. */
  async function requestAI(el, ctx, sig, localSuggestion, group) {
    const st = getState(el);
    st.aiSig = sig; st.aiResult = null;
    const { payload } = Sanitizer.buildSafePayload(ctx);
    const key = JSON.stringify(payload);
    let explanation = aiCache.get(key);
    if (!explanation) {
      const res = await send({ type: 'AI_EXPLAIN', payload, host: location.hostname });
      if (!res || !res.ok) return; // keep the on-device suggestion
      explanation = res.explanation;
      aiCache.set(key, explanation);
    }
    if (!el.isConnected || st.aiSig !== sig) return;
    st.aiResult = { summary: explanation, source: 'ai:server' };
    Tooltip.show(el, applyAI({ ...localSuggestion }, st.aiResult), { signature: sig + ':ai', group });
  }

  /** Put the AI explanation in the big "main" line of the card (the simple card only shows `lines`). */
  function applyAI(s, ai) {
    Object.assign(s, ai);
    if (s.lines) s.lines = [{ kind: 'main', text: ai.summary }, ...s.lines.filter((l) => l.kind === 'action')];
    return s;
  }

  // ---------------- live counter while typing -------------------------------------------
  function showLive(el) {
    if (!settings.enabled || !settings.liveHint || el.type === 'file') return;
    const ctx = buildContext(el, '');
    ctx.lang = settings.lang;
    const h = RuleEngine.liveHint(ctx);
    if (h) Tooltip.hint(el, h.text, h.ok); else Tooltip.hideHint(el);
  }

  // ---------------- scheduling (debounce, no polling) --------------------------------
  let scanTimer = null, firstPendingAt = 0;
  function scheduleScan(delay = 250) {
    const now = performance.now();
    if (!firstPendingAt) firstPendingAt = now;
    clearTimeout(scanTimer);
    // max-wait of 1 s so constant animations cannot starve the scan forever
    scanTimer = setTimeout(scan, now - firstPendingAt > 1000 ? 0 : delay);
  }

  const isField = (t) => t && t.nodeType === 1 && t.matches && t.matches(Dom.FIELD_SELECTOR);

  /**
   * The part of the page a button belongs to: its <form>, or (many portals have no <form>) the nearest
   * container that holds fields. The search stops at the edge of the button's own section of the page:
   * marking the WHOLE page would show errors on unrelated forms. Returns null when there is nothing to mark.
   */
  function formScope(btn) {
    const form = btn.closest('form');
    if (form) return form;
    let c = btn.parentElement;
    for (let depth = 0; c && depth < 8; depth++, c = c.parentElement) {
      if (c.querySelector(Dom.FIELD_SELECTOR)) return c;
      if (c.matches('section, article, dialog, nav, header, main, body')) break;
    }
    return null;
  }

  function markFormTouched(root) {
    Dom.queryAllDeep(Dom.FIELD_SELECTOR, root || document).items.forEach((f) => touched.add(f));
  }

  const listeners = {
    focusin: (e) => { const t = realTarget(e); if (isField(t)) showLive(t); },
    focusout: (e) => {
      const t = realTarget(e);
      if (!isField(t)) return;
      Tooltip.hideHint(t);
      touched.add(t); scheduleScan();
    },
    input: (e) => {
      const t = realTarget(e);
      if (!isField(t) || t.type === 'file') return;
      showLive(t);
      scheduleScan(400);
    },
    invalid: (e) => { const t = realTarget(e); if (isField(t)) { touched.add(t); scheduleScan(50); } },
    change: (e) => {
      const t = realTarget(e);
      if (!isField(t)) return;
      touched.add(t);
      if (t.type === 'file') {
        const err = Dom.findErrorText(t);
        FileAssist.evaluate(t, err ? err.text : '', audit);
        setTimeout(scheduleScan, 300); // the site's own validation may add an error later
      } else scheduleScan();
    },
    // Switching to this tab = "entering" this site: lets the background clear the previous site's activity.
    // Only the TOP frame speaks for the site (an ad or payment iframe has a different host).
    visibilitychange: () => { if (IS_TOP && document.visibilityState === 'visible') send({ type: 'SITE_ENTER', host: location.hostname }); },
    submit: (e) => { markFormTouched(e.target); scheduleScan(50); setTimeout(() => scheduleScan(50), 600); },
    click: (e) => {
      if (Tooltip.isOurNode(e.target)) return; // FormGuard's own buttons are not the site's
      // Custom-validation sites often validate on a plain <button> click (no <form> submit)
      const t = realTarget(e);
      const btn = t && t.closest && t.closest('button, input[type=submit], input[type=button], [role=button], a.btn');
      if (!btn) return;
      const scope = formScope(btn);
      if (scope) markFormTouched(scope);
      scheduleScan(100); setTimeout(() => scheduleScan(50), 700);
    },
  };
  // These do not cross a shadow boundary (they are not "composed"), so shadow roots need their own listeners.
  const NON_COMPOSED = ['change', 'invalid', 'submit'];

  const OBSERVE = {
    subtree: true, childList: true, characterData: true, attributes: true,
    attributeFilter: ['aria-invalid', 'class', 'style', 'hidden', 'aria-describedby', 'aria-errormessage'],
  };
  const observer = new MutationObserver((mutations) => {
    const ours = (n) => Tooltip.isOurNode(n);
    const relevant = mutations.some((m) => !ours(m.target)
      && !(m.type === 'childList' && [...m.addedNodes, ...m.removedNodes].every(ours)));
    if (relevant) scheduleScan();
  });

  /** Start watching a shadow root (MutationObserver and events do not see into it from the document). */
  function watchRoot(root) {
    if (watched.has(root)) return;
    watched.add(root);
    shadowRoots.push(root);
    observer.observe(root, OBSERVE);
    for (const ev of NON_COMPOSED) root.addEventListener(ev, listeners[ev], true);
  }

  function applyPrefs() {
    Tooltip.setPrefs({ scale: TEXT_SCALE[settings.textSize] || 1, contrast: !!settings.contrast });
  }

  function start() {
    // Tell the background which site this is BEFORE any audit entry is written (messages keep their order).
    // Pages loading in a background tab stay quiet until their tab is shown (see visibilitychange).
    if (IS_TOP) {
      send({ type: 'FRAME_RESET' });
      if (document.visibilityState === 'visible') send({ type: 'SITE_ENTER', host: location.hostname });
    }
    for (const [ev, fn] of Object.entries(listeners)) document.addEventListener(ev, fn, true);
    observer.observe(document.documentElement, OBSERVE);
    window.addEventListener('pagehide', onPageHide);
    applyPrefs();
    scheduleScan(0);
  }

  function onPageHide() { if (alive()) chrome.runtime.sendMessage({ type: 'FRAME_STATUS', errors: 0, fields: 0, gone: true }).catch(() => {}); }

  function shutdown() {
    observer.disconnect();
    for (const [ev, fn] of Object.entries(listeners)) document.removeEventListener(ev, fn, true);
    for (const r of shadowRoots) for (const ev of NON_COMPOSED) r.removeEventListener(ev, listeners[ev], true);
    window.removeEventListener('pagehide', onPageHide);
    Tooltip.hideAll();
    window.__formGuardActive = false;
  }

  // ---------------- settings + popup messages ---------------------------------------
  chrome.storage.local.get(DEFAULTS).then((s) => { settings = s; FG.lang = s.lang; start(); });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    for (const k of Object.keys(DEFAULTS)) if (changes[k]) settings[k] = changes[k].newValue;
    FG.lang = settings.lang;   // the file helper reads the language from here
    applyPrefs();
    scheduleScan(0);
  });
  chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
    if (!msg) return;
    if (msg.type === 'PING') reply({ active: true, errors: Math.max(0, lastStatus ? +lastStatus.split(':')[0] : 0), fields: visibleFieldCount(), tooltips: Tooltip.count() });
    if (msg.type === 'LIST') reply(Tooltip.list());
    if (msg.type === 'JUMP') reply(Tooltip.jump(msg.id));
    if (msg.type === 'RESCAN') { markFormTouched(); lastStatus = ''; scan(); reply({ errors: lastStatus ? +lastStatus.split(':')[0] : 0, fields: visibleFieldCount() }); }
  });
})();
