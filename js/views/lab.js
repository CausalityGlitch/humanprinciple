/* ============================================================
 * views/lab.js —— 心智实验室（Task 5 / Task 6）
 * 三栏：18 刺激台 + 强度/重复控制 ｜ 实时网络画布与工具 ｜
 * 输出仪表 / 检查器 / 最强回路；底部最近经历时间线。
 * 每个视图持有独立 Simulator；变更防抖自动存入 hp-mind-v1:auto。
 * 经典脚本，挂载 HP.Views.lab。
 * ============================================================ */
(function () {
  'use strict';
  var HP = window.HP = window.HP || {};
  HP.Views = HP.Views || {};
  var UI = HP.UI;
  var el = UI.el;

  var REPEAT_CHOICES = [5, 10, 30, 60];
  var SPEED_CHOICES = [{ v: 0.5, label: '慢' }, { v: 1, label: '标准' }, { v: 1.6, label: '快' }];

  function stimGlyphClass(kind) {
    if (kind === 'nurture') return 'kind-nurture';
    if (kind === 'bond') return 'kind-bond';
    if (kind === 'explore') return 'kind-explore';
    return 'kind-stress';
  }

  var LabView = {
    /* ---------------- 生命周期 ---------------- */
    mount: function (section, ctx) {
      var self = this;
      this.ctx = ctx || { query: {} };
      this.alive = true;
      this.selectedIds = {};
      this.rightTab = 'output';
      this.running = false;
      this.cancelFlag = false;
      this.etaScale = 1;
      this.repeatN = 10;
      this.threshold = 0; // 0 = 绘制全部 1792 条边；滑杆调大后硬过滤（进阶项）
      this.showLabels = true;
      this.particlesPaused = false;
      this.meterRefs = {};
      this._timers = [];
      this._busHandler = function () { /* 深度切换由 CSS 接管，保留扩展点 */ };
      HP.bus.on('prefs', this._busHandler);

      // 恢复自动存档，否则开一颗新的婴儿种子
      var restored = null;
      try { restored = HP.Storage.getSlot(HP.Storage.AUTOSAVE_ID); } catch (e) { restored = null; }
      if (restored && restored.network && HP.Storage.validateNetwork(restored.network) === null) {
        var net = HP.Network.deserialize(restored.network);
        this.sim = new HP.Simulator({ network: net, seed: restored.seed || net.seed });
        this.sim.history = Array.isArray(restored.history) ? restored.history.slice() : [];
        this.seed = restored.seed || net.seed;
        this.restoredFromAuto = true;
      } else {
        this.seed = (Math.random() * 0xffffffff) >>> 0;
        this.sim = new HP.Simulator({ seed: this.seed });
        this.restoredFromAuto = false;
      }
      this.startSnapshot = this.sim.net.snapshot();

      section.appendChild(this.buildShell());

      // 网络视图（容器已有确定高度）
      this.networkView = new HP.NetworkView(this.stageEl, {
        network: this.sim.net,
        threshold: this.threshold,
        showLabels: this.showLabels,
        onSelect: function (desc) { self.handleSelect(desc); }
      });
      // buildShell 内首次测量时舞台可能尚未入文档，挂载完成后立即按真实布局再测一次
      if (this._syncStageInsets) this._syncStageInsets();

      this.buildMeters();
      this.renderTimeline();
      this.renderPaths();
      this.updateSelectedCount();
      this.refreshOutcomeFromHistory();

      // 路由深链：focus=neuron:out_joy / stimulus:hug
      var focus = this.ctx.query && this.ctx.query.focus;
      if (focus) this.applyFocus(focus);
    },

    unmount: function () {
      this.alive = false;
      this.cancelFlag = true;
      if (this._repeatWait) { /* 等待循环自行退出 */ }
      (this._timers || []).forEach(function (id) { clearTimeout(id); });
      if (this._stageRO) { try { this._stageRO.disconnect(); } catch (e) {} this._stageRO = null; }
      if (this._onWinResize) { try { window.removeEventListener('resize', this._onWinResize); } catch (e) {} this._onWinResize = null; }
      if (this.networkView) { try { this.networkView.destroy(); } catch (e) {} this.networkView = null; }
      if (this._busHandler) HP.bus.off('prefs', this._busHandler);
      try { HP.Storage.persist(); } catch (e) { /* 忽略落盘异常 */ }
    },

    later: function (fn, ms) {
      var self = this;
      var id = setTimeout(function () {
        if (!self.alive) return;
        fn();
      }, ms);
      this._timers.push(id);
      return id;
    },

    wait: function (ms) {
      var self = this;
      return new Promise(function (resolve) {
        var id = setTimeout(function () { resolve(); }, ms);
        self._timers.push(id);
      });
    },

    /* ---------------- DOM 骨架 ---------------- */
    buildShell: function () {
      var self = this;
      var N = HP.Data.neuro;
      var frag = document.createDocumentFragment();

      frag.appendChild(el('div', { class: 'row row-tight', style: { alignItems: 'flex-end', justifyContent: 'space-between', marginBottom: '14px', flexWrap: 'wrap', gap: '10px' } }, [
        el('div', null, [
          el('div', { class: 'hero-badge', style: { marginBottom: '8px' } }, '心智实验室 · 92 神经元 / 1792 连接'),
          el('h1', { class: 'page-title', style: { margin: '0 0 6px', fontSize: 'clamp(24px,3vw,32px)' } }, '把一次经历，喂给一个会长大的网络'),
          el('p', { class: 'page-sub', style: { margin: 0, maxWidth: '720px' } }, '点选生活刺激并施加，观察 18 路情绪与行为输出、神经元激活和连接权重如何被一次次经历改写。')
        ]),
        el('div', { class: 'row row-tight' }, [
          el('button', { class: 'btn btn-soft btn-sm', onClick: function () { self.saveManualSlot(); } }, '存入成长档案'),
          el('a', { class: 'btn btn-ghost btn-sm', href: '#/growth?tab=compare' }, '去对照')
        ])
      ]));

      var grid = el('div', { class: 'lab-grid' });

      /* ---------- 左栏：刺激台 ---------- */
      var left = el('div', { class: 'lab-col' });
      var stimPanel = el('div', { class: 'card panel panel-pad' });
      this.selectedCountEl = el('span', { class: 'tiny muted tnum' }, '已选 0 个（可多选叠加）');
      stimPanel.appendChild(el('div', { class: 'panel-head' }, [
        el('div', { class: 'panel-title' }, '① 选择生活刺激'),
        this.selectedCountEl
      ]));

      this.stimGridEl = el('div', { class: 'stim-grid', role: 'group', 'aria-label': '18 种生活刺激' });
      N.stimuli.forEach(function (s) {
        var card = el('button', {
          type: 'button', class: 'stim-card', 'data-id': s.id,
          'aria-pressed': 'false', title: s.kidTip || s.name,
          onClick: function () { self.toggleStim(s.id, card); }
        }, [
          el('span', { class: 'stim-glyph ' + stimGlyphClass(s.kind), 'aria-hidden': 'true' }, s.glyph),
          el('span', { class: 'stim-name' }, s.name),
          el('span', { class: 'stim-check', 'aria-hidden': 'true' }, '✓')
        ]);
        self.stimGridEl.appendChild(card);
      });
      stimPanel.appendChild(this.stimGridEl);

      // 强度
      this.intensityVal = el('span', { class: 'tnum small' }, '1.00×');
      this.intensityRange = el('input', {
        class: 'input', type: 'range', min: '0.5', max: '1.5', step: '0.05', value: '1',
        'aria-label': '刺激强度',
        onInput: function (e) {
          var v = parseFloat(e.target.value);
          self.intensityVal.textContent = v.toFixed(2) + '×';
          e.target.style.setProperty('--fill', Math.round((v - 0.5) / 1.0 * 100) + '%');
        }
      });
      this.intensityRange.style.setProperty('--fill', '50%');
      stimPanel.appendChild(el('div', { class: 'field mt16' }, [
        el('div', { class: 'field-label row row-tight', style: { justifyContent: 'space-between' } }, [
          el('span', null, '刺激强度'), this.intensityVal
        ]),
        el('div', { class: 'range-row' }, this.intensityRange)
      ]));

      // 施加
      this.applyBtn = el('button', {
        type: 'button', class: 'btn btn-primary btn-lg btn-block mt12',
        onClick: function () { self.applySelected(1); }
      }, '施加一次经历');
      stimPanel.appendChild(this.applyBtn);

      // 重复
      var repeatSeg = el('div', { class: 'row row-tight', id: 'lab-repeat-seg', role: 'group', 'aria-label': '重复次数' });
      this.repeatBtns = {};
      var repeatBtns = this.repeatBtns;
      REPEAT_CHOICES.forEach(function (n) {
        var b = el('button', {
          type: 'button', class: 'btn btn-sm ' + (n === self.repeatN ? 'btn-primary' : 'btn-soft'),
          onClick: function () {
            self.repeatN = n;
            Object.keys(repeatBtns).forEach(function (k) {
              repeatBtns[k].className = 'btn btn-sm ' + (Number(k) === n ? 'btn-primary' : 'btn-soft');
            });
          }
        }, String(n) + ' 次');
        repeatBtns[n] = b;
        repeatSeg.appendChild(b);
      });
      this.repeatBtn = el('button', {
        type: 'button', class: 'btn btn-warm btn-sm',
        onClick: function () { self.runRepeat(); }
      }, '重复施加');
      var repeatRow = el('div', { class: 'row row-tight mt12', style: { justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' } }, [
        repeatSeg, this.repeatBtn
      ]);
      stimPanel.appendChild(repeatRow);

      this.repeatProgress = el('div', { class: 'repeat-progress', 'aria-live': 'polite' });
      this.repeatBar = UI.progressBar('is-green');
      this.repeatLabel = el('div', { class: 'tiny muted tnum mt8' }, '');
      this.cancelBtn = el('button', { type: 'button', class: 'btn btn-danger-ghost btn-sm mt8', onClick: function () { self.cancelFlag = true; } }, '停止');
      this.repeatProgress.appendChild(el('div', { class: 'row row-tight', style: { alignItems: 'center', gap: '10px' } }, [
        this.repeatBar.bar, this.cancelBtn
      ]));
      this.repeatProgress.appendChild(this.repeatLabel);
      stimPanel.appendChild(this.repeatProgress);

      // 学习速度
      var speedSeg = el('div', { class: 'row row-tight mt12', role: 'group', 'aria-label': '学习速度' });
      this.speedBtns = {};
      SPEED_CHOICES.forEach(function (sp) {
        var b = el('button', {
          type: 'button', class: 'btn btn-sm ' + (sp.v === self.etaScale ? 'btn-soft' : 'btn-ghost'),
          title: '以 ' + sp.v + ' 倍学习率施加后续经历',
          onClick: function () {
            self.etaScale = sp.v;
            SPEED_CHOICES.forEach(function (x) {
              self.speedBtns[x.v].className = 'btn btn-sm ' + (x.v === sp.v ? 'btn-soft' : 'btn-ghost');
            });
          }
        }, sp.label);
        self.speedBtns[sp.v] = b;
        speedSeg.appendChild(b);
      });
      stimPanel.appendChild(el('div', { class: 'field mt12 pro-only' }, [
        el('div', { class: 'field-label' }, '学习速度（作用于接下来的施加）'),
        speedSeg
      ]));

      var savePanel = el('div', { class: 'card panel panel-pad' }, [
        el('div', { class: 'row row-tight', style: { alignItems: 'center', gap: '10px' } }, [
          el('span', { class: 'dot dot-green' }),
          el('div', { class: 'small', style: { lineHeight: 1.6 } }, [
            el('strong', null, '自动保存在本机浏览器'),
            el('div', { class: 'tiny muted' }, '键 hp-mind-v1 · 不上传任何数据；离开页面时立即落盘。')
          ])
        ]),
        el('button', { class: 'btn btn-soft btn-block btn-sm mt12', onClick: function () { self.saveManualSlot(); } }, '另存为手动档案槽（最多 6 个）')
      ]);

      left.appendChild(stimPanel);
      left.appendChild(savePanel);

      /* ---------- 中栏：网络舞台 ---------- */
      var center = el('div', { class: 'lab-col' });
      var stageCard = el('div', { class: 'card', style: { padding: '10px' } });
      this.stageEl = el('div', { class: 'net-stage', role: 'img', 'aria-label': '92 个神经元与 1792 条权重的实时网络' });

      this.pauseBtn = el('button', { type: 'button', class: 'tool-btn', onClick: function () { self.togglePause(); } }, '暂停脉冲');
      this.labelBtn = el('button', { type: 'button', class: 'tool-btn is-active', onClick: function () { self.toggleLabels(); } }, '隐藏名称');
      this.thresholdRange = el('input', {
        type: 'range', min: '0', max: '0.4', step: '0.01', value: String(this.threshold),
        'aria-label': '权重显示阈值',
        style: { width: '96px', accentColor: '#E96A3C' },
        onInput: function (e) {
          self.threshold = parseFloat(e.target.value);
          self.thresholdVal.textContent = self.threshold.toFixed(2);
          if (self.networkView) self.networkView.setThreshold(self.threshold);
        }
      });
      this.thresholdVal = el('span', { class: 'tiny tnum', style: { color: '#5C4A2F', minWidth: '30px' } }, this.threshold.toFixed(2));
      var thresholdBox = el('label', {
        class: 'tool-btn pro-only',
        title: '0 = 显示全部连线（婴儿态是一团细淡的均匀网络）；调大后只保留更强的连线',
        style: { display: 'inline-flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }
      }, [
        el('span', { class: 'tiny' }, '滤线'), this.thresholdRange, this.thresholdVal
      ]);
      this.resetBtn = el('button', { type: 'button', class: 'tool-btn', onClick: function () { self.resetBaby(); } }, '重置婴儿态');
      this.reseedBtn = el('button', { type: 'button', class: 'tool-btn', onClick: function () { self.reseed(); } }, '换种子');

      var toolbar = el('div', { class: 'net-toolbar' }, [
        this.pauseBtn, this.labelBtn, thresholdBox, this.resetBtn, this.reseedBtn
      ]);
      this.stageHint = el('div', { class: 'net-hint' }, '点击神经元或连线查看详情；施加刺激后，粒子会沿变强的通路奔跑');
      this.stageEl.appendChild(toolbar);
      this.stageEl.appendChild(this.stageHint);

      // 网络布局避开顶部悬浮工具条与底部提示胶囊：按实测高度设置画布内留白，
      // 工具条在窄屏换行或窗口缩放后经 ResizeObserver / resize 重新测量。
      var selfLab = this;
      this._syncStageInsets = function () {
        if (!selfLab.networkView || !selfLab.stageEl) return;
        var sr = selfLab.stageEl.getBoundingClientRect();
        var tr = toolbar.getBoundingClientRect();
        var hr = selfLab.stageHint.getBoundingClientRect();
        selfLab.networkView.setLayoutInsets({
          top: Math.max(0, tr.bottom - sr.top) + 10,
          bottom: Math.max(0, sr.bottom - hr.top) + 10
        });
      };
      this._syncStageInsets();
      if (typeof ResizeObserver !== 'undefined') {
        this._stageRO = new ResizeObserver(function () { if (selfLab.alive) selfLab._syncStageInsets(); });
        this._stageRO.observe(toolbar);
        this._stageRO.observe(this.stageHint);
        this._stageRO.observe(this.stageEl);
      }
      this._onWinResize = function () { if (selfLab.alive) selfLab._syncStageInsets(); };
      window.addEventListener('resize', this._onWinResize);

      stageCard.appendChild(this.stageEl);
      center.appendChild(stageCard);

      var legend = el('div', { class: 'card panel-pad row row-tight', style: { gap: '16px', flexWrap: 'wrap' } }, [
        this.legendItem('#E96A3C', '正权重 · 一起增强'),
        this.legendItem('#4C6FFF', '负权重 · 抑制（虚线）'),
        this.legendItem('#E3DED4', '近零连接'),
        el('span', { class: 'spacer' }),
        el('span', { class: 'tiny muted' }, '节点亮度 = 实时激活强度；外圈呼吸光随激活变化')
      ]);
      center.appendChild(legend);

      /* ---------- 右栏：选项卡 ---------- */
      var right = el('div', { class: 'lab-col' });
      var rightCard = el('div', { class: 'card panel' });
      var tabHead = el('div', { class: 'panel-pad', style: { paddingBottom: '0' } });
      var tabs = el('div', { class: 'tabs', role: 'tablist' });
      this.tabBtns = {};
      [['output', '输出仪表'], ['inspector', '检查器'], ['paths', '最强回路']].forEach(function (t) {
        var b = el('button', {
          type: 'button', class: 'tab-btn' + (t[0] === self.rightTab ? ' is-active' : ''),
          role: 'tab', 'aria-selected': t[0] === self.rightTab ? 'true' : 'false',
          onClick: function () { self.switchTab(t[0]); }
        }, t[1]);
        self.tabBtns[t[0]] = b;
        tabs.appendChild(b);
      });
      tabHead.appendChild(tabs);
      rightCard.appendChild(tabHead);

      this.bodyOutput = el('div', { class: 'panel-pad', role: 'tabpanel' });
      this.bodyInspector = el('div', { class: 'panel-pad', role: 'tabpanel', style: { display: 'none' } });
      this.bodyPaths = el('div', { class: 'panel-pad', role: 'tabpanel', style: { display: 'none' } });
      rightCard.appendChild(this.bodyOutput);
      rightCard.appendChild(this.bodyInspector);
      rightCard.appendChild(this.bodyPaths);
      right.appendChild(rightCard);

      // 输出页骨架
      this.outcomeCard = el('div', { class: 'outcome-card' }, [
        el('div', { class: 'outcome-emotion' }, [
          el('span', { class: 'out-glyph', id: 'lab-out-emotion-glyph' }, '·'),
          el('span', { id: 'lab-out-emotion-name' }, '尚未施加经历')
        ]),
        el('div', { class: 'outcome-text', id: 'lab-out-text' }, '从左侧选择一张或多张刺激卡，点击“施加一次经历”，这里会解读网络当下最强烈的情绪与行为倾向。')
      ]);
      this.bodyOutput.appendChild(this.outcomeCard);
      this.meterWrap = el('div', { class: 'mt12' });
      this.bodyOutput.appendChild(this.meterWrap);

      // 检查器默认空态
      this.renderInspector(null);

      // 回路页容器
      this.pathsWrap = el('div');
      this.bodyPaths.appendChild(el('div', { class: 'small muted', style: { marginBottom: '8px', lineHeight: 1.7 } },
        '有效权重 Weff = W3·W2·W1：把三层网络压缩成 18×18 条“输入特征 → 输出”的总通路。点击任意一条，可在网络图中高亮它的三层路径。'));
      this.bodyPaths.appendChild(this.pathsWrap);

      /* ---------- 时间线 ---------- */
      var tlCard = el('div', { class: 'card panel mt16' });
      tlCard.appendChild(el('div', { class: 'panel-head panel-pad', style: { paddingBottom: '4px' } }, [
        el('div', { class: 'panel-title' }, '最近经历时间线'),
        el('span', { class: 'tiny muted tnum' }, '最多显示最近 50 条（历史上限 5000 条）')
      ]));
      this.timelineEl = el('div', { class: 'timeline panel-pad', style: { paddingTop: '4px' }, 'aria-live': 'off' });
      tlCard.appendChild(this.timelineEl);

      grid.appendChild(left);
      grid.appendChild(center);
      grid.appendChild(right);

      frag.appendChild(grid);
      frag.appendChild(tlCard);
      return frag;
    },

    legendItem: function (color, text) {
      return el('span', { class: 'row row-tight tiny muted', style: { gap: '6px' } }, [
        el('span', { style: { width: '18px', height: '4px', borderRadius: '99px', background: color, display: 'inline-block' } }),
        text
      ]);
    },

    /* ---------------- 刺激选择 ---------------- */
    toggleStim: function (id, card) {
      var on = !this.selectedIds[id];
      var count = Object.keys(this.selectedIds).length;
      if (on && count >= 6) {
        UI.toast('一次最多叠加 6 种刺激，可以分多次施加', 'error');
        return;
      }
      if (on) this.selectedIds[id] = true; else delete this.selectedIds[id];
      card.classList.toggle('is-selected', on);
      card.setAttribute('aria-pressed', on ? 'true' : 'false');
      this.updateSelectedCount();
    },

    selectedList: function () { return Object.keys(this.selectedIds); },

    updateSelectedCount: function () {
      if (!this.selectedCountEl) return;
      var n = this.selectedList().length;
      this.selectedCountEl.textContent = '已选 ' + n + ' 个（可多选叠加）';
      this.applyBtn.textContent = n ? '施加一次经历（' + n + ' 种刺激叠加）' : '施加一次经历';
    },

    /* ---------------- 施加经历 ---------------- */
    currentIntensity: function () { return parseFloat(this.intensityRange.value) || 1; },

    applySelected: function (times) {
      var ids = this.selectedList();
      if (!ids.length) {
        UI.toast('请先在左侧点选至少一张刺激卡', 'error');
        return null;
      }
      var entry = null;
      var n = times || 1;
      for (var i = 0; i < n; i++) {
        entry = this.sim.applyExperience({
          stimIds: ids,
          intensity: this.currentIntensity(),
          etaScale: this.etaScale
        });
      }
      this.afterExperience(entry);
      return entry;
    },

    runRepeat: async function () {
      var self = this;
      if (this.running) return;
      var ids = this.selectedList();
      if (!ids.length) { UI.toast('请先选择要重复的刺激', 'error'); return; }
      this.running = true;
      this.cancelFlag = false;
      this.repeatBtn.disabled = true;
      this.applyBtn.disabled = true;
      this.repeatProgress.classList.add('is-running');
      this.repeatBar.set(0);
      var total = this.repeatN;
      var last = null;
      for (var i = 0; i < total; i++) {
        if (!this.alive || this.cancelFlag) break;
        last = this.sim.applyExperience({
          stimIds: ids,
          intensity: this.currentIntensity(),
          etaScale: this.etaScale
        });
        if (i % 2 === 0 || i === total - 1) {
          this.refreshOutputs(last);
          this.renderTimeline();
          this.renderPaths();
        }
        this.repeatBar.set((i + 1) / total);
        this.repeatLabel.textContent = '正在重复 ' + (i + 1) + ' / ' + total + ' · 试次 #' + this.sim.net.trial;
        // 分块让出主线程，保证进度条与画布可响应
        await this.wait(14);
      }
      this.running = false;
      this.repeatBtn.disabled = false;
      this.applyBtn.disabled = false;
      this.repeatProgress.classList.remove('is-running');
      if (last) this.afterExperience(last);
      if (this.cancelFlag) UI.toast('已停止，已完成的重复都保留在网络里', 'success');
      this.scheduleAuto();
    },

    afterExperience: function (entry) {
      this.refreshOutputs(entry);
      this.renderTimeline();
      this.renderPaths();
      this.scheduleAuto();
    },

    scheduleAuto: function () {
      try {
        var slot = HP.Storage.slotFromSimulator(this.sim, { name: '实验室里长大的心智', kind: 'lab' });
        HP.Storage.saveAuto(slot);
      } catch (e) { /* 存档失败不影响实验 */ }
    },

    saveManualSlot: function () {
      try {
        var slot = HP.Storage.slotFromSimulator(this.sim, { name: '实验室档案 ' + new Date().toLocaleString('zh-CN', { hour12: false }), kind: 'lab' });
        var saved = HP.Storage.upsertSlot(slot);
        UI.toast('已存入档案槽（' + saved.trials + ' 次经历），可在成长页对照', 'success');
      } catch (e) {
        UI.toast('保存失败：' + (e && e.message ? e.message : e), 'error');
      }
    },

    /* ---------------- 输出仪表 ---------------- */
    buildMeters: function () {
      var self = this;
      var N = HP.Data.neuro;
      UI.clear(this.meterWrap);
      this.meterRefs = {};
      [['emotion', '情绪输出（9 路）', N.outputGroups.emotion.color], ['action', '行为倾向（9 路）', N.outputGroups.action.color]].forEach(function (group) {
        var gKey = group[0], title = group[1], color = group[2];
        self.meterWrap.appendChild(el('div', { class: 'tiny', style: { fontWeight: 800, color: '#8A7A5F', margin: '10px 0 2px' } }, title));
        N.outputs.filter(function (o) { return o.group === gKey; }).forEach(function (o) {
          var fill = el('div', { class: 'meter-fill', style: { width: '0%', background: color } });
          var val = el('span', { class: 'meter-val tnum' }, '0.00');
          var row = el('div', { class: 'meter-row' }, [
            el('span', { class: 'meter-name', title: o.name }, o.glyph + ' ' + o.name),
            el('div', { class: 'meter-track' }, fill),
            val
          ]);
          self.meterWrap.appendChild(row);
          self.meterRefs[o.id] = { fill: fill, val: val };
        });
      });
    },

    refreshOutcomeFromHistory: function () {
      var h = this.sim.history;
      if (h && h.length) this.refreshOutputs(h[h.length - 1]);
    },

    refreshOutputs: function (entry) {
      if (!entry) return;
      var N = HP.Data.neuro;
      for (var j = 0; j < N.OUTPUT_IDS.length; j++) {
        var id = N.OUTPUT_IDS[j];
        var ref = this.meterRefs[id];
        var v = Math.max(0, Math.min(1, entry.out[j]));
        if (ref) {
          ref.fill.style.width = (v * 100).toFixed(1) + '%';
          ref.val.textContent = v.toFixed(2);
        }
      }
      var emo = N.outputs.filter(function (o) { return o.id === entry.domEmotion; })[0];
      var act = N.outputs.filter(function (o) { return o.id === entry.domAction; })[0];
      if (emo) {
        var g = document.getElementById('lab-out-emotion-glyph');
        var nm = document.getElementById('lab-out-emotion-name');
        var tx = document.getElementById('lab-out-text');
        if (g) g.textContent = emo.glyph;
        if (nm) nm.textContent = '最强烈感受：' + emo.name;
        if (tx && act) {
          tx.textContent = '网络现在最亮的情绪是「' + emo.name + '」，最可能的行为倾向是「' + act.name + '」。' +
            (emo.kid || '') + ' 重复同类经历，相关回路会继续增强。';
        }
      }
    },

    /* ---------------- 检查器 ---------------- */
    switchTab: function (key) {
      this.rightTab = key;
      Object.keys(this.tabBtns).forEach(function (k) {
        var on = k === key;
        this.tabBtns[k].classList.toggle('is-active', on);
        this.tabBtns[k].setAttribute('aria-selected', on ? 'true' : 'false');
      }, this);
      this.bodyOutput.style.display = key === 'output' ? '' : 'none';
      this.bodyInspector.style.display = key === 'inspector' ? '' : 'none';
      this.bodyPaths.style.display = key === 'paths' ? '' : 'none';
    },

    handleSelect: function (desc) {
      this.switchTab('inspector');
      this.renderInspector(desc);
    },

    applyFocus: function (focus) {
      var parts = String(focus).split(':');
      var kind = parts[0], id = parts[1];
      if (kind === 'neuron' && this.networkView) {
        if (this.networkView.highlightNeuron(id)) {
          this.switchTab('inspector');
          this.renderInspector(this.networkView.nodeInfo(id));
        }
      } else if (kind === 'stimulus' && id) {
        var card = this.stimGridEl && this.stimGridEl.querySelector('.stim-card[data-id="' + id + '"]');
        if (card && !this.selectedIds[id]) this.toggleStim(id, card);
        var stim = HP.Data.neuro.stimulusById[id];
        if (stim) UI.toast('已为你预选刺激：' + stim.name, 'success', 1800);
      }
    },

    renderInspector: function (desc) {
      var box = this.bodyInspector;
      UI.clear(box);
      if (!desc) {
        box.appendChild(el('div', { class: 'inspector-empty' }, [
          el('div', { class: 'ins-glyph' }, '🔍'),
          el('div', { style: { fontWeight: 800, color: '#6B5B3E', marginBottom: '6px' } }, '点一点网络里的神经元或连线'),
          el('div', { class: 'small' }, '这里会显示它的名称、科普讲解、进阶机制、当前激活与权重数值。')
        ]));
        return;
      }

      if (desc.type === 'neuron') {
        box.appendChild(this.neuronDetail(desc));
      } else if (desc.type === 'edge') {
        box.appendChild(this.edgeDetail(desc));
      }
    },

    detailRow: function (k, v, cls) {
      return el('div', { class: 'detail-row' }, [
        el('span', { class: 'k' }, k),
        el('span', { class: 'v ' + (cls || '') }, v)
      ]);
    },

    neuronDetail: function (d) {
      var N = HP.Data.neuro;
      var node = this.networkView.pos.get(d.id);
      var act = 0;
      if (this.sim.net.sm && node) {
        if (d.layer === 0) act = this.sim.net.sm.x[d.index];
        else if (d.layer === 1) act = this.sim.net.sm.h1[d.index];
        else if (d.layer === 2) act = this.sim.net.sm.h2[d.index];
        else act = this.sim.net.sm.o[d.index];
      }
      var wrap = el('div');
      var head = el('div', { class: 'row row-tight', style: { gap: '12px', alignItems: 'center', marginBottom: '10px' } }, [
        el('span', {
          class: 'out-glyph', 'aria-hidden': 'true',
          style: { width: '48px', height: '48px', borderRadius: '15px', fontSize: '24px', display: 'grid', placeItems: 'center', background: '#FFF2DF', border: '1px solid #F3D3AE' }
        }, d.glyph || '隐'),
        el('div', null, [
          el('div', { style: { fontSize: '17px', fontWeight: 900, color: 'var(--ink)' } }, d.name),
          el('div', { class: 'tiny muted mt8' }, d.kind === 'hidden' ? '隐藏层神经元' : (d.data && d.data.group ? (N[d.kind === 'input' ? 'inputGroups' : 'outputGroups'][d.data.group] || {}).name : ''))
        ])
      ]);
      wrap.appendChild(head);

      wrap.appendChild(this.detailRow('当前激活', Number(act || 0).toFixed(4), 'tnum'));
      wrap.appendChild(this.detailRow('所在层', ['输入层（18）', '隐藏层 1（28）', '隐藏层 2（28）', '输出层（18）'][d.layer]));
      wrap.appendChild(this.detailRow('编号', String(d.index + 1)));

      if (d.data && d.data.kid) {
        wrap.appendChild(el('div', { class: 'explain-box explain-kid mt12' }, d.data.kid));
      } else if (d.kid) {
        wrap.appendChild(el('div', { class: 'explain-box explain-kid mt12' }, d.kid));
      }
      if (d.data && d.data.advanced) {
        wrap.appendChild(el('div', { class: 'explain-box pro-only mt12' }, [
          el('div', { class: 'tiny', style: { fontWeight: 900, marginBottom: '4px', color: '#4C6FFF' } }, '进阶原理'),
          d.data.advanced
        ]));
      }
      if (d.data && d.data.ai) {
        wrap.appendChild(el('div', { class: 'explain-box pro-only mt8', style: { background: '#F1F4FF', borderColor: '#D8E0FF' } }, [
          el('div', { class: 'tiny', style: { fontWeight: 900, marginBottom: '4px', color: '#4C6FFF' } }, '与人工智能的对照'),
          d.data.ai
        ]));
      }
      if (d.kind === 'hidden') {
        wrap.appendChild(el('div', { class: 'explain-box pro-only mt12' },
          '隐藏层不直接接触外界输入或输出，它把多种输入加权组合后经 Tanh 非线性传递；第 2 隐藏层进一步组合出更抽象的特征。本网络两层各 28 个神经元，层间全连接。'));
      }
      return wrap;
    },

    edgeDetail: function (d) {
      var N = HP.Data.neuro;
      var names = this.edgeNames(d);
      var delta = null;
      if (this.sim.net.lastDelta && this.sim.net.lastDelta[d.layer]) {
        var row = this.sim.net.lastDelta[d.layer][d.row];
        if (row) delta = row[d.col];
      }
      var wrap = el('div');
      wrap.appendChild(el('div', { style: { fontSize: '15px', fontWeight: 900, marginBottom: '8px', lineHeight: 1.5 } },
        names.from + ' → ' + names.to));
      wrap.appendChild(this.detailRow('所在矩阵', d.layer + '（' + ({ W1: '输入→隐1', W2: '隐1→隐2', W3: '隐2→输出' })[d.layer] + '）'));
      wrap.appendChild(this.detailRow('当前权重 w', (d.weight >= 0 ? '+' : '') + Number(d.weight).toFixed(4), 'tnum ' + (d.weight >= 0 ? 'w-pos' : 'w-neg')));
      wrap.appendChild(this.detailRow('最近一次 Δw', delta == null ? '—' : (delta >= 0 ? '+' : '') + Number(delta).toFixed(5), 'tnum'));
      wrap.appendChild(el('div', { class: 'explain-box explain-kid mt12' },
        d.weight >= 0
          ? '这是一条兴奋性连接：两端越常一起活跃，它就越粗，信号越容易从「' + names.from + '」传到「' + names.to + '」。'
          : '这是一条抑制性连接：上游活跃时会压低下游的激活；负权重让网络学会“此消彼长”的辨别。'));
      wrap.appendChild(el('div', { class: 'tiny muted mt12' }, '提示：三层总通路请切换到“最强回路”页点击条目高亮。'));
      return wrap;
    },

    edgeNames: function (d) {
      var N = HP.Data.neuro;
      if (d.layer === 'W1') {
        return { from: N.inputs[d.col].name, to: '隐1·' + (d.row + 1) };
      }
      if (d.layer === 'W2') {
        return { from: '隐1·' + (d.col + 1), to: '隐2·' + (d.row + 1) };
      }
      return { from: '隐2·' + (d.col + 1), to: N.outputs[d.row].name };
    },

    /* ---------------- 最强回路 ---------------- */
    renderPaths: function () {
      if (!this.pathsWrap || !this.sim) return;
      var N = HP.Data.neuro;
      var W = this.sim.net.effectiveWeights(); // 18×18，行=输出 j，列=输入 i
      var all = [];
      for (var j = 0; j < 18; j++) {
        for (var i = 0; i < 18; i++) all.push({ i: i, j: j, w: W[j][i] });
      }
      var pos = all.slice().sort(function (a, b) { return b.w - a.w; }).slice(0, 8);
      var neg = all.slice().sort(function (a, b) { return a.w - b.w; }).slice(0, 8);

      var self = this;
      UI.clear(this.pathsWrap);
      var mk = function (entry, rank, positive) {
        var inp = N.inputs[entry.i], out = N.outputs[entry.j];
        var item = el('button', {
          type: 'button', class: 'path-item', style: { width: '100%', textAlign: 'left', cursor: 'pointer', font: 'inherit', border: '0', background: 'transparent' },
          title: '在网络中高亮这条三层通路',
          onClick: function () {
            var r = self.networkView.highlightPath(inp.id, out.id);
            if (r) UI.toast('已高亮最强路径：' + inp.name + ' → ' + out.name + '（隐层节点 ' + (r.h1 + 1) + '/' + (r.h2 + 1) + '）', 'success', 2200);
          }
        }, [
          el('span', { class: 'path-rank' }, String(rank)),
          el('span', { class: 'path-main' }, [
            el('span', { class: 'path-sub', style: { display: 'block', marginBottom: '2px' } }, inp.glyph + ' ' + inp.name + '  →  ' + out.glyph + ' ' + out.name),
            el('span', { class: 'path-sub' }, (out.group === 'emotion' ? '情绪' : '行为') + ' · 有效权重')
          ]),
          el('span', { class: 'path-w tnum ' + (positive ? 'w-pos' : 'w-neg') }, (entry.w >= 0 ? '+' : '') + entry.w.toFixed(2))
        ]);
        return item;
      };

      this.pathsWrap.appendChild(el('div', { class: 'tiny mt8', style: { fontWeight: 900, color: '#2F7D5B' } }, '最强兴奋通路 Top 8'));
      pos.forEach(function (e, idx) { self.pathsWrap.appendChild(mk(e, idx + 1, true)); });
      this.pathsWrap.appendChild(el('div', { class: 'tiny mt12', style: { fontWeight: 900, color: '#4C6FFF' } }, '最强抑制通路 Top 8'));
      neg.forEach(function (e, idx) { self.pathsWrap.appendChild(mk(e, idx + 1, false)); });
    },

    /* ---------------- 时间线 ---------------- */
    renderTimeline: function () {
      if (!this.timelineEl || !this.sim) return;
      var N = HP.Data.neuro;
      var h = this.sim.history.slice(-50).reverse();
      UI.clear(this.timelineEl);
      if (!h.length) {
        this.timelineEl.appendChild(el('div', { class: 'empty-state', style: { padding: '22px 10px' } }, [
          el('div', { class: 'empty-glyph' }, '历'),
          el('p', { class: 'small muted' }, '还没有经历记录。施加第一次刺激后，这里会留下每一笔。')
        ]));
        return;
      }
      h.forEach(function (e) {
        var glyphs = e.stimIds.map(function (id) {
          var s = N.stimulusById[id];
          return s ? s.glyph : '?';
        }).join(' ');
        var names = e.stimIds.map(function (id) {
          var s = N.stimulusById[id];
          return s ? s.name : id;
        }).join('、');
        var emoIdx = e.domEmotion ? N.outputIndex[e.domEmotion] : 0;
        var actIdx = e.domAction ? N.outputIndex[e.domAction] : 9;
        var emo = N.outputs[emoIdx == null ? 0 : emoIdx];
        var act = N.outputs[actIdx == null ? 9 : actIdx];
        var rewardCls = e.reward > 0.05 ? 'pos' : (e.reward < -0.05 ? 'neg' : 'zero');
        var rewardTxt = (e.reward > 0 ? '+' : '') + Number(e.reward).toFixed(2);
        this.timelineEl.appendChild(el('div', { class: 'tl-item' }, [
          el('div', { class: 'tl-seq' }, '#' + e.seq),
          el('div', null, [
            el('div', { class: 'tl-glyphs', title: names, html: glyphs + ' <span class="tiny muted" style="font-weight:600">' + UI.esc(names) + '</span>' }),
            el('div', { class: 'tl-meta' },
              (emo ? emo.name : '—') + ' / ' + (act ? act.name : '—') + ' · ' + e.ageStage + ' · 强度 ' + Number(e.intensity).toFixed(2))
          ]),
          el('div', { class: 'tl-reward ' + rewardCls }, rewardTxt)
        ]));
      }, this);
    },

    /* ---------------- 工具栏动作 ---------------- */
    togglePause: function () {
      this.particlesPaused = !this.particlesPaused;
      if (this.networkView) this.networkView.setPaused(this.particlesPaused);
      this.pauseBtn.textContent = this.particlesPaused ? '继续脉冲' : '暂停脉冲';
      this.pauseBtn.classList.toggle('is-active', this.particlesPaused);
    },

    toggleLabels: function () {
      this.showLabels = !this.showLabels;
      if (this.networkView) this.networkView.setShowLabels(this.showLabels);
      this.labelBtn.textContent = this.showLabels ? '隐藏名称' : '显示名称';
      this.labelBtn.classList.toggle('is-active', this.showLabels);
    },

    resetBaby: function () {
      var self = this;
      UI.confirm('将网络权重复位为本次进入实验室时的婴儿态，并清空当前经历时间线（已存入档案槽的记录不受影响）。确定吗？', {
        title: '重置为婴儿态', okText: '复位', danger: true
      }).then(function (ok) {
        if (!ok || !self.alive) return;
        self.sim.net.restore(self.startSnapshot);
        try { self.sim.net.forward(new Array(18).fill(0)); } catch (e) {}
        self.sim.history = [];
        self.sim.curve = [];
        self.sim.cursor = 0;
        self.sim.ageStage = 'baby';
        self.sim.ageYears = 0;
        if (self.networkView) self.networkView.setNetwork(self.sim.net);
        self.buildMeters();
        self.renderTimeline();
        self.renderPaths();
        self.switchTab('output');
        UI.toast('已回到初始婴儿网络', 'success');
        self.scheduleAuto();
      });
    },

    reseed: function () {
      var self = this;
      UI.confirm('换一颗随机种子会得到另一个不同的婴儿网络，当前未另存的成长将被替换。确定吗？', {
        title: '换一颗种子', okText: '换种子', danger: true
      }).then(function (ok) {
        if (!ok || !self.alive) return;
        self.seed = (Math.random() * 0xffffffff) >>> 0;
        self.sim = new HP.Simulator({ seed: self.seed });
        self.startSnapshot = self.sim.net.snapshot();
        if (self.networkView) self.networkView.setNetwork(self.sim.net);
        self.selectedIds = {};
        self.stageEl.querySelectorAll('.stim-card.is-selected').forEach(function (c) {
          c.classList.remove('is-selected'); c.setAttribute('aria-pressed', 'false');
        });
        self.updateSelectedCount();
        self.buildMeters();
        self.renderTimeline();
        self.renderPaths();
        self.switchTab('output');
        UI.toast('新种子：' + self.seed, 'success');
        self.scheduleAuto();
      });
    }
  };

  HP.Views.lab = LabView;
})();
