/* ============================================================
 * views/experiments.js —— 经典实验课（Task 7 / AC-5）
 * 列表页：巴甫洛夫 / 小毛兔两张课程卡
 * 运行页：舞台（当前步骤讲解 + 阶段圆点）｜ 阶段曲线 + 试次表 ｜
 *         讲解/伦理/总结深链；支持上一步、下一步、自动播放、重置。
 * 经典脚本，挂载 HP.Views.experiments。
 * ============================================================ */
(function () {
  'use strict';
  var HP = window.HP = window.HP || {};
  HP.Views = HP.Views || {};
  var UI = HP.UI;
  var el = UI.el;

  var PHASE_COLORS = {
    intro: 'rgba(183,169,143,0.16)',
    baseline: 'rgba(76,111,255,0.12)',
    build: 'rgba(224,165,46,0.14)',
    acquisition: 'rgba(233,106,60,0.13)',
    extinction: 'rgba(139,111,232,0.13)',
    recovery: 'rgba(76,175,125,0.14)',
    pretest: 'rgba(76,111,255,0.12)',
    conditioning: 'rgba(217,102,81,0.13)',
    posttest: 'rgba(233,106,60,0.13)',
    discrimination: 'rgba(76,175,125,0.14)',
    summary: 'rgba(107,91,140,0.14)'
  };
  var PHASE_GLYPH = {
    bell: '铃', rabbit: '兔', similar: '偶', dissimilar: '车'
  };
  var SPEEDS = [{ v: 1500, label: '慢' }, { v: 950, label: '标准' }, { v: 500, label: '快' }];

  var ExperimentsView = {
    /* ---------------- 生命周期 ---------------- */
    mount: function (section, ctx) {
      this.ctx = ctx || { params: {} };
      this.alive = true;
      this.autoTimer = 0;
      this.autoPlaying = false;
      this.speed = 950;
      this.chart = null;
      this.runner = null;

      var id = this.ctx.params && this.ctx.params.id;
      if (id && HP.Data.learn.experiments[id]) {
        this.expId = id;
        section.appendChild(this.buildRunner(id));
        this.initRunner(id);
      } else if (id) {
        section.appendChild(this.buildUnknown(id));
      } else {
        section.appendChild(this.buildList());
      }
    },

    unmount: function () {
      this.alive = false;
      this.stopAuto();
      if (this.chart) { try { this.chart.destroy(); } catch (e) {} this.chart = null; }
      this.runner = null;
    },

    /* ---------------- 列表页 ---------------- */
    buildList: function () {
      var self = this;
      var frag = document.createDocumentFragment();
      frag.appendChild(el('div', { style: { marginBottom: '20px' } }, [
        el('div', { class: 'hero-badge', style: { marginBottom: '10px' } }, '经典实验课 · 分步可复现'),
        el('h1', { class: 'page-title', style: { margin: '0 0 8px', fontSize: 'clamp(24px,3vw,34px)' } }, '在安全的数字世界里，亲历学习发生的瞬间'),
        el('p', { class: 'page-sub', style: { margin: 0, maxWidth: '760px' } }, '每一课都由固定随机种子驱动：你点的每一步都和自动化自测跑的是同一套数值。先猜结果，再看曲线。')
      ]));

      var grid = el('div', { class: 'exp-card-grid' });
      HP.Data.learn.experimentOrder.forEach(function (eid) {
        var exp = HP.Data.learn.experiments[eid];
        var card = el('article', {
          class: 'exp-card', role: 'link', tabindex: '0',
          'aria-label': '进入实验：' + exp.name,
          onClick: function () { HP.Router.go('#/experiments/' + eid); },
          onKeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); HP.Router.go('#/experiments/' + eid); } }
        }, [
          el('div', { class: 'exp-illus', style: { background: 'linear-gradient(150deg,' + exp.accent + '33,' + exp.accent + '11)', color: exp.accent } }, exp.glyph),
          el('h3', null, exp.name),
          el('p', null, exp.intro.length > 120 ? exp.intro.slice(0, 118) + '…' : exp.intro),
          el('div', { class: 'exp-meta' }, [
            el('span', { class: 'chip chip-outline' }, '约 ' + exp.minutes + ' 分钟'),
            el('span', { class: 'chip chip-outline' }, '观察指标：' + exp.measureLabel),
            el('span', { class: 'chip chip-warm' }, '开始 →')
          ])
        ]);
        grid.appendChild(card);
      });
      frag.appendChild(grid);

      frag.appendChild(el('div', { class: 'card panel-pad mt24', style: { lineHeight: 1.9 } }, [
        el('div', { style: { fontWeight: 900, marginBottom: '6px' } }, '为什么用“简化神经网络”复刻经典实验？'),
        el('p', { class: 'small muted', style: { margin: 0 } }, '真实心理学实验涉及动物与人类被试，历史方法也有其伦理背景。这里用 92 个神经元的数值模型演示可复现的学习原理：习得、消退、自然恢复与情绪泛化。它是科普模型，不是任何真实生命的完整模拟；每课结尾都标注了边界与现代视角。')
      ]));
      return frag;
    },

    buildUnknown: function (id) {
      return el('div', { class: 'empty-state card', style: { margin: '30px auto', maxWidth: '560px', padding: '40px' } }, [
        el('div', { class: 'empty-glyph' }, '？'),
        el('h3', null, '没有这节实验课：' + id),
        el('p', { class: 'muted' }, '实验课目前有巴甫洛夫铃声与小毛兔泛化两课。'),
        el('a', { class: 'btn btn-primary mt12', href: '#/experiments' }, '回到实验课列表')
      ]);
    },

    /* ---------------- 运行页骨架 ---------------- */
    buildRunner: function (id) {
      var self = this;
      var exp = HP.Data.learn.experiments[id];
      var frag = document.createDocumentFragment();

      frag.appendChild(el('div', { class: 'row row-tight', style: { alignItems: 'center', gap: '10px', marginBottom: '14px', flexWrap: 'wrap' } }, [
        el('a', { class: 'btn btn-ghost btn-sm', href: '#/experiments' }, '← 全部实验'),
        el('div', null, [
          el('h1', { class: 'page-title', style: { margin: 0, fontSize: 'clamp(20px,2.4vw,28px)' } }, exp.glyph + ' ' + exp.name),
          el('div', { class: 'tiny muted mt8' }, exp.measureLabel + ' · 固定种子 ' + exp.seed + ' · 每一步都可复现')
        ])
      ]));

      var layout = el('div', { class: 'exp-layout' });

      /* 左：舞台 + 控制 */
      var left = el('div', null);
      this.stageGlyphEl = el('div', { class: 'stage-glyph', id: 'exp-stage-glyph' }, exp.glyph);
      this.stageNameEl = el('div', { class: 'stage-name', id: 'exp-stage-name' }, '实验准备');
      this.stageTagEl = el('div', { class: 'stage-tag', id: 'exp-stage-tag' }, '点击“下一步”开始');
      this.dotsEl = el('div', { class: 'stage-dots', id: 'exp-stage-dots' });
      exp.phases.forEach(function (p, idx) {
        self.dotsEl.appendChild(el('span', { class: 'sd', title: p.name, 'data-phase': p.id }));
      });
      var stage = el('div', { class: 'stage-screen', 'aria-live': 'polite' }, [
        el('div', { class: 'stage-inner' }, [this.stageGlyphEl, this.stageNameEl, this.stageTagEl]),
        this.dotsEl
      ]);
      left.appendChild(stage);

      this.prevBtn = el('button', { type: 'button', class: 'btn btn-ghost', onClick: function () { self.stepPrev(); } }, '上一步');
      this.nextBtn = el('button', { type: 'button', class: 'btn btn-primary', onClick: function () { self.advanceBeat(); } }, '下一步');
      this.playBtn = el('button', { type: 'button', class: 'btn btn-warm', onClick: function () { self.toggleAuto(); } }, '自动播放');
      this.resetBtn = el('button', { type: 'button', class: 'btn btn-soft', onClick: function () { self.resetExperiment(); } }, '重置');
      var speedSeg = el('div', { class: 'row row-tight', role: 'group', 'aria-label': '播放速度' });
      SPEEDS.forEach(function (sp) {
        var b = el('button', {
          type: 'button', class: 'btn btn-sm ' + (sp.v === self.speed ? 'btn-primary' : 'btn-ghost'),
          onClick: function () {
            self.speed = sp.v;
            Array.prototype.forEach.call(speedSeg.children, function (cb, i2) {
              cb.className = 'btn btn-sm ' + (SPEEDS[i2].v === sp.v ? 'btn-primary' : 'btn-ghost');
            });
          }
        }, sp.label);
        speedSeg.appendChild(b);
      });
      left.appendChild(el('div', { class: 'exp-controls' }, [this.prevBtn, this.nextBtn, this.playBtn, this.resetBtn, speedSeg]));

      // 当前讲解卡
      this.sayCard = el('div', { class: 'card panel-pad mt16', 'aria-live': 'polite' }, [
        el('div', { class: 'tiny', style: { fontWeight: 900, color: exp.accent, marginBottom: '6px' }, id: 'exp-beat-label' }, '课前说明'),
        el('div', { class: 'small', id: 'exp-say', style: { lineHeight: 1.9 } }, exp.intro)
      ]);
      left.appendChild(this.sayCard);

      /* 中：图表 + 表 */
      var center = el('div', { class: 'card panel panel-pad' });
      center.appendChild(el('div', { class: 'panel-head' }, [
        el('div', { class: 'panel-title' }, '反应曲线（' + exp.measureLabel + '，0–1）'),
        el('span', { class: 'tiny muted tnum', id: 'exp-chart-count' }, '0 个探测点')
      ]));
      this.chartCanvas = el('canvas', { id: 'exp-chart', 'aria-label': exp.name + '反应曲线' });
      center.appendChild(el('div', { class: 'chart-box' }, [this.chartCanvas]));
      center.appendChild(el('div', { class: 'chart-legend' }, [
        el('span', { class: 'legend-key' }, [el('span', { class: 'legend-line', style: { background: exp.accent } }), exp.measureLabel]),
        el('span', { class: 'legend-key' }, [el('span', { class: 'legend-line', style: { background: '#C9B997' } }), '背景色带 = 实验阶段'])
      ]));
      center.appendChild(el('div', { class: 'tiny mt12', style: { fontWeight: 800, color: '#8A7A5F' } }, '试次记录'));
      this.tableWrap = el('div', { class: 'trial-table-wrap mt8' });
      this.renderTable([]);
      center.appendChild(this.tableWrap);

      /* 右：伦理 + 总结 + 深链 */
      var right = el('div', { class: 'lab-col' });
      right.appendChild(el('div', { class: 'card panel-pad' }, [
        el('div', { style: { fontWeight: 900, marginBottom: '8px' } }, '这节课的边界'),
        el('p', { class: 'small muted', style: { margin: 0, lineHeight: 1.9 } }, exp.ethicsNote)
      ]));
      this.summarySlot = el('div');
      right.appendChild(this.summarySlot);
      right.appendChild(el('div', { class: 'card panel-pad' }, [
        el('div', { style: { fontWeight: 900, marginBottom: '10px' } }, '亲手验证'),
        el('a', { class: 'btn btn-primary btn-block btn-sm', href: '#/lab' }, '去实验室施加刺激'),
        el('a', { class: 'btn btn-soft btn-block btn-sm mt8', href: '#/map/node/classical_conditioning' }, '知识地图：经典条件反射'),
        id === 'rabbit'
          ? el('a', { class: 'btn btn-soft btn-block btn-sm mt8', href: '#/map/node/generalization_discrimination' }, '知识地图：泛化与分化')
          : el('a', { class: 'btn btn-soft btn-block btn-sm mt8', href: '#/map/node/extinction_recovery' }, '知识地图：消退与恢复')
      ]));

      layout.appendChild(left);
      layout.appendChild(center);
      layout.appendChild(right);
      frag.appendChild(layout);
      return frag;
    },

    /* ---------------- 运行器初始化 ---------------- */
    initRunner: function (id) {
      this.runner = new HP.ExperimentRunner(id);
      this.history = []; // 已呈现的节拍快照 {label, say, glyph, phase, phaseName, record}
      this.renderDots(null);
      this.chart = new HP.Viz.LineChart(this.chartCanvas, {
        labels: [],
        series: [{ name: this.runner.exp.measureLabel, color: this.runner.exp.accent, values: [], dots: true, width: 2.6 }],
        bands: [],
        cursor: null,
        yMin: 0, yMax: 1, yTicks: 5,
        height: 270,
        formatY: function (v) { return v.toFixed(1); }
      });
      this.updateNavButtons();
    },

    /* 一拍：info 走一步；否则执行到产生新探测记录（或结束）为止 */
    advanceBeat: function () {
      if (!this.runner || this.runner.finished) return;
      var r = this.runner;
      var first = r.steps[r.cursor];
      var beat = { label: '', say: '', glyph: this.runner.exp.glyph, phase: first.phase, phaseName: first.phaseName, record: null };

      if (first.kind === 'info') {
        var ret0 = r.next();
        if (!ret0) return;
        beat.say = ret0.step.say || '';
        beat.label = ret0.step.phaseName || '讲解';
        beat.phase = ret0.step.phase;
        beat.phaseName = ret0.step.phaseName;
      } else {
        var guard = 0;
        var lastRet = null;
        var firstSay = first.say || '';
        while (r.cursor < r.steps.length && guard < 10000) {
          var peek = r.steps[r.cursor];
          // 到达下一个讲解步就停，把它留给下一拍
          if (peek.kind === 'info') break;
          var ret = r.next();
          guard++;
          if (!ret) break;
          lastRet = ret;
          if (ret.record) { beat.record = ret.record; break; }
        }
        if (beat.record) {
          beat.label = beat.record.label;
          beat.phase = beat.record.phase;
          beat.phaseName = beat.record.phaseName;
          beat.glyph = PHASE_GLYPH[this.probeKeyOf(beat.record)] || this.glyphFromStep(lastRet && lastRet.step) || this.runner.exp.glyph;
          beat.say = (lastRet && lastRet.step && lastRet.step.say) ? lastRet.step.say : firstSay;
        } else if (lastRet) {
          beat.phase = lastRet.step.phase;
          beat.phaseName = lastRet.step.phaseName;
          beat.label = lastRet.step.phaseName;
          beat.say = lastRet.step.say || firstSay;
          beat.glyph = this.glyphFromStep(lastRet.step) || this.runner.exp.glyph;
        } else {
          beat.say = firstSay;
          beat.label = first.phaseName;
        }
      }

      this.history.push(beat);
      this.presentBeat(beat);
      this.refreshChart();
      this.renderTable(r.records);
      this.renderDots(beat.phase);
      this.updateNavButtons();
      if (r.finished) this.renderSummary();
    },

    probeKeyOf: function (rec) {
      // 记录标签里包含的命名探测线索（仅用于舞台字章）
      if (rec.label.indexOf('毛绒兔') >= 0) return 'rabbit';
      if (rec.label.indexOf('相似') >= 0 || rec.label.indexOf('玩偶') >= 0) return 'similar';
      if (rec.label.indexOf('火车') >= 0) return 'dissimilar';
      if (rec.label.indexOf('铃') >= 0) return 'bell';
      return '';
    },

    glyphFromStep: function (step) {
      if (!step) return null;
      if (step.probe && PHASE_GLYPH[step.probe]) return PHASE_GLYPH[step.probe];
      if (step.present && step.present.length) {
        for (var i = 0; i < step.present.length; i++) {
          var p = step.present[i];
          if (typeof p === 'string' && HP.Data.neuro.stimulusById[p]) return HP.Data.neuro.stimulusById[p].glyph;
          if (PHASE_GLYPH[p]) return PHASE_GLYPH[p];
        }
      }
      return null;
    },

    presentBeat: function (beat) {
      if (!this.alive) return;
      // 重新触发字章动画
      var g = this.stageGlyphEl;
      g.textContent = beat.glyph || this.runner.exp.glyph;
      g.style.animation = 'none';
      void g.offsetWidth;
      g.style.animation = '';
      this.stageNameEl.textContent = beat.phaseName || beat.label;
      this.stageTagEl.textContent = beat.record
        ? beat.label + ' · ' + this.runner.exp.measureLabel + ' ' + beat.record.value.toFixed(3)
        : beat.label;
      document.getElementById('exp-beat-label').textContent = beat.label || '本步讲解';
      document.getElementById('exp-say').textContent = beat.say || '（这一步没有额外讲解，点击“下一步”继续。）';
    },

    refreshChart: function () {
      if (!this.chart || !this.runner) return;
      var recs = this.runner.records;
      var labels = recs.map(function (r) { return r.label; });
      var values = recs.map(function (r) { return r.value; });
      var bands = this.buildBands(recs);
      this.chart.update({
        labels: labels,
        series: [{ name: this.runner.exp.measureLabel, color: this.runner.exp.accent, values: values, dots: true, width: 2.6 }],
        bands: bands,
        cursor: recs.length ? recs.length - 1 : null
      });
      var cnt = document.getElementById('exp-chart-count');
      if (cnt) cnt.textContent = recs.length + ' 个探测点';
    },

    buildBands: function (recs) {
      var bands = [];
      var i = 0;
      while (i < recs.length) {
        var ph = recs[i].phase;
        var j = i;
        while (j + 1 < recs.length && recs[j + 1].phase === ph) j++;
        if (j - i + 1 >= 2) {
          bands.push({ from: i, to: j, color: PHASE_COLORS[ph] || 'rgba(180,160,120,0.10)', label: j - i + 1 >= 3 ? recs[i].phaseName.replace(/^[①②③④⑤]\s*/, '') : '', labelColor: 'rgba(107,88,58,0.72)' });
        }
        i = j + 1;
      }
      return bands;
    },

    renderTable: function (recs) {
      if (!this.tableWrap) return;
      UI.clear(this.tableWrap);
      if (!recs.length) {
        this.tableWrap.appendChild(el('div', { class: 'tiny muted', style: { padding: '14px', textAlign: 'center' } }, '探测记录会出现在这里'));
        return;
      }
      var table = el('table', { class: 'data-table' });
      table.appendChild(el('thead', null, el('tr', null, [
        el('th', null, '#'), el('th', null, '阶段'), el('th', null, '探测标签'), el('th', { style: { textAlign: 'right' } }, '数值')
      ])));
      var tbody = el('tbody');
      recs.forEach(function (r, idx) {
        var tr = el('tr', idx === recs.length - 1 ? { style: { background: 'rgba(245,181,68,0.10)' } } : null, [
          el('td', { class: 'tnum tiny muted' }, String(r.n)),
          el('td', { class: 'tiny' }, r.phaseName),
          el('td', { class: 'small' }, r.label),
          el('td', { class: 'tnum', style: { textAlign: 'right', fontWeight: 800 } }, r.value.toFixed(4))
        ]);
        tbody.appendChild(tr);
      });
      table.appendChild(tbody);
      this.tableWrap.appendChild(table);
      this.tableWrap.scrollTop = this.tableWrap.scrollHeight;
    },

    renderDots: function (currentPhase) {
      if (!this.dotsEl || !this.runner) return;
      var phaseIds = this.runner.exp.phases.map(function (p) { return p.id; });
      var curIdx = currentPhase ? phaseIds.indexOf(currentPhase) : -1;
      var cursorPhase = this.runner.finished ? phaseIds.length - 1 : (this.runner.steps[this.runner.cursor] || {}).phase;
      if (curIdx < 0 && cursorPhase) curIdx = phaseIds.indexOf(cursorPhase);
      Array.prototype.forEach.call(this.dotsEl.children, function (dot, i) {
        dot.classList.toggle('is-done', curIdx >= 0 && i < curIdx);
        dot.classList.toggle('is-current', i === curIdx);
      });
    },

    updateNavButtons: function () {
      if (!this.runner) return;
      var finished = this.runner.finished;
      this.nextBtn.disabled = finished;
      this.nextBtn.textContent = finished ? '实验已完成' : '下一步';
      this.prevBtn.disabled = this.history.length === 0;
      this.playBtn.textContent = this.autoPlaying ? '暂停自动' : (finished ? '重播本课' : '自动播放');
    },

    /* 上一步：回退一个节拍。Runner 不支持逆运算，因此用固定种子重建并重放到历史长度 */
    stepPrev: function () {
      if (!this.runner || !this.history.length) return;
      this.stopAuto();
      this.history.pop();
      var target = this.history.length;
      this.runner.reset();
      this.advanceSilent(target);
      // 重建呈现
      if (target === 0) {
        this.resetStageToIntro();
      } else {
        var beat = this.history[target - 1];
        this.presentBeat(beat);
        this.renderDots(beat.phase);
      }
      this.refreshChart();
      this.renderTable(this.runner.records);
      this.clearSummary();
      this.updateNavButtons();
    },

    /* 无呈现地推进 k 个节拍（用于上一步重建） */
    advanceSilent: function (beats) {
      for (var b = 0; b < beats; b++) {
        if (this.runner.finished) break;
        var r = this.runner;
        var first = r.steps[r.cursor];
        if (!first) break;
        if (first.kind === 'info') { r.next(); continue; }
        var guard = 0;
        while (r.cursor < r.steps.length && guard < 10000) {
          var peek = r.steps[r.cursor];
          if (peek.kind === 'info') break;
          var ret = r.next();
          guard++;
          if (!ret) break;
          if (ret.record) break;
        }
      }
    },

    resetStageToIntro: function () {
      var exp = this.runner.exp;
      this.stageGlyphEl.textContent = exp.glyph;
      this.stageNameEl.textContent = '实验准备';
      this.stageTagEl.textContent = '点击“下一步”开始';
      document.getElementById('exp-beat-label').textContent = '课前说明';
      document.getElementById('exp-say').textContent = exp.intro;
      this.renderDots(null);
    },

    /* ---------------- 自动播放 ---------------- */
    toggleAuto: function () {
      if (this.autoPlaying) { this.stopAuto(); return; }
      if (this.runner.finished) { this.resetExperiment(); }
      this.autoPlaying = true;
      this.updateNavButtons();
      this.scheduleAutoStep();
    },

    scheduleAutoStep: function () {
      var self = this;
      this.clearAutoTimer();
      this.autoTimer = setTimeout(function () {
        if (!self.alive || !self.autoPlaying) return;
        if (!self.runner || self.runner.finished) { self.stopAuto(); return; }
        self.advanceBeat();
        if (self.runner && !self.runner.finished && self.autoPlaying) self.scheduleAutoStep();
        else self.stopAuto();
      }, this.speed);
    },

    clearAutoTimer: function () { if (this.autoTimer) { clearTimeout(this.autoTimer); this.autoTimer = 0; } },
    stopAuto: function () { this.autoPlaying = false; this.clearAutoTimer(); if (this.nextBtn) this.updateNavButtons(); },

    /* ---------------- 重置 / 总结 ---------------- */
    resetExperiment: function () {
      this.stopAuto();
      if (!this.runner) return;
      this.runner.reset();
      this.history = [];
      this.resetStageToIntro();
      this.refreshChart();
      this.renderTable([]);
      this.clearSummary();
      this.updateNavButtons();
    },

    clearSummary: function () { if (this.summarySlot) UI.clear(this.summarySlot); },

    renderSummary: function () {
      if (!this.alive || !this.summarySlot) return;
      var expId = this.expId;
      var isPavlov = expId === 'pavlov';
      var concepts = isPavlov
        ? [['classical_conditioning', '经典条件反射'], ['ucs_ucr', '非条件刺激/反应'], ['cs_cr', '条件刺激/反应'], ['extinction_recovery', '消退与自然恢复']]
        : [['generalization_discrimination', '泛化与分化'], ['classical_conditioning', '经典条件反射'], ['amygdala', '杏仁核与恐惧学习']];
      var conclusion = isPavlov
        ? '曲线记录了完整的学习生命周期：训练前铃声近乎中性；配对后铃声反应持续升高；只摇铃不给食物时反应逐步消退；休息后的探测出现小幅自然恢复——旧连接没有被删除，而是被新的抑制学习覆盖。'
        : '数据呈现了“泛化扇面”：兔—巨响配对后，毛绒兔与从未训练的相似玩偶都出现高恐惧，而特征差异较大的小火车与纯声音铃声明显更低；随后反复、温和的安全相处让相似玩偶与毛绒兔的反应一起软化。请记住：真实的情绪分化通常更慢，需要安全关系中的渐进接触、命名与陪伴，本实验不是治疗方案。';

      var card = el('div', { class: 'summary-card' }, [
        el('h3', null, ['🎓', '本课结论']),
        el('p', { class: 'small', style: { lineHeight: 1.9, margin: '0 0 8px' } }, conclusion),
        el('div', null, concepts.map(function (c) {
          return el('a', { class: 'concept-pill', href: '#/map/node/' + c[0] }, c[1] + ' ↗');
        })),
        el('div', { class: 'row row-tight mt12', style: { gap: '8px', flexWrap: 'wrap' } }, [
          el('button', { class: 'btn btn-primary btn-sm', onClick: function () { this.resetExperiment(); }.bind(this) }, '再跑一遍'),
          el('a', { class: 'btn btn-soft btn-sm', href: '#/lab' }, '去实验室动手'),
          el('a', { class: 'btn btn-ghost btn-sm', href: '#/growth?tab=scripts' }, '看成长剧本')
        ]),
        el('p', { class: 'tiny muted mt12', style: { marginBottom: 0, lineHeight: 1.8 } },
          '所有数值来自固定种子的本地计算，可在 tests/selftest.html 查看包含阈值断言的自测结果。')
      ]);
      UI.clear(this.summarySlot);
      this.summarySlot.appendChild(card);
    }
  };

  HP.Views.experiments = ExperimentsView;
})();
