/* ============================================================
 * router.js —— 极简哈希路由 + 视图生命周期 + 全局偏好（深度/动效）
 * 经典脚本，挂载 window.HP.Router / HP.Prefs
 * 路由：
 *   #/home #/lab #/experiments[/:id] #/growth[/:tab]
 *   #/map[/node/:id] #/compare #/human-llm #/about
 * ============================================================ */
(function () {
  'use strict';
  const HP = (window.HP = window.HP || {});
  const PREF_KEY = 'hp-prefs-v1';

  /* ---------------- 偏好 ---------------- */
  function loadPrefs() {
    let p = {};
    try { p = JSON.parse(localStorage.getItem(PREF_KEY) || '{}') || {}; } catch (e) { p = {}; }
    const reducedMQ = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    return {
      mode: p.mode === 'pro' ? 'pro' : 'kid',
      motion: p.motion === 'full' || p.motion === 'reduced' ? p.motion : (reducedMQ ? 'reduced' : 'full')
    };
  }
  const prefs = loadPrefs();
  function applyPrefs() {
    document.documentElement.setAttribute('data-mode', prefs.mode);
    document.documentElement.setAttribute('data-motion', prefs.motion === 'reduced' ? 'reduced' : 'full');
    document.querySelectorAll('[data-mode-set]').forEach(function (btn) {
      btn.classList.toggle('is-active', btn.getAttribute('data-mode-set') === prefs.mode);
      btn.setAttribute('aria-pressed', btn.getAttribute('data-mode-set') === prefs.mode ? 'true' : 'false');
    });
    document.querySelectorAll('[data-motion-toggle]').forEach(function (btn) {
      const reduced = prefs.motion === 'reduced';
      btn.classList.toggle('is-active', reduced);
      btn.setAttribute('aria-pressed', reduced ? 'true' : 'false');
    });
  }
  const Prefs = {
    get: function () { return Object.assign({}, prefs); },
    isKid: function () { return prefs.mode === 'kid'; },
    isReducedMotion: function () { return prefs.motion === 'reduced'; },
    set: function (patch) {
      Object.assign(prefs, patch || {});
      try { localStorage.setItem(PREF_KEY, JSON.stringify(prefs)); } catch (e) { /* 隐私模式忽略 */ }
      applyPrefs();
      if (HP.bus) HP.bus.emit('prefs', prefs);
    },
    toggleMode: function () { this.set({ mode: prefs.mode === 'kid' ? 'pro' : 'kid' }); }
  };
  HP.Prefs = Prefs;

  /* ---------------- 微型事件总线 ---------------- */
  const listeners = {};
  HP.bus = {
    on: function (ev, fn) { (listeners[ev] = listeners[ev] || []).push(fn); return fn; },
    off: function (ev, fn) {
      const arr = listeners[ev];
      if (!arr) return;
      const i = arr.indexOf(fn);
      if (i >= 0) arr.splice(i, 1);
    },
    emit: function (ev, payload) { (listeners[ev] || []).slice().forEach(function (fn) { try { fn(payload); } catch (e) { console.error('[bus]', ev, e); } }); }
  };

  /* ---------------- 路由 ---------------- */
  const routes = []; // {name, pattern, keys, rx, view}
  let current = null;
  let rootEl = null;

  function compile(pattern) {
    if (pattern === '*') return { rx: /^.*$/, keys: [] };
    const keys = [];
    const body = pattern.replace(/:[^/]+/g, function (m) { keys.push(m.slice(1)); return '([^/]+)'; });
    return { rx: new RegExp('^' + body + '/?$'), keys: keys };
  }

  function parseHash() {
    let raw = (location.hash || '#/home').replace(/^#/, '');
    const qi = raw.indexOf('?');
    let path = raw, query = {};
    if (qi >= 0) {
      path = raw.slice(0, qi);
      new URLSearchParams(raw.slice(qi + 1)).forEach(function (v, k) { query[k] = v; });
    }
    if (!path || path === '/') path = '/home';
    const segments = path.split('/').filter(Boolean);
    return { path: path, segments: segments, query: query };
  }

  function match(parsed) {
    for (let i = 0; i < routes.length; i++) {
      const r = routes[i];
      const m = r.rx.exec(parsed.path);
      if (m) {
        const params = {};
        r.keys.forEach(function (k, idx) { params[k] = decodeURIComponent(m[idx + 1]); });
        return { route: r, params: params };
      }
    }
    return null;
  }

  function setNavActive(top) {
    document.querySelectorAll('.app-nav .nav-link').forEach(function (a) {
      const href = a.getAttribute('href') || '';
      const key = href.replace(/^#\//, '').split('/')[0] || 'home';
      a.classList.toggle('is-active', key === top);
      if (key === top) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
  }

  const Router = {
    register: function (name, pattern, view) {
      const c = compile(pattern);
      routes.push({ name: name, pattern: pattern, keys: c.keys, rx: c.rx, view: view || {} });
      return this;
    },
    has: function (name) { return routes.some(function (r) { return r.name === name; }); },
    start: function () {
      rootEl = document.getElementById('view-root');
      applyPrefs();
      document.querySelectorAll('[data-mode-set]').forEach(function (btn) {
        btn.addEventListener('click', function () { Prefs.set({ mode: btn.getAttribute('data-mode-set') }); });
      });
      document.querySelectorAll('[data-motion-toggle]').forEach(function (btn) {
        btn.addEventListener('click', function () { Prefs.set({ motion: prefs.motion === 'reduced' ? 'full' : 'reduced' }); });
      });
      window.addEventListener('hashchange', function () { Router.resolve(); });
      this.resolve();
    },
    resolve: function () {
      if (!rootEl) rootEl = document.getElementById('view-root');
      const parsed = parseHash();
      const hit = match(parsed);

      // 卸载旧视图（停止 rAF / 计时器 / 监听）
      if (current && current.route.view && typeof current.route.view.unmount === 'function') {
        try { current.route.view.unmount(); } catch (e) { console.error('[router unmount]', current.route.name, e); }
      }
      HP.bus.emit('route:before', parsed);
      rootEl.innerHTML = '';

      const section = document.createElement('section');
      section.className = 'view';
      const name = hit ? hit.route.name : 'notfound';
      section.id = 'view-' + name;
      section.dataset.route = name;
      rootEl.appendChild(section);

      const ctx = {
        name: name,
        params: hit ? hit.params : {},
        query: parsed.query,
        segments: parsed.segments,
        path: parsed.path,
        section: section,
        go: function (h) { Router.go(h); },
        rerender: function () { Router.resolve(); }
      };
      current = { route: hit ? hit.route : { name: 'notfound', view: HP.Views && HP.Views.notFound }, ctx: ctx };

      setNavActive(parsed.segments[0] || 'home');
      window.scrollTo({ top: 0, behavior: 'auto' });

      const view = hit ? hit.route.view : (HP.Views && HP.Views.notFound);
      if (view && typeof view.mount === 'function') {
        try {
          const ret = view.mount(section, ctx);
          if (ret && typeof ret.catch === 'function') ret.catch(function (e) { Router.renderError(section, e); });
        } catch (e) { Router.renderError(section, e); }
      } else {
        section.innerHTML = '<div class="empty-state"><div class="empty-glyph">建</div><h3>这个房间还在布置中</h3><p>模块即将上线，先去别的房间逛逛吧。</p><a class="btn btn-primary" href="#/home">回首页</a></div>';
      }
      HP.bus.emit('route:after', ctx);
      return ctx;
    },
    renderError: function (container, err) {
      console.error('[router mount]', err);
      container.innerHTML = '';
      const box = document.createElement('div');
      box.className = 'empty-state';
      box.innerHTML = '<div class="empty-glyph">!</div><h3>这个房间打了个小喷嚏</h3>' +
        '<p>' + HP.UI.esc(err && err.message ? err.message : String(err)) + '</p>' +
        '<p class="tiny muted">刷新页面通常就能恢复；你的实验数据保存在浏览器本地。</p>';
      const retry = document.createElement('button');
      retry.className = 'btn btn-primary mt12';
      retry.textContent = '重新进入';
      retry.addEventListener('click', function () { Router.resolve(); });
      box.appendChild(retry);
      const home = document.createElement('a');
      home.className = 'btn btn-ghost mt12';
      home.href = '#/home';
      home.textContent = '回首页';
      box.appendChild(home);
      container.appendChild(box);
      if (HP.UI) HP.UI.toast('页面渲染出现问题，已保护现场', 'error');
    },
    go: function (hash) {
      if (!hash) return;
      if (hash.charAt(0) !== '#') hash = '#' + hash;
      if (location.hash === hash) this.resolve();
      else location.hash = hash;
    },
    get current() { return current ? current.ctx : null; }
  };
  HP.Router = Router;
})();
