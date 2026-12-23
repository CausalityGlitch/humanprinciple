/* ============================================================
 * onboarding.js —— 首次进入实验室的 5 步 Coach Marks（FR-10 / T12）
 *
 * 经典脚本，挂载 window.HP.Onboarding：
 *   HP.Onboarding.start()  从关于页手动重看（必要时先跳 #/lab）
 *   HP.Onboarding.reset()  清除「已看过」标记并关闭正在播放的引导
 *
 * 设计约束：
 *  - 独立存档键 hp-onboard-v1，与 hp-mind-v1 / hp-prefs-v1 隔离
 *  - __shellcheck 无头遍历期间绝不自启、start() 也直接 no-op
 *  - 锚点缺失的步骤自动跳过；路由离开实验室自动收尾并标记已看
 *  - 全部 DOM/监听/定时器在结束时清理，不污染视图生命周期
 * ============================================================ */
(function () {
  'use strict';
  var HP = (window.HP = window.HP || {});
  var KEY = 'hp-onboard-v1';
  // __shellcheck：无头路由遍历；__shot：tests/shoot.py 自动截图。两者都禁止引导自启/手动启动。
  var SHELL = location.hash.indexOf('__shellcheck') >= 0 || location.hash.indexOf('__shot') >= 0;

  /* ---------------- 步骤定义（≤5 步，锚点按 FR-10） ---------------- */
  var STEPS = [
    {
      selector: '#view-lab .net-stage',
      title: '这是一颗正在生长的心智网络',
      text: '这里有 92 个神经元、1792 条连接。刚出生时它们只是一堆很弱的「婴儿态」权重：灰线居多。每施加一次真实经历，被反复点亮的回路就会增强变粗（橙色为兴奋连接，蓝色为抑制连接），网络也会随之产生情绪与行为。'
    },
    {
      selector: '#view-lab .stim-grid',
      title: '18 种生活经历，都是真输入',
      text: '点一张刺激卡（比如「抱抱」「表扬」或「打雷」），也可以多选叠加，再点下方的「施加一次经历」。每张卡都会被编码成 18 维输入向量喂给同一个神经网络——不是写死的播放动画。'
    },
    {
      selector: '#view-lab .btn-lg.btn-block',
      title: '点这里，让一次经历真正发生',
      text: '一次点击会完整走完「感知输入 → 1792 个权重按赫布规则更新 → 18 路情绪/行为输出」。新手建议：先选「温柔抱抱」，再点这个按钮，看看右侧输出与网络光点的变化。'
    },
    {
      selector: '#view-lab .outcome-card',
      title: '看网络此刻的心情与行动',
      text: '右侧实时显示 9 种情绪与 9 种行为的强度，最强项会生成解读卡。切到「神经元检查器」可以点选任意神经元或连线查看数值；重复同一种刺激，回路会越来越强，并因共享表征「泛化」到相似的刺激。'
    },
    {
      selector: '.app-nav a.nav-link[href="#/growth"]',
      title: '养大以后，去看它成为「谁」',
      text: '到「成长剧本」让六种养育方式各跑完 200 次经历，比较涌现出的性格、信念与价值观；「知识地图」里的每个概念都能跳回实验室亲手验证。想再看一遍本引导，可随时到「关于」页点击「重新观看引导」。'
    }
  ];

  /* ---------------- 状态 ---------------- */
  var state = {
    active: false,     // 引导流程处于活动期（含等待路由进入 lab）
    begun: false,      // 气泡已真正渲染
    index: 0,
    manual: false,     // 由关于页手动 start（需要主动跳 lab）
    autoTimer: 0,
    beginTimer: 0,
    overlay: null,
    spot: null,
    tip: null,
    els: {}
  };

  function reducedMotion() {
    return HP.Prefs && typeof HP.Prefs.isReducedMotion === 'function'
      ? HP.Prefs.isReducedMotion()
      : (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  /* ---------------- 已看标记（localStorage 不可用时退化为内存标记） ---------------- */
  var memorySeen = false;
  function seen() {
    if (memorySeen) return true;
    try {
      var raw = window.localStorage.getItem(KEY);
      if (!raw) return false;
      var data = JSON.parse(raw);
      return !!(data && data.seen);
    } catch (e) { return false; }
  }
  function markSeen() {
    memorySeen = true;
    try {
      window.localStorage.setItem(KEY, JSON.stringify({ version: 1, seen: true, at: Date.now() }));
    } catch (e) { /* 隐私模式 / file:// 限制：本次会话内不再打扰即可 */ }
  }
  function clearSeen() {
    memorySeen = false;
    try { window.localStorage.removeItem(KEY); } catch (e) { /* ignore */ }
  }

  function isLabRoute() {
    var h = location.hash || '';
    return h === '#/lab' || h.indexOf('#/lab?') === 0 || h.indexOf('#/lab/') === 0;
  }

  function clearTimers() {
    if (state.autoTimer) { clearTimeout(state.autoTimer); state.autoTimer = 0; }
    if (state.beginTimer) { clearTimeout(state.beginTimer); state.beginTimer = 0; }
  }

  /* ---------------- DOM 构建 ---------------- */
  function buildDom() {
    var UI = HP.UI;
    var overlay = UI.el('div', { class: 'coach-overlay', id: 'hp-coach-overlay', role: 'dialog', 'aria-modal': 'false', 'aria-label': '新手引导' });
    var spot = UI.el('div', { class: 'coach-spot', 'aria-hidden': 'true' });
    var tip = UI.el('div', { class: 'coach-tip' });
    overlay.appendChild(spot);
    overlay.appendChild(tip);
    document.body.appendChild(overlay);
    state.overlay = overlay;
    state.spot = spot;
    state.tip = tip;
  }

  function resolveTarget(step) {
    if (!step || !step.selector) return null;
    try { return document.querySelector(step.selector); } catch (e) { return null; }
  }

  function scrollTargetIntoView(target) {
    // 仅在换步时滚动一次；滚动过程中的 scroll 事件只触发重新定位，不再发起滚动
    try { target.scrollIntoView({ block: 'center', inline: 'center', behavior: reducedMotion() ? 'auto' : 'smooth' }); } catch (e) {
      try { target.scrollIntoView(); } catch (_) {}
    }
  }

  /* ---------------- 定位 ---------------- */
  function layout() {
    if (!state.begun || !state.tip) return;
    var step = STEPS[state.index];
    var target = resolveTarget(step);

    // 锚点缺失：直接跳过该步（全部缺失时结束，避免把气泡丢在屏幕角落）
    if (!target || !document.body.contains(target)) {
      if (state.index >= STEPS.length - 1) { teardown(true); return; }
      state.index += 1;
      renderStep();
      return;
    }

    var pad = 8;
    var r = target.getBoundingClientRect();
    // 极端布局（容器 0 高）时给 spot 一个最小可见框
    var w = Math.max(r.width, 24);
    var h = Math.max(r.height, 24);
    var left = r.left - pad - (w - r.width) / 2;
    var top = r.top - pad - (h - r.height) / 2;
    left = Math.max(4, Math.min(left, window.innerWidth - w - 4));
    top = Math.max(4, Math.min(top, window.innerHeight - h - 4));

    state.spot.style.left = Math.round(left) + 'px';
    state.spot.style.top = Math.round(top) + 'px';
    state.spot.style.width = Math.round(w + pad * 2) + 'px';
    state.spot.style.height = Math.round(h + pad * 2) + 'px';

    // 内容只在换步时由 renderTipContent 构建；这里仅按当前尺寸定位
    var tipW = Math.min(340, Math.max(240, window.innerWidth * 0.88));
    state.tip.style.width = tipW + 'px';
    state.tip.style.maxWidth = '88vw';
    var tipH = state.tip.offsetHeight || 190;

    var spotBottom = top + h + pad * 2;
    var spotTop = top;
    var tipLeft = Math.max(8, Math.min(r.left + r.width / 2 - tipW / 2, window.innerWidth - tipW - 8));
    var tipTop = spotBottom + 14;
    if (tipTop + tipH > window.innerHeight - 8) {
      var above = spotTop - 14 - tipH;
      if (above >= 8) tipTop = above;
      else tipTop = Math.max(8, window.innerHeight - tipH - 8);
    }
    state.tip.style.left = Math.round(tipLeft) + 'px';
    state.tip.style.top = Math.round(tipTop) + 'px';
  }

  /* ---------------- 气泡内容 ---------------- */
  function renderTipContent() {
    var UI = HP.UI;
    var tip = state.tip;
    UI.clear(tip);
    var step = STEPS[state.index];
    var total = STEPS.length;
    var isLast = state.index === total - 1;

    tip.appendChild(UI.el('h4', null, [
      UI.el('span', { class: 'coach-step-no', style: { color: 'var(--warm-deep)', marginRight: '6px' } }, (state.index + 1) + '/' + total),
      step.title
    ]));
    tip.appendChild(UI.el('p', null, step.text));

    var dots = UI.el('div', { class: 'coach-dots', role: 'tablist', 'aria-label': '引导进度' });
    for (var i = 0; i < total; i++) {
      dots.appendChild(UI.el('span', { class: 'cd' + (i === state.index ? ' is-active' : ''), 'aria-hidden': 'true' }));
    }

    var actions = UI.el('div', { class: 'coach-actions' });

    var prevBtn = UI.el('button', {
      type: 'button', class: 'btn btn-ghost btn-sm',
      style: { visibility: state.index === 0 ? 'hidden' : 'visible' },
      onClick: function () { go(state.index - 1); }
    }, '上一步');

    var skipBtn = UI.el('button', {
      type: 'button', class: 'btn btn-ghost btn-sm',
      style: { display: isLast ? 'none' : '' },
      onClick: function () { teardown(true); }
    }, '跳过引导');

    var nextBtn = UI.el('button', {
      type: 'button', class: 'btn btn-primary btn-sm',
      onClick: function () {
        if (isLast) teardown(true);
        else go(state.index + 1);
      }
    }, isLast ? '开始探索 ✓' : '下一步');

    actions.appendChild(prevBtn);
    actions.appendChild(skipBtn);
    actions.appendChild(dots);
    actions.appendChild(nextBtn);
    tip.appendChild(actions);

    // 自动把焦点交给主按钮（不触发滚动，避免与锚点滚动打架）
    try { nextBtn.focus({ preventScroll: true }); } catch (e) { nextBtn.focus(); }
  }

  function renderStep() {
    var target = resolveTarget(STEPS[state.index]);
    if (target) scrollTargetIntoView(target);
    renderTipContent();
    layout();
  }

  function go(i) {
    state.index = Math.max(0, Math.min(STEPS.length - 1, i));
    renderStep();
  }

  /* ---------------- 全局事件 ---------------- */
  function onKeyDown(e) {
    if (!state.active) return;
    if (e.key === 'Escape') { e.preventDefault(); teardown(true); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); go(state.index + 1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); go(state.index - 1); }
  }
  function onReposition() { if (state.begun) layout(); }

  function bindGlobal() {
    document.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('resize', onReposition);
    window.addEventListener('scroll', onReposition, true);
  }
  function unbindGlobal() {
    document.removeEventListener('keydown', onKeyDown, true);
    window.removeEventListener('resize', onReposition);
    window.removeEventListener('scroll', onReposition, true);
  }

  /* ---------------- 生命周期 ---------------- */
  function begin() {
    state.beginTimer = 0;
    if (!state.active || state.begun) return;
    if (!isLabRoute()) { // 路由尚未到位：交给 route:after 再次调度
      scheduleBegin(120);
      return;
    }
    state.index = 0;
    buildDom();
    bindGlobal();
    state.begun = true;
    renderStep();
    // 两帧后再次定位，确保 NetworkView 画布与字体布局已稳定
    requestAnimationFrame(function () {
      requestAnimationFrame(function () { if (state.active && state.begun) layout(); });
    });
  }

  function scheduleBegin(delay) {
    if (state.beginTimer) clearTimeout(state.beginTimer);
    state.beginTimer = setTimeout(function () { begin(); }, delay || 200);
  }

  function scheduleAuto(delay) {
    if (state.active || seen() || SHELL) return;
    if (state.autoTimer) clearTimeout(state.autoTimer);
    state.autoTimer = setTimeout(function () {
      state.autoTimer = 0;
      if (state.active || seen() || SHELL) return;
      if (!isLabRoute()) return;
      state.active = true;
      state.manual = false;
      scheduleBegin(260);
    }, delay || 420);
  }

  function teardown(writeSeen) {
    clearTimers();
    unbindGlobal();
    if (state.overlay && state.overlay.parentNode) state.overlay.parentNode.removeChild(state.overlay);
    state.overlay = null;
    state.spot = null;
    state.tip = null;
    state.begun = false;
    state.active = false;
    state.manual = false;
    state.index = 0;
    if (writeSeen) markSeen();
  }

  function start() {
    if (SHELL) return;                 // 无头遍历绝不启动引导
    if (state.active) return;
    clearSeen();
    state.active = true;
    state.manual = true;
    state.index = 0;
    if (isLabRoute()) {
      scheduleBegin(80);
    } else if (HP.Router) {
      HP.Router.go('#/lab');           // route:after 中识别 manual + lab 后 begin
      // 兜底：某些环境 hash 已相同或事件时序异常
      scheduleBegin(700);
    } else {
      scheduleBegin(80);
    }
  }

  function reset() {
    teardown(false);
    clearSeen();
  }

  /* ---------------- 路由监听：首次进实验室自启；手动 start 等待跳页；中途离开收尾 ---------------- */
  if (HP.bus && typeof HP.bus.on === 'function') {
    HP.bus.on('route:after', function (ctx) {
      if (SHELL) return;
      var path = ctx && ctx.path ? ctx.path : '';
      if (state.active) {
        if (state.begun && path !== '/lab') {
          teardown(true);              // 用户通过导航主动离开：视为已看过
        } else if (!state.begun && state.manual && path === '/lab') {
          scheduleBegin(220);
        }
        return;
      }
      if (!seen() && path === '/lab') scheduleAuto(480);
    });
  }

  HP.Onboarding = {
    start: start,
    reset: reset,
    seen: seen,
    // 供自动化测试 / 调试使用
    _state: state,
    _steps: STEPS
  };
})();
