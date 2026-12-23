/* ============================================================
 * 《人的原理》模拟器 + 经典实验分步运行器（Task 7 / Task 9）
 *
 * HP.Simulator：
 *  - 统一的"一次经历"入口（自由实验室 / 养育场景 / 成长剧本共用同一个网络）
 *  - 确定性剧本计划（固定 seed + 剧本 id 派生 RNG，同起点可复现）
 *  - 压缩成长年龄映射（200 trials ≈ 0→12 岁的比喻时间）
 *  - 场景检查点/重来、每 20 trial 成长曲线采样
 *  - 同步批量 runScript（自测/性能）与 rAF 分帧 play（UI 播放，可暂停/中断）
 *
 * HP.ExperimentRunner：
 *  - 按 HP.Data.learn.experiments 的声明式阶段分步执行巴甫洛夫/泛化实验
 *  - 每一步都可被 UI 步进；探测点形成习得-消退-恢复曲线
 * ============================================================ */
(function () {
  'use strict';
  const HP = (window.HP = window.HP || {});

  const AGE_STAGES = [
    { id: 'baby', name: '婴儿期', ageMin: 0, ageMax: 1.5, share: 0.125 },
    { id: 'toddler', name: '幼儿期', ageMin: 1.5, ageMax: 3, share: 0.125 },
    { id: 'preschool', name: '学龄前', ageMin: 3, ageMax: 6, share: 0.25 },
    { id: 'school', name: '学龄期', ageMin: 6, ageMax: 12, share: 0.5 }
  ];

  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }

  /* ============================================================
   * 模拟器
   * ============================================================ */
  class Simulator {
    constructor(opts) {
      opts = opts || {};
      this.seed = (opts.seed === undefined ? (Math.random() * 4294967296) : opts.seed) >>> 0;
      this.net = opts.network || new HP.Network({ seed: this.seed, tuning: opts.tuning });
      this.history = [];
      this.curve = [];
      this.checkpoints = {};
      this.script = null;
      this.plan = null;
      this.cursor = 0;
      this._planScriptId = null;
      this.source = opts.source || 'free';
      this.ageStage = 'baby';
      this.ageYears = 0;
      this.totalTrials = opts.totalTrials || 240;
      this.schedule = Simulator.ageSchedule(this.totalTrials);
      this.recordCurveEvery = opts.curveEvery === undefined ? 20 : opts.curveEvery;
      this.playing = false;
      this.paused = false;
      this._raf = 0;
      this._stop = false;
      this.lastProfile = null;
    }

    /* 年龄压缩：把 total 个 trial 按 0-1.5 / 1.5-3 / 3-6 / 6-12 岁比例切分 */
    static ageSchedule(total) {
      const t = Math.max(1, total | 0);
      let acc = 0;
      return AGE_STAGES.map(function (s) {
        const start = Math.round(acc * t);
        acc += s.share;
        const end = Math.round(acc * t);
        return { id: s.id, name: s.name, ageMin: s.ageMin, ageMax: s.ageMax, start: start, end: Math.max(end, start + 1) };
      });
    }

    stageAt(seq) {
      const t = Math.max(1, seq | 0);
      for (let i = 0; i < this.schedule.length; i++) {
        const s = this.schedule[i];
        if (t > s.start && t <= s.end) return s;
      }
      return this.schedule[this.schedule.length - 1];
    }

    ageYearsAt(seq) {
      const s = this.stageAt(seq);
      const span = Math.max(1, s.end - s.start);
      const f = clamp((seq - s.start) / span, 0, 1);
      return Math.round((s.ageMin + (s.ageMax - s.ageMin) * f) * 100) / 100;
    }

    _resolveVector(arg) {
      const N = HP.Data.neuro;
      if (Array.isArray(arg.vector)) return arg.vector.slice();
      let ids = [];
      if (typeof arg === 'string') ids = [arg];
      else if (Array.isArray(arg.stimIds)) ids = arg.stimIds.slice();
      else if (arg.stimId) ids = [arg.stimId];
      const vec = new Array(N.INPUT_IDS.length).fill(0);
      ids.forEach(function (id) {
        const cv = N.toInputVector(id);
        for (let i = 0; i < vec.length; i++) vec[i] = Math.max(vec[i], cv[i]);
      });
      return vec;
    }

    _resolveTarget(arg, ids) {
      const N = HP.Data.neuro;
      const baseline = (HP.NET_TUNING && HP.NET_TUNING.targetBaseline) || 0.22;
      if (arg.target !== undefined && arg.target !== null) {
        if (Array.isArray(arg.target)) return arg.target.slice();
        if (Array.isArray(arg.target.resp)) return N.toTargetVector(arg.target.resp, arg.target.baseline === undefined ? baseline : arg.target.baseline);
        return N.toTargetVector(arg.target, arg.targetBaseline === undefined ? baseline : arg.targetBaseline);
      }
      const merged = {};
      ids.forEach(function (id) {
        const card = N.stimulusById[id];
        if (card && card.resp) {
          Object.keys(card.resp).forEach(function (k) {
            merged[k] = Math.max(merged[k] || 0, card.resp[k]);
          });
        }
      });
      return N.toTargetVector(merged, baseline);
    }

    /* 一次经历：组装多刺激叠加输入 → net.step 学习 → 写历史/曲线 */
    applyExperience(arg) {
      if (arg === undefined || arg === null) arg = {};
      if (typeof arg === 'string') arg = { stimIds: [arg] };
      const N = HP.Data.neuro;
      const ids = Array.isArray(arg.stimIds) ? arg.stimIds.slice() : (arg.stimId ? [arg.stimId] : []);
      const vec = this._resolveVector(arg);
      const intensity = arg.intensity === undefined ? 1 : Number(arg.intensity) || 0;
      if (intensity !== 1) {
        for (let i = 0; i < vec.length; i++) vec[i] = clamp(vec[i] * intensity, 0, 1.5);
      }
      let reward = Number(arg.reward);
      if (!isFinite(reward)) {
        reward = 0;
        if (ids.length) {
          let sum = 0;
          ids.forEach(function (id) { sum += N.stimulusById[id] ? N.stimulusById[id].reward : 0; });
          reward = sum / ids.length;
        }
      }
      const target = this._resolveTarget(arg, ids);
      const act = this.net.step(vec, { reward: reward, target: target, etaScale: arg.etaScale });

      let domEmotion = N.OUTPUT_IDS[0], domAction = N.OUTPUT_IDS[9];
      let ve = -1, va = -1;
      for (let j = 0; j < 9; j++) if (act.o[j] > ve) { ve = act.o[j]; domEmotion = N.OUTPUT_IDS[j]; }
      for (let j = 9; j < 18; j++) if (act.o[j] > va) { va = act.o[j]; domAction = N.OUTPUT_IDS[j]; }
      let errorMean = 0;
      if (this.net.lastDelta && this.net.lastDelta.e) {
        const e = this.net.lastDelta.e;
        for (let j = 0; j < e.length; j++) errorMean += Math.abs(e[j]);
        errorMean /= e.length;
      }

      const seq = this.history.length + 1;
      const ageStage = arg.ageStage || this.stageAt(seq).id;
      const ageYears = arg.ageYears !== undefined ? Number(arg.ageYears) : this.ageYearsAt(seq);
      const entry = {
        trial: this.net.trial,
        seq: seq,
        ageStage: ageStage,
        ageYears: Math.round(ageYears * 100) / 100,
        source: arg.source || this.source,
        stimIds: ids,
        intensity: Math.round(intensity * 1000) / 1000,
        reward: Math.round(reward * 1000) / 1000,
        out: Array.from(act.o),
        domEmotion: domEmotion,
        domAction: domAction,
        error: Math.round(errorMean * 10000) / 10000
      };
      this.history.push(entry);
      if (this.history.length > 5000) this.history.shift();
      this.ageStage = ageStage;
      this.ageYears = entry.ageYears;

      if (this.recordCurveEvery > 0 && this.net.trial % this.recordCurveEvery === 0 && HP.Profile) {
        this.pushCurvePoint();
      }
      return entry;
    }

    pushCurvePoint() {
      const q = HP.Profile.quickProfile(this.net, this.history.slice(-40));
      const point = {
        trial: this.net.trial,
        ageYears: this.ageYears,
        ageStage: this.ageStage,
        at: q.at,
        bigFive: q.bigFive,
        emotions: q.emotions,
        actions: q.actions
      };
      this.curve.push(point);
      return point;
    }

    /* 场景"重来本场景"：检查点保存/恢复（含历史与曲线截断） */
    checkpoint(label) {
      const key = label || 'default';
      this.checkpoints[key] = {
        net: this.net.snapshot(),
        historyLen: this.history.length,
        curveLen: this.curve.length,
        ageStage: this.ageStage,
        ageYears: this.ageYears,
        totalTrials: this.totalTrials
      };
      return key;
    }
    restoreCheckpoint(label) {
      const key = label || 'default';
      const cp = this.checkpoints[key];
      if (!cp) return false;
      this.net.restore(cp.net);
      this.history.length = cp.historyLen;
      this.curve.length = cp.curveLen;
      this.ageStage = cp.ageStage;
      this.ageYears = cp.ageYears;
      this.totalTrials = cp.totalTrials;
      this.schedule = Simulator.ageSchedule(this.totalTrials);
      return true;
    }

    /* 把剧本展开成确定性 trial 计划（只含刺激 id / 强度 / 年龄；无任何结果字段） */
    buildPlan(scriptOrId) {
      const N = HP.Data.neuro;
      let script = scriptOrId;
      if (typeof scriptOrId === 'string') script = HP.Data.learn.scripts[scriptOrId];
      if (!script) throw new Error('未知成长剧本: ' + scriptOrId);
      this.script = script;
      this._planScriptId = script.id;
      this.totalTrials = script.trials;
      this.schedule = Simulator.ageSchedule(this.totalTrials);
      const rng = HP.RNG(HP.hashSeed(String(this.seed) + '::script::' + script.id));
      const plan = [];
      script.stages.forEach((stage) => {
        for (let k = 0; k < stage.trials; k++) {
          let stimIds;
          if (stage.mode === 'uniform') {
            stimIds = [N.stimuli[rng.int(0, N.stimuli.length - 1)].id];
          } else {
            const mix = stage.mix || [];
            const weights = mix.map((m) => m[1]);
            const pick = mix[rng.weightedIndex(weights)];
            if (!pick) throw new Error('剧本 ' + script.id + ' 年龄段 ' + stage.age + ' 缺少 mix');
            stimIds = [pick[0]];
          }
          const seq = plan.length + 1;
          plan.push({
            stimIds: stimIds,
            intensity: Math.round(rng.range(0.85, 1.1) * 1000) / 1000,
            source: 'script:' + script.id,
            ageStage: stage.age,
            ageYears: this.ageYearsAt(seq)
          });
        }
      });
      this.plan = plan;
      this.cursor = 0;
      return plan;
    }

    /* 同步批量跑完整个剧本（自测 / 性能 / 无头标定） */
    runScript(scriptOrId, opts) {
      opts = opts || {};
      const plan = this.buildPlan(scriptOrId);
      const t0 = (typeof performance !== 'undefined' ? performance.now() : Date.now());
      for (let i = 0; i < plan.length; i++) this.applyExperience(plan[i]);
      const ms = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;
      const profile = HP.Profile.compute(this.net, this.history, {
        seed: this.seed, scriptId: this.script.id, source: 'script',
        curve: this.curve, ageYears: this.ageYears, ageStage: this.ageStage
      });
      this.lastProfile = profile;
      return { profile: profile, ms: Math.round(ms * 10) / 10, trials: plan.length, history: this.history };
    }

    /* UI 分帧播放：每帧 stepsPerFrame 个 trial，可暂停/继续/中断；终态与同步一致 */
    play(scriptOrId, hooks) {
      hooks = hooks || {};
      if (scriptOrId !== undefined && scriptOrId !== null) this.buildPlan(scriptOrId);
      if (!this.plan) return Promise.reject(new Error('没有可播放的剧本计划'));
      this.cursor = 0;
      this._stop = false;
      this.paused = false;
      this.playing = true;
      const per = hooks.stepsPerFrame || 4;
      return new Promise((resolve) => {
        const tick = () => {
          if (this._stop) {
            this.playing = false;
            resolve({ stopped: true, cursor: this.cursor });
            return;
          }
          if (this.paused) {
            this._raf = requestAnimationFrame(tick);
            return;
          }
          let n = 0;
          while (n < per && this.cursor < this.plan.length) {
            const d = this.plan[this.cursor];
            this.applyExperience(d);
            this.cursor++;
            n++;
            if (hooks.onStep) hooks.onStep(this.cursor, this.plan.length, d);
          }
          if (hooks.onProgress) hooks.onProgress(this.cursor, this.plan.length);
          if (this.cursor >= this.plan.length) {
            this.playing = false;
            const profile = HP.Profile.compute(this.net, this.history, {
              seed: this.seed, scriptId: this.script ? this.script.id : null, source: 'script',
              curve: this.curve, ageYears: this.ageYears, ageStage: this.ageStage
            });
            this.lastProfile = profile;
            if (hooks.onDone) hooks.onDone(profile);
            resolve({ profile: profile, cursor: this.cursor });
          } else {
            this._raf = requestAnimationFrame(tick);
          }
        };
        this._raf = requestAnimationFrame(tick);
      });
    }

    pause() { if (this.playing) this.paused = true; }
    resume() { if (this.playing) this.paused = false; }
    stop() {
      this._stop = true;
      this.paused = false;
      if (this._raf && typeof cancelAnimationFrame !== 'undefined') cancelAnimationFrame(this._raf);
      this.playing = false;
    }

    currentProfile() {
      return HP.Profile.compute(this.net, this.history, {
        seed: this.seed,
        scriptId: this.script ? this.script.id : null,
        source: this.source,
        curve: this.curve,
        ageYears: this.ageYears,
        ageStage: this.ageStage
      });
    }
  }

  /* ============================================================
   * 经典实验分步运行器（巴甫洛夫 / 情绪泛化）
   * ============================================================ */
  class ExperimentRunner {
    constructor(expId, opts) {
      opts = opts || {};
      this.expId = expId;
      this.exp = HP.Data.learn.experiments[expId];
      if (!this.exp) throw new Error('未知实验: ' + expId);
      const tuning = Object.assign({}, HP.NET_TUNING, this.exp.tuning || {}, opts.tuning || {});
      this.net = new HP.Network({ seed: opts.seed !== undefined ? opts.seed : this.exp.seed, tuning: tuning });
      this.records = [];
      this.cursor = 0;
      this.finished = false;
      this.steps = [];
      this._flatten();
    }

    /* 把声明式阶段展开成原子步骤（repeat + 每若干 trial 插一个探测点）。
     * 注意：probe/probeEvery/probeLabel/probeSay 只是模板指令，必须从展开的
     * trial 克隆上剥离——探测记录统一由这里插入的独立 probe 步骤产生，
     * 否则 next() 会在 trial 内额外记录一次，造成同一探测值重复。 */
    _flatten() {
      const self = this;
      function stripProbeDirectives(step) {
        delete step.probe;
        delete step.probeEvery;
        delete step.probeLabel;
        delete step.probeSay;
        return step;
      }
      (this.exp.phases || []).forEach(function (ph) {
        (ph.steps || []).forEach(function (tpl) {
          if (tpl.kind === 'trial' && tpl.repeat) {
            for (let i = 0; i < tpl.repeat; i++) {
              const step = stripProbeDirectives(Object.assign({}, tpl));
              delete step.repeat;
              step.phase = ph.id;
              step.phaseName = ph.name;
              step.repeatIndex = i + 1;
              self.steps.push(step);
              if (tpl.probe && tpl.probeEvery && ((i + 1) % tpl.probeEvery === 0)) {
                self.steps.push({
                  kind: 'probe',
                  phase: ph.id,
                  phaseName: ph.name,
                  probe: tpl.probe,
                  measure: tpl.measure,
                  probeLabel: (tpl.probeLabel || '探测') + ' ' + (i + 1),
                  say: tpl.probeSay || ''
                });
              }
            }
            // 有 probe 但没写 probeEvery：整组 repeat 结束后只探测一次
            if (tpl.probe && !tpl.probeEvery) {
              self.steps.push({
                kind: 'probe',
                phase: ph.id,
                phaseName: ph.name,
                probe: tpl.probe,
                measure: tpl.measure,
                probeLabel: tpl.probeLabel || '探测',
                say: tpl.probeSay || ''
              });
            }
          } else {
            self.steps.push(Object.assign({ phase: ph.id, phaseName: ph.name }, tpl));
          }
        });
      });
    }

    _resolveVector(present) {
      const N = HP.Data.neuro;
      const probes = (this.exp && this.exp.probes) || {};
      const vec = new Array(N.INPUT_IDS.length).fill(0);
      (present || []).forEach(function (entry) {
        // 字符串优先解析为实验内命名探测向量（如 bell/rabbit），否则按刺激 id 解析
        const spec = (typeof entry === 'string' && probes[entry]) ? probes[entry] : entry;
        const cv = N.toInputVector(spec);
        for (let i = 0; i < vec.length; i++) vec[i] = Math.max(vec[i], cv[i]);
      });
      return vec;
    }

    _resolveProbe(probe) {
      const N = HP.Data.neuro;
      if (typeof probe === 'string') {
        if (N.stimulusById[probe]) return N.toInputVector(probe);
        if (this.exp.probes && this.exp.probes[probe]) return N.toInputVector(this.exp.probes[probe]);
        throw new Error('未知探测向量: ' + probe);
      }
      return N.toInputVector(probe);
    }

    _resolveTarget(step) {
      const N = HP.Data.neuro;
      const baseline = (HP.NET_TUNING && HP.NET_TUNING.targetBaseline) || 0.22;
      if (step.target !== undefined && step.target !== null) {
        if (Array.isArray(step.target)) return step.target.slice();
        return N.toTargetVector(step.target, step.targetBaseline === undefined ? baseline : step.targetBaseline);
      }
      if (step.targetResp) {
        const resp = typeof step.targetResp === 'string' ? N.stimulusById[step.targetResp].resp : step.targetResp;
        return N.toTargetVector(resp, step.targetBaseline === undefined ? baseline : step.targetBaseline);
      }
      return null;
    }

    _record(step) {
      const N = HP.Data.neuro;
      const measure = step.measure || this.exp.measure || 'joy';
      const vec = this._resolveProbe(step.probe);
      const a = this.net.probe(vec);
      const values = {};
      N.OUTPUT_IDS.forEach((id, j) => { values[id] = Math.round(a.o[j] * 10000) / 10000; });
      const rec = {
        n: this.records.length + 1,
        phase: step.phase,
        phaseName: step.phaseName,
        label: step.probeLabel || step.label || measure,
        measure: measure,
        value: Math.round(a.o[N.outputIndex[measure]] * 10000) / 10000,
        values: values,
        trial: this.net.trial
      };
      this.records.push(rec);
      return rec;
    }

    /* 休息/时间流逝算子：只做权重衰减与偏置回归，不做学习（自然恢复的简化机制） */
    restTicks(ticks, rate) {
      const Ws = [this.net.W1, this.net.W2, this.net.W3];
      const bs = [this.net.b1, this.net.b2, this.net.b3];
      for (let k = 0; k < ticks; k++) {
        Ws.forEach(function (W) {
          for (let r = 0; r < W.length; r++) {
            const row = W[r];
            for (let i = 0; i < row.length; i++) row[i] *= (1 - rate);
          }
        });
        bs.forEach(function (b) {
          for (let i = 0; i < b.length; i++) b[i] *= (1 - rate * 0.5);
        });
        this.net.trial++;
      }
      this.net._effCache = null;
    }

    /* 执行一个原子步骤；UI 的"下一步"调用它 */
    next() {
      if (this.cursor >= this.steps.length) { this.finished = true; return null; }
      const step = this.steps[this.cursor++];
      let record = null;
      if (step.kind === 'trial') {
        const vec = this._resolveVector(step.present);
        const target = this._resolveTarget(step);
        this.net.step(vec, { reward: step.reward || 0, target: target, etaScale: step.etaScale });
        if (step.probe) record = this._record(step);
      } else if (step.kind === 'probe') {
        record = this._record(step);
      } else if (step.kind === 'rest') {
        this.restTicks(step.ticks || 20, step.rate === undefined ? 0.012 : step.rate);
        if (step.probe) record = this._record(step);
      }
      if (this.cursor >= this.steps.length) this.finished = true;
      return { step: step, record: record, cursor: this.cursor, total: this.steps.length };
    }

    runAll() {
      let guard = 0;
      while (this.cursor < this.steps.length && guard < 100000) { this.next(); guard++; }
      return this.records;
    }

    reset() {
      this.net = new HP.Network({
        seed: this.exp.seed,
        tuning: Object.assign({}, HP.NET_TUNING, this.exp.tuning || {})
      });
      this.records = [];
      this.cursor = 0;
      this.finished = false;
      return this;
    }

    /* 按阶段聚合探测点，供图表/数据表使用 */
    phaseCurve() {
      const map = {};
      this.records.forEach(function (r) {
        if (!map[r.phase]) map[r.phase] = { phase: r.phase, name: r.phaseName, points: [] };
        map[r.phase].points.push(r);
      });
      return Object.keys(map).map(function (k) { return map[k]; });
    }
  }

  HP.Simulator = Simulator;
  HP.ExperimentRunner = ExperimentRunner;
  HP.AGE_STAGES = AGE_STAGES;
})();
