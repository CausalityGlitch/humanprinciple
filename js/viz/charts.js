/* ============================================================
 * charts.js —— 零依赖原生 Canvas 图表
 * 挂载 window.HP.Viz：LineChart / RadarChart / Bars / Sparkline
 * 设计：DPR 适配（上限 2）、ResizeObserver 自适应、统一暖色主题、
 *       无动画循环（数据变化即重绘）、destroy() 断监听。
 * 经典脚本，支持 file:// 直开。
 * ============================================================ */
(function () {
  'use strict';
  const HP = (window.HP = window.HP || {});
  HP.Viz = HP.Viz || {};

  const DPR = Math.min(window.devicePixelRatio || 1, 2);
  const FONT = '"PingFang SC","Microsoft YaHei",system-ui,sans-serif';
  const COLORS = {
    ink: '#22304A', soft: '#8A7A5F', grid: '#EADFCB',
    warm: '#E96A3C', indigo: '#4C6FFF', green: '#4CAF7D', purple: '#8B6FE8', gold: '#E0A52E', danger: '#D96651'
  };
  const PALETTE = [COLORS.warm, COLORS.indigo, COLORS.green, COLORS.purple, COLORS.gold, COLORS.danger];

  function prepare(canvas, cssHeight) {
    if (!canvas) throw new Error('Viz: canvas 不存在');
    const ctx = canvas.getContext('2d');
    if (cssHeight && !canvas.style.height) canvas.style.height = cssHeight + 'px';
    function fit() {
      const w = Math.max(1, canvas.clientWidth || canvas.parentElement.clientWidth || 300);
      const h = Math.max(1, canvas.clientHeight || cssHeight || 240);
      const pw = Math.round(w * DPR), ph = Math.round(h * DPR);
      if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; }
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
      return { w: w, h: h };
    }
    return { ctx: ctx, fit: fit };
  }

  function useResize(canvas, draw) {
    if (typeof ResizeObserver === 'undefined') { window.addEventListener('resize', draw); return function () { window.removeEventListener('resize', draw); }; }
    const ro = new ResizeObserver(function () { draw(); });
    ro.observe(canvas);
    if (canvas.parentElement) ro.observe(canvas.parentElement);
    return function () { try { ro.disconnect(); } catch (e) { /* ignore */ } };
  }

  function niceFixed(v) {
    if (Math.abs(v) >= 10) return String(Math.round(v));
    if (Math.abs(v) >= 1) return v.toFixed(1);
    return v.toFixed(2);
  }

  /* ============================================================
   * LineChart —— 多序列折线 + 阶段色带 + 游标 + hover
   * opts:
   *   labels: [string]（与 values 等长，可选）
   *   series: [{ name, color, values:[number], width?, dashed? }]
   *   bands:  [{ from:index, to:index, color:'rgba(...)', label }]
   *   cursor: index | null
   *   yMin/yMax（默认 0/1），yTicks（默认 4），formatY(v)
   *   xTickCount（默认 6），height（canvas 无 CSS 高度时使用，默认 270）
   *   onHover(index|null)
   * ============================================================ */
  function LineChart(canvas, opts) {
    opts = opts || {};
    this.canvas = canvas;
    this.opts = opts;
    this._prep = prepare(canvas, opts.height || 270);
    this._detach = useResize(canvas, this.draw.bind(this));
    this._hover = null;
    this._onMove = function (e) {
      const rect = canvas.getBoundingClientRect();
      const x = (e.touches ? e.touches[0].clientX : e.clientX) - rect.left;
      const idx = this._indexAtX(x);
      if (idx !== this._hover) {
        this._hover = idx;
        this.draw();
        if (typeof opts.onHover === 'function') opts.onHover(idx);
      }
    }.bind(this);
    this._onLeave = function () {
      this._hover = null;
      this.draw();
      if (typeof opts.onHover === 'function') opts.onHover(null);
    }.bind(this);
    canvas.addEventListener('mousemove', this._onMove);
    canvas.addEventListener('mouseleave', this._onLeave);
    this.draw();
  }
  LineChart.prototype._layout = function () {
    const size = this._prep.fit();
    const o = this.opts;
    const padL = 42, padR = 14, padT = 16, padB = 26;
    return {
      w: size.w, h: size.h, padL: padL, padR: padR, padT: padT, padB: padB,
      iw: size.w - padL - padR, ih: size.h - padT - padB,
      n: Math.max(1, (o.labels && o.labels.length) || (o.series[0] && o.series[0].values.length) || 0)
    };
  };
  LineChart.prototype._xAt = function (i, L) {
    if (L.n <= 1) return L.padL + L.iw / 2;
    return L.padL + (i / (L.n - 1)) * L.iw;
  };
  LineChart.prototype._yAt = function (v, L) {
    const o = this.opts;
    const lo = o.yMin === undefined ? 0 : o.yMin, hi = o.yMax === undefined ? 1 : o.yMax;
    const t = (v - lo) / (hi - lo || 1);
    return L.padT + L.ih * (1 - Math.max(0, Math.min(1, t)));
  };
  LineChart.prototype._indexAtX = function (x) {
    const L = this._layout();
    if (x < L.padL - 10 || x > L.padL + L.iw + 10) return null;
    let best = 0, bd = Infinity;
    for (let i = 0; i < L.n; i++) { const d = Math.abs(this._xAt(i, L) - x); if (d < bd) { bd = d; best = i; } }
    return best;
  };
  LineChart.prototype.update = function (opts) {
    this.opts = Object.assign({}, this.opts, opts || {});
    this.draw();
  };
  LineChart.prototype.setCursor = function (i) { this.opts.cursor = i; this.draw(); };
  LineChart.prototype.draw = function () {
    const ctx = this._prep.ctx;
    const o = this.opts;
    const L = this._layout();
    ctx.clearRect(0, 0, L.w, L.h);
    ctx.font = '11px ' + FONT;

    // 阶段色带
    (o.bands || []).forEach(function (b) {
      const x0 = this._xAt(Math.max(0, b.from), L) - (L.n > 1 ? L.iw / (L.n - 1) / 2 : 0);
      const x1 = this._xAt(Math.min(L.n - 1, b.to), L) + (L.n > 1 ? L.iw / (L.n - 1) / 2 : 0);
      ctx.fillStyle = b.color || 'rgba(245,181,68,0.10)';
      ctx.fillRect(x0, L.padT, Math.max(2, x1 - x0), L.ih);
      if (b.label) {
        ctx.save();
        ctx.fillStyle = b.labelColor || 'rgba(107,88,58,0.75)';
        ctx.font = '700 10.5px ' + FONT;
        ctx.textAlign = 'left';
        ctx.fillText(b.label, x0 + 6, L.padT + 13);
        ctx.restore();
      }
    }, this);

    // 网格 + Y 刻度
    const ticks = o.yTicks || 4;
    const lo = o.yMin === undefined ? 0 : o.yMin, hi = o.yMax === undefined ? 1 : o.yMax;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (let t = 0; t <= ticks; t++) {
      const v = lo + (hi - lo) * (t / ticks);
      const y = this._yAt(v, L);
      ctx.strokeStyle = COLORS.grid;
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(L.padL, y); ctx.lineTo(L.padL + L.iw, y); ctx.stroke();
      ctx.fillStyle = COLORS.soft;
      ctx.fillText(o.formatY ? o.formatY(v) : niceFixed(v), L.padL - 7, y);
    }

    // X 刻度（稀疏）
    const labels = o.labels || [];
    if (labels.length) {
      const want = o.xTickCount || 6;
      const step = Math.max(1, Math.ceil(labels.length / want));
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillStyle = COLORS.soft;
      for (let i = 0; i < labels.length; i += step) {
        ctx.fillText(String(labels[i]), this._xAt(i, L), L.padT + L.ih + 7);
      }
      const last = labels.length - 1;
      if (last >= 0 && last % step !== 0) ctx.fillText(String(labels[last]), this._xAt(last, L), L.padT + L.ih + 7);
    }

    // 序列
    (o.series || []).forEach(function (s, si) {
      const vals = s.values || [];
      if (!vals.length) return;
      const color = s.color || PALETTE[si % PALETTE.length];
      if (s.fill) {
        ctx.beginPath();
        vals.forEach(function (v, i) { const x = this._xAt(i, L), y = this._yAt(v, L); if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); }, this);
        ctx.lineTo(this._xAt(vals.length - 1, L), L.padT + L.ih);
        ctx.lineTo(this._xAt(0, L), L.padT + L.ih);
        ctx.closePath();
        ctx.fillStyle = s.fill;
        ctx.fill();
      }
      ctx.beginPath();
      vals.forEach(function (v, i) {
        const x = this._xAt(i, L), y = this._yAt(v, L);
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }, this);
      ctx.strokeStyle = color;
      ctx.lineWidth = s.width || 2.4;
      ctx.lineJoin = 'round';
      if (s.dashed) ctx.setLineDash([5, 4]); else ctx.setLineDash([]);
      ctx.stroke();
      ctx.setLineDash([]);
      if (s.dots) {
        vals.forEach(function (v, i) {
          ctx.beginPath(); ctx.arc(this._xAt(i, L), this._yAt(v, L), 2.6, 0, Math.PI * 2);
          ctx.fillStyle = '#fff'; ctx.fill();
          ctx.strokeStyle = color; ctx.lineWidth = 1.6; ctx.stroke();
        }, this);
      }
    }, this);

    // 游标 / hover
    const ci = this._hover != null ? this._hover : o.cursor;
    if (ci != null && ci >= 0 && ci < L.n) {
      const x = this._xAt(ci, L);
      ctx.strokeStyle = 'rgba(34,48,74,0.35)';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.beginPath(); ctx.moveTo(x, L.padT); ctx.lineTo(x, L.padT + L.ih); ctx.stroke();
      ctx.setLineDash([]);
      (o.series || []).forEach(function (s, si) {
        const v = (s.values || [])[ci];
        if (v == null) return;
        ctx.beginPath(); ctx.arc(x, this._yAt(v, L), 4.4, 0, Math.PI * 2);
        ctx.fillStyle = s.color || PALETTE[si % PALETTE.length]; ctx.fill();
        ctx.lineWidth = 2; ctx.strokeStyle = '#fff'; ctx.stroke();
      }, this);
    }
  };
  LineChart.prototype.destroy = function () {
    const c = this.canvas;
    c.removeEventListener('mousemove', this._onMove);
    c.removeEventListener('mouseleave', this._onLeave);
    this._detach();
  };

  /* ============================================================
   * RadarChart —— 1..3 个档案叠加
   * opts:
   *   axes: [{ key, label, max? }] 或字符串数组（max 默认 100）
   *   datasets: [{ name, color, values:[n...] }]（与 axes 对齐）
   *   max（默认 100），size（默认取容器 min(w,h)）
   * ============================================================ */
  function RadarChart(canvas, opts) {
    opts = opts || {};
    this.canvas = canvas;
    this.opts = opts;
    this._prep = prepare(canvas, opts.height || 320);
    this._detach = useResize(canvas, this.draw.bind(this));
    this.draw();
  }
  RadarChart.prototype.update = function (opts) { this.opts = Object.assign({}, this.opts, opts || {}); this.draw(); };
  RadarChart.prototype.draw = function () {
    const ctx = this._prep.ctx;
    const o = this.opts;
    const size = this._prep.fit();
    const W = size.w, H = size.h;
    ctx.clearRect(0, 0, W, H);
    const axes = (o.axes || []).map(function (a) { return typeof a === 'string' ? { key: a, label: a, max: o.max || 100 } : Object.assign({ max: o.max || 100 }, a); });
    const n = axes.length;
    if (n < 3) {
      ctx.fillStyle = COLORS.soft; ctx.font = '13px ' + FONT; ctx.textAlign = 'center';
      ctx.fillText('雷达图至少需要 3 个维度', W / 2, H / 2);
      return;
    }
    const cx = W / 2, cy = H / 2 + 4;
    const R = Math.max(40, Math.min(W, H) / 2 - 52);

    function pt(i, r) {
      const ang = -Math.PI / 2 + (Math.PI * 2 * i) / n;
      return { x: cx + Math.cos(ang) * r, y: cy + Math.sin(ang) * r, ang: ang };
    }

    // 网格多边形
    const rings = 4;
    for (let ring = 1; ring <= rings; ring++) {
      const r = (R * ring) / rings;
      ctx.beginPath();
      for (let i = 0; i < n; i++) { const p = pt(i, r); if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y); }
      ctx.closePath();
      ctx.fillStyle = ring === rings ? 'rgba(244,236,221,0.35)' : 'transparent';
      ctx.fill();
      ctx.strokeStyle = COLORS.grid; ctx.lineWidth = 1; ctx.stroke();
    }
    // 轴线 + 标签
    ctx.font = '700 12.5px ' + FONT;
    axes.forEach(function (a, i) {
      const p = pt(i, R);
      ctx.strokeStyle = COLORS.grid;
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(p.x, p.y); ctx.stroke();
      const lp = pt(i, R + 24);
      ctx.fillStyle = COLORS.ink;
      ctx.textAlign = Math.abs(lp.x - cx) < 12 ? 'center' : (lp.x > cx ? 'left' : 'right');
      ctx.textBaseline = 'middle';
      ctx.fillText(a.label, lp.x, lp.y);
    });

    // 数据多边形
    (o.datasets || []).slice(0, 3).forEach(function (ds, di) {
      const color = ds.color || PALETTE[di % PALETTE.length];
      const vals = ds.values || [];
      ctx.beginPath();
      for (let i = 0; i < n; i++) {
        const v = Math.max(0, Math.min(axes[i].max, vals[i] || 0));
        const p = pt(i, R * (v / axes[i].max));
        if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
      }
      ctx.closePath();
      ctx.fillStyle = ds.fill || this._hexA(color, 0.16);
      ctx.fill();
      ctx.strokeStyle = color; ctx.lineWidth = 2.6; ctx.lineJoin = 'round'; ctx.stroke();
      for (let i = 0; i < n; i++) {
        const v = Math.max(0, Math.min(axes[i].max, vals[i] || 0));
        const p = pt(i, R * (v / axes[i].max));
        ctx.beginPath(); ctx.arc(p.x, p.y, 3.4, 0, Math.PI * 2);
        ctx.fillStyle = '#fff'; ctx.fill(); ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.stroke();
      }
    }, this);
  };
  RadarChart.prototype._hexA = function (hex, a) {
    const m = /^#([0-9a-f]{6})$/i.exec(hex || '');
    if (!m) return 'rgba(233,106,60,' + a + ')';
    const num = parseInt(m[1], 16);
    return 'rgba(' + ((num >> 16) & 255) + ',' + ((num >> 8) & 255) + ',' + (num & 255) + ',' + a + ')';
  };
  RadarChart.prototype.destroy = function () { this._detach(); };

  /* ============================================================
   * Bars —— 横向条形（Canvas，用于情绪/价值观/差异）
   * opts: items:[{ label, value, max?, color?, display? }], rowH
   * ============================================================ */
  function Bars(canvas, opts) {
    opts = opts || {};
    this.canvas = canvas;
    this.opts = opts;
    const rowH = opts.rowH || 30;
    const h = (opts.items || []).length * rowH + 8;
    this._prep = prepare(canvas, h);
    canvas.style.height = h + 'px';
    this._detach = useResize(canvas, this.draw.bind(this));
    this.draw();
  }
  Bars.prototype.update = function (opts) {
    this.opts = Object.assign({}, this.opts, opts || {});
    const rowH = this.opts.rowH || 30;
    const h = (this.opts.items || []).length * rowH + 8;
    this.canvas.style.height = h + 'px';
    this.draw();
  };
  Bars.prototype.draw = function () {
    const ctx = this._prep.ctx;
    const o = this.opts;
    const size = this._prep.fit();
    ctx.clearRect(0, 0, size.w, size.h);
    const items = o.items || [];
    const rowH = o.rowH || 30;
    const labelW = o.labelWidth || 86, valW = 46;
    const barX = labelW + 8, barW = size.w - barX - valW - 8;
    ctx.font = '700 12.5px ' + FONT;
    items.forEach(function (it, i) {
      const y = i * rowH + 4;
      const max = it.max || o.max || 1;
      const t = Math.max(0, Math.min(1, it.value / max));
      ctx.fillStyle = COLORS.ink;
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      const label = it.glyph ? (it.glyph + ' ' + it.label) : it.label;
      ctx.fillText(label.length > 7 ? label.slice(0, 7) + '…' : label, 0, y + rowH / 2);
      ctx.fillStyle = '#F0E5D0';
      this._roundRect(ctx, barX, y + 7, barW, rowH - 14, (rowH - 14) / 2); ctx.fill();
      if (t > 0.01) {
        const color = it.color || PALETTE[i % PALETTE.length];
        ctx.fillStyle = color;
        this._roundRect(ctx, barX, y + 7, Math.max(rowH - 14, barW * t), rowH - 14, (rowH - 14) / 2); ctx.fill();
      }
      ctx.fillStyle = COLORS.soft;
      ctx.textAlign = 'right';
      ctx.font = '800 11.5px ' + FONT;
      ctx.fillText(it.display || (Math.round(it.value * 100) / 100).toString(), size.w, y + rowH / 2);
      ctx.font = '700 12.5px ' + FONT;
    }, this);
  };
  Bars.prototype._roundRect = function (ctx, x, y, w, h, r) {
    r = Math.min(r, h / 2, w / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  };
  Bars.prototype.destroy = function () { this._detach(); };

  /* ============================================================
   * Sparkline —— 迷你走势线
   * ============================================================ */
  function Sparkline(canvas, opts) {
    opts = opts || {};
    this.canvas = canvas;
    this.opts = opts;
    this._prep = prepare(canvas, opts.height || 44);
    if (opts.width) canvas.style.width = opts.width + 'px';
    this._detach = useResize(canvas, this.draw.bind(this));
    this.draw();
  }
  Sparkline.prototype.update = function (values) { this.opts.values = values; this.draw(); };
  Sparkline.prototype.draw = function () {
    const ctx = this._prep.ctx;
    const o = this.opts;
    const s = this._prep.fit();
    ctx.clearRect(0, 0, s.w, s.h);
    const vals = o.values || [];
    if (vals.length < 2) return;
    let lo = o.yMin, hi = o.yMax;
    if (lo == null || hi == null) {
      lo = Math.min.apply(null, vals); hi = Math.max.apply(null, vals);
      if (hi - lo < 1e-6) { hi += 0.5; lo -= 0.5; }
    }
    const X = function (i) { return 3 + (i / (vals.length - 1)) * (s.w - 6); };
    const Y = function (v) { return 3 + (s.h - 6) * (1 - (v - lo) / (hi - lo)); };
    ctx.beginPath();
    vals.forEach(function (v, i) { if (i === 0) ctx.moveTo(X(i), Y(v)); else ctx.lineTo(X(i), Y(v)); });
    ctx.strokeStyle = o.color || COLORS.warm; ctx.lineWidth = 2; ctx.lineJoin = 'round'; ctx.stroke();
    if (o.fill) {
      ctx.lineTo(X(vals.length - 1), s.h); ctx.lineTo(X(0), s.h); ctx.closePath();
      ctx.fillStyle = o.fill; ctx.fill();
    }
  };
  Sparkline.prototype.destroy = function () { this._detach(); };

  HP.Viz.LineChart = LineChart;
  HP.Viz.RadarChart = RadarChart;
  HP.Viz.Bars = Bars;
  HP.Viz.Sparkline = Sparkline;
  HP.Viz.palette = PALETTE;
  HP.Viz.colors = COLORS;
})();
