/* ============================================================
 * app.js —— 装配启动：路由表 / 占位视图 / 全局错误 / 无头遍历自检
 * 真实视图模块（HP.Views.*）在本文件之前加载后会自动替换占位。
 * ============================================================ */
(function () {
  'use strict';
  const HP = (window.HP = window.HP || {});
  HP.Views = HP.Views || {};

  /* ---------- 全局错误收集（供 shellcheck 与线上轻提示） ---------- */
  window.__hpErrors = [];
  const SHELL = location.hash.indexOf('__shellcheck') >= 0;
  window.addEventListener('error', function (e) {
    const msg = (e && (e.message || (e.error && e.error.message))) || 'resource/script error';
    window.__hpErrors.push(String(msg));
    if (!SHELL && HP.UI) { try { HP.UI.toast('页面有个小错误，已记录到控制台', 'error'); } catch (_) {} }
  }, true);
  window.addEventListener('unhandledrejection', function (e) {
    const msg = e && e.reason && (e.reason.message || e.reason);
    window.__hpErrors.push('Promise: ' + String(msg));
    console.error('[unhandledrejection]', e.reason);
  });

  /* ---------- 占位视图元数据（T1 骨架遍历用，后续被真实视图替换） ---------- */
  const PLACEHOLDERS = {
    home: {
      glyph: '首', tint: 'linear-gradient(145deg,#FFB27D,#E96A3C)',
      title: '一个会长大的心智网络',
      desc: '这里马上会出现：婴儿态神经网络的无人值守迷你演示、六大学习模块入口，以及“同一个起点，不同人生”的成长对照。',
      tags: ['首页迷你网络', '六大模块', '成长预览'], cta: { text: '先进实验室看看', hash: '#/lab' }
    },
    lab: {
      glyph: '脑', tint: 'linear-gradient(145deg,#7C97FF,#4C6FFF)',
      title: '心智实验室',
      desc: '对 92 个神经元、1792 条连接施加 18 种生活刺激，实时观察情绪、行为与神经回路如何被一次次经历塑造。',
      tags: ['刺激台', '实时网络', '18 路输出仪表', '神经元检查器', '最强回路'], cta: { text: '立即进入', hash: '#/lab' }
    },
    experiments: {
      glyph: '典', tint: 'linear-gradient(145deg,#6FCF9B,#4CAF7D)',
      title: '经典实验课',
      desc: '温柔复刻心理学史上的经典实验：巴甫洛夫的铃声与食物、情绪的泛化与分化，一步步看见“习得—消退—恢复”的曲线。',
      tags: ['经典条件反射', '情绪泛化', '习得/消退/恢复曲线'], cta: { text: '开始第一课', hash: '#/experiments/pavlov' }
    },
    growth: {
      glyph: '育', tint: 'linear-gradient(145deg,#A992F2,#8B6FE8)',
      title: '成长剧本 · 养育场景',
      desc: '八个分龄养育抉择、六种确定性成长策略。同一个婴儿网络，在不同的回应方式下，会长成怎样不同的性格？',
      tags: ['8 个养育场景', '6 种成长剧本', '性格/信念/价值观档案', '多档案对照'], cta: { text: '去成长剧本', hash: '#/growth?tab=scripts' }
    },
    map: {
      glyph: '图', tint: 'linear-gradient(145deg,#FFCE6B,#F5B544)',
      title: '人的原理知识地图',
      desc: '一张可探索的“人的原理星图”：身体、心智、人工智能与把它们连起来的共享原理。每个知识点都能跳回模拟器亲手验证。',
      tags: ['四域 52+ 节点', '三条课程路径', '知识点 ⇄ 模拟器深链'], cta: { text: '打开知识地图', hash: '#/map' }
    },
    compare: {
      glyph: '照', tint: 'linear-gradient(145deg,#FF9D6E,#D96651)',
      title: '成长档案对照',
      desc: '选择 2–3 份人生档案，叠加性格雷达、情绪底色与价值观，比较不同经历究竟在网络里留下了什么不同的连接。',
      tags: ['雷达叠加', '差异解读', '同种子分岔'], cta: { text: '先去跑出一份档案', hash: '#/growth?tab=scripts' }
    },
    humanLlm: {
      glyph: '模', tint: 'linear-gradient(145deg,#B7A3F5,#8B6FE8)',
      title: '人脑 × 大模型',
      desc: '十二个维度并排对照：神经元与参数、突触与权重、赫布学习与梯度下降、奖励与 RLHF——哪里神似，哪里根本不同。',
      tags: ['12 行原理对照', '联动卡片', '清晰边界声明'], cta: { text: '查看对照表', hash: '#/human-llm' }
    },
    about: {
      glyph: '于', tint: 'linear-gradient(145deg,#5B6B8C,#22304A)',
      title: '关于《人的原理》',
      desc: '产品理念、科学口径与边界、神经网络公式与参数说明、本地隐私声明、重新观看新手引导，以及开发自测入口。',
      tags: ['科学口径', '公式透明', '仅本地存档', '新手引导']
    },
    notfound: {
      glyph: '？', tint: 'linear-gradient(145deg,#C9B997,#8A7A5F)',
      title: '这个房间还没建好',
      desc: '你访问的地址不存在，可能链接已经移动。回到首页继续探索吧。',
      tags: [], cta: { text: '回首页', hash: '#/home' }
    }
  };

  function placeholderView(meta) {
    return {
      mount: function (section) {
        const chips = meta.tags.map(function (t) { return '<span class="chip">' + HP.UI.esc(t) + '</span>'; }).join('');
        section.innerHTML =
          '<div class="card" style="max-width:860px;margin:26px auto;padding:clamp(30px,5vw,56px);text-align:center;">' +
          '  <div class="module-icon" style="width:76px;height:76px;border-radius:24px;font-size:38px;margin:0 auto 20px;background:' + meta.tint + '">' + meta.glyph + '</div>' +
          '  <div class="eyebrow" style="justify-content:center;">页面走丢了</div>' +
          '  <h1 class="page-title" style="margin-bottom:12px;">' + HP.UI.esc(meta.title) + '</h1>' +
          '  <p class="page-sub" style="margin:0 auto 22px;">' + HP.UI.esc(meta.desc) + '</p>' +
          '  <div class="row" style="justify-content:center;gap:8px;margin-bottom:26px;">' + chips + '</div>' +
          (meta.cta ? '<a class="btn btn-warm btn-lg" href="' + meta.cta.hash + '">' + HP.UI.esc(meta.cta.text) + ' →</a>' : '') +
          '</div>';
      }
    };
  }

  /* ---------- 路由表（名称 → 视图；真实视图优先） ---------- */
  const R = [
    ['home', '/home', 'home'],
    ['lab', '/lab', 'lab'],
    ['experiments', '/experiments', 'experiments'],
    ['experimentDetail', '/experiments/:id', 'experiments'],
    ['growth', '/growth', 'growth'],
    ['growthTab', '/growth/:tab', 'growth'],
    ['map', '/map', 'map'],
    ['mapNode', '/map/node/:id', 'map'],
    ['compare', '/compare', 'compare'],
    ['humanLlm', '/human-llm', 'humanLlm'],
    ['about', '/about', 'about']
  ];
  R.forEach(function (def) {
    const name = def[0], pattern = def[1], viewKey = def[2];
    const view = HP.Views[name] || HP.Views[viewKey] || placeholderView(PLACEHOLDERS[name] || PLACEHOLDERS.notfound);
    HP.Router.register(name, pattern, view);
  });
  HP.Router.register('notfound', '*', placeholderView(PLACEHOLDERS.notfound));

  /* ---------- 启动 ---------- */
  function boot() {
    HP.Router.start();
    document.querySelectorAll('.brand').forEach(function (b) {
      b.addEventListener('click', function () { HP.Router.go('#/home'); });
    });
    if (SHELL) runShellCheck();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  /* ============================================================
   * __shellcheck：无头遍历全部 hash 路由
   * 输出与 tests/run_selftest.py 兼容的 JSON 到 #json 并设置标题
   * ============================================================ */
  function runShellCheck() {
    const ROUTES = [
      '#/home', '#/lab', '#/experiments', '#/experiments/pavlov', '#/experiments/rabbit',
      '#/growth', '#/growth?tab=scenarios', '#/growth?tab=scripts',
      '#/growth?tab=profile', '#/growth?tab=compare',
      '#/growth?tab=scripts&play=secure',
      '#/map', '#/map/node/neuron_bio', '#/compare', '#/human-llm', '#/about',
      '#/lab?focus=neuron:out_joy', '#/map?domain=ai', '#/no-such-route'
    ];
    const MIN_CANVAS_PIXELS = 1000; // 大画布至少应有这么多非透明像素，防止“空白舞台”蒙混
    const results = [];
    const sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
    const startErrors = window.__hpErrors.length;

    // 统计 section 内所有“大画布”的真实非透明像素；小画布（迷你图）只记录不强制
    function canvasHealth(section) {
      if (!section) return { ok: true, detail: '无 section', canvases: [] };
      const list = Array.prototype.slice.call(section.querySelectorAll('canvas'));
      const reports = [];
      let ok = true;
      list.forEach(function (c) {
        const rect = c.getBoundingClientRect();
        const cssW = Math.round(rect.width), cssH = Math.round(rect.height);
        const large = cssW >= 200 && cssH >= 150;
        const rep = { cssW: cssW, cssH: cssH, w: c.width, h: c.height, large: large, pixels: null };
        if (large) {
          if (!c.width || !c.height) {
            ok = false; rep.pixels = -1; rep.error = '画布位图尺寸为 0';
          } else {
            try {
              const ctx = c.getContext('2d');
              const data = ctx.getImageData(0, 0, c.width, c.height).data;
              let n = 0;
              for (let k = 3; k < data.length; k += 4) { if (data[k] > 8) n++; }
              rep.pixels = n;
              if (n < MIN_CANVAS_PIXELS) ok = false;
            } catch (e) {
              rep.pixels = -2; rep.error = String((e && e.message) || e);
              ok = false;
            }
          }
        }
        reports.push(rep);
      });
      const detail = reports.length === 0 ? 'canvas 0'
        : 'canvas ' + reports.map(function (r) {
          if (!r.large) return r.cssW + 'x' + r.cssH + '(小,跳过)';
          return r.cssW + 'x' + r.cssH + '/px' + r.pixels + (r.error ? '!' + r.error : '');
        }).join(' , ');
      return { ok: ok, detail: detail, canvases: reports };
    }

    function errorBoundary(section) {
      if (!section || section.textContent.indexOf('这个房间打了个小喷嚏') < 0) return '';
      const box = section.querySelector('.empty-state');
      if (!box) return '检测到错误边界文案';
      const ps = box.querySelectorAll('p');
      return ps.length ? ps[0].textContent : box.textContent.slice(0, 200);
    }

    (async function () {
      for (const hash of ROUTES) {
        const errorsBefore = window.__hpErrors.length;
        location.hash = hash;

        // 轮询等待视图与大画布真正完成首绘（最多约 1s；至少采样 3 次，兜住延迟挂载的画布）
        let section = null, health = { ok: true, detail: 'canvas 0', canvases: [] }, boundary = '';
        for (let attempt = 0; attempt < 9; attempt++) {
          await sleep(attempt === 0 ? 150 : 90);
          const root = document.getElementById('view-root');
          section = root && root.querySelector('.view');
          boundary = errorBoundary(section);
          if (boundary) break;
          health = canvasHealth(section);
          if (attempt >= 2 && health.ok) break;
        }
        await sleep(60);
        const root2 = document.getElementById('view-root');
        section = root2 && root2.querySelector('.view');
        boundary = errorBoundary(section) || boundary;
        health = canvasHealth(section); // 终态再量一次，避免恰好赶上重绘中间态

        const nonEmpty = !!(section && section.innerHTML.trim().length > 40);
        const overflow = document.documentElement.scrollWidth - window.innerWidth;
        const errs = window.__hpErrors.slice(errorsBefore);
        const pass = nonEmpty && overflow <= 1 && errs.length === 0 && !boundary && health.ok;
        let msg = hash + ' | 容器非空=' + nonEmpty + ' | 横向溢出=' + overflow + 'px | 新错误=' + errs.length +
          ' | ' + health.detail;
        if (boundary) msg += ' | 错误边界: ' + boundary.slice(0, 160);
        if (errs.length) msg += ' | (' + errs.join('; ').slice(0, 180) + ')';
        results.push({ pass: pass, msg: msg, canvases: health.canvases });
      }
      await sleep(200);
      const pass = results.filter(function (r) { return r.pass; }).length;
      const total = results.length;
      const summary = {
        pass: pass, fail: total - pass, total: total,
        groups: [{ name: 'Shell 路由遍历（' + window.innerWidth + '×' + window.innerHeight + '）', ms: 0, fail: total - pass, error: null, results: results }],
        errors: window.__hpErrors.slice(startErrors),
        viewport: { w: window.innerWidth, h: window.innerHeight }
      };
      const jsonEl = document.getElementById('json');
      if (jsonEl) jsonEl.textContent = JSON.stringify(summary);
      document.title = (summary.fail === 0 ? 'SELFTEST PASS ' : 'SHELLCHECK FAIL ') + pass + '/' + total;
      const banner = document.createElement('div');
      banner.style.cssText = 'position:fixed;left:12px;bottom:12px;z-index:999;background:#22304A;color:#fff;padding:8px 14px;border-radius:10px;font:12px Consolas,monospace';
      banner.textContent = document.title;
      document.body.appendChild(banner);
    })();
  }
})();
