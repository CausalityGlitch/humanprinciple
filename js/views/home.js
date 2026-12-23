/* ============================================================
 * views/home.js —— 首页（含 30 秒自动演示）与关于页（T12，FR-10）
 *
 * 经典脚本，同时挂载：
 *   HP.Views.home   首页：命题 Hero + 自治迷你网络演示 + 六模块入口
 *                   + 同起点不同人生预览（固定种子同步实算）+ 信任条
 *   HP.Views.about  关于：理念 / 四类边界声明 / 网络与档案公式 /
 *                   重新观看引导 / 清空本地数据 / 自测入口
 * ============================================================ */
(function () {
  'use strict';
  var HP = (window.HP = window.HP || {});
  HP.Views = HP.Views || {};
  var UI = HP.UI;
  var el = UI.el;

  var DIM_META = [
    ['O', '开放性', '#E96A3C'],
    ['C', '尽责性', '#4C6FFF'],
    ['E', '外向性', '#4CAF7D'],
    ['A', '宜人性', '#8B6FE8'],
    ['N', '神经质', '#D96651']
  ];

  var TONE_BG = {
    green: 'linear-gradient(145deg,#6FCF9E,#2F9E6E)',
    danger: 'linear-gradient(145deg,#F08A6B,#D9534F)',
    gold: 'linear-gradient(145deg,#F2C65D,#E0A52E)',
    indigo: 'linear-gradient(145deg,#7C93F5,#4C6FFF)',
    purple: 'linear-gradient(145deg,#AB93F0,#8B6FE8)',
    warm: 'linear-gradient(145deg,#FFA27A,#E96A3C)'
  };

  /* 首页迷你演示的温柔小故事：注视→拥抱→玩耍→表扬→探索→模仿，
     中间来一声打雷，再被拥抱与安抚覆盖。循环播放。 */
  var CHOREO = ['gaze', 'hug', 'play', 'praise', 'explore', 'imitate', 'thunder', 'hug', 'soothe', 'story', 'praise', 'play'];

  var HOW_STEPS = [
    { no: '01', title: '婴儿态开局', text: '92 个神经元之间只有近零的小随机权重，像刚出生的大脑：混沌、未分化，却蕴含全部连接的可能。' },
    { no: '02', title: '经历塑造连接', text: '每一次拥抱、表扬、雷声与批评，都沿真实的赫布学习规则更新全部 1792 条权重；重复让回路变粗，共享表征带来泛化。' },
    { no: '03', title: '性格从网络中涌现', text: '200 次经历后，大五性格、情绪底色、信念与价值观全部由当前权重与历史计算得出——系统里没有任何写死的人物结局。' }
  ];

  var MODULES = [
    {
      glyph: '脑', title: '心智实验室', href: '#/lab', tag: '核心实验室', tagClass: 'chip-indigo',
      mi: 'linear-gradient(145deg,#7C97FF,#4C6FFF)', mc: '#E4E9FF',
      desc: '点选 18 种生活刺激并施加，实时点亮 92 个神经元，观察 18 路情绪与行为输出，以及 1792 条连接如何被经历改写。'
    },
    {
      glyph: '典', title: '经典实验课', href: '#/experiments', tag: '2 个经典实验', tagClass: 'chip-green',
      mi: 'linear-gradient(145deg,#6FCF9B,#2F9E6E)', mc: '#DFF3E8',
      desc: '巴甫洛夫的铃声、怕打雷的小兔子：分步走完习得—消退—自然恢复，以及情绪的泛化与安抚，曲线全部由引擎实算。'
    },
    {
      glyph: '育', title: '养育场景', href: '#/growth?tab=scenarios', tag: '8 个抉择', tagClass: 'chip-warm',
      mi: 'linear-gradient(145deg,#FFB27D,#E96A3C)', mc: '#FFE7D6',
      desc: '八个分龄养育场景，从夜啼、怕雷到分享玩具与考试失利；你的每个选择都会立刻在网络里留下可测量的改变，可重来、可对比。'
    },
    {
      glyph: '谱', title: '成长剧本', href: '#/growth?tab=scripts', tag: '6 种人生', tagClass: 'chip-purple',
      mi: 'linear-gradient(145deg,#AB93F0,#8B6FE8)', mc: '#ECE5FD',
      desc: '同一颗婴儿网络，用六种养育配比各跑完 200 次经历：安全、焦虑、忽视、严厉、探索、混乱，看性格与信念如何涌现。'
    },
    {
      glyph: '图', title: '知识地图', href: '#/map', tag: '67 个节点', tagClass: 'chip-gold',
      mi: 'linear-gradient(145deg,#F2C65D,#E0A52E)', mc: '#FBF0CF',
      desc: '一张可探索的「人的原理星图」：身体、心智、人工智能与把它们连起来的共享原理；每个概念都能跳回模拟器亲手验证。'
    },
    {
      glyph: '模', title: '人脑 × 大模型', href: '#/human-llm', tag: '13 行对照', tagClass: 'chip-outline',
      mi: 'linear-gradient(145deg,#8FA2F7,#5B6B8C)', mc: '#E6E9F5',
      desc: '神经元与参数、突触与权重、赫布学习与梯度下降、奖励与 RLHF：逐条看清哪里神似，哪里根本不同，并守住科学边界。'
    }
  ];

  var TRUST_ITEMS = [
    '数据只存本机浏览器，可导出 / 清空',
    '零外部请求、零依赖，双击 index.html 即用',
    '固定种子 + 确定性引擎，结果可复现',
    '科普模型而非医学诊断，倾向一生可塑'
  ];

  function sectionHead(title, sub) {
    return el('div', { class: 'section-head' }, [
      el('h2', null, title),
      sub ? el('p', null, sub) : null
    ]);
  }

  /* ============================================================
   * HomeView
   * ============================================================ */
  var HomeView = {
    mount: function (section) {
      var self = this;
      this.alive = true;
      this.timers = [];
      this.demoTimer = 0;
      this.kickTimer = 0;
      this.demoNv = null;
      this.demoSim = null;
      this.beat = 0;
      this.dimFills = {};
      this.dimVals = {};
      this.demoStageEl = null;
      this.demoStatusEl = null;
      this.demoTrialEl = null;

      section.appendChild(this.renderHero());
      section.appendChild(this.renderHow());
      section.appendChild(this.renderModules());
      section.appendChild(this.renderPreview());
      section.appendChild(this.renderTrust());

      this._onVisibility = function () {
        if (!self.alive) return;
        if (document.hidden) self.stopBeat();
        else self.startBeat();
      };
      document.addEventListener('visibilitychange', this._onVisibility);

      // 等首帧布局完成再挂 Canvas；unmount 会清掉这个定时器
      this.timers.push(setTimeout(function () { if (self.alive) self.startDemo(); }, 160));
    },

    unmount: function () {
      this.alive = false;
      this.stopBeat();
      if (this.kickTimer) { clearTimeout(this.kickTimer); this.kickTimer = 0; }
      (this.timers || []).forEach(function (id) { clearTimeout(id); });
      this.timers = [];
      if (this._onVisibility) document.removeEventListener('visibilitychange', this._onVisibility);
      if (this.demoNv) { try { this.demoNv.destroy(); } catch (e) { /* 已卸载 */ } this.demoNv = null; }
      this.demoSim = null;
    },

    later: function (fn, ms) {
      var id = setTimeout(fn, ms);
      this.timers.push(id);
      return id;
    },

    /* ---------------- Hero + 迷你演示 ---------------- */
    renderHero: function () {
      var self = this;

      this.demoStatusEl = el('span', { class: 'home-demo-status' }, '● 婴儿态网络已就绪，第一次经历即将发生…');
      this.demoTrialEl = el('span', { class: 'tnum tiny muted' }, '0 次经历');
      var replayBtn = el('button', {
        type: 'button', class: 'btn btn-soft btn-sm',
        'aria-label': '重新播放首页网络演示',
        onClick: function () { self.replayDemo(); }
      }, '↻ 重播');

      this.demoStageEl = el('div', {
        class: 'net-stage', role: 'img',
        'aria-label': '首页自动迷你演示：经历刺激如何实时改变神经网络连接'
      });

      var dimsRow = el('div', { class: 'hero-dims', 'aria-label': '演示网络的五项性格倾向实时微动（科普级操作化分数）' });
      DIM_META.forEach(function (d) {
        var fill = el('div', { class: 'hdim-fill', style: { background: d[2], height: '50%' } });
        var val = el('span', { class: 'hdim-val tnum' }, '—');
        var col = el('div', { class: 'hdim' }, [
          el('span', { class: 'hdim-name' }, d[1]),
          el('div', { class: 'hdim-track' }, [fill]),
          val
        ]);
        dimsRow.appendChild(col);
        self.dimFills[d[0]] = fill;
        self.dimVals[d[0]] = val;
      });

      var stage = el('div', { class: 'hero-stage' }, [
        this.demoStageEl,
        el('div', { class: 'hero-stage-caption' }, [
          this.demoStatusEl,
          el('span', { class: 'row row-tight', style: { gap: '10px', alignItems: 'center' } }, [this.demoTrialEl, replayBtn])
        ]),
        dimsRow
      ]);

      var left = el('div', null, [
        el('div', { class: 'hero-badge' }, '《人的原理》 · 一个会长大的心智网络'),
        el('h1', { class: 'hero-title' }, [
          '人不是出厂定型的机器，',
          el('br'),
          '而是被',
          el('span', { class: 'text-gradient' }, '一次次经历连接出来'),
          '的网络'
        ]),
        el('p', { class: 'hero-sub' }, '在这个可以亲手养大的迷你大脑里，92 个神经元与 1792 条连接会真实地学习：重复的刺激让回路变粗，温柔的经验扩散成信任，严厉的回应雕刻出警觉。从一次拥抱开始，看见性格如何涌现。'),
        el('div', { class: 'hero-cta' }, [
          el('a', { class: 'btn btn-warm btn-lg', href: '#/lab' }, '开始养育一个心智网络 →'),
          el('a', { class: 'btn btn-ghost btn-lg', href: '#/experiments/pavlov' }, '先看巴甫洛夫的铃声')
        ]),
        el('div', { class: 'hero-meta' }, [
          el('span', { class: 'meta-item' }, [el('span', { class: 'dot dot-green', 'aria-hidden': 'true' }), '92 神经元 · 1792 权重']),
          el('span', { class: 'meta-item' }, [el('span', { class: 'dot dot-indigo', 'aria-hidden': 'true' }), '18 种生活刺激']),
          el('span', { class: 'meta-item' }, [el('span', { class: 'dot dot-warm', 'aria-hidden': 'true' }), '6 成长剧本 · 8 养育场景'])
        ])
      ]);

      return el('div', { class: 'hero' }, [
        el('div', { class: 'hero-grid' }, [left, stage])
      ]);
    },

    startDemo: function () {
      if (!this.alive || !this.demoStageEl) return;
      var self = this;
      var reduced = HP.Prefs && HP.Prefs.isReducedMotion && HP.Prefs.isReducedMotion();

      var sim = new HP.Simulator({ seed: 20260808, source: 'home-demo' });
      this.demoSim = sim;
      this.demoNv = new HP.NetworkView(this.demoStageEl, { network: sim.net });
      this.beat = 0;
      this.updateDemoReadout('idle');
      this.updateDims();

      if (reduced) {
        // 减弱动效偏好：不启动循环定时器，改为预演一轮，让静态画面也有可见的成长结果
        CHOREO.forEach(function (id) { sim.applyExperience({ stimIds: [id], intensity: 1, source: 'home-demo' }); });
        this.beat = CHOREO.length;
        this.updateDemoReadout('beat', CHOREO[CHOREO.length - 1]);
        this.updateDims();
        try { this.demoNv.invalidate(); } catch (e) { /* ignore */ }
        return;
      }

      this.kickTimer = setTimeout(function () {
        self.kickTimer = 0;
        if (self.alive) self.runBeat();
      }, 520);
      this.startBeat();
    },

    startBeat: function () {
      var self = this;
      if (this.demoTimer) return;
      if (HP.Prefs && HP.Prefs.isReducedMotion && HP.Prefs.isReducedMotion()) return;
      this.demoTimer = setInterval(function () { self.runBeat(); }, 1500);
    },

    stopBeat: function () {
      if (this.demoTimer) { clearInterval(this.demoTimer); this.demoTimer = 0; }
    },

    runBeat: function () {
      if (!this.alive || !this.demoSim) return;
      var id = CHOREO[this.beat % CHOREO.length];
      this.demoSim.applyExperience({ stimIds: [id], intensity: 1.0, source: 'home-demo' });
      this.beat += 1;
      this.updateDemoReadout('beat', id);
      if (this.beat % 3 === 0) this.updateDims();
    },

    replayDemo: function () {
      if (!this.alive) return;
      this.stopBeat();
      if (this.kickTimer) { clearTimeout(this.kickTimer); this.kickTimer = 0; }
      if (this.demoNv) { try { this.demoNv.destroy(); } catch (e) { /* ignore */ } this.demoNv = null; }
      if (this.demoStageEl) UI.clear(this.demoStageEl);
      this.startDemo();
      var hero = document.querySelector('.hero');
      if (hero) { try { hero.scrollIntoView({ block: 'start', behavior: HP.Prefs.isReducedMotion() ? 'auto' : 'smooth' }); } catch (e) { /* ignore */ } }
    },

    topOutput: function (sim) {
      var N = HP.Data.neuro;
      var byId = {};
      N.outputs.forEach(function (o) { byId[o.id] = o; });
      var sm = sim.net.sm && sim.net.sm.o;
      var bestJ = 0;
      var bestV = -1;
      for (var j = 0; j < N.OUTPUT_IDS.length; j++) {
        var v = sm ? sm[j] : 0;
        if (v > bestV) { bestV = v; bestJ = j; }
      }
      var id = N.OUTPUT_IDS[bestJ];
      var meta = byId[id] || { name: id, glyph: '●' };
      return { name: meta.name, glyph: meta.glyph, value: bestV };
    },

    updateDemoReadout: function (phase, stimId) {
      if (!this.demoStatusEl || !this.demoSim) return;
      if (phase === 'idle' || !stimId) {
        this.demoStatusEl.textContent = '婴儿态：1792 条连接都很微弱，等待第一次经历…';
      } else {
        var card = HP.Data.neuro.stimulusById[stimId];
        var name = card ? card.name : stimId;
        var glyph = card ? card.glyph : '●';
        var top = this.topOutput(this.demoSim);
        this.demoStatusEl.textContent = '正在经历 ' + glyph + ' ' + name + ' → 最强反应 ' + top.name + ' ' + Math.round(top.value * 100) + '%';
      }
      if (this.demoTrialEl) this.demoTrialEl.textContent = this.demoSim.net.trial + ' 次经历';
    },

    updateDims: function () {
      if (!this.demoSim) return;
      var q;
      try { q = HP.Profile.quickProfile(this.demoSim.net, this.demoSim.history); } catch (e) { return; }
      var bf = (q && q.bigFive) || {};
      var self = this;
      DIM_META.forEach(function (d) {
        var k = d[0];
        var v = bf[k] == null ? 50 : Math.max(2, Math.min(98, Math.round(bf[k])));
        if (self.dimFills[k]) self.dimFills[k].style.height = v + '%';
        if (self.dimVals[k]) self.dimVals[k].textContent = String(v);
      });
    },

    /* ---------------- 30 秒看懂 ---------------- */
    renderHow: function () {
      var self = this;
      var strip = el('div', { class: 'how-strip' });
      HOW_STEPS.forEach(function (s) {
        strip.appendChild(el('div', { class: 'card panel-pad how-card' }, [
          el('span', { class: 'how-num' }, s.no),
          el('h3', null, s.title),
          el('p', null, s.text)
        ]));
      });
      var row = el('div', { class: 'row mt16', style: { justifyContent: 'center', gap: '10px', flexWrap: 'wrap' } }, [
        el('button', {
          type: 'button', class: 'btn btn-warm',
          onClick: function () { self.replayDemo(); }
        }, '▶ 重播首页迷你演示'),
        el('a', { class: 'btn btn-primary', href: '#/lab' }, '去实验室亲手试 →')
      ]);
      return el('div', { class: 'home-block' }, [
        sectionHead('30 秒看懂：一个心智怎样「长大」', '上方小画布播放的是和实验室完全相同的真实引擎；这三步就是它正在演示的事。'),
        strip,
        row
      ]);
    },

    /* ---------------- 六模块 ---------------- */
    renderModules: function () {
      var grid = el('div', { class: 'module-grid' });
      MODULES.forEach(function (m) {
        var icon = el('div', { class: 'module-icon', 'aria-hidden': 'true' }, m.glyph);
        icon.style.setProperty('--mi', m.mi);
        var tag = el('span', { class: 'chip ' + m.tagClass }, m.tag);
        var card = el('a', {
          class: 'module-card', href: m.href,
          'aria-label': '进入模块：' + m.title
        }, [
          el('div', { class: 'row row-tight', style: { justifyContent: 'space-between', gap: '8px' } }, [icon, tag]),
          el('h3', null, m.title),
          el('p', null, m.desc),
          el('span', { class: 'module-go' }, '进入房间 →')
        ]);
        card.style.setProperty('--mc', m.mc);
        grid.appendChild(card);
      });
      return el('div', { class: 'home-block' }, [
        sectionHead('六个房间，走完「原理 → 实验 → 人生 → 知识」', '没有跳转外部网站，也没有预设结局：每个结论都能在同一个引擎里复验。'),
        grid
      ]);
    },

    /* ---------------- 同起点不同人生（同步实算，固定种子） ---------------- */
    buildLifeCard: function (sid) {
      var script = HP.Data.learn.scripts[sid];
      var sim = new HP.Simulator({ seed: 20261221, source: 'home-preview' });
      var result = sim.runScript(sid);
      var p = result.profile;

      var badge = el('div', { class: 'life-glyph', 'aria-hidden': 'true' }, script.glyph);
      badge.style.background = TONE_BG[script.tone] || TONE_BG.warm;

      var bars = el('div', { class: 'mini-bars', role: 'img', 'aria-label': script.name + '的大五性格分数' });
      DIM_META.forEach(function (d) {
        var v = Math.max(2, Math.min(98, Math.round(p.dimensions[d[0]])));
        bars.appendChild(el('div', { class: 'mini-bar' }, [
          el('span', null, d[1]),
          el('div', { class: 'track' }, [
            el('div', { class: 'fill', style: { width: v + '%', background: d[2] } })
          ]),
          el('span', { class: 'tnum' }, String(v))
        ]));
      });

      var topEmo = p.emotions && p.emotions[0];
      var topAct = p.topActions && p.topActions[0];

      return el('div', { class: 'life-card' }, [
        el('h4', null, [
          badge,
          el('span', null, script.name),
          el('span', { class: 'chip chip-outline', style: { marginLeft: 'auto' } }, script.trials + ' 次经历')
        ]),
        el('p', { class: 'small muted', style: { lineHeight: 1.8, margin: '0 0 10px' } }, script.tagline),
        bars,
        el('div', { class: 'life-traits' }, [
          el('span', { class: 'chip chip-warm' }, '情绪底色 · ' + (topEmo ? topEmo.glyph + ' ' + topEmo.name : '—')),
          el('span', { class: 'chip chip-indigo' }, '最常行动 · ' + (topAct ? topAct.name : '—'))
        ]),
        el('a', { class: 'btn btn-soft btn-sm btn-block', href: '#/growth?tab=scripts' }, '去成长剧本看完整档案 →')
      ]);
    },

    renderPreview: function () {
      var strip = el('div', { class: 'preview-strip' }, [
        this.buildLifeCard('secure'),
        el('div', { class: 'preview-vs' }, [
          el('span', { style: { fontSize: '20px', fontWeight: '900', color: 'var(--ink)' } }, 'VS'),
          el('span', { class: 'tiny', style: { fontWeight: 800 } }, '同一颗种子'),
          el('span', { class: 'tiny tnum muted' }, 'seed 20261221')
        ]),
        this.buildLifeCard('harsh')
      ]);
      return el('div', { class: 'home-block' }, [
        sectionHead('同一个起点，真的会长出不同的人', '两颗结构完全相同的婴儿网络、同一颗固定种子，只更换 200 次经历的配比与奖惩；下面的分数由引擎在页面加载时实时计算，不是写死的宣传图。'),
        strip,
        el('p', { class: 'tiny muted', style: { textAlign: 'center', margin: '14px 0 0', lineHeight: 1.8 } }, '这些是科普级操作化定义的倾向分数，不是心理测量，更不是命运判决——到「成长剧本」可以运行全部 6 种人生、生成完整档案并互相对照。')
      ]);
    },

    /* ---------------- 信任条 ---------------- */
    renderTrust: function () {
      var strip = el('div', { class: 'trust-strip' });
      TRUST_ITEMS.forEach(function (t) {
        strip.appendChild(el('span', { class: 'trust-item' }, [
          el('span', { class: 'trust-check', 'aria-hidden': 'true' }, '✓'),
          t
        ]));
      });
      return el('div', { class: 'home-block', style: { marginBottom: '10px' } }, [strip]);
    }
  };

  /* ============================================================
   * AboutView —— 关于 / 科学口径 / 公式 / 数据
   * ============================================================ */
  var DECLARATIONS = [
    {
      glyph: '科', title: '这是科普模型，不是医学或心理诊断',
      text: '本站是面向 8 岁以上儿童与普通成人的互动科普作品。所有「性格档案」「信念置信度」「价值观分数」都是透明的科普级操作化定义，不是心理测量量表、临床评估或医学诊断。如果遇到真实的情绪、发育、亲子或心理困扰，请联系专业医生、学校心理老师或持证心理咨询师。'
    },
    {
      glyph: '模', title: '这是简化模拟，不是真实人脑，也不是大模型本身',
      text: '92 个神经元与 1792 条权重是为教学演示大幅简化的人工神经网络，远少于真实人脑约 860 亿神经元与百万亿级突触连接；「人脑 × 大模型」对照只讨论共享的学习原理。本站不含真实大模型，不声称复现了意识、主观情绪或真实的人类记忆。'
    },
    {
      glyph: '长', title: '倾向可以改变：经历可塑，新连接一生都能继续生长',
      text: '档案描述的是「当前这段经历塑造出的连接倾向」，不是终身判决。新的回应与新的经历会继续改写权重——模型用「赫布增强 + 用进废退衰减 + 稳态约束」表达终身可塑性：任何年龄开始新的、安全的正向经验都不晚，已形成的强回路也需要时间与持续的新经验才能慢慢改变。'
    },
    {
      glyph: '私', title: '数据仅保存在本机浏览器，不上传、不追踪',
      text: '所有成长档案只写入你自己浏览器的 localStorage（主档键 hp-mind-v1）；讲解深度与动效偏好使用 hp-prefs-v1，新手引导记录使用 hp-onboard-v1。本站零外部请求、无统计脚本、无广告与账号体系。你可以导出 JSON 备份、在不同浏览器间迁移，也可以随时清空全部本地数据。'
    }
  ];

  var NETWORK_FORMULAS = [
    {
      title: '前向传播（隐藏层 tanh，输出层 sigmoid）',
      expr: 'h1 = tanh(W1·x + b1)\nh2 = tanh(W2·h1 + b2)\no  = σ(W3·h2 + b3)',
      note: '18 维刺激向量 x 依次通过 28、28 个隐藏神经元，输出 9 种情绪 + 9 种行为的强度；视图里看到的激活还经过时间平滑。'
    },
    {
      title: '结果误差与输出层 delta 修正（桑代克效果律）',
      expr: 'e = target − o\nΔW3[j,k] = ηout · e[j] · h2[k]',
      note: 'target 由刺激卡上的「自然反应」经统一基线编码得到；做得越准误差越小，学习会自限，避免权重无限饱和。'
    },
    {
      title: '三因子奖赏调制赫布学习（隐藏层 + 固定反馈对齐）',
      expr: 'sal = |reward|\nΔW2[k,i] = ηH2 · δ2[k] · h1[i] + ηHeb · sal · h1[i] · h2[k]\nΔW1[k,i] = ηH1 · δ1[k] · x[i]  + ηHeb · sal · x[i]  · h1[k]',
      note: '赫布项回答「哪些神经元总是一起被点亮」，显著性只取奖励的绝对值；奖惩方向由误差通道 δ（经固定随机矩阵反馈对齐）携带。这样负向经历也会形成真实的恐惧/批评回路，而不会把共享表征「反赫布式」压垮。'
    },
    {
      title: '用进废退、权重裁剪与稳态约束',
      expr: 'w ← clip(w · (1 − decay), −wMax, wMax)\n若行范数 ‖Wrow‖₂ > cap，则整行等比缩放到 cap\n有效通路  Weff = W3 · W2 · W1   （18×18，行=输出，列=刺激）',
      note: '不常被激活的连接缓慢衰减，过强的连接被裁剪与软范数约束，保证网络长期可训练；实验室「最强通路」与成长档案的通路解读都来自 Weff。'
    }
  ];

  function proseCard(children) {
    return el('section', { class: 'card' }, children);
  }

  var AboutView = {
    mount: function (section) {
      var root = el('div', { class: 'prose' });

      /* 顶部命题 */
      root.appendChild(proseCard([
        el('div', { class: 'hero-badge', style: { marginBottom: '12px' } }, '关于《人的原理：一个会长大的心智网络》'),
        el('h1', { class: 'page-title', style: { marginBottom: '12px' } }, '把「人是如何被经历塑造的」做成一个可以亲手玩的模型'),
        el('p', null, '这是一件零依赖的纯静态互动科普作品：一个 92 神经元、1792 条权重的简化神经网络从「婴儿态」出发，在你施加的每一次拥抱、表扬、雷声与批评中真实学习。我们希望孩子能直观看到「重复的经历如何变成连接、连接如何变成反应倾向」，也希望成人能借此理解条件反射、依恋、强化、泛化、人格涌现与人工智能权重学习背后共享的原理。'),
        el('p', null, '它不是课程标准里的标准答案，而是一座可以来回走动的「原理沙盘」：所有结论都由同一套确定性引擎计算，欢迎你改种子、做重复实验、用自测页复验每一个数值。')
      ]));

      /* 四类必备声明（含关键短语，供科学口径核查） */
      var declCard = proseCard([]);
      declCard.appendChild(el('h2', null, [el('span', { class: 'about-h2-glyph', 'aria-hidden': 'true' }, '界'), '四条最重要的边界声明']));
      declCard.appendChild(el('div', { class: 'row', style: { gap: '8px', flexWrap: 'wrap', margin: '4px 0 16px' } }, [
        el('span', { class: 'chip chip-warm' }, '科普模型 · 非医学心理诊断'),
        el('span', { class: 'chip chip-indigo' }, '简化模拟 · 不是真实人脑或大模型'),
        el('span', { class: 'chip chip-green' }, '经历可塑 · 新连接一生可生长'),
        el('span', { class: 'chip chip-gold' }, '数据仅本地 · 零外部请求')
      ]));
      DECLARATIONS.forEach(function (d) {
        declCard.appendChild(el('div', { class: 'boundary-banner', style: { marginBottom: '12px' } }, [
          el('div', { class: 'bb-glyph', 'aria-hidden': 'true' }, d.glyph),
          el('div', null, [
            el('strong', { style: { display: 'block', marginBottom: '4px', color: '#5C4413', fontSize: '14.5px' } }, d.title),
            el('span', { style: { fontSize: '13.5px' } }, d.text)
          ])
        ]));
      });
      root.appendChild(declCard);

      /* 网络公式 */
      var netCard = proseCard([]);
      netCard.appendChild(el('h2', null, [el('span', { class: 'about-h2-glyph', 'aria-hidden': 'true' }, '网'), '神经网络是怎么学习的（透明公式）']));
      netCard.appendChild(el('p', null, '引擎严格按下面的规则运行，没有任何为了「剧情效果」硬编码的输出。完整实现见 js/core/network.js，标定常量见 HP.NET_TUNING。'));
      NETWORK_FORMULAS.forEach(function (f) {
        netCard.appendChild(el('h3', null, f.title));
        netCard.appendChild(el('div', { class: 'formula-box' }, f.expr));
        netCard.appendChild(el('p', { class: 'small muted' }, f.note));
      });
      root.appendChild(netCard);

      /* 档案公式 */
      var profileCard = proseCard([]);
      profileCard.appendChild(el('h2', null, [el('span', { class: 'about-h2-glyph', 'aria-hidden': 'true' }, '档'), '性格 / 信念 / 价值观档案是怎么算出来的']));
      profileCard.appendChild(el('p', null, '档案只读取当前网络权重、最近经历输出与全部历史统计，不读取任何剧本里预先写好的性格字段。以下 11 条公式与 HP.Profile.formulas 完全一致：'));
      (HP.Profile.formulas || []).forEach(function (f) {
        profileCard.appendChild(el('h3', null, f.group + ' · ' + f.title));
        profileCard.appendChild(el('div', { class: 'formula-box' }, f.expr));
        profileCard.appendChild(el('p', { class: 'small muted' }, f.note));
      });
      root.appendChild(profileCard);

      /* 数据与操作 */
      var dataCard = proseCard([]);
      var importInput = el('input', {
        type: 'file', accept: '.json,application/json', hidden: true, 'aria-label': '选择要导入的档案 JSON 文件',
        onChange: function () {
          var file = importInput.files && importInput.files[0];
          importInput.value = '';
          if (!file) return;
          var reader = new FileReader();
          reader.onload = function () {
            var res = HP.Storage.importJSON(reader.result);
            if (res.ok) HP.UI.toast(res.kind === 'backup' ? '已导入备份：' + res.slots + ' 个档案槽' : '已导入档案：' + (res.slot.name || res.slot.id), 'success');
            else HP.UI.toast('导入失败：' + res.error, 'error');
          };
          reader.onerror = function () { HP.UI.toast('读取文件失败', 'error'); };
          reader.readAsText(file);
        }
      });
      dataCard.appendChild(el('h2', null, [el('span', { class: 'about-h2-glyph', 'aria-hidden': 'true' }, '私'), '本地数据、隐私与复验']));
      dataCard.appendChild(el('p', null, '本网站没有后端、没有统计与遥测、不加载任何外部字体、图片或脚本（页面图标为本地 SVG）。你在实验室与成长剧本中产生的档案，仅保存在当前浏览器的 localStorage 中；清除浏览器站点数据或点击下方按钮即可彻底删除。'));
      dataCard.appendChild(el('div', { class: 'row', style: { gap: '10px', flexWrap: 'wrap', margin: '16px 0 8px' } }, [
        el('button', {
          type: 'button', class: 'btn btn-warm',
          onClick: function () {
            if (HP.Onboarding) { HP.Onboarding.reset(); HP.Onboarding.start(); }
            else { HP.UI.toast('引导模块未就绪，请直接进入实验室', 'error'); }
          }
        }, '↻ 重新观看新手引导'),
        el('a', { class: 'btn btn-ghost', href: 'tests/selftest.html', target: '_blank', rel: 'noopener' }, '打开引擎自测页（1783 项断言）'),
        el('button', {
          type: 'button', class: 'btn btn-soft',
          onClick: function () {
            HP.UI.downloadText('人的原理-全部备份-' + new Date().toISOString().slice(0, 10) + '.json', HP.Storage.exportJSON(), 'application/json');
            HP.UI.toast('已导出全部档案备份', 'success');
          }
        }, '导出全部档案 JSON'),
        el('button', {
          type: 'button', class: 'btn btn-soft',
          onClick: function () { importInput.click(); }
        }, '导入档案 JSON'),
        importInput,
        el('button', {
          type: 'button', class: 'btn btn-danger-ghost',
          onClick: function () {
            HP.UI.confirm(
              '将删除本机全部成长档案（hp-mind-v1）、讲解与动效偏好（hp-prefs-v1）以及新手引导记录（hp-onboard-v1），且无法恢复。确定全部清空吗？',
              { title: '清空全部本地数据', okText: '全部清空', cancelText: '再保留一下', danger: true }
            ).then(function (ok) {
              if (!ok) return;
              try { HP.Storage.resetAll(); } catch (e) { /* ignore */ }
              try { window.localStorage.removeItem('hp-prefs-v1'); } catch (e) { /* ignore */ }
              try { window.localStorage.removeItem('hp-onboard-v1'); } catch (e) { /* ignore */ }
              HP.UI.toast('全部本地数据已清空，即将刷新页面…', 'success');
              setTimeout(function () { try { window.location.reload(); } catch (e) { /* ignore */ } }, 900);
            });
          }
        }, '清空全部本地数据')
      ]));
      dataCard.appendChild(el('p', { class: 'tiny muted', style: { marginTop: '14px', lineHeight: 1.9 } }, [
        '《人的原理：一个会长大的心智网络》 v1.0.0 · 零依赖纯静态站点（经典脚本，支持 file:// 双击直开）。',
        el('br'),
        '科学口径：模型中的脑科学与心理学表述均为教学级科普比喻；实验数值由确定性引擎产生，可在 tests/selftest.html 与 tests/bench-growth.html 复验。'
      ]));
      root.appendChild(dataCard);

      section.appendChild(root);
    },
    unmount: function () { /* 关于页无定时器 / 长连接 */ }
  };

  HP.Views.home = HomeView;
  HP.Views.about = AboutView;
})();
