/* ============================================================
 * 《人的原理》本地存档（Task 10 / AC-7 / AC-12）
 *
 * 纯 localStorage，键 hp-mind-v1；不发起任何网络请求。
 *  - 6 个手动存档槽 + 1 个自动保存槽
 *  - 防抖写入；localStorage 不可用（隐私模式/配额）时降级为内存档并提示
 *  - 导出/导入 JSON，导入时严格校验 version 与网络数组形状
 * ============================================================ */
(function () {
  'use strict';
  const HP = (window.HP = window.HP || {});

  const KEY = 'hp-mind-v1';
  const VERSION = 1;
  const SLOT_LIMIT = 6;
  const AUTOSAVE_ID = 'auto';

  let memoryDB = null;
  let memoryMode = false;
  let saveTimer = 0;
  let lastSavedAt = 0;

  function defaultDB() {
    return { version: VERSION, createdAt: Date.now(), updatedAt: Date.now(), slots: [], auto: null };
  }

  function storageAvailable() {
    try {
      const ls = window.localStorage;
      const k = '__hp_probe__';
      ls.setItem(k, '1');
      ls.removeItem(k);
      return true;
    } catch (e) {
      return false;
    }
  }

  function notify(msg, type) {
    try { if (HP.UI && HP.UI.toast) HP.UI.toast(msg, type || 'error', 3200); } catch (e) { /* 无 UI 环境静默 */ }
  }

  function emit(name, detail) {
    try { if (HP.bus && HP.bus.emit) HP.bus.emit(name, detail); } catch (e) { /* ignore */ }
  }

  /* ---------------- 校验 ---------------- */
  function validateNetwork(net) {
    if (!net || typeof net !== 'object') return '缺少网络数据';
    const shapes = [
      ['W1', 28, 18], ['W2', 28, 28], ['W3', 18, 28],
      ['b1', 28, 0], ['b2', 28, 0], ['b3', 18, 0]
    ];
    for (let i = 0; i < shapes.length; i++) {
      const name = shapes[i][0], rows = shapes[i][1], cols = shapes[i][2];
      const a = net[name];
      if (!Array.isArray(a) || a.length !== rows) return name + ' 形状不正确';
      if (cols > 0) {
        for (let r = 0; r < rows; r++) {
          if (!Array.isArray(a[r]) || a[r].length !== cols) return name + ' 第 ' + r + ' 行形状不正确';
        }
      } else {
        for (let r = 0; r < rows; r++) if (typeof a[r] !== 'number') return name + ' 不是数字数组';
      }
    }
    if (net.sm !== undefined && !Array.isArray(net.sm)) return 'sm 形状不正确';
    return null;
  }

  function validateSlot(slot) {
    if (!slot || typeof slot !== 'object') return '存档不是对象';
    const err = validateNetwork(slot.network);
    if (err) return err;
    if (slot.history !== undefined && !Array.isArray(slot.history)) return 'history 不是数组';
    if (slot.profile !== undefined && slot.profile !== null && typeof slot.profile !== 'object') return 'profile 不是对象';
    return null;
  }

  function normalizeSlot(slot) {
    const now = Date.now();
    return {
      id: slot.id || ('slot_' + now.toString(36) + '_' + Math.floor(Math.random() * 1e4).toString(36)),
      name: String(slot.name || '未命名的成长档案').slice(0, 40),
      kind: ['script', 'scenario', 'lab', 'auto'].indexOf(slot.kind) >= 0 ? slot.kind : 'lab',
      scriptId: slot.scriptId || null,
      seed: Number.isFinite(slot.seed) ? slot.seed : (slot.network && slot.network.seed) || 0,
      createdAt: slot.createdAt || now,
      updatedAt: slot.updatedAt || now,
      ageStage: slot.ageStage || 'baby',
      ageYears: Number.isFinite(slot.ageYears) ? slot.ageYears : 0,
      trials: Number.isFinite(slot.trials) ? slot.trials : (slot.history ? slot.history.length : 0),
      network: slot.network,
      history: Array.isArray(slot.history) ? slot.history : [],
      profile: slot.profile || null
    };
  }

  /* ---------------- 读写 ---------------- */
  function load() {
    if (memoryMode && memoryDB) return memoryDB;
    let raw = null;
    try { raw = window.localStorage.getItem(KEY); } catch (e) { raw = null; }
    if (!raw) {
      memoryDB = defaultDB();
      return memoryDB;
    }
    let obj;
    try {
      obj = JSON.parse(raw);
    } catch (e) {
      // 损坏 JSON：隔离原件并回到空库，绝不覆盖用户数据
      try {
        window.localStorage.setItem(KEY + '-corrupt-' + Date.now(), raw);
        // 原件已复制到隔离键，移除坏的主鍵，避免每次 load() 重复隔离出多份副本
        window.localStorage.removeItem(KEY);
      } catch (e2) { /* ignore */ }
      notify('存档内容损坏，已隔离原数据并以空档案启动（原内容保留在浏览器存储中）。');
      memoryDB = defaultDB();
      memoryMode = !storageAvailable();
      return memoryDB;
    }
    if (!obj || obj.version !== VERSION || !Array.isArray(obj.slots)) {
      notify('存档版本无法识别，已以空档案启动。');
      memoryDB = defaultDB();
      return memoryDB;
    }
    obj.auto = obj.auto || null;
    memoryDB = obj;
    return obj;
  }

  function persist() {
    const db = memoryDB || load();
    db.updatedAt = Date.now();
    const text = JSON.stringify(db);
    if (!storageAvailable()) {
      memoryMode = true;
      memoryDB = db;
      notify('浏览器本地存储不可用，档案仅保留在本次内存中；可使用"导出 JSON"保存。');
      return false;
    }
    try {
      window.localStorage.setItem(KEY, text);
      memoryMode = false;
      lastSavedAt = Date.now();
      emit('storage:saved', { at: lastSavedAt, slots: db.slots.length });
      return true;
    } catch (e) {
      memoryMode = true;
      memoryDB = db;
      notify('本地存档写入失败（可能存储空间不足），已切换为内存模式；请尽快导出 JSON。');
      return false;
    }
  }

  function scheduleSave(delay) {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(function () { saveTimer = 0; persist(); }, delay === undefined ? 350 : delay);
  }

  /* ---------------- 槽位操作 ---------------- */
  function listSlots() {
    return load().slots.slice().sort(function (a, b) { return b.updatedAt - a.updatedAt; });
  }

  function getSlot(id) {
    const db = load();
    if (id === AUTOSAVE_ID) return db.auto;
    for (let i = 0; i < db.slots.length; i++) if (db.slots[i].id === id) return db.slots[i];
    return null;
  }

  function upsertSlot(slot) {
    const db = load();
    const normalized = normalizeSlot(slot);
    const err = validateSlot(normalized);
    if (err) throw new Error('存档校验失败：' + err);
    const idx = db.slots.findIndex(function (s) { return s.id === normalized.id; });
    if (idx >= 0) {
      normalized.createdAt = db.slots[idx].createdAt;
      db.slots[idx] = normalized;
    } else {
      if (db.slots.length >= SLOT_LIMIT) {
        // 满了就覆盖最旧的手动槽
        let oldest = 0;
        for (let i = 1; i < db.slots.length; i++) if (db.slots[i].updatedAt < db.slots[oldest].updatedAt) oldest = i;
        normalized.id = db.slots[oldest].id;
        normalized.createdAt = db.slots[oldest].createdAt;
        db.slots[oldest] = normalized;
      } else {
        db.slots.push(normalized);
      }
    }
    persist();
    emit('storage:slots', { slots: db.slots.length });
    return normalized;
  }

  function deleteSlot(id) {
    const db = load();
    if (id === AUTOSAVE_ID) {
      db.auto = null;
    } else {
      const before = db.slots.length;
      db.slots = db.slots.filter(function (s) { return s.id !== id; });
      if (db.slots.length === before) return false;
    }
    persist();
    emit('storage:slots', { slots: db.slots.length });
    return true;
  }

  function saveAuto(slot) {
    const db = load();
    const normalized = normalizeSlot(Object.assign({}, slot, { id: AUTOSAVE_ID, kind: 'auto', name: slot.name || '自动保存的成长' }));
    const err = validateSlot(normalized);
    if (err) throw new Error('自动存档校验失败：' + err);
    db.auto = normalized;
    scheduleSave(400);
    emit('storage:auto', { at: normalized.updatedAt });
    return normalized;
  }

  /* 从模拟器快速生成槽位（含网络快照、历史与档案） */
  function slotFromSimulator(sim, meta) {
    meta = meta || {};
    const profile = meta.profile || (HP.Profile ? sim.currentProfile() : null);
    return {
      id: meta.id,
      name: meta.name,
      kind: meta.kind || (sim.script ? 'script' : 'lab'),
      scriptId: meta.scriptId || (sim.script ? sim.script.id : null),
      seed: sim.seed,
      ageStage: sim.ageStage,
      ageYears: sim.ageYears,
      trials: sim.history.length,
      network: sim.net.snapshot(),
      history: sim.history,
      profile: profile
    };
  }

  /* ---------------- 导出 / 导入 ---------------- */
  function exportJSON(target) {
    if (target && target.network) {
      // 单个槽位
      return JSON.stringify({ version: VERSION, type: 'hp-mind-slot', slot: target }, null, 2);
    }
    const db = target && target.slots ? target : load();
    return JSON.stringify({ version: VERSION, type: 'hp-mind-backup', exportedAt: Date.now(), db: db }, null, 2);
  }

  function downloadSlot(slot, filename) {
    const text = exportJSON(slot);
    const name = filename || ('人的原理-档案-' + (slot.name || 'slot') + '-' + new Date().toISOString().slice(0, 10) + '.json');
    if (HP.UI && HP.UI.downloadText) HP.UI.downloadText(name, text, 'application/json');
    return name;
  }

  function importJSON(text) {
    let obj;
    try {
      obj = JSON.parse(String(text));
    } catch (e) {
      return { ok: false, error: '文件不是合法的 JSON' };
    }
    if (!obj || typeof obj !== 'object') return { ok: false, error: '文件内容为空或格式不对' };

    // 兼容三种形态：完整备份 {db:{...}}、单槽包装 {slot:{...}}、裸槽位
    let slot = null, db = null;
    if (obj.version === VERSION && obj.type === 'hp-mind-backup' && obj.db) {
      db = obj.db;
      if (!Array.isArray(db.slots)) return { ok: false, error: '备份中缺少 slots 数组' };
      for (let i = 0; i < db.slots.length; i++) {
        const err = validateSlot(db.slots[i]);
        if (err) return { ok: false, error: '第 ' + (i + 1) + ' 个槽位无效：' + err };
      }
      db.version = VERSION;
      memoryDB = db;
      persist();
      emit('storage:import', { kind: 'backup', slots: db.slots.length });
      return { ok: true, kind: 'backup', db: db, slots: db.slots.length };
    }
    if (obj.version === VERSION && obj.type === 'hp-mind-slot' && obj.slot) {
      slot = obj.slot;
    } else if (obj.network) {
      slot = obj;
    } else if (obj.version === VERSION && Array.isArray(obj.slots)) {
      db = obj;
      for (let i = 0; i < db.slots.length; i++) {
        const err = validateSlot(db.slots[i]);
        if (err) return { ok: false, error: '第 ' + (i + 1) + ' 个槽位无效：' + err };
      }
      memoryDB = db;
      persist();
      return { ok: true, kind: 'backup', db: db, slots: db.slots.length };
    } else {
      return { ok: false, error: '无法识别的档案格式（需要 hp-mind-v1 导出的 JSON）' };
    }

    const err = validateSlot(slot);
    if (err) return { ok: false, error: err };
    const saved = upsertSlot(normalizeSlot(slot));
    emit('storage:import', { kind: 'slot', id: saved.id });
    return { ok: true, kind: 'slot', slot: saved };
  }

  function resetAll() {
    memoryDB = defaultDB();
    memoryMode = false;
    try { window.localStorage.removeItem(KEY); } catch (e) { /* ignore */ }
    emit('storage:reset', {});
    return true;
  }

  HP.Storage = {
    KEY: KEY,
    VERSION: VERSION,
    SLOT_LIMIT: SLOT_LIMIT,
    AUTOSAVE_ID: AUTOSAVE_ID,
    load: load,
    persist: persist,
    scheduleSave: scheduleSave,
    listSlots: listSlots,
    getSlot: getSlot,
    upsertSlot: upsertSlot,
    deleteSlot: deleteSlot,
    saveAuto: saveAuto,
    slotFromSimulator: slotFromSimulator,
    exportJSON: exportJSON,
    downloadSlot: downloadSlot,
    importJSON: importJSON,
    resetAll: resetAll,
    validateNetwork: validateNetwork,
    validateSlot: validateSlot,
    isMemoryMode: function () { return memoryMode; },
    lastSavedAt: function () { return lastSavedAt; }
  };
})();
