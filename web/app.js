/*
 * IPTV — общая веб-основа для телевизоров Samsung (Tizen) и LG (webOS).
 * Монохромный ТВ-интерфейс: плеер — корневой экран, всё остальное — слои поверх него (гид,
 * поиск, настройки), «Назад» всегда снимает ровно один слой.
 * Код на ES5: он должен запускаться и на телевизорах 2016–2017 годов. Возможности, которых там нет
 * (например, потоковая распаковка телепрограммы), проверяются перед использованием.
 */
(function () {
  'use strict';

  var VERSION = '1.0.0';
  // Какая оболочка нужна этой версии (см. SHELL в boot.js). Увеличивается, когда коду понадобилось то,
  // что лежит в пакете и само не обновляется: тогда приложение попросит поставить пакет заново.
  var NEEDS_SHELL = 1;
  var REPO = 'volnalabs/IPTV';
  // Страница отправки ссылок с телефона и релей обмена (можно заменить на свой Cloudflare Worker в одну строку)
  var PAIR_PAGE_URL = 'https://volnalabs.github.io/IPTV/pair/';
  var PAIR_RELAY_URL = 'https://ntfy.sh';
  // Параметры кэша и кооперативного парсера EPG (архитектура Lampa: микро-чанки 4 КБ + поканальный IDB)
  var EPG_TTL = 24 * 3600000;       // кэш свежий 24 часа — при старте ТВ сеть не трогаем
  var EPG_STALE_MAX = 7 * 86400000; // кэш до 7 дней показывается сразу и обновляется по ETag/304 в фоне
  var EPG_BOOT_DELAY = 22000;       // отложенный старт фоновой загрузки EPG после включения ТВ (20–25 с)
  var EPG_GZ_STEP = 4096;           // микро-порция сжатого .gz в Gunzip: 4 КБ на тик (как в Lampa)
  var EPG_PLAIN_STEP = 8192;        // микро-порция несжатого XML на тик
  var EPG_SLICE_MS = 2.5;           // бюджет разбора XML на тик <= 2.5 мс
  var EPG_TICK_GAP_MS = 40;         // пауза между тиками разбора 40 мс (35–50 мс)
  var EPG_INPUT_PAUSE_MS = 2800;    // любое нажатие пульта ставит загрузку/разбор/запись EPG на паузу на 2,8 с
  var EPG_LS_MAX_BYTES = 150000;    // никогда не пишем крупный EPG (> 150 КБ) в синхронный localStorage
  var BUF_OVERLAY_DELAY = 1300;     // debounce показа оверлея буферизации (1,3 с — короткие догрузки не мигают)
  var lastInputAt = 0;
  function markUserInput() { lastInputAt = Date.now(); }
  function nowMs() { return (window.performance && typeof window.performance.now === 'function') ? window.performance.now() : Date.now(); }

  var KEY = { LEFT: 37, UP: 38, RIGHT: 39, DOWN: 40, ENTER: 13, BACK: 10009, BACK_LG: 461, ESC: 27, DEL: 46,
    CH_UP: 427, CH_DOWN: 428, PAGE_UP: 33, PAGE_DOWN: 34, IME_DONE: 65376, IME_CANCEL: 65385, BKSP: 8,
    RED: 403, GREEN: 404, YELLOW: 405, BLUE: 406, INFO: 457, GUIDE: 458, CH_LIST: 10073, PRE_CH: 10190,
    PLAY: 415, PAUSE: 19, PLAY_PAUSE: 10252, STOP: 413, REW: 412, FF: 417, MENU: 93,
    VOL_UP: 447, VOL_DOWN: 448, MUTE: 449, EXIT: 10182, AUDIO: 10200, SUBTITLE: 10221, ASPECT: 10140, TOOLS: 10135 };
  var TIZEN = !!window.tizen;
  var WEBOS = !!(window.PalmSystem || window.webOS);
  var PLATFORM = TIZEN ? 'samsung' : WEBOS ? 'lg' : 'tv';
  var PLATFORM_NAME = { samsung: 'Samsung', lg: 'LG', tv: 'ТВ' }[PLATFORM];
  var DAY = 86400000, MIN = 60000;
  // Телевизоры 2016–2019 годов (Tizen 2.4–4.0, webOS 3–4): без анимаций и тяжёлых градиентов
  var UA = navigator.userAgent;
  var LITE = /Tizen [123]\.|Tizen 4\.0/.test(UA) || /Web0S|webOS/i.test(UA) && /Chrom(e|ium)\/(3\d|4\d)\./.test(UA);
  if (LITE) document.body.className += ' lite';
  var ICON = {
    search: 'M4.5 11a6.5 6.5 0 1 0 13 0a6.5 6.5 0 1 0-13 0M16 16l4.5 4.5',
    gear: 'M9.87 5.02 L10.50 2.52 L13.50 2.52 L14.13 5.02 L15.43 5.55 L17.64 4.23 L19.77 6.36 L18.45 8.57 L18.98 9.87 L21.48 10.50 L21.48 13.50 L18.98 14.13 L18.45 15.43 L19.77 17.64 L17.64 19.77 L15.43 18.45 L14.13 18.98 L13.50 21.48 L10.50 21.48 L9.87 18.98 L8.57 18.45 L6.36 19.77 L4.23 17.64 L5.55 15.43 L5.02 14.13 L2.52 13.50 L2.52 10.50 L5.02 9.87 L5.55 8.57 L4.23 6.36 L6.36 4.23 L8.57 5.55z M9 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0',
    settings: 'M4 7h5.5M14.5 7H20M9.5 7a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0M4 17h3.5M12.5 17H20M7.5 17a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0',
    star: 'M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1.05 5.9L12 16.9l-5.25 2.8 1.05-5.9-4.3-4.1 5.9-.8z',
    tv: 'M5 5h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM8.5 20.5h7',
    history: 'M5.2 8.8A7.5 7.5 0 1 1 4.5 12M4.6 4.9v4h4M12 8.5V12l2.5 1.5',
    play: 'M8.5 6L18 12l-9.5 6z',
    plug: 'M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4',
    plus: 'M12 5v14M5 12h14',
    list: 'M8 7h12M8 12h12M8 17h12M4 7h.01M4 12h.01M4 17h.01',
    'chevron-up': 'M6 14.5l6-6 6 6',
    'chevron-down': 'M6 9.5l6 6 6-6',
    guide: 'M4 5h16v14H4zM4 10h16M9.5 10v9',
    refresh: 'M19.5 12A7.5 7.5 0 1 1 17.3 6.7M19.4 4.6v4h-4',
    phone: 'M8.5 3h7A1.5 1.5 0 0 1 17 4.5v15a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 7 19.5v-15A1.5 1.5 0 0 1 8.5 3zM11 18h2',
    volume: 'M4 10h3l4.5-3.5v11L7 14H4zM15.5 9.5a3.5 3.5 0 0 1 0 5M17.5 7a7 7 0 0 1 0 10',
    'star-filled': 'M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1.05 5.9L12 16.9l-5.25 2.8 1.05-5.9-4.3-4.1 5.9-.8z',
    'play-filled': 'M8.5 6L18 12l-9.5 6z',
    playing: 'M6 19v-7M12 19V5M18 19V9',
    pause: 'M9 6v12M15 6v12',
    rewind: 'M11 7l-5 5 5 5M18 7l-5 5 5 5',
    forward: 'M13 7l5 5-5 5M6 7l5 5-5 5',
    'skip-prev': 'M6 6v12M18 6l-8.5 6 8.5 6z',
    'skip-next': 'M18 6v12M6 6l8.5 6-8.5 6z',
    'chevron-left': 'M14.5 6l-6 6 6 6',
    'chevron-right': 'M9.5 6l6 6-6 6',
    close: 'M6 6l12 12M18 6L6 18',
    check: 'M5 12.5l4.5 4.5L19 7.5',
    more: 'M6 12h.01M12 12h.01M18 12h.01',
    previous: 'M9 6.5L5 10.5l4 4M5 10.5h9.5a4.5 4.5 0 0 1 0 9H12',
    frame: 'M4 8V5h3M17 5h3v3M20 16v3h-3M7 19H4v-3M8.5 9.5h7v5h-7z',
    info: 'M4 12a8 8 0 1 0 16 0a8 8 0 1 0-16 0M12 11v5M12 8h.01',
    alert: 'M4 12a8 8 0 1 0 16 0a8 8 0 1 0-16 0M12 7.5v5M12 16h.01',
    warning: 'M12 4.5L20.5 19h-17zM12 10v4M12 16.5h.01',
    offline: 'M5 10a10.5 10.5 0 0 1 14 0M8 13.5a6 6 0 0 1 8 0M12 17.5h.01M4 4l16 16',
    trash: 'M5 7h14M10 7V4.5h4V7M7 7l1 12.5h8L17 7',
    external: 'M14 4h6v6M20 4l-8 8M18 14v4.5A1.5 1.5 0 0 1 16.5 20h-11A1.5 1.5 0 0 1 4 18.5v-11A1.5 1.5 0 0 1 5.5 6H10',
    back: 'M19 12H5M11 6l-6 6 6 6',
    mute: 'M4 10h3l4.5-3.5v11L7 14H4zM15.5 9.5l5 5M20.5 9.5l-5 5',
    backspace: 'M9 6h10a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H9l-5-6zM12 9.5l5 5M17 9.5l-5 5',
    link: 'M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1',
    shield: 'M12 3.5l7 2.5v5.5c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z',
    clock: 'M4 12a8 8 0 1 0 16 0a8 8 0 1 0-16 0M12 7.5V12l3 2',
    download: 'M12 4v11M7.5 10.5L12 15l4.5-4.5M5 19.5h14',
    edit: 'M5 19l1-4 9.5-9.5 3 3L9 18zM13.5 7.5l3 3',
    menu: 'M4 7h16M4 12h16M4 17h16',
    keyboard: 'M3.5 6.5h17v11h-17zM7 10h.01M10.5 10h.01M14 10h.01M17.5 10h.01M8 14h8',
    folder: 'M4 9.5h16V19H4zM6 6.5h12M8 3.5h8'
  };
  var MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
  var WDAYS = ['Воскресенье', 'Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота'];
  var WD = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];

  // ---------- мелкие помощники ----------
  function load(key, def) {
    try { var v = window.localStorage.getItem('iptv_' + key); return v === null ? def : JSON.parse(v); } catch (e) { return def; }
  }
  function save(key, value) {
    try { window.localStorage.setItem('iptv_' + key, JSON.stringify(value)); } catch (e) { /* хранилище переполнено — не страшно */ }
  }
  function removeStored(key) {
    try { window.localStorage.removeItem('iptv_' + key); } catch (e) { /* хранилище недоступно */ }
  }

  // ---------- кэш IndexedDB для M3U и поканального EPG (v2: kv + epg_ch, таймаут 5 с, без блокировок) ----------
  var DB = (function () {
    var NAME = 'iptv_cache', STORE = 'kv', CH_STORE = 'epg_ch', VERSION_DB = 2, OPEN_TIMEOUT = 5000, RETRY_BACKOFF = 10000;
    var inst = null, unsupported = false, opening = false, retryAt = 0, waiters = [];
    function flush(db) {
      var list = waiters;
      waiters = [];
      for (var i = 0; i < list.length; i++) {
        try { list[i](db); } catch (e) { /* игнорируем ошибку колбэка */ }
      }
    }
    function bindDb(db) {
      inst = db;
      retryAt = 0;
      try {
        inst.onversionchange = function () { try { inst.close(); } catch (e5) {} inst = null; };
        inst.onclose = function () { inst = null; };
      } catch (e6) {}
    }
    function open(cb) {
      if (inst) { cb(inst); return; }
      if (unsupported) { cb(null); return; }
      if (retryAt && Date.now() < retryAt) { cb(null); return; }
      var idb = null;
      try { idb = window.indexedDB || window.webkitIndexedDB || window.mozIndexedDB || null; } catch (e) { idb = null; }
      if (!idb || typeof idb.open !== 'function') { unsupported = true; cb(null); return; }
      waiters.push(cb);
      if (opening) return;
      opening = true;
      var settled = false, timer = setTimeout(function () {
        if (settled) return;
        settled = true; opening = false; retryAt = Date.now() + RETRY_BACKOFF;
        flush(null);
      }, OPEN_TIMEOUT);
      function failOpen() {
        if (settled) return;
        settled = true; clearTimeout(timer); opening = false; retryAt = Date.now() + RETRY_BACKOFF;
        flush(null);
      }
      var req;
      try { req = idb.open(NAME, VERSION_DB); } catch (e2) { failOpen(); return; }
      req.onupgradeneeded = function () {
        try {
          var d = req.result;
          if (!d.objectStoreNames.contains(STORE)) d.createObjectStore(STORE);
          if (!d.objectStoreNames.contains(CH_STORE)) d.createObjectStore(CH_STORE);
        } catch (e3) { /* игнорируем */ }
      };
      req.onsuccess = function () {
        if (settled) {
          if (!inst && req.result) bindDb(req.result);
          else { try { req.result.close(); } catch (e4) {} }
          return;
        }
        settled = true; clearTimeout(timer); opening = false;
        bindDb(req.result);
        flush(inst);
      };
      req.onerror = failOpen;
      req.onblocked = failOpen;
    }
    function getIn(storeName, key, cb) {
      var called = false;
      function done(v) { if (!called) { called = true; if (cb) cb(v); } }
      open(function (db) {
        if (!db || !db.objectStoreNames.contains(storeName)) { done(null); return; }
        try {
          var tx = db.transaction(storeName, 'readonly');
          var req = tx.objectStore(storeName).get(key);
          req.onsuccess = function () { done(req.result === undefined ? null : req.result); };
          req.onerror = function () { done(null); };
          tx.onabort = function () { done(null); };
        } catch (e) { done(null); }
      });
    }
    function get(key, cb) { getIn(STORE, key, cb); }
    function getCh(key, cb) { getIn(CH_STORE, key, cb); }
    function set(key, val, cb) {
      var called = false;
      function done(ok) { if (!called) { called = true; if (cb) cb(ok); } }
      open(function (db) {
        if (!db) { done(false); return; }
        try {
          var tx = db.transaction(STORE, 'readwrite');
          var req = tx.objectStore(STORE).put(val, key);
          tx.oncomplete = function () { done(true); };
          req.onerror = function () { done(false); };
          tx.onerror = function () { done(false); };
          tx.onabort = function () { done(false); };
        } catch (e) { done(false); }
      });
    }
    function putChBatch(entries, cb) {
      var called = false;
      function done(ok) { if (!called) { called = true; if (cb) cb(ok); } }
      open(function (db) {
        if (!db || !db.objectStoreNames.contains(CH_STORE)) { done(false); return; }
        try {
          var tx = db.transaction(CH_STORE, 'readwrite');
          var st = tx.objectStore(CH_STORE);
          for (var i = 0; i < entries.length; i++) st.put(entries[i].v, entries[i].k);
          tx.oncomplete = function () { done(true); };
          tx.onerror = function () { done(false); };
          tx.onabort = function () { done(false); };
        } catch (e) { done(false); }
      });
    }
    function del(key, cb) {
      var called = false;
      function done(ok) { if (!called) { called = true; if (cb) cb(ok); } }
      open(function (db) {
        if (!db) { done(false); return; }
        try {
          var tx = db.transaction(STORE, 'readwrite');
          var req = tx.objectStore(STORE)['delete'](key);
          tx.oncomplete = function () { done(true); };
          req.onerror = function () { done(false); };
          tx.onerror = function () { done(false); };
          tx.onabort = function () { done(false); };
        } catch (e) { done(false); }
      });
    }
    function delChPrefix(prefix, cb) {
      var called = false;
      function done(ok) { if (!called) { called = true; if (cb) cb(ok); } }
      open(function (db) {
        if (!db || !db.objectStoreNames.contains(CH_STORE)) { done(false); return; }
        try {
          var tx = db.transaction(CH_STORE, 'readwrite');
          var st = tx.objectStore(CH_STORE);
          var range = (window.IDBKeyRange && window.IDBKeyRange.bound) ? window.IDBKeyRange.bound(prefix, prefix + '\uffff') : null;
          var req = range ? st.openCursor(range) : st.openCursor();
          req.onsuccess = function () {
            var cur = req.result;
            if (!cur) return;
            var k = String(cur.key || '');
            if (k.indexOf(prefix) === 0) cur['delete']();
            cur['continue']();
          };
          tx.oncomplete = function () { done(true); };
          tx.onerror = function () { done(false); };
          tx.onabort = function () { done(false); };
        } catch (e) { done(false); }
      });
    }
    return { get: get, set: set, del: del, getCh: getCh, putChBatch: putChBatch, delChPrefix: delChPrefix };
  })();

  function cacheKeyM3u(plId) { return 'm3u:' + (plId || 'default'); }
  function cacheKeyEpg(plId) { return 'epg:' + (plId || 'default'); }
  function epgMetaKey(plId) { return 'epg_meta:' + (plId || 'default'); }
  function epgChKey(plId, chId) { return (plId || 'default') + ':' + chId; }
  function epgFallbackKey(plId) { return 'epg_fb_' + (plId || 'default'); }
  function canUseEpgLocalStorage() {
    if (TIZEN) return false;
    try { if (window.location && window.location.protocol === 'file:') return false; } catch (e) {}
    return true;
  }
  function saveM3uCache(plId, text) {
    DB.set(cacheKeyM3u(plId), text, function (ok) {
      if (ok) removeStored('m3u');
      else if (canUseEpgLocalStorage() || text.length <= EPG_LS_MAX_BYTES) save('m3u', text);
    });
  }
  function loadM3uCache(plId, cb) {
    var legacy = load('m3u', '');
    if (legacy) {
      cb(legacy);
      // Одноразовая миграция тяжёлого M3U из localStorage в IndexedDB с очисткой квоты
      DB.set(cacheKeyM3u(plId), legacy, function (ok) { if (ok) removeStored('m3u'); });
      return;
    }
    DB.get(cacheKeyM3u(plId), function (val) { cb(typeof val === 'string' ? val : ''); });
  }
  /** Компактный формат одного канала EPG: массив кортежей [startSec, endSec, title, desc?]. */
  function packChannelRecord(r) {
    if (!r || !r.s || !r.s.length) return null;
    var arr = new Array(r.s.length);
    for (var i = 0; i < r.s.length; i++) {
      var sSec = Math.round(r.s[i] / 1000), eSec = Math.round(r.e[i] / 1000), t = r.t[i] || '', d = r.d ? (r.d[i] || '') : '';
      arr[i] = d ? [sSec, eSec, t, d] : [sSec, eSec, t];
    }
    return arr;
  }
  function unpackChannelRecord(arr) {
    if (!arr || !arr.length) return null;
    var s = new Array(arr.length), e = new Array(arr.length), t = new Array(arr.length), d = new Array(arr.length);
    for (var i = 0; i < arr.length; i++) {
      var row = arr[i];
      s[i] = row[0] * 1000;
      e[i] = row[1] * 1000;
      t[i] = row[2] || '';
      d[i] = row.length > 3 && row[3] ? row[3] : '';
    }
    return { s: s, e: e, t: t, d: d };
  }
  /** Компактный формат кэша EPG v2 (для миграции и тестов): кортежи [startSec, endSec, title, desc?]. */
  function packEpgCache(epg) {
    var byId = (epg && epg.byId) || {}, p = {}, id;
    for (id in byId) if (Object.prototype.hasOwnProperty.call(byId, id)) {
      var packed = packChannelRecord(byId[id]);
      if (packed) p[id] = packed;
    }
    return {
      v: 2,
      p: p,
      n: epg.nameToId || {},
      u: epg.updated || Date.now(),
      et: epg.etag || '',
      lm: epg.lastModified || '',
      src: epg.sourceUrl || ''
    };
  }
  function unpackEpgCache(val) {
    if (!val || typeof val !== 'object') return null;
    if (val.v === 2 && val.p && typeof val.p === 'object') {
      var byId = {}, id;
      for (id in val.p) if (Object.prototype.hasOwnProperty.call(val.p, id)) {
        var rec = unpackChannelRecord(val.p[id]);
        if (rec) byId[id] = rec;
      }
      return { byId: byId, nameToId: val.n || {}, shifted: {}, updated: val.u || 0, etag: val.et || '', lastModified: val.lm || '', sourceUrl: val.src || '' };
    }
    if (val.byId && typeof val.byId === 'object') {
      return { byId: val.byId, nameToId: val.nameToId || {}, shifted: {}, updated: val.updated || 0, etag: val.etag || '', lastModified: val.lastModified || '', sourceUrl: val.sourceUrl || '' };
    }
    return null;
  }
  function isEpgFresh(epg) {
    return !!(epg && epg.byId && epg.updated && (Date.now() - epg.updated) < EPG_TTL);
  }
  var epgSaveSeq = 0, epgSaveTimer = null;
  function cancelEpgSave() {
    epgSaveSeq++;
    if (epgSaveTimer) { clearTimeout(epgSaveTimer); epgSaveTimer = null; }
  }
  /** Поканальная асинхронная запись EPG в IndexedDB (epg_ch) микро-пачками с уважением Idle Gate. */
  function saveEpgCache(plId, epg, cb) {
    if (!epg || !epg.byId) { if (cb) cb(false); return; }
    var pid = plId || 'default';
    var mySeq = ++epgSaveSeq;
    if (epgSaveTimer) { clearTimeout(epgSaveTimer); epgSaveTimer = null; }
    // Если кэш был ленивым (например, обновили только updated при 304 Not Modified) — обновляем только индекс метаданных
    if (epg.lazy && epg.idsMap) {
      var lazyIds = [], lid;
      for (lid in epg.idsMap) if (Object.prototype.hasOwnProperty.call(epg.idsMap, lid)) lazyIds.push(lid);
      var lazyMeta = { v: 3, u: epg.updated || Date.now(), et: epg.etag || '', lm: epg.lastModified || '', src: epg.sourceUrl || '', n: epg.nameToId || {}, ids: lazyIds };
      DB.set(epgMetaKey(pid), lazyMeta, function (ok) { if (cb) cb(ok); });
      return;
    }
    var ids = [], id;
    for (id in epg.byId) if (Object.prototype.hasOwnProperty.call(epg.byId, id)) {
      if (epg.byId[id] && epg.byId[id].s && epg.byId[id].s.length) ids.push(id);
    }
    var meta = {
      v: 3,
      u: epg.updated || Date.now(),
      et: epg.etag || '',
      lm: epg.lastModified || '',
      src: epg.sourceUrl || '',
      n: epg.nameToId || {},
      ids: ids
    };
    var pos = 0, BATCH = 10;
    function fallbackSmallLocal() {
      if (!canUseEpgLocalStorage()) { if (cb) cb(false); return; }
      try {
        var json = JSON.stringify(packEpgCache(epg));
        if (json.length <= EPG_LS_MAX_BYTES) {
          window.localStorage.setItem('iptv_' + epgFallbackKey(pid), json);
          if (cb) cb(true);
          return;
        }
      } catch (e) { /* квота localStorage переполнена — игнорируем */ }
      if (cb) cb(false);
    }
    function writeNext() {
      if (mySeq !== epgSaveSeq) return;
      if (epgShouldPause()) {
        epgSaveTimer = setTimeout(function () { epgSaveTimer = null; writeNext(); }, epgPauseDelay());
        return;
      }
      if (pos >= ids.length) {
        DB.set(epgMetaKey(pid), meta, function (ok) {
          if (ok) {
            DB.del(cacheKeyEpg(pid));
            removeStored(epgFallbackKey(pid));
            if (cb) cb(true);
          } else {
            fallbackSmallLocal();
          }
        });
        return;
      }
      var batch = [], end = Math.min(ids.length, pos + BATCH);
      for (var i = pos; i < end; i++) {
        var cid = ids[i], packed = packChannelRecord(epg.byId[cid]);
        if (packed) batch.push({ k: epgChKey(pid, cid), v: packed });
      }
      pos = end;
      if (!batch.length) {
        epgSaveTimer = setTimeout(function () { epgSaveTimer = null; writeNext(); }, epgPauseDelay());
        return;
      }
      DB.putChBatch(batch, function (ok) {
        if (mySeq !== epgSaveSeq) return;
        if (!ok) { fallbackSmallLocal(); return; }
        epgSaveTimer = setTimeout(function () { epgSaveTimer = null; writeNext(); }, epgPauseDelay());
      });
    }
    writeNext();
  }
  function loadEpgCache(plId, cb) {
    var pid = plId || 'default';
    function acceptBlob(raw) {
      var parsed = unpackEpgCache(raw);
      if (parsed && parsed.updated && (Date.now() - parsed.updated) < EPG_STALE_MAX) return parsed;
      return null;
    }
    DB.get(epgMetaKey(pid), function (meta) {
      if (meta && meta.v === 3 && meta.u && (Date.now() - meta.u) < EPG_STALE_MAX && meta.ids && meta.ids.length) {
        var idsMap = {};
        for (var i = 0; i < meta.ids.length; i++) idsMap[meta.ids[i]] = 1;
        cb({
          byId: {},
          idsMap: idsMap,
          loading: {},
          nameToId: meta.n || {},
          shifted: {},
          updated: meta.u,
          etag: meta.et || '',
          lastModified: meta.lm || '',
          sourceUrl: meta.src || '',
          plId: pid,
          lazy: true
        });
        return;
      }
      DB.get(cacheKeyEpg(pid), function (val) {
        var fromIdb = acceptBlob(val);
        if (fromIdb) {
          cb(fromIdb);
          // Одноразовая фоновая миграция старого цельного блоба v2 в поканальное хранилище epg_ch
          saveEpgCache(pid, fromIdb);
          return;
        }
        var fb = canUseEpgLocalStorage() ? load(epgFallbackKey(pid), null) : null;
        var fromLs = acceptBlob(fb);
        if (fromLs) {
          cb(fromLs);
          saveEpgCache(pid, fromLs);
          return;
        }
        cb(null);
      });
    });
  }
  function delPlaylistCache(plId) {
    var pid = plId || 'default';
    DB.del(cacheKeyM3u(pid));
    DB.del(cacheKeyEpg(pid));
    DB.del(epgMetaKey(pid));
    DB.delChPrefix(pid + ':');
    removeStored(epgFallbackKey(pid));
  }

  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function trim(s) { return String(s).replace(/^\s+|\s+$/g, ''); }
  function cls(el, name, on) {
    var list = el.className ? el.className.split(/\s+/) : [], i = list.indexOf(name);
    if (on && i < 0) list.push(name);
    if (!on && i >= 0) list.splice(i, 1);
    el.className = list.join(' ');
  }
  function has(el, name) { return (' ' + el.className + ' ').indexOf(' ' + name + ' ') >= 0; }
  function show(id, on) { cls($(id), 'on', !!on); }
  function shown(id) { return has($(id), 'on'); }
  function word(n, one, few, many) {
    var a = n % 10, b = n % 100;
    return a === 1 && b !== 11 ? one : a >= 2 && a <= 4 && (b < 12 || b > 14) ? few : many;
  }
  function plural(n, one, few, many) { return n + ' ' + word(n, one, few, many); }
  function chCount(n) { return plural(n, 'канал', 'канала', 'каналов'); }
  function norm(s) { return trim(String(s).toLowerCase().replace(/ё/g, 'е')); }
  function key2(s) { return String(s).toLowerCase().replace(/[^0-9a-zа-яё]/g, ''); }
  function two(n) { return ('0' + n).slice(-2); }
  function clock(t) { var d = new Date(t); return two(d.getHours()) + ':' + two(d.getMinutes()); }
  var dsCacheStart = 0, dsCacheSafeEnd = 0;
  function dayStart(t) {
    if (t >= dsCacheStart && t < dsCacheSafeEnd) return dsCacheStart;
    var d = new Date(t);
    d.setHours(0, 0, 0, 0);
    var s = d.getTime();
    // 23 часа гарантированно лежат внутри того же локального дня даже при переводе часов
    dsCacheStart = s;
    dsCacheSafeEnd = s + 23 * 3600000;
    return s;
  }
  function dayDiff(t, now) { return Math.round((dayStart(t) - dayStart(now)) / DAY); }
  function dateText(t) { var d = new Date(t); return d.getDate() + ' ' + MONTHS[d.getMonth()]; }
  /** «Вчера, 10 ноября», «Сегодня, 11 ноября», дальше «Пт, 13 ноября». */
  function dayTitle(t, now) {
    var diff = dayDiff(t, now), d = new Date(t);
    return (diff === 0 ? 'Сегодня' : diff === -1 ? 'Вчера' : diff === 1 ? 'Завтра' : WD[d.getDay()]) + ', ' + dateText(t);
  }
  /** Короткая подпись дня для вкладок: «Вчера», «Сегодня», «Завтра», «Пт 13». */
  function dayTab(t, now) {
    var diff = dayDiff(t, now), d = new Date(t);
    return diff === 0 ? 'Сегодня' : diff === -1 ? 'Вчера' : diff === 1 ? 'Завтра' : WD[d.getDay()] + ' ' + d.getDate();
  }
  /** «сегодня, 18:00», «вчера, 21:10», «9 ноября, 12:00» — для подписей времени. */
  function whenText(t, now) {
    var diff = dayDiff(t, now);
    return (diff === 0 ? 'сегодня' : diff === -1 ? 'вчера' : diff === 1 ? 'завтра' : dateText(t)) + ', ' + clock(t);
  }
  function headDate(now) { var d = new Date(now); return WD[d.getDay()] + ', ' + dateText(now) + ' · ' + clock(now); }
  function duration(sec) {
    sec = Math.max(0, Math.floor(sec));
    var h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60;
    return h + ':' + two(m) + ':' + two(s);
  }
  function newer(remote, local) {
    var r = String(remote).replace(/^v/, '').split('.'), l = String(local).replace(/^v/, '').split('.');
    for (var i = 0; i < Math.max(r.length, l.length); i++) {
      var a = parseInt(r[i], 10) || 0, b = parseInt(l[i], 10) || 0;
      if (a !== b) return a > b;
    }
    return false;
  }
  /** Ссылку на страницу файла GitHub превращаем в ссылку на сам файл. */
  function rawUrl(url) {
    var m = /^https?:\/\/github\.com\/([^\/]+)\/([^\/]+)\/blob\/(.+)$/i.exec(trim(url));
    return m ? 'https://raw.githubusercontent.com/' + m[1] + '/' + m[2] + '/' + m[3] : trim(url);
  }
  function hostOf(url) { var m = /^https?:\/\/([^\/:?#]+)/i.exec(url); return m ? m[1] : ''; }
  /** Длинная ссылка обрезается по середине: начало и имя файла остаются видны. */
  function midCut(s, max) {
    if (s.length <= max) return s;
    var tail = Math.floor(max * 0.4), headLen = max - tail - 1;
    return s.substr(0, headLen) + '…' + s.substr(s.length - tail);
  }
  var raf = window.requestAnimationFrame ? function (fn) { window.requestAnimationFrame(fn); } : function (fn) { setTimeout(fn, 16); };

  // ---------- состояние ----------
  var ASPECT_MODES = ['fit', 'fill', '16:9', '4:3'];
  function validAspect(m) { return ASPECT_MODES.indexOf(m) >= 0 ? m : 'fit'; }
  function aspectLabel(m) { return m === 'fill' ? 'Заполнить' : m === '16:9' ? '16:9' : m === '4:3' ? '4:3' : 'Вписать'; }
  var S = {
    url: load('url', ''),
    epgUrl: load('epgurl', ''),
    favs: load('favs', {}),
    auto: load('auto', true),
    aspect: validAspect(load('aspect', 'fit')),
    bufMode: load('bufMode', 'standard') === 'large' ? 'large' : 'standard',
    plugins: load('plugins', []),
    playlists: load('playlists', null), activePl: load('activePl', ''),
    hi: 0, headFrom: 'groups', // фокус в шапке гида: 0 — плейлист, 1 — сетка телепрограммы, 2 — настройки
    recent: load('recent', []), seen: load('seen', {}),
    vol: load('vol', 100), muted: load('muted', false),
    channels: [], byUrl: {}, epgUrls: [],
    menu: [], menuId: 'all', list: [],
    gi: 0, ci: 0, pi: 0,
    cur: null, sel: null, arch: null, playList: [],
    epg: null, epgCh: null, prog: [], day: 0, days: [],
    prev: null, update: null, pluginsDirty: false, epgStatus: '', epgError: false
  };
  window.__iptvState = S; // для отладки и автотестов
  // Текущий слой записываем и в <body data-z>: по нему CSS решает, что показывать поверх эфира
  var zoneName = 'play';
  Object.defineProperty(S, 'zone', {
    enumerable: true,
    get: function () { return zoneName; },
    set: function (z) { zoneName = z; document.body.setAttribute('data-z', z); }
  });
  S.zone = 'play';

  var PL = window.__iptvPlugins;

  // ---------- метки «новое» ----------
  function isNew(key) { return !S.seen[key]; }
  function markSeen(key) { if (!S.seen[key]) { S.seen[key] = 1; save('seen', S.seen); } }
  function newTag(key, text) { return isNew(key) ? '<span class="new">' + (text || 'новое') + '</span>' : ''; }

  // ---------- плейлисты ----------
  // Плейлистов может быть несколько. Старые ключи url/epgurl/m3u держатся равными активному плейлисту:
  // тогда откат на прежнюю версию (boot.js) ничего не ломает.
  function migratePlaylists() {
    if (S.playlists && S.playlists.length) { if (!activePlaylist()) S.activePl = S.playlists[0].id; syncActive(); return; }
    S.playlists = [];
    if (S.url) {
      S.playlists.push({ id: 'p1', name: 'Мой плейлист', url: S.url, epgUrl: S.epgUrl, updated: 0, count: 0, lastError: null });
      S.activePl = 'p1';
      savePlaylists();
    }
  }
  function savePlaylists() { save('playlists', S.playlists); save('activePl', S.activePl); }
  function playlistById(id) {
    for (var i = 0; i < S.playlists.length; i++) if (S.playlists[i].id === id) return S.playlists[i];
    return null;
  }
  function activePlaylist() { return playlistById(S.activePl); }
  function syncActive() {
    var a = activePlaylist();
    if (!a) return;
    if (S.url !== a.url) { S.url = a.url; save('url', a.url); }
    if (S.epgUrl !== (a.epgUrl || '')) { S.epgUrl = a.epgUrl || ''; save('epgurl', S.epgUrl); }
  }
  function newPlaylistId() {
    var n = 1;
    while (playlistById('p' + n)) n++;
    return 'p' + n;
  }

  // ---------- разбор плейлиста ----------
  function parseShiftMs(raw) {
    var s = trim(raw || '');
    if (!s) return 0;
    var cm = /^([+-]?)(\d{1,2}):(\d{2})$/.exec(s);
    if (cm) {
      var sign = cm[1] === '-' ? -1 : 1;
      return sign * (parseInt(cm[2], 10) * 3600 + parseInt(cm[3], 10) * 60) * 1000;
    }
    var n = parseFloat(s.replace(',', '.'));
    return isNaN(n) ? 0 : Math.round(n * 3600000);
  }

  function decodeHeaderPart(s) {
    var t = trim(s || '');
    try { return decodeURIComponent(t.replace(/\+/g, ' ')); } catch (e) { return t; }
  }

  function parseM3U(text) {
    var lines = text.replace(/\uFEFF/g, '').split(/\r?\n/), out = [], epgUrls = [], info = null, grp = null;
    var head = { catchup: '', days: 0, source: '', shiftMs: 0 };
    var userAgent = '', referrer = '', extraHeaders = null;

    function resetPending() { info = null; grp = null; userAgent = ''; referrer = ''; extraHeaders = null; }
    function applyHeader(rawKey, rawVal) {
      var k = trim(rawKey || ''), v = trim(rawVal || '');
      if (!k || !v) return;
      var low = k.toLowerCase();
      if (low === 'user-agent' || low === 'http-user-agent') userAgent = v;
      else if (low === 'referer' || low === 'referrer' || low === 'http-referer' || low === 'http-referrer') referrer = v;
      else {
        if (!extraHeaders) extraHeaders = {};
        extraHeaders[k] = v;
      }
    }
    function parseQueryHeaders(raw) {
      var parts = String(raw || '').split('&');
      for (var p = 0; p < parts.length; p++) {
        var eq = parts[p].indexOf('=');
        if (eq <= 0) continue;
        applyHeader(decodeHeaderPart(parts[p].substring(0, eq)), decodeHeaderPart(parts[p].substring(eq + 1)));
      }
    }
    function titleComma(line) {
      var q = '';
      for (var k = 0; k < line.length; k++) {
        var ch = line.charAt(k);
        if (q) { if (ch === q) q = ''; }
        else if (ch === '"' || ch === "'") q = ch;
        else if (ch === ',') return k;
      }
      return -1;
    }
    function attrsOf(line) {
      var src = line;
      if (/^#EXTINF/i.test(line)) {
        var comma = titleComma(line);
        if (comma >= 0) src = line.substring(0, comma);
      }
      var a = {}, re = /([A-Za-z0-9_-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s,]+))/g, m;
      while ((m = re.exec(src))) {
        var val = m[2] !== undefined ? m[2] : (m[3] !== undefined ? m[3] : m[4]);
        a[m[1].toLowerCase()] = trim(val);
      }
      return a;
    }

    for (var i = 0; i < lines.length; i++) {
      var line = trim(lines[i]);
      if (!line) continue;
      if (/^#EXTM3U/i.test(line)) {
        var h = attrsOf(line), tvg = h['url-tvg'] || h['x-tvg-url'] || h['tvg-url'] || '';
        tvg.split(',').forEach(function (u) { if (trim(u)) epgUrls.push(trim(u)); });
        head.catchup = h.catchup || head.catchup;
        head.days = parseInt(h['catchup-days'] || h.timeshift, 10) || head.days;
        head.source = h['catchup-source'] || head.source;
        if (h['tvg-shift']) head.shiftMs = parseShiftMs(h['tvg-shift']);
      } else if (/^#EXTINF/i.test(line)) {
        resetPending();
        var ci = titleComma(line);
        info = { attrs: attrsOf(line), name: ci >= 0 ? trim(line.substring(ci + 1)) : '' };
      } else if (/^#EXTGRP:/i.test(line)) {
        grp = trim(line.substring(8));
      } else if (/^#EXTVLCOPT:/i.test(line)) {
        var opt = line.substring(11), eqv = opt.indexOf('=');
        if (eqv > 0) applyHeader(opt.substring(0, eqv), opt.substring(eqv + 1));
      } else if (/^#EXTHTTP:/i.test(line)) {
        try {
          var hobj = JSON.parse(trim(line.substring(9)));
          if (hobj && typeof hobj === 'object') {
            for (var hk in hobj) if (Object.prototype.hasOwnProperty.call(hobj, hk)) applyHeader(hk, String(hobj[hk]));
          }
        } catch (eJson) { /* некорректный JSON заголовков пропускаем */ }
      } else if (/^#KODIPROP:/i.test(line)) {
        var prop = trim(line.substring(10)), eqk = prop.indexOf('=');
        if (eqk > 0) {
          var pk = trim(prop.substring(0, eqk)).toLowerCase();
          var pv = trim(prop.substring(eqk + 1));
          if (pk === 'inputstream.adaptive.stream_headers' || pk === 'inputstream.adaptive.manifest_headers') parseQueryHeaders(pv);
        }
      } else if (line.charAt(0) !== '#') {
        var url = line, pipeIdx = line.indexOf('|');
        if (pipeIdx > 0) {
          var tail = trim(line.substring(pipeIdx + 1));
          if (tail.indexOf('=') > 0) {
            url = trim(line.substring(0, pipeIdx));
            parseQueryHeaders(tail);
          }
        }
        if (!url) { resetPending(); continue; }
        var a = info ? info.attrs : {};
        var type = (a.catchup || a['catchup-type'] || head.catchup || '').toLowerCase();
        var days = parseInt(a['catchup-days'] || a.timeshift || a['tvg-rec'], 10) || head.days;
        if (type && !days) days = 1;
        var shiftMs = a['tvg-shift'] ? parseShiftMs(a['tvg-shift']) : head.shiftMs;
        var hdrCopy = null;
        if (extraHeaders) {
          hdrCopy = {};
          for (var ek in extraHeaders) if (Object.prototype.hasOwnProperty.call(extraHeaders, ek)) hdrCopy[ek] = extraHeaders[ek];
        }
        out.push({
          number: out.length + 1,
          name: (info && info.name) || a['tvg-name'] || ('Канал ' + (out.length + 1)),
          url: url,
          group: a['group-title'] || grp || 'Без группы',
          logo: a['tvg-logo'] || '',
          tvgId: a['tvg-id'] || '',
          tvgName: a['tvg-name'] || '',
          catchup: days > 0 ? (type || 'shift') : '',
          catchupDays: days,
          catchupSource: a['catchup-source'] || head.source || '',
          userAgent: userAgent || '',
          referrer: referrer || '',
          headers: hdrCopy,
          epgShiftMs: shiftMs
        });
        resetPending();
      }
    }
    return { channels: out, epgUrls: epgUrls };
  }

  /** Ссылка на запись передачи по правилам плейлиста (то же, что Catchup.kt в приложении для Android). */
  function catchupUrl(ch, start, stop, nowArg) {
    if (!ch.catchup || !ch.catchupDays) return '';
    var now = nowArg !== undefined ? nowArg : Date.now();
    var s = Math.floor(start / 1000), e = Math.floor(stop / 1000), n = Math.floor(now / 1000);
    var src = ch.catchupSource, type = ch.catchup, sep = ch.url.indexOf('?') >= 0 ? '&' : '?';
    function fmtUtc(pattern, ms) {
      var d = new Date(ms), res = '';
      for (var i = 0; i < pattern.length; i++) {
        var c = pattern.charAt(i);
        if (c === 'Y') res += d.getUTCFullYear();
        else if (c === 'm') res += two(d.getUTCMonth() + 1);
        else if (c === 'd') res += two(d.getUTCDate());
        else if (c === 'H') res += two(d.getUTCHours());
        else if (c === 'M') res += two(d.getUTCMinutes());
        else if (c === 'S') res += two(d.getUTCSeconds());
        else res += c;
      }
      return res;
    }
    function fill(t) {
      var d = new Date(start);
      var map = { utc: s, start: s, utcend: e, end: e, lutc: n, now: n, timestamp: n, duration: e - s, offset: Math.max(0, n - s),
        Y: d.getUTCFullYear(), m: two(d.getUTCMonth() + 1), d: two(d.getUTCDate()), H: two(d.getUTCHours()), M: two(d.getUTCMinutes()), S: two(d.getUTCSeconds()) };
      var out = t.replace(/\$?\{([A-Za-z]+)\}/g, function (all, name) { return Object.prototype.hasOwnProperty.call(map, name) ? map[name] : all; });
      out = out.replace(/\{(utc|start|end|utcend|lutc|now):([^}]+)\}/g, function (all, kind, pat) {
        var ms = (kind === 'end' || kind === 'utcend') ? stop : (kind === 'lutc' || kind === 'now') ? now : start;
        return fmtUtc(pat, ms);
      });
      return out;
    }
    if (type === 'append' && src) return ch.url + fill(src);
    if (src && (type === 'default' || type === 'flussonic' || type === 'fs' || src.indexOf('{') >= 0)) return /^http/i.test(src) ? fill(src) : ch.url + fill(src);
    if (type === 'flussonic' || type === 'fs') {
      var dur = Math.max(60, Math.floor((Math.min(stop, now) - start) / 1000));
      var re = /\/(index|video|mono|tracks-[^\/]+)\.m3u8/;
      if (re.test(ch.url)) return ch.url.replace(re, function (all, name) { return '/' + name + '-' + s + '-' + dur + '.m3u8'; });
      if (ch.url.indexOf('/mpegts') >= 0) return ch.url.replace('/mpegts', '/timeshift_abs-' + s + '.ts');
    }
    return ch.url + sep + 'utc=' + s + '&lutc=' + n;
  }

  /** Загрузка текста. fail(причина, кодОтвета): 0 — нет связи, -1 — таймаут, -2 — неверная ссылка. Возвращает запрос — его можно прервать. */
  function fetchText(url, ok, fail) {
    var x = new XMLHttpRequest(), done = false;
    function finish(fn, a, b) { if (!done) { done = true; fn(a, b); } }
    try { x.open('GET', url, true); } catch (e) { fail('неверная ссылка', -2); return null; }
    x.timeout = 30000;
    x.onload = function () { if (x.status >= 200 && x.status < 300) finish(ok, x.responseText); else finish(fail, 'сервер ответил ' + x.status, x.status); };
    x.onerror = function () { finish(fail, 'нет связи с сервером', 0); };
    x.ontimeout = function () { finish(fail, 'сервер не отвечает', -1); };
    x.onabort = function () { done = true; };
    try { x.send(); } catch (e2) { finish(fail, 'неверная ссылка', -2); }
    return x;
  }
  /** Текст причины для формы плейлиста (SPEC 5.3). */
  function linkError(reason, status) {
    if (status === 404) return 'Сервер ответил 404 — по этой ссылке плейлиста нет.';
    if (status === 403 || status === 401) return 'Сервер не пускает по этой ссылке (ошибка ' + status + '). Проверьте ссылку у провайдера.';
    if (status === -1) return 'Сервер не отвечает.';
    if (status === 0) return 'Нет связи с сервером.';
    if (status === -3) return 'Ссылка открылась, но в файле нет ни одного канала.';
    return reason.charAt(0).toUpperCase() + reason.substr(1) + '.';
  }

  // ---------- фоновый разбор M3U/EPG в Blob Web Worker (ES5) с fallback на main-thread ----------
  var WORKER_SRC = [
    '(function(){',
    '"use strict";',
    'function trim(s){return String(s).replace(/^\\s+|\\s+$/g,"");}',
    'function key2(s){return String(s).toLowerCase().replace(/[^0-9a-zа-яё]/g,"");}',
    'function parseShiftMs(raw){',
    '  var s=trim(raw||"");if(!s)return 0;',
    '  var cm=/^([+-]?)(\\d{1,2}):(\\d{2})$/.exec(s);',
    '  if(cm){var sign=cm[1]==="-"?-1:1;return sign*(parseInt(cm[2],10)*3600+parseInt(cm[3],10)*60)*1000;}',
    '  var n=parseFloat(s.replace(",","."));return isNaN(n)?0:Math.round(n*3600000);',
    '}',
    'function decodeHeaderPart(s){var t=trim(s||"");try{return decodeURIComponent(t.replace(/\\+/g," "));}catch(e){return t;}}',
    'function parseM3U(text){',
    '  var lines=String(text||"").replace(/\\uFEFF/g,"").split(/\\r?\\n/),out=[],epgUrls=[],info=null,grp=null;',
    '  var head={catchup:"",days:0,source:"",shiftMs:0};',
    '  var userAgent="",referrer="",extraHeaders=null;',
    '  function resetPending(){info=null;grp=null;userAgent="";referrer="";extraHeaders=null;}',
    '  function applyHeader(rk,rv){',
    '    var k=trim(rk||""),v=trim(rv||"");if(!k||!v)return;',
    '    var low=k.toLowerCase();',
    '    if(low==="user-agent"||low==="http-user-agent")userAgent=v;',
    '    else if(low==="referer"||low==="referrer"||low==="http-referer"||low==="http-referrer")referrer=v;',
    '    else{if(!extraHeaders)extraHeaders={};extraHeaders[k]=v;}',
    '  }',
    '  function parseQueryHeaders(raw){',
    '    var parts=String(raw||"").split("&");',
    '    for(var p=0;p<parts.length;p++){var eq=parts[p].indexOf("=");if(eq<=0)continue;applyHeader(decodeHeaderPart(parts[p].substring(0,eq)),decodeHeaderPart(parts[p].substring(eq+1)));}',
    '  }',
    '  function titleComma(line){',
    '    var q="";',
    '    for(var k=0;k<line.length;k++){var ch=line.charAt(k);if(q){if(ch===q)q="";}else if(ch==="\\""||ch==="\'")q=ch;else if(ch===",")return k;}',
    '    return -1;',
    '  }',
    '  function attrsOf(line){',
    '    var src=line;',
    '    if(/^#EXTINF/i.test(line)){var comma=titleComma(line);if(comma>=0)src=line.substring(0,comma);}',
    '    var a={},re=/([A-Za-z0-9_-]+)\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\'|([^\\s,]+))/g,m;',
    '    while((m=re.exec(src))){var val=m[2]!==undefined?m[2]:(m[3]!==undefined?m[3]:m[4]);a[m[1].toLowerCase()]=trim(val);}',
    '    return a;',
    '  }',
    '  for(var i=0;i<lines.length;i++){',
    '    var line=trim(lines[i]);if(!line)continue;',
    '    if(/^#EXTM3U/i.test(line)){',
    '      var h=attrsOf(line),tvg=h["url-tvg"]||h["x-tvg-url"]||h["tvg-url"]||"";',
    '      var tlist=tvg.split(",");for(var ti=0;ti<tlist.length;ti++){var tu=trim(tlist[ti]);if(tu)epgUrls.push(tu);}',
    '      head.catchup=h.catchup||head.catchup;',
    '      head.days=parseInt(h["catchup-days"]||h.timeshift,10)||head.days;',
    '      head.source=h["catchup-source"]||head.source;',
    '      if(h["tvg-shift"])head.shiftMs=parseShiftMs(h["tvg-shift"]);',
    '    }else if(/^#EXTINF/i.test(line)){',
    '      resetPending();var ci=titleComma(line);',
    '      info={attrs:attrsOf(line),name:ci>=0?trim(line.substring(ci+1)):""};',
    '    }else if(/^#EXTGRP:/i.test(line)){',
    '      grp=trim(line.substring(8));',
    '    }else if(/^#EXTVLCOPT:/i.test(line)){',
    '      var opt=line.substring(11),eqv=opt.indexOf("=");if(eqv>0)applyHeader(opt.substring(0,eqv),opt.substring(eqv+1));',
    '    }else if(/^#EXTHTTP:/i.test(line)){',
    '      try{var hobj=JSON.parse(trim(line.substring(9)));if(hobj&&typeof hobj==="object"){for(var hk in hobj)if(Object.prototype.hasOwnProperty.call(hobj,hk))applyHeader(hk,String(hobj[hk]));}}catch(eJ){}',
    '    }else if(/^#KODIPROP:/i.test(line)){',
    '      var prop=trim(line.substring(10)),eqk=prop.indexOf("=");',
    '      if(eqk>0){var pk=trim(prop.substring(0,eqk)).toLowerCase(),pv=trim(prop.substring(eqk+1));if(pk==="inputstream.adaptive.stream_headers"||pk==="inputstream.adaptive.manifest_headers")parseQueryHeaders(pv);}',
    '    }else if(line.charAt(0)!=="#"){',
    '      var url=line,pipeIdx=line.indexOf("|");',
    '      if(pipeIdx>0){var tail=trim(line.substring(pipeIdx+1));if(tail.indexOf("=")>0){url=trim(line.substring(0,pipeIdx));parseQueryHeaders(tail);}}',
    '      if(!url){resetPending();continue;}',
    '      var a=info?info.attrs:{};',
    '      var type=(a.catchup||a["catchup-type"]||head.catchup||"").toLowerCase();',
    '      var days=parseInt(a["catchup-days"]||a.timeshift||a["tvg-rec"],10)||head.days;',
    '      if(type&&!days)days=1;',
    '      var shiftMs=a["tvg-shift"]?parseShiftMs(a["tvg-shift"]):head.shiftMs;',
    '      var hdrCopy=null;',
    '      if(extraHeaders){hdrCopy={};for(var ek in extraHeaders)if(Object.prototype.hasOwnProperty.call(extraHeaders,ek))hdrCopy[ek]=extraHeaders[ek];}',
    '      out.push({number:out.length+1,name:(info&&info.name)||a["tvg-name"]||("Канал "+(out.length+1)),url:url,group:a["group-title"]||grp||"Без группы",logo:a["tvg-logo"]||"",tvgId:a["tvg-id"]||"",tvgName:a["tvg-name"]||"",catchup:days>0?(type||"shift"):"",catchupDays:days,catchupSource:a["catchup-source"]||head.source||"",userAgent:userAgent||"",referrer:referrer||"",headers:hdrCopy,epgShiftMs:shiftMs});',
    '      resetPending();',
    '    }',
    '  }',
    '  return {channels:out,epgUrls:epgUrls};',
    '}',
    'function xmlTime(s){',
    '  if(!s||s.length<14)return 0;',
    '  var t=Date.UTC(+s.substr(0,4),+s.substr(4,2)-1,+s.substr(6,2),+s.substr(8,2),+s.substr(10,2),+s.substr(12,2));',
    '  if(isNaN(t))return 0;',
    '  var tz=/([+-])(\\d\\d):?(\\d\\d)\\s*$/.exec(s);',
    '  if(tz)t-=(tz[1]==="-"?-1:1)*(+tz[2]*60+ +tz[3])*60000;',
    '  return t;',
    '}',
    'function unxml(s){',
    '  return s.indexOf("&")<0?s:s.replace(/&lt;/g,"<").replace(/&gt;/g,">").replace(/&quot;/g,"\\"").replace(/&apos;/g,"\'").replace(/&#(\\d+);/g,function(a,n){return String.fromCharCode(+n);}).replace(/&amp;/g,"&");',
    '}',
    'var jobs={};',
    'var reId=/channel="([^"]*)"/,reStart=/start="([^"]*)"/,reStop=/stop="([^"]*)"/,reTitle=/<title[^>]*>([^<]*)<\\/title>/,reDesc=/<desc[^>]*>([^<]*)<\\/desc>/;',
    'function setMinCut(map,k,val){if(!k)return;if(map[k]===undefined||val<map[k])map[k]=val;}',
    'function channelsIn(st,text){',
    '  var re=/<channel\\s+id="([^"]*)"[^>]*>([\\s\\S]*?)<\\/channel>/g,m;',
    '  while((m=re.exec(text))){',
    '    var id=unxml(m[1]),names=m[2].match(/<display-name[^>]*>[^<]*/g)||[];',
    '    for(var i=0;i<names.length;i++){',
    '      var n=key2(unxml(names[i].replace(/<display-name[^>]*>/,"")));',
    '      if(st.wantName[n]!==undefined){setMinCut(st.keepId,id,st.wantName[n]);if(!st.nameToId[n])st.nameToId[n]=id;}',
    '    }',
    '  }',
    '}',
    'function eatEpg(st,isFinal){',
    '  var parts=st.buf.split("</programme>");',
    '  st.buf=isFinal?"":parts.pop();',
    '  for(var i=0;i<parts.length;i++){',
    '    var part=parts[i],at=part.lastIndexOf("<programme");',
    '    if(at<0){if(part.indexOf("<channel")>=0)channelsIn(st,part);continue;}',
    '    if(at>0&&part.lastIndexOf("<channel",at)>=0)channelsIn(st,part.substring(0,at));',
    '    var tagEnd=part.indexOf(">",at);if(tagEnd<0)continue;',
    '    var tag=part.substring(at,tagEnd);',
    '    var m=reId.exec(tag);if(!m)continue;',
    '    var id=unxml(m[1]);',
    '    var wCut=st.wantId[id],kCut=st.keepId[id];',
    '    if(wCut===undefined&&kCut===undefined)continue;',
    '    var chFrom=wCut!==undefined&&kCut!==undefined?(wCut<kCut?wCut:kCut):(wCut!==undefined?wCut:kCut);',
    '    var s=xmlTime((reStart.exec(tag)||[])[1]),e=xmlTime((reStop.exec(tag)||[])[1]);',
    '    if(!s||e<=s||e<=chFrom||s>=st.to)continue;',
    '    var tail=part.substring(tagEnd),t=reTitle.exec(tail);',
    '    var rec=st.byId[id]||(st.byId[id]={s:[],e:[],t:[],d:[]});',
    '    rec.s.push(s);rec.e.push(e);rec.t.push(t?unxml(trim(t[1])):"");',
    '    var ds=s<st.descTo&&e>st.descFrom?reDesc.exec(tail):null;',
    '    rec.d.push(ds?unxml(trim(ds[1])).substr(0,400):"");',
    '    st.count++;',
    '  }',
    '}',
    'function finishEpg(st){',
    '  eatEpg(st,true);',
    '  var ids=0,byId=st.byId;',
    '  for(var id in byId)if(Object.prototype.hasOwnProperty.call(byId,id)){',
    '    ids++;',
    '    var r=byId[id],sorted=true;',
    '    for(var i=1;i<r.s.length;i++)if(r.s[i]<r.s[i-1]){sorted=false;break;}',
    '    if(!sorted){',
    '      var order=[];for(var k=0;k<r.s.length;k++)order.push(k);',
    '      order.sort(function(a,b){return r.s[a]-r.s[b];});',
    '      var ns=[],ne=[],nt=[],nd=[];',
    '      for(var j=0;j<order.length;j++){var idx=order[j];ns.push(r.s[idx]);ne.push(r.e[idx]);nt.push(r.t[idx]);nd.push(r.d[idx]);}',
    '      byId[id]={s:ns,e:ne,t:nt,d:nd};',
    '    }',
    '  }',
    '  return {byId:byId,nameToId:st.nameToId,ids:ids,count:st.count};',
    '}',
    'self.onmessage=function(ev){',
    '  var msg=ev&&ev.data;if(!msg)return;',
    '  try{',
    '    if(msg.cmd==="ping"){self.postMessage({id:msg.id,ok:true,pong:true});return;}',
    '    if(msg.cmd==="m3u"){self.postMessage({id:msg.id,ok:true,res:parseM3U(msg.text)});return;}',
    '    if(msg.cmd==="epgStart"){',
    '      jobs[msg.id]={wantId:msg.wantId||{},wantName:msg.wantName||{},to:msg.to,descFrom:msg.descFrom,descTo:msg.descTo,byId:{},nameToId:{},keepId:{},buf:"",count:0,shown:0};',
    '      return;',
    '    }',
    '    if(msg.cmd==="epgChunk"){',
    '      var st=jobs[msg.id];if(!st)return;',
    '      st.buf+=msg.text;eatEpg(st,false);',
    '      if(st.count-st.shown>=20000){st.shown=st.count;self.postMessage({id:msg.id,progress:true,count:st.count});}',
    '      return;',
    '    }',
    '    if(msg.cmd==="epgEnd"){',
    '      var st2=jobs[msg.id];delete jobs[msg.id];',
    '      if(!st2){self.postMessage({id:msg.id,ok:false,err:"no-job"});return;}',
    '      self.postMessage({id:msg.id,ok:true,res:finishEpg(st2)});',
    '      return;',
    '    }',
    '    if(msg.cmd==="epgAbort"){delete jobs[msg.id];return;}',
    '  }catch(e){',
    '    self.postMessage({id:msg.id,ok:false,err:String(e)});',
    '  }',
    '};',
    '})();'
  ].join('\n');

  var W = { w: null, url: '', ready: false, disabled: false, booting: false, queue: [], reqs: {}, seq: 0, timer: null };
  function disableWorker() {
    clearTimeout(W.timer); W.timer = null;
    W.disabled = true; W.ready = false; W.booting = false;
    if (W.w) { try { W.w.terminate(); } catch (e) {} W.w = null; }
    if (W.url) { try { if (window.URL && window.URL.revokeObjectURL) window.URL.revokeObjectURL(W.url); } catch (e2) {} W.url = ''; }
    var q = W.queue; W.queue = [];
    for (var i = 0; i < q.length; i++) { try { q[i](false); } catch (e3) {} }
    var reqs = W.reqs; W.reqs = {};
    for (var id in reqs) if (Object.prototype.hasOwnProperty.call(reqs, id)) {
      try { if (reqs[id].cb) reqs[id].cb({ ok: false, fallback: true }); } catch (e4) {}
    }
  }
  function ensureWorker(cb) {
    if (W.disabled) { cb(false); return; }
    if (W.ready && W.w) { cb(true); return; }
    W.queue.push(cb);
    if (W.booting) return;
    if (typeof window.Worker !== 'function' || typeof window.Blob !== 'function' || !window.URL || typeof window.URL.createObjectURL !== 'function') {
      disableWorker();
      return;
    }
    W.booting = true;
    try {
      var blob = new window.Blob([WORKER_SRC], { type: 'application/javascript' });
      W.url = window.URL.createObjectURL(blob);
      W.w = new window.Worker(W.url);
    } catch (e) {
      // На file:// (Tizen .wgt / webOS .ipk) Blob Worker может быть запрещён (SecurityError)
      disableWorker();
      return;
    }
    W.timer = setTimeout(function () { if (!W.ready) disableWorker(); }, 800);
    W.w.onerror = function () { disableWorker(); };
    W.w.onmessage = function (ev) {
      var d = ev && ev.data;
      if (!d) return;
      if (d.pong) {
        clearTimeout(W.timer); W.timer = null;
        W.ready = true; W.booting = false;
        if (W.url) { try { if (window.URL && window.URL.revokeObjectURL) window.URL.revokeObjectURL(W.url); } catch (e5) {} W.url = ''; }
        var q = W.queue; W.queue = [];
        for (var i = 0; i < q.length; i++) { try { q[i](true); } catch (e6) {} }
        return;
      }
      var req = W.reqs[d.id];
      if (!req) return;
      if (d.progress) { if (req.onProgress) req.onProgress(d.count); return; }
      delete W.reqs[d.id];
      if (req.cb) req.cb(d);
    };
    try { W.w.postMessage({ id: 0, cmd: 'ping' }); } catch (e7) { disableWorker(); }
  }
  function workerCall(cmd, payload, cb, onProgress) {
    if (!W.ready || !W.w) { cb({ ok: false, fallback: true }); return 0; }
    var id = ++W.seq;
    W.reqs[id] = { cb: cb, onProgress: onProgress };
    payload.id = id; payload.cmd = cmd;
    try { W.w.postMessage(payload); } catch (e) { disableWorker(); return 0; }
    return id;
  }
  function workerPost(msg) {
    if (!W.ready || !W.w) return false;
    try { W.w.postMessage(msg); return true; } catch (e) { disableWorker(); return false; }
  }

  /** Порционный разбор M3U в главном потоке: запасной путь, если Web Worker недоступен. */
  function parseM3UChunked(text, cb) {
    var src = String(text || '');
    if (src.length < 32768) { cb(parseM3U(src)); return; }
    var lines = src.replace(/\uFEFF/g, '').split(/\r?\n/), out = [], epgUrls = [], info = null, grp = null;
    var head = { catchup: '', days: 0, source: '', shiftMs: 0 };
    var userAgent = '', referrer = '', extraHeaders = null, idx = 0, CHUNK = 600;
    function resetPending() { info = null; grp = null; userAgent = ''; referrer = ''; extraHeaders = null; }
    function applyHeader(rk, rv) {
      var k = trim(rk || ''), v = trim(rv || '');
      if (!k || !v) return;
      var low = k.toLowerCase();
      if (low === 'user-agent' || low === 'http-user-agent') userAgent = v;
      else if (low === 'referer' || low === 'referrer' || low === 'http-referer' || low === 'http-referrer') referrer = v;
      else { if (!extraHeaders) extraHeaders = {}; extraHeaders[k] = v; }
    }
    function parseQueryHeaders(raw) {
      var parts = String(raw || '').split('&');
      for (var p = 0; p < parts.length; p++) {
        var eq = parts[p].indexOf('=');
        if (eq <= 0) continue;
        applyHeader(decodeHeaderPart(parts[p].substring(0, eq)), decodeHeaderPart(parts[p].substring(eq + 1)));
      }
    }
    function titleComma(line) {
      var q = '';
      for (var k = 0; k < line.length; k++) {
        var ch = line.charAt(k);
        if (q) { if (ch === q) q = ''; }
        else if (ch === '"' || ch === "'") q = ch;
        else if (ch === ',') return k;
      }
      return -1;
    }
    function attrsOf(line) {
      var s = line;
      if (/^#EXTINF/i.test(line)) { var comma = titleComma(line); if (comma >= 0) s = line.substring(0, comma); }
      var a = {}, re = /([A-Za-z0-9_-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s,]+))/g, m;
      while ((m = re.exec(s))) {
        var val = m[2] !== undefined ? m[2] : (m[3] !== undefined ? m[3] : m[4]);
        a[m[1].toLowerCase()] = trim(val);
      }
      return a;
    }
    function step() {
      var end = Math.min(lines.length, idx + CHUNK);
      for (; idx < end; idx++) {
        var line = trim(lines[idx]);
        if (!line) continue;
        if (/^#EXTM3U/i.test(line)) {
          var h = attrsOf(line), tvg = h['url-tvg'] || h['x-tvg-url'] || h['tvg-url'] || '';
          tvg.split(',').forEach(function (u) { if (trim(u)) epgUrls.push(trim(u)); });
          head.catchup = h.catchup || head.catchup;
          head.days = parseInt(h['catchup-days'] || h.timeshift, 10) || head.days;
          head.source = h['catchup-source'] || head.source;
          if (h['tvg-shift']) head.shiftMs = parseShiftMs(h['tvg-shift']);
        } else if (/^#EXTINF/i.test(line)) {
          resetPending();
          var ci = titleComma(line);
          info = { attrs: attrsOf(line), name: ci >= 0 ? trim(line.substring(ci + 1)) : '' };
        } else if (/^#EXTGRP:/i.test(line)) {
          grp = trim(line.substring(8));
        } else if (/^#EXTVLCOPT:/i.test(line)) {
          var opt = line.substring(11), eqv = opt.indexOf('=');
          if (eqv > 0) applyHeader(opt.substring(0, eqv), opt.substring(eqv + 1));
        } else if (/^#EXTHTTP:/i.test(line)) {
          try {
            var hobj = JSON.parse(trim(line.substring(9)));
            if (hobj && typeof hobj === 'object') {
              for (var hk in hobj) if (Object.prototype.hasOwnProperty.call(hobj, hk)) applyHeader(hk, String(hobj[hk]));
            }
          } catch (eJ) {}
        } else if (/^#KODIPROP:/i.test(line)) {
          var prop = trim(line.substring(10)), eqk = prop.indexOf('=');
          if (eqk > 0) {
            var pk = trim(prop.substring(0, eqk)).toLowerCase(), pv = trim(prop.substring(eqk + 1));
            if (pk === 'inputstream.adaptive.stream_headers' || pk === 'inputstream.adaptive.manifest_headers') parseQueryHeaders(pv);
          }
        } else if (line.charAt(0) !== '#') {
          var url = line, pipeIdx = line.indexOf('|');
          if (pipeIdx > 0) {
            var tail = trim(line.substring(pipeIdx + 1));
            if (tail.indexOf('=') > 0) { url = trim(line.substring(0, pipeIdx)); parseQueryHeaders(tail); }
          }
          if (!url) { resetPending(); continue; }
          var a = info ? info.attrs : {};
          var type = (a.catchup || a['catchup-type'] || head.catchup || '').toLowerCase();
          var days = parseInt(a['catchup-days'] || a.timeshift || a['tvg-rec'], 10) || head.days;
          if (type && !days) days = 1;
          var shiftMs = a['tvg-shift'] ? parseShiftMs(a['tvg-shift']) : head.shiftMs;
          var hdrCopy = null;
          if (extraHeaders) { hdrCopy = {}; for (var ek in extraHeaders) if (Object.prototype.hasOwnProperty.call(extraHeaders, ek)) hdrCopy[ek] = extraHeaders[ek]; }
          out.push({
            number: out.length + 1, name: (info && info.name) || a['tvg-name'] || ('Канал ' + (out.length + 1)), url: url,
            group: a['group-title'] || grp || 'Без группы', logo: a['tvg-logo'] || '', tvgId: a['tvg-id'] || '', tvgName: a['tvg-name'] || '',
            catchup: days > 0 ? (type || 'shift') : '', catchupDays: days, catchupSource: a['catchup-source'] || head.source || '',
            userAgent: userAgent || '', referrer: referrer || '', headers: hdrCopy, epgShiftMs: shiftMs
          });
          resetPending();
        }
      }
      if (idx < lines.length) setTimeout(step, 0);
      else cb({ channels: out, epgUrls: epgUrls });
    }
    step();
  }

  function parseM3UAsync(text, cb) {
    ensureWorker(function (ok) {
      if (!ok) { parseM3UChunked(text, cb); return; }
      workerCall('m3u', { text: text }, function (res) {
        if (res && res.ok && res.res) cb(res.res);
        else parseM3UChunked(text, cb);
      });
    });
  }

  function applyPlaylist(parsed, fresh) {
    var channels = parsed.channels;
    if (PL.hasPlaylist()) channels = PL.playlist(channels);
    var byUrl = {};
    for (var i = 0; i < channels.length; i++) {
      var c = channels[i];
      c.number = i + 1;
      c.group = c.group || 'Без группы';
      c._norm = norm(c.name);
      c._num = String(c.number);
      byUrl[c.url] = c;
    }
    S.channels = channels;
    S.byUrl = byUrl;
    S.epgUrls = parsed.epgUrls;
    buildMenu();
    if (!channels.length) return;
    var keep = !fresh && S.cur ? findByUrl(S.cur.url) : null;
    if (keep) {
      S.cur = keep; S.sel = null;
      S.playList = listOf(load('group', 'all')) || channels;
      refocus();
      return;
    }
    var ch = findByUrl(load('last', '')), group = load('group', 'all'), list = listOf(group);
    if (!list || !ch || list.indexOf(ch) < 0) list = channels;
    S.playList = list;
    S.prev = null;
    play(ch || channels[0], null);
    refocus();
  }

  function findByUrl(url) {
    return (url && S.byUrl && S.byUrl[url]) || null;
  }

  /** Список обновился под фокусом: ищем тот же канал по адресу, иначе тот же номер строки (SPEC 8.3 п. 7). */
  function refocus() {
    if (!inGuide()) return;
    var old = S.list[S.ci], url = old ? old.url : '';
    S.list = listOf(S.menuId) || S.channels;
    if (!listOf(S.menuId)) S.menuId = 'all';
    S.gi = menuIndex(S.menuId);
    var at = -1;
    for (var i = 0; i < S.list.length; i++) if (S.list[i].url === url) { at = i; break; }
    S.ci = at >= 0 ? at : Math.max(0, Math.min(S.ci, S.list.length - 1));
    renderGuide();
  }

  var refreshBusy = false, refreshXhr = null, playlistSeq = 0;
  function cancelRefresh() {
    playlistSeq++;
    if (refreshXhr) { try { refreshXhr.abort(); } catch (e) {} refreshXhr = null; }
    refreshBusy = false;
  }

  /** Обновляет активный плейлист. manual — нажали «Обновить каналы»: результат сообщаем тостом. */
  function refresh(manual) {
    var a = activePlaylist();
    if (!a || refreshBusy) return;
    refreshBusy = true;
    var mySeq = ++playlistSeq;
    $('splashCap').textContent = S.channels.length ? '' : 'Загружаю каналы…';
    if (S.zone === 'pane') renderSetup();
    refreshXhr = fetchText(a.url, function (text) {
      refreshXhr = null;
      if (mySeq !== playlistSeq || a.id !== S.activePl) { refreshBusy = false; return; }
      parseM3UAsync(text, function (parsed) {
        if (mySeq !== playlistSeq || a.id !== S.activePl) { refreshBusy = false; return; }
        refreshBusy = false;
        if (!parsed.channels.length) { loadFailed('в плейлисте нет каналов', -3, manual); return; }
        saveM3uCache(a.id, text);
        $('splashCap').textContent = '';
        a.updated = Date.now(); a.count = parsed.channels.length; a.lastError = null;
        savePlaylists();
        applyPlaylist(parsed, false);
        if (manual) toast('Список обновлён · ' + chCount(S.channels.length), 'ok');
        // Никогда не перебиваем свежий кэш EPG при старте: ждём ответа кэша и откладываем фоновую загрузку
        scheduleEpg(false, manual ? 1000 : EPG_BOOT_DELAY);
        if (S.zone === 'onb') closeOnboarding();
        if (S.zone === 'setup' || S.zone === 'pane') renderSetup();
      });
    }, function (reason, status) {
      refreshXhr = null;
      if (mySeq !== playlistSeq || a.id !== S.activePl) { refreshBusy = false; return; }
      refreshBusy = false;
      loadFailed(reason, status, manual);
    });
  }

  function loadFailed(reason, status, manual) {
    var a = activePlaylist();
    if (a) { a.lastError = { time: Date.now(), message: linkError(reason, status).replace(/\.$/, '') }; savePlaylists(); }
    hideSplash();
    if (S.zone === 'onb') { onbFailed(linkError(reason, status)); return; }
    // Ошибка не прячет работающие данные: сохранённый список остаётся на экране
    if (manual || !S.channels.length) toast('Не удалось обновить список: ' + reason + '.' + (S.channels.length ? ' Работает прежний список.' : ''), 'warn');
    if (S.zone === 'setup' || S.zone === 'pane') renderSetup();
    if (inGuide()) renderGuide();
  }

  /** Делает плейлист активным: список грузится по его ссылке и подменяется только после успеха (SPEC 5.2). */
  var switching = null;
  function activatePlaylist(pl, done) {
    if (switching || pl.id === S.activePl) { if (done) done(pl.id === S.activePl); return; }
    switching = pl.id;
    toast('Загружаем «' + pl.name + '»…', 'wait');
    fetchText(pl.url, function (text) {
      parseM3UAsync(text, function (parsed) {
        if (switching !== pl.id) return;
        switching = null;
        if (!parsed.channels.length) { switchFailed(pl, 'в файле нет ни одного канала', done); return; }
        cancelRefresh();
        abortEpg();
        cancelEpgTimer();
        pl.updated = Date.now(); pl.count = parsed.channels.length; pl.lastError = null;
        S.activePl = pl.id;
        savePlaylists();
        syncActive();
        saveM3uCache(pl.id, text);
        save('group', 'all');
        S.epg = null;
        epgCacheReadyPl = '';
        epgPendingRefresh = false;
        S.menuId = 'all'; S.arch = null;
        applyPlaylist(parsed, true);
        toast('Плейлист «' + pl.name + '» · ' + chCount(S.channels.length), 'ok');
        loadEpgCache(pl.id, function (cachedEpg) {
          if (pl.id !== S.activePl) return;
          epgCacheReadyPl = pl.id;
          if (cachedEpg && !S.epg) { S.epg = cachedEpg; epgLoaded(); }
          if (!isEpgFresh(S.epg)) scheduleEpg(false, 2000);
        });
        if (done) done(true);
      });
    }, function (reason) { switching = null; switchFailed(pl, reason, done); });
  }
  function switchFailed(pl, reason, done) {
    pl.lastError = { time: Date.now(), message: reason.charAt(0).toUpperCase() + reason.substr(1) };
    savePlaylists();
    toast('«' + pl.name + '» не загрузился: ' + reason, 'warn');
    if (done) done(false);
  }

  // ---------- телепрограмма (архитектура Lampa: Idle Gate + микро-чанки 4–8 КБ + поканальный IDB) ----------
  var epgBusy = false, epgSeq = 0, epgXhr = null, epgAbort = null, epgWorkerId = 0, epgTimer = null;
  var epgCacheReadyPl = '', epgDelayTimer = null, epgPendingRefresh = false, epgHydrateTimer = null;

  function cancelEpgTimer() {
    if (epgDelayTimer) { clearTimeout(epgDelayTimer); epgDelayTimer = null; }
  }

  function epgStreamBusy() {
    return typeof P !== 'undefined' && !!(P.state === 'loading' || P.state === 'buffer' || P.buffering || P.avBuffering);
  }

  function epgShouldPause() {
    if (epgStreamBusy()) return true;
    if (lastInputAt && Date.now() - lastInputAt < EPG_INPUT_PAUSE_MS) return true;
    return false;
  }

  function epgPauseDelay() {
    var inWait = lastInputAt ? (EPG_INPUT_PAUSE_MS - (Date.now() - lastInputAt)) : 0;
    if (epgStreamBusy()) return Math.max(1000, inWait, EPG_TICK_GAP_MS);
    if (inWait > 0) return Math.max(EPG_TICK_GAP_MS, inWait);
    return EPG_TICK_GAP_MS;
  }

  function abortEpg() {
    epgSeq++;
    epgBusy = false;
    cancelEpgSave();
    if (epgTimer) { clearTimeout(epgTimer); epgTimer = null; }
    if (epgHydrateTimer) { clearTimeout(epgHydrateTimer); epgHydrateTimer = null; }
    if (epgWorkerId) {
      delete W.reqs[epgWorkerId];
      workerPost({ id: epgWorkerId, cmd: 'epgAbort' });
      epgWorkerId = 0;
    }
    if (epgXhr) { try { epgXhr.abort(); } catch (e) {} epgXhr = null; }
    if (epgAbort) { try { epgAbort.abort(); } catch (e2) {} epgAbort = null; }
  }

  function epgCandidateUrls() {
    if (S.epgUrl) return [S.epgUrl];
    var out = [], seen = {};
    for (var i = 0; i < S.epgUrls.length; i++) {
      var u = trim(S.epgUrls[i]);
      if (u && !seen[u]) { seen[u] = 1; out.push(u); }
    }
    return out;
  }

  function epgSourceMatches(epg) {
    if (!epg || !epg.sourceUrl) return true;
    var urls = epgCandidateUrls();
    return !urls.length || urls.indexOf(epg.sourceUrl) >= 0;
  }

  /** Отложенный старт фоновой загрузки EPG (22 с после включения ТВ + Idle Gate). */
  function scheduleEpg(force, delayMs) {
    var urls = epgCandidateUrls();
    if (!urls.length || !S.channels.length) return;
    if (force) {
      cancelEpgTimer();
      loadEpg(true, false);
      return;
    }
    if (epgBusy) return;
    if (epgCacheReadyPl !== S.activePl) {
      epgPendingRefresh = true;
      return;
    }
    if (isEpgFresh(S.epg) && epgSourceMatches(S.epg)) return;
    cancelEpgTimer();
    var wait = delayMs !== undefined ? delayMs : EPG_BOOT_DELAY;
    function fire() {
      epgDelayTimer = null;
      if (epgBusy || (isEpgFresh(S.epg) && epgSourceMatches(S.epg))) return;
      if (epgShouldPause()) {
        epgDelayTimer = setTimeout(fire, Math.max(2000, epgPauseDelay()));
        return;
      }
      loadEpg(false, false);
    }
    epgDelayTimer = setTimeout(fire, wait);
  }

  function setEpgStatus(text, isError) {
    S.epgStatus = text; S.epgError = !!isError;
    if (shown('guide') && !S.prog.length) renderDetails();
    if (shown('setup') && ST.view === 'playlists') renderSetup();
  }

  /** Мягкое обновление видимых слоёв при готовности фонового EPG — без сброса фокуса и скачка списка. */
  function refreshEpgSoftly(targetChId) {
    if (shown('guide')) {
      var watchCh = (S.zone === 'epg' || S.zone === 'date') ? S.epgCh : (S.list[S.ci] || S.cur);
      if (!targetChId || (watchCh && epgResolveId(watchCh) === targetChId)) {
        if (S.zone === 'epg' || S.zone === 'date') {
          var prevS = S.prog[S.pi] ? S.prog[S.pi].s : 0;
          var prevDay = S.day;
          loadProg(S.epgCh, prevDay);
          if (prevS) {
            for (var k = 0; k < S.prog.length; k++) if (S.prog[k].s === prevS) { S.pi = k; break; }
          }
          renderDetails();
        } else {
          progKey = '';
          syncEpg();
          renderDetails();
        }
      }
    }
    if (shown('osd')) {
      if (!targetChId || (S.cur && epgResolveId(S.cur) === targetChId)) renderOsd();
    }
    if (S.zone === 'search' || S.zone === 'results') {
      if (trim(Q.q)) { runSearch(); renderSearch(); }
    }
    if (shown('setup') && ST.view === 'playlists') renderSetup();
  }

  function epgLoaded() {
    if (S.cur) ensureChannelEpg(S.cur);
    if (shown('guide') && S.list[S.ci] && S.list[S.ci] !== S.cur) ensureChannelEpg(S.list[S.ci]);
    refreshEpgSoftly('');
  }

  function xmlTime(s) {
    if (!s || s.length < 14) return 0;
    var t = Date.UTC(+s.substr(0, 4), +s.substr(4, 2) - 1, +s.substr(6, 2), +s.substr(8, 2), +s.substr(10, 2), +s.substr(12, 2));
    if (isNaN(t)) return 0;
    var tz = /([+-])(\d\d):?(\d\d)\s*$/.exec(s);
    if (tz) t -= (tz[1] === '-' ? -1 : 1) * (+tz[2] * 60 + +tz[3]) * 60000;
    return t;
  }
  function unxml(s) {
    return s.indexOf('&') < 0 ? s : s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
      .replace(/&#(\d+);/g, function (a, n) { return String.fromCharCode(+n); }).replace(/&amp;/g, '&');
  }

  /**
   * Телепрограмма бывает на сотни мегабайт: подаём сжатый поток в Gunzip микро-чанками по 4 КБ
   * (строго по одной порции на тик с паузой 40 мс), разбираем XML тиками <= 2,5 мс и мгновенно
   * вычищаем разобранные теги. При любом нажатии пульта или буферизации видео ставимся на паузу.
   */
  function loadEpg(force, manual) {
    var urls = epgCandidateUrls();
    if (!urls.length || !S.channels.length) {
      if (!urls.length) setEpgStatus('', false);
      if (manual) toast('В плейлисте не указана ссылка на телепрограмму', 'warn');
      return;
    }
    if (!force && epgBusy) return;
    if (!force && isEpgFresh(S.epg) && epgSourceMatches(S.epg)) return;
    if (!window.TextDecoder || !window.Uint8Array) {
      setEpgStatus('Телепрограмма на этой модели не поддерживается', true);
      if (manual) toast('Телепрограмма на этой модели не поддерживается', 'warn');
      return;
    }

    cancelEpgTimer();
    if (epgBusy) abortEpg();

    var plId = S.activePl;
    var now = Date.now(), maxShift = 0;
    var wantId = {}, wantName = {};
    function setMinCut(map, k, val) {
      if (!k) return;
      if (map[k] === undefined || val < map[k]) map[k] = val;
    }
    S.channels.forEach(function (c) {
      var shift = c.epgShiftMs ? Math.abs(c.epgShiftMs) : 0;
      if (shift > maxShift) maxShift = shift;
      // Индивидуальное окно в прошлое: строго catchupDays канала; при 0 — без прошлых передач
      var chFrom = c.catchupDays > 0 ? (now - Math.min(c.catchupDays, 14) * DAY - shift) : (now - shift);
      if (c.tvgId) setMinCut(wantId, c.tvgId, chFrom);
      setMinCut(wantName, key2(c.tvgName || c.name), chFrom);
      setMinCut(wantName, key2(c.name), chFrom);
    });
    var seq = ++epgSeq;
    var to = now + 3 * DAY + maxShift;
    var descFrom = dayStart(now) - DAY - maxShift, descTo = dayStart(now) + 2 * DAY + maxShift;
    var reId = /channel="([^"]*)"/, reStart = /start="([^"]*)"/, reStop = /stop="([^"]*)"/, reTitle = /<title[^>]*>([^<]*)<\/title>/, reDesc = /<desc[^>]*>([^<]*)<\/desc>/;
    var prevEpg = S.epg;

    epgBusy = true;
    setEpgStatus('Загружаю программу…', false);
    if (manual) toast('Обновляю телепрограмму…', 'wait');

    function tryUrl(urlIdx) {
      if (seq !== epgSeq) return;
      var url = urls[urlIdx];
      var canCond = !force && !!(prevEpg && prevEpg.byId && prevEpg.sourceUrl === url && (prevEpg.etag || prevEpg.lastModified));
      ensureWorker(function (useWorker) {
        if (seq !== epgSeq) return;
        startUrl(url, urlIdx, useWorker, canCond);
      });
    }

    function startUrl(url, urlIdx, useWorker, useCond) {
      if (seq !== epgSeq) return;
      var byId = {}, nameToId = {}, keepId = {}, count = 0, shownCount = 0;
      var textBuf = '', scanPos = 0, wBuf = '', wJobId = 0, workerDead = false;
      var resEtag = '', resLastMod = '';

      function handleNotModified() {
        if (seq !== epgSeq || !prevEpg) return;
        epgXhr = null; epgAbort = null;
        epgBusy = false;
        prevEpg.updated = Date.now();
        if (resEtag) prevEpg.etag = resEtag;
        if (resLastMod) prevEpg.lastModified = resLastMod;
        S.epg = prevEpg;
        saveEpgCache(plId, S.epg);
        var d = new Date();
        setEpgStatus('Программа: ' + two(d.getDate()) + '.' + two(d.getMonth() + 1) + '.' + String(d.getFullYear()).slice(-2) + ', ' + clock(d.getTime()), false);
        epgLoaded();
        if (manual) toast('Телепрограмма актуальна', 'ok');
      }

      function resetParser() {
        if (epgTimer) { clearTimeout(epgTimer); epgTimer = null; }
        if (wJobId) {
          delete W.reqs[wJobId];
          workerPost({ id: wJobId, cmd: 'epgAbort' });
          if (epgWorkerId === wJobId) epgWorkerId = 0;
          wJobId = 0;
        }
        byId = {}; nameToId = {}; keepId = {}; count = 0; shownCount = 0;
        textBuf = ''; scanPos = 0; wBuf = '';
        if (useWorker && !W.disabled && W.ready) {
          wJobId = ++W.seq;
          epgWorkerId = wJobId;
          W.reqs[wJobId] = {
            onProgress: function (n) { if (seq === epgSeq) setEpgStatus('Загружаю программу… ' + n, false); },
            cb: function (res) {
              if (epgWorkerId === wJobId) epgWorkerId = 0;
              wJobId = 0;
              if (seq !== epgSeq) return;
              if (!res || !res.ok || !res.res) {
                workerDead = true;
                useWorker = false;
                if (count === 0) viaXhr(); else failed(new Error(res && res.err ? res.err : 'worker'));
                return;
              }
              applyParsedEpg(res.res.byId, res.res.nameToId, res.res.ids);
            }
          };
          if (!workerPost({ id: wJobId, cmd: 'epgStart', wantId: wantId, wantName: wantName, to: to, descFrom: descFrom, descTo: descTo })) {
            delete W.reqs[wJobId];
            if (epgWorkerId === wJobId) epgWorkerId = 0;
            wJobId = 0; useWorker = false;
          }
        } else {
          useWorker = false;
        }
      }

      function channelsIn(text) {
        var re = /<channel\s+id="([^"]*)"[^>]*>([\s\S]*?)<\/channel>/g, m;
        while ((m = re.exec(text))) {
          var id = unxml(m[1]), names = m[2].match(/<display-name[^>]*>[^<]*/g) || [];
          for (var i = 0; i < names.length; i++) {
            var n = key2(unxml(names[i].replace(/<display-name[^>]*>/, '')));
            if (wantName[n] !== undefined) {
              setMinCut(keepId, id, wantName[n]);
              if (!nameToId[n]) nameToId[n] = id;
            }
          }
        }
      }

      function parseOnePart(part) {
        var at = part.lastIndexOf('<programme');
        if (at < 0) { if (part.indexOf('<channel') >= 0) channelsIn(part); return; }
        if (at > 0 && part.lastIndexOf('<channel', at) >= 0) channelsIn(part.substring(0, at));
        var tagEnd = part.indexOf('>', at);
        if (tagEnd < 0) return;
        var tag = part.substring(at, tagEnd);
        var m = reId.exec(tag);
        if (!m) return;
        var id = unxml(m[1]);
        var wCut = wantId[id], kCut = keepId[id];
        if (wCut === undefined && kCut === undefined) return;
        var chFrom = wCut !== undefined && kCut !== undefined ? (wCut < kCut ? wCut : kCut) : (wCut !== undefined ? wCut : kCut);
        var s = xmlTime((reStart.exec(tag) || [])[1]), e = xmlTime((reStop.exec(tag) || [])[1]);
        if (!s || e <= s || e <= chFrom || s >= to) return;
        var tail = part.substring(tagEnd), t = reTitle.exec(tail);
        var rec = byId[id] || (byId[id] = { s: [], e: [], t: [], d: [] });
        rec.s.push(s); rec.e.push(e); rec.t.push(t ? unxml(trim(t[1])) : '');
        var ds = s < descTo && e > descFrom ? reDesc.exec(tail) : null;
        rec.d.push(ds ? unxml(trim(ds[1])).substr(0, 400) : '');
        count++;
      }

      /** Кооперативный разбор XML: <= 2,5 мс на тик, мгновенная очистка разобранных тегов, Idle Gate. */
      function drainText(isFinal, onDrained) {
        if (seq !== epgSeq || workerDead) return;
        if (wJobId) { onDrained(); return; }
        if (epgShouldPause()) {
          epgTimer = setTimeout(function () { epgTimer = null; drainText(isFinal, onDrained); }, epgPauseDelay());
          return;
        }
        var t0 = nowMs(), closeTag = '</programme>', closeLen = closeTag.length;
        // Если в буфере пока идут только <channel>...</channel> до первого <programme> — разбираем и сразу чистим их
        if (textBuf.indexOf(closeTag, scanPos) < 0 && textBuf.indexOf('<programme', scanPos) < 0) {
          var chClose = textBuf.lastIndexOf('</channel>');
          if (chClose >= scanPos) {
            channelsIn(textBuf.substring(scanPos, chClose + 10));
            textBuf = textBuf.substring(chClose + 10);
            scanPos = 0;
          }
        }
        while (true) {
          var idx = textBuf.indexOf(closeTag, scanPos);
          if (idx < 0) break;
          parseOnePart(textBuf.substring(scanPos, idx));
          scanPos = idx + closeLen;
          if (nowMs() - t0 >= EPG_SLICE_MS) break;
          if (epgShouldPause()) break;
        }
        if (scanPos > 0) {
          textBuf = textBuf.substring(scanPos);
          scanPos = 0;
        }
        if (textBuf.indexOf(closeTag) >= 0) {
          if (count - shownCount >= 2000) { shownCount = count; setEpgStatus('Загружаю программу… ' + count, false); }
          epgTimer = setTimeout(function () { epgTimer = null; drainText(isFinal, onDrained); }, epgPauseDelay());
          return;
        }
        if (isFinal) {
          if (textBuf.indexOf('<channel') >= 0) channelsIn(textBuf);
          textBuf = '';
        }
        onDrained();
      }

      function appendText(str, forceFlush) {
        if (seq !== epgSeq || workerDead) return;
        if (wJobId) {
          if (str) wBuf += str;
          if (forceFlush || wBuf.length >= 32768) {
            if (wBuf) {
              var chunk = wBuf; wBuf = '';
              if (!workerPost({ id: wJobId, cmd: 'epgChunk', text: chunk })) { workerDead = true; useWorker = false; }
            }
          }
        } else if (str) {
          textBuf += str;
        }
      }

      function applyParsedEpg(outById, outNameToId, ids) {
        if (seq !== epgSeq) return;
        epgXhr = null; epgAbort = null;
        if (!ids && urlIdx + 1 < urls.length) { tryUrl(urlIdx + 1); return; }
        epgBusy = false;
        if (!ids) {
          setEpgStatus('В телепрограмме нет передач для этих каналов', true);
          if (manual) toast('В телепрограмме нет передач для этих каналов', 'warn');
          epgLoaded();
          return;
        }
        S.epg = {
          byId: outById,
          nameToId: outNameToId,
          shifted: {},
          updated: Date.now(),
          etag: resEtag || '',
          lastModified: resLastMod || '',
          sourceUrl: url,
          plId: plId,
          lazy: false
        };
        saveEpgCache(plId, S.epg);
        var d = new Date();
        setEpgStatus('Программа: ' + two(d.getDate()) + '.' + two(d.getMonth() + 1) + '.' + String(d.getFullYear()).slice(-2) + ', ' + clock(d.getTime()), false);
        epgLoaded();
        if (manual) toast('Телепрограмма обновлена', 'ok');
      }

      function finish() {
        if (seq !== epgSeq || workerDead) return;
        if (wJobId) {
          appendText('', true);
          if (!workerPost({ id: wJobId, cmd: 'epgEnd' })) { workerDead = true; useWorker = false; failed(new Error('worker')); }
          return;
        }
        drainText(true, function () {
          if (seq !== epgSeq) return;
          var ids = 0;
          for (var id in byId) if (byId.hasOwnProperty(id)) {
            ids++;
            var r = byId[id], sorted = true;
            for (var i = 1; i < r.s.length; i++) if (r.s[i] < r.s[i - 1]) { sorted = false; break; }
            if (!sorted) {
              var order = r.s.map(function (v, k) { return k; }).sort(function (a, b) { return r.s[a] - r.s[b]; });
              byId[id] = { s: order.map(function (k) { return r.s[k]; }), e: order.map(function (k) { return r.e[k]; }), t: order.map(function (k) { return r.t[k]; }), d: order.map(function (k) { return r.d[k]; }) };
            }
          }
          applyParsedEpg(byId, nameToId, ids);
        });
      }

      function failed(err) {
        if (seq !== epgSeq) return;
        if (epgTimer) { clearTimeout(epgTimer); epgTimer = null; }
        if (wJobId) { delete W.reqs[wJobId]; workerPost({ id: wJobId, cmd: 'epgAbort' }); if (epgWorkerId === wJobId) epgWorkerId = 0; wJobId = 0; }
        epgXhr = null; epgAbort = null;
        if (useCond) { startUrl(url, urlIdx, useWorker, false); return; }
        if (urlIdx + 1 < urls.length) { tryUrl(urlIdx + 1); return; }
        epgBusy = false;
        var msg = 'Не удалось загрузить телепрограмму' + (err && err.message ? ': ' + err.message : '');
        setEpgStatus(msg, true);
        if (manual) toast(msg, 'warn');
      }

      /** Распаковка .gz через fflate микро-чанками по 4 КБ (строго по одной порции на тик). */
      function unpackOldTv(reader, first) {
        return new Promise(function (resolve, reject) {
          loadScript('fflate.min.js', function (ok) {
            if (seq !== epgSeq) { resolve(); return; }
            if (!ok || !window.fflate) { reject(new Error('эта модель не умеет распаковывать .gz')); return; }
            var decoder = new window.TextDecoder('utf-8');
            var unzip = new window.fflate.Gunzip(function (data, last) {
              appendText(decoder.decode(data, { stream: !last }), last);
            });
            function feedBytes(bytes, offset, doneChunk) {
              if (seq !== epgSeq || workerDead) { resolve(); return; }
              if (epgShouldPause()) {
                epgTimer = setTimeout(function () { epgTimer = null; feedBytes(bytes, offset, doneChunk); }, epgPauseDelay());
                return;
              }
              var end = Math.min(bytes.length, offset + EPG_GZ_STEP);
              unzip.push(bytes.subarray(offset, end), false);
              drainText(false, function () {
                if (end < bytes.length) {
                  epgTimer = setTimeout(function () { epgTimer = null; feedBytes(bytes, end, doneChunk); }, epgPauseDelay());
                } else {
                  epgTimer = setTimeout(function () { epgTimer = null; doneChunk(); }, epgPauseDelay());
                }
              });
            }
            function step(chunk) {
              if (seq !== epgSeq || workerDead) { resolve(); return undefined; }
              if (chunk.done) {
                unzip.push(new Uint8Array(0), true);
                finish();
                resolve();
                return undefined;
              }
              return new Promise(function (resChunk) {
                feedBytes(chunk.value, 0, function () { resChunk(reader.read().then(step)); });
              });
            }
            Promise.resolve(first).then(step)['catch'](reject);
          });
        });
      }

      /**
       * Основной путь для Samsung Tizen и ТВ без потокового DecompressionStream:
       * подаём в Gunzip микро-порциями по 4 КБ (8 КБ для plain XML) строго по 1 чанку на тик
       * с Idle Gate (пауза на ввод пульта и буферизацию видео).
       */
      function viaXhr() {
        if (seq !== epgSeq) return;
        workerDead = false;
        resetParser();
        var x = new XMLHttpRequest();
        epgXhr = x;
        x.open('GET', url, true);
        if (useCond && prevEpg) {
          try {
            if (prevEpg.etag) x.setRequestHeader('If-None-Match', prevEpg.etag);
            if (prevEpg.lastModified) x.setRequestHeader('If-Modified-Since', prevEpg.lastModified);
          } catch (eHdr) {}
        }
        x.responseType = 'arraybuffer';
        x.timeout = 180000;
        x.onerror = function () { if (epgXhr === x) failed(new Error('нет связи с сервером')); };
        x.ontimeout = function () { if (epgXhr === x) failed(new Error('сервер не отвечает')); };
        x.onabort = function () { if (epgXhr === x) epgXhr = null; };
        x.onload = function () {
          if (seq !== epgSeq) return;
          try {
            resEtag = x.getResponseHeader('ETag') || '';
            resLastMod = x.getResponseHeader('Last-Modified') || '';
          } catch (eRh) {}
          if (x.status === 304 && prevEpg) { handleNotModified(); return; }
          if (x.status < 200 || x.status >= 300 || !x.response) { failed(new Error('сервер ответил ' + x.status)); return; }
          var bytes = new Uint8Array(x.response), decoder = new window.TextDecoder('utf-8'), pos = 0;
          function onText(data, last) { appendText(decoder.decode(data, { stream: !last }), last); }
          function run(unzip) {
            var stepSize = unzip ? EPG_GZ_STEP : EPG_PLAIN_STEP;
            function next() {
              if (seq !== epgSeq || workerDead) { bytes = null; return; }
              if (epgShouldPause()) {
                epgTimer = setTimeout(function () { epgTimer = null; next(); }, epgPauseDelay());
                return;
              }
              try {
                var end = Math.min(bytes.length, pos + stepSize), last = end === bytes.length, part = bytes.subarray(pos, end);
                pos = end;
                if (unzip) unzip.push(part, last); else onText(part, last);
                drainText(last, function () {
                  if (seq !== epgSeq || workerDead) { bytes = null; return; }
                  if (last) { bytes = null; finish(); }
                  else epgTimer = setTimeout(function () { epgTimer = null; next(); }, epgPauseDelay());
                });
              } catch (e) { bytes = null; failed(e); }
            }
            next();
          }
          if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) { run(null); return; }
          loadScript('fflate.min.js', function () {
            if (seq !== epgSeq) return;
            if (!window.fflate) { failed(new Error('не удалось распаковать .gz')); return; }
            run(new window.fflate.Gunzip(onText));
          });
        };
        try { x.send(); } catch (e) { failed(e); }
      }

      resetParser();
      if (!window.fetch || !window.ReadableStream || !window.Promise) { viaXhr(); return; }
      var fetchOpts = {};
      if (typeof window.AbortController !== 'undefined') {
        epgAbort = new window.AbortController();
        fetchOpts.signal = epgAbort.signal;
      }
      if (useCond && prevEpg) {
        var hdrs = {};
        if (prevEpg.etag) hdrs['If-None-Match'] = prevEpg.etag;
        if (prevEpg.lastModified) hdrs['If-Modified-Since'] = prevEpg.lastModified;
        fetchOpts.headers = hdrs;
      }
      window.fetch(url, fetchOpts).then(function (res) {
        if (seq !== epgSeq || workerDead) return undefined;
        try {
          resEtag = (res.headers && res.headers.get('etag')) || '';
          resLastMod = (res.headers && res.headers.get('last-modified')) || '';
        } catch (eFh) {}
        if (res.status === 304 && prevEpg) { handleNotModified(); return undefined; }
        if (!res.ok) throw new Error('сервер ответил ' + res.status);
        var reader = res.body.getReader();
        return reader.read().then(function (first) {
          if (seq !== epgSeq || workerDead) return undefined;
          var gz = first.value && first.value[0] === 0x1f && first.value[1] === 0x8b;
          if (gz && !window.DecompressionStream) return unpackOldTv(reader, first);
          if (gz) {
            var pending = first, raw = reader;
            reader = new window.ReadableStream({
              pull: function (c) {
                if (pending) { var p = pending; pending = null; if (p.done) c.close(); else c.enqueue(p.value); return undefined; }
                return raw.read().then(function (x) { if (x.done) c.close(); else c.enqueue(x.value); });
              }
            }).pipeThrough(new window.DecompressionStream('gzip')).getReader();
            first = null;
          }
          var decoder = new window.TextDecoder('utf-8');
          function feedDecoded(bytes, offset, doneSlice) {
            if (seq !== epgSeq || workerDead) { doneSlice(); return; }
            if (epgShouldPause()) {
              epgTimer = setTimeout(function () { epgTimer = null; feedDecoded(bytes, offset, doneSlice); }, epgPauseDelay());
              return;
            }
            var end = Math.min(bytes.length, offset + EPG_PLAIN_STEP);
            appendText(decoder.decode(bytes.subarray(offset, end), { stream: true }), false);
            drainText(false, function () {
              if (end < bytes.length) {
                epgTimer = setTimeout(function () { epgTimer = null; feedDecoded(bytes, end, doneSlice); }, epgPauseDelay());
              } else {
                doneSlice();
              }
            });
          }
          function step(chunk) {
            if (seq !== epgSeq || workerDead) return undefined;
            if (chunk.done) { appendText(decoder.decode(), true); return finish(); }
            if (wJobId) {
              appendText(decoder.decode(chunk.value, { stream: true }), false);
              return reader.read().then(step);
            }
            return new Promise(function (r) {
              feedDecoded(chunk.value, 0, function () {
                epgTimer = setTimeout(function () { epgTimer = null; r(reader.read().then(step)); }, epgPauseDelay());
              });
            });
          }
          return first ? step(first) : reader.read().then(step);
        });
      })['catch'](function (err) {
        if (seq !== epgSeq || workerDead) return;
        if (useCond) { startUrl(url, urlIdx, useWorker, false); return; }
        if (count === 0) viaXhr(); else failed(err);
      });
    }
    tryUrl(0);
  }

  function epgResolveId(ch) {
    if (!S.epg || !ch) return '';
    if (ch.tvgId && (S.epg.byId[ch.tvgId] || (S.epg.idsMap && S.epg.idsMap[ch.tvgId]))) return ch.tvgId;
    var nid = S.epg.nameToId[key2(ch.tvgName || ch.name)] || S.epg.nameToId[key2(ch.name)] || '';
    if (nid && (S.epg.byId[nid] || (S.epg.idsMap && S.epg.idsMap[nid]))) return nid;
    return '';
  }

  function ensureChannelEpg(ch, cb) {
    var epgRef = S.epg;
    var id = epgResolveId(ch);
    if (!epgRef || !id) { if (cb) cb(null); return; }
    if (epgRef.byId[id]) { if (cb) cb(epgRef.byId[id]); return; }
    if (!epgRef.lazy || !epgRef.idsMap || !epgRef.idsMap[id]) { if (cb) cb(null); return; }
    var loading = epgRef.loading || (epgRef.loading = {});
    if (loading[id]) { if (cb) loading[id].push(cb); return; }
    loading[id] = cb ? [cb] : [];
    DB.getCh(epgChKey(epgRef.plId || S.activePl, id), function (arr) {
      var cbs = loading[id] || [];
      delete loading[id];
      if (S.epg !== epgRef) return;
      var rec = unpackChannelRecord(arr);
      if (rec) epgRef.byId[id] = rec;
      else delete epgRef.idsMap[id];
      for (var i = 0; i < cbs.length; i++) {
        try { cbs[i](rec); } catch (eCb) {}
      }
      if (rec) refreshEpgSoftly(id);
    });
  }

  /** Фоновая подгрузка поканального EPG в память, только когда открыт поиск. */
  function hydrateEpgForSearch() {
    if (!S.epg || !S.epg.lazy || !S.epg.idsMap) return;
    if (epgHydrateTimer) { clearTimeout(epgHydrateTimer); epgHydrateTimer = null; }
    var epgRef = S.epg, pending = [], id;
    for (id in epgRef.idsMap) if (Object.prototype.hasOwnProperty.call(epgRef.idsMap, id)) {
      if (!epgRef.byId[id]) pending.push(id);
    }
    if (!pending.length) { epgRef.lazy = false; return; }
    var idx = 0, loadedAny = false;
    function nextBatch() {
      epgHydrateTimer = null;
      if (S.epg !== epgRef || (S.zone !== 'search' && S.zone !== 'results')) return;
      if (idx >= pending.length) {
        epgRef.lazy = false;
        if (loadedAny && trim(Q.q)) { runSearch(); renderSearch(); }
        return;
      }
      var end = Math.min(pending.length, idx + 4), left = end - idx;
      for (var i = idx; i < end; i++) {
        (function (cid) {
          DB.getCh(epgChKey(epgRef.plId || S.activePl, cid), function (arr) {
            if (S.epg === epgRef) {
              var rec = unpackChannelRecord(arr);
              if (rec) { epgRef.byId[cid] = rec; loadedAny = true; }
            }
            left--;
            if (left <= 0) {
              if (loadedAny && trim(Q.q) && (S.zone === 'search' || S.zone === 'results')) { runSearch(); renderSearch(); }
              epgHydrateTimer = setTimeout(nextBatch, epgPauseDelay());
            }
          });
        })(pending[i]);
      }
      idx = end;
    }
    epgHydrateTimer = setTimeout(nextBatch, 120);
  }

  function epgFor(ch) {
    if (!S.epg || !ch) return null;
    var id = epgResolveId(ch);
    if (!id) return null;
    var base = S.epg.byId[id] || null;
    if (!base) {
      if (S.epg.lazy && S.epg.idsMap && S.epg.idsMap[id]) ensureChannelEpg(ch);
      return null;
    }
    var shift = ch.epgShiftMs || 0;
    if (!shift) return base;
    var cache = S.epg.shifted || (S.epg.shifted = {}), skey = id + '@' + shift;
    if (cache[skey]) return cache[skey];
    var ns = new Array(base.s.length), ne = new Array(base.e.length);
    for (var i = 0; i < base.s.length; i++) { ns[i] = base.s[i] + shift; ne[i] = base.e[i] + shift; }
    cache[skey] = { s: ns, e: ne, t: base.t, d: base.d };
    return cache[skey];
  }
  /** Номер передачи, идущей в момент t, или -1. */
  function progAt(e, t) {
    var lo = 0, hi = e.s.length - 1, found = -1;
    while (lo <= hi) { var mid = (lo + hi) >> 1; if (e.s[mid] <= t) { found = mid; lo = mid + 1; } else hi = mid - 1; }
    return found >= 0 && e.e[found] > t ? found : -1;
  }

  /** Описание текущей передачи из <desc> — если оно есть в загруженной программе. */
  function descAt(e, i) { return e && e.d && e.d[i] ? e.d[i] : ''; }
  function hasEpgSource() { return epgCandidateUrls().length > 0; }

  // ---------- меню и списки ----------
  function favList() { return S.channels.filter(function (c) { return S.favs[c.url]; }); }
  function recentList() {
    var out = [], now = Date.now(), kept = [];
    for (var i = 0; i < S.recent.length; i++) {
      var r = S.recent[i];
      if (!r || now - r.t > 7 * DAY) continue;
      kept.push(r);
      var ch = findByUrl(r.url);
      if (ch) out.push(ch);
    }
    if (kept.length !== S.recent.length) { S.recent = kept; save('recent', kept); }
    return out;
  }
  function addRecent(ch) {
    var out = [{ url: ch.url, t: Date.now() }];
    for (var i = 0; i < S.recent.length && out.length < 20; i++) if (S.recent[i].url !== ch.url) out.push(S.recent[i]);
    S.recent = out;
    save('recent', out);
    // Обновляем список «Недавние» в меню точечно, без пересборки всех групп
    for (var j = 0; j < S.menu.length; j++) {
      if (S.menu[j].id === 'recent') { S.menu[j].list = recentList(); break; }
    }
  }
  function listOf(id) {
    if (id === 'all') return S.channels;
    if (id === 'fav') return favList();
    if (id === 'recent') return recentList();
    for (var i = 0; i < S.menu.length; i++) if (S.menu[i].id === id) return S.menu[i].list || null;
    return null;
  }

  /** Меню гида: Избранное, Недавние, Все каналы, затем группы плейлиста (поиск вынесен в шапку). */
  var TOP = 3; // сколько пунктов закреплено сверху
  function buildMenu() {
    var menu = [
      { id: 'fav', title: 'Избранное', icon: 'star', list: favList() },
      { id: 'recent', title: 'Недавние', icon: 'history', list: recentList(), isNew: 'recent' },
      { id: 'all', title: 'Все каналы', icon: 'tv', list: S.channels }
    ];
    var seen = {}, order = [];
    S.channels.forEach(function (c) {
      if (!seen[c.group]) { seen[c.group] = { id: 'g:' + c.group, title: c.group, _norm: norm(c.group), icon: 'folder', list: [] }; order.push(seen[c.group]); }
      seen[c.group].list.push(c);
    });
    S.menu = menu.concat(order);
    if (!listOf(S.menuId)) S.menuId = 'all';
  }
  function menuIndex(id) {
    for (var i = 0; i < S.menu.length; i++) if (S.menu[i].id === id) return i;
    return 0;
  }
  function menuTitle(id) { var m = S.menu[menuIndex(id)]; return m ? m.title : 'Все каналы'; }
  function inGuide() { return S.zone === 'groups' || S.zone === 'channels' || S.zone === 'epg' || S.zone === 'date' || S.zone === 'head'; }

  /**
   * В списках показываем только строки вокруг выбранной — тысячу узлов телевизор не потянет.
   * Пока выбор двигают пультом, он держится на заданном месте (lead); колесо мыши прокручивает список, не трогая выбор.
   */
  var tops = {}, seenSel = {};
  function winTop(name, sel, total, visible, stamp, lead) {
    var key = sel + '|' + stamp;
    if (seenSel[name] !== key) {
      seenSel[name] = key;
      var top = tops[name] || 0;
      if (lead === undefined) { if (sel < top) top = sel; else if (sel >= top + visible) top = sel - visible + 1; }
      else top = sel - lead;
      tops[name] = top;
    }
    tops[name] = Math.max(0, Math.min(tops[name] || 0, total - visible));
    return tops[name];
  }
  function svg(name, cl) {
    return '<svg class="ic' + (cl ? ' ' + cl : '') + (name === 'star-filled' || name === 'play-filled' ? ' fill' : '') + (name === 'playing' ? ' thick' : '') +
      '" viewBox="0 0 24 24"><path d="' + ICON[name] + '"/></svg>';
  }
  /** Буквы вместо логотипа: первые буквы слов названия («Россия К» → «РК», «5 канал» → «5К»), не больше трёх. */
  function initials(name) {
    var words = String(name).split(/[^0-9A-Za-zА-Яа-яЁё]+/), out = '';
    for (var i = 0; i < words.length && out.length < 3; i++) if (words[i]) out += /^\d+$/.test(words[i]) ? words[i].substr(0, 3 - out.length) : words[i].charAt(0);
    if (out.length === 1 && words[0] && words[0].length > 1 && !/^\d/.test(words[0])) out = words[0].substr(0, 2);
    return (out || '•').toUpperCase();
  }
  function chQualityBadge(name) {
    var s = String(name || '');
    if (/\b(4K|UHD|2160)\b/i.test(s)) return '4K';
    if (/\b(HD|FHD|1080)\b/i.test(s)) return 'HD';
    return '';
  }
  /** Кэш успешных и битых логотипов: не перезапрашиваем битые URL и не мигаем при рециклинге DOM. */
  var loadedLogos = {}, badLogos = {}, logoCacheSize = 0;
  function markLogoLoaded(url) {
    if (!url || loadedLogos[url]) return;
    if (logoCacheSize >= 4000) { loadedLogos = {}; badLogos = {}; logoCacheSize = 0; }
    loadedLogos[url] = 1; logoCacheSize++;
  }
  function markLogoBad(url) {
    if (!url || badLogos[url]) return;
    if (logoCacheSize >= 4000) { loadedLogos = {}; badLogos = {}; logoCacheSize = 0; }
    badLogos[url] = 1; logoCacheSize++;
  }
  window.__iptvLogoOk = function (img) {
    if (!img) return;
    var src = img.getAttribute('data-src') || img.src || '';
    var p = img.parentNode;
    if (img.naturalWidth > 0) {
      markLogoLoaded(src);
      img.style.opacity = '1';
      if (p) { cls(p, 'loading', false); cls(p, 'err', false); cls(p, 'has', true); }
    } else {
      markLogoBad(src);
      img.style.display = 'none';
      if (p) { cls(p, 'loading', false); cls(p, 'has', false); cls(p, 'err', true); }
    }
  };
  window.__iptvLogoErr = function (img) {
    if (!img) return;
    var src = img.getAttribute('data-src') || img.src || '';
    var p = img.parentNode;
    markLogoBad(src);
    img.style.display = 'none';
    if (p) { cls(p, 'loading', false); cls(p, 'has', false); cls(p, 'err', true); }
  };
  function chInitials(ch) {
    if (!ch) return '•';
    if (!ch._init) ch._init = initials(ch.name);
    return ch._init;
  }
  /** Логотип: буквы на нейтральной плитке (в OSD без подложки, заглушка только при ошибке загрузки). */
  function logoHtml(ch, cl) {
    var url = ch && ch.logo ? ch.logo : '';
    var init = esc(chInitials(ch));
    if (!url || badLogos[url]) {
      return '<span class="logo' + (cl ? ' ' + cl : '') + ' err"><b>' + init + '</b></span>';
    }
    if (loadedLogos[url]) {
      return '<span class="logo' + (cl ? ' ' + cl : '') + ' has"><b>' + init + '</b><img src="' + esc(url) + '" data-src="' + esc(url) + '" alt="" style="opacity:1" onerror="window.__iptvLogoErr(this)"></span>';
    }
    return '<span class="logo' + (cl ? ' ' + cl : '') + ' loading"><b>' + init + '</b>' +
      '<img src="' + esc(url) + '" data-src="' + esc(url) + '" alt="" style="opacity:0" onload="window.__iptvLogoOk(this)" onerror="window.__iptvLogoErr(this)"></span>';
  }
  function createLogoNode(cl, onHas) {
    var span = document.createElement('span');
    span.className = 'logo' + (cl ? ' ' + cl : '');
    var b = document.createElement('b');
    var img = document.createElement('img');
    img.alt = '';
    img.style.display = 'none';
    img.onload = function () {
      var u = img._url || '';
      if (!u || img._url !== span._logoUrl) return;
      if (img.naturalWidth > 0) {
        markLogoLoaded(u);
        img.style.opacity = '1';
        cls(span, 'has', true);
        if (onHas) onHas(true);
      } else {
        markLogoBad(u);
        img.style.display = 'none';
        cls(span, 'has', false);
        if (onHas) onHas(false);
      }
    };
    img.onerror = function () {
      var u = img._url || '';
      if (u) markLogoBad(u);
      if (img._url !== span._logoUrl) return;
      img.style.display = 'none';
      cls(span, 'has', false);
      if (onHas) onHas(false);
    };
    span.appendChild(b);
    span.appendChild(img);
    span._b = b;
    span._img = img;
    span._baseCls = 'logo' + (cl ? ' ' + cl : '');
    span._onHas = onHas || null;
    span._logoKey = '';
    span._logoUrl = '';
    return span;
  }
  function bindLogoNode(span, ch) {
    var init = chInitials(ch), url = ch && ch.logo ? ch.logo : '';
    var bad = !url || !!badLogos[url], loaded = !bad && !!loadedLogos[url];
    var key = init + '|' + (bad ? '' : url) + '|' + (loaded ? '1' : '0');
    if (span._logoKey === key) return;
    span._logoKey = key;
    span._logoUrl = bad ? '' : url;
    if (span._b.textContent !== init) span._b.textContent = init;
    var img = span._img;
    if (bad) {
      span.className = span._baseCls;
      img.style.display = 'none';
      img._url = '';
      if (span._onHas) span._onHas(false);
      return;
    }
    if (loaded) {
      span.className = span._baseCls + ' has';
      img.style.display = '';
      img.style.opacity = '1';
      if (img._url !== url) { img._url = url; img.src = url; }
      if (span._onHas) span._onHas(true);
    } else {
      span.className = span._baseCls;
      img.style.display = '';
      img.style.opacity = '0';
      if (img._url !== url) { img._url = url; img.src = url; }
      if (span._onHas) span._onHas(false);
    }
  }
  function bar(from, to, now, cl) {
    return '<span class="bar' + (cl ? ' ' + cl : '') + '"><i style="width:' + Math.max(0, Math.min(100, Math.round((now - from) * 100 / Math.max(1, to - from)))) + '%"></i></span>';
  }
  function numText(n) { return String(n); }

  // ---------- подсказки кнопок ----------
  var ARROW = { l: 'chevron-left', r: 'chevron-right', u: 'chevron-up', d: 'chevron-down' };
  /** Кнопка пульта (круглая OK и стрелки, овальные пары и текст). */
  function cap(k) {
    if (k === 'ok') return '<b class="cap round">OK</b>';
    if (k === 'hold') return '<i class="hold">удерж.</i><b class="cap round ring">OK</b>';
    if (k === 'back') return '<b class="cap">Назад</b>';
    if (ARROW[k]) return '<b class="cap round">' + svg(ARROW[k]) + '</b>';
    if (k === 'lr') return '<b class="cap pair">' + svg('chevron-left') + svg('chevron-right') + '</b>';
    if (k === 'ud') return '<b class="cap pair">' + svg('chevron-up') + svg('chevron-down') + '</b>';
    return '<b class="cap">' + k + '</b>';
  }
  /** Подсказка «кнопка — что она делает». С действием её можно нажать указкой. */
  function hint(k, label, action) {
    return '<span class="h"' + (action ? ' data-a="' + action + '"' : '') + '>' + cap(k) + label + '</span>';
  }

  // ---------- тосты ----------
  var T = { timer: null, action: null };
  var TOAST_ICON = { ok: 'check', err: 'alert', warn: 'warning', fav: 'star-filled' };
  /** Уведомление на 3 с; с действием («Вернуть») или предупреждение — 6 с. Новое заменяет старое. */
  function toast(text, kind, action, ms) {
    var el = $('toast');
    T.action = action || null;
    el.className = 'on' + (kind ? ' ' + kind : '');
    el.innerHTML = (kind === 'wait' ? '<span class="spin"></span>' : TOAST_ICON[kind] ? svg(TOAST_ICON[kind]) : '') + '<span class="tx">' + esc(text) +
      (action ? ' · OK — ' + esc(action.label.toLowerCase()) : '') + '</span>';
    clearTimeout(T.timer);
    T.timer = setTimeout(hideToast, ms || (action ? 6000 : 3000));
  }
  function hideToast() {
    clearTimeout(T.timer);
    var a = T.action;
    T.action = null;
    cls($('toast'), 'on', false);
    if (a && a.expire) a.expire();
  }
  function toastAct() {
    var a = T.action;
    if (!a) return false;
    T.action = null;
    clearTimeout(T.timer);
    cls($('toast'), 'on', false);
    a.fn();
    return true;
  }

  // ---------- диалоги ----------
  var D = { buttons: [], i: 0, back: 'play', onBack: null, busy: false };
  /** Диалог: заголовок, текст и кнопки вида { t: надпись, a: функция, danger, primary }. Фокус заперт на кнопках. */
  function openDialog(o) {
    if (S.zone !== 'dialog') D.back = S.zone;
    D.buttons = o.buttons; D.i = o.focus || 0; D.onBack = o.onBack || null; D.busy = false;
    S.zone = 'dialog';
    $('dialog').innerHTML = '<div class="dbox" role="dialog" aria-modal="true" aria-labelledby="dTitle"><div id="dTitle" class="dt">' + esc(o.title) + '</div>' +
      '<div class="dx">' + esc(o.text) + '</div>' + (o.progress ? '<div class="dbar"><i id="dFill"></i></div>' : '') + '<div class="btns" id="dButtons"></div></div>';
    show('dialog', true);
    renderDialog();
  }
  function renderDialog() {
    var html = '';
    for (var i = 0; i < D.buttons.length; i++) {
      var b = D.buttons[i];
      html += '<div class="btn' + (b.danger ? ' danger' : '') + (b.primary ? ' primary' : '') + (i === D.i ? ' sel' : '') + '" data-z="dialog" data-i="' + i + '">' +
        (b.icon ? svg(b.icon) : '') + esc(b.t) + '</div>';
    }
    $('dButtons').innerHTML = html;
  }
  function closeDialog() {
    show('dialog', false);
    S.zone = D.back;
    if (S.zone === 'play') showInfo();
    renderZone();
  }
  function keyDialog(code) {
    if (D.busy) return;
    if (code === KEY.LEFT || code === KEY.UP) D.i = Math.max(0, D.i - 1);
    else if (code === KEY.RIGHT || code === KEY.DOWN) D.i = Math.min(D.buttons.length - 1, D.i + 1);
    else if (code === KEY.ENTER) { var b = D.buttons[D.i]; if (b) b.a(); return; }
    renderDialog();
  }
  function confirmDialog(title, text, onYes) {
    openDialog({ title: title, text: text, focus: 1, buttons: [
      { t: 'Удалить', danger: true, icon: 'trash', a: function () { closeDialog(); onYes(); } },
      { t: 'Отмена', a: closeDialog }] });
  }

  // ---------- всплывающее меню: плейлисты (G1), действия с каналом (G3), удержание OK в настройках ----------
  var M = { items: [], i: 0, back: 'play', title: '' };
  function openPop(zone, title, items, pos, focus) {
    if (S.zone !== 'ctx' && S.zone !== 'plm') M.back = S.zone;
    M.items = items; M.title = title;
    M.i = focus || 0;
    while (M.items[M.i] && (M.items[M.i].sep || M.items[M.i].off) && M.i < M.items.length - 1) M.i++;
    S.zone = zone;
    var el = $('pop');
    el.style.left = pos.x + 'px'; el.style.top = pos.y + 'px';
    cls(el, 'at', !!pos.cursor);
    show('pop', true);
    renderPop();
    renderHints();
    if (pos.cursor) {
      // У курсора указки: не даём меню уйти за край экрана
      var w = el.offsetWidth, h = el.offsetHeight, W = stageW(), H = stageH();
      el.style.left = Math.max(8, Math.min(pos.x, W - w - 8)) + 'px';
      el.style.top = Math.max(8, Math.min(pos.y, H - h - 8)) + 'px';
    }
  }
  function renderPop() {
    var html = M.title ? '<div class="ph">' + esc(M.title) + '</div>' : '';
    for (var i = 0; i < M.items.length; i++) {
      var it = M.items[i];
      if (it.sep) { html += '<div class="psep"></div>'; continue; }
      html += '<div class="pi' + (i === M.i ? ' sel' : '') + (it.danger ? ' danger' : '') + (it.off ? ' off' : '') + '" data-z="' + S.zone + '" data-i="' + i + '">' +
        (it.icon ? svg(it.icon) : '<span class="ic"></span>') + '<span class="t">' + esc(it.t) + (it.sub ? '<small>' + esc(it.sub) + '</small>' : '') + '</span>' +
        (it.tog !== undefined ? '<span class="sw' + (it.tog ? ' on' : '') + '"><i></i></span>' : '') +
        (it.key ? '<span class="pk">' + it.key + '</span>' : '') + '</div>';
    }
    $('pop').innerHTML = html;
  }
  function closePop(silent) {
    show('pop', false);
    S.zone = M.back;
    if (!silent) renderZone();
  }
  function keyPop(code) {
    var i = M.i, step = code === KEY.UP ? -1 : code === KEY.DOWN ? 1 : 0;
    if (step) {
      // без круга; разделители и недоступные пункты пропускаются
      for (i += step; i >= 0 && i < M.items.length; i += step) if (!M.items[i].sep && !M.items[i].off) { M.i = i; break; }
      renderPop();
    } else if (code === KEY.ENTER) popChoose();
  }
  function popChoose() {
    var it = M.items[M.i];
    if (!it || it.sep || it.off) return;
    if (it.keep) { it.a(); renderPop(); return; }
    closePop(true);
    it.a();
    if (!shown('pop')) renderZone();
  }

  function openPlaylistMenu(pos) {
    var items = S.playlists.map(function (p) {
      var bad = !!p.lastError && p.id !== S.activePl;
      return { t: p.name, sub: bad ? 'не загрузился' : p.count ? chCount(p.count) : '', icon: p.id === S.activePl ? 'check' : '', off: bad,
        a: function () { if (p.id !== S.activePl) activatePlaylist(p, function (ok) { if (ok && inGuide()) openGuide(); }); } };
    });
    var cur = 0;
    for (var i = 0; i < S.playlists.length; i++) if (S.playlists[i].id === S.activePl) cur = i;
    items.push({ sep: true });
    items.push({ t: 'Управлять плейлистами', icon: 'settings', a: function () { openSetup('playlists', true); } });
    markSeenLater('playlists');
    openPop('plm', '', items, pos || { x: 96, y: 136 }, cur);
  }

  /** Меню действий с каналом. from — откуда открыто: guide | play | results. */
  function openChannelMenu(ch, pos, from) {
    if (!ch) return;
    var fav = !!S.favs[ch.url], items = [
      { t: 'Смотреть', icon: 'play', key: 'OK', a: function () { tuneTo(ch, from === 'guide' ? S.list : null, from === 'guide' ? S.menuId : 'all'); } },
      { t: fav ? 'Убрать из избранного' : 'Добавить в избранное', icon: fav ? 'star-filled' : 'star', key: 'зелёная', a: function () { toggleFav(ch); } }];
    if (epgFor(ch)) items.push({ t: 'Программа канала', icon: 'guide', key: '▶', a: function () { showProgramme(ch); } });
    if (S.cur && S.cur.url === ch.url) items.push({ t: 'Параметры потока', icon: 'frame', a: function () { openStreamOptions(pos); } });
    openPop('ctx', ch.name + ' · ' + numText(ch.number), items, pos || { x: 1080, y: 380 }, 0);
  }

  // ---------- гид: меню · каналы · подробности (монохром Lampa) ----------
  var GROUP_ROWS = 8, PITCH = 244;
  var progKey = '';

  function menuRow(i) {
    var m = S.menu[i], n = m.list ? m.list.length : 0, here = S.cur && m.id === 'g:' + S.cur.group;
    return '<div role="option" aria-selected="' + (m.id === S.menuId) + '" data-z="groups" data-i="' + i + '" class="mi' + (i === S.gi && S.zone === 'groups' ? ' sel' : '') +
      (m.id === S.menuId ? ' act' : '') + '" title="' + esc(m.title) + '">' + svg(m.icon) + '<span class="t">' + esc(m.title) + (m.isNew ? newTag(m.isNew) : '') + '</span>' +
      (here ? '<span class="dot"></span>' : '') + '<span class="n">' + n + '</span></div>';
  }

  function renderMenu() {
    var n = S.menu.length - TOP, html = '', i;
    for (i = 0; i < TOP; i++) html += menuRow(i);
    if (n > 0) {
      var sel = S.gi >= TOP ? S.gi - TOP : Math.max(0, menuIndex(S.menuId) - TOP);
      var start = winTop('g', Math.min(sel, n - 1), n, Math.min(GROUP_ROWS, n), n + ':' + S.gi);
      html += '<div class="sep"></div>';
      for (i = start; i < Math.min(n, start + GROUP_ROWS); i++) html += menuRow(TOP + i);
    }
    $('gmenu').innerHTML = html;
  }

  function emptyState(icon, title, text, buttons) {
    var b = '';
    if (buttons) for (var i = 0; i < buttons.length; i++) b += '<span class="btn' + (buttons[i].primary ? ' primary' : '') + (buttons[i].sel ? ' sel' : '') + '" data-a="' + buttons[i].a + '">' + buttons[i].t + '</span>';
    return '<div class="state">' + svg(icon, 'big') + '<div class="st">' + title + '</div><div class="sx">' + text + '</div>' + (b ? '<div class="btns">' + b + '</div>' : '') + '</div>';
  }
  function emptyChannels() {
    if (S.menuId === 'fav') return emptyState('star', 'В избранном пока пусто', 'Удержите OK на канале или нажмите зелёную кнопку, чтобы добавить его сюда.');
    if (S.menuId === 'recent') return emptyState('history', 'Здесь появятся каналы, которые вы смотрели', 'Последние 7 дней, до 20 каналов.');
    return emptyState('alert', 'В плейлисте нет каналов', 'Ссылка открылась, но в файле нет ни одного канала. Проверьте ссылку у провайдера.',
      [{ t: 'Изменить ссылку', a: 'editlink', primary: true }, { t: 'Обновить', a: 'refresh' }]);
  }

  // ---------- пулы переиспользования DOM-узлов гида ----------
  var headKey = '', hintsKey = '';
  var TILE_POOL = null, DET_POOL = null;

  function ensureTilePool() {
    if (TILE_POOL) return TILE_POOL;
    var box = $('gchs'), slots = [];
    for (var s = 0; s < 5; s++) {
      var el = document.createElement('div');
      el.setAttribute('role', 'option');
      el.setAttribute('data-z', 'channels');
      var no = document.createElement('span');
      var twrap = document.createElement('span');
      twrap.className = 'twrap';
      var tile = document.createElement('span');
      tile.className = 'tile';
      var logo = (function (tEl) {
        return createLogoNode('tl', function (hasLogo) { cls(tEl, 'has-logo', hasLogo); });
      })(tile);
      var nm = document.createElement('span');
      nm.className = 'nm';
      var bd = document.createElement('span');
      bd.className = 'bd';
      tile.appendChild(logo);
      tile.appendChild(nm);
      tile.appendChild(bd);
      twrap.appendChild(tile);
      el.appendChild(no);
      el.appendChild(twrap);
      slots.push({ el: el, no: no, tile: tile, logo: logo, nm: nm, bd: bd, fav: null });
    }
    var fadeT = document.createElement('div'); fadeT.className = 'fade t';
    var fadeB = document.createElement('div'); fadeB.className = 'fade b';
    var empty = document.createElement('div'); empty.style.display = 'none';
    box.innerHTML = '';
    for (var i = 0; i < slots.length; i++) box.appendChild(slots[i].el);
    box.appendChild(fadeT);
    box.appendChild(fadeB);
    box.appendChild(empty);
    TILE_POOL = { slots: slots, fadeT: fadeT, fadeB: fadeB, empty: empty, emptyHtml: '' };
    return TILE_POOL;
  }

  /** Плитки каналов: фокус стоит на второй позиции, список двигается под ним. В DOM — не больше пяти плиток. */
  function renderTiles() {
    var n = S.list.length, focus = S.zone === 'channels', pool = ensureTilePool(), i;
    if (!n) {
      for (i = 0; i < pool.slots.length; i++) pool.slots[i].el.style.display = 'none';
      pool.fadeT.style.display = 'none';
      pool.fadeB.style.display = 'none';
      var eh = emptyChannels();
      if (pool.emptyHtml !== eh) { pool.empty.innerHTML = eh; pool.emptyHtml = eh; }
      pool.empty.style.display = '';
      return;
    }
    pool.empty.style.display = 'none';
    pool.fadeT.style.display = '';
    pool.fadeB.style.display = '';
    var from = Math.max(0, S.ci - 1), to = Math.min(n - 1, S.ci + (S.ci === 0 ? 3 : 2));
    for (var s = 0; s < pool.slots.length; s++) {
      var idx = from + s, slot = pool.slots[s];
      if (idx > to) { slot.el.style.display = 'none'; continue; }
      var c = S.list[idx], cur = S.cur && c.url === S.cur.url, fav = !!S.favs[c.url];
      var y = S.ci === 0 ? 4 + idx * PITCH : 132 + (idx - S.ci) * PITCH;
      slot.el.style.display = '';
      slot.el.style.top = y + 'px';
      slot.el.setAttribute('aria-selected', idx === S.ci ? 'true' : 'false');
      slot.el.setAttribute('data-i', String(idx));
      slot.el.className = 'trow' + (idx === S.ci ? ' cur' : '') + (idx === S.ci && focus ? ' sel' : '') + (cur ? ' play' : '');
      slot.no.className = 'no' + (c.number > 9999 ? ' n5' : c.number > 999 ? ' n4' : '');
      var nt = numText(c.number);
      if (slot.no.textContent !== nt) slot.no.textContent = nt;
      bindLogoNode(slot.logo, c);
      if (slot.nm.textContent !== c.name) slot.nm.textContent = c.name;
      if (slot.fav !== fav) { slot.fav = fav; slot.bd.innerHTML = fav ? svg('star-filled') : ''; }
    }
  }

  /** Строка канала (поиск, ввод номера). */
  function chRow(c, i, zone, sel, opt) {
    var now = Date.now(), e = epgFor(c), p = e ? progAt(e, now) : -1, cur = S.cur && c.url === S.cur.url, fav = !!S.favs[c.url];
    opt = opt || {};
    return '<div role="option" aria-selected="' + !!sel + '" data-z="' + zone + '" data-i="' + i + '" class="ch' + (sel ? ' sel' : '') + (opt.act ? ' act' : '') + (cur ? ' play' : '') + '">' +
      '<span class="no">' + (opt.no || c.number) + '</span>' + logoHtml(c) +
      '<span class="tx"><span class="nm">' + (opt.name || esc(c.name)) + '</span><span class="sub' + (p < 0 && !opt.sub ? ' none' : '') + '">' +
      (opt.sub || (p >= 0 ? esc(e.t[p]) : S.epg ? 'Нет телепрограммы' : esc(c.group))) + '</span>' + (p >= 0 && !opt.nobar ? bar(e.s[p], e.e[p], now, cur ? 'lv' : '') : '') + '</span>' +
      '<span class="tail">' + (fav ? svg('star-filled') : '') + '</span></div>';
  }

  /** Дни, за которые у канала есть программа. */
  function daysOf(e) {
    var out = [], last = -1;
    for (var i = 0; i < e.s.length; i++) {
      var d = dayStart(e.s[i]);
      if (d !== last) { if (out.indexOf(d) < 0) out.push(d); last = d; }
    }
    return out.sort(function (a, b) { return a - b; });
  }

  /** Передачи канала за выбранный день. Возвращает false, если программы нет. */
  function loadProg(ch, day) {
    var e = ch ? epgFor(ch) : null, now = Date.now();
    S.epgCh = ch || null;
    S.prog = []; S.pi = 0; S.days = [];
    if (!e || !e.s.length) return false;
    S.days = daysOf(e);
    if (!S.days.length) return false;
    if (day === undefined || S.days.indexOf(day) < 0) day = S.days.indexOf(dayStart(now)) >= 0 ? dayStart(now) : S.days[S.days.length - 1];
    S.day = day;
    var from = ch.catchupDays ? now - ch.catchupDays * DAY : Infinity;
    var lo = 0, hi = e.s.length - 1, first = e.s.length;
    while (lo <= hi) { var mid = (lo + hi) >> 1; if (e.s[mid] >= day) { first = mid; hi = mid - 1; } else lo = mid + 1; }
    var nextDayBound = day + 25 * 3600000;
    for (var i = first; i < e.s.length && e.s[i] < nextDayBound; i++) {
      if (dayStart(e.s[i]) !== day) break;
      if (e.s[i] <= now && e.e[i] > now) S.pi = S.prog.length;
      if (S.arch && S.cur === ch && S.arch.s === e.s[i]) S.pi = S.prog.length;
      S.prog.push({ s: e.s[i], e: e.e[i], t: e.t[i] || 'Без названия', d: descAt(e, i), arch: !!ch.catchupDays && e.s[i] >= from && e.e[i] <= now });
    }
    return S.prog.length > 0;
  }

  /** Подробности следуют за выбранным каналом — программу видно, ещё не заходя в неё. */
  function syncEpg() {
    if (S.zone === 'epg' || S.zone === 'date') return;
    if ((S.zone === 'ctx' || S.zone === 'plm' || S.zone === 'dialog') && S.epgCh) return;
    var ch = S.list[S.ci] || S.cur;
    var id = ch ? epgResolveId(ch) : '';
    var hasLoaded = !!(id && S.epg && S.epg.byId[id]);
    var key = !ch ? '' : ch.url + '|' + (S.epg ? S.epg.updated : 0) + '|' + (hasLoaded ? 1 : 0) + '|' + (S.arch && S.cur === ch ? S.arch.s : 0) + '|' + Math.floor(Date.now() / MIN);
    if (key === progKey) return;
    progKey = key;
    loadProg(ch);
  }

  function createProgRowNode() {
    var el = document.createElement('div');
    el.setAttribute('role', 'option');
    el.setAttribute('data-z', 'epg');
    var tm = document.createElement('span'); tm.className = 'tm';
    var ico = document.createElement('span'); ico.className = 'ico';
    var tt = document.createElement('span'); tt.className = 'tt';
    var t1 = document.createElement('span'); t1.className = 't1';
    var barWrap = document.createElement('span'); barWrap.className = 'bar lv';
    var barFill = document.createElement('i'); barWrap.appendChild(barFill);
    var ds = document.createElement('span'); ds.className = 'ds';
    tt.appendChild(t1); tt.appendChild(barWrap); tt.appendChild(ds);
    el.appendChild(tm); el.appendChild(ico); el.appendChild(tt);
    return { el: el, tm: tm, ico: ico, t1: t1, barWrap: barWrap, barFill: barFill, ds: ds, icoType: '' };
  }
  function ensureDetPool(need) {
    var box = $('gdet');
    if (!DET_POOL) {
      var nowDiv = document.createElement('div'); nowDiv.className = 'now';
      var badge = document.createElement('span'); badge.className = 'badge';
      var qBadge = document.createElement('span'); qBadge.className = 'badge hd';
      var nowT = document.createElement('span'); nowT.className = 't';
      nowDiv.appendChild(badge); nowDiv.appendChild(qBadge); nowDiv.appendChild(nowT);
      var nameDiv = document.createElement('div'); nameDiv.className = 'name';
      var dateDiv = document.createElement('div'); dateDiv.className = 'date'; dateDiv.setAttribute('data-z', 'date'); dateDiv.setAttribute('data-i', '0');
      var newline = document.createElement('div'); newline.className = 'newline';
      var empty = document.createElement('div'); empty.style.display = 'none';
      var prs = document.createElement('div'); prs.className = 'prs'; prs.setAttribute('role', 'listbox');
      var fadeB = document.createElement('div'); fadeB.className = 'fade b';
      box.innerHTML = '';
      box.appendChild(nowDiv);
      box.appendChild(nameDiv);
      box.appendChild(dateDiv);
      box.appendChild(newline);
      box.appendChild(empty);
      box.appendChild(prs);
      box.appendChild(fadeB);
      DET_POOL = {
        nowDiv: nowDiv, badge: badge, qBadge: qBadge, nowT: nowT, nameDiv: nameDiv,
        dateDiv: dateDiv, newline: newline, empty: empty, prs: prs, fadeB: fadeB,
        rows: [], dateKey: '', emptyHtml: ''
      };
    }
    while (DET_POOL.rows.length < need) {
      var r = createProgRowNode();
      DET_POOL.rows.push(r);
      DET_POOL.prs.appendChild(r.el);
    }
    return DET_POOL;
  }

  function renderDetails() {
    var ch = S.epgCh, n = S.prog.length, now = Date.now(), inEpg = S.zone === 'epg';
    var box = $('gdet');
    if (!ch) {
      if (DET_POOL) {
        DET_POOL.nowDiv.style.display = DET_POOL.nameDiv.style.display =
          DET_POOL.dateDiv.style.display = DET_POOL.newline.style.display = DET_POOL.empty.style.display =
          DET_POOL.prs.style.display = DET_POOL.fadeB.style.display = 'none';
      } else box.innerHTML = '';
      return;
    }
    var visible = 6;
    var start = n ? winTop('p', S.pi, n, Math.min(visible, n), ch.url + ':' + S.day + ':' + inEpg, 1) : 0;
    if (n) {
      var descLen = 0, chkEnd = Math.min(n, start + visible), cIdx;
      for (cIdx = start; cIdx < chkEnd; cIdx++) {
        var cp = S.prog[cIdx];
        if (cp && cp.s <= now && cp.e > now && cp.d) { descLen = cp.d.length; break; }
      }
      if (descLen > 0) {
        visible = descLen > 60 ? 4 : 5;
        start = winTop('p', S.pi, n, Math.min(visible, n), ch.url + ':' + S.day + ':' + inEpg, 1);
      }
    }
    var need = n ? Math.max(0, Math.min(n, start + visible) - start) : 0;
    var pool = ensureDetPool(need), e = epgFor(ch), p = e ? progAt(e, now) : -1;

    pool.nowDiv.style.display = '';
    pool.nameDiv.style.display = '';
    if (ch.catchupDays) {
      pool.badge.style.display = '';
      if (pool.badge.textContent !== 'A') pool.badge.textContent = 'A';
      pool.badge.title = 'Архив · ' + ch.catchupDays + ' дн';
    } else pool.badge.style.display = 'none';
    var qb = chQualityBadge(ch.name);
    if (qb) {
      pool.qBadge.style.display = '';
      if (pool.qBadge.textContent !== qb) pool.qBadge.textContent = qb;
    } else pool.qBadge.style.display = 'none';
    var nt = p >= 0 ? e.t[p] : ch.group;
    if (pool.nowT.textContent !== nt) pool.nowT.textContent = nt;
    if (pool.nameDiv.textContent !== ch.name) pool.nameDiv.textContent = ch.name;

    if (!n) {
      pool.dateDiv.style.display = 'none';
      pool.newline.style.display = 'none';
      pool.prs.style.display = 'none';
      pool.fadeB.style.display = 'none';
      var chPending = !!(S.epg && S.epg.lazy && epgResolveId(ch));
      var eh = (epgBusy || chPending) ? '<div class="status"><span class="spin"></span>' + esc(S.epgStatus || 'Загружаю программу…') + '</div>'
        : S.epg || hasEpgSource() ? emptyState('guide', 'Для этого канала телепрограммы нет', 'Провайдер не передаёт расписание. Канал можно смотреть.')
        : emptyState('guide', 'Телепрограммы нет', 'В плейлисте нет ссылки на телепрограмму. Её можно указать в настройках плейлиста.');
      if (pool.emptyHtml !== eh) { pool.empty.innerHTML = eh; pool.emptyHtml = eh; }
      pool.empty.style.display = '';
      return;
    }

    pool.empty.style.display = 'none';
    pool.prs.style.display = '';
    pool.fadeB.style.display = '';
    var di = S.days.indexOf(S.day), dsel = S.zone === 'date';
    pool.dateDiv.style.display = '';
    var dkey = S.day + '|' + di + '|' + S.days.length + '|' + (dsel ? 1 : 0) + '|' + dayStart(now);
    if (pool.dateKey !== dkey) {
      pool.dateKey = dkey;
      pool.dateDiv.className = 'date' + (dsel ? ' sel' : '');
      pool.dateDiv.innerHTML = svg('chevron-left', dsel && di > 0 ? '' : 'ph') + '<span>' + dayTitle(S.day, now) + '</span>' + svg('chevron-right', dsel && di < S.days.length - 1 ? '' : 'ph');
    }
    var curP = S.prog[S.pi];
    if (isNew('desc') && curP && curP.d) {
      if (!pool.newline.innerHTML) pool.newline.innerHTML = newTag('desc', 'описание — новое');
      pool.newline.style.display = '';
    } else pool.newline.style.display = 'none';

    for (var s = 0; s < pool.rows.length; s++) {
      var row = pool.rows[s];
      if (s >= need) { row.el.style.display = 'none'; continue; }
      var idx = start + s, pr = S.prog[idx], isNow = pr.s <= now && pr.e > now, past = pr.e <= now;
      var playing = S.arch && S.cur && S.epgCh && S.cur.url === S.epgCh.url && S.arch.s === pr.s;
      var sel = idx === S.pi && inEpg;
      row.el.style.display = '';
      row.el.setAttribute('aria-selected', sel ? 'true' : 'false');
      row.el.setAttribute('data-i', String(idx));
      row.el.className = 'pr' + (sel ? ' sel' : '') + (isNow ? ' now' : '') + (past ? ' past' : '') + (playing ? ' rec' : '');
      var tmStr = clock(pr.s);
      if (row.tm.textContent !== tmStr) row.tm.textContent = tmStr;
      var icType = (isNow || playing) ? 'play-filled' : (past && pr.arch ? 'history' : '');
      if (row.icoType !== icType) { row.icoType = icType; row.ico.innerHTML = icType ? svg(icType) : ''; }
      if (row.t1.textContent !== pr.t) row.t1.textContent = pr.t;
      if (isNow) {
        row.barWrap.style.display = '';
        row.barFill.style.width = Math.max(0, Math.min(100, Math.round((now - pr.s) * 100 / Math.max(1, pr.e - pr.s)))) + '%';
      } else row.barWrap.style.display = 'none';
      if (isNow && pr.d) {
        row.ds.style.display = '';
        if (row.ds.textContent !== pr.d) row.ds.textContent = pr.d;
      } else row.ds.style.display = 'none';
    }
    if (S.prog[S.pi] && S.prog[S.pi].d) markSeenLater('desc');
  }
  var seenTimers = {};
  /** Метка «новое» пропадает после первого использования — но не в тот же миг, а при следующем открытии. */
  function markSeenLater(key) {
    if (S.seen[key] || seenTimers[key]) return;
    seenTimers[key] = setTimeout(function () { markSeen(key); }, 4000);
  }

  function renderHead() {
    var a = activePlaylist(), many = S.playlists.length > 1, now = Date.now(), d = new Date(now);
    var hk = (S.zone === 'head' ? S.hi : -1) + '|' + (many ? 1 : 0) + '|' + (a ? a.name : 'IPTV') + '|' + S.channels.length + '|' + (isNew('playlists') ? 1 : 0) + '|' + Math.floor(now / MIN);
    if (headKey === hk) return;
    headKey = hk;
    $('gtitle').className = (S.zone === 'head' && S.hi === 0 ? 'sel' : '') + (many ? ' many' : '');
    cls($('gsearch'), 'sel', S.zone === 'head' && S.hi === 1);
    cls($('gset'), 'sel', S.zone === 'head' && S.hi === 2);
    $('gtitle').innerHTML = svg('list') + '<span class="t">' + esc(a ? a.name : 'IPTV') + '</span>' +
      (many ? svg('chevron-down', 'chev') : '') + newTag('playlists');
    $('gclock').innerHTML = '<b>' + clock(now) + '</b><span>' + dateText(now) + ' ' + d.getFullYear() + '<br>' + WDAYS[d.getDay()] + '</span>';
  }

  function renderHints() {
    var h = '', z = S.zone, ch = S.list[S.ci];
    if (z === 'channels') {
      h = (ch ? hint('ok', 'Смотреть', 'ok') + hint('hold', favWord(ch), 'ctx') : '') + (ch && S.prog.length ? hint('r', 'Программа', 'right') : '') +
        hint('l', 'Категории', 'left') + hint('0–9', 'Номер') + (S.ci === 0 ? hint('u', 'Настройки') : '') + hint('back', 'Закрыть', 'back');
    } else if (z === 'groups') {
      h = hint('ud', 'Раздел') + hint('ok', 'Открыть', 'ok') + hint('u', S.playlists.length > 1 ? 'сверху Плейлист и поиск' : 'сверху Поиск и настройки') + hint('back', 'Закрыть', 'back');
    } else if (z === 'epg') {
      h = hint('ud', 'Передачи') + hint('ok', 'Смотреть', 'ok') + hint('u', 'сверху День') + hint('l', 'К каналам', 'left') + hint('back', 'Закрыть', 'back');
    } else if (z === 'date') {
      h = hint('lr', 'День') + hint('d', 'К передачам', 'down') + hint('u', 'Настройки') + hint('back', 'К передачам', 'back');
    } else if (z === 'head') {
      var hBack = S.headFrom === 'channels' ? 'К каналам' : S.headFrom === 'date' ? 'К передачам' : 'К категориям';
      h = hint('ok', S.hi === 0 ? 'Сменить плейлист' : S.hi === 1 ? 'Поиск' : 'Настройки', 'ok') + hint('lr', 'Выбор') + hint('d', hBack, 'down') + hint('back', hBack, 'back');
    } else if (z === 'ctx' || z === 'plm') {
      h = hint('ud', 'Выбор') + hint('ok', 'Выбрать', 'ok') + hint('back', 'Закрыть', 'back');
    }
    if (hintsKey !== h) { hintsKey = h; $('ghints').innerHTML = h; }
  }

  function renderGuide(parts) {
    if (!shown('guide')) return;
    var g = $('guide'), all = !parts;
    cls(g, 'zg', S.zone === 'groups' || S.zone === 'head');
    cls(g, 'zc', S.zone === 'channels');
    cls(g, 'ze', S.zone === 'epg' || S.zone === 'date');
    if (all || parts.details || parts.list || parts.hints) syncEpg();
    if (all || parts.head) renderHead();
    if (all || parts.menu) renderMenu();
    if (all || parts.list) renderTiles();
    if (all || parts.details) renderDetails();
    if (all || parts.hints) renderHints();
  }
  var guideQueued = false, guideDirty = null;
  /** При удержании ▲▼ перерисовываем не чаще одного кадра и только затронутые зоны. */
  function renderGuideSoon(parts) {
    if (!parts) guideDirty = { head: 1, menu: 1, list: 1, details: 1, hints: 1 };
    else if (!guideDirty) guideDirty = { head: parts.head, menu: parts.menu, list: parts.list, details: parts.details, hints: parts.hints };
    else {
      if (parts.head) guideDirty.head = 1;
      if (parts.menu) guideDirty.menu = 1;
      if (parts.list) guideDirty.list = 1;
      if (parts.details) guideDirty.details = 1;
      if (parts.hints) guideDirty.hints = 1;
    }
    if (guideQueued) return;
    guideQueued = true;
    raf(function () {
      guideQueued = false;
      var d = guideDirty; guideDirty = null;
      renderGuide(d);
    });
  }

  function selectMenu(id) {
    S.menuId = id;
    S.gi = menuIndex(id);
    S.list = listOf(id) || [];
    var at = S.cur ? S.list.indexOf(S.cur) : -1;
    S.ci = at < 0 ? 0 : at;
    if (id === 'recent') markSeen('recent');
  }

  /** Открывает гид: фокус на играющем канале в его разделе. */
  function openGuide(zone) {
    if (!S.channels.length && !activePlaylist()) { openOnboarding(); return; }
    closeLayers();
    var g = load('group', 'all'), gl = listOf(g);
    selectMenu(gl && gl.indexOf(S.cur) >= 0 ? g : 'all');
    S.zone = zone || (S.list.length ? 'channels' : 'groups');
    progKey = ''; headKey = ''; hintsKey = '';
    show('guide', true);
    renderGuide();
  }

  function closeGuide() {
    S.zone = 'play';
    show('guide', false);
  }

  /** Программа канала в гиде: фокус на текущей передаче (жёлтая, GUIDE, ▶ в плеере, «Программа канала»). */
  function showProgramme(ch, at) {
    if (!shown('guide')) openGuide('channels');
    var i = S.list.indexOf(ch);
    if (i < 0) { selectMenu('all'); i = S.list.indexOf(ch); }
    S.ci = Math.max(0, i);
    S.zone = 'channels';
    progKey = '';
    if (!loadProg(ch)) {
      if (S.epg && S.epg.lazy && epgResolveId(ch)) {
        renderGuide();
        ensureChannelEpg(ch, function (rec) {
          if (rec && shown('guide') && S.list[S.ci] === ch) {
            loadProg(ch, at ? dayStart(at) : undefined);
            if (at) for (var k = 0; k < S.prog.length; k++) if (S.prog[k].s === at) S.pi = k;
            S.zone = 'epg';
            renderGuide();
          }
        });
        return true;
      }
      renderGuide(); toast(epgBusy ? 'Телепрограмма ещё загружается…' : 'Для этого канала телепрограммы нет'); return false;
    }
    if (at) {
      loadProg(ch, dayStart(at));
      for (var k = 0; k < S.prog.length; k++) if (S.prog[k].s === at) S.pi = k;
    }
    S.zone = 'epg';
    renderGuide();
    return true;
  }

  /** Включает канал из любого списка: запоминает раздел, из которого он включён. */
  function tuneTo(ch, list, group) {
    S.playList = list && list.length ? list : S.channels;
    save('group', group || 'all');
    var same = S.cur && S.cur.url === ch.url && !S.arch && !P.state;
    closeLayers();
    if (same) showInfo(); else play(ch, null);
  }

  function chooseChannel() {
    var ch = S.list[S.ci];
    if (ch) tuneTo(ch, S.list, S.menuId);
  }

  function chooseProgramme() {
    var p = S.prog[S.pi], ch = S.epgCh, now = Date.now();
    if (!p || !ch) return;
    if (p.s <= now && p.e > now) tuneTo(ch, S.list.indexOf(ch) >= 0 ? S.list : null, S.list.indexOf(ch) >= 0 ? S.menuId : 'all');
    else if (p.e <= now && p.arch) { closeLayers(); play(ch, p); }
    else if (p.e <= now) toast('У этой передачи нет записи');
    else toast('Передача начнётся в ' + clock(p.s));
  }

  function toggleFav(ch) {
    if (S.favs[ch.url]) delete S.favs[ch.url]; else S.favs[ch.url] = 1;
    save('favs', S.favs);
    toast('«' + ch.name + '» ' + (S.favs[ch.url] ? 'добавлен в избранное' : 'убран из избранного'), 'fav');
    buildMenu();
    if (shown('guide')) {
      if (S.menuId === 'fav') { S.list = listOf('fav'); S.ci = Math.max(0, Math.min(S.ci, S.list.length - 1)); if (!S.list.length && S.zone === 'channels') S.zone = 'groups'; }
      else S.list = listOf(S.menuId) || S.list;
      S.gi = menuIndex(S.menuId);
      renderGuide();
    }
    if (shown('ctl')) renderCtl();
    if (S.zone === 'results') renderSearch();
  }

  function shiftDay(dir) {
    var i = S.days.indexOf(S.day) + dir;
    if (i < 0 || i >= S.days.length) return;
    loadProg(S.epgCh, S.days[i]);
    renderGuide({ details: 1 });
  }

  function keyGroups(code) {
    var last = S.menu.length - 1;
    if (code === KEY.UP) {
      if (S.gi > 0) S.gi--;
      else { S.headFrom = 'groups'; S.zone = 'head'; S.hi = S.playlists.length > 1 ? 0 : 1; renderGuide(); return; }
    } else if (code === KEY.DOWN) { if (S.gi < last) S.gi++; else return; }
    else if (code === KEY.CH_UP) S.gi = Math.max(0, S.gi - GROUP_ROWS);
    else if (code === KEY.CH_DOWN) S.gi = Math.min(last, S.gi + GROUP_ROWS);
    else if (code === KEY.ENTER || code === KEY.RIGHT) {
      var m = S.menu[S.gi];
      if (!m) return;
      selectMenu(m.id);
      if (!S.list.length) { renderGuide(); return; } // пустой раздел — фокус остаётся в меню
      S.zone = 'channels';
      renderGuide();
      return;
    } else return;
    // При движении по разделам сразу показываем их каналы
    var cur = S.menu[S.gi];
    if (cur && cur.list) { S.menuId = cur.id; S.list = cur.list; S.ci = Math.max(0, S.list.indexOf(S.cur)); if (cur.id === 'recent') markSeen('recent'); }
    renderGuideSoon({ menu: 1, list: 1, details: 1 });
  }

  function keyChannels(code) {
    var n = S.list.length;
    if (code === KEY.UP) {
      if (S.ci > 0) S.ci--;
      else { S.headFrom = 'channels'; S.zone = 'head'; S.hi = 2; renderGuide(); return; }
    }
    else if (code === KEY.DOWN) { if (S.ci < n - 1) S.ci++; else return; }
    else if (code === KEY.CH_UP) S.ci = Math.max(0, S.ci - 7);
    else if (code === KEY.CH_DOWN) S.ci = Math.min(n - 1, S.ci + 7);
    else if (code === KEY.LEFT) { S.zone = 'groups'; S.gi = menuIndex(S.menuId); renderGuide(); return; }
    else if (code === KEY.RIGHT) {
      if (S.list[S.ci] && S.prog.length && S.epgCh === S.list[S.ci]) { S.zone = 'epg'; renderGuide(); }
      return;
    } else return;
    renderGuideSoon({ list: 1, details: 1, hints: 1 });
  }

  function keyEpg(code) {
    var n = S.prog.length;
    if (code === KEY.UP) { if (S.pi > 0) S.pi--; else { S.zone = 'date'; renderGuide({ details: 1, hints: 1 }); return; } }
    else if (code === KEY.DOWN) { if (S.pi < n - 1) S.pi++; else return; }
    else if (code === KEY.CH_UP) S.pi = Math.max(0, S.pi - 5);
    else if (code === KEY.CH_DOWN) S.pi = Math.min(n - 1, S.pi + 5);
    else if (code === KEY.LEFT) { S.zone = 'channels'; progKey = ''; renderGuide(); return; }
    else if (code === KEY.ENTER) { chooseProgramme(); return; }
    else return;
    renderGuideSoon({ details: 1 });
  }

  function leaveHead() {
    if (S.headFrom === 'channels' && S.list.length) { S.zone = 'channels'; S.ci = 0; }
    else if (S.headFrom === 'date' && S.prog.length) S.zone = 'date';
    else { S.zone = 'groups'; S.gi = 0; }
    renderGuide();
  }

  function keyGuide(code) {
    var z = S.zone;
    if (z === 'head') {
      if (code === KEY.DOWN) leaveHead();
      else if (code === KEY.LEFT) { if (S.hi > (S.playlists.length > 1 ? 0 : 1)) { S.hi--; renderGuide({ head: 1, hints: 1 }); } }
      else if (code === KEY.RIGHT) { if (S.hi < 2) { S.hi++; renderGuide({ head: 1, hints: 1 }); } }
      else if (code === KEY.ENTER) headPress(S.hi);
    } else if (z === 'groups') keyGroups(code);
    else if (z === 'channels') keyChannels(code);
    else if (z === 'epg') keyEpg(code);
    else if (z === 'date') {
      if (code === KEY.UP) { S.headFrom = 'date'; S.zone = 'head'; S.hi = 2; renderGuide(); }
      else if (code === KEY.LEFT) shiftDay(-1);
      else if (code === KEY.RIGHT) shiftDay(1);
      else if (code === KEY.DOWN) { S.zone = 'epg'; S.pi = 0; renderGuide({ details: 1, hints: 1 }); }
    }
  }

  /** Кнопки шапки гида: плейлист (0), поиск (1), настройки (2). */
  function headPress(i) {
    if (i === 2) openSetup();
    else if (i === 1) openSearch();
    else openPlaylistMenu(null);
  }
  /** Подпись удержания OK: что сделает с каналом. */
  function favWord(ch) { return ch && S.favs[ch.url] ? 'Из избранного' : 'В избранное'; }

  // ---------- плеер ----------
  // Samsung — собственный плеер AVPlay; LG и Safari умеют HLS сами; в остальных браузерах помогает hls.js.
  var video = $('video');
  var av = null, hls = null, paused = false;
  var retries = 0, retryTimer = null, playSeq = 0;
  var resumeArchSec = 0, resumePaused = false;
  var BACKOFF = [1500, 3000, 6000, 12000, 20000];
  var nativeHls = !!video.canPlayType && video.canPlayType('application/vnd.apple.mpegurl') !== '';
  // Состояние слоёв плеера: state — блок загрузки/ошибки, started — пошёл ли первый кадр
  var P = { state: null, stateBtn: 0, code: 0, started: false, bufs: [], lastWarn: 0, trouble: false, hadDisconnect: false, wasOffline: false, forcedHls: false,
    buffering: false, avBuffering: false, bufStartAt: 0, bufTimer: null, lastBufEnd: -1, recentRebufs: [], chBufBoost: {}, videoRes: '',
    mediaRecoverAt: 0, mediaRecovers: 0, netRecoverAt: 0, stallTimer: null, stallN: 0, lastPos: -1, lastPlayMs: -1, lastProgressAt: 0,
    zapTimer: null, ctlTimer: null, infoTimer: null, volTimer: null, imgTimer: null,
    btns: [], bi: 0, scrub: null, scrubN: 0, scrubAt: 0, scrubTimer: null, ctlHtml: '' };

  function loadScript(src, done) {
    var s = document.createElement('script');
    s.src = src;
    s.onload = function () { done(true); };
    s.onerror = function () { done(false); };
    document.head.appendChild(s);
  }

  function preparePlayer(done) {
    if (TIZEN) {
      loadScript('$WEBAPIS/webapis/webapis.js', function () {
        if (window.webapis && window.webapis.avplay) {
          var o = document.createElement('object');
          o.id = 'av';
          o.type = 'application/avplayer';
          document.body.insertBefore(o, document.body.firstChild);
          av = window.webapis.avplay;
          cls(document.documentElement, 'av', true);
          cls(document.body, 'av', true);
          document.documentElement.style.background = 'transparent';
          document.body.style.background = 'transparent';
          if ($('stage')) $('stage').style.background = 'transparent';
          done();
          return;
        }
        // Запасной путь, если на прошивке или в эмуляторе Tizen нет webapis.avplay
        if (!nativeHls) loadScript('hls.min.js', function () { done(); });
        else done();
      });
    } else if (!nativeHls) {
      loadScript('hls.min.js', function () { done(); });
    } else done();
  }

  /** Заставка и энергосбережение: пока поток идёт, держим экран активным (Samsung appcommon). */
  var saverOff = false;
  function screenSaver(off) {
    var want = !!off;
    if (saverOff === want) return;
    saverOff = want;
    try {
      var ac = window.webapis && window.webapis.appcommon;
      if (ac && ac.setScreenSaver && ac.AppCommonScreenSaverState) {
        ac.setScreenSaver(want ? ac.AppCommonScreenSaverState.SCREEN_SAVER_OFF : ac.AppCommonScreenSaverState.SCREEN_SAVER_ON, function () {}, function () {});
      }
    } catch (e) { /* старые прошивки без appcommon */ }
  }

  // ---------- формат кадра и настройки Samsung AVPlay ----------
  function avState() {
    if (!av) return 'NONE';
    try { return av.getState(); } catch (e) { return 'NONE'; }
  }

  function avDisplaySize() {
    var w = 1920, h = 1080;
    try {
      if (window.tizen && window.tizen.systeminfo && window.tizen.systeminfo.getCapability) {
        var sw = window.tizen.systeminfo.getCapability('http://tizen.org/feature/screen.width');
        var sh = window.tizen.systeminfo.getCapability('http://tizen.org/feature/screen.height');
        if (sw > 0 && sh > 0) { w = sw; h = sh; }
      }
    } catch (e) { /* systeminfo недоступен */ }
    if (window.innerWidth >= 640 && window.innerHeight >= 360) {
      if (window.innerWidth < w) { w = window.innerWidth; h = window.innerHeight; }
    }
    return { w: Math.round(w), h: Math.round(h) };
  }

  function avRectFor(mode, W, H) {
    if (mode === '16:9' || mode === '4:3') {
      var target = mode === '16:9' ? (16 / 9) : (4 / 3);
      var rw = W, rh = Math.round(W / target);
      if (rh > H) { rh = H; rw = Math.round(H * target); }
      return { x: Math.round((W - rw) / 2), y: Math.round((H - rh) / 2), w: rw, h: rh };
    }
    return { x: 0, y: 0, w: W, h: H };
  }

  function avSetDisplayRect(mode) {
    if (!av) return;
    var sz = avDisplaySize(), r = avRectFor(mode, sz.w, sz.h);
    try {
      av.setDisplayRect(r.x, r.y, r.w, r.h);
    } catch (e1) {
      // На 720p-телевизорах координаты больше 1280×720 могут бросать исключение — пробуем безопасный fallback
      if (sz.w > 1280 || sz.h > 720) {
        var fb = avRectFor(mode, 1280, 720);
        try { av.setDisplayRect(fb.x, fb.y, fb.w, fb.h); } catch (e2) { /* игнорируем */ }
      }
    }
  }

  function avApplyDisplayMethod(mode) {
    if (!av || !av.setDisplayMethod) return;
    if (mode === 'fill') {
      try { av.setDisplayMethod('PLAYER_DISPLAY_MODE_CROPPED_FULL'); }
      catch (e1) { try { av.setDisplayMethod('PLAYER_DISPLAY_MODE_FULL_SCREEN'); } catch (e2) {} }
    } else if (mode === '16:9' || mode === '4:3') {
      try { av.setDisplayMethod('PLAYER_DISPLAY_MODE_FULL_SCREEN'); } catch (e3) {}
    } else {
      try { av.setDisplayMethod('PLAYER_DISPLAY_MODE_LETTER_BOX'); } catch (e4) {}
    }
  }

  function applyVideoAspect() {
    var mode = validAspect(S.aspect);
    cls(video, 'ar-fit', mode === 'fit');
    cls(video, 'ar-fill', mode === 'fill');
    cls(video, 'ar-16-9', mode === '16:9');
    cls(video, 'ar-4-3', mode === '4:3');
    if (av) {
      avApplyDisplayMethod(mode);
      avSetDisplayRect(mode);
    }
  }

  function setAspectMode(mode) {
    S.aspect = validAspect(mode);
    save('aspect', S.aspect);
    applyVideoAspect();
    toast('Формат кадра: ' + aspectLabel(S.aspect));
  }

  function cycleAspect() {
    var idx = ASPECT_MODES.indexOf(S.aspect);
    setAspectMode(ASPECT_MODES[(idx + 1) % ASPECT_MODES.length]);
  }

  function setBufferMode(mode) {
    var next = mode === 'large' ? 'large' : 'standard';
    if (S.bufMode === next) return;
    S.bufMode = next;
    save('bufMode', S.bufMode);
    toast('Режим буфера: ' + (next === 'large' ? 'увеличенный' : 'стандартный'));
    if (S.cur) {
      if (S.arch) { resumeArchSec = position(); resumePaused = paused; }
      start();
    }
  }

  function clearBufTimer() {
    if (P.bufTimer) { clearTimeout(P.bufTimer); P.bufTimer = null; }
  }

  function clearStallWatch() {
    if (P.stallTimer) { clearInterval(P.stallTimer); P.stallTimer = null; }
  }

  function videoBufferedEnd() {
    try {
      if (!video || !video.buffered || !video.buffered.length) return 0;
      return video.buffered.end(video.buffered.length - 1) || 0;
    } catch (e) { return 0; }
  }

  /** Параметры буфера Samsung AVPlay: стандарт (4/6 с), увеличенный (6/10 с) + адаптивный авторост при ребуферах. */
  function avBufferParams(ch, modeOverride) {
    var large = (modeOverride || S.bufMode) === 'large';
    var boost = (ch && ch.url && P.chBufBoost[ch.url]) ? Math.min(2, P.chBufBoost[ch.url]) : 0;
    return {
      play: large ? 6 : 4,
      resume: large ? Math.min(14, 10 + boost * 2) : Math.min(12, 6 + boost * 2),
      timeout: large ? 25 : 22
    };
  }

  /** Адаптивное автоувеличение буфера на лету: если >= 2 ребуфера за 30 с — поднимаем запас на шаг вверх. */
  function recordRebuffer(ch) {
    var now = Date.now();
    P.recentRebufs.push(now);
    while (P.recentRebufs.length && now - P.recentRebufs[0] > 30000) P.recentRebufs.shift();
    if (P.recentRebufs.length < 2 || !ch || !ch.url) return false;
    P.recentRebufs = [];
    var curBoost = P.chBufBoost[ch.url] || 0;
    if (curBoost >= 2) return false;
    P.chBufBoost[ch.url] = curBoost + 1;
    if (av) {
      var bp = avBufferParams(ch);
      try { av.setBufferingParam('PLAYER_BUFFER_FOR_RESUME', 'PLAYER_BUFFER_SIZE_IN_SECOND', bp.resume); } catch (eAb) {}
    } else if (hls && hls.config) {
      try {
        var nextCfg = hlsConfig(!!S.arch, ch);
        hls.config.maxBufferLength = nextCfg.maxBufferLength;
        hls.config.maxMaxBufferLength = nextCfg.maxMaxBufferLength;
        hls.config.liveSyncDurationCount = nextCfg.liveSyncDurationCount;
        hls.config.liveMaxLatencyDurationCount = nextCfg.liveMaxLatencyDurationCount;
      } catch (eHb) {}
    }
    return true;
  }

  function refreshVideoRes() {
    var res = '';
    try {
      if (av && av.getCurrentStreamInfo) {
        var info = av.getCurrentStreamInfo() || [];
        for (var i = 0; i < info.length; i++) {
          if (info[i].type === 'VIDEO') {
            var ex = parseAvExtra(info[i].extra_info);
            var w = parseInt(ex.Width || ex.width || 0, 10);
            var h = parseInt(ex.Height || ex.height || 0, 10);
            if (w > 0 && h > 0) { res = w + ' × ' + h; break; }
          }
        }
      } else if (video && video.videoWidth > 0 && video.videoHeight > 0) {
        res = video.videoWidth + ' × ' + video.videoHeight;
      }
    } catch (eRes) {}
    if (res && res !== P.videoRes) {
      P.videoRes = res;
      if (shown('osd')) renderTopMeta();
    }
  }

  function startStallWatch(seq) {
    clearStallWatch();
    P.stallN = 0;
    P.lastPos = -1;
    P.lastBufEnd = -1;
    P.lastPlayMs = -1;
    P.lastProgressAt = Date.now();
    var avThreshold = S.bufMode === 'large' ? 18000 : 16000;
    var htmlThreshold = S.bufMode === 'large' ? 15000 : 13000;
    P.stallTimer = setInterval(function () {
      if (seq !== playSeq || !S.cur || paused || document.hidden) return;
      if (P.state === 'error' || P.state === 'denied') return;
      var now = Date.now();
      if (av) {
        var st = avState();
        // На Samsung AVPlay у прямых MPEG-TS/IPTV каналов oncurrentplaytime часто 0 или скачет.
        // Никогда не перезапускаем поток в состоянии PLAYING без реальной буферизации!
        if (st === 'PLAYING' && !P.avBuffering && P.state !== 'loading' && P.state !== 'buffer') {
          P.lastProgressAt = now;
          P.stallN = 0;
          return;
        }
        var avStuck = P.avBuffering || P.state === 'loading' || P.state === 'buffer' || st === 'NONE' || st === 'IDLE' || st === 'READY';
        if (!avStuck) { P.lastProgressAt = now; return; }
        var stuckSince = P.avBuffering && P.bufStartAt ? P.bufStartAt : P.lastProgressAt;
        if (now - stuckSince < avThreshold) return;
        clearStallWatch();
        playFailed(S.cur, 0);
        return;
      }
      // HTML5 / hls.js: перезапускаем только если НЕ растёт currentTime И НЕ растёт буфер дольше 13–15 с
      var curT = video.currentTime || 0;
      var bufEnd = videoBufferedEnd();
      if ((curT > 0 && curT !== P.lastPos) || (bufEnd > P.lastBufEnd + 0.05)) {
        P.lastPos = curT;
        P.lastBufEnd = bufEnd;
        P.lastProgressAt = now;
        P.stallN = 0;
        return;
      }
      var htmlStalled = P.state === 'loading' || P.state === 'buffer' || P.buffering || (P.started && video.readyState < 3);
      if (!htmlStalled) { P.lastProgressAt = now; return; }
      if (now - P.lastProgressAt < htmlThreshold) return;
      if (P.stallN === 0) {
        P.stallN = 1;
        P.lastProgressAt = now - Math.floor(htmlThreshold / 2);
        if (hls) {
          try {
            if (!S.arch && typeof hls.liveSyncPosition === 'number' && hls.liveSyncPosition > 0 && Math.abs(hls.liveSyncPosition - curT) > 8) {
              video.currentTime = hls.liveSyncPosition;
            }
            hls.startLoad();
          } catch (eH) {}
          return;
        }
        try {
          if (!S.arch && bufEnd - curT > 1) video.currentTime = Math.max(0, bufEnd - 0.5);
          var pr = video.play();
          if (pr && pr['catch']) pr['catch'](function () {});
        } catch (eV) {}
        return;
      }
      clearStallWatch();
      playFailed(S.cur, 0);
    }, 2500);
  }

  function hlsConfig(isArchive, chOverride) {
    var large = S.bufMode === 'large';
    var low = LITE || WEBOS || TIZEN;
    var ch = chOverride || S.cur;
    var boost = (ch && ch.url && P.chBufBoost[ch.url]) ? Math.min(2, P.chBufBoost[ch.url]) : 0;
    var loadPolicy = {
      default: {
        maxTimeToFirstByteMs: 12000,
        maxLoadTimeMs: 18000,
        timeoutRetry: { maxNumRetry: 4, retryDelayMs: 1000, maxRetryDelayMs: 4000 },
        errorRetry: { maxNumRetry: 4, retryDelayMs: 1000, maxRetryDelayMs: 4000 }
      }
    };
    return {
      enableWorker: !LITE,
      lowLatencyMode: false,
      backBufferLength: isArchive ? (low ? 15 : 30) : (low ? 10 : 20),
      maxBufferLength: (large ? 40 : 25) + boost * 5,
      maxMaxBufferLength: (large ? 60 : 40) + boost * 10,
      maxBufferSize: (low ? (large ? 45 : 30) : (large ? 65 : 45)) * 1000 * 1000,
      maxBufferHole: 0.5,
      maxStarvationDelay: 4,
      highBufferWatchdogPeriod: 3,
      nudgeOffset: 0.15,
      nudgeMaxRetry: 5,
      liveSyncDurationCount: (large ? 4 : 3) + boost,
      liveMaxLatencyDurationCount: (large ? 12 : 10) + boost * 2,
      maxLiveSyncPlaybackRate: 1.0,
      startFragPrefetch: true,
      manifestLoadPolicy: loadPolicy,
      playlistLoadPolicy: loadPolicy,
      fragLoadPolicy: {
        default: {
          maxTimeToFirstByteMs: 12000,
          maxLoadTimeMs: 22000,
          timeoutRetry: { maxNumRetry: 4, retryDelayMs: 1000, maxRetryDelayMs: 4000 },
          errorRetry: { maxNumRetry: 4, retryDelayMs: 1000, maxRetryDelayMs: 6000 }
        }
      }
    };
  }

  function stopPlayer() {
    playSeq++;
    screenSaver(false);
    clearTimeout(retryTimer); retryTimer = null;
    clearTimeout(P.imgTimer); P.imgTimer = null;
    clearBufTimer();
    clearStallWatch();
    P.buffering = false;
    P.avBuffering = false;
    P.bufStartAt = 0;
    paused = false;
    if (av) {
      try { av.setListener({}); } catch (e0) {}
      var st = avState();
      if (st !== 'NONE' && st !== 'IDLE') { try { av.stop(); } catch (e1) {} }
      if (st !== 'NONE') { try { av.close(); } catch (e2) {} }
    } else {
      if (hls) { try { hls.destroy(); } catch (e4) {} hls = null; }
      try { video.pause(); video.removeAttribute('src'); video.load(); } catch (e3) {}
    }
  }

  function streamUrl() {
    var ch = S.cur, url = S.arch ? (catchupUrl(ch, S.arch.s, S.arch.e) || ch.url) : ch.url;
    if (PL.hasStream()) {
      var copy = {};
      for (var k in ch) if (Object.prototype.hasOwnProperty.call(ch, k)) copy[k] = ch[k];
      copy.url = url;
      copy.archive = !!S.arch;
      url = PL.stream(copy) || url;
    }
    return url;
  }

  function looksLikeHlsUrl(url) {
    return /\.m3u8?($|\?)|\/hls(\/|$|\?)/i.test(url);
  }

  function start() {
    var ch = S.cur;
    if (!ch) return;
    var url = streamUrl();
    stopPlayer();
    var seq = ++playSeq;
    P.started = false;
    P.videoRes = '';
    P.mediaRecovers = 0;
    P.mediaRecoverAt = 0;
    P.netRecoverAt = 0;
    setState('loading');
    startStallWatch(seq);
    if (av) {
      try {
        var bp = avBufferParams(ch);
        av.open(url);
        // Все опциональные вызовы AVPlay выполняются строго в IDLE (после open и до prepareAsync),
        // каждый в отдельном try/catch, чтобы несовместимая прошивка не ломала воспроизведение.
        avSetDisplayRect(S.aspect);
        try { av.setBufferingParam('PLAYER_BUFFER_FOR_PLAY', 'PLAYER_BUFFER_SIZE_IN_SECOND', bp.play); } catch (eBp1) {}
        try { av.setBufferingParam('PLAYER_BUFFER_FOR_RESUME', 'PLAYER_BUFFER_SIZE_IN_SECOND', bp.resume); } catch (eBp2) {}
        try { av.setTimeoutForBuffering(bp.timeout); } catch (eBt) {}
        avApplyDisplayMethod(S.aspect);
        if (ch.userAgent) { try { av.setStreamingProperty('USER_AGENT', ch.userAgent); } catch (eUa) {} }
        if (ch.headers && (ch.headers.Cookie || ch.headers.cookie)) {
          try { av.setStreamingProperty('COOKIE', ch.headers.Cookie || ch.headers.cookie); } catch (eCk) {}
        }
        av.setListener({
          onbufferingstart: function () {
            if (seq !== playSeq) return;
            P.avBuffering = true;
            if (!P.bufStartAt) P.bufStartAt = Date.now();
            buffering();
          },
          onbufferingprogress: function () { if (seq !== playSeq) return; },
          onbufferingcomplete: function () {
            if (seq !== playSeq) return;
            P.avBuffering = false;
            P.buffering = false;
            P.bufStartAt = 0;
            clearBufTimer();
            P.lastProgressAt = Date.now();
            P.stallN = 0;
            if (P.state === 'buffer' || P.state === 'loading') setState(null);
            refreshVideoRes();
          },
          oncurrentplaytime: function (ms) {
            if (seq !== playSeq) return;
            if (typeof ms === 'number' && ms !== P.lastPlayMs) {
              P.lastPlayMs = ms;
              P.lastProgressAt = Date.now();
              P.stallN = 0;
            }
          },
          onstreamcompleted: function () { if (seq !== playSeq) return; ended(ch); },
          onerror: function () { if (seq !== playSeq) return; playFailed(ch, 0); }
        });
        av.prepareAsync(function () {
          if (seq !== playSeq) return;
          try { av.play(); } catch (ePlay) { playFailed(ch, 0); return; }
          if (S.arch && resumeArchSec > 0) {
            var targetMs = Math.round(resumeArchSec * 1000);
            resumeArchSec = 0;
            try { av.seekTo(targetMs, function () {}, function () {}); } catch (eSk) {}
          }
          if (S.arch && resumePaused) {
            resumePaused = false;
            paused = true;
            try { av.pause(); } catch (ePz) {}
            renderArchTag();
          }
          playing();
        }, function () {
          if (seq !== playSeq) return;
          playFailed(ch, 0);
        });
      } catch (e) { playFailed(ch, 0); }
    } else {
      applyVideoAspect();
      var isHls = P.forcedHls || looksLikeHlsUrl(url);
      if (!nativeHls && isHls && window.Hls && window.Hls.isSupported()) {
        hls = new window.Hls(hlsConfig(!!S.arch, ch));
        hls.on(window.Hls.Events.ERROR, function (ev, data) {
          if (seq !== playSeq || !data) return;
          var code = data.response && data.response.code ? data.response.code : 0;
          if (!data.fatal) {
            // На нефатальной bufferStalledError никогда не пересоздаём Hls — даём спокойно докачать сегмент
            if (data.details === 'bufferStalledError' && P.started && !paused) buffering();
            return;
          }
          if (code === 401 || code === 403 || code === 404 || code === 410) {
            playFailed(ch, code);
            return;
          }
          var now = Date.now();
          if (data.type === window.Hls.ErrorTypes.MEDIA_ERROR) {
            if (now - P.mediaRecoverAt > 15000) P.mediaRecovers = 0;
            if (P.mediaRecovers < 2 && now - P.mediaRecoverAt > 3000) {
              P.mediaRecovers++;
              P.mediaRecoverAt = now;
              try {
                if (P.mediaRecovers === 2 && hls.swapAudioCodec) hls.swapAudioCodec();
                hls.recoverMediaError();
              } catch (eMed) { playFailed(ch, 0); }
              return;
            }
          } else if (data.type === window.Hls.ErrorTypes.NETWORK_ERROR) {
            if (now - P.netRecoverAt > 12000) {
              P.netRecoverAt = now;
              P.hadDisconnect = true;
              try { hls.startLoad(); } catch (eNet) { playFailed(ch, code); }
              return;
            }
          }
          playFailed(ch, code);
        });
        hls.loadSource(url);
        hls.attachMedia(video);
      } else {
        video.src = url;
      }
      applyVolume();
      if (S.arch && resumePaused) {
        resumePaused = false;
        paused = true;
        renderArchTag();
      } else {
        var p = video.play();
        if (p && p['catch']) p['catch'](function () {});
      }
    }
  }

  function playing() {
    screenSaver(!paused);
    retries = 0;
    P.started = true;
    P.buffering = false;
    P.avBuffering = false;
    P.bufStartAt = 0;
    P.stallN = 0;
    P.lastProgressAt = Date.now();
    clearBufTimer();
    setState(null);
    hideSplash();
    refreshVideoRes();
    // Показываем «Связь восстановлена» ТОЛЬКО после реального обрыва/ошибки сети и реконнекта
    if (P.hadDisconnect) {
      P.hadDisconnect = false;
      P.wasOffline = false;
      P.trouble = false;
      toast('Связь восстановлена', 'ok');
    }
    // Звук идёт, кадров нет дольше 5 с — говорим об этом (только там, где видео — обычный <video>)
    clearTimeout(P.imgTimer);
    if (!av) P.imgTimer = setTimeout(function () {
      if (P.started && !P.state && !video.paused && video.videoWidth === 0 && video.currentTime > 0) setState('noimage');
    }, 5000);
  }

  function buffering() {
    if (!P.started || paused) return;
    var now = Date.now();
    P.buffering = true;
    if (!P.bufStartAt) P.bufStartAt = now;
    recordRebuffer(S.cur);
    // Debounce показа индикатора буферизации (1,3 с): короткий добор буфера не мигает поверх видео
    if (!P.bufTimer && !P.state) {
      var seq = playSeq;
      P.bufTimer = setTimeout(function () {
        P.bufTimer = null;
        if (seq === playSeq && P.buffering && P.started && !paused && !P.state) setState('buffer');
      }, BUF_OVERLAY_DELAY);
    }
    P.bufs.push(now);
    while (P.bufs.length && now - P.bufs[0] > 60000) P.bufs.shift();
    if (P.bufs.length >= 5 && now - P.lastWarn > 5 * 60000) {
      P.lastWarn = now; P.bufs = [];
      toast('Поток нестабилен — увеличен буфер для этого канала', 'warn', null, 5000);
    }
  }

  function ended(ch) {
    if (!(S.arch && S.cur === ch)) { playFailed(ch, 0); return; }
    // Запись доиграла: следующая передача в записи, если она уже прошла; иначе — эфир
    var e = epgFor(ch), i = e ? e.s.indexOf(S.arch.s) : -1, now = Date.now();
    if (i >= 0 && i + 1 < e.s.length && e.e[i + 1] <= now) play(ch, { s: e.s[i + 1], e: e.e[i + 1], t: e.t[i + 1] || 'Без названия' });
    else { play(ch, null); toast('Прямой эфир'); }
  }

  function playFailed(ch, code) {
    if (!S.cur || S.cur.url !== ch.url) return;
    screenSaver(false);
    clearBufTimer();
    clearStallWatch();
    P.buffering = false;
    P.avBuffering = false;
    P.bufStartAt = 0;
    if (code === 401 || code === 403 || code === 404 || code === 410) {
      P.code = code; hideSplash(); setState('denied'); return;
    } // автоповторов нет
    P.trouble = true;
    P.hadDisconnect = true;
    if (retries < BACKOFF.length) {
      var delay = BACKOFF[retries] + Math.floor(Math.random() * 400);
      retries++;
      clearTimeout(retryTimer);
      setState(P.started ? 'buffer' : 'loading');
      var seq = playSeq;
      retryTimer = setTimeout(function () {
        retryTimer = null;
        if (seq === playSeq && S.cur && S.cur.url === ch.url && !document.hidden) start();
      }, delay);
    } else {
      hideSplash();
      setState('error');
    }
  }

  video.addEventListener('loadedmetadata', function () {
    refreshVideoRes();
    if (S.arch && resumeArchSec > 0 && !av) {
      var target = resumeArchSec;
      resumeArchSec = 0;
      try { video.currentTime = Math.max(0, Math.min(archLength() || target, target)); } catch (e) {}
    }
  });
  video.addEventListener('resize', refreshVideoRes);
  video.addEventListener('playing', function () { if (S.cur) playing(); });
  video.addEventListener('pause', function () { screenSaver(false); clearBufTimer(); P.buffering = false; });
  video.addEventListener('waiting', buffering);
  video.addEventListener('ended', function () { screenSaver(false); if (S.cur) ended(S.cur); });
  video.addEventListener('error', function () {
    if (!S.cur || hls || !video.getAttribute('src')) return;
    // Ссылка без расширения, а внутри HLS — пробуем включить через hls.js
    if (!nativeHls && !P.forcedHls && window.Hls && window.Hls.isSupported()) {
      P.forcedHls = true;
      start();
      return;
    }
    playFailed(S.cur, 0);
  });

  window.addEventListener('offline', function () {
    P.wasOffline = true;
    if (S.cur) P.hadDisconnect = true;
  });
  window.addEventListener('online', function () {
    if (P.wasOffline) {
      P.wasOffline = false;
      if (S.cur) P.hadDisconnect = true;
    }
    if (S.cur && !document.hidden && (P.state === 'error' || retryTimer)) {
      retries = 0;
      clearTimeout(retryTimer); retryTimer = null;
      start();
    }
  });

  // ---------- аудиодорожки, субтитры и параметры потока ----------
  function parseAvExtra(raw) {
    if (!raw) return {};
    if (typeof raw === 'object') return raw;
    try { return JSON.parse(raw); } catch (e) { return {}; }
  }

  function trackName(rawName, rawLang, idx, prefix) {
    var name = trim(rawName || '');
    var lang = trim(rawLang || '');
    if (name && lang && name.toLowerCase() !== lang.toLowerCase()) return name + ' (' + lang + ')';
    if (name) return name;
    if (lang && lang.toLowerCase() !== 'und') return lang.toUpperCase();
    return prefix + ' ' + (idx + 1);
  }

  function getAudioTracks() {
    var out = [], i;
    if (av) {
      try {
        var total = av.getTotalTrackInfo ? av.getTotalTrackInfo() : [];
        var curInfo = av.getCurrentStreamInfo ? av.getCurrentStreamInfo() : [];
        var curIdx = -1;
        for (i = 0; i < curInfo.length; i++) if (curInfo[i].type === 'AUDIO') curIdx = curInfo[i].index;
        for (i = 0; i < total.length; i++) {
          if (total[i].type !== 'AUDIO') continue;
          var ex = parseAvExtra(total[i].extra_info);
          var lbl = trackName(ex.name || '', ex.language || '', out.length, 'Дорожка');
          if (ex.channels === '6' || ex.channels === 6) lbl += ' · 5.1';
          out.push({ id: total[i].index, label: lbl, selected: total[i].index === curIdx });
        }
      } catch (eAv) {}
      return out;
    }
    if (hls && hls.audioTracks && hls.audioTracks.length) {
      for (i = 0; i < hls.audioTracks.length; i++) {
        var t = hls.audioTracks[i];
        out.push({ id: i, label: trackName(t.name, t.lang, i, 'Дорожка'), selected: i === hls.audioTrack });
      }
      return out;
    }
    if (video.audioTracks && video.audioTracks.length) {
      for (i = 0; i < video.audioTracks.length; i++) {
        var vt = video.audioTracks[i];
        out.push({ id: i, label: trackName(vt.label, vt.language, i, 'Дорожка'), selected: !!vt.enabled });
      }
    }
    return out;
  }

  function setAudioTrack(id, label) {
    try {
      if (av) av.setSelectTrack('AUDIO', id);
      else if (hls) hls.audioTrack = id;
      else if (video.audioTracks) {
        for (var i = 0; i < video.audioTracks.length; i++) video.audioTracks[i].enabled = (i === id);
      }
      toast('Аудиодорожка: ' + label);
    } catch (e) { toast('Не удалось переключить аудиодорожку', 'warn'); }
  }

  function getSubtitleTracks() {
    var out = [], i;
    if (av) {
      try {
        var total = av.getTotalTrackInfo ? av.getTotalTrackInfo() : [];
        var curInfo = av.getCurrentStreamInfo ? av.getCurrentStreamInfo() : [];
        var curIdx = -1;
        for (i = 0; i < curInfo.length; i++) if (curInfo[i].type === 'TEXT') curIdx = curInfo[i].index;
        for (i = 0; i < total.length; i++) {
          if (total[i].type !== 'TEXT') continue;
          var ex = parseAvExtra(total[i].extra_info);
          out.push({ id: total[i].index, label: trackName(ex.name || '', ex.track_lang || ex.language || '', out.length, 'Субтитры'), selected: total[i].index === curIdx });
        }
      } catch (eAv) {}
      return out;
    }
    if (hls && hls.subtitleTracks && hls.subtitleTracks.length) {
      for (i = 0; i < hls.subtitleTracks.length; i++) {
        var t = hls.subtitleTracks[i];
        out.push({ id: i, label: trackName(t.name, t.lang, i, 'Субтитры'), selected: hls.subtitleDisplay !== false && i === hls.subtitleTrack });
      }
      return out;
    }
    if (video.textTracks && video.textTracks.length) {
      for (i = 0; i < video.textTracks.length; i++) {
        var tt = video.textTracks[i];
        if (tt.kind && tt.kind !== 'subtitles' && tt.kind !== 'captions') continue;
        out.push({ id: i, label: trackName(tt.label, tt.language, out.length, 'Субтитры'), selected: tt.mode === 'showing' });
      }
    }
    return out;
  }

  function setSubtitleTrack(id, label) {
    try {
      if (av) {
        if (av.setSilentSubtitle) av.setSilentSubtitle(id < 0);
        if (id >= 0) av.setSelectTrack('TEXT', id);
      } else if (hls) {
        hls.subtitleTrack = id;
        hls.subtitleDisplay = id >= 0;
      } else if (video.textTracks) {
        for (var i = 0; i < video.textTracks.length; i++) {
          var tt = video.textTracks[i];
          if (tt.kind && tt.kind !== 'subtitles' && tt.kind !== 'captions') continue;
          tt.mode = (i === id) ? 'showing' : 'disabled';
        }
      }
      toast(id < 0 ? 'Субтитры выключены' : 'Субтитры: ' + label);
    } catch (e) { toast('Не удалось переключить субтитры', 'warn'); }
  }

  function streamPopPos(pos) {
    return pos || { x: 1240, y: 200 };
  }

  function openAudioMenu(pos) {
    var tracks = getAudioTracks();
    if (tracks.length <= 1) { toast('Доступна только одна аудиодорожка'); return; }
    var items = [], focus = 0;
    for (var i = 0; i < tracks.length; i++) {
      (function (tr, idx) {
        if (tr.selected) focus = idx;
        items.push({ t: tr.label, icon: tr.selected ? 'check' : '', a: function () { setAudioTrack(tr.id, tr.label); } });
      })(tracks[i], i);
    }
    openPop('ctx', 'Аудиодорожка', items, streamPopPos(pos), focus);
  }

  function openSubtitleMenu(pos) {
    var tracks = getSubtitleTracks();
    if (!tracks.length) { toast('Субтитры недоступны'); return; }
    var hasSel = false, focus = 0, i;
    for (i = 0; i < tracks.length; i++) if (tracks[i].selected) { hasSel = true; focus = i + 1; break; }
    var items = [{ t: 'Выключить', icon: !hasSel ? 'check' : '', a: function () { setSubtitleTrack(-1, ''); } }];
    for (i = 0; i < tracks.length; i++) {
      (function (tr) {
        items.push({ t: tr.label, icon: tr.selected ? 'check' : '', a: function () { setSubtitleTrack(tr.id, tr.label); } });
      })(tracks[i]);
    }
    openPop('ctx', 'Субтитры', items, streamPopPos(pos), focus);
  }

  function openStreamOptions(pos) {
    var p = streamPopPos(pos), items = [];
    var audios = getAudioTracks();
    if (audios.length > 1) {
      var curA = audios[0].label;
      for (var i = 0; i < audios.length; i++) if (audios[i].selected) { curA = audios[i].label; break; }
      items.push({ t: 'Аудиодорожка', icon: 'volume', sub: curA, a: function () { openAudioMenu(p); } });
    }
    var subs = getSubtitleTracks();
    if (subs.length > 0) {
      var curS = 'Выкл';
      for (var j = 0; j < subs.length; j++) if (subs[j].selected) { curS = subs[j].label; break; }
      items.push({ t: 'Субтитры', icon: 'list', sub: curS, a: function () { openSubtitleMenu(p); } });
    }
    items.push({
      t: 'Формат кадра', icon: 'frame', sub: aspectLabel(S.aspect),
      a: function () {
        var arItems = [];
        for (var k = 0; k < ASPECT_MODES.length; k++) {
          (function (m) {
            arItems.push({ t: aspectLabel(m), icon: m === S.aspect ? 'check' : '', a: function () { setAspectMode(m); } });
          })(ASPECT_MODES[k]);
        }
        openPop('ctx', 'Формат кадра', arItems, p, Math.max(0, ASPECT_MODES.indexOf(S.aspect)));
      }
    });
    var large = S.bufMode === 'large';
    items.push({
      t: 'Режим буфера', icon: 'clock', sub: large ? 'Увеличенный' : 'Стандартный',
      a: function () {
        openPop('ctx', 'Режим буфера', [
          { t: 'Стандартный', icon: !large ? 'check' : '', sub: 'быстрое переключение', a: function () { setBufferMode('standard'); } },
          { t: 'Увеличенный', icon: large ? 'check' : '', sub: 'для нестабильной сети', a: function () { setBufferMode('large'); } }
        ], p, large ? 1 : 0);
      }
    });
    openPop('ctx', 'Параметры потока', items, p, 0);
  }

  /** Единая точка включения канала: запоминает последний и предыдущий канал, «Недавние», показывает инфо. */
  function play(ch, programme) {
    clearTimeout(P.zapTimer);
    clearBufTimer();
    S.sel = null;
    show('zap', false);
    if (S.cur && S.cur.url !== ch.url) S.prev = S.cur; // для кнопки «предыдущий канал»
    S.cur = ch;
    S.arch = programme || null;
    retries = 0;
    P.forcedHls = false;
    P.hadDisconnect = false;
    P.trouble = false;
    P.buffering = false;
    P.avBuffering = false;
    P.bufStartAt = 0;
    P.bufs = [];
    P.recentRebufs = [];
    P.videoRes = '';
    resumeArchSec = 0;
    resumePaused = false;
    if (!programme) save('last', ch.url);
    addRecent(ch);
    ensureChannelEpg(ch);
    cls(document.body, 'arch', !!S.arch);
    renderArchTag();
    start();
    showInfo();
  }
  function retryPlay() { if (S.cur) { retries = 0; P.forcedHls = false; start(); } }
  function goLive() { if (S.cur) { play(S.cur, null); toast('Прямой эфир'); } }
  function playPrev() { if (S.prev) { var ch = findByUrl(S.prev.url) || S.prev; closeCtl(); play(ch, null); } }

  function position() {
    try { return av ? av.getCurrentTime() / 1000 : video.currentTime || 0; } catch (e) { return 0; }
  }
  function archLength() { return S.arch ? (Math.min(S.arch.e, Date.now()) - S.arch.s) / 1000 : 0; }
  function seek(sec) {
    if (!S.arch) return;
    try {
      if (av) { if (sec > 0) av.jumpForward(sec * 1000); else av.jumpBackward(-sec * 1000); }
      else video.currentTime = Math.max(0, position() + sec);
    } catch (e) { /* поток не перематывается */ }
    renderTimeline();
  }
  function seekTo(sec) {
    if (!S.arch) return;
    var target = Math.max(0, Math.min(archLength(), sec));
    try {
      if (av) {
        if (av.seekTo) av.seekTo(Math.round(target * 1000), function () {}, function () {});
        else seek(target - position());
      } else {
        video.currentTime = target;
      }
    } catch (e) { /* поток не перематывается */ }
    renderTimeline();
  }
  function togglePause() {
    if (!S.cur) return;
    paused = !paused;
    screenSaver(!paused);
    if (paused) { clearBufTimer(); P.buffering = false; }
    else P.lastProgressAt = Date.now();
    try {
      if (av) { if (paused) av.pause(); else av.play(); }
      else if (paused) {
        video.pause();
      } else {
        if (!S.arch && hls && typeof hls.liveSyncPosition === 'number' && isFinite(hls.liveSyncPosition) && hls.liveSyncPosition > 0) {
          var curT = video.currentTime || 0;
          if (hls.liveSyncPosition - curT > 15) video.currentTime = hls.liveSyncPosition;
        }
        var pr = video.play();
        if (pr && pr['catch']) pr['catch'](function () {});
      }
    } catch (e) { /* ничего */ }
    renderArchTag();
    if (shown('ctl')) { renderCtl(); armCtl(); }
    showInfo();
  }

  /** ▲▼ листают плашку канала; поток включается через 400 мс после последнего нажатия. */
  function zap(dir) {
    var list = S.playList.length ? S.playList : S.channels;
    if (!list.length) return;
    var i = list.indexOf(S.sel || S.cur);
    S.sel = list[i < 0 ? 0 : (i + dir + list.length) % list.length];
    $('zap').innerHTML = svg('chevron-up') + svg('chevron-down') + '<span>включится через 0,4 с после последнего нажатия</span>';
    show('zap', true);
    showInfo();
    clearTimeout(P.zapTimer);
    P.zapTimer = setTimeout(commitZap, 400);
  }
  function commitZap() {
    var ch = S.sel;
    S.sel = null;
    show('zap', false);
    if (!ch) return;
    if (ch === S.cur && !S.arch && !P.state) showInfo(); else play(ch, null);
  }

  // ---------- состояния плеера: плавающая монохромная карточка загрузки/буфера/ошибок ----------
  function updateStateSel() {
    var el = $('state');
    if (!el || !el.querySelectorAll) return;
    var btns = el.querySelectorAll('.btn');
    for (var i = 0; i < btns.length; i++) cls(btns[i], 'sel', i === P.stateBtn);
  }
  function setState(name) {
    var el = $('state'), ch = S.cur;
    if (P.state !== name) P.stateBtn = 0;
    P.state = name;
    if (!name || !ch) { el.className = ''; el.innerHTML = ''; return; }
    var row = '<div class="srow">' + logoHtml(ch) + '<span class="no">' + numText(ch.number) + '</span><span class="nm">' + esc(ch.name) + '</span></div>';
    var html = '';
    if (name === 'loading' || name === 'buffer') {
      html = '<div class="sbox' + (name === 'buffer' ? ' compact' : '') + '">' +
        (name === 'loading' ? row : '') +
        '<div class="sbar"><i></i></div>' +
        '<div class="scap">' + (name === 'loading' ? 'Подключаемся к каналу…' : 'Подгружаем поток…') + '</div></div>';
    } else {
      var title, text, icon = 'alert', buttons;
      if (name === 'error') {
        icon = 'warning'; title = 'Канал не включился';
        text = 'Нет связи с сервером провайдера. OK — выбрать, ◀▶ — кнопки, ▲▼ — другой канал.';
        buttons = [['retry', 'Повторить'], ['guide', 'Список каналов']];
      } else if (name === 'denied') {
        title = 'Канал недоступен';
        text = 'Провайдер не отдаёт этот поток (ошибка ' + P.code + '). Обычно это ограничение подписки.';
        buttons = [['guide', 'Другой канал']];
      } else {
        title = 'Есть звук, нет изображения';
        text = 'Канал передаёт только звук или изображение ещё не пришло.';
        buttons = [['retry', 'Повторить']];
      }
      if (P.stateBtn >= buttons.length) P.stateBtn = 0;
      html = '<div class="sbox">' + row + svg(icon, 'big ' + (name === 'error' ? 'warn' : 'err')) + '<div class="st">' + title + '</div><div class="sx">' + text + '</div><div class="btns">';
      for (var i = 0; i < buttons.length; i++) html += '<span class="btn' + (i === 0 ? ' primary' : '') + (i === P.stateBtn ? ' sel' : '') + '" data-a="' + buttons[i][0] + '" data-sb="' + i + '">' + buttons[i][1] + '</span>';
      html += '</div></div>';
    }
    el.className = 'on ' + name;
    el.innerHTML = html;
  }
  /** OK в плеере, когда показана ошибка: нажимает выбранную кнопку блока. */
  function stateAction() {
    if (P.state === 'error') { if (P.stateBtn === 1) openGuide(); else retryPlay(); return true; }
    if (P.state === 'noimage') { retryPlay(); return true; }
    if (P.state === 'denied') { openGuide(); return true; }
    return false;
  }

  // ---------- открытый Live OSD (Lampa style), верхняя строка ----------
  function archText() { return S.arch ? 'Запись · ' + whenText(S.arch.s, Date.now()) : ''; }
  function renderTopMeta() {
    var el = $('osdMeta');
    if (!el) return;
    var arch = !S.sel && S.arch, html = '';
    if (P.videoRes) html += '<span class="mpill">' + esc(P.videoRes) + '</span>';
    if (!arch) html += '<span class="mpill lv"><i></i>Эфир</span>';
    if (el.innerHTML !== html) el.innerHTML = html;
  }
  function renderArchTag() {
    var html = '';
    if (S.arch) html += '<span class="tag">' + svg('history') + archText() + '</span>';
    if (paused) html += '<span class="pz">Пауза</span>';
    $('archTag').innerHTML = html;
  }
  function renderOsd() {
    var ch = S.sel || S.cur;
    if (!ch) return;
    renderTopMeta();
    var now = Date.now(), arch = !S.sel && S.arch, e = epgFor(ch), p = e ? progAt(e, now) : -1, line;
    var nextIdx = -1;
    if (e && e.s && e.s.length) {
      if (arch) {
        var ai = e.s.indexOf(arch.s);
        if (ai >= 0 && ai + 1 < e.s.length) nextIdx = ai + 1;
      } else if (p >= 0) {
        if (p + 1 < e.s.length) nextIdx = p + 1;
      } else {
        var lo = 0, hi = e.s.length - 1;
        while (lo <= hi) {
          var mid = (lo + hi) >> 1;
          if (e.s[mid] > now) { nextIdx = mid; hi = mid - 1; } else lo = mid + 1;
        }
      }
    }
    var nextInline = nextIdx >= 0 ? '<span class="sep">|</span><span class="nt">' + clock(e.s[nextIdx]) + ' ' + esc(e.t[nextIdx] || 'Без названия') + '</span>' : '';
    if (arch) {
      var len = Math.max(1, archLength());
      line = '<span class="tm">' + clock(arch.s) + ' – ' + clock(arch.e) + '</span><span class="tt">' + esc(arch.t) + '</span>' +
        '<span class="bar rec"><i style="width:' + Math.min(100, Math.round(position() * 100 / len)) + '%"></i></span>' + nextInline;
    } else if (p >= 0) {
      line = '<span class="tm">' + clock(e.s[p]) + ' – ' + clock(e.e[p]) + '</span><span class="tt">' + esc(e.t[p] || 'Без названия') + '</span>' + bar(e.s[p], e.e[p], now, 'lv') + nextInline;
    } else {
      line = '<span class="empty">' + (epgBusy ? 'Телепрограмма загружается…' : 'Нет телепрограммы') + '</span>' + nextInline;
    }
    var html = '<div class="osd-row">' +
      logoHtml(ch, 'big') +
      '<div class="num">' + svg('chevron-up') + '<b>' + numText(ch.number) + '</b>' + svg('chevron-down') + '</div>' +
      '<div class="tx">' +
      (ch.group ? '<div class="grp">' + esc(ch.group) + '</div>' : '') +
      '<div class="nm">' + esc(ch.name) + '</div>' +
      '<div class="line">' + line + '</div>' +
      '</div>' +
      '<span class="ost" data-a="stream" role="button" aria-label="Параметры потока" title="Параметры потока">' + svg('frame') + '</span>' +
      '</div>';
    if (html !== osdHtml) { osdHtml = html; $('osd').innerHTML = html; }
  }
  var osdHtml = '';
  function renderTopRight() {
    var el = $('topRight');
    if (shown('ctl')) el.innerHTML = '<div class="hints">' + (P.bi < 0 ? hint('lr', 'Перемотка') + hint('ok', P.scrub !== null ? 'Перейти' : paused ? 'Продолжить' : 'Пауза', 'ok') + hint('d', 'Кнопки', 'down')
      : hint('lr', 'Выбор') + hint('ok', 'Нажать', 'ok') + hint('u', 'Шкала', 'up')) + hint('back', 'Скрыть', 'back') + '</div>';
    else el.innerHTML = '<span class="clk">' + clock(Date.now()) + '</span>';
    cls(el, 'on', shown('ctl') || shown('osd') && !shown('vol'));
  }
  function showInfo() {
    if (!S.cur || !playerZone()) return;
    if (shown('ctl')) { renderTopRight(); return; }
    cls(document.body, 'osdon', true);
    renderOsd();
    show('osd', true);
    renderTopRight();
    clearTimeout(P.infoTimer);
    if (!(S.arch && paused)) P.infoTimer = setTimeout(hideInfo, 5000);
  }
  function hideInfo() {
    clearTimeout(P.infoTimer);
    show('osd', false);
    cls(document.body, 'osdon', false);
    renderTopRight();
  }
  function playerZone() { return S.zone === 'play' || S.zone === 'ctl'; }
  setInterval(function () {
    if (shown('osd')) { renderOsd(); renderTopRight(); }
    if (shown('ctl') && S.arch) renderTimeline();
  }, 1000);

  // ---------- панель архива: монохромный YouTube TV док ----------
  // Фокус P.bi = -1 — на шкале: ◀▶ двигают метку, через 0,8 с или по OK запись переходит туда.
  // ▼ — к кнопкам: пред. передача, −30 с, Пауза/Старт, +30 с, след. передача, В эфир, Параметры потока.
  function adjArchive(dir) {
    var ch = S.cur, a = S.arch;
    if (!ch || !a || !ch.catchupDays) return null;
    var e = epgFor(ch);
    if (!e || !e.s || !e.s.length) return null;
    var idx = e.s.indexOf(a.s);
    if (idx < 0) return null;
    var next = idx + dir;
    if (next < 0 || next >= e.s.length) return null;
    var now = Date.now(), from = now - ch.catchupDays * DAY;
    if (e.s[next] < from || e.e[next] > now) return null;
    return { s: e.s[next], e: e.e[next], t: e.t[next] || 'Без названия', d: descAt(e, next), arch: true };
  }
  function clampBubbleLeft(pc, trackW, bubW) {
    var pct = Math.max(0, Math.min(100, pc));
    var w = trackW > 0 ? trackW : 1664;
    var bw = bubW > 0 ? bubW : 120;
    if (w <= bw) return Math.round(w / 2);
    return Math.round(Math.max(bw / 2, Math.min(w - bw / 2, w * pct / 100)));
  }
  function ctlButtons() {
    return [
      { id: 'prev', icon: 'skip-prev', t: 'Предыдущая передача', off: !adjArchive(-1) },
      { id: 'rew', icon: 'rewind', t: '−30 с', off: position() < 1 },
      { id: 'pause', icon: paused ? 'play' : 'pause', t: paused ? 'Продолжить' : 'Пауза', big: true },
      { id: 'fwd', icon: 'forward', t: '+30 с', off: archLength() - position() < 30 },
      { id: 'next', icon: 'skip-next', t: 'Следующая передача', off: !adjArchive(1) },
      { id: 'live', icon: 'back', t: 'В эфир', text: 'В эфир', right: true },
      { id: 'stream', icon: 'frame', t: 'Параметры потока', right: true, stbtn: true }];
  }
  function findCtlBtn(id) {
    for (var i = 0; i < P.btns.length; i++) if (P.btns[i].id === id && !P.btns[i].off) return i;
    for (var j = 0; j < P.btns.length; j++) if (!P.btns[j].off) return j;
    return 0;
  }
  function renderCtl() {
    var b = P.btns = ctlButtons(), centerHtml = '', rightHtml = '', ch = S.cur, a = S.arch;
    if (!a || !ch) return;
    if (P.bi >= b.length) P.bi = b.length - 1;
    if (P.bi >= 0 && b[P.bi] && b[P.bi].off) P.bi = findCtlBtn('pause');
    var foc = S.zone === 'ctl', bar = foc && P.bi < 0;
    var len = Math.max(1, archLength()), pos = Math.min(len, P.scrub !== null ? P.scrub : position()), buf = 0, pc = Math.max(0, Math.min(100, pos * 100 / len));
    try { if (!av && video.buffered.length) buf = video.buffered.end(video.buffered.length - 1); } catch (e) { buf = 0; }
    for (var i = 0; i < b.length; i++) {
      var btnHtml = '<span role="button" aria-label="' + b[i].t + '" title="' + b[i].t + '" class="cb' + (i === P.bi && foc ? ' sel' : '') + (b[i].off ? ' off' : '') + (b[i].big ? ' big' : '') +
        (b[i].text ? ' live' : '') + (b[i].stbtn ? ' stbtn' : '') + '" data-z="ctl" data-i="' + i + '">' + svg(b[i].icon) + (b[i].text || '') + '</span>';
      if (b[i].right) rightHtml += btnHtml;
      else centerHtml += btnHtml;
    }
    var layout = '<div class="ctop">' +
      '<div class="cinfo">' +
      '<div class="pn">' + esc(a.t) + '</div>' +
      '<div class="psub"><span class="cno">' + numText(ch.number) + '</span><span class="cnm">' + esc(ch.name) + '</span><span class="cbadge">Запись</span><span class="cwhen">' + esc(whenText(a.s, Date.now())) + '</span></div>' +
      '</div>' +
      '<div class="ctime"></div>' +
      '</div>' +
      '<div class="sb-wrap"><div class="sb' + (bar ? ' on' : '') + '" data-a="seek" role="slider" aria-label="Перемотка"><i class="bf"></i>' +
      '<i class="fl"></i><i class="th"></i>' + (bar ? '<span class="bub"></span>' : '') + '</div></div>' +
      '<div class="br">' + centerHtml + '<div class="bright">' + rightHtml + '</div></div>';
    var el = $('ctl');
    if (layout !== P.ctlHtml || !el.firstChild) { P.ctlHtml = layout; el.innerHTML = layout; }
    var sb = el.querySelector('.sb');
    if (sb) {
      sb.setAttribute('aria-valuetext', duration(pos));
      var bf = sb.querySelector('.bf'), fl = sb.querySelector('.fl'), th = sb.querySelector('.th'), bub = sb.querySelector('.bub');
      if (bf) bf.style.width = Math.min(100, buf * 100 / len) + '%';
      if (fl) fl.style.width = pc + '%';
      if (th) th.style.left = pc + '%';
      if (bub) {
        bub.textContent = duration(pos);
        var sbW = sb.clientWidth || 1664, bubW = bub.offsetWidth || 120;
        bub.style.left = clampBubbleLeft(pc, sbW, bubW) + 'px';
      }
    }
    var ctime = el.querySelector('.ctime');
    if (ctime) {
      var timeHtml = duration(pos) + ' <span>/ ' + duration(len) + '</span>';
      if (ctime.innerHTML !== timeHtml) ctime.innerHTML = timeHtml;
    }
    renderTopRight();
  }
  /** Раз в секунду, пока панель открыта: время и бегунок. */
  function renderTimeline() { if (S.arch && shown('ctl')) renderCtl(); }
  function armCtl() {
    clearTimeout(P.ctlTimer);
    if (!(S.arch && paused)) P.ctlTimer = setTimeout(function () { if (!overCtl && P.scrub === null) closeCtl(); else armCtl(); }, 4000);
  }
  /** focusId: 'bar' — шкала, иначе id кнопки. */
  function openCtl(focusId) {
    if (!S.cur || !S.arch) return;
    if (S.zone !== 'play' && S.zone !== 'ctl') return;
    var b = ctlButtons();
    if (S.zone !== 'ctl' || focusId) {
      P.bi = -1;
      for (var i = 0; i < b.length; i++) if (b[i].id === focusId) P.bi = i;
    }
    S.zone = 'ctl';
    cls(document.body, 'ctl', true);
    hideInfo();
    show('ctl', true);
    renderCtl();
    armCtl();
  }
  function closeCtl() {
    clearTimeout(P.ctlTimer);
    clearTimeout(P.scrubTimer);
    P.scrub = null;
    if (!shown('ctl')) return;
    show('ctl', false);
    cls(document.body, 'ctl', false);
    if (S.zone === 'ctl') S.zone = 'play';
    renderTopRight();
  }
  /** Шаг перемотки по шкале: 10 с, при удержании — 30 с, минута, две. */
  function scrubStep(dir) {
    if (!S.arch) return;
    var now = Date.now(), len = archLength();
    if (P.scrub === null) { P.scrub = position(); P.scrubN = 0; }
    else P.scrubN = now - P.scrubAt < 600 ? P.scrubN + 1 : 0;
    P.scrubAt = now;
    var step = P.scrubN < 4 ? 10 : P.scrubN < 12 ? 30 : P.scrubN < 24 ? 60 : 120;
    P.scrub = Math.max(0, Math.min(Math.max(0, len - 1), P.scrub + dir * step));
    clearTimeout(P.scrubTimer);
    P.scrubTimer = setTimeout(scrubCommit, 800);
    renderCtl();
    armCtl();
  }
  function scrubCommit() {
    clearTimeout(P.scrubTimer);
    if (P.scrub === null) return;
    var to = P.scrub;
    P.scrub = null;
    seek(to - position());
    renderCtl();
    armCtl();
  }
  /** ◀▶, «Перемотка» и «Пауза» на пульте во время записи. */
  function archKey(dir) { openCtl('bar'); scrubStep(dir); }
  function ctlPress(i) {
    var b = P.btns[i], id = b && b.id;
    if (!b || b.off) return;
    armCtl();
    if (id === 'prev') { var pr = adjArchive(-1); if (pr) { closeCtl(); play(S.cur, pr); } }
    else if (id === 'next') { var nx = adjArchive(1); if (nx) { closeCtl(); play(S.cur, nx); } }
    else if (id === 'rew') { seek(-30); renderCtl(); }
    else if (id === 'fwd') { seek(30); renderCtl(); }
    else if (id === 'pause') togglePause();
    else if (id === 'stream') { closeCtl(); openStreamOptions(); }
    else if (id === 'live') { closeCtl(); goLive(); }
  }
  function keyCtl(code) {
    var b = P.btns, i = P.bi;
    armCtl();
    if (i < 0) {
      if (code === KEY.LEFT || code === KEY.REW) scrubStep(-1);
      else if (code === KEY.RIGHT || code === KEY.FF) scrubStep(1);
      else if (code === KEY.ENTER) { if (P.scrub !== null) scrubCommit(); else togglePause(); }
      else if (code === KEY.DOWN) { scrubCommit(); P.bi = findCtlBtn('pause'); renderCtl(); }
      else if (code === KEY.UP) { /* выше шкалы ничего нет */ }
      else return false;
      return true;
    }
    if (code === KEY.LEFT) { for (i--; i >= 0; i--) if (!b[i].off) { P.bi = i; break; } renderCtl(); }
    else if (code === KEY.RIGHT) { for (i++; i < b.length; i++) if (!b[i].off) { P.bi = i; break; } renderCtl(); }
    else if (code === KEY.ENTER) ctlPress(P.bi);
    else if (code === KEY.UP) { P.bi = -1; renderCtl(); }
    else if (code === KEY.DOWN) { /* ниже кнопок ничего нет */ }
    else return false;
    return true;
  }

  // ---------- громкость и «Без звука» ----------
  // level — мы сами меняем уровень и показываем шкалу; mute — умеем выключить звук.
  // На Samsung и LG уровнем управляет телевизор и показывает свою шкалу (SPEC 7.1, 10.3 п. 3).
  var tvAudio = null;
  try { tvAudio = TIZEN && window.tizen.tvaudiocontrol ? window.tizen.tvaudiocontrol : null; } catch (e0) { tvAudio = null; }
  var VOL = { level: !TIZEN && !WEBOS, mute: !TIZEN || !!tvAudio };
  function applyVolume() {
    try {
      if (tvAudio) { tvAudio.setMute(!!S.muted); return; }
      if (VOL.level) video.volume = Math.max(0, Math.min(1, S.vol / 100));
      video.muted = !!S.muted;
    } catch (e) { /* плеер не дал поменять звук */ }
  }
  function showVol() {
    var el = $('vol');
    markSeen('volume');
    if (VOL.level) {
      el.className = 'on' + (S.muted ? ' muted' : '');
      el.innerHTML = svg(S.muted ? 'mute' : 'volume') + '<span class="t">' + (S.muted ? 'Без звука' : 'Громкость') + '</span><span class="bar"><i style="width:' + S.vol + '%"></i></span><span class="n">' + S.vol + '</span>';
    } else muteTag();
    renderTopRight();
    clearTimeout(P.volTimer);
    P.volTimer = setTimeout(muteTag, 1800);
  }
  /** Значок «Без звука» остаётся, пока звук выключен. */
  function muteTag() {
    var el = $('vol');
    el.className = S.muted ? 'on tag muted' : '';
    el.innerHTML = S.muted ? svg('mute') + '<span class="t">Без звука</span>' : '';
    renderTopRight();
  }
  function setVolume(v) {
    if (!VOL.level) return;
    S.vol = Math.max(0, Math.min(100, Math.round(v)));
    if (S.muted && S.vol > 0) S.muted = false;
    save('vol', S.vol); save('muted', S.muted);
    applyVolume();
    showVol();
    if (shown('ctl')) renderCtl();
  }
  function toggleMute() {
    if (!VOL.mute) return;
    S.muted = !S.muted;
    save('muted', S.muted);
    applyVolume();
    showVol();
    if (shown('ctl')) renderCtl();
  }

  // ---------- номер канала с подсказками ----------
  var N = { on: false, digits: '', items: [], sel: 0, timer: null };

  /** Каналы, чей номер начинается с набранных цифр: сам номер, потом 10–19, потом 100–199 и так далее. */
  function numMatches(digits, max) {
    var n = parseInt(digits, 10), total = S.channels.length, out = [];
    if (!(n > 0)) return out;
    if (n <= total) out.push(S.channels[n - 1]);
    for (var mult = 10; n * mult <= total && out.length < max; mult *= 10)
      for (var k = n * mult; k < (n + 1) * mult && k <= total && out.length < max; k++) out.push(S.channels[k - 1]);
    return out;
  }

  function typeDigit(d) {
    if (!S.channels.length) return;
    if (N.digits.length >= String(S.channels.length).length) N.digits = ''; // номер набран целиком — начинаем новый
    if (!N.digits && d === 0) { if (N.on) numClose(); return; } // номера начинаются с единицы
    N.digits += d;
    numUpdate();
  }

  function numUpdate() {
    var n = parseInt(N.digits, 10);
    N.items = numMatches(N.digits, 4);
    N.sel = 0;
    if (!N.on) { hideInfo(); closeCtl(); }
    N.on = true;
    renderNum();
    // Продолжения у номера нет — переключаем почти сразу; есть из чего выбрать — даём время прочитать
    numArm(!N.items.length ? 2000 : n * 10 > S.channels.length ? 1000 : 3000);
  }

  function renderNum() {
    var html = '', n = parseInt(N.digits, 10), len = String(n).length;
    for (var i = 0; i < N.items.length; i++) {
      var c = N.items[i], num = String(c.number);
      html += chRow(c, i, 'num', i === N.sel, { no: '<em>' + num.substr(0, len) + '</em>' + num.substr(len), nobar: true });
    }
    $('numpad').innerHTML = '<div class="nv">' + esc(N.digits) + '<i></i></div>' +
      (N.items.length ? '<div class="nl" role="listbox">' + html + '</div>' : '<div class="nn">Канала с номером ' + n + ' нет</div>') +
      '<div class="nt"><i id="numBar"></i></div>';
    $('numHints').innerHTML = (N.items.length > 1 ? hint('ud', 'Выбрать') : '') + (N.items.length ? hint('ok', 'Включить', 'ok') : '') + hint('l', 'Стереть', 'left') + hint('back', 'Отмена', 'back');
    show('numpad', true); show('numHints', true);
  }

  /** Отсчёт до переключения: полоска под списком убывает, по окончании включается выбранный канал. */
  function numArm(ms) {
    var b = $('numBar');
    clearTimeout(N.timer);
    N.timer = setTimeout(numCommit, ms);
    // Убывание полоски — единственная анимация дольше 240 мс: это таймер, а не украшение. На старых ТВ её нет.
    b.style.webkitTransition = b.style.transition = 'none';
    b.style.webkitTransform = b.style.transform = 'scaleX(1)';
    if (LITE) return;
    void b.offsetWidth;
    b.style.webkitTransition = '-webkit-transform ' + ms + 'ms linear';
    b.style.transition = 'transform ' + ms + 'ms linear';
    b.style.webkitTransform = b.style.transform = 'scaleX(0)';
  }

  function numClose() {
    clearTimeout(N.timer);
    N.on = false;
    N.digits = '';
    show('numpad', false); show('numHints', false);
  }

  function numCommit() {
    var ch = N.items[N.sel];
    numClose();
    if (!ch) return;
    tuneTo(ch, S.channels, 'all');
  }

  function numKey(code, e) {
    var d = digitOf(code, e);
    if (d >= 0) typeDigit(d);
    else if (code === KEY.UP || code === KEY.DOWN) {
      if (N.items.length > 1) { N.sel = Math.max(0, Math.min(N.items.length - 1, N.sel + (code === KEY.DOWN ? 1 : -1))); renderNum(); numArm(3000); }
    } else if (code === KEY.ENTER) { swallowEnter = true; numCommit(); }
    else if (code === KEY.LEFT || code === KEY.BKSP || code === KEY.DEL) {
      N.digits = N.digits.slice(0, -1);
      if (N.digits) numUpdate(); else numClose();
    } else if (code !== KEY.RIGHT) { numClose(); return false; }
    return true;
  }

  /** Закрывает все слои с фокусом поверх плеера: два фокусируемых слоя одновременно не открыты. */
  function closeLayers() {
    if (N.on) numClose();
    pairStop();
    closeCtl();
    show('searchScr', false); show('pop', false);
    show('guide', false);
    hideInfo();
    S.zone = 'play';
  }
  /** Перерисовывает слой, в котором сейчас фокус. */
  function renderZone() {
    var z = S.zone;
    if (inGuide()) renderGuide();
    else if (z === 'search' || z === 'results') renderSearch();
    else if (z === 'setup' || z === 'pane') renderSetup();
    else if (z === 'ctl') renderCtl();
    else if (z === 'ctx' || z === 'plm') { renderPop(); renderHints(); }
  }

  // ---------- поиск ----------
  var Q = { q: '', en: false, kr: 0, kc: 0, items: [], i: 0, back: 'play', timer: null, sections: [] };
  var RU = 'АБВГДЕЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯ', EN = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  /** Раскладка экранной клавиатуры: ряды клавиш { t — надпись, w — ширина в клавишах, a — действие }. */
  function kbRows() {
    var letters = Q.en ? EN : RU, rows = [], r, i;
    for (i = 0; i < letters.length; i += 8) {
      r = [];
      for (var k = i; k < Math.min(letters.length, i + 8); k++) r.push({ t: letters.charAt(k), w: 1 });
      rows.push(r);
    }
    r = [];
    for (i = 1; i <= 8; i++) r.push({ t: String(i), w: 1 });
    rows.push(r);
    rows.push([{ t: '9', w: 1 }, { t: '0', w: 1 }, { t: 'Пробел', w: 3, a: 'space', sv: true }, { t: '', w: 2, a: 'bksp', icon: 'backspace', sv: true, label: 'Стереть' }]);
    rows.push([{ t: Q.en ? 'РУ' : 'EN', w: 2, a: 'lang', sv: true }, { t: 'Очистить', w: 3, a: 'clear', sv: true }]);
    return rows;
  }
  function openSearch(text) {
    if (!S.channels.length) return;
    var back = S.zone === 'head' ? 'head' : inGuide() ? 'groups' : 'play';
    closeLayers();
    Q.back = back;
    Q.q = text || ''; Q.en = false; Q.kr = 0; Q.kc = 0; Q.i = 0;
    S.zone = 'search';
    show('guide', false);
    show('searchScr', true);
    hydrateEpgForSearch();
    runSearch();
    renderSearch();
  }
  function closeSearch() {
    show('searchScr', false);
    Q.q = ''; Q.items = []; // истории запросов нет
    if (Q.back === 'head') { S.zone = 'play'; openGuide('head'); S.hi = 1; renderGuide(); }
    else if (Q.back === 'groups') { S.zone = 'play'; openGuide('groups'); S.gi = 0; renderGuide(); }
    else { S.zone = 'play'; showInfo(); }
  }
  function searchRe(q) {
    var pat = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/[её]/gi, '[её]');
    try { return new RegExp(pat, 'i'); } catch (e) { return null; }
  }
  /** Подсветка совпадения: жирно и с подчёркиванием (border-bottom — на старых ТВ нет text-underline-offset). */
  function hl(text, re) {
    var m = re ? re.exec(text) : null;
    if (!m || !m[0]) return esc(text);
    return esc(text.substr(0, m.index)) + '<span class="hl">' + esc(m[0]) + '</span>' + esc(text.substr(m.index + m[0].length));
  }
  function runSearch() {
    var q = trim(Q.q), nq = norm(q), re = q ? searchRe(q) : null, num = /^\d+$/.test(q), now = Date.now();
    var chs = [], progs = [], recs = [], groups = [], pls = [], i;
    Q.sections = []; Q.items = [];
    if (!q || !re) { Q.i = 0; return; }
    if (num) {
      for (i = 0; i < S.channels.length && chs.length < 5; i++) {
        var c0 = S.channels[i];
        if ((c0._num || String(c0.number)).indexOf(q) === 0) chs.push(c0);
      }
    }
    for (i = 0; i < S.channels.length && chs.length < 5; i++) {
      var c1 = S.channels[i];
      if (num && (c1._num || String(c1.number)).indexOf(q) === 0) continue;
      if ((c1._norm !== undefined ? c1._norm : norm(c1.name)).indexOf(nq) >= 0) chs.push(c1);
    }
    if (S.epg && !num) {
      var done = {};
      for (i = 0; i < S.channels.length && (progs.length < 60 || recs.length < 60); i++) {
        var c = S.channels[i], e = epgFor(c);
        if (!e) continue;
        var id = c.tvgId || key2(c.name);
        if (done[id]) continue;
        done[id] = 1;
        var lo = 0, hi = e.s.length - 1, first = e.s.length, k;
        while (lo <= hi) { var mid = (lo + hi) >> 1; if (e.e[mid] > now) { first = mid; hi = mid - 1; } else lo = mid + 1; }
        for (k = first; k < e.s.length && progs.length < 60; k++) if (re.test(e.t[k])) progs.push({ ch: c, s: e.s[k], e: e.e[k], t: e.t[k] });
        if (c.catchupDays) {
          var from = now - c.catchupDays * DAY;
          for (k = first - 1; k >= 0 && e.s[k] >= from && recs.length < 60; k--) if (re.test(e.t[k])) recs.push({ ch: c, s: e.s[k], e: e.e[k], t: e.t[k], rec: true });
        }
      }
      progs.sort(function (a, b) { return a.s - b.s; });
      recs.sort(function (a, b) { return b.s - a.s; });
    }
    for (i = 0; i < S.menu.length && groups.length < 5; i++) {
      var m = S.menu[i];
      if (m.id.indexOf('g:') === 0 && (m._norm !== undefined ? m._norm : norm(m.title)).indexOf(nq) >= 0) groups.push(m);
    }
    for (i = 0; i < S.playlists.length && pls.length < 5; i++) {
      if (norm(S.playlists[i].name).indexOf(nq) >= 0) pls.push(S.playlists[i]);
    }
    function add(name, note, list, type, isNewKey, total) {
      var sec = { name: name, note: note, from: Q.items.length, n: Math.min(5, list.length), total: total === undefined ? list.length : total, isNew: isNewKey, type: type };
      for (var j = 0; j < sec.n; j++) Q.items.push({ type: type, v: list[j] });
      Q.sections.push(sec);
    }
    add('Каналы', '', chs, 'ch');
    if (S.epg) { if (!num) { add('Передачи', 'сейчас и позже', progs, 'prog', 'progsearch'); add('Записи', '', recs, 'prog', 'progsearch'); } }
    else if (epgBusy) Q.sections.push({ name: 'Передачи', status: 'Телепрограмма загружается — передачи появятся через минуту', n: 0, from: Q.items.length });
    add('Группы', '', groups, 'group');
    if (S.playlists.length > 1) add('Плейлисты', '', pls, 'pl', 'playlists');
    Q.i = Math.max(0, Math.min(Q.i, Q.items.length - 1));
    Q.re = re;
  }
  function searchSoon() {
    clearTimeout(Q.timer);
    if (!trim(Q.q)) { runSearch(); renderSearch(); return; }
    var qEl = document.querySelector ? document.querySelector('#searchScr .q') : null;
    if (qEl) qEl.textContent = Q.q;
    Q.timer = setTimeout(function () { runSearch(); renderSearch(); }, 180);
  }
  function resultRow(it, i, sel) {
    var now = Date.now(), v = it.v;
    if (it.type === 'ch') {
      var num = /^\d+$/.test(trim(Q.q)) && String(v.number).indexOf(trim(Q.q)) === 0;
      return chRow(v, i, 'results', sel, { name: num ? esc(v.name) : hl(v.name, Q.re), no: num ? '<em>' + trim(Q.q) + '</em>' + String(v.number).substr(trim(Q.q).length) : '', nobar: true });
    }
    if (it.type === 'prog') {
      var live = v.s <= now && v.e > now;
      var when = live ? 'идёт сейчас, до ' + clock(v.e) : v.rec ? (dayDiff(v.s, now) === 0 ? 'сегодня' : dayDiff(v.s, now) === -1 ? 'вчера' : dateText(v.s)) + ' · запись есть'
        : dayDiff(v.s, now) === 0 ? 'сегодня' : dayDiff(v.s, now) === 1 ? 'завтра' : dateText(v.s);
      return '<div role="option" aria-selected="' + !!sel + '" data-z="results" data-i="' + i + '" class="rp' + (sel ? ' sel' : '') + '"><span class="tm">' + clock(v.s) + '</span><span class="tx"><span class="t1">' + hl(v.t, Q.re) + '</span>' +
        '<span class="sub">' + esc(v.ch.name) + ' · ' + when + '</span></span>' + (live ? '<span class="live"><i></i>Эфир</span>' : v.rec ? svg('history') : '') + '</div>';
    }
    var title = it.type === 'group' ? v.title : v.name, sub = it.type === 'group' ? chCount(v.list.length) : v.id === S.activePl ? 'Активный' : v.count ? chCount(v.count) : '';
    return '<div role="option" aria-selected="' + !!sel + '" data-z="results" data-i="' + i + '" class="rp' + (sel ? ' sel' : '') + '"><span class="tm">' + svg(it.type === 'group' ? 'folder' : 'list') + '</span><span class="tx"><span class="t1">' + hl(title, Q.re) + '</span>' +
      '<span class="sub">' + sub + '</span></span></div>';
  }
  function resultsHtml(focus) {
    var html = '', q = trim(Q.q);
    if (!q) return '';
    if (!Q.items.length && !(Q.sections.length && Q.sections.some(function (s) { return s.status; })))
      return emptyState('search', 'Ничего не нашлось', 'Попробуйте короче или наберите номер канала цифрами.');
    for (var k = 0; k < Q.sections.length; k++) {
      var s = Q.sections[k];
      html += '<div class="sect"><b>' + s.name + '</b><span>' + (s.status ? '' : (s.note ? s.note + (s.n ? ' · ' : '') : '') + (s.n ? s.n : s.note ? ' · не найдено' : 'не найдено')) + '</span>' + (s.isNew && s.n ? newTag(s.isNew) : '') + '</div>';
      if (s.status) html += '<div class="status"><span class="spin"></span>' + s.status + '</div>';
      for (var i = s.from; i < s.from + s.n; i++) html += resultRow(Q.items[i], i, focus && i === Q.i);
    }
    return html;
  }
  function renderSearch() {
    var rows = kbRows(), kb = '', focus = S.zone === 'search', it = Q.items[Q.i];
    for (var r = 0; r < rows.length; r++) {
      kb += '<div class="kr">';
      for (var c = 0; c < rows[r].length; c++) {
        var k = rows[r][c];
        kb += '<span class="k' + (k.sv ? ' sv' : '') + (focus && r === Q.kr && c === Q.kc ? ' sel' : '') + '" style="width:' + (k.w * 80 - 8) + 'px" data-z="search" data-i="' + (r * 10 + c) + '"' +
          (k.label ? ' aria-label="' + k.label + '"' : '') + '>' + (k.icon ? svg(k.icon) : k.t) + '</span>';
      }
      kb += '</div>';
    }
    var h;
    if (focus) h = hint('ok', 'Ввести букву', 'ok') + (Q.items.length ? hint('r', 'К результатам', 'right') : '') + hint('0–9', 'Цифры') + hint('back', 'Закрыть', 'back');
    else h = hint('ok', it && it.type === 'prog' && it.v.rec ? 'Смотреть запись' : 'Смотреть', 'ok') + (it && (it.type === 'ch' || it.type === 'prog') ? hint('hold', favWord(it.type === 'ch' ? it.v : it.v.ch), 'ctx') : '') + hint('l', 'К клавиатуре', 'left') + hint('back', 'К клавиатуре', 'back');
    $('searchScr').innerHTML = '<div class="top"><b>Поиск</b><span>' + headDate(Date.now()) + '</span></div>' +
      '<div class="sl"><div class="qbox">' + svg('search') + '<span class="q">' + esc(Q.q) + '</span><i class="caret"></i></div><div class="kb">' + kb + '</div>' +
      '<div class="kh">Цифры — поиск по номеру канала. Пульт с цифрами тоже работает.</div></div>' +
      '<div class="sr" role="listbox">' + resultsHtml(!focus) + '</div><div class="hints">' + h + '</div>';
    // Результатов больше, чем помещается: подвигаем список так, чтобы строка в фокусе была видна
    var sr = document.querySelector('#searchScr .sr'), se = sr.querySelector('.sel');
    if (se && se.offsetTop + se.offsetHeight > sr.clientHeight) sr.scrollTop = se.offsetTop + se.offsetHeight - sr.clientHeight + 8;
  }
  function kbPress() {
    var k = kbRows()[Q.kr][Q.kc];
    if (!k) return;
    if (k.a === 'space') { if (Q.q && Q.q.charAt(Q.q.length - 1) !== ' ') Q.q += ' '; }
    else if (k.a === 'bksp') Q.q = Q.q.slice(0, -1);
    else if (k.a === 'clear') Q.q = '';
    else if (k.a === 'lang') { Q.en = !Q.en; Q.kr = kbRows().length - 1; Q.kc = 0; renderSearch(); return; }
    else if (Q.q.length < 40) Q.q += Q.q ? k.t.toLowerCase() : k.t;
    Q.i = 0;
    searchSoon();
  }
  function kbX(row, col) { var x = 0; for (var i = 0; i < col; i++) x += row[i].w; return x; }
  function keySearch(code, e) {
    var rows = kbRows(), row = rows[Q.kr], d = digitOf(code, e), ch = e && e.key && e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey ? e.key : '';
    if (d >= 0) { if (Q.q.length < 40) Q.q += d; Q.i = 0; searchSoon(); return; }
    if (ch && /[a-zа-яё ]/i.test(ch)) { if (e.preventDefault) e.preventDefault(); if (Q.q.length < 40) Q.q += ch; Q.i = 0; searchSoon(); return; }
    if (code === KEY.BKSP || code === KEY.DEL) { if (e.preventDefault) e.preventDefault(); Q.q = Q.q.slice(0, -1); Q.i = 0; searchSoon(); return; }
    if (code === KEY.LEFT) { if (Q.kc > 0) Q.kc--; }
    else if (code === KEY.RIGHT) {
      if (Q.kc < row.length - 1) Q.kc++;
      else if (Q.items.length) { clearTimeout(Q.timer); runSearch(); S.zone = 'results'; markSeenLater('progsearch'); }
    } else if (code === KEY.UP || code === KEY.DOWN) {
      var r = Q.kr + (code === KEY.UP ? -1 : 1);
      if (r < 0 || r >= rows.length) return;
      // остаёмся в той же колонке: ищем клавишу, которая накрывает ту же позицию
      var x = kbX(row, Q.kc), acc = 0, col = rows[r].length - 1;
      for (var i = 0; i < rows[r].length; i++) { if (x < acc + rows[r][i].w) { col = i; break; } acc += rows[r][i].w; }
      Q.kr = r; Q.kc = col;
    } else if (code === KEY.ENTER) { kbPress(); return; }
    else return;
    renderSearch();
  }
  function resultChoose() {
    var it = Q.items[Q.i], now = Date.now();
    if (!it) return;
    var v = it.v;
    if (it.type === 'ch') tuneTo(v, S.channels, 'all');
    else if (it.type === 'prog') {
      if (v.s <= now && v.e > now) tuneTo(v.ch, S.channels, 'all');
      else if (v.rec) { closeLayers(); play(v.ch, { s: v.s, e: v.e, t: v.t || 'Без названия' }); }
      else { closeLayers(); S.zone = 'play'; openGuide(); showProgramme(v.ch, v.s); }
    } else if (it.type === 'group') { closeLayers(); openGuide(); selectMenu(v.id); S.zone = S.list.length ? 'channels' : 'groups'; renderGuide(); }
    else if (it.type === 'pl') { closeLayers(); activatePlaylist(v, function (ok) { if (ok) openGuide(); }); if (v.id === S.activePl) openGuide(); }
  }
  function keyResults(code) {
    if (code === KEY.UP) { if (Q.i > 0) Q.i--; }
    else if (code === KEY.DOWN) { if (Q.i < Q.items.length - 1) Q.i++; }
    else if (code === KEY.LEFT) S.zone = 'search';
    else if (code === KEY.ENTER) { resultChoose(); return; }
    else return;
    renderSearch();
  }

  // ---------- обновления ----------
  // Приложение обновляется само: скачивает из релиза файл iptv-web.json (разметка, стили и код одним
  // набором), кладёт его в хранилище и перезапускается — загрузчик boot.js запустит уже новую версию.
  // Каналы, избранное и настройки лежат в том же хранилище и никуда не деваются.
  var BOOT = window.__iptvBoot || null;        // чем нас запустили; нет — открыта страница без загрузчика
  var SHELL = window.__iptvShell || 0;
  var U = { xhr: null, status: '', kind: '' };

  function setUpd(text, kind) { U.status = text; U.kind = kind || ''; if (S.zone === 'setup' || S.zone === 'pane') renderSetup(); }

  function checkUpdate(manual) {
    setUpd('Проверяю…');
    fetchText('https://api.github.com/repos/' + REPO + '/releases/latest', function (text) {
      var version = '';
      try { version = String(JSON.parse(text).tag_name || '').replace(/^v/, ''); } catch (e) { /* не JSON */ }
      save('updCheck', Date.now());
      if (version && newer(version, VERSION)) {
        S.update = version;
        setUpd('Вышла версия ' + version, 'ok');
        if (manual || splashGone) updateDialog();
      } else setUpd('У вас последняя версия');
    }, function () { setUpd('Не получилось проверить', 'err'); });
  }

  function updateLater() {
    if (U.xhr) { try { U.xhr.abort(); } catch (e) { /* уже завершён */ } U.xhr = null; }
    S.update = null; // до следующего запуска не напоминаем
    closeDialog();
  }
  function updateDialog() {
    if (!S.update || S.zone === 'dialog') return;
    if (S.zone !== 'play' && S.zone !== 'setup' && S.zone !== 'pane') return; // не перебиваем выбор канала
    if (!SHELL) { manualDialog(); return; }
    openDialog({ title: 'Вышла версия ' + S.update, onBack: updateLater,
      text: 'Сейчас установлена версия ' + VERSION + '. Обновление скачается и установится само, это займёт несколько секунд.',
      buttons: [{ t: 'Обновить', primary: true, a: startUpdate }, { t: 'Позже', a: updateLater }] });
  }
  /** Обновление, которое приложение не может поставить само: меняется сам пакет, а не только его содержимое. */
  function manualDialog() {
    openDialog({ title: 'Вышла версия ' + S.update, onBack: updateLater,
      text: 'Это обновление меняет сам пакет приложения, поэтому на телевизоре ' + PLATFORM_NAME + ' его нужно поставить с компьютера — так же, как в первый раз. Каналы и настройки сохранятся.',
      buttons: [{ t: 'Понятно', primary: true, a: updateLater }] });
  }
  function updateFailed(reason) {
    U.xhr = null;
    openDialog({ title: 'Не удалось обновиться', onBack: updateLater,
      buttons: [{ t: 'Повторить', primary: true, a: startUpdate }, { t: 'Отмена', a: updateLater }],
      text: 'Причина: ' + reason + '. Приложение работает как раньше, обновиться можно позже из настроек.' });
  }
  function startUpdate() {
    var version = S.update, x = new XMLHttpRequest();
    if (!version) { updateLater(); return; }
    openDialog({ title: 'Скачиваю версию ' + version + '…', text: 'Это займёт несколько секунд. Каналы, избранное и настройки сохранятся.',
      progress: true, onBack: updateLater, buttons: [{ t: 'Отмена', a: updateLater }] });
    U.xhr = x;
    try { x.open('GET', 'https://github.com/' + REPO + '/releases/download/v' + version + '/iptv-web.json', true); } catch (e) { updateFailed('неверный адрес обновления'); return; }
    x.timeout = 60000;
    x.onprogress = function (e) { if (e.lengthComputable && e.total && $('dFill')) $('dFill').style.width = Math.round(e.loaded * 100 / e.total) + '%'; };
    x.onload = function () {
      if (U.xhr !== x) return;
      if (x.status >= 200 && x.status < 300) installUpdate(x.responseText, version);
      else updateFailed(x.status === 404 ? 'в релизе ' + version + ' нет файла обновления' : 'сервер ответил ' + x.status);
    };
    x.onerror = function () { if (U.xhr === x) updateFailed('нет связи с сервером'); };
    x.ontimeout = function () { if (U.xhr === x) updateFailed('сервер не отвечает'); };
    try { x.send(); } catch (e2) { updateFailed('нет связи с сервером'); }
  }
  /** Проверяет скачанный набор, сохраняет его и перезапускает приложение уже в новой версии. */
  function installUpdate(text, version) {
    var b = null, stored = false;
    U.xhr = null;
    try { b = JSON.parse(text); } catch (e) { /* не JSON */ }
    if (!b || b.format !== 1 || typeof b.js !== 'string' || typeof b.html !== 'string' || typeof b.css !== 'string' ||
      typeof b.version !== 'string' || !newer(b.version, VERSION) || b.js.indexOf('__iptvState') < 0) {
      updateFailed('файл обновления повреждён');
      return;
    }
    if (b.shell > SHELL) { manualDialog(); return; }
    function put() {
      try { window.localStorage.setItem('iptv_bundle', text); return true; } catch (e) { return false; }
    }
    stored = put();
    if (!stored) {
      // Места не хватило: освобождаем его за счёт сохранённого списка каналов — он скачается заново
      try { window.localStorage.removeItem('iptv_m3u'); } catch (e2) { /* хранилище недоступно */ }
      stored = put();
    }
    if (!stored) { updateFailed('не хватило памяти, отведённой приложению'); return; }
    try { window.localStorage.removeItem('iptv_bundleBoot'); } catch (e3) { /* хранилище недоступно */ }
    save('updatedTo', b.version);
    openDialog({ title: 'Версия ' + b.version + ' установлена', text: 'Перезапускаю приложение…', progress: true, buttons: [] });
    D.busy = true;
    $('dFill').style.width = '100%';
    stopPlayer();
    setTimeout(function () { window.location.reload(); }, 900);
  }
  /** После заставки говорим, чем закончилось обновление. */
  function bootReport() {
    if (load('updatedTo', '') === VERSION) toast('Приложение обновлено до версии ' + VERSION, 'ok');
    else if (BOOT && BOOT.failed) toast('Обновление не запустилось — работает версия ' + VERSION, 'warn');
    save('updatedTo', '');
  }

  // ---------- плагины: запуск ----------
  function plugName(p) { return p.name || p.id || p.url; }
  function pluginError(index, hook, text) {
    var p = S.plugins[index];
    if (!p) return;
    p.lastError = { time: Date.now(), message: String(text).substr(0, 300), hook: hook };
    save('plugins', S.plugins);
  }
  function runPlugin(code, index, quiet) {
    PL.setSource(index);
    try { (new Function(code))(); return true; }
    catch (e) { if (!quiet) pluginError(index, 'file', e); return false; }
    finally { PL.setSource(-1); }
  }
  function syncPluginMeta() {
    PL.list().forEach(function (m) {
      var p = S.plugins[m.source];
      if (!p) return;
      p.author = m.author; p.hasPlaylist = !!m.hasPlaylist; p.hasStream = !!m.hasStream;
    });
  }
  function bootPlugins() {
    PL.setHost({ version: VERSION, platform: PLATFORM, toast: function (t) { toast(t); }, log: function (t) { if (window.console) window.console.log('[plugin] ' + t); },
      // Ошибки плагинов вне раздела «Плагины» не показываются — только записываются в карточку
      error: function (id, hook, text, source) { pluginError(source, hook, text); } });
    S.plugins.forEach(function (p, i) { if (p.enabled && p.code) { p.lastError = null; runPlugin(p.code, i); } });
    PL.start();
    syncPluginMeta();
    save('plugins', S.plugins);
    // Свежие версии плагинов подтягиваем в фоне — они заработают со следующего запуска
    S.plugins.forEach(function (p) {
      if (!p.enabled) return;
      fetchText(p.url, function (code) { if (code && code !== p.code && /IPTV\s*\.\s*plugin/.test(code)) { p.code = code; save('plugins', S.plugins); } }, function () {});
    });
  }

  // ---------- чистый ES5 крипто-модуль и генератор QR (без crypto.subtle/fetch/EventSource для Tizen 2.4 file://) ----------
  function utf8Encode(str) {
    var out = [], s = String(str), i = 0, len = s.length, c, c2;
    for (; i < len; i++) {
      c = s.charCodeAt(i);
      if (c < 0x80) {
        out.push(c);
      } else if (c < 0x800) {
        out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
      } else if ((c & 0xfc00) === 0xd800 && i + 1 < len && ((s.charCodeAt(i + 1) & 0xfc00) === 0xdc00)) {
        c2 = s.charCodeAt(++i);
        c = 0x10000 + (((c & 0x3ff) << 10) | (c2 & 0x3ff));
        out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 0x3f), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
      } else {
        out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
      }
    }
    return out;
  }
  function utf8Decode(bytes) {
    var out = '', i = 0, len = bytes.length, b0, b1, b2, b3, cp;
    while (i < len) {
      b0 = bytes[i++] & 255;
      if (b0 < 0x80) {
        out += String.fromCharCode(b0);
      } else if ((b0 & 0xe0) === 0xc0 && i < len) {
        b1 = bytes[i++] & 0x3f;
        out += String.fromCharCode(((b0 & 0x1f) << 6) | b1);
      } else if ((b0 & 0xf0) === 0xe0 && i + 1 < len) {
        b1 = bytes[i++] & 0x3f; b2 = bytes[i++] & 0x3f;
        out += String.fromCharCode(((b0 & 0x0f) << 12) | (b1 << 6) | b2);
      } else if ((b0 & 0xf8) === 0xf0 && i + 2 < len) {
        b1 = bytes[i++] & 0x3f; b2 = bytes[i++] & 0x3f; b3 = bytes[i++] & 0x3f;
        cp = (((b0 & 0x07) << 18) | (b1 << 12) | (b2 << 6) | b3) - 0x10000;
        out += String.fromCharCode(0xd800 | (cp >> 10), 0xdc00 | (cp & 0x3ff));
      }
    }
    return out;
  }
  var B64U_ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  var B64U_REV = (function () {
    var map = {};
    for (var i = 0; i < B64U_ABC.length; i++) map[B64U_ABC.charAt(i)] = i;
    return map;
  })();
  function b64uEncode(bytes) {
    var out = '', i = 0, len = bytes.length, a, b, c;
    while (i < len) {
      a = bytes[i++] & 255;
      out += B64U_ABC.charAt(a >> 2);
      if (i >= len) { out += B64U_ABC.charAt((a & 3) << 4); break; }
      b = bytes[i++] & 255;
      out += B64U_ABC.charAt(((a & 3) << 4) | (b >> 4));
      if (i >= len) { out += B64U_ABC.charAt((b & 15) << 2); break; }
      c = bytes[i++] & 255;
      out += B64U_ABC.charAt(((b & 15) << 2) | (c >> 6)) + B64U_ABC.charAt(c & 63);
    }
    return out;
  }
  function b64uDecode(str) {
    var s = String(str).replace(/=+$/, ''), out = [], i = 0, len = s.length, a, b, c, d;
    while (i < len) {
      a = B64U_REV[s.charAt(i++)]; b = i < len ? B64U_REV[s.charAt(i++)] : undefined;
      if (a === undefined || b === undefined) return null;
      out.push(((a << 2) | (b >> 4)) & 255);
      if (i >= len) break;
      c = B64U_REV[s.charAt(i++)];
      if (c === undefined) return null;
      out.push((((b & 15) << 4) | (c >> 2)) & 255);
      if (i >= len) break;
      d = B64U_REV[s.charAt(i++)];
      if (d === undefined) return null;
      out.push((((c & 3) << 6) | d) & 255);
    }
    return out;
  }
  var SHA256_K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ];
  function sha256Bytes(bytes) {
    var len = bytes.length, bitLen = len * 8;
    var paddedLen = ((len + 9 + 63) >> 6) << 6;
    var buf = new Array(paddedLen), i;
    for (i = 0; i < len; i++) buf[i] = bytes[i] & 255;
    buf[len] = 0x80;
    for (i = len + 1; i < paddedLen - 8; i++) buf[i] = 0;
    var hiBits = Math.floor(bitLen / 4294967296), loBits = bitLen >>> 0;
    buf[paddedLen - 8] = (hiBits >>> 24) & 255; buf[paddedLen - 7] = (hiBits >>> 16) & 255;
    buf[paddedLen - 6] = (hiBits >>> 8) & 255;  buf[paddedLen - 5] = hiBits & 255;
    buf[paddedLen - 4] = (loBits >>> 24) & 255; buf[paddedLen - 3] = (loBits >>> 16) & 255;
    buf[paddedLen - 2] = (loBits >>> 8) & 255;  buf[paddedLen - 1] = loBits & 255;
    var h0 = 0x6a09e667 | 0, h1 = 0xbb67ae85 | 0, h2 = 0x3c6ef372 | 0, h3 = 0xa54ff53a | 0;
    var h4 = 0x510e527f | 0, h5 = 0x9b05688c | 0, h6 = 0x1f83d9ab | 0, h7 = 0x5be0cd19 | 0;
    var w = new Array(64), off, a, b, c, d, e, f, g, h, s0, s1, ch, maj, t1, t2;
    for (off = 0; off < paddedLen; off += 64) {
      for (i = 0; i < 16; i++) {
        w[i] = ((buf[off + i * 4] << 24) | (buf[off + i * 4 + 1] << 16) | (buf[off + i * 4 + 2] << 8) | buf[off + i * 4 + 3]) | 0;
      }
      for (i = 16; i < 64; i++) {
        s0 = ((w[i - 15] >>> 7) | (w[i - 15] << 25)) ^ ((w[i - 15] >>> 18) | (w[i - 15] << 14)) ^ (w[i - 15] >>> 3);
        s1 = ((w[i - 2] >>> 17) | (w[i - 2] << 15)) ^ ((w[i - 2] >>> 19) | (w[i - 2] << 13)) ^ (w[i - 2] >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
      }
      a = h0; b = h1; c = h2; d = h3; e = h4; f = h5; g = h6; h = h7;
      for (i = 0; i < 64; i++) {
        s1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
        ch = (e & f) ^ ((~e) & g);
        t1 = (h + s1 + ch + SHA256_K[i] + w[i]) | 0;
        s0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
        maj = (a & b) ^ (a & c) ^ (b & c);
        t2 = (s0 + maj) | 0;
        h = g; g = f; f = e; e = (d + t1) | 0;
        d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      h0 = (h0 + a) | 0; h1 = (h1 + b) | 0; h2 = (h2 + c) | 0; h3 = (h3 + d) | 0;
      h4 = (h4 + e) | 0; h5 = (h5 + f) | 0; h6 = (h6 + g) | 0; h7 = (h7 + h) | 0;
    }
    var hs = [h0, h1, h2, h3, h4, h5, h6, h7], out = new Array(32);
    for (i = 0; i < 8; i++) {
      out[i * 4] = (hs[i] >>> 24) & 255; out[i * 4 + 1] = (hs[i] >>> 16) & 255;
      out[i * 4 + 2] = (hs[i] >>> 8) & 255; out[i * 4 + 3] = hs[i] & 255;
    }
    return out;
  }
  var randSeq = 0;
  function randToken(len, alphabet) {
    var out = '', alen = alphabet.length, i, arr;
    if (window.crypto && typeof window.crypto.getRandomValues === 'function' && window.Uint8Array) {
      arr = new window.Uint8Array(len);
      try {
        window.crypto.getRandomValues(arr);
        for (i = 0; i < len; i++) out += alphabet.charAt(arr[i] % alen);
        return out;
      } catch (e) {}
    }
    var seed = sha256Bytes(utf8Encode(Date.now() + ':' + (++randSeq) + ':' + Math.random() + ':' + Math.random()));
    for (i = 0; i < len; i++) out += alphabet.charAt((seed[i % seed.length] + Math.floor(Math.random() * 256)) % alen);
    return out;
  }
  function pairXorStream(key, nonce, input) {
    var out = new Array(input.length), blk = 0, pos = 0, ks, i;
    while (pos < input.length) {
      ks = sha256Bytes(utf8Encode(key + ':' + nonce + ':' + blk));
      blk++;
      for (i = 0; i < 32 && pos < input.length; i++, pos++) out[pos] = (input[pos] ^ ks[i]) & 255;
    }
    return out;
  }
  function pairEncrypt(key, obj) {
    var plain = utf8Encode(JSON.stringify(obj));
    var nonce = randToken(12, 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789');
    var ct = pairXorStream(key, nonce, plain);
    var ctB64 = b64uEncode(ct);
    var mac = sha256Bytes(utf8Encode(key + ':mac:' + nonce + ':' + ctB64)).slice(0, 16);
    return 'v1.' + nonce + '.' + ctB64 + '.' + b64uEncode(mac);
  }
  function pairDecrypt(key, token) {
    var parts = trim(String(token || '')).split('.');
    if (parts.length !== 4 || parts[0] !== 'v1' || !parts[1] || !parts[2] || !parts[3]) return null;
    var nonce = parts[1], ctB64 = parts[2], tagB64 = parts[3];
    var expected = b64uEncode(sha256Bytes(utf8Encode(key + ':mac:' + nonce + ':' + ctB64)).slice(0, 16));
    if (expected.length !== tagB64.length) return null;
    var diff = 0, i;
    for (i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ tagB64.charCodeAt(i);
    if (diff !== 0) return null;
    var ct = b64uDecode(ctB64);
    if (!ct) return null;
    try { return JSON.parse(utf8Decode(pairXorStream(key, nonce, ct))); } catch (e) { return null; }
  }

  // Локальный ES5-генератор QR-кода (ISO/IEC 18004, Byte-режим, ECC-M, версии 1–10) без внешних API
  var QR_VER = [
    null,
    { dc: 16,  ec: 10, b1: 1, d1: 16, b2: 0, d2: 0,  align: [] },
    { dc: 28,  ec: 16, b1: 1, d1: 28, b2: 0, d2: 0,  align: [6, 18] },
    { dc: 44,  ec: 26, b1: 1, d1: 44, b2: 0, d2: 0,  align: [6, 22] },
    { dc: 64,  ec: 18, b1: 2, d1: 32, b2: 0, d2: 0,  align: [6, 26] },
    { dc: 86,  ec: 24, b1: 2, d1: 43, b2: 0, d2: 0,  align: [6, 30] },
    { dc: 108, ec: 16, b1: 4, d1: 27, b2: 0, d2: 0,  align: [6, 34] },
    { dc: 124, ec: 18, b1: 4, d1: 31, b2: 0, d2: 0,  align: [6, 22, 38] },
    { dc: 154, ec: 22, b1: 2, d1: 38, b2: 2, d2: 39, align: [6, 24, 42] },
    { dc: 182, ec: 22, b1: 3, d1: 36, b2: 2, d2: 37, align: [6, 26, 46] },
    { dc: 216, ec: 26, b1: 4, d1: 43, b2: 1, d2: 44, align: [6, 28, 50] }
  ];
  var QR_GF = (function () {
    var exp = new Array(512), log = new Array(256), x = 1, i;
    for (i = 0; i < 255; i++) {
      exp[i] = x; log[x] = i;
      x <<= 1; if (x & 0x100) x ^= 0x11d;
    }
    for (i = 255; i < 512; i++) exp[i] = exp[i - 255];
    log[0] = 0;
    return { exp: exp, log: log };
  })();
  function qrGfMul(a, b) { return a && b ? QR_GF.exp[QR_GF.log[a] + QR_GF.log[b]] : 0; }
  function qrRsGen(ecLen) {
    var poly = [1], i, j, next;
    for (i = 0; i < ecLen; i++) {
      next = new Array(poly.length + 1);
      for (j = 0; j < next.length; j++) next[j] = 0;
      for (j = 0; j < poly.length; j++) {
        next[j] ^= poly[j];
        next[j + 1] ^= qrGfMul(poly[j], QR_GF.exp[i]);
      }
      poly = next;
    }
    return poly;
  }
  function qrRsRemainder(data, ecLen) {
    var gen = qrRsGen(ecLen), rem = new Array(ecLen), i, j, factor;
    for (i = 0; i < ecLen; i++) rem[i] = 0;
    for (i = 0; i < data.length; i++) {
      factor = data[i] ^ rem[0];
      rem.shift();
      rem.push(0);
      if (factor) for (j = 0; j < ecLen; j++) rem[j] ^= qrGfMul(gen[j + 1], factor);
    }
    return rem;
  }
  function qrFormatBits(mask) {
    // ECC Level M = 00, 3-bit mask -> 5-bit data, BCH(15,5) с полиномом 0x537, маска 0x5412
    var data = mask & 7, rem = data, i;
    for (i = 0; i < 10; i++) rem = (rem << 1) ^ (((rem >> 9) & 1) * 0x537);
    return ((data << 10) | rem) ^ 0x5412;
  }
  function qrVersionBits(ver) {
    var rem = ver, i;
    for (i = 0; i < 12; i++) rem = (rem << 1) ^ (((rem >> 11) & 1) * 0x1f25);
    return (ver << 12) | rem;
  }
  function qrMaskBit(mask, r, c) {
    if (mask === 0) return ((r + c) % 2) === 0;
    if (mask === 1) return (r % 2) === 0;
    if (mask === 2) return (c % 3) === 0;
    if (mask === 3) return ((r + c) % 3) === 0;
    if (mask === 4) return ((Math.floor(r / 2) + Math.floor(c / 3)) % 2) === 0;
    if (mask === 5) return (((r * c) % 2) + ((r * c) % 3)) === 0;
    if (mask === 6) return ((((r * c) % 2) + ((r * c) % 3)) % 2) === 0;
    return ((((r + c) % 2) + ((r * c) % 3)) % 2) === 0;
  }
  function qrPenalty(m, n) {
    var score = 0, r, c, run, last, dark = 0;
    for (r = 0; r < n; r++) {
      last = -1; run = 0;
      for (c = 0; c < n; c++) {
        var v = m[r][c];
        if (v) dark++;
        if (v === last) { run++; if (run === 5) score += 3; else if (run > 5) score++; }
        else { last = v; run = 1; }
      }
    }
    for (c = 0; c < n; c++) {
      last = -1; run = 0;
      for (r = 0; r < n; r++) {
        if (m[r][c] === last) { run++; if (run === 5) score += 3; else if (run > 5) score++; }
        else { last = m[r][c]; run = 1; }
      }
    }
    for (r = 0; r < n - 1; r++) {
      for (c = 0; c < n - 1; c++) {
        var b = m[r][c];
        if (b === m[r][c + 1] && b === m[r + 1][c] && b === m[r + 1][c + 1]) score += 3;
      }
    }
    for (r = 0; r < n; r++) {
      for (c = 0; c <= n - 11; c++) {
        if (m[r][c] && !m[r][c + 1] && m[r][c + 2] && m[r][c + 3] && m[r][c + 4] && !m[r][c + 5] && m[r][c + 6] && !m[r][c + 7] && !m[r][c + 8] && !m[r][c + 9] && !m[r][c + 10]) score += 40;
        if (!m[r][c] && !m[r][c + 1] && !m[r][c + 2] && !m[r][c + 3] && m[r][c + 4] && !m[r][c + 5] && m[r][c + 6] && m[r][c + 7] && m[r][c + 8] && !m[r][c + 9] && m[r][c + 10]) score += 40;
      }
    }
    for (c = 0; c < n; c++) {
      for (r = 0; r <= n - 11; r++) {
        if (m[r][c] && !m[r + 1][c] && m[r + 2][c] && m[r + 3][c] && m[r + 4][c] && !m[r + 5][c] && m[r + 6][c] && !m[r + 7][c] && !m[r + 8][c] && !m[r + 9][c] && !m[r + 10][c]) score += 40;
        if (!m[r][c] && !m[r + 1][c] && !m[r + 2][c] && !m[r + 3][c] && m[r + 4][c] && !m[r + 5][c] && m[r + 6][c] && m[r + 7][c] && m[r + 8][c] && !m[r + 9][c] && m[r + 10][c]) score += 40;
      }
    }
    var pct = Math.abs(Math.floor(dark * 100 / (n * n)) - 50);
    score += Math.floor(pct / 5) * 10;
    return score;
  }
  function qrMatrix(text) {
    var payload = utf8Encode(String(text || '')), ver = 0, i, j, r, c;
    for (i = 1; i <= 10; i++) {
      var capBits = QR_VER[i].dc * 8;
      var hdrBits = 4 + (i < 10 ? 8 : 16);
      if (hdrBits + payload.length * 8 <= capBits) { ver = i; break; }
    }
    if (!ver) throw new Error('QR payload too long: ' + payload.length);
    var spec = QR_VER[ver], n = 17 + 4 * ver;
    // Кодирование потока битов (режим Byte 0100)
    var bits = [];
    function pushBits(val, count) { for (var k = count - 1; k >= 0; k--) bits.push((val >> k) & 1); }
    pushBits(4, 4);
    pushBits(payload.length, ver < 10 ? 8 : 16);
    for (i = 0; i < payload.length; i++) pushBits(payload[i], 8);
    var maxBits = spec.dc * 8;
    for (i = 0; i < 4 && bits.length < maxBits; i++) bits.push(0);
    while (bits.length % 8 !== 0) bits.push(0);
    var data = [];
    for (i = 0; i < bits.length; i += 8) {
      var byteVal = 0;
      for (j = 0; j < 8; j++) byteVal = (byteVal << 1) | bits[i + j];
      data.push(byteVal);
    }
    var padIdx = 0;
    while (data.length < spec.dc) data.push((padIdx++ & 1) === 0 ? 0xec : 0x11);
    // Разбиение на блоки и перемежение с кодами Рида-Соломона
    var dBlocks = [], eBlocks = [], pos = 0, maxD = 0;
    function addBlock(len) {
      var blk = data.slice(pos, pos + len);
      pos += len;
      dBlocks.push(blk);
      eBlocks.push(qrRsRemainder(blk, spec.ec));
      if (len > maxD) maxD = len;
    }
    for (i = 0; i < spec.b1; i++) addBlock(spec.d1);
    for (i = 0; i < spec.b2; i++) addBlock(spec.d2);
    var codewords = [];
    for (i = 0; i < maxD; i++) for (j = 0; j < dBlocks.length; j++) if (i < dBlocks[j].length) codewords.push(dBlocks[j][i]);
    for (i = 0; i < spec.ec; i++) for (j = 0; j < eBlocks.length; j++) codewords.push(eBlocks[j][i]);
    // Заполнение матрицы функциональными шаблонами
    var base = new Array(n), isFunc = new Array(n);
    for (r = 0; r < n; r++) {
      base[r] = new Array(n); isFunc[r] = new Array(n);
      for (c = 0; c < n; c++) { base[r][c] = 0; isFunc[r][c] = 0; }
    }
    function setFunc(rr, cc, val) { base[rr][cc] = val ? 1 : 0; isFunc[rr][cc] = 1; }
    function drawFinder(r0, c0) {
      for (var dr = -1; dr <= 7; dr++) {
        for (var dc = -1; dc <= 7; dc++) {
          var rr = r0 + dr, cc = c0 + dc;
          if (rr < 0 || rr >= n || cc < 0 || cc >= n) continue;
          var dark = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6 && (dr === 0 || dr === 6 || dc === 0 || dc === 6 || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
          setFunc(rr, cc, dark ? 1 : 0);
        }
      }
    }
    drawFinder(0, 0);
    drawFinder(0, n - 7);
    drawFinder(n - 7, 0);
    for (i = 8; i < n - 8; i++) {
      setFunc(6, i, (i % 2) === 0 ? 1 : 0);
      setFunc(i, 6, (i % 2) === 0 ? 1 : 0);
    }
    var al = spec.align;
    for (i = 0; i < al.length; i++) {
      for (j = 0; j < al.length; j++) {
        if ((i === 0 && j === 0) || (i === 0 && j === al.length - 1) || (i === al.length - 1 && j === 0)) continue;
        for (var dr2 = -2; dr2 <= 2; dr2++) {
          for (var dc2 = -2; dc2 <= 2; dc2++) {
            setFunc(al[i] + dr2, al[j] + dc2, Math.max(Math.abs(dr2), Math.abs(dc2)) !== 1 ? 1 : 0);
          }
        }
      }
    }
    // Резерв формата и тёмный модуль
    for (i = 0; i <= 8; i++) { if (i !== 6) { setFunc(8, i, 0); setFunc(i, 8, 0); } }
    for (i = 0; i < 8; i++) { setFunc(8, n - 1 - i, 0); setFunc(n - 1 - i, 8, 0); }
    setFunc(n - 8, 8, 1);
    if (ver >= 7) {
      var vb = qrVersionBits(ver);
      for (i = 0; i < 18; i++) {
        var a = Math.floor(i / 3), b = n - 11 + (i % 3), bit = (vb >> i) & 1;
        setFunc(a, b, bit);
        setFunc(b, a, bit);
      }
    }
    // Зигзаг-укладка битов данных
    var bitIdx = 0, totalBits = codewords.length * 8, up = true;
    for (var col = n - 1; col >= 1; col -= 2) {
      if (col === 6) col--;
      for (var step = 0; step < n; step++) {
        r = up ? (n - 1 - step) : step;
        for (var dx = 0; dx < 2; dx++) {
          c = col - dx;
          if (!isFunc[r][c]) {
            base[r][c] = bitIdx < totalBits ? ((codewords[bitIdx >> 3] >> (7 - (bitIdx & 7))) & 1) : 0;
            bitIdx++;
          }
        }
      }
      up = !up;
    }
    function applyFormat(mat, mask) {
      var fb = qrFormatBits(mask), k, bit;
      for (k = 0; k <= 5; k++) mat[k][8] = (fb >> k) & 1;
      mat[7][8] = (fb >> 6) & 1;
      mat[8][8] = (fb >> 7) & 1;
      mat[8][7] = (fb >> 8) & 1;
      for (k = 9; k < 15; k++) mat[8][14 - k] = (fb >> k) & 1;
      for (k = 0; k < 8; k++) mat[8][n - 1 - k] = (fb >> k) & 1;
      for (k = 8; k < 15; k++) mat[n - 15 + k][8] = (fb >> k) & 1;
      mat[n - 8][8] = 1;
    }
    var best = null, bestPen = 1e9, bestMask = 0, mask;
    for (mask = 0; mask < 8; mask++) {
      var cand = new Array(n);
      for (r = 0; r < n; r++) {
        cand[r] = new Array(n);
        for (c = 0; c < n; c++) cand[r][c] = isFunc[r][c] ? base[r][c] : (base[r][c] ^ (qrMaskBit(mask, r, c) ? 1 : 0));
      }
      applyFormat(cand, mask);
      var pen = qrPenalty(cand, n);
      if (pen < bestPen) { bestPen = pen; best = cand; bestMask = mask; }
    }
    return { size: n, version: ver, mask: bestMask, modules: best };
  }
  /** Генерирует локальный встроенный SVG QR-кода: белое поле (quiet zone 4 модуля) и чёрные модули. */
  function qrSvg(text, sizePx) {
    var m = qrMatrix(text), n = m.size, q = 4, dim = n + q * 2, px = sizePx || 320;
    var path = [], r, c, runStart;
    for (r = 0; r < n; r++) {
      var row = m.modules[r];
      c = 0;
      while (c < n) {
        if (!row[c]) { c++; continue; }
        runStart = c;
        while (c < n && row[c]) c++;
        path.push('M' + (runStart + q) + ' ' + (r + q) + 'h' + (c - runStart) + 'v1h-' + (c - runStart) + 'z');
      }
    }
    return '<svg class="qrsvg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + dim + ' ' + dim + '" width="' + px + '" height="' + px + '" shape-rendering="crispEdges">' +
      '<rect width="' + dim + '" height="' + dim + '" fill="#FFFFFF"/><path fill="#000000" d="' + path.join('') + '"/></svg>';
  }

  // ---------- QR-приём ссылок с телефона по чистому ES5 XMLHttpRequest-поллингу ----------
  var PAIR_POLL_MS = 2500;
  var PAIR = {
    active: false, code: '', key: '', mode: 'onb', targetPlId: '',
    seen: {}, timer: null, xhr: null, handler: null,
    qrKey: '', qrHtml: '', relayErr: false
  };
  function pairRelayBase() { return String(PAIR_RELAY_URL || 'https://ntfy.sh').replace(/\/+$/, ''); }
  function pairShortPage() { return String(PAIR_PAGE_URL || '').replace(/^https?:\/\//i, '').replace(/\/$/, ''); }
  function pairUrl() {
    var base = String(PAIR_PAGE_URL || '');
    var hash = '#c=' + PAIR.code + '&k=' + PAIR.key + '&m=' + PAIR.mode;
    if (pairRelayBase() !== 'https://ntfy.sh') hash += '&r=' + encodeURIComponent(pairRelayBase());
    return base + hash;
  }
  function pairDisplayCode() {
    return PAIR.code ? PAIR.code.substr(0, 5) + '-' + PAIR.code.substr(5) : '';
  }
  function pairQrSvg(sizePx) {
    var url = pairUrl(), ck = url + '@' + (sizePx || 320);
    if (PAIR.qrKey !== ck) {
      PAIR.qrKey = ck;
      PAIR.qrHtml = qrSvg(url, sizePx || 320);
    }
    return PAIR.qrHtml;
  }
  function pairStop() {
    PAIR.active = false;
    PAIR.handler = null;
    if (PAIR.timer) { clearTimeout(PAIR.timer); PAIR.timer = null; }
    if (PAIR.xhr) { try { PAIR.xhr.abort(); } catch (e) {} PAIR.xhr = null; }
  }
  function pairPoll() {
    if (!PAIR.active || !PAIR.code) return;
    if (PAIR.timer) { clearTimeout(PAIR.timer); PAIR.timer = null; }
    if (PAIR.xhr) { try { PAIR.xhr.abort(); } catch (e) {} PAIR.xhr = null; }
    var code = PAIR.code, key = PAIR.key, x = new XMLHttpRequest();
    PAIR.xhr = x;
    var url = pairRelayBase() + '/iptv-pair-v1-' + code + '/json?poll=1&since=all&_=' + Date.now();
    function scheduleNext() {
      if (!PAIR.active || PAIR.code !== code) return;
      PAIR.timer = setTimeout(pairPoll, PAIR_POLL_MS);
    }
    x.open('GET', url, true);
    x.timeout = 8000;
    x.onload = function () {
      if (PAIR.xhr === x) PAIR.xhr = null;
      if (!PAIR.active || PAIR.code !== code) return;
      if (x.status >= 200 && x.status < 300) {
        if (PAIR.relayErr) { PAIR.relayErr = false; pairRedraw(); }
        var lines = String(x.responseText || '').split(/\r?\n/), i, obj, payload;
        for (i = 0; i < lines.length; i++) {
          var line = trim(lines[i]);
          if (!line) continue;
          obj = null;
          try { obj = JSON.parse(line); } catch (e1) {}
          if (!obj || obj.event !== 'message' || typeof obj.message !== 'string') continue;
          var msgId = obj.id ? String(obj.id) : obj.message;
          if (PAIR.seen[msgId]) continue;
          PAIR.seen[msgId] = 1;
          payload = pairDecrypt(key, obj.message);
          if (payload && typeof payload === 'object' && PAIR.handler) {
            PAIR.handler(payload);
            break;
          }
        }
      } else if (!PAIR.relayErr) {
        PAIR.relayErr = true; pairRedraw();
      }
      scheduleNext();
    };
    x.onerror = function () {
      if (PAIR.xhr === x) PAIR.xhr = null;
      if (!PAIR.relayErr) { PAIR.relayErr = true; pairRedraw(); }
      scheduleNext();
    };
    x.ontimeout = function () {
      if (PAIR.xhr === x) PAIR.xhr = null;
      scheduleNext();
    };
    try { x.send(); } catch (e2) { PAIR.xhr = null; scheduleNext(); }
  }
  function pairRedraw() {
    if (S.zone === 'onb') renderOnb();
    else if (S.zone === 'setup' || S.zone === 'pane') renderSetup();
  }
  function pairStart(mode, targetPlId, handler, forceNew) {
    var tgt = targetPlId || '';
    if (!forceNew && PAIR.active && PAIR.mode === mode && PAIR.targetPlId === tgt) {
      PAIR.handler = handler;
      return;
    }
    pairStop();
    PAIR.active = true;
    PAIR.mode = mode;
    PAIR.targetPlId = tgt;
    PAIR.code = randToken(10, '23456789ABCDEFGHJKLMNPQRSTUVWXYZ');
    PAIR.key = randToken(16, B64U_ABC);
    PAIR.seen = {};
    PAIR.qrKey = '';
    PAIR.qrHtml = '';
    PAIR.relayErr = false;
    PAIR.handler = handler;
    pairPoll();
  }
  function pairRefresh() {
    if (!PAIR.active) return;
    var mode = PAIR.mode, tgt = PAIR.targetPlId, h = PAIR.handler;
    pairStart(mode, tgt, h, true);
    toast('Код обновлён');
    pairRedraw();
  }
  function renderQrCard(title, sub, sizePx, busyText) {
    var wait = busyText
      ? '<span class="spin"></span><span>' + esc(busyText) + '</span>'
      : PAIR.relayErr
        ? svg('offline') + '<span>Нет связи с сервером обмена — повторяем…</span>'
        : '<span class="spin"></span><span>Ожидаем ссылку с телефона…</span>';
    return '<div class="qrcard">' +
      '<div class="qrbox">' + pairQrSvg(sizePx || 320) + '</div>' +
      (title ? '<div class="qrt">' + esc(title) + '</div>' : '') +
      (sub ? '<div class="qrs">' + esc(sub) + '</div>' : '') +
      '<div class="qrmeta"><span class="qrcode">' + esc(pairDisplayCode()) + '</span><span class="qrurl">' + esc(pairShortPage()) + '</span></div>' +
      '<div class="qrwait' + (PAIR.relayErr && !busyText ? ' warn' : '') + '">' + wait + '</div>' +
      '</div>';
  }

  // ---------- настройки: разделы и панель (только ТВ + QR с телефона) ----------
  // Панель раздела — список элементов: строки и кнопки. У каждого номер ряда r: ▲▼ ходят по рядам, ◀▶ — внутри ряда.
  var ST = { cat: 0, view: 'playlists', i: 0, back: 'play', items: [], plId: '', plug: -1, pairBusy: false, pairErr: '', pairXhr: null, pending: null };
  var CATS = [
    { id: 'playlists', title: 'Плейлисты', icon: 'list', isNew: 'playlists' },
    { id: 'playback', title: 'Воспроизведение', icon: 'frame' },
    { id: 'plugins', title: 'Плагины', icon: 'plug' },
    { id: 'app', title: 'Приложение', icon: 'info' }];
  function catCount(id) {
    if (id === 'playlists') return String(S.playlists.length);
    if (id === 'plugins') return S.plugins.length ? S.plugins.filter(function (p) { return p.enabled; }).length + ' из ' + S.plugins.length : 'нет';
    return '';
  }
  function catOf(view) {
    if (view === 'playback') return 1;
    if (view === 'plugin' || view === 'plugadd' || view === 'plugins') return 2;
    if (view === 'app') return 3;
    return 0;
  }
  function findPlaylist(id) {
    for (var i = 0; i < S.playlists.length; i++) if (S.playlists[i].id === id) return S.playlists[i];
    return null;
  }
  function cancelPairJob() {
    if (ST.pairXhr) { try { ST.pairXhr.abort(); } catch (e) {} ST.pairXhr = null; }
    ST.pairBusy = false;
  }
  function syncSetupPair() {
    if (!shown('setup')) { pairStop(); return; }
    var v = ST.view;
    if (v === 'pladd') pairStart('pl', '', onSetupPairPayload, false);
    else if (v === 'plview' && ST.plId) pairStart('pl', ST.plId, onSetupPairPayload, false);
    else if (v === 'plugadd') pairStart('plug', '', onSetupPairPayload, false);
    else pairStop();
  }

  function openSetup(view) {
    var back = inGuide() || S.zone === 'plm' || shown('guide') ? 'guide' : 'play';
    if (!activePlaylist()) { openOnboarding(); return; }
    closeLayers();
    show('guide', false);
    hideSplash(true);
    ST.back = back;
    ST.view = view || 'playlists'; ST.cat = catOf(ST.view); ST.i = 0; ST.pairErr = ''; cancelPairJob();
    S.zone = view ? 'pane' : 'setup';
    if (ST.view === 'playlists') markSeenLater('playlists');
    cls(document.body, 'setup', true);
    show('setup', true);
    syncSetupPair();
    renderSetup();
  }
  function closeSetup() {
    cancelPairJob();
    pairStop();
    finalizeDelete();
    if (S.pluginsDirty) { reloadForPlugins(); return; }
    show('setup', false);
    cls(document.body, 'setup', false);
    S.zone = 'play';
    if (ST.back === 'guide') { openGuide('head'); S.hi = 2; S.headFrom = S.headFrom || 'groups'; renderGuide(); }
    else { showInfo(); renderZone(); }
  }
  function reloadForPlugins() {
    // Плагины подключаются при запуске, поэтому после изменений перезапускаем приложение
    toast('Перезапускаю, чтобы применить плагины…', 'wait');
    setTimeout(function () { window.location.reload(); }, 600);
  }
  function setView(view, focus) {
    cancelPairJob();
    ST.pairErr = '';
    ST.view = view; ST.cat = catOf(view); ST.i = focus || 0;
    S.zone = 'pane';
    syncSetupPair();
    renderSetup();
  }
  function openPlaylistDetail(pl) {
    if (!pl) return;
    ST.plId = pl.id;
    setView('plview', 0);
  }
  function openPlaylistAdd() {
    ST.plId = '';
    setView('pladd', 0);
  }
  function openPluginAdd() {
    setView('plugadd', 0);
  }

  function plStatus(p) {
    if (p.lastError && !(p.id === S.activePl && S.channels.length)) return '<span class="status-v err">' + svg('alert') + 'Не загрузился</span>';
    return (p.id === S.activePl ? '<span class="status-v ok">' + svg('check') + 'Активный</span>' : '') + (p.count ? '<span class="v">' + chCount(p.count) + '</span>' : '');
  }
  function plugStatus(p) {
    if (!p.enabled) return '<span class="status-v dim">Выключен</span>';
    if (p.lastError) return '<span class="status-v err">' + svg('alert') + 'Ошибка запуска</span>';
    return '<span class="status-v ok">' + svg('check') + 'Работает</span>';
  }
  function epgRowDesc(now) {
    if (epgBusy) return S.epgStatus || 'Обновляем телепрограмму…';
    if (S.epg && S.epg.updated) return 'Обновлена ' + whenText(S.epg.updated, now);
    if (S.epgStatus) return S.epgStatus;
    return 'Загрузить или переобновить телепрограмму';
  }

  /** Собирает элементы панели для текущего вида. */
  function paneItems() {
    var v = ST.view, items = [], head = '', right = '', now = Date.now(), a = activePlaylist(), r = 0;
    function row(o) { o.type = 'row'; o.r = r++; items.push(o); }
    if (v === 'playlists') {
      head = '<div class="ph1">Плейлисты' + newTag('playlists') + '</div><div class="lead">Каналы берутся из активного плейлиста. Добавление и смена ссылок — с телефона по QR-коду.</div>';
      S.playlists.forEach(function (p) {
        var bad = p.lastError && !(p.id === S.activePl && S.channels.length);
        row({ icon: 'list', nm: p.name, ds: bad ? p.lastError.message + ' · ' + whenText(p.lastError.time, now) : midCut(p.url, 46), val: plStatus(p), chev: true,
          a: function () { openPlaylistDetail(p); }, hold: function () { playlistMenu(p); }, pl: p });
      });
      row({ icon: 'plus', nm: 'Добавить плейлист', ds: 'С телефона по QR-коду (плейлист или EPG)', chev: true, a: function () { openPlaylistAdd(); } });
      items.push({ type: 'html', html: '<div class="gt">Обновление данных</div>' });
      row({ icon: 'refresh', nm: 'Обновить каналы', ds: refreshBusy ? 'Обновляем список…' : 'Активный плейлист' + (a && a.updated ? ' · обновлён ' + whenText(a.updated, now) : ''), spin: refreshBusy,
        a: function () { refresh(true); renderSetup(); } });
      row({ icon: 'guide', nm: 'Обновить телепрограмму', ds: epgRowDesc(now), spin: epgBusy,
        a: function () { loadEpg(true, true); renderSetup(); } });
    } else if (v === 'plview') {
      var pl = findPlaylist(ST.plId);
      if (!pl) return { head: '', items: [], right: '' };
      var isAct = pl.id === S.activePl;
      head = '<div class="ph1">' + esc(pl.name) + '</div><div class="lead">' +
        (pl.count ? chCount(pl.count) + ' · ' : '') +
        (pl.updated ? 'обновлён ' + whenText(pl.updated, now) + ' · ' : '') +
        (isAct ? 'активный' : 'не активный') + '</div>';
      if (ST.pairErr) {
        items.push({ type: 'html', html: '<div class="banner err">' + svg('alert') + '<span><b>Не удалось применить ссылку</b><small>' + esc(ST.pairErr) + '</small></span></div>' });
      }
      if (!isAct) items.push({ type: 'btn', r: 0, t: 'Сделать активным', primary: true, a: function () { activatePlaylist(pl, function () { if (shown('setup')) renderSetup(); }); } });
      items.push({ type: 'btn', r: 0, t: 'Обновить каналы', spin: isAct && refreshBusy, a: function () { if (isAct) { refresh(true); renderSetup(); } else recheckPlaylist(pl); } });
      items.push({ type: 'btn', r: 0, t: 'Обновить код', icon: 'refresh', a: function () { pairRefresh(); } });
      items.push({ type: 'btn', r: 0, t: 'Удалить', icon: 'trash', danger: true, off: isAct, a: function () { askDeletePlaylist(pl); } });
      items.push({ type: 'html', html:
        '<div class="kv"><span>Плейлист</span><b class="mono">' + esc(pl.url) + '</b></div>' +
        '<div class="kv"><span>Телепрограмма</span><b class="mono">' + esc(pl.epgUrl || 'Из плейлиста (url-tvg)') + '</b></div>' +
        (isAct ? '<div class="note">Чтобы удалить активный плейлист, сначала сделайте активным другой.</div>' : '') });
      right = renderQrCard('Изменить с телефона', 'Отправьте новую ссылку на плейлист, название или EPG', 300, ST.pairBusy ? 'Проверяем ссылку…' : '');
    } else if (v === 'pladd') {
      head = '<div class="ph1">Добавить с телефона</div><div class="lead">Отсканируйте QR-код камерой телефона и отправьте ссылку на плейлист (.m3u / .m3u8) или телепрограмму (EPG).</div>';
      if (ST.pairErr) {
        items.push({ type: 'html', html: '<div class="banner err">' + svg('alert') + '<span><b>Ссылка не подошла</b><small>' + esc(ST.pairErr) + '</small></span></div>' });
      }
      items.push({ type: 'html', html:
        '<div class="steps">' +
        '<div class="step"><b>1</b><span>Наведите камеру телефона на QR-код справа</span></div>' +
        '<div class="step"><b>2</b><span>Вставьте ссылку на плейлист или отдельную ссылку EPG</span></div>' +
        '<div class="step"><b>3</b><span>Телевизор проверит и сохранит её автоматически</span></div>' +
        '</div>' });
      items.push({ type: 'btn', r: 0, t: 'Обновить код', icon: 'refresh', primary: true, a: function () { pairRefresh(); } });
      items.push({ type: 'btn', r: 0, t: 'Назад', a: function () { backToList('playlists', S.playlists.length); } });
      right = renderQrCard('Новый плейлист или EPG', 'Ввод ссылок пультом не требуется', 320, ST.pairBusy ? 'Проверяем ссылку…' : '');
    } else if (v === 'playback') {
      head = '<div class="ph1">Воспроизведение</div>';
      row({ icon: 'frame', nm: 'Формат кадра', ds: 'Вписать, заполнить экран или задать пропорции 16:9 / 4:3',
        val: '<span class="v">' + esc(aspectLabel(S.aspect)) + '</span>',
        a: function () { cycleAspect(); renderSetup(); } });
      var large = S.bufMode === 'large';
      row({ icon: 'clock', nm: 'Режим буфера', ds: large ? 'Увеличенный запас для нестабильного интернета' : 'Быстрое переключение каналов и экономия памяти',
        val: '<span class="v">' + (large ? 'Увеличенный' : 'Стандартный') + '</span>',
        a: function () { setBufferMode(large ? 'standard' : 'large'); renderSetup(); } });
    } else if (v === 'app') {
      head = '<div class="ph1">Приложение</div>';
      row({ icon: 'download', nm: 'Обновлять автоматически', sw: S.auto, a: function () { S.auto = !S.auto; save('auto', S.auto); toast('Обновлять автоматически — ' + (S.auto ? 'включено' : 'выключено')); renderSetup(); } });
      row({ icon: 'refresh', nm: 'Проверить обновления', val: '<span class="v ' + U.kind + '">' + esc(U.status || 'Версия ' + VERSION) + '</span>', a: function () { checkUpdate(true); } });
      items.push({ type: 'html', html: '<div class="ver">Версия ' + VERSION + '</div>' });
    } else if (v === 'plugins') {
      head = '<div class="ph1">Плагины</div><div class="lead">Плагин меняет список каналов или адрес потока. Работают по порядку — сверху вниз. Установка — с телефона по QR-коду.</div>';
      S.plugins.forEach(function (p, i) {
        row({ order: i + 1, nm: plugName(p), ds: (p.version ? 'Версия ' + p.version + (p.description ? ' · ' : '') : '') + (p.description || (p.version ? '' : midCut(p.url, 46))), val: plugStatus(p), chev: true,
          a: function () { ST.plug = i; setView('plugin', 0); }, hold: function () { pluginMenu(i); }, del: function () { askDeletePlugin(i); } });
      });
      row({ icon: 'plus', nm: 'Добавить плагин', ds: 'С телефона по QR-коду (файл .js)', chev: true, a: function () { openPluginAdd(); } });
      items.push({ type: 'html', html: '<div class="banner">' + svg('info') + '<span><b>На Samsung и LG изменения применятся, когда вы выйдете из раздела</b>' +
        '<small>Приложение перезапустит плагины — это займёт секунду.</small></span></div>' });
    } else if (v === 'plugin') {
      var p = S.plugins[ST.plug], n = S.plugins.length;
      if (!p) return { head: '', items: [], right: '' };
      head = '<div class="ph1">' + esc(plugName(p)) + '</div>' + (p.description ? '<div class="lead">' + esc(p.description) + '</div>' : '');
      if (p.lastError) {
        items.push({ type: 'html', html: '<div class="banner err">' + svg('alert') + '<span><b>Плагин не запустился ' + whenText(p.lastError.time, now).replace(', ', ' в ') + '</b><small>' + esc(p.lastError.message) + '. ' +
          (p.lastError.hook === 'stream' ? 'Потоки включаются без него.' : 'Каналы показаны без него.') + '</small></span></div>' });
        markSeenLater('plugerr');
      }
      items.push({ type: 'btn', r: 0, t: p.enabled ? 'Выключить' : 'Включить', a: function () { togglePlugin(ST.plug); } });
      items.push({ type: 'btn', r: 0, t: 'Удалить', icon: 'trash', danger: true, a: function () { askDeletePlugin(ST.plug); } });
      var can = [];
      if (p.hasPlaylist) can.push('менять список каналов');
      if (p.hasStream) can.push('менять адреса потоков');
      can.push('показывать уведомления', 'хранить свои данные');
      var canText = can.join(', ') + '.';
      canText = canText.charAt(0).toUpperCase() + canText.substr(1) + (p.hasStream ? '' : ' Адреса потоков не меняет.') + (p.hasPlaylist ? '' : ' Список каналов не меняет.');
      items.push({ type: 'html', html: '<div class="kv"><span>Версия и автор</span><b>' + esc([p.version, p.author].filter(function (x) { return x; }).join(' · ') || '—') + '</b></div>' +
        '<div class="kv"><span>Файл</span><b class="mono">' + esc(p.url) + '</b></div>' +
        '<div class="kv"><span>Порядок</span><b>' + (ST.plug + 1) + ' из ' + n + (ST.plug > 0 ? ' — работает после «' + esc(plugName(S.plugins[ST.plug - 1])) + '»' : ' — работает первым') + '</b></div>' +
        (p.hasPlaylist !== undefined ? '<div class="can"><b>Что может плагин' + newTag('plugcan') + '</b><p>' + canText + '</p></div>' : '') });
      if (p.hasPlaylist !== undefined) markSeenLater('plugcan');
    } else if (v === 'plugadd') {
      head = '<div class="ph1">Добавить плагин</div><div class="lead">Отсканируйте QR-код телефоном и отправьте прямую ссылку на файл плагина (.js).</div>';
      if (ST.pairErr) {
        items.push({ type: 'html', html: '<div class="banner err">' + svg('alert') + '<span><b>Не удалось установить плагин</b><small>' + esc(ST.pairErr) + '</small></span></div>' });
      }
      items.push({ type: 'html', html: '<div class="warnbox">' + svg('shield') + '<span><b>Ставьте плагины только из источников, которым доверяете</b>' +
        '<small>Плагин видит список каналов и адреса потоков и может их менять. Ещё он может показывать уведомления и хранить свои данные на устройстве.</small></span></div>' });
      items.push({ type: 'btn', r: 0, t: 'Обновить код', icon: 'refresh', primary: true, a: function () { pairRefresh(); } });
      items.push({ type: 'btn', r: 0, t: 'Назад', a: function () { backToList('plugins', S.plugins.length); } });
      right = renderQrCard('Установка плагина (.js)', 'Файл должен содержать IPTV.plugin({ id: … })', 320, ST.pairBusy ? 'Проверяем плагин…' : '');
    }
    return { head: head, items: items, right: right };
  }

  function renderSetup() {
    if (!shown('setup')) return;
    var cats = '', pane = paneItems(), html = pane.head, items = pane.items, inPane = S.zone === 'pane', i, k = 0, open = false;
    var focusables = [];
    for (i = 0; i < items.length; i++) if (items[i].type !== 'html') focusables.push(items[i]);
    ST.items = focusables;
    if (ST.i >= focusables.length) ST.i = Math.max(0, focusables.length - 1);
    for (i = 0; i < CATS.length; i++) {
      cats += '<div class="mi' + (i === ST.cat ? ' act' : '') + (i === ST.cat && S.zone === 'setup' ? ' sel' : '') + '" data-z="setup" data-i="' + i + '" title="' + CATS[i].title + '">' + svg(CATS[i].icon) +
        '<span class="t">' + CATS[i].title + (CATS[i].isNew ? newTag(CATS[i].isNew) : '') + '</span><span class="n">' + catCount(CATS[i].id) + '</span></div>';
    }
    for (i = 0; i < items.length; i++) {
      var it = items[i], sel = inPane && it.type !== 'html' && k === ST.i ? ' sel' : '';
      if (open && it.type !== 'btn') { html += '</div>'; open = false; }
      if (it.type === 'html') { html += it.html; continue; }
      var at = ' data-z="pane" data-i="' + k + '"';
      if (it.type === 'row') {
        html += '<div class="set' + sel + (it.off ? ' off' : '') + '"' + at + (it.sw !== undefined ? ' role="switch" aria-checked="' + !!it.sw + '"' : '') + '>' +
          (it.order ? '<span class="ord">' + it.order + '</span>' : it.spin ? '<span class="spin"></span>' : svg(it.icon)) +
          '<span class="tx"><span class="nm">' + esc(it.nm) + '</span>' + (it.ds ? '<span class="ds">' + esc(it.ds) + '</span>' : '') + '</span>' + (it.val || '') +
          (it.sw !== undefined ? '<span class="sw' + (it.sw ? ' on' : '') + '"><i></i></span>' : it.chev ? svg('chevron-right', 'chev') : '') + '</div>';
      } else {
        if (!open) { html += '<div class="btns">'; open = true; }
        html += '<span class="btn' + sel + (it.primary ? ' primary' : '') + (it.danger ? ' danger' : '') + (it.off ? ' off' : '') + '"' + at + (it.id ? ' id="' + it.id + '"' : '') + '>' +
          (it.spin ? '<span class="spin"></span>' : it.icon ? svg(it.icon) : '') + it.t + '</span>';
      }
      k++;
    }
    if (open) html += '</div>';
    var v = ST.view, cur = focusables[ST.i], h;
    if (S.zone === 'setup') h = hint('ud', 'Выбор') + hint('ok', 'Открыть', 'ok') + hint('back', 'Назад', 'back');
    else if (v === 'plview' || v === 'pladd' || v === 'plugadd') h = hint('lr', 'Кнопки') + hint('ok', 'Нажать', 'ok') + hint('back', 'К списку', 'back');
    else if (v === 'plugin') h = hint('lr', 'Кнопки') + hint('ok', 'Нажать', 'ok') + hint('back', 'К списку', 'back');
    else if (v === 'plugins') h = hint('ok', 'Открыть', 'ok') + (cur && cur.hold ? hint('hold', 'Вкл/выкл · Удалить', 'ctx') : '') + hint('back', 'Закрыть', 'back');
    else if (v === 'playlists') h = hint('ok', 'Открыть', 'ok') + (cur && cur.hold ? hint('hold', 'Сделать активным · Обновить · Удалить', 'ctx') : '') + hint('l', 'Разделы', 'left') + hint('back', 'Назад', 'back');
    else h = hint('ud', 'Выбор') + hint('ok', 'Открыть / Переключить', 'ok') + hint('l', 'Разделы', 'left') + hint('back', 'Назад', 'back');
    var paneBody = pane.right
      ? '<div class="pane-split"><div class="pane-main">' + html + '</div><div class="pane-qr">' + pane.right + '</div></div>'
      : html;
    $('setup').innerHTML = '<div class="top"><b>Настройки</b><span>' + headDate(Date.now()) + '</span></div>' +
      '<div class="cats" role="listbox">' + cats + '</div><div class="pane' + (pane.right ? ' with-qr' : '') + '" id="pane">' + paneBody + '</div><div class="hints">' + h + '</div>';
    var pe = $('pane'), se = pe.querySelector('.sel');
    if (se && !pane.right && se.offsetTop + se.offsetHeight > pe.clientHeight) pe.scrollTop = se.offsetTop + se.offsetHeight - pe.clientHeight + 24;
  }

  function paneMove(code) {
    var items = ST.items, cur = items[ST.i], i;
    if (!cur) { if (code === KEY.LEFT) { S.zone = 'setup'; renderSetup(); } return; }
    if (code === KEY.UP || code === KEY.DOWN) {
      var dir = code === KEY.UP ? -1 : 1;
      for (i = ST.i + dir; i >= 0 && i < items.length; i += dir) if (items[i].r !== cur.r && !items[i].off) {
        while (dir < 0 && i > 0 && items[i - 1].r === items[i].r && !items[i - 1].off) i--;
        ST.i = i; break;
      }
    } else if (code === KEY.LEFT) {
      if (ST.i > 0 && items[ST.i - 1].r === cur.r && !items[ST.i - 1].off) ST.i--;
      else if (ST.view === 'playlists' || ST.view === 'playback' || ST.view === 'app' || ST.view === 'plugins') S.zone = 'setup';
    } else if (code === KEY.RIGHT) {
      if (ST.i < items.length - 1 && items[ST.i + 1].r === cur.r && !items[ST.i + 1].off) ST.i++;
    }
    renderSetup();
  }
  function paneOk() {
    var it = ST.items[ST.i];
    if (!it || it.off) return;
    if (it.a) it.a();
  }
  function keySetup(code) {
    if (S.zone === 'setup') {
      if (code === KEY.UP) { if (ST.cat > 0) pickCat(ST.cat - 1); }
      else if (code === KEY.DOWN) { if (ST.cat < CATS.length - 1) pickCat(ST.cat + 1); }
      else if (code === KEY.ENTER || code === KEY.RIGHT) { if (ST.items.length) { S.zone = 'pane'; ST.i = 0; renderSetup(); } }
      return;
    }
    if (code === KEY.ENTER) return; // OK обрабатывается по отпусканию: короткое — действие, удержание — меню
    if (code === KEY.DEL) { var it = ST.items[ST.i]; if (it && it.del) it.del(); return; }
    paneMove(code);
  }
  function pickCat(i) {
    finalizeDelete();
    if (CATS[ST.cat].id === 'plugins' && CATS[i].id !== 'plugins' && S.pluginsDirty) { reloadForPlugins(); return; }
    cancelPairJob();
    ST.pairErr = '';
    ST.cat = i; ST.view = CATS[i].id; ST.i = 0;
    if (ST.view === 'playlists') markSeenLater('playlists');
    syncSetupPair();
    renderSetup();
  }
  function backSetup() {
    var v = ST.view;
    if (S.zone === 'setup') { closeSetup(); return; }
    if (v === 'plview' || v === 'pladd') {
      if (ST.pairBusy) { cancelPairJob(); renderSetup(); return; }
      var pl = v === 'plview' ? findPlaylist(ST.plId) : null;
      backToList('playlists', pl ? S.playlists.indexOf(pl) : S.playlists.length);
    } else if (v === 'plugadd') {
      if (ST.pairBusy) { cancelPairJob(); renderSetup(); return; }
      backToList('plugins', S.plugins.length);
    } else if (v === 'plugin') backToList('plugins', ST.plug);
    else if (v === 'plugins' && S.pluginsDirty) { finalizeDelete(); reloadForPlugins(); }
    else { finalizeDelete(); S.zone = 'setup'; renderSetup(); }
  }
  function backToList(view, focus) { setView(view, Math.max(0, focus)); }

  // ---------- обработка ссылок, полученных с телефона по QR ----------
  function onSetupPairPayload(data) {
    if (!shown('setup') || ST.pairBusy || !data) return;
    var kind = String(data.type || '').toLowerCase();
    var targetPl = ST.view === 'plview' ? findPlaylist(ST.plId) : null;
    if (kind === 'plugin' || (ST.view === 'plugadd' && !kind)) {
      installPluginFromUrl(data.url || '');
      return;
    }
    if (kind === 'epg' || (!data.url && data.epgUrl)) {
      applyEpgUrlFromPhone(targetPl || activePlaylist(), data.epgUrl || '');
      return;
    }
    savePlaylistFromPhone(targetPl, data.name || '', data.url || '', data.epgUrl || '');
  }
  function applyEpgUrlFromPhone(pl, rawEpg) {
    var epgUrl = trim(rawEpg);
    if (!pl) { ST.pairErr = 'Сначала добавьте плейлист'; renderSetup(); return; }
    if (!/^https?:\/\//i.test(epgUrl)) { ST.pairErr = 'Ссылка EPG должна начинаться с http:// или https://'; renderSetup(); return; }
    ST.pairErr = '';
    pl.epgUrl = epgUrl;
    savePlaylists();
    if (pl.id === S.activePl) {
      syncActive();
      abortEpg();
      cancelEpgTimer();
      S.epg = null;
      loadEpg(true, true);
    }
    toast('Телепрограмма для «' + pl.name + '» обновлена', 'ok');
    if (ST.view === 'pladd') backToList('playlists', S.playlists.indexOf(pl));
    else renderSetup();
  }
  function savePlaylistFromPhone(pl, rawName, rawUrlStr, rawEpg) {
    var url = trim(rawUrlStr), epgUrl = trim(rawEpg);
    if (!/^https?:\/\//i.test(url)) {
      ST.pairErr = 'Ссылка должна начинаться с http:// или https://';
      renderSetup();
      return;
    }
    var name = trim(rawName).substr(0, 40) || (pl ? pl.name : '') || hostOf(url) || 'Плейлист';
    ST.pairErr = '';
    function commit(text, parsed) {
      var isNew = !pl;
      if (isNew) {
        pl = { id: newPlaylistId(), name: name, url: url, epgUrl: epgUrl, updated: 0, count: 0, lastError: null };
        S.playlists.push(pl);
      }
      var active = pl.id === S.activePl || !S.activePl;
      var epgChanged = epgUrl && (pl.epgUrl || '') !== epgUrl;
      pl.name = name;
      pl.url = url;
      if (epgUrl || isNew) pl.epgUrl = epgUrl;
      if (text !== null && parsed) { pl.updated = Date.now(); pl.count = parsed.channels.length; pl.lastError = null; }
      if (!S.activePl) S.activePl = pl.id;
      savePlaylists();
      if (active) {
        syncActive();
        if (text !== null && parsed) {
          cancelRefresh(); abortEpg(); cancelEpgTimer();
          saveM3uCache(pl.id, text);
          S.epg = null;
          epgCacheReadyPl = pl.id;
          applyPlaylist(parsed, false);
          loadEpg(true, false);
        } else if (epgChanged) {
          abortEpg(); cancelEpgTimer(); S.epg = null; loadEpg(true, true);
        }
      } else if (text !== null && parsed) {
        saveM3uCache(pl.id, text);
      }
      toast('Плейлист «' + pl.name + '» сохранён' + (pl.count ? ' · ' + chCount(pl.count) : ''), 'ok');
      backToList('playlists', S.playlists.indexOf(pl));
    }
    if (pl && pl.url === url) { commit(null, null); return; }
    ST.pairBusy = true;
    renderSetup();
    ST.pairXhr = fetchText(url, function (text) {
      if (!ST.pairBusy) return;
      parseM3UAsync(text, function (parsed) {
        if (!ST.pairBusy) return;
        ST.pairBusy = false; ST.pairXhr = null;
        if (!parsed.channels.length) { ST.pairErr = linkError('', -3); renderSetup(); return; }
        commit(text, parsed);
      });
    }, function (reason, status) {
      if (!ST.pairBusy) return;
      ST.pairBusy = false; ST.pairXhr = null;
      ST.pairErr = linkError(reason, status);
      renderSetup();
    });
  }
  function installPluginFromUrl(rawLink) {
    var url = rawUrl(rawLink);
    function fail(text) { ST.pairBusy = false; ST.pairXhr = null; ST.pairErr = text; renderSetup(); }
    if (!/^https?:\/\//i.test(url)) { fail('Ссылка должна начинаться с http:// или https://'); return; }
    for (var i = 0; i < S.plugins.length; i++) if (S.plugins[i].url === url) { fail('Этот плагин уже добавлен'); return; }
    ST.pairBusy = true; ST.pairErr = '';
    renderSetup();
    ST.pairXhr = fetchText(url, function (code) {
      if (!ST.pairBusy) return;
      ST.pairBusy = false; ST.pairXhr = null;
      var index = S.plugins.length, before = PL.list().length;
      var ok = runPlugin(code, index, true), after = PL.list().length;
      var meta = PL.list().filter(function (m) { return m.source === index; })[0];
      if (PL.rollbackSource) PL.rollbackSource(index);
      if (!ok || !meta || after === before) { fail('В этом файле нет плагина: не найден вызов IPTV.plugin({ id: … })'); return; }
      S.plugins.push({ url: url, enabled: true, code: code, id: meta.id, name: meta.name, version: meta.version, description: meta.description, author: meta.author,
        hasPlaylist: !!meta.hasPlaylist, hasStream: !!meta.hasStream, lastError: null });
      save('plugins', S.plugins);
      S.pluginsDirty = true;
      toast('Плагин «' + meta.name + '» добавлен. Применится при выходе из раздела', 'ok');
      backToList('plugins', index);
    }, function (reason) { if (ST.pairBusy) fail('Не удалось загрузить плагин: ' + reason); });
  }

  function askDeletePlaylist(pl) {
    if (pl.id === S.activePl) return;
    confirmDialog('Удалить плейлист «' + pl.name + '»?', 'Избранное останется. Чтобы вернуть плейлист, понадобится его ссылка.', function () {
      var i = S.playlists.indexOf(pl);
      if (i >= 0) S.playlists.splice(i, 1);
      delPlaylistCache(pl.id);
      savePlaylists();
      toast('Плейлист «' + pl.name + '» удалён');
      backToList('playlists', Math.min(i, S.playlists.length - 1));
    });
  }
  function playlistMenu(pl) {
    var active = pl.id === S.activePl;
    openPop('ctx', pl.name, [
      { t: 'Сделать активным', icon: 'check', off: active, a: function () { activatePlaylist(pl, function () { if (shown('setup')) renderSetup(); }); } },
      { t: 'Обновить', icon: 'refresh', a: function () { if (active) { refresh(true); renderSetup(); } else recheckPlaylist(pl); } },
      { t: 'Изменить по QR', icon: 'phone', a: function () { openPlaylistDetail(pl); } },
      { t: 'Удалить…', icon: 'trash', danger: true, off: active, a: function () { askDeletePlaylist(pl); } }],
      popAtFocus(), active ? 1 : 0);
  }
  /** Проверяет неактивный плейлист: обновляет число каналов или записывает ошибку. */
  function recheckPlaylist(pl) {
    toast('Обновляем «' + pl.name + '»…', 'wait');
    fetchText(pl.url, function (text) {
      parseM3UAsync(text, function (parsed) {
        var n = parsed.channels.length;
        if (!n) { pl.lastError = { time: Date.now(), message: 'В файле нет ни одного канала' }; toast('«' + pl.name + '» не загрузился: в файле нет ни одного канала', 'warn'); }
        else { pl.count = n; pl.updated = Date.now(); pl.lastError = null; saveM3uCache(pl.id, text); toast('Список обновлён · ' + chCount(n), 'ok'); }
        savePlaylists();
        if (shown('setup')) renderSetup();
      });
    }, function (reason) {
      pl.lastError = { time: Date.now(), message: reason.charAt(0).toUpperCase() + reason.substr(1) };
      savePlaylists();
      toast('«' + pl.name + '» не загрузился: ' + reason, 'warn');
      if (shown('setup')) renderSetup();
    });
  }
  /** Где открыть меню удержания: справа от строки в фокусе. */
  function popAtFocus() {
    var el = document.querySelector('#pane .sel'), y = 300;
    if (el) y = Math.min(640, 150 + el.offsetTop - $('pane').scrollTop);
    return { x: 1240, y: y };
  }

  // ---------- плагины: включение, удаление ----------
  function togglePlugin(i) {
    var p = S.plugins[i];
    if (!p) return;
    p.enabled = !p.enabled;
    if (!p.enabled) p.lastError = null;
    save('plugins', S.plugins);
    S.pluginsDirty = true;
    toast('Плагин ' + (p.enabled ? 'включён' : 'выключен'));
    renderSetup();
  }
  function pluginMenu(i) {
    var p = S.plugins[i];
    if (!p) return;
    openPop('ctx', plugName(p), [
      { t: p.enabled ? 'Выключить' : 'Включить', icon: p.enabled ? 'close' : 'check', a: function () { togglePlugin(i); } },
      { t: 'Удалить…', icon: 'trash', danger: true, a: function () { askDeletePlugin(i); } }], popAtFocus(), 0);
  }
  function askDeletePlugin(i) {
    var p = S.plugins[i];
    if (!p) return;
    confirmDialog('Удалить плагин «' + plugName(p) + '»?', 'Каналы останутся без его изменений. Чтобы вернуть плагин, понадобится ссылка на его файл.', function () { deletePlugin(i); });
  }
  /** Плагин убирается из списка, но запись держится в памяти 6 с: тост «Вернуть» ставит её на прежнее место. */
  function deletePlugin(i) {
    finalizeDelete();
    var p = S.plugins.splice(i, 1)[0];
    ST.pending = { p: p, i: i };
    setView('plugins', Math.max(0, Math.min(i, S.plugins.length - 1)));
    toast('Плагин «' + plugName(p) + '» удалён', '', { label: 'Вернуть', fn: restorePlugin, expire: finalizeDelete });
  }
  function restorePlugin() {
    var d = ST.pending;
    if (!d) return;
    ST.pending = null;
    S.plugins.splice(Math.min(d.i, S.plugins.length), 0, d.p);
    toast('Плагин возвращён');
    if (shown('setup')) { if (ST.view === 'plugins') ST.i = d.i; renderSetup(); }
  }
  function finalizeDelete() {
    if (!ST.pending) return;
    ST.pending = null;
    T.action = null;
    save('plugins', S.plugins);
    S.pluginsDirty = true;
  }

  // ---------- первый запуск (только QR с телефона) ----------
  var OB = { i: 0, url: '', name: '', epgUrl: '', err: '', busy: false, xhr: null };
  function openOnboarding() {
    closeLayers();
    show('guide', false);
    show('setup', false);
    hideSplash(true);
    S.zone = 'onb';
    OB.i = 0; OB.err = ''; OB.busy = false; OB.url = ''; OB.name = ''; OB.epgUrl = '';
    show('onb', true);
    pairStart('onb', '', onOnbPairPayload, true);
    renderOnb();
  }
  function onOnbPairPayload(data) {
    if (S.zone !== 'onb' || OB.busy || !data) return;
    var url = trim(data.url || '');
    if (!/^https?:\/\//i.test(url)) {
      onbFailed('Нужна ссылка на плейлист (.m3u / .m3u8), начинающаяся с http:// или https://');
      return;
    }
    OB.url = url;
    OB.name = trim(data.name || '').substr(0, 40);
    OB.epgUrl = trim(data.epgUrl || '');
    onbOpen();
  }
  function renderOnb() {
    var html;
    if (OB.busy) {
      html = '<div class="load"><div class="sbar"><i></i></div><div class="h">Загружаем каналы</div><div class="x">' + esc(hostOf(OB.url)) + ' · обычно это занимает несколько секунд</div>' +
        '<div class="x">Первый канал включится сам. Телепрограмма догрузится потом.</div></div>';
    } else {
      html = '<div class="onb-grid">' +
        '<div class="onb-left">' +
        '<div class="h">Добро пожаловать</div>' +
        '<div class="x">Отправьте ссылку на плейлист с телефона — набирать адрес пультом не нужно.</div>' +
        '<div class="steps">' +
        '<div class="step"><b>1</b><span>Откройте камеру на телефоне и наведите на QR-код</span></div>' +
        '<div class="step"><b>2</b><span>Вставьте ссылку на плейлист провайдера (.m3u / .m3u8)</span></div>' +
        '<div class="step"><b>3</b><span>Каналы загрузятся и начнут играть автоматически</span></div>' +
        '</div>' +
        (OB.err ? '<div class="banner err">' + svg('alert') + '<span><b>Не удалось открыть плейлист</b><small>' + esc(OB.err) + '</small></span></div>' : '') +
        '<div class="btns"><span class="btn primary' + (OB.i === 0 ? ' sel' : '') + '" data-z="onb" data-i="0">' + svg('refresh') + 'Обновить код</span></div>' +
        '</div>' +
        '<div class="onb-right">' + renderQrCard('Настройка с телефона', 'Сканируйте QR-код камерой', 360, '') + '</div>' +
        '</div>';
    }
    $('onb').innerHTML = html;
  }
  function onbFailed(text) { OB.busy = false; OB.xhr = null; OB.err = text; OB.i = 0; renderOnb(); }
  function closeOnboarding() { pairStop(); show('onb', false); S.zone = 'play'; }
  function onbOpen() {
    var url = trim(OB.url);
    if (OB.busy) return;
    if (!/^https?:\/\//i.test(url)) { onbFailed('Ссылка должна начинаться с http:// или https://'); return; }
    OB.busy = true; OB.err = '';
    renderOnb();
    OB.xhr = fetchText(url, function (text) {
      if (!OB.busy) return;
      parseM3UAsync(text, function (parsed) {
        if (!OB.busy) return;
        if (!parsed.channels.length) { onbFailed(linkError('', -3)); return; }
        var pl = {
          id: newPlaylistId(),
          name: OB.name || hostOf(url) || 'Мой плейлист',
          url: url,
          epgUrl: OB.epgUrl || '',
          updated: Date.now(),
          count: parsed.channels.length,
          lastError: null
        };
        S.playlists.push(pl); S.activePl = pl.id;
        savePlaylists(); syncActive();
        saveM3uCache(pl.id, text);
        epgCacheReadyPl = pl.id;
        OB.busy = false; OB.xhr = null;
        closeOnboarding();
        applyPlaylist(parsed, true);
        scheduleEpg(false, 4000);
      });
    }, function (reason, status) { if (OB.busy) onbFailed(linkError(reason, status)); });
  }
  function onbAct(i) {
    if (OB.busy) return;
    if (i === 0) pairRefresh();
  }
  function keyOnb(code) {
    if (OB.busy) return;
    if (code === KEY.ENTER) onbAct(OB.i);
  }

  // ---------- заставка ----------
  var splashGone = false, bornAt = Date.now();
  function hideSplash(now) {
    if (splashGone) return;
    var wait = 900 - (Date.now() - bornAt);
    if (!now && wait > 0) { setTimeout(hideSplash, wait); return; }
    splashGone = true;
    cls($('splash'), now ? 'gone' : 'off', true);
    setTimeout(function () { cls($('splash'), 'gone', true); }, 220);
    showInfo();
    bootReport();
    if (S.update && S.zone === 'play') updateDialog();
  }

  // ---------- пульт и указка ----------
  var enterTimer = null, holdZone = '', lastBack = 0, swallowEnter = false;
  var STUB = { preventDefault: function () {}, repeat: false };
  var HOLD = { channels: 1, results: 1, pane: 1, play: 1 };

  function exitApp() {
    pairStop();
    stopPlayer();
    try {
      if (TIZEN) window.tizen.application.getCurrentApplication().exit();
      else window.close();
    } catch (e) { toast('Нажмите кнопку «Домой» на пульте'); }
  }

  function stopToGuide() {
    stopPlayer();
    S.arch = null;
    paused = false;
    cls(document.body, 'arch', false);
    renderArchTag();
    closeCtl();
    hideInfo();
    setState(null);
    openGuide();
  }

  function isEditableTarget(el) {
    if (!el) return false;
    var tag = el.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
    if (el.isContentEditable) return true;
    if (el.getAttribute) {
      var ce = el.getAttribute('contenteditable');
      if (ce === '' || ce === 'true') return true;
    }
    return false;
  }

  /** «Назад» всегда снимает ровно один слой. */
  function onBack() {
    var z = S.zone;
    if (N.on) { numClose(); return; }
    if (z === 'dialog') { if (D.busy) return; if (D.onBack) D.onBack(); else closeDialog(); return; }
    if (z === 'ctx' || z === 'plm') { closePop(); return; }
    if (z === 'ctl') { closeCtl(); return; }
    if (z === 'results') { S.zone = 'search'; renderSearch(); return; }
    if (z === 'search') { closeSearch(); return; }
    if (z === 'setup' || z === 'pane') { backSetup(); return; }
    if (z === 'onb') {
      if (OB.busy) { if (OB.xhr) { try { OB.xhr.abort(); } catch (e) { /* уже завершён */ } } OB.busy = false; OB.xhr = null; renderOnb(); return; }
      exitApp(); return;
    }
    if (z === 'date') { S.zone = 'epg'; renderGuide(); return; }
    if (z === 'head') { leaveHead(); return; }
    if (inGuide()) { closeGuide(); showInfo(); return; }
    if (S.arch) { goLive(); return; }
    if (shown('osd') && !P.state && Date.now() - lastBack >= 2000) { hideInfo(); lastBack = 0; return; }
    if (Date.now() - lastBack < 2000) { exitApp(); return; }
    lastBack = Date.now();
    toast('Нажмите «Назад» ещё раз, чтобы выйти');
  }

  function digitOf(code, e) {
    if (e && (e.shiftKey || e.ctrlKey || e.altKey || e.metaKey)) return -1;
    return code >= 48 && code <= 57 ? code - 48 : code >= 96 && code <= 105 ? code - 96 : -1;
  }

  /** Канал под фокусом в текущем слое (для зелёной, жёлтой и меню действий). */
  function focusedChannel() {
    var z = S.zone;
    if (z === 'channels') return S.list[S.ci];
    if (z === 'epg' || z === 'date') return S.epgCh;
    if (z === 'results') { var it = Q.items[Q.i]; return it ? it.type === 'ch' ? it.v : it.type === 'prog' ? it.v.ch : null : null; }
    return S.cur;
  }
  function playOk() {
    if (!S.channels.length) { openGuide(); return; }
    if (stateAction()) return;
    if (S.arch) { togglePause(); openCtl('bar'); }
    else openGuide();
  }
  /** Короткое нажатие OK. */
  function shortOk(z) {
    if (z === 'channels') chooseChannel();
    else if (z === 'results') resultChoose();
    else if (z === 'pane') paneOk();
    else if (z === 'play') playOk();
  }
  /** Удержание OK: канал сразу в избранное или из него (в настройках — меню действий). */
  function holdOk(z) {
    var ch = focusedChannel();
    if (z === 'pane') { var it = ST.items[ST.i]; if (it && it.hold) it.hold(); else paneOk(); return; }
    if (!ch) return;
    toggleFav(ch);
  }

  /** Кнопки, которые работают одинаково и в эфире, и в гиде: цветные, «Гид», «Список каналов». */
  function shortcut(code) {
    var ch = focusedChannel();
    if (code === KEY.RED) openSearch();
    else if (code === KEY.GREEN) { if (ch) toggleFav(ch); }
    else if (code === KEY.YELLOW || code === KEY.GUIDE) { if (ch) showProgramme(ch); }
    else if (code === KEY.BLUE) openSetup();
    else if (code === KEY.CH_LIST) { if (inGuide()) { closeGuide(); showInfo(); } else openGuide(); }
    else if (code === KEY.MUTE) toggleMute();
    else if (code === KEY.VOL_UP) setVolume(S.vol + 5);
    else if (code === KEY.VOL_DOWN) setVolume(S.vol - 5);
    else if (code === KEY.AUDIO) { if (S.cur) openAudioMenu(); }
    else if (code === KEY.SUBTITLE) { if (S.cur) openSubtitleMenu(); }
    else if (code === KEY.ASPECT) cycleAspect();
    else if (code === KEY.TOOLS || (code === KEY.MENU && (S.zone === 'play' || S.zone === 'ctl'))) { if (S.cur) openStreamOptions(); }
    else if (code === KEY.STOP) stopToGuide();
    else if (code === KEY.EXIT) exitApp();
    else return false;
    return true;
  }

  function handleKey(code, e) {
    var z = S.zone;
    if (N.on && numKey(code, e)) return;
    if (code === KEY.ENTER && T.action && z !== 'dialog') { swallowEnter = true; toastAct(); return; }
    if (z === 'dialog') { keyDialog(code); return; }
    if (z === 'ctx' || z === 'plm') { keyPop(code); return; }
    if (z === 'onb') { keyOnb(code, e); return; }
    if (z === 'setup' || z === 'pane') {
      if (code === KEY.ENTER && z === 'pane') { armHold(e); return; }
      keySetup(code, e);
      return;
    }
    if (z === 'search') { keySearch(code, e); return; }
    if (z === 'results') { if (code === KEY.ENTER) armHold(e); else keyResults(code); return; }

    var digit = digitOf(code, e);
    if (digit >= 0) { typeDigit(digit); return; }
    if (shortcut(code)) return;
    if (inGuide()) {
      if (code === KEY.ENTER && z === 'channels') { armHold(e); return; }
      keyGuide(code);
      return;
    }
    if (z === 'ctl' && keyCtl(code)) return;
    // Плеер
    if (P.state === 'error' && !S.arch) {
      if (code === KEY.RIGHT) { P.stateBtn = 1; updateStateSel(); return; }
      if (code === KEY.LEFT && P.stateBtn === 1) { P.stateBtn = 0; updateStateSel(); return; }
    }
    if (code === KEY.ENTER) armHold(e);
    else if (code === KEY.LEFT) { if (S.arch) archKey(-1); else openGuide(); }
    else if (code === KEY.RIGHT) { if (S.arch) archKey(1); else if (S.cur) showProgramme(S.cur); }
    else if (code === KEY.UP || code === KEY.CH_UP) zap(1);
    else if (code === KEY.DOWN || code === KEY.CH_DOWN) zap(-1);
    else if (code === KEY.INFO) { if (shown('osd')) hideInfo(); else showInfo(); }
    else if (code === KEY.PRE_CH || code === KEY.BKSP) playPrev();
    else if (code === KEY.STOP) stopToGuide();
    else if (code === KEY.PLAY || code === KEY.PAUSE || code === KEY.PLAY_PAUSE) { togglePause(); if (S.arch) openCtl('bar'); }
    else if (code === KEY.REW) { if (S.arch) archKey(-1); }
    else if (code === KEY.FF) { if (S.arch) archKey(1); }
  }
  /** Удержание OK: таймер на нажатии, короткое действие на отпускании. */
  function armHold(e) {
    if (enterTimer || e.repeat) return;
    holdZone = S.zone === 'ctl' ? 'play' : S.zone;
    if (e === STUB) { shortOk(holdZone); return; }
    enterTimer = setTimeout(function () { enterTimer = -1; if (S.zone === holdZone || holdZone === 'play' && S.zone === 'ctl') holdOk(holdZone); }, 650);
  }

  document.addEventListener('keydown', function (e) {
    markUserInput();
    var code = e.keyCode, a = document.activeElement, typing = isEditableTarget(a) || isEditableTarget(e.target);
    if (code === KEY.EXIT) { e.preventDefault(); exitApp(); return; }
    if (code === KEY.BACK_LG) code = KEY.BACK;
    if (code === KEY.PAGE_UP) code = KEY.CH_UP;
    if (code === KEY.PAGE_DOWN) code = KEY.CH_DOWN;
    if (code >= KEY.LEFT && code <= KEY.DOWN) { cls(document.body, 'mouse', false); cls(document.body, 'keys', true); }
    if (code === KEY.BACK || code === KEY.ESC) { e.preventDefault(); onBack(); return; }
    if (!splashGone && S.zone !== 'onb') return;
    if (typing) {
      if (S.zone === 'pane' || S.zone === 'setup') keySetup(code, e);
      else if (S.zone === 'onb') keyOnb(code, e);
      return;
    }
    if (code === KEY.ENTER && swallowEnter) return;
    if (code >= KEY.LEFT && code <= KEY.DOWN || code === KEY.BKSP) e.preventDefault();
    handleKey(code, e);
  });

  document.addEventListener('keyup', function (e) {
    if (e.keyCode !== KEY.ENTER) return;
    swallowEnter = false;
    if (!enterTimer) return;
    var held = enterTimer === -1;
    if (!held) clearTimeout(enterTimer);
    enterTimer = null;
    if (held) return;
    if (S.zone === holdZone || holdZone === 'play' && S.zone === 'ctl') shortOk(holdZone);
  });

  // ---------- указка пульта (LG Magic Remote / air-mouse) ----------
  var lastMouse = { x: 960, y: 540 }, SC = { s: 1, x: 0, y: 0 }, overCtl = false;
  function stageW() { return 1920; }
  function stageH() { return 1080; }
  function closest(el, attr) {
    while (el && el !== document) { if (el.getAttribute && el.getAttribute(attr) !== null) return el; el = el.parentNode; }
    return null;
  }
  function inside(el, id) {
    while (el && el !== document) { if (el.id === id) return true; el = el.parentNode; }
    return false;
  }
  /** Какой слой сейчас верхний: указка работает только с ним. */
  function topLayer(z) {
    var cur = S.zone;
    if (N.on) return z === 'num';
    if (cur === 'dialog') return z === 'dialog';
    if (cur === 'ctx' || cur === 'plm') return z === cur;
    if (cur === 'onb') return z === 'onb';
    if (cur === 'setup' || cur === 'pane') return z === 'setup' || z === 'pane';
    if (cur === 'search' || cur === 'results') return z === 'search' || z === 'results';
    return z === 'groups' || z === 'channels' || z === 'epg' || z === 'date' || z === 'head' || z === 'ctl';
  }
  /** Ставит фокус на элемент под указкой. Возвращает true, если фокус изменился. */
  function setFocus(z, i, v) {
    var changed = true;
    if (z === 'groups') {
      changed = S.zone !== z || S.gi !== i; S.zone = z; S.gi = i;
      var m = S.menu[i];
      if (changed && m && m.list) { S.menuId = m.id; S.list = m.list; S.ci = Math.max(0, S.list.indexOf(S.cur)); }
    }
    else if (z === 'channels') { changed = S.zone !== z || S.ci !== i; S.zone = z; S.ci = i; }
    else if (z === 'epg') { changed = S.zone !== z || S.pi !== i; S.zone = z; S.pi = i; }
    else if (z === 'date') { changed = S.zone !== z; S.zone = z; }
    else if (z === 'head') { changed = S.zone !== z || S.hi !== i; S.zone = z; S.hi = i; }
    else if (z === 'ctx' || z === 'plm') { changed = M.i !== i; if (!M.items[i] || M.items[i].off) return false; M.i = i; }
    else if (z === 'ctl') { changed = S.zone !== z || P.bi !== i; if (P.btns[i] && P.btns[i].off) return false; if (S.zone === 'play') S.zone = 'ctl'; P.bi = i; }
    else if (z === 'search') { var r = Math.floor(i / 10), c = i % 10; changed = S.zone !== z || Q.kr !== r || Q.kc !== c; S.zone = z; Q.kr = r; Q.kc = c; }
    else if (z === 'results') { changed = S.zone !== z || Q.i !== i; S.zone = z; Q.i = i; }
    else if (z === 'setup') return false;
    else if (z === 'pane') { if (ST.items[i] && ST.items[i].off) return false; changed = S.zone !== z || ST.i !== i; S.zone = z; ST.i = i; }
    else if (z === 'dialog') { changed = D.i !== i; D.i = i; }
    else if (z === 'num') { changed = N.sel !== i; N.sel = i; }
    else if (z === 'onb') { changed = OB.i !== i; OB.i = i; }
    return changed;
  }
  function renderFocus(z) {
    if (z === 'dialog') renderDialog();
    else if (z === 'num') { renderNum(); numArm(3000); }
    else if (z === 'ctx' || z === 'plm') renderPop();
    else if (z === 'ctl') { renderCtl(); armCtl(); }
    else if (z === 'onb') renderOnb();
    else if (z === 'pane') renderSetup();
    else renderZone();
  }
  /** Нажатие OK указки по элементу слоя. */
  function activate(z, i, v, target) {
    if (z === 'groups') keyGroups(KEY.ENTER);
    else if (z === 'channels') chooseChannel();
    else if (z === 'epg') chooseProgramme();
    else if (z === 'head') headPress(i);
    else if (z === 'ctx' || z === 'plm') popChoose();
    else if (z === 'ctl') ctlPress(i);
    else if (z === 'search') kbPress();
    else if (z === 'results') resultChoose();
    else if (z === 'setup') { if (ST.cat !== i || S.zone !== 'setup') { S.zone = 'setup'; pickCat(i); if (S.zone === 'setup') renderSetup(); } }
    else if (z === 'pane') paneOk();
    else if (z === 'dialog') { var b = D.buttons[i]; if (b && !D.busy) b.a(); }
    else if (z === 'num') numCommit();
    else if (z === 'onb') onbAct(i);
  }

  /** Действие подсказки или кнопки: то же, что соответствующая кнопка пульта. */
  function act(name, el) {
    var z = S.zone;
    if (name === 'back') onBack();
    else if (name === 'ok') { if (N.on) numCommit(); else if (T.action) toastAct(); else if (z === 'ctl') ctlPress(P.bi); else if (HOLD[z]) shortOk(z); else handleKey(KEY.ENTER, STUB); }
    else if (name === 'ctx') { if (HOLD[z]) holdOk(z); }
    else if (name === 'left') handleKey(KEY.LEFT, STUB);
    else if (name === 'right') handleKey(KEY.RIGHT, STUB);
    else if (name === 'up') handleKey(KEY.UP, STUB);
    else if (name === 'down') handleKey(KEY.DOWN, STUB);
    else if (name === 'toast') toastAct();
    else if (name === 'retry') retryPlay();
    else if (name === 'guide') openGuide();
    else if (name === 'stream') { if (S.cur) openStreamOptions(); }
    else if (name === 'refresh') refresh(true);
    else if (name === 'editlink') { openSetup('playlists'); var a = activePlaylist(); if (a) openPlaylistDetail(a); }
    else if (name === 'seek') { var r = el.getBoundingClientRect(), x = lastClick.x; seekTo((x - r.left) / Math.max(1, r.width) * archLength()); armCtl(); }
  }

  var mouseTimer = null, lastXY = '', lastClick = { x: 0, y: 0 };
  function pointerIdle() {
    if (overCtl) { mouseTimer = setTimeout(pointerIdle, 1500); return; }
    cls(document.body, 'idle', true);
    if (S.zone === 'play' || S.zone === 'ctl') cls(document.body, 'mouse', false);
  }
  document.addEventListener('mousemove', function (e) {
    var xy = e.screenX + ':' + e.screenY;
    if (xy === lastXY) return; // некоторые телевизоры шлют событие и без движения
    lastXY = xy;
    markUserInput();
    lastMouse.x = (e.clientX - SC.x) / SC.s; lastMouse.y = (e.clientY - SC.y) / SC.s;
    cls(document.body, 'mouse', true); cls(document.body, 'keys', false); cls(document.body, 'idle', false);
    clearTimeout(mouseTimer);
    mouseTimer = setTimeout(pointerIdle, 4000);
    overCtl = inside(e.target, 'ctl');
    if (!splashGone) return;
    // Указка (LG Magic Remote / air-mouse): фокус следует за курсором
    var el = closest(e.target, 'data-z');
    if (el) {
      var z = el.getAttribute('data-z'), i = +el.getAttribute('data-i');
      if (topLayer(z) && setFocus(z, i, el.getAttribute('data-v'))) renderFocus(z);
    }
    if (S.zone === 'ctl') armCtl();
  });
  document.addEventListener('click', function (e) {
    markUserInput();
    lastClick.x = e.clientX; lastClick.y = e.clientY;
    if (!splashGone && S.zone !== 'onb') return;
    var a = closest(e.target, 'data-a'), el = closest(e.target, 'data-z');
    if (a) { act(a.getAttribute('data-a'), a); return; }
    if (el) {
      var z = el.getAttribute('data-z'), i = +el.getAttribute('data-i'), v = el.getAttribute('data-v');
      if (!topLayer(z)) return;
      setFocus(z, i, v);
      activate(z, i, v, e.target);
      return;
    }
    if (N.on) { numClose(); return; }
    if (S.zone === 'ctx' || S.zone === 'plm') { closePop(); return; }
    if (S.zone === 'ctl') closeCtl();
    else if (S.zone === 'play') playOk();
  });
  document.addEventListener('contextmenu', function (e) {
    e.preventDefault();
    markUserInput();
    if (!splashGone) return;
    var el = closest(e.target, 'data-z'), z = el ? el.getAttribute('data-z') : '', i = el ? +el.getAttribute('data-i') : -1, pos = { x: lastMouse.x, y: lastMouse.y, cursor: true };
    if (S.zone === 'ctx' || S.zone === 'plm') closePop();
    if (z && !topLayer(z)) return;
    if (z === 'channels') { S.ci = i; S.zone = z; renderGuide(); openChannelMenu(S.list[i], pos, 'guide'); }
    else if (z === 'results') { Q.i = i; S.zone = z; var c = focusedChannel(); if (c) openChannelMenu(c, pos, 'results'); }
    else if (z === 'pane') { ST.i = i; S.zone = z; renderSetup(); var it = ST.items[i]; if (it && it.hold) { lastMouse.x = pos.x; it.hold(); } }
    else if (!z && (S.zone === 'play' || S.zone === 'ctl') && S.cur && (e.target === video || e.target.id === 'state' || e.target === document.body)) openChannelMenu(S.cur, pos, 'play');
  });
  document.addEventListener('wheel', function (e) {
    markUserInput();
    var d = e.deltaY > 0 ? 1 : -1, t = e.target;
    if (inside(t, 'pop')) return;
    if (inside(t, 'gchs')) { if (S.zone === 'channels') keyChannels(d > 0 ? KEY.DOWN : KEY.UP); }
    else if (inside(t, 'gmenu')) { tops.g = (tops.g || 0) + d; renderGuide(); }
    else if (inside(t, 'gdet')) { tops.p = (tops.p || 0) + d * 2; renderGuide(); }
    else if (inside(t, 'pane')) $('pane').scrollTop += d * 80;
    else if (inside(t, 'searchScr')) { var sr = document.querySelector('#searchScr .sr'); if (sr) sr.scrollTop += d * 104; }
  });

  // ---------- масштаб холста 1920×1080 под экран ТВ ----------
  function fit() {
    var w = window.innerWidth || 1920, h = window.innerHeight || 1080, b = document.body;
    var s = Math.min(w / 1920, h / 1080);
    var t = s === 1 ? '' : 'scale(' + s + ')';
    SC.s = s; SC.x = Math.round((w - 1920 * s) / 2); SC.y = Math.round((h - 1080 * s) / 2);
    b.style.webkitTransform = t;
    b.style.transform = t;
    b.style.left = SC.x + 'px';
    b.style.top = SC.y + 'px';
  }
  var resizeQueued = false;
  function onResize() {
    if (resizeQueued) return;
    resizeQueued = true;
    raf(function () { resizeQueued = false; fit(); });
  }
  window.addEventListener('resize', onResize);
  fit();

  // Телевизор выключили или свернули приложение — останавливаем поток; вернулись — включаем тот же канал.
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) {
      if (S.arch) { resumeArchSec = position(); resumePaused = paused; }
      else { resumeArchSec = 0; resumePaused = false; }
      stopPlayer();
    } else if (S.cur) {
      start();
    }
  });

  // Часы в шапках и «сейчас» в списках — раз в минуту
  setInterval(function () {
    if (inGuide()) { progKey = ''; renderGuide(); }
  }, MIN);

  // ---------- запуск ----------
  function registerTizenKeys() {
    try {
      var tid = window.tizen && window.tizen.tvinputdevice;
      if (!tid) return;
      var keys = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', 'ChannelUp', 'ChannelDown', 'ChannelList', 'PreviousChannel', 'Info', 'Guide',
        'ColorF0Red', 'ColorF1Green', 'ColorF2Yellow', 'ColorF3Blue', 'MediaPlayPause', 'MediaPlay', 'MediaPause', 'MediaStop', 'MediaRewind', 'MediaFastForward',
        'Exit', 'Caption', 'PictureSize', 'Tools'];
      if (tid.registerKeyBatch) {
        try { tid.registerKeyBatch(keys); return; } catch (eBatch) { /* если хоть одна кнопка не поддерживается моделью — регистрируем по одной */ }
      }
      for (var k = 0; k < keys.length; k++) {
        try { tid.registerKey(keys[k]); } catch (e1) { /* такой кнопки на этом пульте нет */ }
      }
    } catch (e) { /* не Samsung */ }
  }
  registerTizenKeys();

  migratePlaylists();
  bootPlugins();
  muteTag();
  applyVideoAspect();
  setTimeout(hideSplash, 8000);
  setInterval(function () { scheduleEpg(false, 0); }, 3600000);
  preparePlayer(function () {
    var ap = activePlaylist();
    if (!ap) {
      openOnboarding();
    } else {
      var bootPlId = ap.id;
      epgCacheReadyPl = '';
      epgPendingRefresh = false;
      // Читаем лёгкий индекс EPG независимо и сразу, чтобы не запускать лишнюю скачку до ответа IndexedDB
      loadEpgCache(bootPlId, function (cachedEpg) {
        if (S.activePl !== bootPlId) return;
        epgCacheReadyPl = bootPlId;
        if (cachedEpg && !S.epg) {
          S.epg = cachedEpg;
          epgLoaded();
        }
        if (S.channels.length && (epgPendingRefresh || !isEpgFresh(S.epg))) {
          epgPendingRefresh = false;
          scheduleEpg(false, EPG_BOOT_DELAY);
        }
      });
      loadM3uCache(bootPlId, function (cached) {
        if (!cached || S.channels.length || S.activePl !== bootPlId) return;
        parseM3UAsync(cached, function (parsed) {
          if (S.channels.length || S.activePl !== bootPlId || !parsed || !parsed.channels.length) return;
          applyPlaylist(parsed, false); // мгновенный старт с сохранённого списка
          if (S.epg) epgLoaded();
          else scheduleEpg(false, EPG_BOOT_DELAY);
        });
      });
      refresh(false);
    }
    if (S.auto && Date.now() - load('updCheck', 0) > 3600000) checkUpdate(false);
  });
  // Экспорт чистых модулей для автотестов (ES5)
  window.__iptvCore = {
    NEEDS_SHELL: NEEDS_SHELL,
    EPG_BOOT_DELAY: EPG_BOOT_DELAY,
    EPG_GZ_STEP: EPG_GZ_STEP,
    EPG_PLAIN_STEP: EPG_PLAIN_STEP,
    EPG_SLICE_MS: EPG_SLICE_MS,
    EPG_TICK_GAP_MS: EPG_TICK_GAP_MS,
    EPG_INPUT_PAUSE_MS: EPG_INPUT_PAUSE_MS,
    EPG_LS_MAX_BYTES: EPG_LS_MAX_BYTES,
    BUF_OVERLAY_DELAY: BUF_OVERLAY_DELAY,
    packChannelRecord: packChannelRecord,
    unpackChannelRecord: unpackChannelRecord,
    packEpgCache: packEpgCache,
    unpackEpgCache: unpackEpgCache,
    isEpgFresh: isEpgFresh,
    epgPauseDelay: epgPauseDelay,
    epgShouldPause: epgShouldPause,
    epgStreamBusy: epgStreamBusy,
    markUserInput: markUserInput,
    hlsConfig: hlsConfig,
    avBufferParams: avBufferParams,
    recordRebuffer: recordRebuffer,
    clampBubbleLeft: clampBubbleLeft,
    numText: numText,
    qrMatrix: qrMatrix,
    qrSvg: qrSvg,
    pairEncrypt: pairEncrypt,
    pairDecrypt: pairDecrypt,
    PAIR_PAGE_URL: PAIR_PAGE_URL,
    PAIR_RELAY_URL: PAIR_RELAY_URL,
    _state: S,
    _player: P
  };
  // Запуск дошёл до конца — снимаем отметку загрузчика. Останется она, только если эта версия упала
  // при старте: тогда в следующий раз загрузчик вернётся к версии из пакета.
  try { window.localStorage.removeItem('iptv_bundleBoot'); } catch (e) { /* хранилище недоступно */ }
})();
