/* ============================================================
 * 《人的原理》涌现档案模块（Task 4 / AC-6 / AC-15）
 *
 * 性格（大五）、情绪底色、行为模式、信念卡、价值观、成长曲线与故事，
 * 全部由【网络当前权重 + 经历历史】按本文件公开的公式计算。
 * 本模块不接收、也不存在任何"剧本 → 性格结论"的硬编码字段。
 *
 * 所有仿射/加权系数集中在 HP.Profile.CALIBRATION，便于自测标定。
 * 这是科普级的操作化映射，不是心理测量量表，更不是医学诊断。
 * ============================================================ */
(function () {
  'use strict';
  const HP = (window.HP = window.HP || {});

  /* ---------------- 标定常量（调参只改这里，并在 tasks.md 记录） ---------------- */
  const CALIBRATION = {
    version: 1,
    recentWindow: 40,        // 情绪/行为底色取最近 40 trial
    volatilityScale: 0.20,   // 负性情绪逐 trial 标准差的归一化尺度
    // 维度合成：score = clamp(round(50 + (raw - center) * gain * 100), 2, 98)
    dims: {
      O: { center: 0.5, gain: 1.35, name: '开放性', hint: '对新鲜经验的好奇、想象与尝试意愿' },
      C: { center: 0.5, gain: 1.25, name: '尽责性', hint: '面对挫折时的坚持、计划与冲动控制' },
      E: { center: 0.5, gain: 1.35, name: '外向性', hint: '向外靠近、表达与从关系中获得能量的倾向' },
      A: { center: 0.5, gain: 1.30, name: '宜人性', hint: '合作、分享、体谅与克制攻击的倾向' },
      N: { center: 0.5, gain: 1.45, name: '神经质', hint: '负性情绪的强度、波动与警报通路敏感度' }
    },
    belief: { center: 0.5, gain: 1.35 },   // 信念置信度同样做轻度拉开
    value: { center: 0.5, gain: 1.20 },    // 价值观分数
    curveBins: 10,                          // 无快照时历史分箱上限
    curveMinBins: 8                         // TR-4.1 成长曲线点数 >= 8
  };

  const PLASTICITY_NOTE = '这些分数只描述"当前这段经历塑造出的连接倾向"，不是终身判决：新的回应、新的经历会继续改写权重，人的网络一生都保留可塑性。';
  const NON_DIAGNOSIS_NOTE = '本档案是简化科普模型的输出，不是心理测量、临床评估或医学诊断。';

  /* ---------------- 标准化探测情境（固定向量，所有档案同一把尺子） ---------------- */
  const PROBES = {
    care:        { touch: 0.9, warmth: 0.7, sound: 0.5, face: 0.4, callname: 0.3 },
    threat:      { loud: 1.0, criticize: 0.8, pain: 0.5 },
    novel:       { novel: 1.0, encourage: 0.5 },
    frustration: { separation: 0.7, criticize: 0.6, loud: 0.4 },
    social:      { face: 0.9, mimic: 0.6, callname: 0.6, praise: 0.35 },
    explore:     { novel: 0.8, encourage: 0.9, face: 0.25 },
    distress:    { pain: 0.8, discomfort: 0.6, loud: 0.4 },
    neutral:     {}
  };

  const NEG_EMO = ['fear', 'anger', 'sad', 'shame'];
  const POS_EMO = ['joy', 'trust', 'calm'];

  // 刺激 → 价值观类别（一个刺激可服务多个价值观；压力类刺激只塑造信念/神经质，不计入正向价值）
  const VALUE_STIM = {
    relatedness: { name: '关系与陪伴', ids: ['gaze', 'call', 'imitate', 'soothe'] },
    security:    { name: '安全与安稳', ids: ['hug', 'soothe', 'pat', 'story'] },
    exploration: { name: '探索与成长', ids: ['play', 'explore'] },
    achievement: { name: '成就与胜任', ids: ['praise', 'explore'] },
    autonomy:    { name: '自主与主张', ids: ['explore', 'play', 'imitate'] },
    order:       { name: '秩序与服从', ids: ['scold', 'deny', 'label'] },
    comfort:     { name: '舒适与享乐', ids: ['feed', 'pat', 'hug'] }
  };
  const NURTURE_IDS = ['hug', 'soothe', 'feed', 'gaze', 'call', 'pat', 'play', 'imitate', 'explore', 'story', 'praise'];
  const STRESS_IDS = ['scold', 'thunder', 'hurt', 'leave', 'deny', 'label', 'ignore'];
  const DISTRESS_IDS = ['hurt', 'thunder'];
  const SHARE_IDS = ['hug', 'play', 'imitate', 'explore', 'praise'];

  /* ---------------- 小工具 ---------------- */
  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function clamp01(v) { return clamp(v, 0, 1); }
  function f2(v) { return (Math.round(v * 100) / 100).toFixed(2); }
  function f3(v) { return (Math.round(v * 1000) / 1000).toFixed(3); }
  function wavg(pairs) {
    let s = 0, w = 0;
    for (let i = 0; i < pairs.length; i++) { s += pairs[i][0] * pairs[i][1]; w += pairs[i][1]; }
    return w > 0 ? s / w : 0.5;
  }
  function stdOf(arr) {
    if (!arr || arr.length < 2) return 0;
    let m = 0;
    for (let i = 0; i < arr.length; i++) m += arr[i];
    m /= arr.length;
    let v = 0;
    for (let i = 0; i < arr.length; i++) { const d = arr[i] - m; v += d * d; }
    return Math.sqrt(v / arr.length);
  }
  function mapScore(raw, cal) {
    const s = 50 + (clamp01(raw) - cal.center) * cal.gain * 100;
    return Math.round(clamp(s, 2, 98));
  }
  function mapConf(raw) {
    const c = CALIBRATION.belief;
    return clamp01(0.5 + (clamp01(raw) - c.center) * c.gain);
  }
  function mapValue(raw) {
    const c = CALIBRATION.value;
    return Math.round(clamp(50 + (clamp01(raw) - c.center) * c.gain * 100, 2, 98));
  }

  /* ---------------- 计算上下文：缓存探测、窗口均值、有效通路 ---------------- */
  function createContext(net, history) {
    const N = HP.Data.neuro;
    const O = N.outputIndex, I = N.inputIndex;
    const hist = Array.isArray(history) ? history : [];
    const win = hist.slice(-CALIBRATION.recentWindow);
    const probeCache = {};
    const eff = net.effectiveWeights();

    function outMean(id, list) {
      const arr = list || win;
      const j = O[id];
      if (!arr.length) {
        const p = probe('neutral').o;
        return p[j];
      }
      let s = 0, n = 0;
      for (let i = 0; i < arr.length; i++) {
        const e = arr[i];
        if (e && e.out && typeof e.out[j] === 'number') { s += e.out[j]; n++; }
      }
      if (!n) return probe('neutral').o[j];
      return s / n;
    }

    function probe(name) {
      if (probeCache[name]) return probeCache[name];
      const vec = N.toInputVector({ vec: PROBES[name] || {} });
      const act = net.probe(vec);
      probeCache[name] = act;
      return act;
    }

    function pathRaw(outIds, inIds) {
      let s = 0, c = 0;
      for (let a = 0; a < outIds.length; a++) {
        const j = O[outIds[a]];
        for (let b = 0; b < inIds.length; b++) {
          const i = I[inIds[b]];
          if (j !== undefined && i !== undefined) { s += eff[j][i]; c++; }
        }
      }
      return c ? s / c : 0;
    }
    function path01(outIds, inIds) { return 0.5 + 0.5 * Math.tanh(pathRaw(outIds, inIds)); }

    // 刺激计数与奖惩共现
    const counts = {};
    const classReward = {};   // cls -> {sum, n}
    const classCount = {};
    let nurtureN = 0, stressN = 0;
    let relPos = 0, stressNeg = 0;
    hist.forEach(function (e) {
      const ids = e.stimIds || [];
      const r = Number(e.reward) || 0;
      const inten = Number(e.intensity) || 1;
      ids.forEach(function (sid) {
        counts[sid] = (counts[sid] || 0) + 1;
        if (NURTURE_IDS.indexOf(sid) >= 0) nurtureN++;
        if (STRESS_IDS.indexOf(sid) >= 0) stressN++;
        if (VALUE_STIM.relatedness.ids.indexOf(sid) >= 0 && r > 0) relPos += r * inten;
        if (STRESS_IDS.indexOf(sid) >= 0 && r < 0) stressNeg += -r * inten;
        Object.keys(VALUE_STIM).forEach(function (cls) {
          if (VALUE_STIM[cls].ids.indexOf(sid) >= 0) {
            classCount[cls] = (classCount[cls] || 0) + 1;
            if (!classReward[cls]) classReward[cls] = { sum: 0, n: 0 };
            classReward[cls].sum += r;
            classReward[cls].n += 1;
          }
        });
      });
    });

    // 回应性：疼痛/巨响等痛苦经历后的 2 个 trial 内是否出现安抚
    let distressN = 0, responded = 0;
    for (let i = 0; i < hist.length; i++) {
      const ids = hist[i].stimIds || [];
      if (ids.some(function (sid) { return DISTRESS_IDS.indexOf(sid) >= 0; })) {
        distressN++;
        let ok = false;
        for (let k = i + 1; k <= Math.min(hist.length - 1, i + 2); k++) {
          const nids = hist[k].stimIds || [];
          if (nids.some(function (sid) { return NURTURE_IDS.indexOf(sid) >= 0; })) { ok = true; break; }
        }
        if (ok) responded++;
      }
    }

    // 负性情绪波动率
    const negSeries = win.map(function (e) {
      return NEG_EMO.reduce(function (s, id) { return s + (e.out ? e.out[O[id]] : 0.5); }, 0) / NEG_EMO.length;
    });
    const negVol = stdOf(negSeries);
    const iVol = clamp01(negVol / CALIBRATION.volatilityScale);

    const socialReward = clamp01(0.5 + ((relPos - stressNeg) / Math.max(1, hist.length)) * 1.5);
    const nurtureRatio = hist.length ? nurtureN / hist.length : 0.5;
    const stressRatio = hist.length ? stressN / hist.length : 0;
    const critRatio = hist.length ? ((counts.scold || 0) + (counts.label || 0)) / hist.length : 0;
    const exploreRatio = hist.length ? SHARE_IDS.reduce(function (s, id) { return s + (counts[id] || 0); }, 0) / hist.length : 0;
    const respRate = distressN ? responded / distressN : null;

    return {
      N: N, O: O, I: I, net: net, hist: hist, win: win,
      outMean: outMean, probe: probe, pathRaw: pathRaw, path01: path01,
      eff: eff, counts: counts, classReward: classReward, classCount: classCount,
      nurtureN: nurtureN, stressN: stressN, nurtureRatio: nurtureRatio, stressRatio: stressRatio,
      critRatio: critRatio, exploreRatio: exploreRatio,
      distressN: distressN, responded: responded, respRate: respRate,
      negVol: negVol, iVol: iVol, socialReward: socialReward
    };
  }

  /* ---------------- 大五维度（公开加权公式） ---------------- */
  function computeDimensions(c) {
    const O = c.O;
    const om = function (id) { return c.outMean(id); };
    const p = function (name) { return c.probe(name).o; };
    const p01 = function (a, b) { return c.path01(a, b); };

    const pNovel = p('novel'), pExplore = p('explore'), pSocial = p('social');
    const pFrust = p('frustration'), pThreat = p('threat'), pCare = p('care'), pDistress = p('distress');

    // 开放性 = 探索/好奇的长期表达 + 标准化新异探测 + 新异→探索有效通路 + 好奇不伴随恐惧
    const Oraw = wavg([
      [om('explore_act'), 0.24],
      [om('surprise'), 0.14],
      [pExplore[O.explore_act], 0.22],
      [p01(['explore_act', 'surprise'], ['novel', 'encourage']), 0.24],
      [clamp01(1 - pNovel[O.fear]), 0.16]
    ]);

    // 尽责性 = 挫折探测下坚持/顺从相对冲动攻击的优势 + 日常配合与低攻击 + 相关通路
    const persist = (pFrust[O.comply] + pFrust[O.explore_act]) / 2;
    const frustCtrl = clamp01(0.5 + 1.1 * (persist - pFrust[O.attack]));
    const Craw = wavg([
      [frustCtrl, 0.30],
      [om('comply'), 0.18],
      [clamp01(1 - om('attack')), 0.18],
      [p01(['comply', 'explore_act'], ['criticize', 'encourage']), 0.16],
      [p01(['explore_act', 'joy'], ['praise', 'encourage']), 0.18]
    ]);

    // 外向性 = 趋近/微笑相对退缩/悲伤 + 社交探测 + 社交通路
    const Eraw = wavg([
      [om('approach'), 0.18],
      [om('smile'), 0.14],
      [clamp01(1 - om('withdraw')), 0.14],
      [clamp01(1 - om('sad')), 0.10],
      [p01(['approach', 'smile', 'joy'], ['face', 'callname', 'mimic']), 0.22],
      [wavg([[pSocial[O.approach], 0.5], [pSocial[O.smile], 0.5]]), 0.22]
    ]);

    // 宜人性 = 分享/顺从/趋近 + 低攻击 + 社交奖励共现 + 分享通路
    const Araw = wavg([
      [om('share'), 0.22],
      [om('comply'), 0.13],
      [om('approach'), 0.12],
      [clamp01(1 - om('attack')), 0.15],
      [c.socialReward, 0.14],
      [p01(['share', 'approach'], ['mimic', 'face', 'praise', 'touch']), 0.24]
    ]);

    // 神经质 = 负性情绪均值 + 波动率 + 惩罚通路 + 低平静信任 + 威胁/羞耻探测
    const negAff = wavg(NEG_EMO.map(function (id) { return [om(id), 0.25]; }));
    const negProbe = wavg([
      [pThreat[O.fear], 0.40],
      [pFrust[O.shame], 0.30],
      [pDistress[O.cry], 0.30]
    ]);
    // 惩罚通路按"刺激—协同输出"分组，各组先各自归一再按心理意义加权，
    // 避免把巨响→恐惧、批评→羞耻、分离→悲伤等异质单元放进同一个 4×4 宽平均里互相抵消。
    const punPath = wavg([
      [p01(['fear', 'avoid'], ['loud']), 0.34],
      [p01(['shame', 'withdraw'], ['criticize']), 0.30],
      [p01(['sad', 'withdraw'], ['separation']), 0.20],
      [p01(['fear'], ['pain']), 0.16]
    ]);
    const Nraw = wavg([
      [negAff, 0.30],
      [c.iVol, 0.16],
      [punPath, 0.22],
      [clamp01(1 - (om('calm') + om('trust')) / 2), 0.16],
      [negProbe, 0.16]
    ]);

    const raws = { O: Oraw, C: Craw, E: Eraw, A: Araw, N: Nraw };
    const bigFive = {};
    Object.keys(CALIBRATION.dims).forEach(function (k) {
      bigFive[k] = mapScore(raws[k], CALIBRATION.dims[k]);
    });
    return { bigFive: bigFive, raws: raws, negAff: negAff, negProbe: negProbe, frustCtrl: frustCtrl };
  }

  /* ---------------- 情绪底色 / 行为模式 ---------------- */
  function computeAffect(c) {
    const emotions = c.N.outputs.filter(function (o) { return o.group === 'emotion'; }).map(function (o) {
      const mean = c.outMean(o.id);
      return { id: o.id, name: o.name, glyph: o.glyph, mean: mean, score: Math.round(mean * 100) };
    }).sort(function (a, b) { return b.score - a.score; });

    const actions = c.N.outputs.filter(function (o) { return o.group === 'action'; }).map(function (o) {
      const mean = c.outMean(o.id);
      let reinforced = 0;
      c.win.forEach(function (e) { if (e.domAction === o.id) reinforced++; });
      return { id: o.id, name: o.name, glyph: o.glyph, mean: mean, score: Math.round(mean * 100), reinforced: reinforced };
    }).sort(function (a, b) { return b.score - a.score; });

    return { emotions: emotions, actions: actions };
  }

  /* ---------------- 信念卡（10 张，每张带数值依据） ---------------- */
  function computeBeliefs(c, dim) {
    const O = c.O;
    const om = function (id) { return c.outMean(id); };
    const p = function (name) { return c.probe(name).o; };
    const p01 = function (a, b) { return c.path01(a, b); };
    const pr = function (a, b) { return c.pathRaw(a, b); };
    const pCare = p('care'), pThreat = p('threat'), pNovel = p('novel'), pExplore = p('explore');
    const pSocial = p('social'), pFrust = p('frustration');

    const careFeel = (pCare[O.trust] + pCare[O.calm] + pCare[O.joy]) / 3;
    const threatFear = (pThreat[O.fear] + pThreat[O.avoid]) / 2;
    const carePath01 = p01(['trust', 'calm'], ['touch', 'warmth', 'sound']);
    const carePathRaw = pr(['trust', 'calm'], ['touch', 'warmth', 'sound']);
    const loveFeel = (pCare[O.trust] + pCare[O.joy] + pSocial[O.trust] + pSocial[O.joy]) / 4;
    const lovePathRaw = pr(['trust', 'joy'], ['touch', 'face', 'callname', 'praise']);
    const lovePath01 = 0.5 + 0.5 * Math.tanh(lovePathRaw);
    const resp = c.respRate === null ? c.nurtureRatio : c.respRate;

    const effFeel = (pExplore[O.explore_act] + pExplore[O.joy]) / 2;
    const effPathRaw = pr(['explore_act', 'joy'], ['encourage', 'novel', 'praise']);
    const effPath01 = 0.5 + 0.5 * Math.tanh(effPathRaw);
    const expReward = (c.classReward.exploration && c.classReward.exploration.n)
      ? clamp01(0.5 + (c.classReward.exploration.sum / c.classReward.exploration.n) * 1.1) : 0.5;
    const expRatio = c.hist.length ? (c.classCount.exploration || 0) / c.hist.length : 0;

    const dangerFeel = (pThreat[O.fear] + pThreat[O.avoid] + p('distress')[O.fear]) / 3;
    const dangerPathRaw = pr(['fear', 'avoid'], ['loud', 'criticize', 'pain']);
    const dangerPath01 = 0.5 + 0.5 * Math.tanh(dangerPathRaw);
    const shameProbe = (pFrust[O.shame] + pThreat[O.shame]) / 2;
    const shamePathRaw = pr(['shame', 'withdraw'], ['criticize', 'loud']);
    const shamePath01 = 0.5 + 0.5 * Math.tanh(shamePathRaw);
    const calmRegRaw = pr(['calm'], ['touch', 'sound', 'warmth']);
    const calmReg01 = 0.5 + 0.5 * Math.tanh(calmRegRaw);

    const shareProbe = (pSocial[O.share] + pCare[O.share]) / 2;
    const sharePathRaw = pr(['share'], ['mimic', 'face', 'praise', 'touch']);
    const sharePath01 = 0.5 + 0.5 * Math.tanh(sharePathRaw);
    const shareRatio = c.hist.length ? SHARE_IDS.reduce(function (s, id) { return s + (c.counts[id] || 0); }, 0) / c.hist.length : 0;

    const novelFeel = (pNovel[O.explore_act] + pNovel[O.surprise]) / 2;
    const novelPathRaw = pr(['explore_act', 'surprise'], ['novel', 'encourage']);
    const novelPath01 = 0.5 + 0.5 * Math.tanh(novelPathRaw);

    const agencyPathRaw = pr(['approach', 'explore_act'], ['encourage', 'novel', 'callname']);
    const agencyPath01 = 0.5 + 0.5 * Math.tanh(agencyPathRaw);

    const B = [];
    function add(id, kind, statement, raw, evidence, basis) {
      const confidence = mapConf(raw);
      B.push({
        id: id, kind: kind, statement: statement,
        confidence: Math.round(confidence * 1000) / 1000,
        score: Math.round(confidence * 100),
        evidence: evidence, basis: basis || {}
      });
    }
    const pct = function (x) { return Math.round(x * 100) + '%'; };

    add('world_safe', 'positive', '这个世界大体是安全的，我可以放松地去探索。',
      0.30 * careFeel + 0.20 * (1 - threatFear) + 0.25 * carePath01 + 0.25 * c.nurtureRatio,
      [
        '标准化"温柔靠近"探测：安全依恋 ' + f2(pCare[O.trust]) + '、平静 ' + f2(pCare[O.calm]) + '、愉悦 ' + f2(pCare[O.joy]) + '。',
        '威胁探测下恐惧/回避均值 ' + f2(threatFear) + '（越低说明警报越不敏感）。',
        '有效通路 触觉/温暖/声音→信任/平静 平均强度 ' + f3(carePathRaw) + '（归一化 ' + f2(carePath01) + '）。',
        c.hist.length ? '经历中滋养回应 ' + c.nurtureN + '/' + c.hist.length + ' 次（' + pct(c.nurtureRatio) + '）。' : '还没有经历记录，当前为婴儿初始状态。'
      ],
      { probes: ['care', 'threat'], pathways: [{ from: ['touch', 'warmth', 'sound'], to: ['trust', 'calm'], raw: carePathRaw }], trials: c.hist.length });

    add('i_am_loved', 'positive', '我是被爱着的，我值得被好好回应。',
      0.28 * loveFeel + 0.24 * lovePath01 + 0.24 * c.nurtureRatio + 0.24 * resp,
      [
        '关爱/社交探测下信任与愉悦均值 ' + f2(loveFeel) + '。',
        '有效通路 触觉/面孔/名字/表扬→信任/愉悦 平均强度 ' + f3(lovePathRaw) + '（归一化 ' + f2(lovePath01) + '）。',
        c.hist.length ? '被温柔回应的经历占 ' + pct(c.nurtureRatio) + '（' + c.nurtureN + ' 次）。' : '还没有被回应的经历。',
        c.distressN ? ('痛苦经历后 2 步内获得安抚的比例 ' + c.responded + '/' + c.distressN + '（' + pct(c.respRate) + '）。') : '尚未观察到疼痛/巨响后的安抚回应。'
      ],
      { probes: ['care', 'social'], pathways: [{ from: ['touch', 'face', 'callname', 'praise'], to: ['trust', 'joy'], raw: lovePathRaw }], trials: c.hist.length });

    add('others_reliable', 'positive', '需要的时候，会有人稳稳地回应我。',
      0.38 * resp + 0.24 * om('trust') + 0.18 * p01(['trust'], ['callname', 'face', 'touch']) + 0.20 * c.nurtureRatio,
      [
        c.distressN ? '痛苦/受惊后 2 个 trial 内出现安抚：' + c.responded + '/' + c.distressN + '（' + pct(c.respRate) + '）。' : '经历中暂无痛苦事件，采用整体回应比例 ' + pct(c.nurtureRatio) + '。',
        '近期窗口安全依恋输出均值 ' + f2(om('trust')) + '。',
        '呼唤名字/面孔/触觉→信任 通路归一化强度 ' + f2(p01(['trust'], ['callname', 'face', 'touch'])) + '。'
      ],
      { probes: ['care'], pathways: [{ from: ['callname', 'face', 'touch'], to: ['trust'], raw: pr(['trust'], ['callname', 'face', 'touch']) }], trials: c.hist.length });

    add('effort_works', 'positive', '我的努力和尝试，真的能带来好结果。',
      0.30 * effFeel + 0.30 * effPath01 + 0.20 * expReward + 0.20 * expRatio,
      [
        '鼓励探索探测下探索/愉悦均值 ' + f2(effFeel) + '。',
        '有效通路 鼓励/新异/表扬→探索/愉悦 平均强度 ' + f3(effPathRaw) + '（归一化 ' + f2(effPath01) + '）。',
        (c.classReward.exploration && c.classReward.exploration.n) ? '探索类经历平均奖惩信号 ' + f2(c.classReward.exploration.sum / c.classReward.exploration.n) + '。' : '尚无探索类经历。',
        '探索/游戏/表扬类经历占比 ' + pct(expRatio) + '。'
      ],
      { probes: ['explore'], pathways: [{ from: ['encourage', 'novel', 'praise'], to: ['explore_act', 'joy'], raw: effPathRaw }], trials: c.hist.length });

    add('world_dangerous', 'negative', '世界常常很危险，我需要先警惕、先躲开。',
      0.32 * dangerFeel + 0.28 * dangerPath01 + 0.20 * c.stressRatio + 0.20 * dim.negAff,
      [
        '威胁/痛苦探测下恐惧、回避均值 ' + f2(dangerFeel) + '。',
        '有效通路 巨响/批评/疼痛→恐惧/回避 平均强度 ' + f3(dangerPathRaw) + '（归一化 ' + f2(dangerPath01) + '）。',
        c.hist.length ? '压力类经历占比 ' + pct(c.stressRatio) + '（' + c.stressN + ' 次）。' : '尚无压力经历。',
        '近期负性情绪均值 ' + f2(dim.negAff) + '。'
      ],
      { probes: ['threat', 'distress'], pathways: [{ from: ['loud', 'criticize', 'pain'], to: ['fear', 'avoid'], raw: dangerPathRaw }], trials: c.hist.length });

    add('not_good_enough', 'negative', '也许是我不够好，才会被一次次否定。',
      0.26 * shameProbe + 0.26 * shamePath01 + 0.24 * c.critRatio + 0.24 * om('shame'),
      [
        '挫折/威胁探测下羞耻均值 ' + f2(shameProbe) + '。',
        '有效通路 批评/巨响→羞耻/退缩 平均强度 ' + f3(shamePathRaw) + '（归一化 ' + f2(shamePath01) + '）。',
        c.hist.length ? '训斥/贴标签类经历占比 ' + pct(c.critRatio) + '。' : '尚无被否定经历。',
        '近期羞耻内疚输出均值 ' + f2(om('shame')) + '。'
      ],
      { probes: ['frustration', 'threat'], pathways: [{ from: ['criticize', 'loud'], to: ['shame', 'withdraw'], raw: shamePathRaw }], trials: c.hist.length });

    add('emotions_overwhelm', 'negative', '情绪像大浪一样，我担心自己接不住。',
      0.34 * c.iVol + 0.30 * dim.negAff + 0.18 * (1 - om('calm')) + 0.18 * (1 - calmReg01),
      [
        '近期负性情绪逐 trial 波动率 ' + f3(c.negVol) + '（归一化 ' + f2(c.iVol) + '）。',
        '恐惧/愤怒/悲伤/羞耻平均 ' + f2(dim.negAff) + '。',
        '近期平静输出均值 ' + f2(om('calm')) + '。',
        '安抚类通路（触觉/声音/温暖→平静）归一化强度 ' + f2(calmReg01) + '，越弱表示越缺少自我调节资源。'
      ],
      { pathways: [{ from: ['touch', 'sound', 'warmth'], to: ['calm'], raw: calmRegRaw }], trials: c.hist.length });

    add('sharing_connects', 'positive', '分享与合作，会让人和人更亲近。',
      0.28 * shareProbe + 0.26 * sharePath01 + 0.26 * om('share') + 0.20 * shareRatio,
      [
        '社交/关爱探测下分享合作输出均值 ' + f2(shareProbe) + '。',
        '有效通路 模仿/面孔/表扬/触觉→分享 平均强度 ' + f3(sharePathRaw) + '（归一化 ' + f2(sharePath01) + '）。',
        '近期分享合作输出均值 ' + f2(om('share')) + '。',
        '含分享信号的经历（拥抱/游戏/模仿/探索/表扬）占比 ' + pct(shareRatio) + '。'
      ],
      { probes: ['social', 'care'], pathways: [{ from: ['mimic', 'face', 'praise', 'touch'], to: ['share'], raw: sharePathRaw }], trials: c.hist.length });

    add('curiosity_safe', 'positive', '新鲜事物很好玩，好奇是安全的。',
      0.30 * novelFeel + 0.20 * (1 - pNovel[O.fear]) + 0.28 * novelPath01 + 0.22 * expRatio,
      [
        '新异探测下探索/惊讶均值 ' + f2(novelFeel) + '，伴随恐惧 ' + f2(pNovel[O.fear]) + '。',
        '有效通路 新异/鼓励→探索/惊讶 平均强度 ' + f3(novelPathRaw) + '（归一化 ' + f2(novelPath01) + '）。',
        '探索类经历占比 ' + pct(expRatio) + '。'
      ],
      { probes: ['novel'], pathways: [{ from: ['novel', 'encourage'], to: ['explore_act', 'surprise'], raw: novelPathRaw }], trials: c.hist.length });

    add('i_can_influence', 'positive', '我的行动能够影响事情的结果。',
      0.34 * ((om('approach') + om('explore_act')) / 2) + 0.30 * agencyPath01 + 0.18 * expReward + 0.18 * expRatio,
      [
        '近期趋近与探索输出均值 ' + f2((om('approach') + om('explore_act')) / 2) + '。',
        '有效通路 鼓励/新异/名字→趋近/探索 平均强度 ' + f3(agencyPathRaw) + '（归一化 ' + f2(agencyPath01) + '）。',
        '探索类经历的平均奖惩信号 ' + f2(expReward === 0.5 ? 0 : (c.classReward.exploration.sum / c.classReward.exploration.n)) + '。'
      ],
      { probes: ['explore'], pathways: [{ from: ['encourage', 'novel', 'callname'], to: ['approach', 'explore_act'], raw: agencyPathRaw }], trials: c.hist.length });

    // 按置信度离 0.5 的距离排序（最"成型"的信念在前），但保留全部 10 张
    B.sort(function (a, b) { return Math.abs(b.confidence - 0.5) - Math.abs(a.confidence - 0.5); });
    return B;
  }

  /* ---------------- 价值观排序 ---------------- */
  function computeValues(c) {
    const om = function (id) { return c.outMean(id); };
    const strength = {
      relatedness: (om('trust') + om('approach') + om('smile')) / 3,
      security: (om('trust') + om('calm')) / 2,
      exploration: (om('explore_act') + om('surprise')) / 2,
      achievement: (om('explore_act') + om('joy')) / 2,
      autonomy: clamp01(0.5 + 0.9 * (((om('explore_act') + om('approach')) / 2) - om('comply'))),
      order: (om('comply') + c.path01(['comply'], ['criticize', 'loud'])) / 2,
      comfort: (om('joy') + om('calm')) / 2
    };
    const list = Object.keys(VALUE_STIM).map(function (id) {
      const def = VALUE_STIM[id];
      const n = c.classCount[id] || 0;
      const freq = clamp01(n / Math.max(1, c.hist.length * 0.35));
      const cr = c.classReward[id];
      const rewardAff = cr && cr.n ? clamp01(0.5 + (cr.sum / cr.n) * 1.1) : 0.5;
      const raw = 0.35 * freq + 0.25 * rewardAff + 0.40 * strength[id];
      return {
        id: id, name: def.name, score: mapValue(raw), raw: Math.round(raw * 1000) / 1000,
        frequency: Math.round(freq * 100), rewardAffinity: Math.round(rewardAff * 100),
        strength: Math.round(strength[id] * 100), trials: n
      };
    }).sort(function (a, b) { return b.score - a.score; });
    return list;
  }

  /* ---------------- 成长曲线 ---------------- */
  function pointFromQuick(q, meta) {
    const p = {
      trial: meta.trial, ageYears: meta.ageYears, ageStage: meta.ageStage,
      O: q.bigFive.O, C: q.bigFive.C, E: q.bigFive.E, A: q.bigFive.A, N: q.bigFive.N,
      emo: {}
    };
    q.emotions.forEach(function (e) { p.emo[e.id] = e.score; });
    return p;
  }

  function buildCurve(net, hist, snapshots) {
    if (snapshots && snapshots.length >= 2) {
      return snapshots.map(function (s) {
        if (s.bigFive && s.emotions) return pointFromQuick(s, s);
        return s; // 已经是 point
      });
    }
    if (!hist.length) {
      const q = quickProfile(net, []);
      return [pointFromQuick(q, { trial: net.trial, ageYears: 0, ageStage: 'baby' })];
    }
    const K = Math.min(CALIBRATION.curveBins, Math.max(CALIBRATION.curveMinBins, Math.ceil(hist.length / 20)));
    const bins = [];
    const size = hist.length / K;
    for (let k = 0; k < K; k++) {
      const a = Math.floor(k * size), b = Math.min(hist.length, Math.floor((k + 1) * size));
      if (b <= a) continue;
      bins.push(hist.slice(a, b));
    }
    return bins.map(function (slice) {
      const q = quickProfile(net, slice);
      const last = slice[slice.length - 1];
      return pointFromQuick(q, {
        trial: last.trial, ageYears: last.ageYears || 0, ageStage: last.ageStage || 'baby'
      });
    });
  }

  /* ---------------- 故事版总结（每句引用计算结果） ---------------- */
  function buildStory(r) {
    const dims = r.dimensions;
    const dimArr = Object.keys(dims).map(function (k) { return { key: k, score: dims[k] }; });
    const topDim = dimArr.slice().sort(function (a, b) { return b.score - a.score; })[0];
    const bottomDim = dimArr.slice().sort(function (a, b) { return a.score - b.score; })[0];
    const dimName = CALIBRATION.dims[topDim.key].name;
    const bottomName = CALIBRATION.dims[bottomDim.key].name;
    const topEmo = r.emotions[0];
    const topPos = r.beliefs.filter(function (b) { return b.kind === 'positive'; }).sort(function (a, b) { return b.confidence - a.confidence; })[0];
    const topNeg = r.beliefs.filter(function (b) { return b.kind === 'negative'; }).sort(function (a, b) { return b.confidence - a.confidence; })[0];
    const v1 = r.values[0], v2 = r.values[1];

    // 最强有效通路
    let max = 0, jo = 0, ii = 0;
    const eff = r._eff;
    for (let j = 0; j < eff.length; j++) for (let i = 0; i < eff[j].length; i++) {
      if (Math.abs(eff[j][i]) > Math.abs(max)) { max = eff[j][i]; jo = j; ii = i; }
    }
    const oname = HP.Data.neuro.outputs[jo].name;
    const iname = HP.Data.neuro.inputs[ii].name;
    const sign = max >= 0 ? '增强' : '抑制';

    const ageText = r.meta.ageYears >= 1 ? (Math.round(r.meta.ageYears * 10) / 10) + ' 岁' : '婴儿期';
    const sentences = [
      '这颗种子编号 ' + r.meta.seed + ' 的心智网络，在 ' + r.meta.trials + ' 次真实经历（压缩的成长比喻时间约到 ' + ageText + '）中，完成了 ' + r.meta.netTrial + ' 次连接更新。',
      '当前最鲜明的性格倾向是「' + dimName + '」（' + topDim.score + '/100：' + CALIBRATION.dims[topDim.key].hint + '），相对还在生长的是「' + bottomName + '」（' + bottomDim.score + '/100）。',
      '情绪底色里最强的是「' + topEmo.name + '」（' + topEmo.score + '/100）。',
      (topPos && (!topNeg || topPos.confidence >= topNeg.confidence))
        ? '最成型的积极信念是：“' + topPos.statement + '”（置信度 ' + topPos.score + '/100）。'
        : '最强烈的一条负性信念是：“' + topNeg.statement + '”（置信度 ' + topNeg.score + '/100）——它来自反复出现的压力经历，也可以被新的回应改写。',
      '价值排序的前两位是「' + v1.name + '」（' + v1.score + '）与「' + v2.name + '」（' + v2.score + '）。',
      '当前最强的一条有效通路是「' + iname + ' → ' + oname + '」，有效权重 ' + (max >= 0 ? '+' : '') + f3(max) + '，表示这段经历最明显地' + sign + '了这条反应路线。',
      PLASTICITY_NOTE
    ];
    return sentences;
  }

  /* ---------------- 轻量档案（模拟器每 20 trial 调一次，用于成长曲线） ---------------- */
  function quickProfile(net, history) {
    const c = createContext(net, history);
    const d = computeDimensions(c);
    const a = computeAffect(c);
    return {
      at: net.trial,
      bigFive: d.bigFive,
      emotions: a.emotions.map(function (e) { return { id: e.id, name: e.name, score: e.score, mean: e.mean }; }),
      actions: a.actions.slice(0, 5).map(function (x) { return { id: x.id, name: x.name, score: x.score }; })
    };
  }

  /* ---------------- 主入口 ---------------- */
  function compute(net, history, opts) {
    opts = opts || {};
    const c = createContext(net, history);
    const d = computeDimensions(c);
    const a = computeAffect(c);
    const beliefs = computeBeliefs(c, d);
    const values = computeValues(c);
    const curve = buildCurve(net, history, opts.curve);

    const meta = {
      version: CALIBRATION.version,
      seed: opts.seed !== undefined ? opts.seed : net.seed,
      scriptId: opts.scriptId || null,
      source: opts.source || 'free',
      trials: c.hist.length,
      netTrial: net.trial,
      ageStage: opts.ageStage || (c.hist.length ? c.hist[c.hist.length - 1].ageStage : 'baby') || 'baby',
      ageYears: opts.ageYears !== undefined ? opts.ageYears : (c.hist.length ? c.hist[c.hist.length - 1].ageYears : 0) || 0,
      computedAt: opts.now || 0
    };

    const result = {
      meta: meta,
      dimensions: d.bigFive,
      dimensionRaw: Object.keys(d.raws).reduce(function (acc, k) { acc[k] = Math.round(d.raws[k] * 1000) / 1000; return acc; }, {}),
      emotions: a.emotions,
      actions: a.actions,
      topActions: a.actions.slice(0, 5),
      beliefs: beliefs,
      values: values,
      curve: curve,
      notes: { plasticity: PLASTICITY_NOTE, nonDiagnosis: NON_DIAGNOSIS_NOTE }
    };
    // 故事需要 eff（不可枚举到 JSON 的内容已在 buildStory 内取数），临时挂上后删除
    result._eff = c.eff;
    result.story = buildStory(result);
    delete result._eff;
    return result;
  }

  /* ---------------- 公开公式说明（关于页/档案"这是怎么算的"） ---------------- */
  const formulas = [
    { group: '总览', title: '数据来源', expr: '档案 = f(当前 1792 个权重 W1/W2/W3, 最近 40 次经历输出, 全部历史的刺激与奖惩)', note: '网络先经过标准化探测情境（不学习），再结合有效通路 Weff = W3·W2·W1 与历史统计。' },
    { group: '大五', title: '标准化分数', expr: '维度分 = clamp(round(50 + (加权指标均值 − 0.5) × gain × 100), 2, 98)', note: '五个维度的 gain 与指标权重见 HP.Profile.CALIBRATION.dims，全部指标都归一到 [0,1]。' },
    { group: '大五', title: '开放性 O', expr: '0.24·探索均值 + 0.14·惊讶均值 + 0.22·新异探测探索 + 0.24·通路(新异/鼓励→探索/惊讶) + 0.16·(1−新异探测恐惧)', note: '好奇是否安全，取决于探索回路是否强、是否与恐惧绑定。' },
    { group: '大五', title: '尽责性 C', expr: '0.30·挫折控制 + 0.18·顺从均值 + 0.18·(1−攻击均值) + 0.16·挫折通路 + 0.18·表扬探索通路', note: '挫折控制 = 0.5 + 1.1×[(挫折探测下顺从+探索)/2 − 攻击]，再截断到 [0,1]。' },
    { group: '大五', title: '外向性 E', expr: '0.18·趋近 + 0.14·微笑 + 0.14·(1−退缩) + 0.10·(1−悲伤) + 0.22·社交通路 + 0.22·社交探测', note: '不仅看爱不爱笑，也看社交线索能否点亮趋近回路。' },
    { group: '大五', title: '宜人性 A', expr: '0.22·分享 + 0.13·顺从 + 0.12·趋近 + 0.15·(1−攻击) + 0.14·社交奖惩共现 + 0.24·分享通路', note: '顺从在严厉环境中可能来自恐惧，因此分享、低攻击与真实社交奖励共现权重更高。' },
    { group: '大五', title: '神经质 N', expr: '0.30·负性情绪均值 + 0.16·波动率 + 0.22·惩罚通路(分组加权) + 0.16·(1−平静信任) + 0.16·威胁/羞耻探测', note: '惩罚通路 = 0.34·(巨响→恐惧/回避) + 0.30·(批评→羞耻/退缩) + 0.20·(分离→悲伤/退缩) + 0.16·(疼痛→恐惧)，每组先经 0.5+0.5·tanh(组内有效权重均值) 归一，避免异质单元在宽平均中抵消。波动率＝最近 40 trial 恐惧/愤怒/悲伤/羞耻均值的标准差 ÷ 0.20 后截断。' },
    { group: '信念', title: '信念置信度', expr: 'conf = clamp01(0.5 + (加权证据 − 0.5) × 1.35)', note: '每张信念卡由 3–4 项探测、有效通路与经历比例加权；卡片"依据"列出全部原始数值。' },
    { group: '价值观', title: '价值观分数', expr: 'raw = 0.35·出现频率 + 0.25·奖惩亲和 + 0.40·回路强度；score = mapValue(raw)', note: '奖惩亲和 = clamp01(0.5 + 该类经历平均奖励 × 1.1)；频率按该类刺激占比相对 35% 归一。' },
    { group: '成长曲线', title: '曲线采样', expr: '剧本每 20 trial 调用 quickProfile 存一个点；无快照时把历史等分为 8–10 箱回看计算', note: '曲线展示性格与情绪如何随经历逐步形成，而不是只给一个终点标签。' },
    { group: '边界', title: '科普声明', expr: 'Profile.compute 不读取任何剧本中的性格/信念字段（剧本数据也不允许包含这些字段）', note: '这是透明的科普级操作化定义，不是心理测量量表或医学诊断；倾向可塑，新连接一生可生长。' }
  ];

  HP.Profile = {
    compute: compute,
    quickProfile: quickProfile,
    formulas: formulas,
    CALIBRATION: CALIBRATION,
    PROBES: PROBES,
    PLASTICITY_NOTE: PLASTICITY_NOTE,
    NON_DIAGNOSIS_NOTE: NON_DIAGNOSIS_NOTE,
    // 暴露给自测
    _createContext: createContext,
    _computeDimensions: computeDimensions
  };
})();
