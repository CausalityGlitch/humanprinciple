/* ============================================================
 * views/growth.js —— 成长中心（Task 8/9/10，AC-6）
 * 四个标签：养育场景（8 个，选择→后果→可重来）、成长剧本
 * （6 个，分帧播放 + 档案）、成长档案（大五/情绪/行为/信念/
 * 价值观/曲线/故事）、多档案对照（也作为 HP.Views.compare）。
 * 经典脚本，挂载 HP.Views.growth 与 HP.Views.compare。
 * ============================================================ */
(function () {
  'use strict';
  var HP = window.HP = window.HP || {};
  HP.Views = HP.Views || {};
  var UI = HP.UI;
  var el = UI.el;

  // 跨路由重挂载保留本次会话跑出的档案（刷新后消失，仍可从档案槽读取）
  var session = { profile: null, meta: null, lastSim: null };

  var DIMS = [['O', '开放性', '#E96A3C'], ['C', '尽责性', '#4C6FFF'], ['E', '外向性', '#4CAF7D'], ['A', '宜人性', '#8B6FE8'], ['N', '神经质', '#D96651']];
  var TONE_BG = {
    green: 'linear-gradient(145deg,#6FCF9E,#2F9E6E)',
    danger: 'linear-gradient(145deg,#F08A6B,#D9534F)',
    gold: 'linear-gradient(145deg,#F2C65D,#E0A52E)',
    indigo: 'linear-gradient(145deg,#7C93F5,#4C6FFF)',
    purple: 'linear-gradient(145deg,#AB93F0,#8B6FE8)',
    warm: 'linear-gradient(145deg,#FFA27A,#E96A3C)'
  };
  var AGE_FILTERS = [
    { id: 'all', range: '0–12 岁', name: '全部场景' },
    { id: 'baby', range: '0–1.5 岁', name: '婴儿期' },
    { id: 'toddler', range: '1.5–3 岁', name: '幼儿期' },
    { id: 'preschool', range: '3–6 岁', name: '学龄前' },
    { id: 'school', range: '6–12 岁', name: '学龄期' }
  ];

  function dimName(k) { for (var i = 0; i < DIMS.length; i++) if (DIMS[i][0] === k) return DIMS[i][1]; return k; }

  /* ============================================================
   * GrowthView
   * ============================================================ */
  var GrowthView = {
    mount: function (section, ctx) {
      var self = this;
      this.ctx = ctx || { query: {}, params: {} };
      this.alive = true;
      this.charts = [];
      this.nv = null;
      this.playerSim = null;
      this.sceneSim = null;
      this.compareCtl = null;
      this.sceneFilter = 'all';
      this.sceneCurrent = null;
      this.playingId = null;
      this.playSpeed = 4;
      this.playerStarted = false;

      var q = this.ctx.query || {};
      this.tab = q.tab || (this.ctx.params && this.ctx.params.tab) || 'scenarios';
      if (['scenarios', 'scripts', 'profile', 'compare'].indexOf(this.tab) < 0) this.tab = 'scenarios';

      // 知识地图 / 联动卡深链：#/growth?tab=scripts&play=<scriptId> 直接进入播放器并自动开演
      this.autoPlayRequested = false;
      if (q.play && HP.Data.learn.scripts[q.play]) {
        this.playingId = q.play;
        this.playerStarted = false;
        this.autoPlayRequested = true;
      }

      section.appendChild(el('div', { style: { marginBottom: '16px' } }, [
        el('div', { class: 'hero-badge', style: { marginBottom: '10px' } }, '成长中心 · 养育选择 / 人生剧本 / 涌现档案'),
        el('h1', { class: 'page-title', style: { margin: '0 0 8px', fontSize: 'clamp(24px,3vw,32px)' } }, '每一次回应，都在雕刻一个会长大的心智'),
        el('p', { class: 'page-sub', style: { margin: 0, maxWidth: '780px' } }, '在养育场景里做选择并立刻看到网络变化；让六个成长剧本跑完 200 次经历，观察性格、信念与价值观如何“涌现”。所有结果都由同一套 1792 权重网络计算。')
      ]));

      var tabBar = el('div', { class: 'card panel-pad', style: { padding: '8px 10px', marginBottom: '16px' } });
      var tabs = el('div', { class: 'tabs', role: 'tablist' });
      var defs = [['scenarios', '养育场景'], ['scripts', '成长剧本'], ['profile', '成长档案'], ['compare', '多档案对照']];
      defs.forEach(function (d) {
        tabs.appendChild(el('button', {
          type: 'button', role: 'tab',
          class: 'tab-btn' + (self.tab === d[0] ? ' is-active' : ''),
          'aria-selected': self.tab === d[0] ? 'true' : 'false',
          onClick: function () { if (self.tab !== d[0]) self.ctx.go('#/growth?tab=' + d[0]); }
        }, d[1]));
      });
      tabBar.appendChild(tabs);
      section.appendChild(tabBar);

      this.body = el('div');
      section.appendChild(this.body);
      this.renderTab();
    },

    unmount: function () {
      this.alive = false;
      this.destroyTabArt();
    },

    destroyTabArt: function () {
      if (this._pausePoll) { clearInterval(this._pausePoll); this._pausePoll = 0; }
      if (this.compareCtl) { try { this.compareCtl.destroy(); } catch (e) {} this.compareCtl = null; }
      if (this.nv) { try { this.nv.destroy(); } catch (e) {} this.nv = null; }
      if (this.playerSim) { try { this.playerSim.stop(); } catch (e) {} this.playerSim = null; }
      (this.charts || []).forEach(function (c) { try { c.destroy(); } catch (e) {} });
      this.charts = [];
    },

    renderTab: function () {
      this.destroyTabArt();
      UI.clear(this.body);
      if (this.tab === 'scenarios') this.renderScenarios();
      else if (this.tab === 'scripts') this.renderScripts();
      else if (this.tab === 'profile') this.renderProfile();
      else if (this.tab === 'compare') this.compareCtl = renderCompareInto(this.body, this.ctx, true);
    },

    /* ============================================================
     * 标签一：养育场景
     * ============================================================ */
    getSceneSim: function () {
      if (this.sceneSim) return this.sceneSim;
      var restored = null;
      try { restored = HP.Storage.getSlot(HP.Storage.AUTOSAVE_ID); } catch (e) { restored = null; }
      if (restored && restored.network && HP.Storage.validateNetwork(restored.network) === null) {
        var net = HP.Network.deserialize(restored.network);
        this.sceneSim = new HP.Simulator({ network: net, seed: restored.seed || net.seed });
        this.sceneSim.history = Array.isArray(restored.history) ? restored.history.slice() : [];
      } else {
        this.sceneSim = new HP.Simulator({ seed: 20260808 });
      }
      return this.sceneSim;
    },

    renderScenarios: function () {
      if (this.sceneCurrent) this.renderSceneStage(this.sceneCurrent);
      else this.renderSceneGrid();
    },

    renderSceneGrid: function () {
      var self = this;
      var wrap = el('div');

      var track = el('div', { class: 'age-track', role: 'group', 'aria-label': '按年龄段筛选' });
      AGE_FILTERS.forEach(function (f) {
        track.appendChild(el('button', {
          type: 'button', class: 'age-chip' + (self.sceneFilter === f.id ? ' is-active' : ''),
          'aria-pressed': self.sceneFilter === f.id ? 'true' : 'false',
          onClick: function () { self.sceneFilter = f.id; self.renderSceneGridInto(wrap); }
        }, [
          el('div', { class: 'age-range' }, f.range),
          el('div', { class: 'age-name' }, f.name)
        ]));
      });
      wrap.appendChild(track);

      this.sceneGridSlot = el('div');
      wrap.appendChild(this.sceneGridSlot);
      this.body.appendChild(wrap);
      this.renderSceneGridInto(wrap);
    },

    renderSceneGridInto: function (rootWrap) {
      var self = this;
      var slot = this.sceneGridSlot;
      UI.clear(slot);
      var list = HP.Data.scenarios.filter(function (s) {
        return self.sceneFilter === 'all' || s.ageStage === self.sceneFilter;
      });
      var grid = el('div', { class: 'scenario-grid' });
      list.forEach(function (sc) {
        grid.appendChild(el('article', {
          class: 'scenario-card', role: 'link', tabindex: '0',
          'aria-label': '进入养育场景：' + sc.title,
          onClick: function () { self.openScene(sc.id); },
          onKeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); self.openScene(sc.id); } }
        }, [
          el('div', { class: 'art-frame', 'aria-hidden': 'true', html: HP.SceneArt.svg(sc.art) }),
          el('div', { class: 'scenario-body' }, [
            el('div', { class: 'row row-tight', style: { justifyContent: 'space-between', gap: '8px' } }, [
              el('h3', null, sc.title),
              el('span', { class: 'chip chip-green', style: { flexShrink: 0 } }, sc.ageLabel)
            ]),
            el('p', null, sc.situation.length > 72 ? sc.situation.slice(0, 70) + '…' : sc.situation),
            el('div', { class: 'scenario-foot' }, [
              el('span', { class: 'tiny muted' }, sc.options.length + ' 种回应方式'),
              el('span', { class: 'btn btn-sm btn-primary' }, '进入场景 →')
            ])
          ])
        ]));
      });
      slot.appendChild(grid);
    },

    openScene: function (id) {
      this.sceneCurrent = id;
      this.sceneResult = null;
      this.renderTab();
    },

    exitScene: function () {
      this.sceneCurrent = null;
      this.sceneResult = null;
      this.renderTab();
    },

    renderSceneStage: function (id) {
      var self = this;
      var sc = HP.Data.scenarios.filter(function (x) { return x.id === id; })[0];
      if (!sc) { this.exitScene(); return; }
      var sim = this.getSceneSim();

      var wrap = el('div');
      wrap.appendChild(el('div', { class: 'row row-tight', style: { gap: '10px', marginBottom: '14px', flexWrap: 'wrap' } }, [
        el('button', { class: 'btn btn-ghost btn-sm', type: 'button', onClick: function () { self.exitScene(); } }, '← 返回场景列表'),
        el('span', { class: 'chip chip-green' }, sc.ageLabel),
        el('span', { class: 'tiny muted' }, '你的每次选择都会真实写入同一个本地心智网络（自动存档）')
      ]));

      var layout = el('div', { class: 'scene-layout' });

      // 左：场景大图与情境
      var left = el('div', { class: 'card scene-stage-card' });
      left.appendChild(el('div', { class: 'scene-art-large', 'aria-hidden': 'true', html: HP.SceneArt.svg(sc.art) }));
      left.appendChild(el('div', { class: 'scene-content' }, [
        el('h2', { style: { fontSize: '21px', fontWeight: 900, marginBottom: '10px' } }, sc.title),
        el('p', { class: 'scene-situation' }, sc.situation),
        el('div', { class: 'child-state' }, [
          el('span', { 'aria-hidden': 'true', style: { fontSize: '18px' } }, '🧒'),
          el('div', null, [el('strong', null, '孩子当下的状态：'), sc.childState])
        ])
      ]));

      // 右：选项或后果
      var right = el('div');
      if (!this.sceneResult) {
        var optionCard = el('div', { class: 'card panel-pad' });
        optionCard.appendChild(el('div', { class: 'panel-title', style: { marginBottom: '6px' } }, '你会怎么回应？'));
        optionCard.appendChild(el('div', { class: 'small muted', style: { lineHeight: 1.8, marginBottom: '6px' } }, '没有标准答案，但不同回应会沿着同一套学习规则刻下不同连接。选择后可“重来本场景”反复对比。'));
        sc.options.forEach(function (op) {
          optionCard.appendChild(el('button', {
            type: 'button', class: 'option-btn',
            onClick: function () { self.chooseOption(sc, op); }
          }, [
            el('span', { class: 'option-label' }, [el('span', { 'aria-hidden': 'true' }, '💬'), op.label]),
            el('span', { class: 'option-hint' }, op.hint)
          ]));
        });
        right.appendChild(optionCard);
      } else {
        right.appendChild(this.renderConsequence(sc, this.sceneResult));
      }

      layout.appendChild(left);
      layout.appendChild(right);
      wrap.appendChild(layout);
      this.body.appendChild(wrap);
    },

    chooseOption: function (sc, op) {
      var sim = this.getSceneSim();
      sim.checkpoint('scene');
      var N = HP.Data.neuro;
      var REPEAT = 12;
      var applyArg = {
        stimIds: op.apply.stimIds.slice(),
        intensity: op.apply.intensity,
        reward: op.apply.reward,
        source: 'scenario:' + sc.id + ':' + op.id
      };
      var probeVec = sim._resolveVector(applyArg);
      var inten = op.apply.intensity === undefined ? 1 : Number(op.apply.intensity) || 0;
      for (var pv = 0; pv < probeVec.length; pv++) probeVec[pv] = Math.min(1.5, Math.max(0, probeVec[pv] * inten));
      var netBefore = HP.Network.deserialize(sim.net.serialize());
      var outBefore = Array.prototype.slice.call(netBefore.probe(probeVec.slice()).o);
      var weffBefore = netBefore.effectiveWeights().map(function (row) { return Array.prototype.slice.call(row); });

      var entry = sim.applyExperience(applyArg);

      // 单次经历在婴儿网络里只留下极细微的痕迹；在副本上推演“若一直这样回应”的累积效果，真实网络只记一次
      var proj = new HP.Simulator({ network: HP.Network.deserialize(sim.net.serialize()), seed: sim.seed });
      for (var r = 1; r < REPEAT; r++) proj.applyExperience(applyArg);
      var outAfter = proj.net.probe(probeVec.slice()).o;
      var weffAfter = proj.net.effectiveWeights();

      // 输出变化 Top（同一情境下的反应：经历前 vs 重复 REPEAT 次后）
      var deltas = [];
      for (var j = 0; j < 18; j++) {
        deltas.push({ id: N.OUTPUT_IDS[j], name: N.outputs[j].name, glyph: N.outputs[j].glyph, d: outAfter[j] - outBefore[j], v: outAfter[j] });
      }
      deltas.sort(function (a, b) { return Math.abs(b.d) - Math.abs(a.d); });
      var topDeltas = deltas.slice(0, 4).filter(function (x) { return Math.abs(x.d) > 0.015; });

      // 有效通路最大变化
      var topW = null;
      for (var oj = 0; oj < 18; oj++) for (var ii = 0; ii < 18; ii++) {
        var diff = weffAfter[oj][ii] - weffBefore[oj][ii];
        if (!topW || Math.abs(diff) > Math.abs(topW.diff)) topW = { i: ii, j: oj, diff: diff, to: weffAfter[oj][ii], from: weffBefore[oj][ii] };
      }

      this.sceneResult = { option: op, entry: entry, deltas: topDeltas, topW: topW, repeat: REPEAT };
      try {
        var slot = HP.Storage.slotFromSimulator(sim, { name: '养育场景中的心智', kind: 'scenario' });
        HP.Storage.saveAuto(slot);
      } catch (e) { /* 忽略存档异常 */ }
      this.renderTab();
    },

    renderConsequence: function (sc, result) {
      var self = this;
      var N = HP.Data.neuro;
      var card = el('div');

      card.appendChild(el('div', { class: 'consequence-hero' }, [
        el('div', { class: 'tiny', style: { fontWeight: 900, letterSpacing: '1px', marginBottom: '8px', color: '#B06A2E' } }, '你的回应：' + result.option.label),
        el('div', { class: 'consequence-text' }, result.option.consequence)
      ]));

      // 输出变化
      card.appendChild(el('div', { class: 'tiny muted', style: { margin: '12px 0 6px', lineHeight: 1.7 } },
        '网络已记下这一次经历。下面推演：如果每次都这样回应（累计 ' + (result.repeat || 12) + ' 次），面对同类情境时网络的反应会怎样变化：'));
      var readout = el('div', { class: 'delta-readout' });
      if (result.deltas.length) {
        result.deltas.forEach(function (d) {
          var up = d.d >= 0;
          readout.appendChild(el('div', { class: 'delta-chip' }, [
            el('div', { class: 'dc-k' }, d.glyph + ' ' + d.name),
            el('div', { class: 'dc-v tnum', style: { color: up ? '#2F7D5B' : '#4C6FFF' } },
              (up ? '▲ +' : '▼ ') + d.d.toFixed(3) + ' → ' + d.v.toFixed(2))
          ]));
        });
      } else {
        readout.appendChild(el('div', { class: 'delta-chip' }, [
          el('div', { class: 'dc-k' }, '网络反应'),
          el('div', { class: 'dc-v' }, '几乎没有变化——这种回应几乎没给网络提供可学习的信号')
        ]));
      }
      card.appendChild(readout);

      // 通路变化解读
      if (result.topW && Math.abs(result.topW.diff) > 0.002) {
        var inp = N.inputs[result.topW.i], out = N.outputs[result.topW.j];
        var strengthen = result.topW.diff >= 0;
        card.appendChild(el('div', { class: 'small mt12', style: { lineHeight: 1.8, color: '#6B583A' } }, [
          el('strong', null, '连接层面：'),
          '「' + inp.name + ' → ' + out.name + '」总通路' + (strengthen ? '增强' : '减弱') +
          '（有效权重 ' + result.topW.from.toFixed(3) + ' → ' + result.topW.to.toFixed(3) + '，Δ=' +
          (result.topW.diff >= 0 ? '+' : '') + result.topW.diff.toFixed(4) + '，按累计 ' + (result.repeat || 12) + ' 次推演）。真实网络此刻只记下了其中一次。'
        ]));
      }

      card.appendChild(el('div', { class: 'teach-box' }, [
        el('strong', { style: { display: 'block', marginBottom: '4px' } }, '发展心理学视角'),
        result.option.teachPoint
      ]));

      // 操作
      var idx = HP.Data.scenarios.findIndex(function (x) { return x.id === sc.id; });
      var nextSc = HP.Data.scenarios[(idx + 1) % HP.Data.scenarios.length];
      card.appendChild(el('div', { class: 'row row-tight mt16', style: { gap: '9px', flexWrap: 'wrap' } }, [
        el('button', {
          type: 'button', class: 'btn btn-soft',
          onClick: function () {
            var sim = self.getSceneSim();
            sim.restoreCheckpoint('scene');
            self.sceneResult = null;
            self.renderTab();
          }
        }, '↺ 重来本场景（对比另一种回应）'),
        el('button', {
          type: 'button', class: 'btn btn-primary',
          onClick: function () { self.sceneCurrent = nextSc.id; self.sceneResult = null; self.renderTab(); }
        }, '下一个场景：' + nextSc.title + ' →'),
        el('button', { type: 'button', class: 'btn btn-ghost', onClick: function () { self.exitScene(); } }, '场景列表')
      ]));
      return card;
    },

    /* ============================================================
     * 标签二：成长剧本
     * ============================================================ */
    renderScripts: function () {
      if (this.playingId) this.renderPlayer(this.playingId);
      else this.renderScriptGrid();
    },

    renderScriptGrid: function () {
      var self = this;
      var wrap = el('div');
      var grid = el('div', { class: 'script-grid' });
      HP.Data.learn.scriptOrder.forEach(function (sid) {
        var sc = HP.Data.learn.scripts[sid];
        var tone = TONE_BG[sc.tone] || TONE_BG.warm;
        var ageText = sc.stages.map(function (s) { return s.ageLabel; }).join(' → ');
        grid.appendChild(el('article', {
          class: 'script-card', role: 'link', tabindex: '0',
          'aria-label': '播放成长剧本：' + sc.name,
          onClick: function () { self.playingId = sid; self.playerStarted = false; self.renderTab(); },
          onKeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); self.playingId = sid; self.playerStarted = false; self.renderTab(); } }
        }, [
          el('div', { class: 'row row-tight', style: { justifyContent: 'space-between' } }, [
            el('div', { class: 'script-glyph', style: { background: tone } }, sc.glyph),
            el('span', { class: 'chip chip-outline' }, sc.trials + ' 次经历')
          ]),
          el('h3', null, sc.name),
          el('div', { class: 'small', style: { fontWeight: 700, color: '#8A6D3B' } }, sc.tagline),
          el('div', { class: 'script-hypothesis' }, sc.hypothesis),
          el('div', { class: 'tiny muted' }, '年龄线：' + ageText),
          el('div', { class: 'btn btn-primary btn-sm btn-block' }, '进入剧本播放器 →')
        ]));
      });
      wrap.appendChild(grid);

      wrap.appendChild(el('div', { class: 'card panel-pad mt16' }, [
        el('div', { style: { fontWeight: 900, marginBottom: '6px' } }, '六个剧本，同一颗“可塑的大脑”'),
        el('p', { class: 'small muted', style: { margin: 0, lineHeight: 1.9 } },
          '所有剧本都从相同结构的婴儿网络出发（播放页使用固定种子 20261221，与自测锁定数值一致），只改变经历的配比与奖惩。剧本不是对任何真实家庭的评价，而是用来观察“环境如何进入连接、连接如何涌现性格”的对照实验。')
      ]));
      this.body.appendChild(wrap);
    },

    renderPlayer: function (sid) {
      var self = this;
      var sc = HP.Data.learn.scripts[sid];
      if (!sc) { this.playingId = null; this.renderTab(); return; }

      var sim = new HP.Simulator({ seed: 20261221 });
      sim.buildPlan(sid);
      this.playerSim = sim;

      var wrap = el('div');
      wrap.appendChild(el('div', { class: 'row row-tight', style: { gap: '10px', marginBottom: '14px', flexWrap: 'wrap' } }, [
        el('button', { class: 'btn btn-ghost btn-sm', type: 'button', onClick: function () { self.playingId = null; self.renderTab(); } }, '← 返回剧本列表'),
        el('span', { class: 'chip chip-warm' }, sc.glyph + ' ' + sc.name),
        el('span', { class: 'tiny muted' }, sc.tagline)
      ]));

      var layout = el('div', { class: 'player-layout' });

      // 左：网络舞台 + 控制 + 进度
      var stageCard = el('div', { class: 'card player-stage', style: { padding: '10px' } });
      this.playerStageEl = el('div', { class: 'net-stage', role: 'img', 'aria-label': '剧本播放中的神经网络' });
      stageCard.appendChild(this.playerStageEl);

      this.playPauseBtn = el('button', { type: 'button', class: 'btn btn-primary btn-sm', onClick: function () { self.togglePlay(); } }, '▶ 播放');
      this.runAllBtn = el('button', { type: 'button', class: 'btn btn-warm btn-sm', onClick: function () { self.runAllNow(); } }, '⏩ 一次跑完 200 次');
      var speedSeg = el('div', { class: 'speed-seg', role: 'group', 'aria-label': '播放速度（每帧经历数）' });
      [{ v: 1, label: '慢' }, { v: 4, label: '标准' }, { v: 16, label: '快' }].forEach(function (sp) {
        speedSeg.appendChild(el('button', {
          type: 'button', class: self.playSpeed === sp.v ? 'is-active' : '',
          onClick: function () {
            self.playSpeed = sp.v;
            Array.prototype.forEach.call(speedSeg.children, function (b, i) { b.className = [{ v: 1 }, { v: 4 }, { v: 16 }][i].v === sp.v ? 'is-active' : ''; });
          }
        }, sp.label));
      });
      stageCard.appendChild(el('div', { class: 'player-controls' }, [this.playPauseBtn, this.runAllBtn, speedSeg]));

      this.playerBar = UI.progressBar('is-indigo');
      this.playerAgeLabel = el('span', { class: 'tiny tnum', style: { minWidth: '150px' } }, '0 / ' + sc.trials + ' · 婴儿期');
      stageCard.appendChild(el('div', { class: 'age-progress' }, [this.playerBar.bar, this.playerAgeLabel]));

      // 右：剧本说明 + 结果
      var side = el('div', { class: 'lab-col' });
      var introCard = el('div', { class: 'card panel-pad' }, [
        el('div', { class: 'panel-title', style: { marginBottom: '8px' } }, '剧本假设（先猜，再看）'),
        el('p', { class: 'small', style: { lineHeight: 1.9, margin: '0 0 10px' } }, sc.hypothesis),
        el('p', { class: 'small muted', style: { lineHeight: 1.9, margin: 0 } }, sc.description)
      ]);
      side.appendChild(introCard);

      this.playerResultSlot = el('div');
      side.appendChild(this.playerResultSlot);

      layout.appendChild(stageCard);
      layout.appendChild(side);
      wrap.appendChild(layout);
      this.body.appendChild(wrap);

      // 挂载网络视图
      this.nv = new HP.NetworkView(this.playerStageEl, { network: sim.net });
      this.updatePlayerProgress(0, sc.trials, sim);

      // 深链 ?play=<id> 进入时自动开演（延迟一帧确保布局与画布就绪）
      if (this.autoPlayRequested) {
        this.autoPlayRequested = false;
        var self0 = this;
        setTimeout(function () { if (self0.alive && self0.playingId === sid) self0.togglePlay(); }, 60);
      }
    },

    ageLabelOf: function (sim) {
      var map = { baby: '婴儿期', toddler: '幼儿期', preschool: '学龄前', school: '学龄期' };
      var y = sim.ageYears || 0;
      return (map[sim.ageStage] || '') + (y >= 1 ? ' · 约 ' + (Math.round(y * 10) / 10) + ' 岁' : ' · 不到 1 岁');
    },

    updatePlayerProgress: function (cursor, total, sim) {
      if (this.playerBar) this.playerBar.set(cursor / total);
      if (this.playerAgeLabel) this.playerAgeLabel.textContent = cursor + ' / ' + total + ' · ' + this.ageLabelOf(sim || this.playerSim);
    },

    togglePlay: function () {
      var self = this;
      var sim = this.playerSim;
      if (!sim) return;
      if (!this.playerStarted) {
        this.playerStarted = true;
        this.playPauseBtn.textContent = '⏸ 暂停';
        sim.play(this.playingId, {
          stepsPerFrame: this.playSpeed,
          onProgress: function (cursor, total) {
            if (!self.alive) return;
            self.updatePlayerProgress(cursor, total, sim);
          },
          onDone: function (profile) {
            if (!self.alive) return;
            self.playPauseBtn.textContent = '↻ 重新播放';
            self.onScriptDone(profile, sim);
          }
        });
        // 暂停/继续由轮询按钮处理
        this._pausePoll = setInterval(function () {
          if (!self.alive || !self.playerSim) { clearInterval(self._pausePoll); return; }
          if (sim.playing && sim.paused) self.playPauseBtn.textContent = '▶ 继续';
          else if (sim.playing && !sim.paused) self.playPauseBtn.textContent = '⏸ 暂停';
        }, 150);
        return;
      }
      if (sim.playing) {
        if (sim.paused) { sim.resume(); this.playPauseBtn.textContent = '⏸ 暂停'; }
        else { sim.pause(); this.playPauseBtn.textContent = '▶ 继续'; }
      } else {
        // 已结束 → 销毁旧画布后整体重渲染播放器
        this.playerStarted = false;
        this.renderTab();
      }
    },

    runAllNow: function () {
      var self = this;
      var sid = this.playingId;
      if (this.playerSim) { try { this.playerSim.stop(); } catch (e) {} }
      var sim = new HP.Simulator({ seed: 20261221 });
      var out = sim.runScript(sid);
      this.playerSim = sim;
      this.playerStarted = true;
      if (this.nv) this.nv.setNetwork(sim.net);
      this.updatePlayerProgress(out.trials, out.trials, sim);
      this.playPauseBtn.textContent = '↻ 重新播放';
      this.onScriptDone(out.profile, sim);
      UI.toast('200 次经历已跑完（' + out.ms + 'ms）', 'success', 1800);
    },

    onScriptDone: function (profile, sim) {
      var sc = HP.Data.learn.scripts[this.playingId];
      session.profile = profile;
      session.meta = { name: sc.name, seed: 20261221, scriptId: sc.id, trials: profile.meta.trials };
      session.lastSim = sim;
      this.renderPlayerResult(profile, sc, sim);
    },

    renderPlayerResult: function (profile, sc, sim) {
      var self = this;
      var slot = this.playerResultSlot;
      if (!slot) return;
      UI.clear(slot);
      var top = profile.emotions[0];
      var card = el('div', { class: 'card panel-pad', style: { borderColor: '#BFE6D1', background: 'linear-gradient(160deg,#F4FBF7,#FFFFFF)' } }, [
        el('div', { class: 'panel-title', style: { marginBottom: '10px' } }, '🌱 档案已涌现'),
        el('div', { class: 'row row-tight', style: { gap: '8px', flexWrap: 'wrap', marginBottom: '10px' } },
          DIMS.map(function (d) {
            return el('span', { class: 'chip', style: { background: d[2] + '18', color: d[2], border: '1px solid ' + d[2] + '44' } },
              d[1] + ' ' + profile.dimensions[d[0]]);
          }).concat([el('span', { class: 'chip chip-gold' }, '主情绪 ' + top.glyph + top.name + ' ' + top.score)])
        ),
        el('p', { class: 'small', style: { lineHeight: 1.9, margin: '0 0 12px' } }, profile.story[0] + ' ' + profile.story[1]),
        el('div', { class: 'row row-tight', style: { gap: '8px', flexWrap: 'wrap' } }, [
          el('button', { class: 'btn btn-primary btn-sm', type: 'button', onClick: function () { self.tab = 'profile'; self.ctx.go('#/growth?tab=profile'); } }, '查看完整成长档案 →'),
          el('button', {
            class: 'btn btn-soft btn-sm', type: 'button',
            onClick: function () {
              try {
                var s = HP.Storage.slotFromSimulator(sim, { name: sc.name + ' · 剧本档案', kind: 'script', scriptId: sc.id, profile: profile });
                HP.Storage.upsertSlot(s);
                UI.toast('已存入档案槽，可在“多档案对照”中比较', 'success');
              } catch (e) { UI.toast('保存失败：' + e.message, 'error'); }
            }
          }, '存入档案槽'),
          el('button', {
            class: 'btn btn-ghost btn-sm', type: 'button',
            onClick: function () {
              HP.UI.downloadText('profile-' + sc.id + '.json', JSON.stringify({ version: 1, type: 'hp-mind-profile', profile: profile }, null, 2), 'application/json');
            }
          }, '导出档案 JSON')
        ])
      ]);
      slot.appendChild(card);
    },

    /* ============================================================
     * 标签三：成长档案
     * ============================================================ */
    resolveProfile: function () {
      var q = this.ctx.query || {};
      if (q.slot) {
        var s = HP.Storage.getSlot(q.slot);
        if (s) {
          var p = s.profile;
          if (!p && s.network) {
            var net = HP.Network.deserialize(s.network);
            p = HP.Profile.compute(net, s.history || [], { seed: s.seed, scriptId: s.scriptId });
          }
          if (p) return { profile: p, meta: { name: s.name, seed: s.seed, scriptId: s.scriptId, trials: s.trials, slotId: s.id } };
        }
      }
      if (session.profile) return { profile: session.profile, meta: session.meta };
      return null;
    },

    renderProfile: function () {
      var resolved = this.resolveProfile();
      if (!resolved) { this.renderProfileEmpty(); return; }
      this.renderProfileReport(resolved.profile, resolved.meta);
    },

    renderProfileEmpty: function () {
      var self = this;
      var wrap = el('div', { class: 'card panel-pad', style: { padding: '34px 28px', textAlign: 'center' } });
      wrap.appendChild(el('div', { style: { fontSize: '52px', marginBottom: '10px' } }, '🗂️'));
      wrap.appendChild(el('h2', { style: { fontSize: '21px', fontWeight: 900, marginBottom: '8px' } }, '还没有本次会话的档案'));
      wrap.appendChild(el('p', { class: 'muted small', style: { maxWidth: '620px', margin: '0 auto 18px', lineHeight: 1.9 } },
        '最快的方式是让六个固定剧本之一跑完 200 次经历（约 30–80 毫秒）；也可以从浏览器本地的档案槽读取之前保存的心智。'));

      var quick = el('div', { class: 'script-grid', style: { textAlign: 'left', marginTop: '18px' } });
      HP.Data.learn.scriptOrder.forEach(function (sid) {
        var sc = HP.Data.learn.scripts[sid];
        quick.appendChild(el('button', {
          type: 'button', class: 'script-card', style: { cursor: 'pointer' },
          onClick: function () {
            var sim = new HP.Simulator({ seed: 20261221 });
            var out = sim.runScript(sid);
            session.profile = out.profile;
            session.meta = { name: sc.name, seed: 20261221, scriptId: sid, trials: out.trials };
            session.lastSim = sim;
            self.renderTab();
          }
        }, [
          el('div', { class: 'script-glyph', style: { width: '44px', height: '44px', fontSize: '22px', background: TONE_BG[sc.tone] || TONE_BG.warm } }, sc.glyph),
          el('h3', { style: { fontSize: '15.5px' } }, '快跑：' + sc.name),
          el('p', { style: { margin: 0 } }, sc.tagline)
        ]));
      });
      wrap.appendChild(quick);

      var slots = HP.Storage.listSlots();
      var auto = HP.Storage.getSlot(HP.Storage.AUTOSAVE_ID);
      if (auto) slots = [auto].concat(slots.filter(function (s) { return s.id !== 'auto'; }));
      if (slots.length) {
        wrap.appendChild(el('div', { class: 'small', style: { fontWeight: 900, margin: '22px 0 10px' } }, '或读取本地档案槽：'));
        var row = el('div', { class: 'row row-tight', style: { justifyContent: 'center', flexWrap: 'wrap' } });
        slots.forEach(function (s) {
          row.appendChild(el('a', { class: 'btn btn-soft btn-sm', href: '#/growth?tab=profile&slot=' + encodeURIComponent(s.id) },
            s.name + '（' + (s.trials || 0) + ' 次）'));
        });
        wrap.appendChild(row);
      }
      this.body.appendChild(wrap);
    },

    renderProfileReport: function (p, meta) {
      var self = this;
      meta = meta || {};
      var wrap = el('div');

      /* 头部 */
      var head = el('div', { class: 'card profile-head' });
      head.appendChild(el('div', { class: 'avatar-seal', 'aria-hidden': 'true' }, (meta.name || '心').slice(0, 1)));
      var pid = el('div', { class: 'profile-id' }, [
        el('h2', null, meta.name || '涌现心智档案'),
        el('div', { class: 'profile-meta' }, [
          el('span', { class: 'chip chip-outline' }, '种子 ' + (p.meta.seed)),
          el('span', { class: 'chip chip-outline' }, p.meta.trials + ' 次经历'),
          el('span', { class: 'chip chip-outline' }, '网络更新 ' + p.meta.netTrial + ' 次'),
          el('span', { class: 'chip chip-green' }, this.ageText(p))
        ])
      ]);
      head.appendChild(pid);
      var actions = el('div', { class: 'profile-actions' });
      actions.appendChild(el('button', { class: 'btn btn-soft btn-sm', type: 'button', onClick: function () { self.showFormulasModal(); } }, '这是怎么算的？'));
      actions.appendChild(el('button', {
        class: 'btn btn-ghost btn-sm', type: 'button',
        onClick: function () {
          HP.UI.downloadText('mind-profile-' + p.meta.seed + '.json',
            JSON.stringify({ version: 1, type: 'hp-mind-profile', profile: p }, null, 2), 'application/json');
        }
      }, '导出 JSON'));
      if (session.lastSim) {
        actions.appendChild(el('button', {
          class: 'btn btn-primary btn-sm', type: 'button',
          onClick: function () {
            var slot = HP.Storage.slotFromSimulator(session.lastSim, {
              name: (meta.name || '档案') + ' · 存档', kind: 'script', scriptId: meta.scriptId, profile: p
            });
            HP.Storage.upsertSlot(slot);
            UI.toast('已存入档案槽', 'success');
          }
        }, '存入档案槽'));
      }
      head.appendChild(actions);
      wrap.appendChild(head);

      /* 网格 */
      var grid = el('div', { class: 'profile-grid' });

      // 雷达
      var radarCard = el('div', { class: 'pg-card pg-radar' }, [
        el('div', { class: 'panel-title', style: { marginBottom: '6px' } }, '大五性格雷达（0–100）'),
        el('div', { class: 'tiny muted', style: { marginBottom: '4px' } }, '由网络探针、有效通路与近期经历计算，非心理量表。'),
        el('div', { class: 'radar-wrap' }, [el('canvas', { id: 'profile-radar' })])
      ]);
      grid.appendChild(radarCard);

      // 大五 trait rows
      var bigCard = el('div', { class: 'pg-card pg-bigfive' });
      bigCard.appendChild(el('div', { class: 'panel-title', style: { marginBottom: '10px' } }, '五个维度与计算线索'));
      DIMS.forEach(function (d) {
        var score = p.dimensions[d[0]];
        bigCard.appendChild(el('div', { class: 'trait-row' }, [
          el('div', { class: 'trait-name', style: { color: d[2] } }, d[1]),
          el('div', { class: 'trait-track' }, [el('div', { class: 'trait-fill', style: { width: score + '%', background: 'linear-gradient(90deg,' + d[2] + 'AA,' + d[2] + ')' } })]),
          el('div', { class: 'trait-val tnum' }, String(score)),
          el('div', { class: 'trait-hint' }, (HP.Profile.CALIBRATION.dims[d[0]] || {}).hint || '')
        ]));
      });
      grid.appendChild(bigCard);

      // 情绪 Bars
      var emoCard = el('div', { class: 'pg-card pg-emotion' }, [
        el('div', { class: 'panel-title', style: { marginBottom: '8px' } }, '情绪底色（9 种，0–100）'),
        el('div', { id: 'profile-emo-bars' })
      ]);
      grid.appendChild(emoCard);

      // 行为 Top5
      var actCard = el('div', { class: 'pg-card pg-action' }, [
        el('div', { class: 'panel-title', style: { marginBottom: '8px' } }, '最可能的行为倾向 Top 5'),
        el('div', { id: 'profile-act-bars' })
      ]);
      grid.appendChild(actCard);

      // 信念
      var beliefCard = el('div', { class: 'pg-card pg-beliefs' });
      beliefCard.appendChild(el('div', { class: 'panel-title' }, '涌现的核心信念（10 条，按显著程度排序）'));
      beliefCard.appendChild(el('div', { class: 'tiny muted', style: { margin: '4px 0 0' } }, '信念不是被写入的文案，而是从探针反应、有效通路与经历比例中计算出的置信度。'));
      var bgrid = el('div', { class: 'belief-grid' });
      p.beliefs.forEach(function (b) {
        var ring = el('div', { class: 'conf-ring', title: '置信度 ' + b.score + '/100' }, [el('span', { class: 'conf-num tnum' }, String(b.score))]);
        ring.style.setProperty('--p', String(b.score));
        bgrid.appendChild(el('div', { class: 'belief-card' }, [
          el('div', { class: 'belief-top' }, [
            ring,
            el('div', null, [
              el('div', { class: 'belief-statement' }, b.statement),
              el('div', { class: 'belief-kind' }, (b.kind === 'positive' ? '积极信念 · ' : '负性信念 · ') + '置信度 ' + b.score + '/100')
            ])
          ]),
          el('div', { class: 'belief-evidence' }, [
            el('strong', null, '计算依据：'),
            (b.evidence || []).join('；')
          ])
        ]));
      });
      beliefCard.appendChild(bgrid);
      grid.appendChild(beliefCard);

      // 价值观
      var valCard = el('div', { class: 'pg-card pg-values' }, [
        el('div', { class: 'panel-title', style: { marginBottom: '8px' } }, '价值排序（7 项）'),
        el('div', { id: 'profile-val-bars' })
      ]);
      grid.appendChild(valCard);

      // 成长曲线
      var curveCard = el('div', { class: 'pg-card pg-growth' }, [
        el('div', { class: 'panel-title', style: { marginBottom: '6px' } }, '性格随经历的成长曲线'),
        el('div', { class: 'tiny muted', style: { marginBottom: '4px' } }, '每个采样点是当时网络状态的回看计算（共 ' + p.curve.length + ' 个点）。'),
        el('div', { class: 'growth-wrap' }, [el('canvas', { id: 'profile-curve' })])
      ]);
      grid.appendChild(curveCard);

      // 故事
      var storyCard = el('div', { class: 'pg-card pg-story' }, [
        el('div', { class: 'panel-title', style: { color: '#FFD9A8', marginBottom: '12px' } }, '📖 这个心智的成长故事'),
        el('div', null, p.story.map(function (s, i) {
          return el('p', { class: i === p.story.length - 1 ? 'story-plastic' : '' }, s);
        }))
      ]);
      grid.appendChild(storyCard);

      wrap.appendChild(grid);
      wrap.appendChild(el('div', { class: 'disclaimer mt16' }, [
        el('strong', null, '重要声明：'),
        p.notes.nonDiagnosis + ' ' + p.notes.plasticity
      ]));

      this.body.appendChild(wrap);

      // 图表（DOM 已挂载，尺寸可用）
      var radarCanvas = document.getElementById('profile-radar');
      if (radarCanvas) {
        this.charts.push(new HP.Viz.RadarChart(radarCanvas, {
          axes: DIMS.map(function (d) { return { key: d[0], label: d[1], max: 100 }; }),
          datasets: [{ name: '大五', color: '#8B6FE8', values: DIMS.map(function (d) { return p.dimensions[d[0]]; }), fill: 'rgba(139,111,232,0.22)' }],
          max: 100, height: 330
        }));
      }
      var emoBox = document.getElementById('profile-emo-bars');
      if (emoBox) {
        var c1 = el('canvas'); emoBox.appendChild(c1);
        this.charts.push(new HP.Viz.Bars(c1, {
          items: p.emotions.map(function (e) { return { label: e.glyph + ' ' + e.name, value: e.score / 100, display: String(e.score), color: '#F5B544' }; }),
          max: 1, rowH: 30, labelWidth: 92
        }));
      }
      var actBox = document.getElementById('profile-act-bars');
      if (actBox) {
        var c2 = el('canvas'); actBox.appendChild(c2);
        var outById = {};
        HP.Data.neuro.outputs.forEach(function (o) { outById[o.id] = o; });
        this.charts.push(new HP.Viz.Bars(c2, {
          items: (p.topActions || p.actions.slice(0, 5)).map(function (a) {
            var o = outById[a.id] || { glyph: '•', name: a.name };
            var sc = a.score != null ? a.score : (a.mean != null ? Math.round(a.mean * 100) : 0);
            return { label: o.glyph + ' ' + (a.name || o.name), value: sc / 100, display: String(sc), color: '#4C6FFF' };
          }),
          max: 1, rowH: 30, labelWidth: 92
        }));
      }
      var valBox = document.getElementById('profile-val-bars');
      if (valBox) {
        var c3 = el('canvas'); valBox.appendChild(c3);
        this.charts.push(new HP.Viz.Bars(c3, {
          items: p.values.map(function (v) { return { label: v.name, value: v.score / 100, display: String(v.score), color: '#E0A52E' }; }),
          max: 1, rowH: 30, labelWidth: 86
        }));
      }
      var curveCanvas = document.getElementById('profile-curve');
      if (curveCanvas && p.curve.length) {
        this.charts.push(new HP.Viz.LineChart(curveCanvas, {
          labels: p.curve.map(function (pt) { return String(pt.trial); }),
          series: DIMS.map(function (d) {
            return { name: d[1], color: d[2], values: p.curve.map(function (pt) { return pt[d[0]]; }), width: 2 };
          }),
          yMin: 0, yMax: 100, yTicks: 5, height: 280, xTickCount: 8,
          formatY: function (v) { return String(Math.round(v)); }
        }));
      }
    },

    ageText: function (p) {
      var y = p.meta.ageYears;
      if (y >= 1) return '压缩成长约 ' + (Math.round(y * 10) / 10) + ' 岁';
      return { baby: '婴儿期', toddler: '幼儿期', preschool: '学龄前', school: '学龄期' }[p.meta.ageStage] || '婴儿期';
    },

    showFormulasModal: function () {
      var body = el('div');
      var lastGroup = null;
      HP.Profile.formulas.forEach(function (f) {
        if (f.group !== lastGroup) {
          body.appendChild(el('div', { class: 'tiny mt12', style: { fontWeight: 900, color: '#8B6FE8', letterSpacing: '1px' } }, f.group));
          lastGroup = f.group;
        }
        body.appendChild(el('div', { style: { fontWeight: 800, fontSize: '13.5px', marginTop: '8px' } }, f.title));
        body.appendChild(el('div', { class: 'formula-box' }, f.expr));
        body.appendChild(el('p', { class: 'tiny muted', style: { margin: '2px 0 0', lineHeight: 1.8 } }, f.note));
      });
      HP.UI.modal({ title: '档案公式与科普边界（AC-15 透明公开）', icon: '📐', body: body, actions: [{ label: '看完了', style: 'btn-primary' }] });
    }
  };

  HP.Views.growth = GrowthView;

  /* ============================================================
   * 多档案对照（同时服务 #/compare 与成长页标签）
   * ============================================================ */
  function collectSlots() {
    var manual = HP.Storage.listSlots();
    var auto = HP.Storage.getSlot(HP.Storage.AUTOSAVE_ID);
    var all = manual.slice();
    if (auto && !all.some(function (s) { return s.id === 'auto'; })) all.unshift(auto);
    return all;
  }

  function slotProfile(s) {
    if (s.profile) return s.profile;
    if (s.network) {
      var net = HP.Network.deserialize(s.network);
      return HP.Profile.compute(net, s.history || [], { seed: s.seed, scriptId: s.scriptId });
    }
    return null;
  }

  function slotNetwork(s) {
    return s.network ? HP.Network.deserialize(s.network) : null;
  }

  function renderCompareInto(container, ctx, embedded) {
    var charts = [];
    var selected = [];
    var slots = collectSlots();

    if (!embedded) {
      container.appendChild(el('div', { style: { marginBottom: '18px' } }, [
        el('div', { class: 'hero-badge', style: { marginBottom: '10px' } }, '多档案对照 · 同一起点，不同人生'),
        el('h1', { class: 'page-title', style: { margin: '0 0 8px', fontSize: 'clamp(24px,3vw,32px)' } }, '把两颗“长大的心智”放在一起看'),
        el('p', { class: 'page-sub', style: { margin: 0, maxWidth: '760px' } }, '选择 2–3 个本地档案槽，叠加性格雷达，比较情绪、价值观与关键通路差异。所有比较都在你的浏览器内完成。')
      ]));
    }

    if (!slots.length) {
      container.appendChild(el('div', { class: 'card empty-state', style: { padding: '44px 26px' } }, [
        el('div', { class: 'empty-glyph' }, '⚖️'),
        el('h3', null, '还没有可比较的档案'),
        el('p', { class: 'muted small', style: { maxWidth: '560px', margin: '0 auto 16px', lineHeight: 1.9 } },
          '先让一个成长剧本跑完并“存入档案槽”，或在实验室/养育场景中积累自动存档后手动另存。建议至少保存两个剧本（例如安全港湾与严厉烙印），差异会非常直观。'),
        el('div', { class: 'row row-tight', style: { justifyContent: 'center', gap: '10px', flexWrap: 'wrap' } }, [
          el('a', { class: 'btn btn-primary', href: '#/growth?tab=scripts' }, '去跑成长剧本'),
          el('a', { class: 'btn btn-soft', href: '#/lab' }, '先去实验室')
        ])
      ]));
      return { destroy: function () {} };
    }

    // 默认选前两个
    selected = slots.slice(0, Math.min(2, slots.length)).map(function (s) { return s.id; });

    var picker = el('div', { class: 'compare-picker' });
    var resultSlot = el('div');
    container.appendChild(picker);
    container.appendChild(resultSlot);

    function renderPicker() {
      UI.clear(picker);
      slots.forEach(function (s) {
        var on = selected.indexOf(s.id) >= 0;
        picker.appendChild(el('button', {
          type: 'button', class: 'slot-pick' + (on ? ' is-selected' : ''),
          'aria-pressed': on ? 'true' : 'false',
          onClick: function () {
            var i = selected.indexOf(s.id);
            if (i >= 0) { if (selected.length > 1) selected.splice(i, 1); else UI.toast('至少保留一个档案', 'error'); }
            else {
              if (selected.length >= 3) { UI.toast('最多同时比较 3 个档案', 'error'); return; }
              selected.push(s.id);
            }
            renderPicker(); renderResults();
          }
        }, [
          el('div', { class: 'sp-name' }, (on ? '✓ ' : '') + s.name),
          el('div', { class: 'sp-meta' }, (s.kind === 'auto' ? '自动存档 · ' : '') + (s.trials || 0) + ' 次经历 · 种子 ' + (s.seed == null ? '?' : s.seed))
        ]));
      });
    }

    function renderResults() {
      charts.forEach(function (c) { try { c.destroy(); } catch (e) {} });
      charts = [];
      UI.clear(resultSlot);

      var chosen = selected.map(function (id) { return slots.filter(function (s) { return s.id === id; })[0]; }).filter(Boolean);
      var profiles = chosen.map(slotProfile);
      var nets = chosen.map(slotNetwork);
      var colors = ['#8B6FE8', '#E96A3C', '#4CAF7D'];

      // 同种子标记
      var seeds = chosen.map(function (s) { return s.seed; });
      if (chosen.length >= 2 && seeds.every(function (x) { return x != null && x === seeds[0]; })) {
        resultSlot.appendChild(el('div', { class: 'boundary-banner', style: { marginBottom: '16px', background: '#EEF0FF', borderColor: '#C9D2FF', color: '#33407A' } }, [
          el('span', { class: 'bb-glyph' }, '🌱'),
          el('div', null, [el('strong', null, '同一起点：'), '这些档案共享种子 ' + seeds[0] + ' 的相同初始网络，差异完全来自后续经历——这正是“环境塑造连接”的对照。'])
        ]));
      }

      // 雷达
      var radarCard = el('div', { class: 'card panel-pad', style: { marginBottom: '18px' } }, [
        el('div', { class: 'panel-title', style: { marginBottom: '8px' } }, '大五性格叠加'),
        el('div', { class: 'radar-wrap', style: { height: '360px' } }, [el('canvas')])
      ]);
      resultSlot.appendChild(radarCard);
      var radarCanvas = radarCard.querySelector('canvas');
      charts.push(new HP.Viz.RadarChart(radarCanvas, {
        axes: DIMS.map(function (d) { return { key: d[0], label: d[1], max: 100 }; }),
        datasets: profiles.map(function (p, i) {
          return { name: chosen[i].name, color: colors[i], values: DIMS.map(function (d) { return p ? p.dimensions[d[0]] : 50; }), fill: colors[i] + '22' };
        }),
        max: 100, height: 360
      }));

      // 差异句
      var diffCard = el('div', { class: 'card panel-pad', style: { marginBottom: '18px' } }, [
        el('div', { class: 'panel-title', style: { marginBottom: '10px' } }, '关键差异解读'),
        el('div', { class: 'diff-list' }, buildDiffItems(chosen, profiles, nets))
      ]);
      resultSlot.appendChild(diffCard);

      // 每档一列：情绪 + 价值观
      var grid = el('div', { class: 'compare-grid' });
      chosen.forEach(function (s, i) {
        var p = profiles[i];
        var col = el('div', { class: 'card panel-pad' }, [
          el('div', { class: 'row row-tight', style: { alignItems: 'center', gap: '8px', marginBottom: '6px' } }, [
            el('span', { style: { width: '12px', height: '12px', borderRadius: '50%', background: colors[i], display: 'inline-block' } }),
            el('div', { style: { fontWeight: 900 } }, s.name)
          ])
        ]);
        if (!p) {
          col.appendChild(el('p', { class: 'tiny muted' }, '该档案缺少可解析的 profile 与网络数据。'));
        } else {
          col.appendChild(el('div', { class: 'tiny', style: { fontWeight: 800, color: '#B08A3E', margin: '6px 0 2px' } }, '情绪'));
          var ec = el('canvas'); col.appendChild(ec);
          charts.push(new HP.Viz.Bars(ec, {
            items: p.emotions.map(function (e) { return { label: e.glyph + ' ' + e.name, value: e.score / 100, display: String(e.score), color: '#F5B544' }; }),
            max: 1, rowH: 28, labelWidth: 88
          }));
          col.appendChild(el('div', { class: 'tiny', style: { fontWeight: 800, color: '#B08A3E', margin: '10px 0 2px' } }, '价值观'));
          var vc = el('canvas'); col.appendChild(vc);
          charts.push(new HP.Viz.Bars(vc, {
            items: p.values.map(function (v) { return { label: v.name, value: v.score / 100, display: String(v.score), color: '#E0A52E' }; }),
            max: 1, rowH: 28, labelWidth: 82
          }));
        }
        grid.appendChild(col);
      });
      resultSlot.appendChild(grid);
    }

    function buildDiffItems(chosen, profiles, nets) {
      var items = [];
      function add(html) { items.push(el('div', { class: 'diff-item', html: html })); }
      if (chosen.length >= 2 && profiles[0] && profiles[1]) {
        var A = chosen[0], B = chosen[1], pa = profiles[0], pb = profiles[1];
        var dimDiffs = DIMS.map(function (d) {
          return { key: d[0], name: d[1], a: pa.dimensions[d[0]], b: pb.dimensions[d[0]], d: pb.dimensions[d[0]] - pa.dimensions[d[0]] };
        }).sort(function (x, y) { return Math.abs(y.d) - Math.abs(x.d); });
        dimDiffs.slice(0, 3).forEach(function (dd) {
          add('「<span class="diff-hi">' + UI.esc(B.name) + '</span>」的<span class="diff-hi">' + dd.name + '</span>比「' +
            UI.esc(A.name) + '」<span class="diff-hi">' + (dd.d >= 0 ? '高' : '低') + ' ' + Math.abs(dd.d) + ' 分</span>（' +
            dd.b + ' vs ' + dd.a + '）。');
        });

        // 通路差异
        if (nets[0] && nets[1]) {
          var pairs = [
            { i: 'loud', j: 'fear', label: '巨响→恐惧' },
            { i: 'criticize', j: 'shame', label: '批评→羞耻' },
            { i: 'touch', j: 'joy', label: '温柔触觉→愉悦' },
            { i: 'encourage', j: 'explore_act', label: '鼓励探索→探索尝试' },
            { i: 'praise', j: 'smile', label: '表扬→微笑' }
          ];
          var iidx = HP.Data.neuro.inputIndex, oidx = HP.Data.neuro.outputIndex;
          var wa = nets[0].effectiveWeights(), wb = nets[1].effectiveWeights();
          var wd = pairs.map(function (pr) {
            var ii = iidx[pr.i], jj = oidx[pr.j];
            return { label: pr.label, a: wa[jj][ii], b: wb[jj][ii], diff: wb[jj][ii] - wa[jj][ii] };
          }).sort(function (x, y) { return Math.abs(y.diff) - Math.abs(x.diff); });
          wd.slice(0, 2).forEach(function (w) {
            var ratio = Math.abs(w.a) > 0.05 ? Math.abs(w.b / w.a) : null;
            add('通路「<span class="diff-hi">' + w.label + '</span>」：' + UI.esc(A.name) + ' 有效权重 ' +
              w.a.toFixed(3) + '，' + UI.esc(B.name) + ' ' + w.b.toFixed(3) +
              (ratio != null && isFinite(ratio) ? '，后者强度约为前者的 <span class="diff-hi">' + ratio.toFixed(1) + ' 倍</span>' : '，差异从近乎零开始累积') + '。');
          });
        }
      } else if (profiles[0]) {
        var p = profiles[0];
        var top = DIMS.map(function (d) { return { name: d[1], v: p.dimensions[d[0]] }; }).sort(function (a, b) { return b.v - a.v; })[0];
        add('当前只选择了一个档案：最鲜明的维度是<span class="diff-hi">' + top.name + '（' + top.v + '）</span>。再选一个档案即可生成两两差异与通路倍数对比。');
        add('该档案最强情绪为<span class="diff-hi">' + p.emotions[0].name + '（' + p.emotions[0].score + '）</span>，首要价值为<span class="diff-hi">' + p.values[0].name + '（' + p.values[0].score + '）</span>。');
        add('提示：去成长剧本连续保存“安全港湾”和“严厉烙印”两个档案，对照效果最明显。');
      }
      while (items.length < 3) add('更多差异会在选择两个及以上档案后，依据大五分数与 18×18 有效权重自动生成。');
      return items;
    }

    renderPicker();
    renderResults();
    return {
      destroy: function () { charts.forEach(function (c) { try { c.destroy(); } catch (e) {} }); charts = []; }
    };
  }

  HP.Views.compare = {
    mount: function (section, ctx) {
      this.ctl = renderCompareInto(section, ctx, false);
    },
    unmount: function () {
      if (this.ctl) { try { this.ctl.destroy(); } catch (e) {} this.ctl = null; }
    }
  };
})();
