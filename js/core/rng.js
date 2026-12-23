/* ============================================================
 * 《人的原理》核心工具：确定性随机数（mulberry32）
 * 所有网络初始化与剧本随机都必须经过这里，保证"同一个婴儿"可复现。
 * 挂载于 window.HP.RNG / HP.hashSeed
 * ============================================================ */
(function () {
  'use strict';
  const HP = (window.HP = window.HP || {});

  function mulberry32(seed) {
    let a = seed >>> 0;
    if (a === 0) a = 0x9e3779b9;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  HP.RNG = function (seed) {
    const seedNum = (seed === undefined || seed === null ? (Math.random() * 4294967296) : seed) >>> 0;
    const next = mulberry32(seedNum);
    return {
      seed: seedNum,
      next: next,
      // [lo, hi) 均匀浮点
      range: function (lo, hi) {
        return lo + (hi - lo) * next();
      },
      // [lo, hi] 闭区间整数
      int: function (lo, hi) {
        return Math.floor(lo + (hi - lo + 1) * next());
      },
      sign: function () {
        return next() < 0.5 ? -1 : 1;
      },
      pick: function (arr) {
        return arr[Math.floor(next() * arr.length)];
      },
      // 按权重抽取索引：weights 为非负数字数组
      weightedIndex: function (weights) {
        let total = 0;
        for (let i = 0; i < weights.length; i++) total += Math.max(0, weights[i]);
        if (total <= 0) return Math.floor(next() * weights.length);
        let r = next() * total;
        for (let i = 0; i < weights.length; i++) {
          r -= Math.max(0, weights[i]);
          if (r <= 0) return i;
        }
        return weights.length - 1;
      },
      shuffle: function (arr) {
        for (let i = arr.length - 1; i > 0; i--) {
          const j = Math.floor(next() * (i + 1));
          const tmp = arr[i];
          arr[i] = arr[j];
          arr[j] = tmp;
        }
        return arr;
      }
    };
  };

  // 字符串/数字 → uint32 种子（FNV-1a）
  HP.hashSeed = function (str) {
    const s = String(str);
    let h = 2166136261 >>> 0;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  };
})();
