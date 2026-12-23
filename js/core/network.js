/* ============================================================
 * 《人的原理》神经网络引擎（与 DOM 完全解耦，可在自测页高速运行）
 *
 * 结构：18 输入 → 28 tanh → 28 tanh → 18 sigmoid
 * 参数量：18*28 + 28*28 + 28*18 = 1792 条权重（+74 偏置）
 *
 * 学习机制（科普级、可解释、稳定）：
 *  1) 输出层：结果误差修正  e = target - o（桑代克效果律 / delta 规则），
 *     "这一次的结果是不是我想要的"决定输出连接增强还是抑制——好坏方向由目标误差携带。
 *  2) 隐藏层：反馈对齐（固定随机反馈矩阵把结果误差传回，无需对称反向传播）
 *     + 显著性门控的赫布联结：Δw ∝ 前激活 × 后激活 × sal(|r|)。
 *     赫布联结只回答"哪些神经元总是一起激活"，对正向（美食/拥抱）与负向
 *     （巨响/疼痛）等高唤醒事件都增强表征；事件越显著，写入越强。
 *     （早期版本用带符号 r 直接乘赫布项，负奖励会变成反赫布、把厌恶刺激的
 *      隐藏表征压垮，已在调参阶段定位并修正。）
 *  3) 用进废退：全局权重衰减；单权重裁剪；按神经元入权重软范数稳态约束
 *  4) 前向激活做时间平滑，供界面表现持续/消退的时间感
 * ============================================================ */
