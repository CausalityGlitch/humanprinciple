/* ============================================================
 * 《人的原理》浏览器自测框架 + 数据/引擎断言组
 * 运行：打开 tests/selftest.html（或 Edge 无头 --dump-dom）
 * 后续 profile / simulator / knowledge 断言组通过 HP.SelfTest.group 追加
 * ============================================================ */
(function () {
  'use strict';
  const HP = (window.HP = window.HP || {});
  const groups = [];

  function group(name, fn) { groups.push({ name: name, fn: fn }); }

  function makeRecorder() {
    const results = [];
    return {
      results: results,
      ok: function (cond, msg) {
        results.push({ pass: !!cond, msg: msg });
      },
      approx: function (a, b, eps, msg) {
        results.push({ pass: Math.abs(a - b) <= eps, msg: msg + '  |a=' + a + ' b=' + b + ' eps=' + eps });
      },
      eq: function (a, b, msg) {
        let sa, sb;
        try { sa = JSON.stringify(a); } catch (e) { sa = String(a); }
        try { sb = JSON.stringify(b); } catch (e) { sb = String(b); }
        results.push({ pass: a === b, msg: msg + '  |a=' + sa + ' b=' + sb });
      },
      info: function (msg, data) {
        results.push({ pass: true, info: true, msg: msg, data: data });
      }
    };
  }

  async function run() {
    const root = document.getElementById('out');
    const jsonEl = document.getElementById('json');
    let pass = 0, fail = 0;
    const summary = { groups: [] };
    root.textContent = '运行中…';
    for (const g of groups) {
      const rec = makeRecorder();
      let err = null;
      const t0 = performance.now();
      try {
        await g.fn(rec);
      } catch (e) {
        err = String(e && e.stack || e);
      }
      const ms = Math.round(performance.now() - t0);
      let gPass = 0, gFail = 0;
      rec.results.forEach(function (r) {
        if (r.info) return;
        if (r.pass) { gPass++; pass++; } else { gFail++; fail++; }
      });
      summary.groups.push({ name: g.name, pass: gPass, fail: gFail, ms: ms, error: err, results: rec.results });
      const h = document.createElement('div');
      h.className = 'group ' + (gFail || err ? 'bad' : 'good');
      h.innerHTML = '<h2>' + (gFail || err ? '✗' : '✓') + ' ' + g.name +
        ' <span>' + gPass + ' passed / ' + gFail + ' failed / ' + ms + 'ms</span></h2>';
      const ul = document.createElement('ul');
      rec.results.forEach(function (r) {
        const li = document.createElement('li');
        li.className = r.info ? 'info' : (r.pass ? 'pass' : 'fail');
        li.textContent = (r.info ? '· ' : r.pass ? 'PASS  ' : 'FAIL  ') + r.msg +
          (r.data !== undefined ? '  → ' + (typeof r.data === 'string' ? r.data : JSON.stringify(r.data)) : '');
        ul.appendChild(li);
      });
      if (err) {
        const pre = document.createElement('pre');
        pre.className = 'error';
        pre.textContent = err;
        ul.appendChild(pre);
      }
      h.appendChild(ul);
      root.appendChild(h);
    }
    summary.pass = pass;
    summary.fail = fail;
    document.title = 'SELFTEST ' + (fail ? 'FAIL' : 'PASS') + ' ' + pass + '/' + (pass + fail);
    jsonEl.textContent = JSON.stringify(summary);
    const banner = document.getElementById('banner');
    banner.textContent = fail ? ('自测未通过：' + fail + ' 项失败（共 ' + (pass + fail) + '）')
      : ('全部通过：' + pass + ' 项断言');
    banner.className = fail ? 'banner bad' : 'banner good';
    window.HP_SELFTEST = summary;
    return summary;
  }

  HP.SelfTest = { group: group, run: run };

  /* ============================ 数据组 ============================ */
  group('数据层：92 神经元与刺激卡契约', function (t) {
    const N = HP.Data.neuro;
    t.ok(N.INPUT_IDS.length === 18, '输入特征神经元 = 18（实际 ' + N.INPUT_IDS.length + '）');
    t.ok(N.OUTPUT_IDS.length === 18, '输出神经元 = 18（实际 ' + N.OUTPUT_IDS.length + '）');
    t.ok(N.SIZES[1] === 28 && N.SIZES[2] === 28, '隐藏层 = 28 / 28');
    const total = N.SIZES.reduce(function (a, b) { return a + b; }, 0);
    t.ok(total === 92, '神经元总数 = 92（实际 ' + total + '）');
    const edges = N.SIZES[0] * N.SIZES[1] + N.SIZES[1] * N.SIZES[2] + N.SIZES[2] * N.SIZES[3];
    t.ok(edges === 1792, '全连接边数 = 1792（实际 ' + edges + '）');

    N.inputs.forEach(function (n) {
      t.ok(n.id && n.name && n.kid && n.advanced && n.ai && n.group, '输入神经元字段完整: ' + n.id);
    });
    N.outputs.forEach(function (n) {
      t.ok(n.id && n.name && n.kid && n.high && n.low && n.group, '输出神经元字段完整: ' + n.id);
    });
    t.ok(N.stimuli.length >= 16, '刺激卡 >= 16（实际 ' + N.stimuli.length + '）');

    const idSet = {};
    N.INPUT_IDS.concat(N.OUTPUT_IDS).forEach(function (id) {
      t.ok(!idSet[id], '神经元 id 唯一: ' + id);
      idSet[id] = 1;
    });

    N.stimuli.forEach(function (s) {
      const v = N.toInputVector(s);
      t.ok(v.length === 18, '刺激卡向量长度 18: ' + s.id);
      t.ok(v.every(function (x) { return isFinite(x) && x >= 0 && x <= 1.5; }), '刺激卡向量取值 [0,1.5]: ' + s.id);
      t.ok(typeof s.glyph === 'string' && s.glyph.length === 1, '刺激卡单汉字 glyph: ' + s.id);
      t.ok(s.resp && typeof s.resp === 'object', '刺激卡含即时后果 resp: ' + s.id);
      t.ok(typeof s.reward === 'number' && s.reward >= -1 && s.reward <= 1, 'reward ∈ [-1,1]: ' + s.id);
      Object.keys(s.resp).forEach(function (oid) {
        t.ok(N.outputIndex[oid] !== undefined, 'resp 输出 id 合法: ' + s.id + ' -> ' + oid);
      });
    });

    function cosine(a, b) {
      let d = 0, na = 0, nb = 0;
      for (let i = 0; i < a.length; i++) { d += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
      return d / (Math.sqrt(na) * Math.sqrt(nb) + 1e-12);
    }
    const hug = N.toInputVector('hug'), soothe = N.toInputVector('soothe'), thunder = N.toInputVector('thunder');
    const cHS = cosine(hug, soothe), cHT = cosine(hug, thunder);
    t.info('泛化结构余弦 hug~soothe / hug~thunder', { a: +cHS.toFixed(3), b: +cHT.toFixed(3) });
    t.ok(cHS >= 0.3 && cHS <= 0.85, '共享特征刺激对 hug~soothe 余弦落在可泛化区间 [0.30,0.85]：' + cHS.toFixed(3));
    t.ok(cHT <= 0.15, '对照刺激 hug~thunder 近似正交：' + cHT.toFixed(3));

    let pairs = 0;
    for (let i = 0; i < N.stimuli.length; i++) {
      for (let j = i + 1; j < N.stimuli.length; j++) {
        const c = cosine(N.toInputVector(N.stimuli[i]), N.toInputVector(N.stimuli[j]));
        if (c >= 0.3 && c <= 0.8) pairs++;
      }
    }
    t.ok(pairs >= 6, '中相似度刺激对 >= 6（实际 ' + pairs + '）');
  });

  /* ============================ 引擎组 ============================ */
  group('引擎：婴儿态 / 学习闭环 / 泛化 / 稳定性', function (t) {
    const N = HP.Data.neuro;
    const SEED = 20261221;

    // ---- 婴儿初始态 ----
    const net = new HP.Network({ seed: SEED });
    const st = net.stats();
    t.info('初始权重统计', { min: +st.min.toFixed(4), max: +st.max.toFixed(4), pos: st.pos, neg: st.neg, count: st.count });
    t.ok(st.count === 1792 && st.nan === 0, '权重总数 1792 且无 NaN');
    t.ok(st.min >= -0.035 && st.max <= 0.035, '婴儿态全部 |w| <= 0.035');
    t.ok(st.pos / st.count >= 0.2 && st.neg / st.count >= 0.2, '正负权重各 >=20%（混乱混杂）');

    const net2 = new HP.Network({ seed: SEED });
    t.ok(net2.weightChecksum() === net.weightChecksum(), '同 seed 网络完全可复现');
    const snap0 = net.snapshot();
    net.step(N.toInputVector('hug'), { reward: 0.6, target: N.toTargetVector(N.stimulusById.hug.resp) });
    net.restore(snap0);
    t.approx(net.weightChecksum(), net2.weightChecksum(), 1e-9, 'restore 婴儿快照后权重复位');

    // ---- AC-3：重复 hug 30 次，目标通路增强 ----
    const a3 = new HP.Network({ seed: SEED });
    const I = N.inputIndex, O = N.outputIndex;
    const Iset = ['touch', 'warmth'].map(function (id) { return I[id]; });
    const Ictrl = ['loud', 'pain'].map(function (id) { return I[id]; });
    const Oset = ['trust', 'joy', 'approach', 'calm'].map(function (id) { return O[id]; });
    function pathwayRaw(n, oIds, iIds) {
      const eff = n.effectiveWeights();
      let s = 0, cnt = 0;
      oIds.forEach(function (oj) { iIds.forEach(function (ii) { s += eff[oj][ii]; cnt++; }); });
      return s / cnt;
    }
    const p0 = pathwayRaw(a3, Oset, Iset);
    const pc0 = pathwayRaw(a3, Oset, Ictrl);
    const hugVec = N.toInputVector('hug');
    const hugTarget = N.toTargetVector(N.stimulusById.hug.resp);
    const o0 = a3.probe(hugVec).o;
    const out0 = Oset.reduce(function (s, j) { return s + o0[j]; }, 0) / Oset.length;
    for (let k = 0; k < 30; k++) a3.step(hugVec, { reward: 0.6, target: hugTarget });
    const p1 = pathwayRaw(a3, Oset, Iset);
    const pc1 = pathwayRaw(a3, Oset, Ictrl);
    const o1 = a3.probe(hugVec).o;
    const out1 = Oset.reduce(function (s, j) { return s + o1[j]; }, 0) / Oset.length;
    t.info('AC-3 目标通路 raw P0→P1 / 对照通路', {
      p0: +p0.toFixed(4), p1: +p1.toFixed(4), d: +(p1 - p0).toFixed(4),
      ctrl0: +pc0.toFixed(4), ctrl1: +pc1.toFixed(4),
      normD: +(Math.tanh(p1) - Math.tanh(p0)).toFixed(4)
    });
    t.info('AC-3 hug 目标输出均值', { before: +out0.toFixed(3), after: +out1.toFixed(3) });
    t.ok(out1 > 0.68 && out1 - out0 > 0.15, '重复 30 次 hug 后目标情绪/行为输出显著形成：' + out0.toFixed(3) + '→' + out1.toFixed(3));
    t.ok(p1 - p0 > 0.02 && p1 > 0, '目标有效通路平均强度显著正向增强：Δ=' + (p1 - p0).toFixed(4));
    t.ok(p1 > pc1, '通路增强具有输入特异性：目标通路 ' + p1.toFixed(4) + ' > 正交对照通路 ' + pc1.toFixed(4));

    // ---- AC-15 扰动：同一刺激，后果奖惩符号翻转 → 相关通路方向反转 ----
    const exVec = N.toInputVector('explore');
    const exIn = [];
    exVec.forEach(function (v, i) { if (v > 0) exIn.push(i); });
    const approachOut = ['approach', 'explore_act'].map(function (id) { return O[id]; });
    const posTarget = N.toTargetVector(N.stimulusById.explore.resp);
    const negTarget = N.toTargetVector(N.stimulusById.scold.resp);
    const sp = new HP.Network({ seed: 13579 }), sn = new HP.Network({ seed: 13579 });
    const sp0 = pathwayRaw(sp, approachOut, exIn), sn0 = pathwayRaw(sn, approachOut, exIn);
    for (let k = 0; k < 30; k++) {
      sp.step(exVec, { reward: 0.6, target: posTarget });
      sn.step(exVec, { reward: -0.6, target: negTarget });
    }
    const dPos = pathwayRaw(sp, approachOut, exIn) - sp0, dNeg = pathwayRaw(sn, approachOut, exIn) - sn0;
    t.info('AC-15 奖惩符号翻转：探索→趋近/探索通路 Δ', { pos: +dPos.toFixed(4), neg: +dNeg.toFixed(4) });
    t.ok(dPos > 0.02 && dNeg < -0.02, '同一刺激配正向后果通路增强、配负向后果通路反向削弱：+' + dPos.toFixed(4) + ' / ' + dNeg.toFixed(4));

    // 边级 Δw 可查
    t.ok(a3.lastDelta && a3.lastDelta.W3.length === 18, '最近一次学习保留分层 Δw 矩阵供检查器');

    // ---- AC-4：泛化 A=hug 训练，B=soothe 提升，C=thunder 不提升 ----
    const g = new HP.Network({ seed: 424242 });
    const comfort = ['trust', 'joy', 'approach', 'calm'].map(function (id) { return O[id]; });
    function comfortMean(n, vec) {
      const o = n.probe(vec).o;
      return comfort.reduce(function (s, j) { return s + o[j]; }, 0) / comfort.length;
    }
    const A = N.toInputVector('hug'), B = N.toInputVector('soothe'), C = N.toInputVector('thunder');
    const bA0 = comfortMean(g, A), bB0 = comfortMean(g, B), bC0 = comfortMean(g, C);
    for (let k = 0; k < 40; k++) g.step(A, { reward: 0.6, target: hugTarget });
    const bA1 = comfortMean(g, A), bB1 = comfortMean(g, B), bC1 = comfortMean(g, C);
    const gA = bA1 - bA0, gB = bB1 - bB0, gC = bC1 - bC0;
    function hidSat(vec) {
      const a = g.probe(vec);
      const m = function (arr) { return arr.reduce(function (s, x) { return s + Math.abs(x); }, 0) / arr.length; };
      return { h1: +m(a.h1).toFixed(3), h2: +m(a.h2).toFixed(3) };
    }
    t.info('AC-4 舒适输出前/后/增量', {
      A: [+bA0.toFixed(3), +bA1.toFixed(3), +gA.toFixed(3)],
      B: [+bB0.toFixed(3), +bB1.toFixed(3), +gB.toFixed(3)],
      C: [+bC0.toFixed(3), +bC1.toFixed(3), +gC.toFixed(3)]
    });
    t.info('AC-4 隐藏层平均|激活| A/B/C', { A: hidSat(A), B: hidSat(B), C: hidSat(C) });
    t.ok(gB >= 0.08 || gB >= 0.25 * gA, '未训练刺激 B(soothe) 因共享特征获得泛化提升：gB=' + gB.toFixed(3));
    t.ok(gC < 0.5 * gB && Math.abs(gC) < 0.06, '正交对照 C(thunder) 不出现同等提升：gC=' + gC.toFixed(3));

    // ---- 序列化往返 ----
    const json = a3.serialize();
    const back = HP.Network.deserialize(json);
    let maxErr = 0;
    [['W1', a3.W1, back.W1], ['W2', a3.W2, back.W2], ['W3', a3.W3, back.W3]].forEach(function (pair) {
      for (let i = 0; i < pair[1].length; i++)
        for (let j = 0; j < pair[1][i].length; j++)
          maxErr = Math.max(maxErr, Math.abs(pair[1][i][j] - pair[2][i][j]));
    });
    t.ok(maxErr < 1e-9, 'JSON 序列化往返最大误差 < 1e-9（实际 ' + maxErr + '）');

    // ---- 快照分叉一致性 ----
    const f = new HP.Network({ seed: 99 });
    const forkVecs = [N.toInputVector('play'), N.toInputVector('gaze'), N.toInputVector('hug')];
    for (let k = 0; k < 5; k++) f.step(forkVecs[k % 3], { reward: 0.3, target: N.toTargetVector(N.stimulusById.play.resp) });
    const snap = f.snapshot();
    const seq = [];
    for (let k = 0; k < 5; k++) { f.step(forkVecs[k % 3], { reward: 0.3 }); seq.push(Array.from(f.act.o)); }
    const f2 = HP.Network.deserialize(snap);
    for (let k = 0; k < 5; k++) { f2.step(forkVecs[k % 3], { reward: 0.3 }); }
    let forkErr = 0;
    for (let j = 0; j < 18; j++) forkErr = Math.max(forkErr, Math.abs(f.act.o[j] - f2.act.o[j]));
    t.ok(forkErr < 1e-10, '快照恢复后分叉序列一致（误差 ' + forkErr + '）');

    // ---- 2000 次随机经历稳定性 + 性能 ----
    const stab = new HP.Network({ seed: 7 });
    const rng = HP.RNG(123);
    const t0 = performance.now();
    for (let k = 0; k < 2000; k++) {
      const v = new Array(18).fill(0);
      const dims = rng.int(1, 4);
      for (let d = 0; d < dims; d++) v[rng.int(0, 17)] = rng.range(0.3, 1.2);
      stab.step(v, { reward: rng.range(-1, 1) });
    }
    const ms2000 = performance.now() - t0;
    const ss = stab.stats();
    t.info('2000 随机 trial 耗时(ms)', +ms2000.toFixed(1));
    t.ok(ss.nan === 0, '2000 次随机奖惩后无 NaN');
    t.ok(ss.max <= 0.9 + 1e-9 && ss.min >= -0.9 - 1e-9, '权重始终在裁剪界内：[' + ss.min.toFixed(3) + ',' + ss.max.toFixed(3) + ']');
    t.ok(ms2000 < 2000, '240 trials 预算 <2000ms（2000 trials 实测 ' + ms2000.toFixed(0) + 'ms）');

    // ---- 巴甫洛夫可行性探针（诊断输出，暂不作为硬断言） ----
    const p = new HP.Network({ seed: 777 });
    const bell = N.toInputVector({ vec: { sound: 0.8 } });
    const food = N.toInputVector('feed');
    const foodTarget = N.toTargetVector(N.stimulusById.feed.resp);
    const neutralTarget = N.toTargetVector({ calm: 0.42, surprise: 0.24 }, 0.18);
    const joyI = O.joy;
    const curve = [];
    for (let k = 0; k < 6; k++) p.step(food, { reward: 0.7, target: foodTarget });
    curve.push({ phase: 'build', bellJoy: +p.probe(bell).o[joyI].toFixed(3) });
    for (let k = 0; k < 16; k++) {
      const paired = bell.map(function (x, i) { return Math.max(x, food[i]); });
      p.step(paired, { reward: 0.7, target: foodTarget });
      if (k % 2 === 1) curve.push({ phase: 'acq' + (k + 1), bellJoy: +p.probe(bell).o[joyI].toFixed(3) });
    }
    const peak = p.probe(bell).o[joyI];
    for (let k = 0; k < 10; k++) {
      p.step(bell, { reward: 0, target: neutralTarget });
      if (k % 2 === 1) curve.push({ phase: 'ext' + (k + 1), bellJoy: +p.probe(bell).o[joyI].toFixed(3) });
    }
    const extEnd = p.probe(bell).o[joyI];
    const bellJoy0 = 0.5; // 婴儿态零权重时 sigmoid(0)=0.5
    t.info('巴甫洛夫探针 bell→joy 曲线', curve);
    t.info('巴甫洛夫探针峰值/消退末（标定 T5 实验）', {
      peak: +peak.toFixed(3), extEnd: +extEnd.toFixed(3),
      rise: +(peak - bellJoy0).toFixed(3),
      dropAbs: +(peak - extEnd).toFixed(3),
      dropPctOfPeak: +(100 * (peak - extEnd) / peak).toFixed(0) + '%'
    });
  });

  /* ============================================================
   * 组 3：六剧本成长档案（AC-6 阈值 / AC-15 涌现纯净性 / 确定性复现）
   * ============================================================ */
  HP.SelfTest.group('成长档案：六剧本涌现与 AC-6 阈值', async function (t) {
    const learn = HP.Data.learn;
    const N = HP.Data.neuro;
    const SEED = 20261221;
    t.ok(!!learn && learn.scriptOrder.length === 6, '六个成长剧本已注册（实际 ' + (learn ? learn.scriptOrder.length : 0) + '）');

    const runs = {};
    for (const id of learn.scriptOrder) {
      const sim = new HP.Simulator({ seed: SEED });
      const res = sim.runScript(id);
      runs[id] = { sim: sim, profile: res.profile, trials: res.trials };
      const p = res.profile;
      t.ok(res.trials >= 160, '[' + id + '] AC-6 每剧本至少 160 trial（实际 ' + res.trials + '）');
      t.ok(p && p.meta && p.meta.scriptId === id && p.meta.seed === SEED, '[' + id + '] 档案 meta 记录剧本来源与固定 seed');
      ['O', 'C', 'E', 'A', 'N'].forEach(function (d) {
        const v = p.dimensions[d];
        t.ok(Number.isInteger(v) && v >= 2 && v <= 98, '[' + id + '] 大五 ' + d + ' 是 2..98 的整数（实际 ' + v + '）');
      });
      t.eq(p.emotions.length, 9, '[' + id + '] 9 个情绪评分');
      t.eq(p.actions.length, 9, '[' + id + '] 9 个行为评分');
      t.eq(p.beliefs.length, 10, '[' + id + '] 10 条信念');
      t.eq(p.values.length, 7, '[' + id + '] 7 项价值观');
      t.eq(p.story.length, 7, '[' + id + '] 7 句成长故事');
      let round = null;
      try { round = JSON.parse(JSON.stringify(p)); } catch (e) { round = null; }
      t.ok(!!round && round.meta && round.meta.scriptId === id && !!round.dimensions, '[' + id + '] 档案可 JSON 序列化并往返（存档/导出依赖）');
    }

    const dim = function (id, d) { return runs[id].profile.dimensions[d]; };
    t.info('AC-6 六剧本大五 O/C/E/A/N（seed=' + SEED + '）', learn.scriptOrder.map(function (id) {
      return { script: id, O: dim(id, 'O'), C: dim(id, 'C'), E: dim(id, 'E'), A: dim(id, 'A'), N: dim(id, 'N') };
    }));
    const dN = dim('harsh', 'N') - dim('secure', 'N');
    const dA = dim('secure', 'A') - dim('harsh', 'A');
    t.ok(dN >= 12, 'AC-6 严厉 vs 安全：神经质差 dN=' + dN + '（要求 ≥12）');
    t.ok(dA >= 8, 'AC-6 安全 vs 严厉：宜人性差 dA=' + dA + '（要求 ≥8）');

    function groupPath(sim, outIds, inIds) {
      const W = sim.net.effectiveWeights();
      let sum = 0, cnt = 0;
      outIds.forEach(function (o) {
        const oj = N.OUTPUT_IDS.indexOf(o);
        inIds.forEach(function (i) {
          sum += W[oj][N.INPUT_IDS.indexOf(i)];
          cnt++;
        });
      });
      return sum / cnt;
    }
    const loudH = groupPath(runs.harsh.sim, ['fear', 'avoid'], ['loud']);
    const loudS = groupPath(runs.secure.sim, ['fear', 'avoid'], ['loud']);
    const critH = groupPath(runs.harsh.sim, ['shame', 'withdraw'], ['criticize']);
    const critS = groupPath(runs.secure.sim, ['shame', 'withdraw'], ['criticize']);
    t.info('AC-6 惩罚有效通路均值（行=输出，列=输入）', {
      harsh_loud: +loudH.toFixed(3), secure_loud: +loudS.toFixed(3),
      harsh_criticize: +critH.toFixed(3), secure_criticize: +critS.toFixed(3)
    });
    t.ok(loudH > loudS + 0.5, 'AC-6 harsh 的 loud→fear/avoid 通路（' + loudH.toFixed(3) + '）显著强于 secure（' + loudS.toFixed(3) + '）');
    t.ok(critH > critS + 0.5, 'AC-6 harsh 的 criticize→shame/withdraw 通路（' + critH.toFixed(3) + '）显著强于 secure（' + critS.toFixed(3) + '）');

    // 同 seed 可复现
    const rep1 = new HP.Simulator({ seed: SEED });
    const r1 = rep1.runScript('secure');
    const rep2 = new HP.Simulator({ seed: SEED });
    const r2 = rep2.runScript('secure');
    t.eq(rep1.net.weightChecksum(), rep2.net.weightChecksum(), '同 seed+剧本两次运行：权重校验和逐位一致');
    t.eq(JSON.stringify(r1.profile.dimensions), JSON.stringify(r2.profile.dimensions), '同 seed+剧本两次运行：大五档案一致');

    // AC-15 纯净性：剧本对象里只允许结构/文案键，不得写死性格/信念/结局
    const ALLOWED = { id: 1, name: 1, glyph: 1, tone: 1, tagline: 1, hypothesis: 1, description: 1, trials: 1, stages: 1, age: 1, ageLabel: 1, mode: 1, mix: 1 };
    const badKeys = [];
    function walk(o, path) {
      if (Array.isArray(o)) o.forEach(function (v, i) { walk(v, path + '[' + i + ']'); });
      else if (o && typeof o === 'object') {
        Object.keys(o).forEach(function (k) {
          if (!ALLOWED[k]) badKeys.push(path + '.' + k);
          walk(o[k], path + '.' + k);
        });
      }
    }
    // 根映射的键是六个剧本 id（动态标识），只检查每个剧本对象内部的键
    learn.scriptOrder.forEach(function (id) { walk(learn.scripts[id], 'scripts.' + id); });
    t.eq(badKeys.length, 0, 'AC-15 剧本只含结构/文案键，没有写死的性格、信念、价值观或结局字段' + (badKeys.length ? '：' + badKeys.slice(0, 6).join('，') : ''));

    learn.scriptOrder.forEach(function (id) {
      const sc = learn.scripts[id];
      t.eq(sc.stages.length, 4, '[' + id + '] 恰好 4 个年龄阶段');
      const sum = sc.stages.reduce(function (a, s) { return a + s.trials; }, 0);
      t.eq(sum, sc.trials, '[' + id + '] 各阶段 trial 合计等于剧本 trials=' + sc.trials);
      sc.stages.forEach(function (s, si) {
        t.eq(s.age, ['baby', 'toddler', 'preschool', 'school'][si], '[' + id + '] 阶段 ' + si + ' 年龄顺序合法');
        if (s.mode === 'uniform') {
          t.ok(!s.mix, '[' + id + '] 阶段 ' + si + ' uniform 模式不写死配比');
        } else {
          t.ok(Array.isArray(s.mix) && s.mix.length >= 1, '[' + id + '] 阶段 ' + si + ' 刺激配比非空');
          s.mix.forEach(function (pair) {
            t.ok(Array.isArray(pair) && !!N.stimulusById[pair[0]] && pair[1] > 0, '[' + id + '] 合法配比项 ' + JSON.stringify(pair));
          });
        }
      });
    });
  });

  /* ============================================================
   * 组 4：分步实验（AC-5 巴甫洛夫曲线 / 兔子泛化新叙事 / 步进等价）
   * ============================================================ */
  HP.SelfTest.group('分步实验：巴甫洛夫曲线与兔子泛化（AC-5/TR-7.2）', async function (t) {
    function recordsOf(expId) { return new HP.ExperimentRunner(expId).runAll(); }
    function phase(records, id) { return records.filter(function (r) { return r.phase === id; }); }

    const pr = recordsOf('pavlov');
    t.ok(pr.length >= 20, '巴甫洛夫完整运行产生 ' + pr.length + ' 条探测记录');
    const base = phase(pr, 'baseline');
    const acq = phase(pr, 'acquisition');
    const ext = phase(pr, 'extinction');
    const recov = phase(pr, 'recovery');
    t.ok(base.length === 1 && acq.length >= 6 && ext.length >= 10 && recov.length >= 3,
      '四阶段探测点齐全（base=' + base.length + ' acq=' + acq.length + ' ext=' + ext.length + ' rec=' + recov.length + '）');

    const b0 = base[0].value;
    const peak = Math.max.apply(null, acq.map(function (r) { return r.value; }));
    const extEnd = ext[ext.length - 1].value;
    const recMax = Math.max.apply(null, recov.map(function (r) { return r.value; }));
    t.approx(b0, 0.5, 0.06, '基线铃声愉悦接近中性 0.50');
    t.ok(peak >= 0.60 && peak - b0 >= 0.35, 'AC-5 习得峰值 ' + peak.toFixed(3) + ' ≥0.60 且较基线升幅 ' + (peak - b0).toFixed(3) + ' ≥0.35');
    t.ok((peak - extEnd) / peak >= 0.40, 'AC-5 消退末值 ' + extEnd.toFixed(3) + ' 较峰值 ' + peak.toFixed(3) + ' 回落 ' + Math.round(100 * (peak - extEnd) / peak) + '% ≥40%');
    t.ok(recMax > extEnd + 0.05, 'AC-5 休息后自然恢复峰值 ' + recMax.toFixed(3) + ' 明显高于消退末 ' + extEnd.toFixed(3));

    let acqRev = 0;
    for (let i = 1; i < acq.length; i++) if (acq[i].value < acq[i - 1].value - 0.02) acqRev++;
    let extJump = 0;
    for (let j = 1; j < ext.length; j++) if (ext[j].value > ext[j - 1].value + 0.06) extJump++;
    t.eq(acqRev, 0, '习得曲线整体单调平滑（无 >0.02 的回落）');
    t.eq(extJump, 0, '消退曲线整体下行平滑（无 >0.06 的反弹）');

    // _flatten 重复探测回归：同一 phase|label|trial|value 不得出现两次
    const keys = pr.map(function (r) { return [r.phase, r.label, r.trial, r.value.toFixed(4)].join('|'); });
    t.eq(new Set(keys).size, keys.length, '每个探测点只记录一次（无重复扁平化记录）');

    // next() 步进与 runAll 等价（实验视图靠 next 驱动）
    const runner = new HP.ExperimentRunner('pavlov');
    let guard = 0;
    while (!runner.finished && guard++ < 100000) runner.next();
    t.eq(runner.records.length, pr.length, 'next() 分步与 runAll 记录数一致');
    t.eq(JSON.stringify(runner.records.map(function (r) { return r.value; })),
         JSON.stringify(pr.map(function (r) { return r.value; })),
         'next() 与 runAll 曲线逐点一致');
    const curve = runner.phaseCurve();
    t.eq(curve.reduce(function (a, c) { return a + c.points.length; }, 0), pr.length, 'phaseCurve 聚合覆盖全部记录');

    // 兔子情绪泛化 + 「温柔经验的扩散」诚实叙事
    const rr = recordsOf('rabbit');
    const post = {};
    phase(rr, 'posttest').forEach(function (r) { post[r.label] = r.value; });
    const after = {};
    phase(rr, 'discrimination').forEach(function (r) { after[r.label] = r.value; });
    const pre = {};
    phase(rr, 'pretest').forEach(function (r) { pre[r.label] = r.value; });
    const rPost = post['训练后·毛绒兔'], sPost = post['训练后·相似玩偶'],
      carPost = post['训练后·小火车'], bellPost = post['训练后·铃声'];
    t.info('兔子实验训练后/安抚后', {
      rabbit: rPost, similar: sPost, car: carPost, bell: bellPost,
      rabbitAfter: after['安抚后·毛绒兔'], similarAfter: after['安抚后·相似玩偶']
    });
    t.ok(rPost >= 0.55, '兔子：条件化后毛绒兔恐惧 ' + rPost + ' ≥0.55');
    t.ok(sPost >= 0.55, '兔子：泛化到相似玩偶，恐惧 ' + sPost + ' ≥0.55');
    t.ok(sPost > carPost + 0.10, '兔子：相似玩偶反应高于不相似小火车（' + sPost + ' vs ' + carPost + '，差 >0.10）');
    t.ok(sPost > bellPost + 0.10, '兔子：相似玩偶反应高于纯声音铃声对照（' + sPost + ' vs ' + bellPost + '，差 >0.10）');
    t.ok(rPost > pre['训练前·毛绒兔'] + 0.20, '兔子：毛绒兔恐惧较训练前显著上升（' + pre['训练前·毛绒兔'] + ' → ' + rPost + '）');
    t.ok(sPost - after['安抚后·相似玩偶'] >= 0.15, '温柔经验扩散：相似玩偶安抚后下降 ≥0.15（' + sPost + ' → ' + after['安抚后·相似玩偶'] + '）');
    t.ok(rPost - after['安抚后·毛绒兔'] >= 0.15, '温柔经验沿共享表征扩散：毛绒兔也软化 ≥0.15（' + rPost + ' → ' + after['安抚后·毛绒兔'] + '）');
  });

  /* ============================================================
   * 组 5：本地存档与分岔复现（AC-7）——使用真实 localStorage，结束清理
   * ============================================================ */
  HP.SelfTest.group('本地存档：槽位/自动保存/导入导出/分岔（AC-7）', async function (t) {
    if (!HP.Storage || !HP.Simulator) { t.ok(false, 'Storage/Simulator 模块未加载'); return; }
    const S = HP.Storage;
    const ls = window.localStorage;
    const savedRaw = ls.getItem(S.KEY);
    const preCorrupt = {};
    for (let i = 0; i < ls.length; i++) {
      const k = ls.key(i);
      if (k && k.indexOf(S.KEY + '-corrupt-') === 0) preCorrupt[k] = 1;
    }
    const newCorruptKeys = [];

    function applyItem(sim, item) {
      if (typeof item === 'string') sim.applyExperience(item);
      else sim.applyExperience(item.id, item.opts || {});
    }
    function mkSim(seed, seq) {
      const sim = new HP.Simulator({ seed: seed });
      (seq || []).forEach(function (item) { applyItem(sim, item); });
      return sim;
    }

    try {
      S.resetAll();

      // 槽位创建 / 校验 / 往返
      const sim = mkSim(4242, [
        { id: 'hug', opts: { reward: 0.6 } }, { id: 'praise', opts: { reward: 0.6 } },
        'gaze', 'play', 'hug', 'soothe', 'call', 'feed', 'pat', 'story', 'imitate', 'explore'
      ]);
      const slot = S.slotFromSimulator(sim, { name: '自测·安全样本' });
      t.eq(S.validateSlot(slot), null, 'slotFromSimulator 产物通过 validateSlot');
      const saved = S.upsertSlot(slot);
      t.ok(!!saved.id && saved.name === '自测·安全样本', 'upsert 返回规范化槽位');
      const got = S.getSlot(saved.id);
      t.ok(!!got && got.history.length === 12 && got.network.W3.length === 18, 'getSlot 往返：历史与网络快照完整');
      t.eq(S.listSlots().length, 1, '当前 1 个手动槽');

      // 同 id 为更新
      const updated = S.upsertSlot(S.slotFromSimulator(mkSim(4242, ['hug']), { id: saved.id, name: '自测·改名' }));
      t.eq(updated.id, saved.id, '同 id upsert 保持 id');
      t.eq(S.listSlots().length, 1, '同 id upsert 是更新而非新增');
      t.eq(S.getSlot(saved.id).name, '自测·改名', '更新内容生效');
      t.eq(S.getSlot(saved.id).createdAt, saved.createdAt, '更新保留 createdAt');

      // 槽位上限与最旧淘汰
      S.resetAll();
      for (let k = 0; k < S.SLOT_LIMIT; k++) {
        S.upsertSlot(S.slotFromSimulator(mkSim(k + 1, ['hug']), { id: 'lim_' + k, name: '限' + k }));
      }
      t.eq(S.listSlots().length, S.SLOT_LIMIT, '手动槽达到上限 ' + S.SLOT_LIMIT);
      S.getSlot('lim_0').updatedAt = 1000; // 显式指定最旧槽，避免同毫秒时间戳歧义
      for (let k = 1; k < S.SLOT_LIMIT; k++) S.getSlot('lim_' + k).updatedAt = 2000 + k;
      const over = S.upsertSlot(S.slotFromSimulator(mkSim(999, ['scold']), { id: 'overflow_new', name: '溢出槽' }));
      t.eq(S.listSlots().length, S.SLOT_LIMIT, '满槽写入不增加数量（淘汰最旧）');
      t.eq(over.id, 'lim_0', '满槽写入沿用最旧槽的 id');
      t.eq(S.getSlot('lim_0').name, '溢出槽', '最旧槽被新内容覆盖');
      t.ok(!S.getSlot('overflow_new'), '临时新 id 被旧槽 id 替换');
      for (let k = 1; k < S.SLOT_LIMIT; k++) t.eq(S.getSlot('lim_' + k).name, '限' + k, '其余槽位保留：lim_' + k);

      // 自动保存（400ms 防抖；测试主动 persist，并等待定时器排空，避免迟到写入）
      S.saveAuto(S.slotFromSimulator(mkSim(7, ['play', 'explore']), { name: '自动样本' }));
      S.persist();
      const auto = S.getSlot('auto');
      t.ok(!!auto && auto.id === 'auto' && auto.kind === 'auto' && auto.history.length === 2, 'saveAuto+persist 后自动槽可读');
      t.eq(S.listSlots().length, S.SLOT_LIMIT, '自动槽不占手动槽名额');
      await new Promise(function (resolve) { setTimeout(resolve, 460); });

      // 单槽导出 / 导入
      const slotText = S.exportJSON(S.getSlot('lim_1'));
      t.ok(slotText.indexOf('hp-mind-slot') >= 0, '单槽导出 JSON 带 hp-mind-slot 类型');
      const impSlot = S.importJSON(slotText);
      t.ok(impSlot.ok && impSlot.kind === 'slot', '单槽 JSON 导入返回 ok/slot');
      t.eq(S.getSlot('lim_1').name, '限1', '导入同 id 槽位通过校验并落库');

      // 完整备份 / 恢复
      const backupText = S.exportJSON();
      const backup = JSON.parse(backupText);
      t.eq(backup.type, 'hp-mind-backup', '无参 exportJSON 生成完整备份');
      t.eq(backup.db.slots.length, S.SLOT_LIMIT, '备份包含全部手动槽');
      t.ok(!!backup.db.auto, '备份包含自动槽');
      S.resetAll();
      t.eq(S.listSlots().length, 0, 'resetAll 清空手动槽');
      const impBackup = S.importJSON(backupText);
      t.ok(impBackup.ok && impBackup.kind === 'backup' && impBackup.slots === S.SLOT_LIMIT, '完整备份导入成功并恢复槽数');
      t.ok(!!S.getSlot('auto'), '自动槽随备份恢复');

      // 非法输入降级
      t.eq(S.importJSON('this is not json').ok, false, '非法 JSON 被拒绝');
      t.eq(S.importJSON('{"version":1,"type":"hp-mind-slot","slot":{"id":"bad"}}').ok, false, '缺网络的坏槽被拒绝');

      // 损坏 JSON：隔离 + 空库降级，不抛异常
      ls.setItem(S.KEY, '{broken-json');
      let db = null, loadErr = null;
      try { db = S.load(); } catch (e) { loadErr = e; }
      t.ok(!loadErr, '损坏存档不会让 load() 抛异常');
      t.ok(db && Array.isArray(db.slots) && db.slots.length === 0 && db.version === 1, '损坏后回退到空库');
      for (let i = 0; i < ls.length; i++) {
        const k = ls.key(i);
        if (k && k.indexOf(S.KEY + '-corrupt-') === 0 && !preCorrupt[k]) newCorruptKeys.push(k);
      }
      t.ok(newCorruptKeys.length >= 1, '损坏原件被隔离到 hp-mind-v1-corrupt-<ts>（新增 ' + newCorruptKeys.length + ' 个隔离键）');

      // AC-7 分岔：同起点 + 不同序列 → 不同权重；各自重放可复现
      const prefix = ['gaze', 'hug', 'call', 'feed'];
      const seqA = [
        { id: 'hug', opts: { reward: 0.65 } }, { id: 'praise', opts: { reward: 0.6 } },
        'play', 'explore'
      ];
      const seqB = [
        { id: 'scold', opts: { reward: -0.6 } }, { id: 'ignore', opts: { reward: -0.4 } },
        'thunder', 'deny'
      ];
      const f1 = mkSim(31337, prefix.concat(seqA));
      const f2 = mkSim(31337, prefix.concat(seqB));
      const sumA = f1.net.weightChecksum();
      const sumB = f2.net.weightChecksum();
      t.ok(sumA !== sumB, '同一成长起点经历不同序列 → 权重分岔（校验和不同）');
      const f1r = mkSim(31337, prefix.concat(seqA));
      t.eq(f1r.net.weightChecksum(), sumA, '同 seed 同序列重放：A 路径逐位复现');
      const f2r = mkSim(31337, prefix.concat(seqB));
      t.eq(f2r.net.weightChecksum(), sumB, '同 seed 同序列重放：B 路径逐位复现');

      // 检查点：回到分岔点后可改走另一条序列
      const f3 = mkSim(31337, prefix);
      const cpSum = f3.net.weightChecksum();
      f3.checkpoint('fork');
      f3.applyExperience('hug', { reward: 0.65 });
      t.ok(f3.net.weightChecksum() !== cpSum, '检查点后继续学习，权重离开分岔点');
      t.eq(f3.restoreCheckpoint('fork'), true, 'restoreCheckpoint 命中已存检查点');
      t.eq(f3.net.weightChecksum(), cpSum, '恢复检查点：网络权重逐位回到分岔点');
      f3.applyExperience('scold', { reward: -0.6 });
      t.ok(f3.net.weightChecksum() !== sumA, '从同一分岔点改走厌恶经历，得到与 A 不同的新分支');
    } finally {
      try { S.resetAll(); } catch (e) { /* ignore */ }
      newCorruptKeys.forEach(function (k) { try { ls.removeItem(k); } catch (e) { /* ignore */ } });
      if (savedRaw === null) { try { ls.removeItem(S.KEY); } catch (e) { /* ignore */ } }
      else { try { ls.setItem(S.KEY, savedRaw); } catch (e) { /* ignore */ } }
    }
  });

  /* ============================================================
   * 组 6：分龄养育场景 + 内联 SVG 插画契约（FR-5 / AC-1 / AC-12）
   * ============================================================ */
  HP.SelfTest.group('养育场景与插画数据契约', async function (t) {
    const list = HP.Data.scenarios;
    t.eq(list.length, 8, '恰好 8 个养育场景');
    const stageCount = { baby: 0, toddler: 0, preschool: 0, school: 0 };
    const artKeys = HP.SceneArt.keys.slice();
    t.eq(artKeys.length, 8, 'SceneArt 恰好注册 8 幅插画');

    list.forEach(function (sc) {
      stageCount[sc.ageStage] = (stageCount[sc.ageStage] || 0) + 1;
      ['id', 'ageStage', 'ageLabel', 'title', 'situation', 'childState', 'art'].forEach(function (k) {
        t.ok(sc[k] !== undefined && sc[k] !== null && String(sc[k]).length > 0, '[' + (sc.id || '?') + '] 字段 ' + k + ' 非空');
      });
      t.eq(sc.options.length, 4, '[' + sc.id + '] 恰好 4 个选项');
      t.ok(artKeys.indexOf(sc.art) >= 0, '[' + sc.id + '] art 键已注册：' + sc.art);
      sc.options.forEach(function (op) {
        ['id', 'label', 'hint', 'consequence', 'teachPoint'].forEach(function (k) {
          t.ok(typeof op[k] === 'string' && op[k].length >= 4, '[' + sc.id + '/' + op.id + '] ' + k + ' 是非空中文文案');
        });
        t.ok(op.apply && Array.isArray(op.apply.stimIds) && op.apply.stimIds.length >= 1, '[' + sc.id + '/' + op.id + '] apply.stimIds 为非空数组');
        op.apply.stimIds.forEach(function (sid) {
          t.ok(!!HP.Data.neuro.stimulusById[sid], '[' + sc.id + '/' + op.id + '] 刺激 id 合法：' + sid);
        });
        t.ok(op.apply.intensity >= 0.5 && op.apply.intensity <= 1.5, '[' + sc.id + '/' + op.id + '] intensity∈[.5,1.5]（' + op.apply.intensity + '）');
        t.ok(op.apply.reward >= -1 && op.apply.reward <= 1, '[' + sc.id + '/' + op.id + '] reward∈[-1,1]（' + op.apply.reward + '）');
      });
    });
    t.eq(stageCount.baby, 2, '婴儿期场景 2 个');
    t.eq(stageCount.toddler, 2, '幼儿期场景 2 个');
    t.eq(stageCount.preschool, 2, '学龄前场景 2 个');
    t.eq(stageCount.school, 2, '学龄期场景 2 个');
    t.eq(list.map(function (s) { return s.id; }).sort().join(','), artKeys.slice().sort().join(','), '场景 id 集合与插画键集合一一对应');

    artKeys.forEach(function (k) {
      const svg = HP.SceneArt.svg(k);
      const low = String(svg).toLowerCase();
      t.ok(typeof svg === 'string' && svg.indexOf('<svg') >= 0 && svg.indexOf('viewBox="0 0 320 200"') >= 0, '插画 ' + k + ' 是 320×200 内联 SVG');
      // 零依赖红线唯一例外：SVG 标准命名空间标识符（不会发起网络请求）
      const stripped = svg.split('http://www.w3.org/2000/svg').join('');
      t.ok(stripped.indexOf('http://') < 0 && stripped.indexOf('https://') < 0, '插画 ' + k + ' 除 SVG 命名空间外无任何外链');
      t.ok(!/(?:xlink:)?href\s*=\s*["']https?:/i.test(svg), '插画 ' + k + ' 无外部 href 引用');
      t.ok(low.indexOf('<script') < 0 && low.indexOf('</script') < 0, '插画 ' + k + ' 不含 script 标签');
    });
    t.eq(HP.SceneArt.svg('__not_exist__'), HP.SceneArt.svg('night_cry'), '未知插画键安全回退到 night_cry');
  });

  /* ============================================================
   * 组 7：知识地图 / 人脑×大模型对照数据契约（AC-8 / AC-9）
   * ============================================================ */
  HP.SelfTest.group('知识地图与对照数据契约（AC-8/AC-9）', async function (t) {
    const K = HP.Data.knowledge;
    const N = HP.Data.neuro;
    const L = HP.Data.learn;
    const VIEWS = ['home', 'lab', 'experiments', 'growth', 'map', 'compare', 'human-llm', 'about'];
    t.ok(!!K && Array.isArray(K.nodes) && Array.isArray(K.edges), '知识库 nodes/edges 存在');

    const ids = {};
    const domains = { body: 0, mind: 0, ai: 0, bridge: 0 };
    K.nodes.forEach(function (n) {
      t.ok(!ids[n.id], '节点 id 唯一：' + n.id);
      ids[n.id] = 1;
      domains[n.domain] = (domains[n.domain] || 0) + 1;
      ['id', 'label', 'domain', 'summary'].forEach(function (k) {
        t.ok(typeof n[k] === 'string' && n[k].length > 0, '节点 ' + n.id + ' 的 ' + k + ' 非空');
      });
      t.ok(Array.isArray(n.detail) && n.detail.length >= 2 && n.detail.every(function (d) { return typeof d === 'string' && d.length >= 10; }),
        '节点 ' + n.id + ' detail 为多条实质讲解段落');
      if (n.simulator) {
        const s = n.simulator;
        t.ok(['neuron', 'stimulus', 'script', 'experiment', 'view'].indexOf(s.type) >= 0, '节点 ' + n.id + ' simulator.type 合法：' + s.type);
        if (s.type === 'neuron') t.ok(N.INPUT_IDS.concat(N.OUTPUT_IDS).indexOf(s.target) >= 0, '节点 ' + n.id + ' 神经元深链存在：' + s.target);
        else if (s.type === 'stimulus') t.ok(!!N.stimulusById[s.target], '节点 ' + n.id + ' 刺激深链存在：' + s.target);
        else if (s.type === 'script') t.ok(L.scriptOrder.indexOf(s.target) >= 0, '节点 ' + n.id + ' 剧本深链存在：' + s.target);
        else if (s.type === 'experiment') t.ok(L.experimentOrder.indexOf(s.target) >= 0, '节点 ' + n.id + ' 实验深链存在：' + s.target);
        else if (s.type === 'view') t.ok(VIEWS.indexOf(s.target) >= 0, '节点 ' + n.id + ' 视图深链合法：' + s.target);
      }
    });
    t.eq(K.nodes.length, 67, '知识节点总数 67（AC-8 要求 ≥52）');
    t.ok(domains.body >= 12, '身体/脑域节点 ≥12（实际 ' + domains.body + '）');
    t.ok(domains.mind >= 16, '心智域节点 ≥16（实际 ' + domains.mind + '）');
    t.ok(domains.ai >= 16, '人工智能域节点 ≥16（实际 ' + domains.ai + '）');
    t.ok(domains.bridge >= 8, '桥接域节点 ≥8（实际 ' + domains.bridge + '）');
    t.info('知识四域计数', domains);

    t.eq(K.edges.length, 125, '知识边总数 125');
    const edgeKeys = {};
    let badEdges = 0;
    K.edges.forEach(function (e) {
      if (!ids[e.s] || !ids[e.t] || e.s === e.t) badEdges++;
      const key = e.s + '|' + e.t;
      if (edgeKeys[key]) badEdges++;
      edgeKeys[key] = 1;
      t.ok(typeof e.label === 'string' && e.label.length > 0, '边 ' + key + ' 带关系标签');
    });
    t.eq(badEdges, 0, '全部边端点存在、无自环、无重复');

    t.eq(K.paths.length, 3, '恰好 3 条引导路径');
    K.paths.forEach(function (p) {
      t.ok(p.steps.length >= 6 && p.steps.length <= 8, '路径「' + p.title + '」步数 6..8（实际 ' + p.steps.length + '）');
      p.steps.forEach(function (st) {
        t.ok(!!ids[st.node] && typeof st.say === 'string' && st.say.length >= 8, '路径 ' + p.id + ' 步骤合法：' + st.node);
      });
    });

    t.eq(K.compareRows.length, 13, '人脑×大模型对照 13 行（AC-9 要求 ≥12）');
    K.compareRows.forEach(function (r) {
      ['dim', 'brain', 'llm', 'sim'].forEach(function (k) {
        t.ok(typeof r[k] === 'string' && r[k].length >= 4, '对照行「' + r.dim + '」的 ' + k + ' 为实质文本');
      });
    });

    t.eq(K.linkCards.length, 5, '恰好 5 张情境深链卡');
    K.linkCards.forEach(function (c) {
      t.ok(c.deep && VIEWS.indexOf(c.deep.view) >= 0, '卡片「' + c.title + '」deep.view 合法：' + (c.deep && c.deep.view));
      const d = c.deep || {};
      if (d.view === 'experiments') t.ok(L.experimentOrder.indexOf(d.target) >= 0, '卡片深链实验存在：' + d.target);
      else if (d.view === 'growth') t.ok(L.scriptOrder.indexOf(d.target) >= 0, '卡片深链剧本存在：' + d.target);
      else if (d.view === 'map') t.ok(!!ids[d.target], '卡片深链知识节点存在：' + d.target);
      else t.ok(typeof d.target === 'string', '卡片「' + c.title + '」目标为概念锚点/空串：' + d.target);
    });
  });

  // 自动运行（页面加载后）
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', HP.SelfTest.run);
  else HP.SelfTest.run();
})();
