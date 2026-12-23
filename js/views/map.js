/* ============================================================
 * views/map.js —— 知识地图 + 人脑×大模型对照（Task 11/12，AC-8/9）
 * HP.Views.map：67 节点 / 125 边 Canvas 星图、搜索、四域过滤、
 *   三条学习路径播放、节点详情与模拟器深链。
 * HP.Views.humanLlm：13 行对照桌 + 5 张延伸卡 + 边界声明。
 * 经典脚本。
 * ============================================================ */
(function () {
  'use strict';
  var HP = window.HP = window.HP || {};
  HP.Views = HP.Views || {};
  var UI = HP.UI;
  var el = UI.el;

  var DOMAIN_META = {
    body: { label: '身体与脑', cls: 'domain-body', color: '#E96A3C' },
    mind: { label: '心智与学习', cls: 'domain-mind', color: '#2F9E6E' },
    ai: { label: '人工智能', cls: 'domain-ai', color: '#8B6FE8' },
    bridge: { label: '桥接对照', cls: 'domain-bridge', color: '#E0A52E' }
  };
  var FILTERS = [['all', '全部'], ['body', '身体'], ['mind', '心智'], ['ai', 'AI'], ['bridge', '桥接']];

  /* 把 knowledge-data 的 simulator 描述转成真实 hash */
  function simLink(node) {
    var s = node && node.simulator;
    if (!s) return null;
    var N = HP.Data.neuro;
    if (s.type === 'neuron') {
      var t = String(s.target);
      if (N.OUTPUT_IDS.indexOf(t) >= 0) {
        var o = N.outputs[N.outputIndex[t]];
        return { hash: '#/lab?focus=neuron:out_' + t, label: '在实验室观察「' + o.name + '」输出神经元 →' };
      }
      if (N.INPUT_IDS.indexOf(t) >= 0) {
        var ii = N.inputs[N.inputIndex[t]];
        return { hash: '#/lab?focus=neuron:in_' + t, label: '在实验室观察「' + ii.name + '」输入神经元 →' };
      }
      return { hash: '#/lab', label: '去心智实验室查看 →' };
    }
    if (s.type === 'stimulus') {
      var st = HP.Data.neuro.stimulusById[s.target];
      return { hash: '#/lab?focus=stimulus:' + encodeURIComponent(s.target), label: '在实验室预选刺激「' + (st ? st.name : s.target) + '」 →' };
    }
    if (s.type === 'script') {
      return { hash: '#/growth?tab=scripts&play=' + encodeURIComponent(s.target), label: '播放对应成长剧本 →' };
    }
    if (s.type === 'experiment') {
      return { hash: '#/experiments/' + encodeURIComponent(s.target), label: '打开对应经典实验课 →' };
    }
    if (s.type === 'view') {
      var map2 = {
        lab: '#/lab', growth: '#/growth?tab=scenarios', compare: '#/compare',
        about: '#/about', home: '#/home', map: '#/map',
        'human-llm': '#/human-llm', experiments: '#/experiments'
      };
      return { hash: map2[s.target] || '#/home', label: '前往对应页面 →' };
    }
    return null;
  }

  function deepHash(deep) {
    if (!deep) return '#/home';
    var v = deep.view, t = deep.target || '';
    if (v === 'experiments') return '#/experiments/' + encodeURIComponent(t || 'pavlov');
    if (v === 'growth') return HP.Data.learn.scriptOrder.indexOf(t) >= 0 ? '#/growth?tab=scripts&play=' + encodeURIComponent(t) : '#/growth?tab=scripts';
    if (v === 'map') return '#/map/node/' + encodeURIComponent(t);
    if (v === 'compare') return '#/compare';
    if (v === 'human-llm') return '#/human-llm';
    if (v === 'about') return '#/about';
    if (v === 'lab') return '#/lab';
    if (v === 'home') return '#/home';
    return '#/' + v;
  }

  /* ============================================================
   * 知识地图视图
   * ============================================================ */
  var MapView = {
    mount: function (section, ctx) {
      var self = this;
      this.ctx = ctx || { params: {}, query: {} };
      this.alive = true;
      this.kv = null;
      this.pathCtl = null;
      this.pathIndex = -1;

      var layout = el('div', { class: 'map-layout' });

      /* ---------- 左：画布卡 ---------- */
      var card = el('div', { class: 'map-canvas-card' });

      // 工具栏
      this.searchInput = el('input', {
        class: 'map-search', type: 'search', placeholder: '搜索 67 个知识节点：如 杏仁核 / 泛化 / RLHF',
        'aria-label': '搜索知识节点', autocomplete: 'off'
      });
      this.searchResult = el('div', {
        class: 'card',
        style: { position: 'absolute', top: '52px', left: '12px', maxWidth: '320px', width: 'min(80%,320px)', maxHeight: '280px', overflowY: 'auto', zIndex: 6, padding: '6px', display: 'none', boxShadow: 'var(--shadow-pop)' }
      });
      this.searchInput.addEventListener('input', function () { self.handleSearchInput(); });
      this.searchInput.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') {
          var first = self.searchResult.querySelector('[data-node-id]');
          if (first) self.openNode(first.getAttribute('data-node-id'));
        } else if (e.key === 'Escape') {
          self.searchResult.style.display = 'none';
        }
      });
      document.addEventListener('pointerdown', this._outsideSearch = function (e) {
        if (!card.contains(e.target)) self.searchResult.style.display = 'none';
      });

      var chips = el('div', { class: 'map-filter-chips', role: 'group', 'aria-label': '按知识域过滤' });
      this.filterBtns = {};
      var initialDomain = (this.ctx.query && this.ctx.query.domain) || 'all';
      FILTERS.forEach(function (f) {
        var b = el('button', {
          type: 'button', class: 'filter-chip' + (initialDomain === f[0] ? ' is-active' : ''),
          'aria-pressed': initialDomain === f[0] ? 'true' : 'false',
          onClick: function () { self.setFilter(f[0]); }
        }, f[1]);
        self.filterBtns[f[0]] = b;
        chips.appendChild(b);
      });

      card.appendChild(el('div', { class: 'map-toolbar' }, [this.searchInput, chips]));
      card.appendChild(this.searchResult);

      // 路径播放条
      this.pathTitleEl = el('div', { class: 'path-step-title' }, '');
      this.pathSayEl = el('div', { class: 'path-step-say' }, '');
      this.pathCounterEl = el('span', { class: 'tiny tnum', style: { color: 'rgba(255,241,220,.7)' } }, '');
      var pathPrev = el('button', { class: 'tool-btn', type: 'button', 'aria-label': '上一步', onClick: function () { if (self.pathCtl) self.pathCtl.prev(); } }, '‹');
      var pathNext = el('button', { class: 'tool-btn', type: 'button', 'aria-label': '下一步', onClick: function () { if (self.pathCtl) self.pathCtl.next(); } }, '›');
      var pathExit = el('button', { class: 'tool-btn', type: 'button', 'aria-label': '退出路径', onClick: function () { self.exitPath(); } }, '✕');
      this.pathBar = el('div', { class: 'path-bar', 'aria-live': 'polite' }, [
        el('span', { style: { fontSize: '18px' } }, '🧭'),
        el('div', { class: 'path-step' }, [this.pathTitleEl, this.pathSayEl]),
        this.pathCounterEl, pathPrev, pathNext, pathExit
      ]);
      card.appendChild(this.pathBar);

      // Canvas 宿主
      this.canvasHost = el('div', { style: { position: 'absolute', inset: '0' } });
      card.appendChild(this.canvasHost);

      // 缩放
      card.appendChild(el('div', { class: 'map-zoom' }, [
        el('button', { class: 'tool-btn', type: 'button', 'aria-label': '放大', onClick: function () { self.kv && self.kv.zoomBy(1.2); } }, '＋'),
        el('button', { class: 'tool-btn', type: 'button', 'aria-label': '缩小', onClick: function () { self.kv && self.kv.zoomBy(1 / 1.2); } }, '－'),
        el('button', { class: 'tool-btn', type: 'button', 'aria-label': '复位视图', onClick: function () { self.kv && self.kv.resetView(); } }, '⤢')
      ]));

      // 图例
      card.appendChild(el('div', { class: 'map-legend' },
        Object.keys(DOMAIN_META).map(function (k) {
          return el('span', { class: 'legend-key' }, [
            el('span', { style: { width: '9px', height: '9px', borderRadius: '50%', background: DOMAIN_META[k].color, display: 'inline-block' } }),
            DOMAIN_META[k].label
          ]);
        }).concat([el('span', { class: 'tiny' }, '滚轮缩放 · 拖拽平移 · 点节点看详情')])
      ));

      /* ---------- 右：侧栏 ---------- */
      this.side = el('div', { class: 'map-side' });
      this.renderLauncher();

      layout.appendChild(card);
      layout.appendChild(this.side);
      section.appendChild(layout);

      // 初始化图谱（DOM 已挂载，尺寸确定）
      this.kv = new HP.KnowledgeView(this.canvasHost, {
        onSelect: function (node) {
          if (node) self.renderDetail(node);
          else self.renderLauncher();
        }
      });
      this.kv.setFilter(initialDomain);

      // 深链：#/map/node/:id
      var nodeId = this.ctx.params && this.ctx.params.id;
      if (nodeId) this.openNode(nodeId, true);
    },

    unmount: function () {
      this.alive = false;
      if (this._outsideSearch) document.removeEventListener('pointerdown', this._outsideSearch);
      if (this.pathCtl) { try { this.pathCtl.stop && this.pathCtl.stop(); } catch (e) {} this.pathCtl = null; }
      if (this.kv) { try { this.kv.destroy(); } catch (e) {} this.kv = null; }
    },

    /* ---------------- 侧栏：路径启动器 ---------------- */
    renderLauncher: function () {
      var self = this;
      UI.clear(this.side);
      var box = el('div', { class: 'card path-launcher' }, [
        el('div', { class: 'panel-title', style: { marginBottom: '4px' } }, '🧭 三条引导路径'),
        el('div', { class: 'tiny muted', style: { lineHeight: 1.7, marginBottom: '6px' } }, '由浅入深走完一张知识网络，每一步都会在左侧星图中聚焦对应节点。')
      ]);
      HP.Data.knowledge.paths.forEach(function (p, idx) {
        box.appendChild(el('button', {
          type: 'button', class: 'path-option',
          onClick: function () { self.startPath(idx); }
        }, [
          el('div', { class: 'po-title' }, (idx + 1) + '. ' + p.title),
          el('div', { class: 'po-sub' }, p.blurb)
        ]));
      });
      this.side.appendChild(box);

      this.side.appendChild(el('div', { class: 'card panel-pad' }, [
        el('div', { style: { fontWeight: 900, marginBottom: '8px' } }, '地图里有什么？'),
        el('div', { class: 'small muted', style: { lineHeight: 1.9 } },
          '67 个节点横跨脑与身体、心智与学习、人工智能、以及两者的桥接对照；125 条边是真实的语义关系（组成、导致、类比、对照……）。节点详情中的按钮可直接跳进实验室、实验课或成长剧本验证同一原理。')
      ]));
    },

    /* ---------------- 节点详情 ---------------- */
    openNode: function (id, fromDeepLink) {
      var node = this.kv ? this.kv.nodeById(id) : null;
      if (!node) {
        this.renderUnknown(id);
        return;
      }
      if (this.kv) this.kv.focusNode(id);
      this.renderDetail(node);
      if (this.searchResult) this.searchResult.style.display = 'none';
    },

    renderUnknown: function (id) {
      UI.clear(this.side);
      this.side.appendChild(el('div', { class: 'card node-detail' }, [
        el('div', { class: 'node-domain-tag domain-bridge' }, '未找到节点'),
        el('h2', null, '地图上没有「' + id + '」'),
        el('p', { class: 'small muted', style: { lineHeight: 1.9 } }, '它可能是旧链接或拼写不同。可以从三条引导路径开始，或用左上角搜索中文别名（例如“杏仁核”“反向传播”）。'),
        el('div', { class: 'node-links' }, [
          el('a', { class: 'btn btn-primary btn-sm', href: '#/map' }, '回到完整地图'),
          el('a', { class: 'btn btn-soft btn-sm', href: '#/map/node/neuron_bio' }, '从「生物神经元」开始')
        ])
      ]));
    },

    renderDetail: function (node) {
      var self = this;
      UI.clear(this.side);
      var meta = DOMAIN_META[node.domain] || DOMAIN_META.bridge;
      var card = el('div', { class: 'card node-detail' });

      card.appendChild(el('span', { class: 'node-domain-tag ' + meta.cls },
        meta.label + (node.group ? ' · ' + node.group : '')));

      card.appendChild(el('h2', null, [
        el('span', { class: 'node-glyph-lg', style: { background: meta.color } }, node.glyph || node.label.slice(0, 1)),
        el('span', null, node.label)
      ]));
      if (node.aliases && node.aliases.length) {
        card.appendChild(el('div', { class: 'tiny muted', style: { marginTop: '6px' } }, '又称：' + node.aliases.slice(0, 5).join('、')));
      }
      card.appendChild(el('div', { class: 'node-kid' }, '🧒 ' + node.kid));

      card.appendChild(el('div', { class: 'node-section' }, [
        el('h4', null, '一句话概览'),
        el('p', null, node.summary)
      ]));

      (node.detail || []).forEach(function (para, i) {
        card.appendChild(el('div', { class: 'node-section' }, [
          el('h4', null, '深入了解 ' + (i + 1)),
          el('p', null, para)
        ]));
      });

      if (node.brain) {
        card.appendChild(el('div', { class: 'node-section pro-only' }, [
          el('h4', { style: { color: '#E96A3C' } }, '脑科学视角'),
          el('p', null, node.brain)
        ]));
      }
      if (node.ai) {
        card.appendChild(el('div', { class: 'node-section pro-only' }, [
          el('h4', { style: { color: '#8B6FE8' } }, '人工智能对照'),
          el('p', null, node.ai)
        ]));
      }

      // 邻居链接（由 125 条边实时推导）
      var neighborIds = Object.keys((this.kv && this.kv.adj[node.id]) || {});
      if (neighborIds.length) {
        var links = el('div', { class: 'node-links' });
        neighborIds.slice(0, 10).forEach(function (nid) {
          var nb = self.kv.nodeById(nid);
          if (!nb) return;
          links.appendChild(el('a', { class: 'chip chip-outline', href: '#/map/node/' + encodeURIComponent(nid), title: self.kv.adj[node.id][nid] || '相关节点' },
            nb.glyph + ' ' + nb.label));
        });
        card.appendChild(el('div', { class: 'node-section' }, [
          el('h4', null, '相连节点（' + neighborIds.length + '）'),
          links
        ]));
      }

      var link = simLink(node);
      if (link) {
        card.appendChild(el('a', {
          class: 'btn btn-primary btn-block mt16',
          href: link.hash,
          onClick: function () { /* 保留默认 hash 跳转 */ }
        }, link.label));
      }
      this.side.appendChild(card);
    },

    /* ---------------- 搜索 / 过滤 ---------------- */
    handleSearchInput: function () {
      if (!this.kv) return;
      var q = this.searchInput.value;
      var matches = this.kv.search(q);
      var box = this.searchResult;
      UI.clear(box);
      if (!q.trim()) { box.style.display = 'none'; return; }
      box.style.display = 'block';
      if (!matches.length) {
        box.appendChild(el('div', { class: 'tiny muted', style: { padding: '10px' } }, '没有匹配节点，试试“神经”“条件”“记忆”'));
        return;
      }
      matches.slice(0, 7).forEach(function (n) {
        var m = DOMAIN_META[n.domain] || DOMAIN_META.bridge;
        box.appendChild(el('button', {
          type: 'button', 'data-node-id': n.id,
          style: { display: 'flex', width: '100%', gap: '9px', alignItems: 'center', padding: '8px 10px', borderRadius: '10px', border: '0', background: 'transparent', cursor: 'pointer', textAlign: 'left' },
          onMouseEnter: function (e) { e.currentTarget.style.background = '#F6EFE2'; },
          onMouseLeave: function (e) { e.currentTarget.style.background = 'transparent'; }
        }, [
          el('span', { style: { width: '26px', height: '26px', borderRadius: '9px', background: m.color, color: '#fff', display: 'grid', placeItems: 'center', fontWeight: 900, fontSize: '13px', flexShrink: 0 } }, n.glyph || n.label.slice(0, 1)),
          el('span', { style: { minWidth: 0 } }, [
            el('span', { style: { display: 'block', fontWeight: 800, fontSize: '13px' } }, n.label),
            el('span', { class: 'tiny muted', style: { display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '240px' } }, n.summary)
          ])
        ]));
      });
    },

    setFilter: function (domain) {
      if (this.kv) this.kv.setFilter(domain);
      Object.keys(this.filterBtns).forEach(function (k) {
        var on = k === domain;
        this.filterBtns[k].classList.toggle('is-active', on);
        this.filterBtns[k].setAttribute('aria-pressed', on ? 'true' : 'false');
      }, this);
    },

    /* ---------------- 路径播放 ---------------- */
    startPath: function (idx) {
      var self = this;
      var path = HP.Data.knowledge.paths[idx];
      if (!path || !this.kv) return;
      this.pathBar.classList.add('is-active');
      this.pathCtl = this.kv.playPath(path, {
        onStep: function (step, i, total) {
          self.pathIndex = i;
          self.pathTitleEl.textContent = (i + 1) + '/' + total + ' · ' + (self.kv.nodeById(step.node) || {}).label;
          self.pathSayEl.textContent = step.say;
          self.pathCounterEl.textContent = '';
          self.renderPathSide(path, i);
        },
        onDone: function () {
          self.pathCounterEl.textContent = '完成 ✓';
        }
      });
    },

    renderPathSide: function (path, idx) {
      // 侧栏显示路径步骤列表，当前步高亮，可点击跳转
      var self = this;
      UI.clear(this.side);
      var box = el('div', { class: 'card panel-pad' }, [
        el('div', { class: 'panel-title' }, '🧭 ' + path.title),
        el('div', { class: 'tiny muted mb8', style: { lineHeight: 1.7 } }, path.blurb)
      ]);
      path.steps.forEach(function (s, i) {
        var n = self.kv.nodeById(s.node);
        var current = i === idx;
        box.appendChild(el('button', {
          type: 'button',
          style: { display: 'block', width: '100%', textAlign: 'left', padding: '10px 12px', borderRadius: '12px', margin: '6px 0', border: current ? '1.5px solid #E96A3C' : '1px solid var(--line)', background: current ? '#FFF3E8' : '#FFFEFA', cursor: 'pointer' },
          onClick: function () {
            // 通过路径控制器无法直接跳步，改为聚焦节点并显示详情
            self.openNode(s.node);
          }
        }, [
          el('div', { style: { fontWeight: 800, fontSize: '13px', color: current ? '#C2541F' : 'var(--ink)' } },
            (i + 1) + '. ' + (n ? n.label : s.node)),
          el('div', { class: 'tiny muted', style: { marginTop: '3px', lineHeight: 1.7 } }, s.say)
        ]));
      });
      this.side.appendChild(box);
    },

    exitPath: function () {
      if (this.kv) this.kv.stopPath();
      this.pathCtl = null;
      this.pathIndex = -1;
      this.pathBar.classList.remove('is-active');
      this.renderLauncher();
    }
  };

  HP.Views.map = MapView;

  /* ============================================================
   * 人脑 × 大模型对照页
   * ============================================================ */
  var HumanLlmView = {
    mount: function (section, ctx) {
      this.ctx = ctx || {};
      var D = HP.Data.knowledge;
      var frag = document.createDocumentFragment();

      frag.appendChild(el('div', { class: 'llm-hero card panel-pad', style: { marginBottom: '18px' } }, [
        el('div', { class: 'hero-badge', style: { marginBottom: '10px', background: 'rgba(139,111,232,.14)', color: '#6B4FD0' } }, '人脑 × 大模型 × 本模拟器'),
        el('h1', { class: 'page-title', style: { margin: '0 0 10px', fontSize: 'clamp(24px,3vw,34px)' } }, '像，但不是同一个东西'),
        el('p', { class: 'page-sub', style: { margin: 0, maxWidth: '820px' } },
          '92 个神经元的小网络不是大脑，也不是大模型；它是一块可以动手拨动的“原理样板”。下面从 13 个维度对照三者，帮助你把共享的学习原理与根本差异分清楚。')
      ]));

      frag.appendChild(el('div', { class: 'boundary-banner', style: { marginBottom: '18px' } }, [
        el('span', { class: 'bb-glyph', 'aria-hidden': 'true' }, '⚠️'),
        el('div', null, [
          el('strong', null, '三条边界：'),
          '① 大模型没有身体、真实情绪与意识，它流畅的“情绪”表达是对人类语言的统计模拟；',
          '② 本站的 18 路输出只是激活仪表与科普标签，不代表网络真的快乐或害怕；',
          '③ 这是透明的简化科普模型，不是神经科学仿真、心理测量或医学诊断工具。'
        ])
      ]));

      // 对照表
      var tableCard = el('div', { class: 'card panel-pad', style: { marginBottom: '20px' } });
      tableCard.appendChild(el('div', { class: 'panel-title', style: { marginBottom: '12px' } }, '十三个维度逐项对照'));
      var wrap = el('div', { class: 'table-wrap' });
      var table = el('table', { class: 'data-table compare-table' });
      table.appendChild(el('thead', null, el('tr', null, [
        el('th', { class: 'dim-cell' }, '维度'),
        el('th', { class: 'brain-cell' }, '🧠 人脑'),
        el('th', { class: 'llm-cell' }, '🤖 大模型'),
        el('th', { class: 'sim-cell' }, '🧪 本模拟器')
      ])));
      var tbody = el('tbody');
      D.compareRows.forEach(function (r) {
        tbody.appendChild(el('tr', null, [
          el('td', { class: 'dim-cell' }, r.dim),
          el('td', { class: 'brain-cell small' }, r.brain),
          el('td', { class: 'llm-cell small' }, r.llm),
          el('td', { class: 'sim-cell small' }, r.sim)
        ]));
      });
      table.appendChild(tbody);
      wrap.appendChild(table);
      tableCard.appendChild(wrap);
      frag.appendChild(tableCard);

      // 延伸卡
      frag.appendChild(el('h2', { style: { fontSize: '20px', fontWeight: 900, margin: '6px 0 4px' } }, '从这里继续动手'));
      frag.appendChild(el('p', { class: 'small muted', style: { margin: '0 0 6px' } }, '五张卡片把对照原理接回可交互的实验、剧本与知识节点。'));
      var grid = el('div', { class: 'link-card-grid' });
      D.linkCards.forEach(function (c) {
        grid.appendChild(el('article', {
          class: 'link-card', role: 'link', tabindex: '0',
          'aria-label': c.title,
          onClick: function () { HP.Router.go(deepHash(c.deep)); },
          onKeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); HP.Router.go(deepHash(c.deep)); } }
        }, [
          el('div', { class: 'lc-title' }, c.title),
          el('div', { class: 'lc-text' }, c.text),
          el('span', { class: 'btn btn-primary btn-sm' }, (c.cta || '前往') + ' →')
        ]));
      });
      frag.appendChild(grid);

      frag.appendChild(el('div', { class: 'row row-tight mt24', style: { gap: '10px', flexWrap: 'wrap' } }, [
        el('a', { class: 'btn btn-soft', href: '#/map' }, '← 回到知识地图'),
        el('a', { class: 'btn btn-primary', href: '#/lab' }, '去实验室拨动网络')
      ]));

      section.appendChild(frag);
    },
    unmount: function () { /* 无持久资源 */ }
  };

  HP.Views.humanLlm = HumanLlmView;
})();
