/* ============================================================
 * HP.KnowledgeView —— 知识地图 Canvas 视图（Task 11 / AC-8）
 * 67 节点 / 125 语义边，四域（身体/心智/AI/桥接）确定性集群布局：
 * 固定种子初始化 + 限量力导向迭代后固定；支持滚轮/按钮缩放、
 * 拖拽平移、节点拖动、悬停邻接高亮、点击选中、搜索、域过滤、
 * 学习路径播放。经典脚本，无外链。
 * ============================================================ */
(function (global) {
  'use strict';
  var HP = global.HP = global.HP || {};

  var DOMAIN_COLORS = { body: '#E96A3C', mind: '#2F9E6E', ai: '#8B6FE8', bridge: '#E0A52E' };
  var DOMAIN_CENTERS = {
    body: { x: 235, y: 175 },
    mind: { x: 745, y: 165 },
    ai: { x: 760, y: 475 },
    bridge: { x: 250, y: 470 }
  };
  var WORLD_W = 1000, WORLD_H = 640;
  var NODE_R = 17;

  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function KnowledgeView(host, opts) {
    opts = opts || {};
    this.host = typeof host === 'string' ? document.querySelector(host) : host;
    if (!this.host) throw new Error('KnowledgeView: 容器不存在');
    this.opts = opts;
    this.data = HP.Data.knowledge;
    this.nodes = this.data.nodes;
    this.edges = this.data.edges;

    this.canvas = document.createElement('canvas');
    this.canvas.style.cssText = 'display:block;width:100%;height:100%;touch-action:none;cursor:grab;';
    this.host.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d');

    this.transform = { scale: 1, tx: 0, ty: 0 };
    this.filterDomain = 'all';
    this.query = '';
    this.matchIds = null;
    this.selectedId = null;
    this.hoverId = null;
    this.pathState = null; // {steps,index,timer,hooks}
    this.alive = true;
    this.draws = 0;
    this._drag = null;
    this._ro = null;

    this.buildLayout();
    this.buildAdjacency();
    this.bindEvents();

    if (typeof ResizeObserver !== 'undefined') {
      this._ro = new ResizeObserver(this._onRO.bind(this));
      this._ro.observe(this.host);
    }
    this.resize();
    this._raf = requestAnimationFrame(this.frame.bind(this));
    // 同步首绘，避免无头截图 / rAF 节流时画布空白；_onRO 在重建位图后也立即补绘
    try { this.draw(); this.dirty = false; } catch (e) {}
  }

  KnowledgeView.prototype._onRO = function () {
    if (!this.alive) return;
    this.resize();
    try { this.draw(); this.dirty = false; } catch (e) {}
  };

  /* ---------------- 确定性布局 ---------------- */
  KnowledgeView.prototype.buildLayout = function () {
    var rnd = mulberry32(20261221);
    var pos = new Map();
    var self = this;
    this.nodes.forEach(function (n) {
      var c = DOMAIN_CENTERS[n.domain] || DOMAIN_CENTERS.bridge;
      var ang = rnd() * Math.PI * 2;
      var rad = 26 + rnd() * 96;
      pos.set(n.id, { x: c.x + Math.cos(ang) * rad, y: c.y + Math.sin(ang) * rad * 0.82 });
    });
    // 限量力导向：边弹簧 + 节点斥力 + 域中心引力
    var idIndex = {};
    this.nodes.forEach(function (n, i) { idIndex[n.id] = i; });
    var ITER = 240;
    for (var it = 0; it < ITER; it++) {
      var fx = new Array(this.nodes.length).fill(0);
      var fy = new Array(this.nodes.length).fill(0);
      // 斥力
      for (var a = 0; a < this.nodes.length; a++) {
        var pa = pos.get(this.nodes[a].id);
        for (var b = a + 1; b < this.nodes.length; b++) {
          var pb = pos.get(this.nodes[b].id);
          var dx = pa.x - pb.x, dy = pa.y - pb.y;
          var d2 = dx * dx + dy * dy + 0.01;
          var d = Math.sqrt(d2);
          var f = 2600 / d2;
          var ux = dx / d, uy = dy / d;
          fx[a] += ux * f; fy[a] += uy * f;
          fx[b] -= ux * f; fy[b] -= uy * f;
        }
      }
      // 弹簧
      this.edges.forEach(function (e) {
        var p1 = pos.get(e.s), p2 = pos.get(e.t);
        if (!p1 || !p2) return;
        var dx = p2.x - p1.x, dy = p2.y - p1.y;
        var d = Math.sqrt(dx * dx + dy * dy) || 0.01;
        var f = (d - 78) * 0.012;
        var ux = dx / d, uy = dy / d;
        var ia = idIndex[e.s], ib = idIndex[e.t];
        fx[ia] += ux * f * d; fy[ia] += uy * f * d;
        fx[ib] -= ux * f * d; fy[ib] -= uy * f * d;
      });
      // 域中心引力 + 积分
      var cool = 1 - it / ITER * 0.7;
      this.nodes.forEach(function (n, i) {
        var p = pos.get(n.id);
        var c = DOMAIN_CENTERS[n.domain] || DOMAIN_CENTERS.bridge;
        fx[i] += (c.x - p.x) * 0.012;
        fy[i] += (c.y - p.y) * 0.012;
        p.x += Math.max(-14, Math.min(14, fx[i] * 0.06 * cool));
        p.y += Math.max(-14, Math.min(14, fy[i] * 0.06 * cool));
        p.x = Math.max(30, Math.min(WORLD_W - 30, p.x));
        p.y = Math.max(28, Math.min(WORLD_H - 28, p.y));
      });
    }
    this.pos = pos;
  };

  KnowledgeView.prototype.buildAdjacency = function () {
    this.adj = {};
    var self = this;
    this.nodes.forEach(function (n) { self.adj[n.id] = {}; });
    this.edges.forEach(function (e) {
      if (self.adj[e.s]) self.adj[e.s][e.t] = e.label || '';
      if (self.adj[e.t]) self.adj[e.t][e.s] = e.label || '';
    });
  };

  /* ---------------- 尺寸 / 视图变换 ---------------- */
  KnowledgeView.prototype.resize = function () {
    var rect = this.host.getBoundingClientRect();
    var w = Math.max(120, Math.round(rect.width || this.host.clientWidth || 600));
    var h = Math.max(160, Math.round(rect.height || this.host.clientHeight || 560));
    this.cssW = w; this.cssH = h;
    var dpr = Math.min(global.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (!this._fitted) { this.resetView(); this._fitted = true; }
    this.dirty = true;
  };

  KnowledgeView.prototype.resetView = function () {
    var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    // 预留节点 + 下方中文标签的空间，避免初始取景裁掉边缘标签
    this.pos.forEach(function (p) {
      minX = Math.min(minX, p.x - 52); maxX = Math.max(maxX, p.x + 52);
      minY = Math.min(minY, p.y - 44); maxY = Math.max(maxY, p.y + 46);
    });
    var bw = Math.max(1, maxX - minX), bh = Math.max(1, maxY - minY);
    var scale = Math.min(this.cssW / bw, this.cssH / bh, 1.08);
    scale = Math.max(0.35, scale);
    this.transform.scale = scale;
    this.transform.tx = (this.cssW - bw * scale) / 2 - minX * scale;
    this.transform.ty = (this.cssH - bh * scale) / 2 - minY * scale;
    this.dirty = true;
  };

  KnowledgeView.prototype.zoomBy = function (factor, cx, cy) {
    cx = cx == null ? this.cssW / 2 : cx;
    cy = cy == null ? this.cssH / 2 : cy;
    var t = this.transform;
    var wx = (cx - t.tx) / t.scale, wy = (cy - t.ty) / t.scale;
    t.scale = Math.max(0.35, Math.min(2.8, t.scale * factor));
    t.tx = cx - wx * t.scale;
    t.ty = cy - wy * t.scale;
    this.dirty = true;
  };

  KnowledgeView.prototype.toWorld = function (sx, sy) {
    return { x: (sx - this.transform.tx) / this.transform.scale, y: (sy - this.transform.ty) / this.transform.scale };
  };

  /* ---------------- 对外 API ---------------- */
  KnowledgeView.prototype.setFilter = function (domain) {
    this.filterDomain = domain || 'all';
    this.dirty = true;
  };

  KnowledgeView.prototype.search = function (text) {
    var q = String(text || '').trim().toLowerCase();
    this.query = q;
    this.matchIds = null;
    if (!q) { this.dirty = true; return []; }
    var matches = this.nodes.filter(function (n) {
      var hay = [n.label, n.kid, n.summary, (n.aliases || []).join(' ')].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
    this.matchIds = new Set(matches.map(function (n) { return n.id; }));
    this.dirty = true;
    return matches;
  };

  KnowledgeView.prototype.focusNode = function (id) {
    var p = this.pos.get(id);
    if (!p) return false;
    this.selectedId = id;
    var t = this.transform;
    var targetScale = Math.max(t.scale, 1.05);
    t.scale = Math.min(1.8, targetScale);
    t.tx = this.cssW / 2 - p.x * t.scale;
    t.ty = this.cssH / 2 - p.y * t.scale;
    this.dirty = true;
    return true;
  };

  KnowledgeView.prototype.selectNode = function (id) {
    this.selectedId = id || null;
    this.dirty = true;
  };

  KnowledgeView.prototype.setPathHighlight = function (nodeIds) {
    this._pathNodeIds = nodeIds ? new Set(nodeIds) : null;
    this.dirty = true;
  };

  /** 播放学习路径：每步聚焦 + 回调，返回控制器 */
  KnowledgeView.prototype.playPath = function (path, hooks) {
    var self = this;
    this.stopPath();
    if (!path || !path.steps || !path.steps.length) return null;
    var state = { steps: path.steps, index: -1, hooks: hooks || {}, timer: 0 };
    this.pathState = state;
    function show(i) {
      state.index = i;
      var step = state.steps[i];
      if (!step) return;
      self.setPathHighlight(state.steps.slice(0, i + 1).map(function (s) { return s.node; }));
      self.focusNode(step.node);
      if (state.hooks.onStep) state.hooks.onStep(step, i, state.steps.length);
    }
    function next() {
      if (!self.alive || self.pathState !== state) return;
      if (state.index + 1 >= state.steps.length) {
        if (state.hooks.onDone) state.hooks.onDone();
        return;
      }
      show(state.index + 1);
      state.timer = setTimeout(next, 3200);
    }
    show(0);
    state.timer = setTimeout(next, 3200);
    return {
      next: function () { if (state.index + 1 < state.steps.length) { clearTimeout(state.timer); next(); } },
      prev: function () {
        clearTimeout(state.timer);
        if (state.index > 0) show(state.index - 1);
      },
      index: function () { return state.index; }
    };
  };

  KnowledgeView.prototype.stopPath = function () {
    if (this.pathState) { clearTimeout(this.pathState.timer); this.pathState = null; }
    this._pathNodeIds = null;
    this.dirty = true;
  };

  KnowledgeView.prototype.stats = function () {
    return { nodes: this.nodes.length, edges: this.edges.length, draws: this.draws, selected: this.selectedId, hover: this.hoverId };
  };

  /* ---------------- 交互 ---------------- */
  KnowledgeView.prototype.bindEvents = function () {
    var self = this;
    this._onDown = function (e) {
      var rect = self.canvas.getBoundingClientRect();
      var sx = e.clientX - rect.left, sy = e.clientY - rect.top;
      var w = self.toWorld(sx, sy);
      var hit = self.pickNode(w.x, w.y);
      self._drag = {
        mode: hit ? 'node' : 'pan',
        startX: sx, startY: sy, lastX: sx, lastY: sy,
        moved: false, nodeId: hit,
        tx0: self.transform.tx, ty0: self.transform.ty
      };
      if (hit) self.canvas.style.cursor = 'grabbing';
      try { self.canvas.setPointerCapture(e.pointerId); } catch (err) {}
    };
    this._onMove = function (e) {
      var rect = self.canvas.getBoundingClientRect();
      var sx = e.clientX - rect.left, sy = e.clientY - rect.top;
      if (self._drag) {
        var d = self._drag;
        var dx = sx - d.lastX, dy = sy - d.lastY;
        if (Math.abs(sx - d.startX) + Math.abs(sy - d.startY) > 5) d.moved = true;
        if (d.mode === 'pan') {
          self.transform.tx += dx; self.transform.ty += dy;
        } else if (d.mode === 'node' && d.nodeId) {
          var w = self.toWorld(sx, sy);
          var p = self.pos.get(d.nodeId);
          if (p) { p.x = w.x; p.y = w.y; }
        }
        d.lastX = sx; d.lastY = sy;
        self.dirty = true;
        return;
      }
      var w = self.toWorld(sx, sy);
      var hit = self.pickNode(w.x, w.y);
      self.hoverId = hit;
      self.canvas.style.cursor = hit ? 'pointer' : 'grab';
      self.dirty = true;
    };
    this._onUp = function (e) {
      var d = self._drag;
      self._drag = null;
      self.canvas.style.cursor = 'grab';
      if (d && !d.moved) {
        var rect = self.canvas.getBoundingClientRect();
        var w = self.toWorld(e.clientX - rect.left, e.clientY - rect.top);
        var hit = self.pickNode(w.x, w.y);
        self.selectedId = hit;
        self.dirty = true;
        if (typeof self.opts.onSelect === 'function') self.opts.onSelect(hit ? self.nodeById(hit) : null);
      }
      try { self.canvas.releasePointerCapture(e.pointerId); } catch (err) {}
    };
    this._onWheel = function (e) {
      e.preventDefault();
      var rect = self.canvas.getBoundingClientRect();
      var factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
      self.zoomBy(factor, e.clientX - rect.left, e.clientY - rect.top);
    };
    this.canvas.addEventListener('pointerdown', this._onDown);
    this.canvas.addEventListener('pointermove', this._onMove);
    this.canvas.addEventListener('pointerup', this._onUp);
    this.canvas.addEventListener('pointercancel', this._onUp);
    this.canvas.addEventListener('wheel', this._onWheel, { passive: false });
  };

  KnowledgeView.prototype.nodeById = function (id) {
    for (var i = 0; i < this.nodes.length; i++) if (this.nodes[i].id === id) return this.nodes[i];
    return null;
  };

  KnowledgeView.prototype.pickNode = function (wx, wy) {
    for (var i = this.nodes.length - 1; i >= 0; i--) {
      var n = this.nodes[i], p = this.pos.get(n.id);
      var dx = wx - p.x, dy = wy - p.y;
      if (dx * dx + dy * dy <= (NODE_R + 5) * (NODE_R + 5)) return n.id;
    }
    return null;
  };

  /* ---------------- 渲染循环 ---------------- */
  KnowledgeView.prototype.frame = function () {
    if (!this.alive) return;
    this._raf = requestAnimationFrame(this.frame.bind(this));
    if (this.dirty) { this.draw(); this.dirty = false; }
  };

  KnowledgeView.prototype.nodeActive = function (n) {
    if (this.filterDomain !== 'all' && n.domain !== this.filterDomain) return false;
    if (this.matchIds && !this.matchIds.has(n.id)) return false;
    return true;
  };

  KnowledgeView.prototype.draw = function () {
    var ctx = this.ctx, w = this.cssW, h = this.cssH, t = this.transform;
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.translate(t.tx, t.ty);
    ctx.scale(t.scale, t.scale);

    var self = this;
    var focusId = this.pathState ? this.pathState.steps[this.pathState.index] && this.pathState.steps[this.pathState.index].node : this.selectedId;
    var neighbor = focusId ? this.adj[focusId] : (this.hoverId ? this.adj[this.hoverId] : null);

    // 边
    this.edges.forEach(function (e) {
      var p1 = self.pos.get(e.s), p2 = self.pos.get(e.t);
      if (!p1 || !p2) return;
      var activeEnds = self.nodeActive(self.nodeById(e.s)) && self.nodeActive(self.nodeById(e.t));
      var isLink = focusId && (e.s === focusId || e.t === focusId);
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y);
      if (isLink) {
        ctx.strokeStyle = '#E96A3C';
        ctx.lineWidth = 2.2 / t.scale;
        ctx.globalAlpha = 0.9;
      } else {
        ctx.strokeStyle = '#D9CDB6';
        ctx.lineWidth = 1 / t.scale;
        ctx.globalAlpha = activeEnds ? 0.75 : 0.10;
      }
      ctx.stroke();
      ctx.globalAlpha = 1;
      if (isLink && t.scale > 0.72 && e.label) {
        var mx = (p1.x + p2.x) / 2, my = (p1.y + p2.y) / 2;
        ctx.font = '700 ' + (10 / t.scale) + 'px "PingFang SC","Microsoft YaHei",sans-serif';
        var tw = ctx.measureText(e.label).width;
        ctx.fillStyle = 'rgba(255,252,245,0.94)';
        roundRect(ctx, mx - tw / 2 - 5 / t.scale, my - 8 / t.scale, tw + 10 / t.scale, 16 / t.scale, 5 / t.scale);
        ctx.fill();
        ctx.fillStyle = '#8A6D3B';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(e.label, mx, my + 0.5 / t.scale);
      }
    });

    // 节点
    this.nodes.forEach(function (n) {
      var p = self.pos.get(n.id);
      var color = DOMAIN_COLORS[n.domain] || '#B7A98F';
      var active = self.nodeActive(n);
      var isSelected = self.selectedId === n.id;
      var isHover = self.hoverId === n.id;
      var isPath = self._pathNodeIds && self._pathNodeIds.has(n.id);
      var isCurrent = focusId === n.id;
      var isNeighbor = neighbor && neighbor[n.id];
      var r = NODE_R * (isCurrent ? 1.22 : (isHover || isSelected ? 1.12 : 1));

      ctx.globalAlpha = active ? 1 : 0.22;

      // 路径/当前脉冲
      if (isCurrent) {
        var pulse = 0.5 + 0.5 * Math.sin(performance.now() / 300);
        ctx.beginPath();
        ctx.arc(p.x, p.y, r + 7 + pulse * 4, 0, Math.PI * 2);
        ctx.fillStyle = color; ctx.globalAlpha = 0.18 + pulse * 0.12; ctx.fill();
        ctx.globalAlpha = active ? 1 : 0.22;
      }
      if (isPath && !isCurrent) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, r + 4, 0, Math.PI * 2);
        ctx.strokeStyle = '#E0A52E'; ctx.lineWidth = 2.4 / t.scale; ctx.stroke();
      }
      if (isSelected || isHover || isNeighbor) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, r + 3.5, 0, Math.PI * 2);
        ctx.strokeStyle = isSelected ? '#4C6FFF' : color;
        ctx.lineWidth = (isSelected ? 2.6 : 2) / t.scale;
        ctx.stroke();
      }

      // 圆章
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.lineWidth = 2.2 / t.scale;
      ctx.strokeStyle = color;
      ctx.stroke();

      // 字章（字号除以缩放，保证屏幕上大小恒定）
      var inv = 1 / t.scale;
      var glyph = n.glyph || n.label.slice(0, 1);
      ctx.fillStyle = color;
      ctx.font = '900 ' + (15 * inv) + 'px "PingFang SC","Microsoft YaHei",sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(glyph.slice(0, 2), p.x, p.y + 0.5 * inv);

      ctx.globalAlpha = 1;
    });

    // 标签单独走一遍：屏幕空间碰撞去重，解决中心区域标签互相压盖
    this._drawLabels(ctx, t, focusId);

    ctx.restore();
    this.draws++;
  };

  KnowledgeView.prototype._drawLabels = function (ctx, t, focusId) {
    var self = this;
    var inv = 1 / t.scale;
    ctx.font = '700 ' + (11.5 * inv) + 'px "PingFang SC","Microsoft YaHei",sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // 度数用于同优先级排序：枢纽节点优先保留标签
    var degree = {};
    this.nodes.forEach(function (n) { degree[n.id] = 0; });
    this.edges.forEach(function (e) {
      if (degree[e.s] != null) degree[e.s]++;
      if (degree[e.t] != null) degree[e.t]++;
    });

    var cands = [];
    this.nodes.forEach(function (n, idx) {
      var p = self.pos.get(n.id);
      if (!p) return;
      var isSelected = self.selectedId === n.id;
      var isHover = self.hoverId === n.id;
      var isCurrent = focusId === n.id;
      var isPath = !!(self._pathNodeIds && self._pathNodeIds.has(n.id));
      var pinned = isSelected || isHover || isCurrent;
      if (!(pinned || isPath || t.scale > 0.72)) return;

      var label = n.label.length > 7 ? n.label.slice(0, 6) + '…' : n.label;
      var r = NODE_R * (isCurrent ? 1.22 : (isHover || isSelected ? 1.12 : 1));
      var ly = p.y + r + 12 * inv;
      var lw = ctx.measureText(label).width;
      var padX = 5 * inv, pillH = 16 * inv;
      var boxW = lw + padX * 2, boxH = pillH;
      // 屏幕空间包围盒，用于碰撞检测与视口裁剪
      var cx = p.x * t.scale + t.tx;
      var cy = ly * t.scale + t.ty;
      var screen = { x: cx - boxW * t.scale / 2, y: cy - boxH * t.scale / 2, w: boxW * t.scale, h: boxH * t.scale };
      if (screen.x + screen.w < -8 || screen.x > self.cssW + 8 || screen.y + screen.h < -8 || screen.y > self.cssH + 8) return;

      cands.push({
        p: p, label: label, ly: ly, lw: lw, padX: padX, pillH: pillH,
        rank: pinned ? 3 : (isPath ? 2 : 1), deg: degree[n.id] || 0, idx: idx,
        screen: screen, dark: isCurrent || isSelected
      });
    });

    // 优先级：固定/当前 > 路径节点 > 度数高的枢纽 > 原始顺序
    cands.sort(function (a, b) {
      if (b.rank !== a.rank) return b.rank - a.rank;
      if (b.deg !== a.deg) return b.deg - a.deg;
      return a.idx - b.idx;
    });

    function overlaps(a, b) {
      var gap = 4;
      return !(a.x + a.w + gap < b.x || b.x + b.w + gap < a.x ||
               a.y + a.h + gap < b.y || b.y + b.h + gap < a.y);
    }
    var occupied = [];
    cands.forEach(function (c) {
      if (c.rank < 3) {
        for (var i = 0; i < occupied.length; i++) {
          if (overlaps(c.screen, occupied[i])) return;
        }
      }
      occupied.push(c.screen);
      ctx.fillStyle = 'rgba(255,252,245,0.92)';
      roundRect(ctx, c.p.x - c.lw / 2 - c.padX, c.ly - c.pillH / 2, c.lw + c.padX * 2, c.pillH, 5 * inv);
      ctx.fill();
      ctx.fillStyle = c.dark ? '#22304A' : '#6B6455';
      ctx.fillText(c.label, c.p.x, c.ly + 0.5 * inv);
    });
  };

  function roundRect(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  KnowledgeView.prototype.destroy = function () {
    this.alive = false;
    if (this._raf) cancelAnimationFrame(this._raf);
    if (this._ro) this._ro.disconnect();
    this.stopPath();
    this.canvas.removeEventListener('pointerdown', this._onDown);
    this.canvas.removeEventListener('pointermove', this._onMove);
    this.canvas.removeEventListener('pointerup', this._onUp);
    this.canvas.removeEventListener('pointercancel', this._onUp);
    this.canvas.removeEventListener('wheel', this._onWheel);
    if (this.canvas.parentNode) this.canvas.parentNode.removeChild(this.canvas);
  };

  HP.KnowledgeView = KnowledgeView;
})(typeof window !== 'undefined' ? window : this);
