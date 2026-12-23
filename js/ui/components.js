/* ============================================================
 * components.js —— 全站通用 UI 原子：DOM 助手 / Toast / 模态 / 确认
 * 经典脚本，挂载 window.HP.UI
 * ============================================================ */
(function () {
  'use strict';
  const HP = (window.HP = window.HP || {});

  /* ---------- DOM 小助手 ---------- */
  function el(tag, attrs, children) {
    const node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        const v = attrs[k];
        if (v === null || v === undefined || v === false) return;
        if (k === 'class' || k === 'className') node.className = v;
        else if (k === 'html') node.innerHTML = v;
        else if (k === 'text') node.textContent = v;
        else if (k === 'style' && typeof v === 'object') Object.assign(node.style, v);
        else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2).toLowerCase(), v);
        else if (k === 'dataset' && typeof v === 'object') Object.assign(node.dataset, v);
        else node.setAttribute(k, v === true ? '' : v);
      });
    }
    if (children !== null && children !== undefined) {
      (Array.isArray(children) ? children : [children]).forEach(function (c) {
        if (c === null || c === undefined || c === false) return;
        node.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
      });
    }
    return node;
  }

  function clear(node) { while (node.firstChild) node.removeChild(node.firstChild); return node; }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function pct(v, digits) {
    if (digits === undefined) digits = 0;
    return (v * 100).toFixed(digits) + '%';
  }
  function fixed(v, d) { return Number(v).toFixed(d === undefined ? 2 : d); }

  /* ---------- Toast ---------- */
  let toastWrap = null;
  function ensureToastWrap() {
    if (!toastWrap || !document.body.contains(toastWrap)) {
      toastWrap = el('div', { class: 'toast-wrap', 'aria-live': 'polite', 'aria-atomic': 'true' });
      document.body.appendChild(toastWrap);
    }
    return toastWrap;
  }
  function toast(message, type, duration) {
    const wrap = ensureToastWrap();
    const t = el('div', { class: 'toast' + (type ? ' is-' + type : ''), role: 'status' }, message);
    wrap.appendChild(t);
    const ms = duration || (type === 'error' ? 4200 : 2600);
    setTimeout(function () {
      t.classList.add('is-leave');
      setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, 260);
    }, ms);
    return t;
  }

  /* ---------- 模态 ---------- */
  let activeOverlay = null;
  let returnFocus = null;
  function closeModal() {
    const had = !!activeOverlay;
    if (activeOverlay && activeOverlay.parentNode) activeOverlay.parentNode.removeChild(activeOverlay);
    activeOverlay = null;
    document.removeEventListener('keydown', onModalKey, true);
    if (had && returnFocus && returnFocus.isConnected && typeof returnFocus.focus === 'function') returnFocus.focus();
    returnFocus = null;
  }
  function onModalKey(e) {
    if (e.key === 'Escape') { e.stopPropagation(); closeModal(); }
  }
  function modal(opts) {
    opts = opts || {};
    const opener = activeOverlay ? returnFocus : document.activeElement;
    closeModal();
    returnFocus = opener;
    const box = el('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true' });
    const overlay = el('div', { class: 'modal-overlay' }, box);
    if (opts.title) box.appendChild(el('div', { class: 'modal-title' }, [opts.icon ? el('span', { 'aria-hidden': 'true' }, opts.icon) : null, opts.title]));
    const body = el('div', { class: 'modal-body' });
    if (typeof opts.body === 'string') body.innerHTML = opts.body;
    else if (opts.body instanceof Node) body.appendChild(opts.body);
    else if (opts.body) body.appendChild(opts.body);
    box.appendChild(body);

    const actions = el('div', { class: 'modal-actions' });
    const api = {
      close: closeModal,
      body: body,
      setBody(node) { clear(body); body.appendChild(node); }
    };
    (opts.actions || [{ label: '知道了', style: 'btn-primary' }]).forEach(function (a) {
      actions.appendChild(el('button', {
        class: 'btn ' + (a.style || 'btn-ghost'),
        onClick: function () {
          let ret;
          if (a.onClick) ret = a.onClick(api);
          if (ret !== false && !a.keepOpen) closeModal();
        }
      }, a.label));
    });
    box.appendChild(actions);

    overlay.addEventListener('mousedown', function (e) {
      if (e.target === overlay && opts.dismissOnMask !== false) closeModal();
    });
    document.addEventListener('keydown', onModalKey, true);
    document.body.appendChild(overlay);
    activeOverlay = overlay;
    const focusEl = box.querySelector('button, input, textarea, [tabindex]');
    if (focusEl) setTimeout(function () { focusEl.focus(); }, 30);
    return api;
  }

  function confirm(message, opts) {
    opts = opts || {};
    return new Promise(function (resolve) {
      modal({
        title: opts.title || '请确认',
        icon: opts.icon || '',
        body: el('p', { style: { lineHeight: '1.8', color: 'var(--ink-soft)', fontSize: '14.5px' } }, message),
        actions: [
          { label: opts.cancelText || '再想想', style: 'btn-ghost', onClick: function () { resolve(false); } },
          { label: opts.okText || '确定', style: opts.danger ? 'btn-danger-ghost' : 'btn-primary', onClick: function () { resolve(true); } }
        ]
      });
    });
  }

  /* ---------- 进度条小助手 ---------- */
  function progressBar(extraClass) {
    const fill = el('div', { class: 'progress-fill', style: { width: '0%' } });
    const bar = el('div', { class: 'progress' + (extraClass ? ' ' + extraClass : '') }, fill);
    return { bar, set(v) { fill.style.width = Math.max(0, Math.min(1, v)) * 100 + '%'; } };
  }

  /* ---------- 下载 / 文件 ---------- */
  function downloadText(filename, text, mime) {
    const blob = new Blob([text], { type: (mime || 'application/json') + ';charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 200);
  }

  HP.UI = { el, clear, esc, toast, modal, confirm, pct, fixed, progressBar, downloadText };
})();
