/* ============================================================
 * HP.NetworkView —— 神经网络实时视图（零依赖 Canvas 2D）
 *
 * 四层确定性布局：18 输入 → 28 隐1 → 28 隐2 → 18 输出，
 * 绘制全部 1792 条权重边（正=暖橙 / 负=靛蓝 / 近零=浅灰），
 * 节点颜色随平滑激活变化，学习后新试次沿最强通路派发脉冲粒子
 * （对象池上限 240）。支持指针拾取神经元/边、选中与通路高亮。
 *
 * 用法：
 *   const nv = new HP.NetworkView(container, { network: sim.net, onSelect });
 *   nv.setNetwork(net); nv.highlightPath('loud','fear'); nv.destroy();
 * ============================================================ */
(function (global) {
  'use strict';
  var HP = global.HP = global.HP || {};

  var INPUT_N = 18, HIDDEN_N = 28, OUTPUT_N = 18;
  var MAX_PARTICLES = 240;
  var POS_COLOR = '#E96A3C';
  var NEG_COLOR = '#4C6FFF';
  var ZERO_COLOR = '#E3DED4';
  var NEAR_ZERO = 0.008; // |w| 低于此值按「近零浅灰」绘制
  var HIDDEN_STROKE = '#CDBFA6';
  var HIDDEN_FILL = '#F6EEDD';

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function hexRgb(hex) {
    var h = String(hex).replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var n = parseInt(h, 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  }
  function mix(c1, c2, t) {
    var a = hexRgb(c1), b = hexRgb(c2);
    t = clamp(t, 0, 1);
    return 'rgb(' + Math.round(a.r + (b.r - a.r) * t) + ',' +
      Math.round(a.g + (b.g - a.g) * t) + ',' +
      Math.round(a.b + (b.b - a.b) * t) + ')';
  }

  function NetworkView(container, opts) {
    opts = opts || {};
    this.container = typeof container === 'string' ? document.querySelector(container) : container;
    if (!this.container) throw new Error('NetworkView: 容器不存在');
    this.opts = opts;
    this.net = opts.network || null;

    this.canvas = document.createElement('canvas');
    this.canvas.className = 'hp-network-canvas';
    this.canvas.style.cssText = 'display:block;width:100%;height:100%;touch-action:pan-y;';
    this.container.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d');

    this.pos = new Map();
    this.particles = [];
    this.selected = null;
    this.hover = null;
    this.focusNodeId = null;
    this.highlight = null; // {nodes:Set, edges:Set}
    this.showLabels = opts.showLabels !== false;
    this.paused = false;
    // 画布内布局留白（实验室舞台有悬浮工具条与提示胶囊，需避开首尾神经元）
    this.padTop = opts.padTop || 0;
    this.padBottom = opts.padBottom || 0;
    // 0 = 默认绘制全部 1792 条边（细淡映射 |w|，近零浅灰）；
    // 调用方显式传入 >0 时才硬过滤（实验室进阶「滤线」滑杆）。
    this.threshold = opts.threshold == null ? 0 : opts.threshold;
    this.alive = true;
    this.draws = 0;
    this.fps = 0;
    this._frames = 0;
    this._fpsAt = 0;
    this._lastTrial = this.net ? this.net.trial : 0;
    this._lastActivity = 0;
    this._lastTs = 0;
    this._ro = null;

    this._onMove = this._handleMove.bind(this);
    this._onLeave = this._handleLeave.bind(this);
    this._onClick = this._handleClick.bind(this);
    this.canvas.addEventListener('pointermove', this._onMove);
    this.canvas.addEventListener('pointerleave', this._onLeave);
    this.canvas.addEventListener('click', this._onClick);

    if (typeof ResizeObserver !== 'undefined') {
      this._ro = new ResizeObserver(this._onRO.bind(this));
      this._ro.observe(this.container);
    }
    this._resize();
    if (this.net && !this.net.sm) {
      try { this.net.forward(new Array(INPUT_N).fill(0)); } catch (e) {}
    }
    this._raf = requestAnimationFrame(this._frame.bind(this));
    // 同步首绘：无头截图 / 后台标签 / rAF 被节流时画布也立刻有内容；
    // ResizeObserver 首次回调会重建位图，故 _onRO 内同样立即补绘。
    try { this.draw(); this._dirty = false; } catch (e) {}
  }

  NetworkView.prototype._onRO = function () {
    if (!this.alive) return;
    this._resize();
    try { this.draw(); this._dirty = false; } catch (e) {}
  };

  NetworkView.prototype._resize = function () {
    var rect = this.container.getBoundingClientRect();
    var w = Math.max(120, Math.round(rect.width || this.container.clientWidth || 300));
    var h = Math.max(160, Math.round(rect.height || this.container.clientHeight || 460));
    this.cssW = w; this.cssH = h;
    var dpr = Math.min(global.devicePixelRatio || 1, 2);
    this.dpr = dpr;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this._layout();
    this.invalidate();
  };

  NetworkView.prototype._layout = function () {
    this.pos.clear();
    var w = this.cssW, h = this.cssH;
    var compact = w < 560;
    var short = h < 380;
    var rIn = compact ? (short ? 6.4 : 7.5) : 9;
    var rHid = compact ? 4.4 : 5.6;
    var rOut = rIn;

    // 外侧列位置按最长中文名称的实测宽度留白，保证标签完整落在画布内、不被裁切
    this.ctx.font = '11px "PingFang SC","Microsoft YaHei",sans-serif';
    var maxInW = 0, maxOutW = 0;
    HP.Data.neuro.inputs.forEach(function (d) {
      maxInW = Math.max(maxInW, this.ctx.measureText(d.name).width);
    }, this);
    HP.Data.neuro.outputs.forEach(function (d) {
      maxOutW = Math.max(maxOutW, this.ctx.measureText(d.name).width);
    }, this);
    var textGap = 5, edgePad = 8;
    var minSide = compact ? 40 : 58;
    var xIn = Math.max(minSide, Math.ceil(maxInW + rIn + textGap + edgePad));
    var xOut = w - Math.max(minSide, Math.ceil(maxOutW + rOut + textGap + edgePad));

    var mid1 = Math.round(w * 0.37), mid2 = Math.round(w * 0.63);
    if (mid1 < xIn + 26) mid1 = xIn + 26;
    if (mid2 > xOut - 26) mid2 = xOut - 26;
    if (mid2 < mid1 + 26) {
      mid1 = Math.round((xIn + xOut) / 2) - 26;
      mid2 = Math.round((xIn + xOut) / 2) + 26;
    }
    var xs = [xIn, mid1, mid2, xOut];
    var top = (short ? 20 : 30) + this.padTop;
    var bottom = h - (short ? 18 : 26) - this.padBottom;
    if (bottom < top + 80) { top = Math.min(top, Math.max(20, (h - 80) / 2)); bottom = h - Math.max(18, (h - 80) / 2); }

    var i;
    for (i = 0; i < INPUT_N; i++) {
      this.pos.set('in_' + HP.Data.neuro.INPUT_IDS[i], {
        x: xs[0], y: top + (bottom - top) * (i + 0.5) / INPUT_N, r: rIn, layer: 0, index: i
      });
    }
    for (i = 0; i < HIDDEN_N; i++) {
      this.pos.set('h1_' + i, { x: xs[1], y: top + (bottom - top) * (i + 0.5) / HIDDEN_N, r: rHid, layer: 1, index: i });
      this.pos.set('h2_' + i, { x: xs[2], y: top + (bottom - top) * (i + 0.5) / HIDDEN_N, r: rHid, layer: 2, index: i });
    }
    for (i = 0; i < OUTPUT_N; i++) {
      this.pos.set('out_' + HP.Data.neuro.OUTPUT_IDS[i], {
        x: xs[3], y: top + (bottom - top) * (i + 0.5) / OUTPUT_N, r: rOut, layer: 3, index: i
      });
    }
  };

  NetworkView.prototype.invalidate = function () { this._dirty = true; };
  NetworkView.prototype.refresh = function () { this.invalidate(); };

  NetworkView.prototype.setNetwork = function (net) {
    this.net = net;
    this.particles.length = 0;
    this.selected = null;
    this.highlight = null;
    this.focusNodeId = null;
    this._lastTrial = net ? net.trial : 0;
    if (net && !net.sm) {
      try { net.forward(new Array(INPUT_N).fill(0)); } catch (e) {}
    }
    this.invalidate();
  };

  NetworkView.prototype.setPaused = function (p) { this.paused = !!p; this.invalidate(); };
  NetworkView.prototype.setShowLabels = function (v) { this.showLabels = !!v; this.invalidate(); };
  NetworkView.prototype.setThreshold = function (v) { this.threshold = Number(v) || 0; this.invalidate(); };
  /** 更新布局留白（悬浮工具条换行后可重新测量），会触发重排与重绘 */
  NetworkView.prototype.setLayoutInsets = function (o) {
    o = o || {};
    var pt = o.top == null ? this.padTop : Math.max(0, o.top);
    var pb = o.bottom == null ? this.padBottom : Math.max(0, o.bottom);
    if (pt === this.padTop && pb === this.padBottom) return;
    this.padTop = pt;
    this.padBottom = pb;
    this._resize();
  };

  NetworkView.prototype.highlightNeuron = function (id) {
    if (!this.pos.has(id)) return false;
    this.focusNodeId = id;
    this.selected = { type: 'neuron', id: id };
    this.highlight = null;
    this.invalidate();
    var info = this.nodeInfo(id);
    if (info && typeof this.opts.onSelect === 'function') this.opts.onSelect(info);
    return true;
  };

  /** 高亮从输入特征 featureId 到输出 outputId 的最强符号通路 */
  NetworkView.prototype.highlightPath = function (featureId, outputId) {
    if (!this.net || HP.Data.neuro.INPUT_IDS.indexOf(featureId) < 0 || HP.Data.neuro.OUTPUT_IDS.indexOf(outputId) < 0) return null;
    var net = this.net, i = HP.Data.neuro.inputIndex[featureId], j = HP.Data.neuro.outputIndex[outputId];
    if (i === undefined || j === undefined) return null;
    var W1 = net.W1, W2 = net.W2, W3 = net.W3;
    var h1 = 0, h2 = 0, best = -Infinity;
    var k, m, score;
    for (m = 0; m < HIDDEN_N; m++) {
      for (k = 0; k < HIDDEN_N; k++) {
        score = W3[j][m] * W2[m][k] * W1[k][i];
        if (score > best) { best = score; h1 = k; h2 = m; }
      }
    }
    var nodes = new Set(['in_' + featureId, 'h1_' + h1, 'h2_' + h2, 'out_' + outputId]);
    var edges = new Set([
      'W1:' + h1 + ':' + i,
      'W2:' + h2 + ':' + h1,
      'W3:' + j + ':' + h2
    ]);
    this.highlight = { nodes: nodes, edges: edges, featureId: featureId, outputId: outputId };
    this.focusNodeId = null;
    this.invalidate();
    return { h1: h1, h2: h2, weight: best };
  };

  NetworkView.prototype.clearHighlight = function () {
    this.highlight = null; this.focusNodeId = null; this.selected = null; this.invalidate();
  };

  /** 某神经元的全部入/出边键（Wx:row:col），供点击选中后高亮关联连接 */
  NetworkView.prototype._incidentKeysForNode = function (id) {
    var keys = new Set();
    var p = this.pos.get(id);
    if (!p) return keys;
    var i = p.index, k;
    if (p.layer === 0) {
      // 输入 i → W1 每一行的第 i 列
      for (k = 0; k < HIDDEN_N; k++) keys.add('W1:' + k + ':' + i);
    } else if (p.layer === 1) {
      // 隐1 神经元 i：W1 第 i 行（入）+ W2 第 i 列（出）
      for (k = 0; k < INPUT_N; k++) keys.add('W1:' + i + ':' + k);
      for (k = 0; k < HIDDEN_N; k++) keys.add('W2:' + k + ':' + i);
    } else if (p.layer === 2) {
      // 隐2 神经元 i：W2 第 i 行（入）+ W3 第 i 列（出）
      for (k = 0; k < HIDDEN_N; k++) keys.add('W2:' + i + ':' + k);
      for (k = 0; k < OUTPUT_N; k++) keys.add('W3:' + k + ':' + i);
    } else if (p.layer === 3) {
      // 输出 j → W3 第 j 行
      for (k = 0; k < HIDDEN_N; k++) keys.add('W3:' + i + ':' + k);
    }
    return keys;
  };

  NetworkView.prototype.nodeInfo = function (id) {
    var p = this.pos.get(id);
    if (!p) return null;
    var parts = id.split('_');
    var layer = p.layer;
    if (layer === 0) {
      var d0 = HP.Data.neuro.inputs[p.index];
      return { type: 'neuron', id: id, layer: layer, index: p.index, kind: 'input', data: d0, name: d0.name, glyph: d0.glyph };
    }
    if (layer === 3) {
      var d3 = HP.Data.neuro.outputs[p.index];
      return { type: 'neuron', id: id, layer: layer, index: p.index, kind: 'output', data: d3, name: d3.name, glyph: d3.glyph };
    }
    return {
      type: 'neuron', id: id, layer: layer, index: p.index, kind: 'hidden',
      name: '隐' + layer + ' · ' + (p.index + 1),
      kid: '中间层神经元，负责把多种感觉组合成“特征”。',
      advanced: '隐藏层 ' + layer + ' 第 ' + (p.index + 1) + ' 个神经元（共 28 个），Tanh 激活。'
    };
  };

  // ---------- 拾取 ----------
  NetworkView.prototype._eventPos = function (e) {
    var rect = this.canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  NetworkView.prototype._pickNode = function (x, y) {
    var hit = null, best = Infinity;
    this.pos.forEach(function (p, id) {
      var d = Math.hypot(x - p.x, y - p.y);
      if (d <= p.r + 7 && d < best) { best = d; hit = id; }
    });
    return hit;
  };

  NetworkView.prototype._pickEdge = function (x, y) {
    if (!this.net) return null;
    var found = null, bestD = 6;
    var self = this;
    this._eachEdge(function (layer, r, c, w, a, b) {
      if (Math.abs(w) < self.threshold) return;
      var d = pointSegDist(x, y, a.x, a.y, b.x, b.y);
      if (d < bestD) {
        bestD = d;
        found = { type: 'edge', layer: layer, row: r, col: c, weight: w, from: a.id || self._idOfPos(a), to: b.id || self._idOfPos(b) };
      }
    });
    return found;
  };

  NetworkView.prototype._idOfPos = function (p) {
    var found = null;
    this.pos.forEach(function (pp, id) { if (pp === p) found = id; });
    return found;
  };

  function pointSegDist(px, py, x1, y1, x2, y2) {
    var dx = x2 - x1, dy = y2 - y1;
    var l2 = dx * dx + dy * dy;
    if (l2 === 0) return Math.hypot(px - x1, py - y1);
    var t = ((px - x1) * dx + (py - y1) * dy) / l2;
    t = clamp(t, 0, 1);
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  }

  NetworkView.prototype._handleMove = function (e) {
    var q = this._eventPos(e);
    var nodeId = this._pickNode(q.x, q.y);
    if (nodeId) {
      this.hover = { kind: 'node', id: nodeId, x: q.x, y: q.y };
      this.canvas.style.cursor = 'pointer';
    } else {
      var edge = this.opts.interactive === false ? null : this._pickEdge(q.x, q.y);
      this.hover = edge ? { kind: 'edge', edge: edge, x: q.x, y: q.y } : null;
      this.canvas.style.cursor = edge ? 'pointer' : 'default';
    }
    this.invalidate();
  };

  NetworkView.prototype._handleLeave = function () { this.hover = null; this.invalidate(); };

  NetworkView.prototype._handleClick = function (e) {
    if (this.opts.interactive === false) return;
    var q = this._eventPos(e);
    var nodeId = this._pickNode(q.x, q.y);
    var desc = null;
    if (nodeId) {
      this.selected = { type: 'neuron', id: nodeId };
      this.focusNodeId = nodeId;
      this.highlight = null;
      desc = this.nodeInfo(nodeId);
    } else {
      var edge = this._pickEdge(q.x, q.y);
      if (edge) {
        this.selected = { type: 'edge', layer: edge.layer, row: edge.row, col: edge.col };
        desc = edge;
      } else {
        this.selected = null;
        desc = null;
      }
    }
    this.invalidate();
    if (typeof this.opts.onSelect === 'function') this.opts.onSelect(desc);
  };

  // ---------- 边遍历 ----------
  NetworkView.prototype._eachEdge = function (cb) {
    if (!this.net) return;
    var net = this.net;
    var W1 = net.W1, W2 = net.W2, W3 = net.W3;
    var i, j;
    for (j = 0; j < HIDDEN_N; j++) {
      for (i = 0; i < INPUT_N; i++) {
        cb('W1', j, i, W1[j][i], this.pos.get('in_' + HP.Data.neuro.INPUT_IDS[i]), this.pos.get('h1_' + j));
      }
    }
    for (j = 0; j < HIDDEN_N; j++) {
      for (i = 0; i < HIDDEN_N; i++) {
        cb('W2', j, i, W2[j][i], this.pos.get('h1_' + i), this.pos.get('h2_' + j));
      }
    }
    for (j = 0; j < OUTPUT_N; j++) {
      for (i = 0; i < HIDDEN_N; i++) {
        cb('W3', j, i, W3[j][i], this.pos.get('h2_' + i), this.pos.get('out_' + HP.Data.neuro.OUTPUT_IDS[j]));
      }
    }
  };

  // ---------- 脉冲粒子 ----------
  NetworkView.prototype._spawnForNewTrial = function () {
    if (this.paused) return;
    if (window.HP && HP.Prefs && HP.Prefs.isReducedMotion && HP.Prefs.isReducedMotion()) return;
    var net = this.net;
    if (!net || !net.sm) return;
    var x = net.sm.x || [];
    var active = [];
    for (var i = 0; i < INPUT_N; i++) if (x[i] > 0.32) active.push(i);
    if (!active.length) {
      // 退化：取激活最大的 1 个输入
      var best = 0, bv = -1;
      for (i = 0; i < INPUT_N; i++) if (x[i] > bv) { bv = x[i]; best = i; }
      if (bv > 0.08) active.push(best);
    }
    var spawned = 0;
    for (var ai = 0; ai < active.length && spawned < 6; ai++) {
      if (this.particles.length >= MAX_PARTICLES) break;
      var idx = active[ai];
      var route = this._strongRoute(idx);
      if (!route) continue;
      var pts = route.points;
      var sign = route.weight >= 0 ? 1 : -1;
      this.particles.push({
        pts: pts, t: 0, dur: 1150 + Math.random() * 260,
        color: sign > 0 ? POS_COLOR : NEG_COLOR
      });
      spawned++;
    }
    if (spawned) this._lastActivity = performance.now();
  };

  NetworkView.prototype._strongRoute = function (inputIndex) {
    var net = this.net;
    if (!net) return null;
    var W1 = net.W1, W2 = net.W2, W3 = net.W3;
    var h1 = 0, h2 = 0, o = 0, best = -Infinity;
    var m, k, l, score;
    for (m = 0; m < HIDDEN_N; m++) {
      for (k = 0; k < HIDDEN_N; k++) {
        for (l = 0; l < OUTPUT_N; l++) {
          score = Math.abs(W3[l][m] * W2[m][k] * W1[k][inputIndex]);
          if (score > best) { best = score; h1 = k; h2 = m; o = l; }
        }
      }
    }
    var p0 = this.pos.get('in_' + HP.Data.neuro.INPUT_IDS[inputIndex]);
    var p1 = this.pos.get('h1_' + h1);
    var p2 = this.pos.get('h2_' + h2);
    var p3 = this.pos.get('out_' + HP.Data.neuro.OUTPUT_IDS[o]);
    if (!p0 || !p1 || !p2 || !p3) return null;
    return { points: [{ x: p0.x, y: p0.y }, { x: p1.x, y: p1.y }, { x: p2.x, y: p2.y }, { x: p3.x, y: p3.y }], weight: best };
  };

  NetworkView.prototype._updateParticles = function (dt) {
    if (this.paused) { this.particles.length = 0; return; }
    for (var i = this.particles.length - 1; i >= 0; i--) {
      var p = this.particles[i];
      p.t += dt / p.dur * 3; // 总进度 0..3（三段）
      if (p.t >= 3) this.particles.splice(i, 1);
    }
  };

  NetworkView.prototype._particlePos = function (p) {
    var seg = Math.min(2, Math.floor(p.t));
    var f = p.t - seg;
    var a = p.pts[seg], b = p.pts[seg + 1];
    return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
  };

  // ---------- 主循环 ----------
  NetworkView.prototype._frame = function (ts) {
    if (!this.alive) return;
    this._raf = requestAnimationFrame(this._frame.bind(this));
    var dt = this._lastTs ? Math.min(64, ts - this._lastTs) : 16;
    this._lastTs = ts;

    if (this.net && this.net.trial !== this._lastTrial) {
      this._lastTrial = this.net.trial;
      this._spawnForNewTrial();
      this._dirty = true;
    }
    if (this.particles.length) { this._updateParticles(dt); this._dirty = true; }

    this._frames++;
    if (!this._fpsAt) this._fpsAt = ts;
    if (ts - this._fpsAt >= 600) {
      this.fps = Math.round(this._frames * 1000 / (ts - this._fpsAt));
      this._frames = 0; this._fpsAt = ts;
    }

    if (this._dirty) { this.draw(); this._dirty = false; }
  };

  // ---------- 绘制 ----------
  NetworkView.prototype.draw = function () {
    var ctx = this.ctx, w = this.cssW, h = this.cssH;
    ctx.clearRect(0, 0, w, h);
    if (!this.net) { this._drawEmpty(); return; }
    var self = this;
    var hlEdges = this.highlight ? this.highlight.edges : null;
    var hlNodes = this.highlight ? this.highlight.nodes : null;
    var selEdge = this.selected && this.selected.type === 'edge' ? this.selected : null;
    var reduced = window.HP && HP.Prefs && HP.Prefs.isReducedMotion && HP.Prefs.isReducedMotion();

    // 选中某个神经元时，它的全部入/出边加强，其余边压暗（通路高亮优先于此）
    var focusIncident = (!hlEdges && this.focusNodeId && this.pos.has(this.focusNodeId))
      ? this._incidentKeysForNode(this.focusNodeId) : null;

    // 边（默认全部 1792 条都绘制：弱边细淡、近零浅灰，呈现「均匀的混乱」）
    this._eachEdge(function (layer, r, c, weight, a, b) {
      if (!a || !b) return;
      var key = layer + ':' + r + ':' + c;
      var isHl = hlEdges && hlEdges.has(key);
      var isSel = selEdge && selEdge.layer === layer && selEdge.row === r && selEdge.col === c;
      if (isHl || isSel) {
        ctx.beginPath();
        ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
        ctx.strokeStyle = isSel ? '#4C6FFF' : POS_COLOR;
        ctx.lineWidth = isSel ? 3.2 : 3.4;
        ctx.globalAlpha = 0.95;
        ctx.stroke();
        ctx.globalAlpha = 1;
        return;
      }
      var aw = Math.abs(weight);
      var isIncident = focusIncident && focusIncident.has(key);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
      if (isIncident) {
        // 选中神经元的关联边：始终画出（即便低于滤线阈值），按权重着色与加粗
        var magI = clamp(aw / 0.7, 0, 1);
        ctx.strokeStyle = aw < NEAR_ZERO ? '#B7AD97' : (weight >= 0 ? POS_COLOR : NEG_COLOR);
        ctx.globalAlpha = 0.58 + magI * 0.37;
        ctx.lineWidth = 1.7 + magI * 1.7;
        // 负权重用虚线，色弱用户不靠颜色也能区分正负
        if (weight < 0 && aw >= NEAR_ZERO) ctx.setLineDash([5, 3]);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.globalAlpha = 1;
        return;
      }
      if (aw < self.threshold) return;
      var mag = clamp(aw / 0.7, 0, 1);
      // 神经元聚焦或整条通路高亮时，非相关边统一压暗，让主路径跳出来
      var dim = (focusIncident || hlEdges) ? 0.14 : 1;
      if (aw < NEAR_ZERO) {
        // 近零权重：浅灰发丝线（灰色本身明度高，alpha 略抬高以与淡彩边视觉均衡）
        ctx.strokeStyle = ZERO_COLOR;
        ctx.globalAlpha = 0.55 * dim;
        ctx.lineWidth = 0.5;
      } else {
        ctx.strokeStyle = weight >= 0 ? POS_COLOR : NEG_COLOR;
        ctx.globalAlpha = (0.055 + mag * 0.5) * dim;
        ctx.lineWidth = 0.45 + mag * 1.5;
        if (weight < 0) ctx.setLineDash([4, 3]);
      }
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
    });

    // 粒子
    for (var pi = 0; pi < this.particles.length; pi++) {
      var pt = this._particlePos(this.particles[pi]);
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 2.6, 0, Math.PI * 2);
      ctx.fillStyle = this.particles[pi].color;
      ctx.globalAlpha = 0.9;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 5.2, 0, Math.PI * 2);
      ctx.fillStyle = this.particles[pi].color;
      ctx.globalAlpha = 0.18;
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    // 节点
    var now = performance.now();
    this.pos.forEach(function (p, id) { self._drawNode(ctx, id, p, hlNodes, reduced, now); });

    // 悬停边提示
    if (this.hover && this.hover.kind === 'edge') {
      var ed = this.hover.edge;
      var txt = ed.layer + '  w=' + (ed.weight >= 0 ? '+' : '') + ed.weight.toFixed(3);
      this._drawPill(ctx, this.hover.x + 10, this.hover.y - 24, txt, '#3E4A6B');
    }
    // 悬停/聚焦隐藏节点名
    var nodeTipId = (this.hover && this.hover.kind === 'node') ? this.hover.id
      : (this.focusNodeId && this.selected && this.selected.type === 'neuron' ? this.focusNodeId : null);
    if (nodeTipId) {
      var info = this.nodeInfo(nodeTipId);
      if (info && info.kind === 'hidden') {
        var pp = this.pos.get(nodeTipId);
        this._drawPill(ctx, clamp(pp.x, 70, w - 70), pp.y - pp.r - 12, info.name, '#6B5B3E');
      }
    }
    this.draws++;
  };

  NetworkView.prototype._drawNode = function (ctx, id, p, hlNodes, reduced, now) {
    var isIn = p.layer === 0, isOut = p.layer === 3;
    var data = null, groupColor = '#C9B487';
    if (isIn) {
      data = HP.Data.neuro.inputs[p.index];
      groupColor = HP.Data.neuro.inputGroups[data.group].color;
    } else if (isOut) {
      data = HP.Data.neuro.outputs[p.index];
      groupColor = HP.Data.neuro.outputGroups[data.group].color;
    }

    var act = 0;
    if (this.net && this.net.sm) {
      if (p.layer === 0) act = Math.abs(this.net.sm.x[p.index] || 0);
      else if (p.layer === 1) act = Math.abs(this.net.sm.h1[p.index] || 0);
      else if (p.layer === 2) act = Math.abs(this.net.sm.h2[p.index] || 0);
      else act = Math.abs(this.net.sm.o[p.index] || 0);
    }
    act = clamp(act, 0, 1);

    var selected = this.selected && this.selected.type === 'neuron' && this.selected.id === id;
    var highlighted = hlNodes && hlNodes.has(id);
    var hovered = this.hover && this.hover.kind === 'node' && this.hover.id === id;

    // 激活外发光
    if (act > 0.12 && !reduced) {
      var pulse = 0.5 + 0.5 * Math.sin(now / 420 + p.index);
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r + 3 + act * 4 + pulse * 1.6, 0, Math.PI * 2);
      ctx.fillStyle = groupColor;
      ctx.globalAlpha = 0.10 + act * 0.16;
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    // 选中/高亮环
    if (selected || highlighted || hovered) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r + 4, 0, Math.PI * 2);
      ctx.strokeStyle = selected ? '#4C6FFF' : POS_COLOR;
      ctx.lineWidth = selected ? 2.4 : 2;
      ctx.stroke();
    }

    // 本体
    var fill;
    if (isIn || isOut) fill = act > 0.05 ? mix('#FFFFFF', groupColor, 0.25 + act * 0.7) : '#FFFFFF';
    else fill = act > 0.05 ? mix(HIDDEN_FILL, '#E0A52E', act * 0.75) : HIDDEN_FILL;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = (isIn || isOut) ? groupColor : HIDDEN_STROKE;
    ctx.stroke();

    // 字章
    if ((isIn || isOut) && data && data.glyph) {
      ctx.fillStyle = act > 0.55 ? '#FFFFFF' : '#4A4438';
      ctx.font = '700 ' + Math.round(p.r * 1.15) + 'px "PingFang SC","Microsoft YaHei",sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(data.glyph, p.x, p.y + 0.5);
    } else if (selected || hovered) {
      ctx.fillStyle = '#8A7A55';
      ctx.font = '700 8px ui-monospace,Menlo,monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(p.index + 1), p.x, p.y + 0.5);
    }

    // 名称
    if (this.showLabels && (isIn || isOut) && data) {
      ctx.font = '11px "PingFang SC","Microsoft YaHei",sans-serif';
      ctx.fillStyle = '#7A7365';
      ctx.textBaseline = 'middle';
      if (isIn) {
        ctx.textAlign = 'right';
        ctx.fillText(data.name, p.x - p.r - 4, p.y);
      } else {
        ctx.textAlign = 'left';
        ctx.fillText(data.name, p.x + p.r + 4, p.y);
      }
    }
  };

  NetworkView.prototype._drawPill = function (ctx, x, y, text, color) {
    ctx.font = '700 11px "PingFang SC","Microsoft YaHei",sans-serif';
    var padX = 8, tw = ctx.measureText(text).width;
    var bw = tw + padX * 2, bh = 22;
    x = clamp(x, 4, this.cssW - bw - 4);
    y = clamp(y, 4, this.cssH - bh - 4);
    roundRect(ctx, x, y, bw, bh, 8);
    ctx.fillStyle = 'rgba(255,255,255,0.96)';
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x + padX, y + bh / 2 + 0.5);
  };

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  NetworkView.prototype._drawEmpty = function () {
    var ctx = this.ctx;
    ctx.fillStyle = '#A8A094';
    ctx.font = '13px "PingFang SC","Microsoft YaHei",sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('神经网络尚未初始化', this.cssW / 2, this.cssH / 2);
  };

  NetworkView.prototype.stats = function () {
    var edgeCount = 0, drawn = 0;
    if (this.net) {
      edgeCount = INPUT_N * HIDDEN_N + HIDDEN_N * HIDDEN_N + HIDDEN_N * OUTPUT_N;
      var self = this;
      this._eachEdge(function (layer, r, c, w) { if (Math.abs(w) >= self.threshold) drawn++; });
    }
    return {
      nodes: 92, edges: edgeCount, drawnEdges: drawn,
      particles: this.particles.length, draws: this.draws, fps: this.fps,
      selected: this.selected ? JSON.parse(JSON.stringify(this.selected)) : null
    };
  };

  NetworkView.prototype.destroy = function () {
    this.alive = false;
    if (this._raf) cancelAnimationFrame(this._raf);
    if (this._ro) this._ro.disconnect();
    this.canvas.removeEventListener('pointermove', this._onMove);
    this.canvas.removeEventListener('pointerleave', this._onLeave);
    this.canvas.removeEventListener('click', this._onClick);
    if (this.canvas.parentNode) this.canvas.parentNode.removeChild(this.canvas);
    this.particles.length = 0;
    this.pos.clear();
  };

  HP.NetworkView = NetworkView;
})(typeof window !== 'undefined' ? window : this);