(function () {
  'use strict';
  const HP = (window.HP = window.HP || {});

  // 标定记录见 .trae/specs/human-mind-v1/tasks.md Task 3（tests/tune.html 扫描）
  const T = (HP.NET_TUNING = {
    initScale: 0.03,   // 婴儿态权重幅度：±0.03 均匀小随机
    etaOut: 0.22,      // 输出层误差修正学习率（自限：逼近目标后误差趋零）
    etaH2: 0.12,       // 第二隐藏层反馈对齐学习率
    etaH1: 0.08,       // 第一隐藏层反馈对齐学习率
    etaHeb: 0.09,      // 奖赏调制赫布项学习率（三因子；范数上限防饱和）
    etaBias: 0.004,    // 偏置学习率（很小：情绪评价必须由输入通路驱动）
    biasDecay: 0.02,   // 偏置每 trial 向 0 回归（堵全局情绪漂移）
    decay: 0.002,      // 每 trial 权重衰减（用进废退）
    wMax: 0.7,         // 单权重硬裁剪
    cap1: 1.15,        // W1 每个神经元入权重 L2 软上限（fan-in 18）
    cap2: 1.45,        // W2 软上限（fan-in 28）
    cap3: 1.7,         // W3 软上限（fan-in 28）
    smooth: 0.38,      // 激活时间平滑系数
    fbScale: 0.9,      // 反馈对齐矩阵幅度
    targetBaseline: 0.22
  });

  function zeros(n) {
    return new Float64Array(n);
  }
  function randMatrix(rows, cols, rng, scale) {
    const m = [];
    for (let i = 0; i < rows; i++) {
      const row = new Float64Array(cols);
      for (let j = 0; j < cols; j++) row[j] = rng.range(-scale, scale);
      m.push(row);
    }
    return m;
  }
  function cloneMatrix(m) {
    return m.map(function (row) { return Float64Array.from(row); });
  }
  function tanh(x) { return Math.tanh(x); }
  function dtanh(y) { return 1 - y * y; } // y = tanh(x)
  function sigmoid(x) {
    if (x >= 0) {
      const z = Math.exp(-x);
      return 1 / (1 + z);
    }
    const z = Math.exp(x);
    return z / (1 + z);
  }

  class Network {
    constructor(opts) {
      opts = opts || {};
      const neuro = HP.Data && HP.Data.neuro;
      this.sizes = opts.sizes || (neuro ? neuro.SIZES.slice() : [18, 28, 28, 18]);
      this.seed = (opts.seed === undefined ? (Math.random() * 4294967296) : opts.seed) >>> 0;
      this.rng = HP.RNG(this.seed);
      this.tuning = Object.assign({}, T, opts.tuning || {});
      this.trial = 0;

      const n0 = this.sizes[0], n1 = this.sizes[1], n2 = this.sizes[2], n3 = this.sizes[3];
      // 前向权重（行=后神经元，列=前神经元）
      this.W1 = randMatrix(n1, n0, this.rng, this.tuning.initScale);
      this.W2 = randMatrix(n2, n1, this.rng, this.tuning.initScale);
      this.W3 = randMatrix(n3, n2, this.rng, this.tuning.initScale);
      this.b1 = zeros(n1);
      this.b2 = zeros(n2);
      this.b3 = zeros(n3);

      // 固定反馈对齐矩阵（不参与训练；同 seed 可复现）
      this.B3 = randMatrix(n2, n3, this.rng, this.tuning.fbScale / Math.sqrt(n3));
      this.B2 = randMatrix(n1, n2, this.rng, this.tuning.fbScale / Math.sqrt(n2));

      // 时间平滑激活
      this.sm = { x: zeros(n0), h1: zeros(n1), h2: zeros(n2), o: zeros(n3) };
      this.act = null;
      this.lastDelta = null;
      this.lastReward = 0;
      this._effCache = null;
    }

    /* ---------- 前向 ---------- */
    forward(input, opts) {
      opts = opts || {};
      const x = input instanceof Float64Array ? input : Float64Array.from(input || []);
      const n0 = this.sizes[0];
      for (let i = 0; i < n0; i++) {
        if (!isFinite(x[i])) x[i] = 0;
        if (x[i] > 1.5) x[i] = 1.5;
        else if (x[i] < -1.5) x[i] = -1.5;
      }
      const n1 = this.sizes[1], n2 = this.sizes[2], n3 = this.sizes[3];
      const z1 = zeros(n1), h1 = zeros(n1);
      for (let k = 0; k < n1; k++) {
        let s = this.b1[k];
        const w = this.W1[k];
        for (let i = 0; i < n0; i++) s += w[i] * x[i];
        z1[k] = s;
        h1[k] = tanh(s);
      }
      const z2 = zeros(n2), h2 = zeros(n2);
      for (let k = 0; k < n2; k++) {
        let s = this.b2[k];
        const w = this.W2[k];
        for (let i = 0; i < n1; i++) s += w[i] * h1[i];
        z2[k] = s;
        h2[k] = tanh(s);
      }
      const z3 = zeros(n3), o = zeros(n3);
      for (let j = 0; j < n3; j++) {
        let s = this.b3[j];
        const w = this.W3[j];
        for (let k = 0; k < n2; k++) s += w[k] * h2[k];
        z3[j] = s;
        o[j] = sigmoid(s);
      }
      this.act = { x: x, z1: z1, h1: h1, z2: z2, h2: h2, z3: z3, o: o };

      if (opts.smooth !== false) {
        const a = this.tuning.smooth;
        for (let i = 0; i < n0; i++) this.sm.x[i] += a * (x[i] - this.sm.x[i]);
        for (let i = 0; i < n1; i++) this.sm.h1[i] += a * (h1[i] - this.sm.h1[i]);
        for (let i = 0; i < n2; i++) this.sm.h2[i] += a * (h2[i] - this.sm.h2[i]);
        for (let j = 0; j < n3; j++) this.sm.o[j] += a * (o[j] - this.sm.o[j]);
      }
      this._effCache = null;
      return this.act;
    }

    // 只探测、不学习、不改变平滑状态
    probe(input) {
      return this.forward(input, { smooth: false });
    }

    /* ---------- 一次"经历"：前向 + 学习 ---------- */
    step(input, env) {
      env = env || {};
      const act = this.forward(input);
      this.learn(act, env);
      return act;
    }

    learn(act, env) {
      env = env || {};
      const T = this.tuning;
      const es = env.etaScale === undefined ? 1 : env.etaScale;
      const r = Math.max(-1, Math.min(1, Number(env.reward) || 0));
      // 赫布联结只携带"这次经历有多重要"（非负显著性）；
      // 奖惩的方向由目标误差 e 与反馈对齐通道携带，避免负奖励把表征反赫布式压垮。
      const sal = Math.abs(r);
      this.lastReward = r;
      const target = env.target || null;
      const n0 = this.sizes[0], n1 = this.sizes[1], n2 = this.sizes[2], n3 = this.sizes[3];
      const { x, h1, h2, o } = act;

      // 输出误差 e = target - o
      const e = zeros(n3);
      if (target) {
        for (let j = 0; j < n3; j++) e[j] = (Number(target[j]) || 0) - o[j];
      }

      // 反馈对齐：把结果误差经固定 B 矩阵传回隐藏层
      const d2 = zeros(n2);
      for (let k = 0; k < n2; k++) {
        let s = 0;
        const b = this.B3[k];
        for (let j = 0; j < n3; j++) s += b[j] * e[j];
        d2[k] = s * dtanh(h2[k]);
      }
      const d1 = zeros(n1);
      for (let i = 0; i < n1; i++) {
        let s = 0;
        const b = this.B2[i];
        for (let k = 0; k < n2; k++) s += b[k] * d2[k];
        d1[i] = s * dtanh(h1[i]);
      }

      const dW1 = this._allocDelta(this.W1);
      const dW2 = this._allocDelta(this.W2);
      const dW3 = this._allocDelta(this.W3);
      const db1 = zeros(n1), db2 = zeros(n2), db3 = zeros(n3);

      // W3：输出层纯 delta 误差修正（桑代克效果律；自限，避免全局饱和）
      for (let j = 0; j < n3; j++) {
        const ej = e[j];
        for (let k = 0; k < n2; k++) {
          const d = T.etaOut * es * ej * h2[k];
          dW3[j][k] = d;
          this.W3[j][k] += d;
        }
        db3[j] = T.etaBias * es * ej;
        this.b3[j] += db3[j];
      }
      // W2：反馈误差学习 + 三因子赫布
      for (let k = 0; k < n2; k++) {
        const dk = d2[k];
        const h2k = h2[k];
        for (let i = 0; i < n1; i++) {
          const hebbR = T.etaHeb * sal * h1[i] * h2k;
          const d = T.etaH2 * es * dk * h1[i] + hebbR;
          dW2[k][i] = d;
          this.W2[k][i] += d;
        }
        db2[k] = T.etaBias * es * dk;
        this.b2[k] += db2[k];
      }
      // W1：反馈误差学习 + 三因子赫布
      for (let k = 0; k < n1; k++) {
        const dk = d1[k];
        const h1k = h1[k];
        for (let i = 0; i < n0; i++) {
          const hebbR = T.etaHeb * sal * x[i] * h1k;
          const d = T.etaH1 * es * dk * x[i] + hebbR;
          dW1[k][i] = d;
          this.W1[k][i] += d;
        }
        db1[k] = T.etaBias * es * dk;
        this.b1[k] += db1[k];
      }

      // 用进废退衰减 + 裁剪 + 分层入权重软范数稳态
      this._decayAndClip(this.W1, T.decay, T.wMax, T.cap1);
      this._decayAndClip(this.W2, T.decay, T.wMax, T.cap2);
      this._decayAndClip(this.W3, T.decay, T.wMax, T.cap3);
      // 偏置向 0（中性 0.5 输出）稳态回归，防止与输入无关的全局情绪漂移
      const bd = T.biasDecay || 0;
      if (bd > 0) {
        [this.b1, this.b2, this.b3].forEach(function (b) {
          for (let i = 0; i < b.length; i++) b[i] *= 1 - bd;
        });
      }

      this.lastDelta = { W1: dW1, W2: dW2, W3: dW3, b1: db1, b2: db2, b3: db3, e: e };
      this.trial++;
      this._effCache = null;
    }

    _allocDelta(W) {
      return W.map(function (row) { return new Float64Array(row.length); });
    }

    _decayAndClip(W, decay, wMax, cap) {
      for (let r = 0; r < W.length; r++) {
        const row = W[r];
        let norm2 = 0;
        for (let i = 0; i < row.length; i++) {
          let w = row[i] * (1 - decay);
          if (w > wMax) w = wMax;
          else if (w < -wMax) w = -wMax;
          row[i] = w;
          norm2 += w * w;
        }
        const norm = Math.sqrt(norm2);
        if (norm > cap) {
          const scale = cap / norm;
          for (let i = 0; i < row.length; i++) row[i] *= scale;
        }
      }
    }

    /* ---------- 有效输入→输出通路矩阵 Weff = W3·W2·W1（n3×n0） ---------- */
    effectiveWeights() {
      if (this._effCache) return this._effCache;
      const n0 = this.sizes[0], n1 = this.sizes[1], n2 = this.sizes[2], n3 = this.sizes[3];
      // tmp = W2·W1  (n2×n0)
      const tmp = [];
      for (let k = 0; k < n2; k++) {
        const row = new Float64Array(n0);
        const w2row = this.W2[k];
        for (let i = 0; i < n1; i++) {
          const w = w2row[i];
          if (w === 0) continue;
          const w1row = this.W1[i];
          for (let j = 0; j < n0; j++) row[j] += w * w1row[j];
        }
        tmp.push(row);
      }
      const eff = [];
      for (let j = 0; j < n3; j++) {
        const row = new Float64Array(n0);
        const w3row = this.W3[j];
        for (let k = 0; k < n2; k++) {
          const w = w3row[k];
          if (w === 0) continue;
          const trow = tmp[k];
          for (let i = 0; i < n0; i++) row[i] += w * trow[i];
        }
        eff.push(row);
      }
      this._effCache = eff;
      return eff;
    }

    /* ---------- 快照 / 序列化 ---------- */
    snapshot() {
      return {
        version: 1,
        seed: this.seed,
        trial: this.trial,
        sizes: this.sizes.slice(),
        W1: this.W1.map(function (row) { return Array.from(row); }),
        W2: this.W2.map(function (row) { return Array.from(row); }),
        W3: this.W3.map(function (row) { return Array.from(row); }),
        b1: Array.from(this.b1), b2: Array.from(this.b2), b3: Array.from(this.b3)
      };
    }
    restore(snap) {
      if (!snap) return;
      this.seed = snap.seed >>> 0;
      this.trial = snap.trial || 0;
      this.sizes = (snap.sizes || this.sizes).slice();
      this.W1 = snap.W1.map(function (r) { return Float64Array.from(r); });
      this.W2 = snap.W2.map(function (r) { return Float64Array.from(r); });
      this.W3 = snap.W3.map(function (r) { return Float64Array.from(r); });
      this.b1 = Float64Array.from(snap.b1 || []);
      this.b2 = Float64Array.from(snap.b2 || []);
      this.b3 = Float64Array.from(snap.b3 || []);
      this._effCache = null;
    }
    serialize() {
      return JSON.stringify(this.snapshot());
    }
    static deserialize(data, opts) {
      const obj = typeof data === 'string' ? JSON.parse(data) : data;
      const net = new Network(Object.assign({ seed: obj.seed, sizes: obj.sizes }, opts || {}));
      net.restore(obj);
      return net;
    }

    weightChecksum() {
      let s = 0;
      [this.W1, this.W2, this.W3].forEach(function (M) {
        M.forEach(function (row) {
          for (let i = 0; i < row.length; i++) s += row[i];
        });
      });
      return s;
    }

    stats() {
      let min = Infinity, max = -Infinity, sum = 0, n = 0, nan = 0, pos = 0, neg = 0;
      [this.W1, this.W2, this.W3].forEach(function (M) {
        M.forEach(function (row) {
          for (let i = 0; i < row.length; i++) {
            const w = row[i];
            if (!isFinite(w)) { nan++; continue; }
            if (w < min) min = w;
            if (w > max) max = w;
            sum += w; n++;
            if (w > 0) pos++; else if (w < 0) neg++;
          }
        });
      });
      return { min: min, max: max, mean: sum / Math.max(1, n), pos: pos, neg: neg, nan: nan, count: n };
    }
  }

  HP.Network = Network;
})();
