/*
 * IPTV — общая веб-основа для компьютеров (Electron), телевизоров Samsung (Tizen) и LG (webOS).
 * Интерфейс «Тихий эфир»: плеер — корневой экран, всё остальное — слои поверх него (гид, мини-гид,
 * сетка, поиск, настройки), «Назад» всегда снимает ровно один слой. Спецификация: docs/design/handoff/SPEC.md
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
  var KEY = { LEFT: 37, UP: 38, RIGHT: 39, DOWN: 40, ENTER: 13, BACK: 10009, BACK_LG: 461, ESC: 27, DEL: 46,
    CH_UP: 427, CH_DOWN: 428, PAGE_UP: 33, PAGE_DOWN: 34, IME_DONE: 65376, IME_CANCEL: 65385, BKSP: 8,
    RED: 403, GREEN: 404, YELLOW: 405, BLUE: 406, INFO: 457, GUIDE: 458, CH_LIST: 10073, PRE_CH: 10190,
    PLAY: 415, PAUSE: 19, PLAY_PAUSE: 10252, STOP: 413, REW: 412, FF: 417, SPACE: 32, TAB: 9, F10: 121, F11: 122, MENU: 93,
    VOL_UP: 447, VOL_DOWN: 448, MUTE: 449, EXIT: 10182, AUDIO: 10200, SUBTITLE: 10221, ASPECT: 10140, TOOLS: 10135 };
  var TIZEN = !!window.tizen;
  var WEBOS = !!(window.PalmSystem || window.webOS);
  var DESKTOP = /Electron/.test(navigator.userAgent);
  var PLATFORM = TIZEN ? 'samsung' : WEBOS ? 'lg' : DESKTOP ? 'desktop' : 'web';
  var PLATFORM_NAME = { samsung: 'Samsung', lg: 'LG', desktop: 'компьютера', web: 'браузера' }[PLATFORM];
  var DAY = 86400000, MIN = 60000;
  // Телевизоры 2016–2019 годов (Tizen 2.4–4.0, webOS 3–4): без анимаций и тяжёлых градиентов (SPEC 10.4)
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
    fullscreen: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
    guide: 'M4 5h16v14H4zM4 10h16M9.5 10v9',
    refresh: 'M19.5 12A7.5 7.5 0 1 1 17.3 6.7M19.4 4.6v4h-4',
    phone: 'M8.5 3h7A1.5 1.5 0 0 1 17 4.5v15a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 7 19.5v-15A1.5 1.5 0 0 1 8.5 3zM11 18h2',
    volume: 'M4 10h3l4.5-3.5v11L7 14H4zM15 9.5a3.5 3.5 0 0 1 0 5M17.5 7a7 7 0 0 1 0 10',
    'star-filled': 'M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1.05 5.9L12 16.9l-5.25 2.8 1.05-5.9-4.3-4.1 5.9-.8z',
    'play-filled': 'M8.5 6L18 12l-9.5 6z',
    playing: 'M6 19v-7M12 19V5M18 19V9',
    pause: 'M9 6v12M15 6v12',
    rewind: 'M11 7l-5 5 5 5M18 7l-5 5 5 5',
    forward: 'M13 7l5 5-5 5M6 7l5 5-5 5',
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
    grid: 'M4 5h16v14H4zM4 10h16M4 14.5h16M9 5v14',
    clock: 'M4 12a8 8 0 1 0 16 0a8 8 0 1 0-16 0M12 7.5V12l3 2',
    download: 'M12 4v11M7.5 10.5L12 15l4.5-4.5M5 19.5h14',
    edit: 'M5 19l1-4 9.5-9.5 3 3L9 18zM13.5 7.5l3 3',
    menu: 'M4 7h16M4 12h16M4 17h16',
    keyboard: 'M3.5 6.5h17v11h-17zM7 10h.01M10.5 10h.01M14 10h.01M17.5 10h.01M8 14h8',
    'exit-fs': 'M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5',
    folder: 'M4 9.5h16V19H4zM6 6.5h12M8 3.5h8'
  };
  // Подписи кнопок: на компьютере — клавиши, на телевизоре — кнопки пульта
  var PC = DESKTOP || PLATFORM === 'web';
  var KEYS = PC ? { ok: 'Enter', back: 'Esc' } : { ok: 'OK', back: 'Назад' };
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

  // ---------- кэш IndexedDB для тяжёлых M3U и EPG (с таймаутом и безопасным fallback) ----------
  var DB = (function () {
    var NAME = 'iptv_cache', STORE = 'kv', OPEN_TIMEOUT = 1500;
    var inst = null, failed = false, opening = false, waiters = [];
    function flush(db) {
      var list = waiters;
      waiters = [];
      for (var i = 0; i < list.length; i++) {
        try { list[i](db); } catch (e) { /* игнорируем ошибку колбэка */ }
      }
    }
    function open(cb) {
      if (inst) { cb(inst); return; }
      if (failed) { cb(null); return; }
      var idb = null;
      try { idb = window.indexedDB || window.webkitIndexedDB || window.mozIndexedDB || null; } catch (e) { idb = null; }
      if (!idb || typeof idb.open !== 'function') { failed = true; cb(null); return; }
      waiters.push(cb);
      if (opening) return;
      opening = true;
      var settled = false, timer = setTimeout(function () {
        if (settled) return;
        settled = true; opening = false; failed = true;
        flush(null);
      }, OPEN_TIMEOUT);
      function failOpen() {
        if (settled) return;
        settled = true; clearTimeout(timer); opening = false; failed = true;
        flush(null);
      }
      var req;
      try { req = idb.open(NAME, 1); } catch (e2) { failOpen(); return; }
      req.onupgradeneeded = function () {
        try {
          var d = req.result;
          if (!d.objectStoreNames.contains(STORE)) d.createObjectStore(STORE);
        } catch (e3) { /* игнорируем */ }
      };
      req.onsuccess = function () {
        if (settled) { try { req.result.close(); } catch (e4) {} return; }
        settled = true; clearTimeout(timer); opening = false;
        inst = req.result;
        try {
          inst.onversionchange = function () { try { inst.close(); } catch (e5) {} inst = null; };
          inst.onclose = function () { inst = null; };
        } catch (e6) {}
        flush(inst);
      };
      req.onerror = failOpen;
      req.onblocked = failOpen;
    }
    function get(key, cb) {
      var called = false;
      function done(v) { if (!called) { called = true; if (cb) cb(v); } }
      open(function (db) {
        if (!db) { done(null); return; }
        try {
          var tx = db.transaction(STORE, 'readonly');
          var req = tx.objectStore(STORE).get(key);
          req.onsuccess = function () { done(req.result === undefined ? null : req.result); };
          req.onerror = function () { done(null); };
          tx.onabort = function () { done(null); };
        } catch (e) { done(null); }
      });
    }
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
    return { get: get, set: set, del: del };
  })();

  function cacheKeyM3u(plId) { return 'm3u:' + (plId || 'default'); }
  function cacheKeyEpg(plId) { return 'epg:' + (plId || 'default'); }
  function saveM3uCache(plId, text) {
    DB.set(cacheKeyM3u(plId), text, function (ok) {
      if (ok) removeStored('m3u');
      else save('m3u', text); // запасной вариант для старых ТВ без IndexedDB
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
  function saveEpgCache(plId, epg) {
    if (!epg || !epg.byId) return;
    DB.set(cacheKeyEpg(plId), { byId: epg.byId, nameToId: epg.nameToId || {}, updated: epg.updated || Date.now() });
  }
  function loadEpgCache(plId, cb) {
    DB.get(cacheKeyEpg(plId), function (val) {
      if (val && val.byId && val.updated && Date.now() - val.updated < 12 * 3600000) {
        cb({ byId: val.byId, nameToId: val.nameToId || {}, shifted: {}, updated: val.updated });
      } else cb(null);
    });
  }
  function delPlaylistCache(plId) {
    DB.del(cacheKeyM3u(plId));
    DB.del(cacheKeyEpg(plId));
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
    'function channelsIn(st,text){',
    '  var re=/<channel\\s+id="([^"]*)"[^>]*>([\\s\\S]*?)<\\/channel>/g,m;',
    '  while((m=re.exec(text))){',
    '    var id=unxml(m[1]),names=m[2].match(/<display-name[^>]*>[^<]*/g)||[];',
    '    for(var i=0;i<names.length;i++){',
    '      var n=key2(unxml(names[i].replace(/<display-name[^>]*>/,"")));',
    '      if(st.wantName[n]){st.keepId[id]=1;if(!st.nameToId[n])st.nameToId[n]=id;}',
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
    '    var tagEnd=part.indexOf(">",at),tag=part.substring(at,tagEnd);',
    '    var m=reId.exec(tag);if(!m)continue;',
    '    var id=unxml(m[1]);if(!st.wantId[id]&&!st.keepId[id])continue;',
    '    var s=xmlTime((reStart.exec(tag)||[])[1]),e=xmlTime((reStop.exec(tag)||[])[1]);',
    '    if(!s||e<=s||e<=st.from||s>=st.to)continue;',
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
    '      jobs[msg.id]={wantId:msg.wantId||{},wantName:msg.wantName||{},from:msg.from,to:msg.to,descFrom:msg.descFrom,descTo:msg.descTo,byId:{},nameToId:{},keepId:{},buf:"",count:0,shown:0};',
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
    if (!inGuide() && !deskMode()) return;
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
        if (manual) { S.epg = null; toast('Список обновлён · ' + chCount(S.channels.length), 'ok'); }
        loadEpg(manual);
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
        pl.updated = Date.now(); pl.count = parsed.channels.length; pl.lastError = null;
        S.activePl = pl.id;
        savePlaylists();
        syncActive();
        saveM3uCache(pl.id, text);
        save('group', 'all');
        S.epg = null;
        S.menuId = 'all'; S.arch = null;
        applyPlaylist(parsed, true);
        toast('Плейлист «' + pl.name + '» · ' + chCount(S.channels.length), 'ok');
        loadEpgCache(pl.id, function (cachedEpg) {
          if (pl.id !== S.activePl) return;
          if (cachedEpg && !S.epg) { S.epg = cachedEpg; epgLoaded(); }
          loadEpg(!cachedEpg);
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

  // ---------- телепрограмма ----------
  var epgBusy = false, epgSeq = 0, epgXhr = null, epgAbort = null, epgWorkerId = 0;

  function abortEpg() {
    epgSeq++;
    epgBusy = false;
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

  function setEpgStatus(text, isError) {
    S.epgStatus = text; S.epgError = !!isError;
    if (shown('guide') && !S.prog.length) renderDetails();
  }
  function epgLoaded() {
    progKey = '';
    renderZone();
    if (shown('osd')) renderOsd();
    if (S.zone === 'search' || S.zone === 'results') { runSearch(); renderSearch(); }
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
   * Телепрограмма бывает на сотни мегабайт, поэтому читаем её потоком: распаковываем на лету,
   * разбираем в Web Worker (или порциями в главном потоке при недоступности Worker),
   * берём только каналы из плейлиста и только нужные дни.
   */
  function loadEpg(force) {
    var urls = epgCandidateUrls();
    if (!urls.length || !S.channels.length) { if (!urls.length) setEpgStatus('', false); return; }
    if (!force && epgBusy) return;
    if (!force && S.epg && Date.now() - S.epg.updated < 12 * 3600000) return;
    if (!window.TextDecoder || !window.Uint8Array) { setEpgStatus('Телепрограмма на этой модели не поддерживается', true); return; }

    if (epgBusy) abortEpg();

    var plId = S.activePl;
    var wantId = {}, wantName = {}, maxDays = 1, maxShift = 0;
    S.channels.forEach(function (c) {
      if (c.tvgId) wantId[c.tvgId] = 1;
      wantName[key2(c.tvgName || c.name)] = 1;
      wantName[key2(c.name)] = 1;
      if (c.catchupDays > maxDays) maxDays = c.catchupDays;
      if (c.epgShiftMs && Math.abs(c.epgShiftMs) > maxShift) maxShift = Math.abs(c.epgShiftMs);
    });
    var seq = ++epgSeq;
    var now = Date.now(), from = now - (Math.min(maxDays, 14) + 1) * DAY - maxShift, to = now + 2 * DAY + maxShift;
    // Описания храним только для «сегодня ± 1 день» и не длиннее 400 символов — иначе на телевизоре растёт память
    var descFrom = dayStart(now) - DAY - maxShift, descTo = dayStart(now) + 2 * DAY + maxShift;
    var reId = /channel="([^"]*)"/, reStart = /start="([^"]*)"/, reStop = /stop="([^"]*)"/, reTitle = /<title[^>]*>([^<]*)<\/title>/, reDesc = /<desc[^>]*>([^<]*)<\/desc>/;

    epgBusy = true;
    setEpgStatus('Загружаю программу…', false);

    function tryUrl(urlIdx) {
      if (seq !== epgSeq) return;
      var url = urls[urlIdx];
      ensureWorker(function (useWorker) {
        if (seq !== epgSeq) return;
        startUrl(url, urlIdx, useWorker);
      });
    }

    function startUrl(url, urlIdx, useWorker) {
      if (seq !== epgSeq) return;
      var byId = {}, nameToId = {}, keepId = {}, count = 0, buf = '', wBuf = '', wJobId = 0, workerDead = false;

      function resetParser() {
        if (wJobId) {
          delete W.reqs[wJobId];
          workerPost({ id: wJobId, cmd: 'epgAbort' });
          if (epgWorkerId === wJobId) epgWorkerId = 0;
          wJobId = 0;
        }
        byId = {}; nameToId = {}; keepId = {}; count = 0; buf = ''; wBuf = '';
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
          if (!workerPost({ id: wJobId, cmd: 'epgStart', wantId: wantId, wantName: wantName, from: from, to: to, descFrom: descFrom, descTo: descTo })) {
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
            if (wantName[n]) { keepId[id] = 1; if (!nameToId[n]) nameToId[n] = id; }
          }
        }
      }
      function eat(final) {
        if (seq !== epgSeq) { buf = ''; return; }
        var parts = buf.split('</programme>');
        buf = final ? '' : parts.pop();
        for (var i = 0; i < parts.length; i++) {
          var part = parts[i], at = part.lastIndexOf('<programme');
          if (at < 0) { if (part.indexOf('<channel') >= 0) channelsIn(part); continue; }
          if (at > 0 && part.lastIndexOf('<channel', at) >= 0) channelsIn(part.substring(0, at));
          var tagEnd = part.indexOf('>', at), tag = part.substring(at, tagEnd);
          var m = reId.exec(tag);
          if (!m) continue;
          var id = unxml(m[1]);
          if (!wantId[id] && !keepId[id]) continue;
          var s = xmlTime((reStart.exec(tag) || [])[1]), e = xmlTime((reStop.exec(tag) || [])[1]);
          if (!s || e <= s || e <= from || s >= to) continue;
          var tail = part.substring(tagEnd), t = reTitle.exec(tail);
          var rec = byId[id] || (byId[id] = { s: [], e: [], t: [], d: [] });
          rec.s.push(s); rec.e.push(e); rec.t.push(t ? unxml(trim(t[1])) : '');
          var ds = s < descTo && e > descFrom ? reDesc.exec(tail) : null;
          rec.d.push(ds ? unxml(trim(ds[1])).substr(0, 400) : '');
          count++;
        }
      }
      function pushText(str, forceFlush) {
        if (seq !== epgSeq || workerDead) return;
        if (wJobId) {
          if (str) wBuf += str;
          if (forceFlush || wBuf.length >= 65536) {
            if (wBuf) {
              var chunk = wBuf; wBuf = '';
              if (!workerPost({ id: wJobId, cmd: 'epgChunk', text: chunk })) { workerDead = true; useWorker = false; }
            }
          }
        } else {
          if (str) buf += str;
          eat(false);
        }
      }
      function applyParsedEpg(outById, outNameToId, ids) {
        if (seq !== epgSeq) return;
        epgXhr = null; epgAbort = null;
        if (!ids && urlIdx + 1 < urls.length) { tryUrl(urlIdx + 1); return; }
        epgBusy = false;
        if (!ids) { setEpgStatus('В телепрограмме нет передач для этих каналов', true); epgLoaded(); return; }
        S.epg = { byId: outById, nameToId: outNameToId, shifted: {}, updated: Date.now() };
        saveEpgCache(plId, S.epg);
        var d = new Date();
        setEpgStatus('Программа: ' + two(d.getDate()) + '.' + two(d.getMonth() + 1) + '.' + String(d.getFullYear()).slice(-2) + ', ' + clock(d.getTime()), false);
        epgLoaded();
      }
      function finish() {
        if (seq !== epgSeq || workerDead) return;
        if (wJobId) {
          pushText('', true);
          if (!workerPost({ id: wJobId, cmd: 'epgEnd' })) { workerDead = true; useWorker = false; failed(new Error('worker')); }
          return;
        }
        eat(true);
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
      }
      function failed(err) {
        if (seq !== epgSeq) return;
        if (wJobId) { delete W.reqs[wJobId]; workerPost({ id: wJobId, cmd: 'epgAbort' }); if (epgWorkerId === wJobId) epgWorkerId = 0; wJobId = 0; }
        epgXhr = null; epgAbort = null;
        if (urlIdx + 1 < urls.length) { tryUrl(urlIdx + 1); return; }
        epgBusy = false;
        setEpgStatus('Не удалось загрузить телепрограмму' + (err && err.message ? ': ' + err.message : ''), true);
      }

      /** Телевизоры до 2022 года не умеют распаковывать .gz сами — распаковываем встроенной библиотекой fflate. */
      function unpackOldTv(reader, first) {
        return new Promise(function (resolve, reject) {
          loadScript('fflate.min.js', function (ok) {
            if (seq !== epgSeq) { resolve(); return; }
            if (!ok || !window.fflate) { reject(new Error('эта модель не умеет распаковывать .gz')); return; }
            var decoder = new window.TextDecoder('utf-8'), shown = 0, lastYield = Date.now();
            var unzip = new window.fflate.Gunzip(function (data, last) {
              pushText(decoder.decode(data, { stream: !last }), last);
            });
            function step(chunk) {
              if (seq !== epgSeq || workerDead) { resolve(); return undefined; }
              if (chunk.done) { unzip.push(new Uint8Array(0), true); finish(); resolve(); return undefined; }
              unzip.push(chunk.value, false);
              if (!wJobId && count - shown >= 20000) { shown = count; setEpgStatus('Загружаю программу… ' + count, false); }
              if (!wJobId && Date.now() - lastYield >= 12) {
                return new Promise(function (r) { setTimeout(function () { lastYield = Date.now(); r(reader.read().then(step)); }, 0); });
              }
              return reader.read().then(step);
            }
            Promise.resolve(first).then(step)['catch'](reject);
          });
        });
      }

      /**
       * Запасной путь для телевизоров, где потоковое чтение недоступно или запрещено для чужих адресов:
       * скачиваем файл целиком (сжатая программа весит немного) и разбираем его небольшими порциями.
       */
      function viaXhr() {
        if (seq !== epgSeq) return;
        workerDead = false;
        resetParser();
        var x = new XMLHttpRequest();
        epgXhr = x;
        x.open('GET', url, true);
        x.responseType = 'arraybuffer';
        x.timeout = 180000;
        x.onerror = function () { if (epgXhr === x) failed(new Error('нет связи с сервером')); };
        x.ontimeout = function () { if (epgXhr === x) failed(new Error('сервер не отвечает')); };
        x.onabort = function () { if (epgXhr === x) epgXhr = null; };
        x.onload = function () {
          if (seq !== epgSeq) return;
          if (x.status < 200 || x.status >= 300 || !x.response) { failed(new Error('сервер ответил ' + x.status)); return; }
          var bytes = new Uint8Array(x.response), decoder = new window.TextDecoder('utf-8'), pos = 0, STEP = 262144;
          function text(data, last) { pushText(decoder.decode(data, { stream: !last }), last); }
          function run(unzip) {
            (function next() {
              if (seq !== epgSeq || workerDead) { bytes = null; return; }
              try {
                var end = Math.min(bytes.length, pos + STEP), last = end === bytes.length, part = bytes.subarray(pos, end);
                pos = end;
                if (unzip) unzip.push(part, last); else text(part, last);
                if (last) { bytes = null; finish(); }
                else {
                  if (!wJobId) setEpgStatus('Загружаю программу… ' + count, false);
                  setTimeout(next, 0);
                }
              } catch (e) { failed(e); }
            })();
          }
          if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) { run(null); return; }
          loadScript('fflate.min.js', function () {
            if (seq !== epgSeq) return;
            if (!window.fflate) { failed(new Error('не удалось распаковать .gz')); return; }
            run(new window.fflate.Gunzip(text));
          });
        };
        try { x.send(); } catch (e) { failed(e); }
      }

      resetParser();
      if (!window.fetch || !window.ReadableStream || !window.Promise) { viaXhr(); return; }
      var fetchOpts = undefined;
      if (typeof window.AbortController !== 'undefined') {
        epgAbort = new window.AbortController();
        fetchOpts = { signal: epgAbort.signal };
      }
      window.fetch(url, fetchOpts).then(function (res) {
        if (seq !== epgSeq || workerDead) return undefined;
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
          var decoder = new window.TextDecoder('utf-8'), shown = 0, lastYield = Date.now();
          function step(chunk) {
            if (seq !== epgSeq || workerDead) return undefined;
            if (chunk.done) { pushText(decoder.decode(), true); return finish(); }
            pushText(decoder.decode(chunk.value, { stream: true }), false);
            if (!wJobId && count - shown >= 20000) { shown = count; setEpgStatus('Загружаю программу… ' + count, false); }
            if (!wJobId && Date.now() - lastYield >= 12) {
              return new Promise(function (r) { setTimeout(function () { lastYield = Date.now(); r(reader.read().then(step)); }, 0); });
            }
            return reader.read().then(step);
          }
          return first ? step(first) : reader.read().then(step);
        });
      })['catch'](function (err) {
        if (seq !== epgSeq || workerDead) return;
        if (count === 0) viaXhr(); else failed(err);
      });
    }
    tryUrl(0);
  }

  function epgFor(ch) {
    if (!S.epg || !ch) return null;
    var id = (ch.tvgId && S.epg.byId[ch.tvgId]) ? ch.tvgId
      : (S.epg.nameToId[key2(ch.tvgName || ch.name)] || S.epg.nameToId[key2(ch.name)] || '');
    var base = id ? S.epg.byId[id] : null;
    if (!base) return null;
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

  /** Меню гида: Поиск, Избранное, Недавние, Все каналы, группы плейлиста в порядке файла, Настройки (на ТВ — шестерёнка в шапке). */
  var TOP = 4; // сколько пунктов закреплено сверху
  function buildMenu() {
    var menu = [
      { id: 'search', title: 'Поиск', icon: 'search', action: true },
      { id: 'fav', title: 'Избранное', icon: 'star', list: favList() },
      { id: 'recent', title: 'Недавние', icon: 'history', list: recentList(), isNew: 'recent' },
      { id: 'all', title: 'Все каналы', icon: 'tv', list: S.channels }
    ];
    var seen = {}, order = [];
    S.channels.forEach(function (c) {
      if (!seen[c.group]) { seen[c.group] = { id: 'g:' + c.group, title: c.group, _norm: norm(c.group), icon: 'folder', list: [] }; order.push(seen[c.group]); }
      seen[c.group].list.push(c);
    });
    S.menu = menu.concat(order, [{ id: 'settings', title: 'Настройки', icon: 'settings', action: true }]);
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
    if (img.naturalWidth > 0) {
      markLogoLoaded(src);
      img.style.opacity = '1';
      if (img.parentNode) cls(img.parentNode, 'has', true);
    } else {
      markLogoBad(src);
      img.style.display = 'none';
      if (img.parentNode) cls(img.parentNode, 'has', false);
    }
  };
  window.__iptvLogoErr = function (img) {
    if (!img) return;
    var src = img.getAttribute('data-src') || img.src || '';
    markLogoBad(src);
    img.style.display = 'none';
    if (img.parentNode) cls(img.parentNode, 'has', false);
  };
  function chInitials(ch) {
    if (!ch) return '•';
    if (!ch._init) ch._init = initials(ch.name);
    return ch._init;
  }
  /** Логотип: буквы на нейтральной плитке, картинка появляется поверх после загрузки. Цветных плашек нет. */
  function logoHtml(ch, cl) {
    var url = ch && ch.logo ? ch.logo : '';
    var init = esc(chInitials(ch));
    if (!url || badLogos[url]) {
      return '<span class="logo' + (cl ? ' ' + cl : '') + '"><b>' + init + '</b></span>';
    }
    if (loadedLogos[url]) {
      return '<span class="logo' + (cl ? ' ' + cl : '') + ' has"><b>' + init + '</b><img src="' + esc(url) + '" data-src="' + esc(url) + '" alt="" style="opacity:1" onerror="window.__iptvLogoErr(this)"></span>';
    }
    return '<span class="logo' + (cl ? ' ' + cl : '') + '"><b>' + init + '</b>' +
      '<img src="' + esc(url) + '" data-src="' + esc(url) + '" alt="" style="opacity:0" onload="window.__iptvLogoOk(this)" onerror="window.__iptvLogoErr(this)"></span>';
  }
  function createLogoNode(cl) {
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
      } else {
        markLogoBad(u);
        img.style.display = 'none';
        cls(span, 'has', false);
      }
    };
    img.onerror = function () {
      var u = img._url || '';
      if (u) markLogoBad(u);
      if (img._url !== span._logoUrl) return;
      img.style.display = 'none';
      cls(span, 'has', false);
    };
    span.appendChild(b);
    span.appendChild(img);
    span._b = b;
    span._img = img;
    span._baseCls = 'logo' + (cl ? ' ' + cl : '');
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
      return;
    }
    if (loaded) {
      span.className = span._baseCls + ' has';
      img.style.display = '';
      img.style.opacity = '1';
      if (img._url !== url) { img._url = url; img.src = url; }
    } else {
      span.className = span._baseCls;
      img.style.display = '';
      img.style.opacity = '0';
      if (img._url !== url) { img._url = url; img.src = url; }
    }
  }
  function bar(from, to, now, cl) {
    return '<span class="bar' + (cl ? ' ' + cl : '') + '"><i style="width:' + Math.max(0, Math.min(100, Math.round((now - from) * 100 / Math.max(1, to - from)))) + '%"></i></span>';
  }
  function numText(n) { return String(n); }

  // ---------- подсказки кнопок ----------
  var ARROW = { l: 'chevron-left', r: 'chevron-right', u: 'chevron-up', d: 'chevron-down' };
  var PCKEY = { l: '←', r: '→', u: '↑', d: '↓', lr: '← →', ud: '↑ ↓', ok: 'Enter', back: 'Esc', hold: 'ПКМ' };
  /** Кнопка пульта (круглая OK и стрелки, овальные пары и текст) или клавиша клавиатуры на компьютере. */
  function cap(k) {
    if (PC && PCKEY[k]) return '<b class="kbd">' + PCKEY[k] + '</b>';
    if (k === 'ok') return '<b class="cap round">OK</b>';
    if (k === 'hold') return '<i class="hold">удерж.</i><b class="cap round ring">OK</b>';
    if (k === 'back') return '<b class="cap">Назад</b>';
    if (ARROW[k]) return '<b class="cap round">' + svg(ARROW[k]) + '</b>';
    if (k === 'lr') return '<b class="cap pair">' + svg('chevron-left') + svg('chevron-right') + '</b>';
    if (k === 'ud') return '<b class="cap pair">' + svg('chevron-up') + svg('chevron-down') + '</b>';
    return '<b class="' + (PC ? 'kbd' : 'cap') + '">' + k + '</b>';
  }
  /** Подсказка «кнопка — что она делает». С действием её можно нажать мышью или указкой. */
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
      (action && !PC ? ' · OK — ' + esc(action.label.toLowerCase()) : '') + '</span>' +
      (action && PC ? '<span class="btn" data-a="toast">' + esc(action.label) + '</span>' : '');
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
    else if (code === KEY.RIGHT || code === KEY.DOWN || code === KEY.TAB) D.i = code === KEY.TAB ? (D.i + 1) % Math.max(1, D.buttons.length) : Math.min(D.buttons.length - 1, D.i + 1);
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
      // У курсора: не даём меню уйти за край окна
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
        (it.key && !PC ? '<span class="pk">' + it.key + '</span>' : '') + '</div>';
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

  /** Меню действий с каналом. from — откуда открыто: guide | play | results | grid. */
  function openChannelMenu(ch, pos, from) {
    if (!ch) return;
    var fav = !!S.favs[ch.url], items = [
      { t: 'Смотреть', icon: 'play', key: 'OK', a: function () { tuneTo(ch, from === 'guide' ? S.list : null, from === 'guide' ? S.menuId : 'all'); } },
      { t: fav ? 'Убрать из избранного' : 'Добавить в избранное', icon: fav ? 'star-filled' : 'star', key: 'зелёная', a: function () { toggleFav(ch); } }];
    if (epgFor(ch)) items.push({ t: 'Программа канала', icon: 'guide', key: '▶', a: function () { showProgramme(ch); } });
    if (S.epg) items.push({ t: 'Найти в сетке телепрограммы', icon: 'grid', a: function () { openGrid(ch); } });
    if (S.cur && S.cur.url === ch.url) items.push({ t: 'Параметры потока', icon: 'frame', a: function () { openStreamOptions(pos); } });
    openPop('ctx', ch.name + ' · ' + numText(ch.number), items, pos || { x: 1080, y: 380 }, 0);
  }

  // ---------- гид: меню · каналы · подробности ----------
  var GROUP_ROWS = 6, PITCH = 264;
  var progKey = '';

  function menuRow(i) {
    var m = S.menu[i], n = m.list ? m.list.length : 0, here = S.cur && m.id === 'g:' + S.cur.group;
    return '<div role="option" aria-selected="' + (m.id === S.menuId) + '" data-z="groups" data-i="' + i + '" class="mi' + (i === S.gi && S.zone === 'groups' ? ' sel' : '') +
      (m.id === S.menuId ? ' act' : '') + '" title="' + esc(m.title) + '">' + svg(m.icon) + '<span class="t">' + esc(m.title) + (m.isNew ? newTag(m.isNew) : '') + '</span>' +
      (here ? '<span class="dot"></span>' : '') + (m.action || (!n && (m.id === 'fav' || m.id === 'recent')) ? '' : '<span class="n">' + n + '</span>') + '</div>';
  }

  function renderMenu() {
    var last = S.menu.length - 1, n = last - TOP, html = '', i;
    for (i = 0; i < TOP; i++) html += menuRow(i);
    if (n > 0) {
      var rows = deskMode() ? Math.max(3, Math.floor(($('gmenu').clientHeight - TOP * 36 - 32 - 21 - 80) / 36)) : GROUP_ROWS;
      var sel = S.gi >= TOP && S.gi < last ? S.gi - TOP : Math.max(0, menuIndex(S.menuId) - TOP);
      var start = winTop('g', Math.min(sel, n - 1), n, Math.min(rows, n), n + ':' + S.gi);
      html += '<div class="sect">Группы</div>';
      for (i = start; i < Math.min(n, start + rows); i++) html += menuRow(TOP + i);
    }
    if (deskMode()) html += '<div class="sep"></div>' + menuRow(last);
    if (deskMode()) html += '<div class="mi' + (S.zone === 'groups' && S.gi === last + 1 ? ' sel' : '') + '" data-z="groups" data-i="' + (last + 1) + '" title="Плагины">' + svg('plug') + '<span class="t">Плагины</span></div>';
    $('gmenu').innerHTML = html;
  }

  function emptyState(icon, title, text, buttons) {
    var b = '';
    if (buttons) for (var i = 0; i < buttons.length; i++) b += '<span class="btn' + (buttons[i].sel ? ' sel' : '') + '" data-a="' + buttons[i].a + '">' + buttons[i].t + '</span>';
    return '<div class="state">' + svg(icon, 'big') + '<div class="st">' + title + '</div><div class="sx">' + text + '</div>' + (b ? '<div class="btns">' + b + '</div>' : '') + '</div>';
  }
  function emptyChannels() {
    if (S.menuId === 'fav') return emptyState('star', 'В избранном пока пусто', PC ? 'Нажмите звезду в строке канала, чтобы добавить его сюда.' : 'Удержите OK на канале или нажмите зелёную кнопку, чтобы добавить его сюда.');
    if (S.menuId === 'recent') return emptyState('history', 'Здесь появятся каналы, которые вы смотрели', 'Последние 7 дней, до 20 каналов.');
    return emptyState('alert', 'В плейлисте нет каналов', 'Ссылка открылась, но в файле нет ни одного канала. Проверьте ссылку у провайдера.',
      [{ t: 'Изменить ссылку', a: 'editlink' }, { t: 'Обновить', a: 'refresh' }]);
  }

  // ---------- пулы переиспользования DOM-узлов гида ----------
  var gchsMode = '', gcapKey = '', headKey = '', hintsKey = '';
  var TILE_POOL = null, ROW_POOL = null, DET_POOL = null;

  function ensureTilePool() {
    var box = $('gchs');
    if (!TILE_POOL) {
      var slots = [];
      for (var s = 0; s < 5; s++) {
        var el = document.createElement('div');
        el.setAttribute('role', 'option');
        el.setAttribute('data-z', 'channels');
        var no = document.createElement('span');
        var tile = document.createElement('span');
        tile.className = 'tile';
        var logo = createLogoNode('tl');
        var nm = document.createElement('span');
        nm.className = 'nm';
        var bd = document.createElement('span');
        bd.className = 'bd';
        tile.appendChild(logo);
        tile.appendChild(nm);
        tile.appendChild(bd);
        el.appendChild(no);
        el.appendChild(tile);
        slots.push({ el: el, no: no, logo: logo, nm: nm, bd: bd, fav: null });
      }
      var fadeT = document.createElement('div'); fadeT.className = 'fade t';
      var fadeB = document.createElement('div'); fadeB.className = 'fade b';
      var empty = document.createElement('div'); empty.style.display = 'none';
      TILE_POOL = { slots: slots, fadeT: fadeT, fadeB: fadeB, empty: empty, emptyHtml: '' };
    }
    if (gchsMode !== 'tiles') {
      box.innerHTML = '';
      for (var i = 0; i < TILE_POOL.slots.length; i++) box.appendChild(TILE_POOL.slots[i].el);
      box.appendChild(TILE_POOL.fadeT);
      box.appendChild(TILE_POOL.fadeB);
      box.appendChild(TILE_POOL.empty);
      gchsMode = 'tiles';
    }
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
      var y = S.ci === 0 ? 18 + idx * PITCH : 152 + (idx - S.ci) * PITCH;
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

  /** Строки каналов (компьютер): обычный список с окном по высоте колонки. */
  function chRow(c, i, zone, sel, opt) {
    var now = Date.now(), e = epgFor(c), p = e ? progAt(e, now) : -1, cur = S.cur && c.url === S.cur.url, fav = !!S.favs[c.url];
    opt = opt || {};
    return '<div role="option" aria-selected="' + !!sel + '" data-z="' + zone + '" data-i="' + i + '" class="ch' + (sel ? ' sel' : '') + (opt.act ? ' act' : '') + (cur ? ' play' : '') + '">' +
      '<span class="no">' + (opt.no || c.number) + '</span>' + logoHtml(c) +
      '<span class="tx"><span class="nm">' + (opt.name || esc(c.name)) + '</span><span class="sub' + (p < 0 && !opt.sub ? ' none' : '') + '">' +
      (opt.sub || (p >= 0 ? esc(e.t[p]) : S.epg ? 'Нет телепрограммы' : esc(c.group))) + '</span>' + (p >= 0 && !opt.nobar ? bar(e.s[p], e.e[p], now, cur ? 'lv' : '') : '') + '</span>' +
      '<span class="tail">' + (cur && deskMode() ? svg('playing', 'pl') : '') + (opt.star ? '<span class="fv' + (fav ? ' on' : '') + '" data-a="fav" title="' + (fav ? 'Убрать из избранного' : 'В избранное') + '">' + svg(fav ? 'star-filled' : 'star') + '</span>' : fav ? svg('star-filled') : '') + '</span></div>';
  }
  function createDeskRowNode() {
    var el = document.createElement('div');
    el.setAttribute('role', 'option');
    el.setAttribute('data-z', 'channels');
    var no = document.createElement('span'); no.className = 'no';
    var logo = createLogoNode('');
    var tx = document.createElement('span'); tx.className = 'tx';
    var nm = document.createElement('span'); nm.className = 'nm';
    var sub = document.createElement('span'); sub.className = 'sub';
    var barWrap = document.createElement('span'); barWrap.className = 'bar';
    var barFill = document.createElement('i'); barWrap.appendChild(barFill);
    tx.appendChild(nm); tx.appendChild(sub); tx.appendChild(barWrap);
    var tail = document.createElement('span'); tail.className = 'tail';
    var playWrap = document.createElement('span'); playWrap.innerHTML = svg('playing', 'pl');
    var favBtn = document.createElement('span'); favBtn.className = 'fv'; favBtn.setAttribute('data-a', 'fav');
    tail.appendChild(playWrap); tail.appendChild(favBtn);
    el.appendChild(no); el.appendChild(logo); el.appendChild(tx); el.appendChild(tail);
    return { el: el, no: no, logo: logo, nm: nm, sub: sub, barWrap: barWrap, barFill: barFill, playWrap: playWrap, favBtn: favBtn, fav: null };
  }
  var rowsScrollQueued = false;
  function onRowsScroll() {
    if (!deskMode() || gchsMode !== 'rows' || rowsScrollQueued) return;
    rowsScrollQueued = true;
    raf(function () { rowsScrollQueued = false; if (deskMode() && gchsMode === 'rows') renderRows(true); });
  }
  function ensureRowPool(need) {
    var box = $('gchs');
    if (!ROW_POOL) {
      var vspacer = document.createElement('div'); vspacer.className = 'vspacer';
      var empty = document.createElement('div'); empty.style.display = 'none';
      ROW_POOL = { vspacer: vspacer, items: [], empty: empty, emptyHtml: '', lastCi: -1, lastKey: '', scrollWired: false };
    }
    if (!ROW_POOL.scrollWired && box.addEventListener) {
      ROW_POOL.scrollWired = true;
      box.addEventListener('scroll', onRowsScroll);
    }
    var remount = gchsMode !== 'rows';
    if (remount) {
      box.innerHTML = '';
      box.appendChild(ROW_POOL.vspacer);
      box.appendChild(ROW_POOL.empty);
      gchsMode = 'rows';
    }
    while (ROW_POOL.items.length < need) {
      var item = createDeskRowNode();
      ROW_POOL.items.push(item);
      ROW_POOL.vspacer.appendChild(item.el);
    }
    return ROW_POOL;
  }
  function renderRows(fromScroll) {
    if (S.menuId === 'search') { gchsMode = 'search'; $('gchs').scrollTop = 0; deskRenderSearch(); return; }
    var n = S.list.length, focus = S.zone === 'channels', title = menuTitle(S.menuId);
    var ck = title + '|' + n;
    if (gcapKey !== ck) { gcapKey = ck; $('gcap').innerHTML = '<b>' + esc(title) + '</b><span>' + n + '</span>'; }
    var box = $('gchs'), rowH = 56, h = box.clientHeight || 560, totalH = n * rowH;
    var pool = ensureRowPool(0), i;
    if (!n) {
      pool.vspacer.style.display = 'none';
      for (i = 0; i < pool.items.length; i++) pool.items[i].el.style.display = 'none';
      var eh = emptyChannels();
      if (pool.emptyHtml !== eh) { pool.empty.innerHTML = eh; pool.emptyHtml = eh; }
      pool.empty.style.display = '';
      return;
    }
    pool.empty.style.display = 'none';
    pool.vspacer.style.display = '';
    pool.vspacer.style.height = totalH + 'px';
    var st = box.scrollTop || 0;
    var listKey = S.menuId + ':' + n;
    if (!fromScroll && (pool.lastKey !== listKey || pool.lastCi !== S.ci)) {
      pool.lastKey = listKey;
      pool.lastCi = S.ci;
      var itemTop = S.ci * rowH;
      if (itemTop < st) st = itemTop;
      else if (itemTop + rowH > st + h) st = itemTop + rowH - h;
      st = Math.max(0, Math.min(Math.max(0, totalH - h), st));
      if ((box.scrollTop || 0) !== st) box.scrollTop = st;
    }
    st = Math.max(0, Math.min(Math.max(0, totalH - h), st));
    var visible = Math.max(1, Math.ceil(h / rowH));
    var start = Math.max(0, Math.floor(st / rowH) - 1);
    var end = Math.min(n, start + visible + 3);
    var need = Math.max(0, end - start);
    pool = ensureRowPool(need);
    var now = Date.now(), desk = deskMode();
    for (var s = 0; s < pool.items.length; s++) {
      var row = pool.items[s];
      if (s >= need) { row.el.style.display = 'none'; continue; }
      var idx = start + s, c = S.list[idx], e = epgFor(c), p = e ? progAt(e, now) : -1;
      var cur = S.cur && c.url === S.cur.url, fav = !!S.favs[c.url];
      var sel = idx === S.ci && focus, act = idx === S.ci && !focus;
      row.el.style.display = '';
      var ty = 'translate3d(0,' + (idx * rowH) + 'px,0)';
      if (row.el.style.transform !== ty) { row.el.style.webkitTransform = row.el.style.transform = ty; }
      row.el.setAttribute('aria-selected', sel ? 'true' : 'false');
      row.el.setAttribute('data-i', String(idx));
      row.el.className = 'ch' + (sel ? ' sel' : '') + (act ? ' act' : '') + (cur ? ' play' : '');
      var numStr = String(c.number);
      if (row.no.textContent !== numStr) row.no.textContent = numStr;
      bindLogoNode(row.logo, c);
      if (row.nm.textContent !== c.name) row.nm.textContent = c.name;
      var subText = p >= 0 ? e.t[p] : (S.epg ? 'Нет телепрограммы' : c.group);
      row.sub.className = 'sub' + (p < 0 ? ' none' : '');
      if (row.sub.textContent !== subText) row.sub.textContent = subText;
      if (p >= 0) {
        row.barWrap.style.display = '';
        row.barWrap.className = 'bar' + (cur ? ' lv' : '');
        row.barFill.style.width = Math.max(0, Math.min(100, Math.round((now - e.s[p]) * 100 / Math.max(1, e.e[p] - e.s[p])))) + '%';
      } else {
        row.barWrap.style.display = 'none';
      }
      row.playWrap.style.display = cur && desk ? '' : 'none';
      if (row.fav !== fav) {
        row.fav = fav;
        row.favBtn.className = 'fv' + (fav ? ' on' : '');
        row.favBtn.title = fav ? 'Убрать из избранного' : 'В избранное';
        row.favBtn.innerHTML = svg(fav ? 'star-filled' : 'star');
      }
    }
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
    // Массив e.s отсортирован: находим начало выбранного дня бинарным поиском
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
    var ch = deskMode() ? (S.epgPin || S.cur) : (S.list[S.ci] || S.cur);
    var key = !ch ? '' : ch.url + '|' + (S.epg ? S.epg.updated : 0) + '|' + (S.arch && S.cur === ch ? S.arch.s : 0) + '|' + Math.floor(Date.now() / MIN);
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
    var live = document.createElement('span'); live.className = 'live'; live.innerHTML = '<i></i>Эфир';
    el.appendChild(tm); el.appendChild(ico); el.appendChild(tt); el.appendChild(live);
    return { el: el, tm: tm, ico: ico, t1: t1, barWrap: barWrap, barFill: barFill, ds: ds, live: live, icoType: '' };
  }
  function ensureDetPool(need) {
    var box = $('gdet');
    if (!DET_POOL) {
      var nowDiv = document.createElement('div'); nowDiv.className = 'now';
      var badge = document.createElement('span'); badge.className = 'badge';
      var nowT = document.createElement('span'); nowT.className = 't';
      nowDiv.appendChild(badge); nowDiv.appendChild(nowT);
      var nameDiv = document.createElement('div'); nameDiv.className = 'name';
      var dph = document.createElement('div'); dph.className = 'dph';
      var tabs = document.createElement('div'); tabs.className = 'tabs';
      var dateDiv = document.createElement('div'); dateDiv.className = 'date'; dateDiv.setAttribute('data-z', 'date'); dateDiv.setAttribute('data-i', '0');
      var newline = document.createElement('div'); newline.className = 'newline';
      var empty = document.createElement('div'); empty.style.display = 'none';
      var prs = document.createElement('div'); prs.className = 'prs'; prs.setAttribute('role', 'listbox');
      var fadeB = document.createElement('div'); fadeB.className = 'fade b';
      // Прямые потомки #gdet сохраняют совместимость с CSS-селекторами body.desk #gdet > .now / .name / .date / .newline
      box.innerHTML = '';
      box.appendChild(nowDiv);
      box.appendChild(nameDiv);
      box.appendChild(dph);
      box.appendChild(tabs);
      box.appendChild(dateDiv);
      box.appendChild(newline);
      box.appendChild(empty);
      box.appendChild(prs);
      box.appendChild(fadeB);
      DET_POOL = {
        nowDiv: nowDiv, badge: badge, nowT: nowT, nameDiv: nameDiv, dph: dph, tabs: tabs,
        dateDiv: dateDiv, newline: newline, empty: empty, prs: prs, fadeB: fadeB,
        rows: [], tabNodes: [], dphKey: '', dateKey: '', emptyHtml: '', tabsKey: ''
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
    var ch = S.epgCh, n = S.prog.length, now = Date.now(), inEpg = S.zone === 'epg', desk = deskMode();
    var box = $('gdet');
    if (!ch) {
      if (DET_POOL) {
        DET_POOL.nowDiv.style.display = DET_POOL.nameDiv.style.display = DET_POOL.dph.style.display = DET_POOL.tabs.style.display =
          DET_POOL.dateDiv.style.display = DET_POOL.newline.style.display = DET_POOL.empty.style.display =
          DET_POOL.prs.style.display = DET_POOL.fadeB.style.display = 'none';
      } else box.innerHTML = '';
      return;
    }
    var visible = desk ? Math.max(3, Math.floor((box.clientHeight - 96) / 44)) : 5;
    var start = n ? winTop('p', S.pi, n, Math.min(visible, n), ch.url + ':' + S.day + ':' + inEpg, desk && inEpg ? undefined : 1) : 0;
    if (n) {
      var descLen = 0, chkEnd = Math.min(n, start + visible), cIdx;
      for (cIdx = start; cIdx < chkEnd; cIdx++) {
        var cp = S.prog[cIdx];
        if (cp && cp.s <= now && cp.e > now && cp.d) { descLen = cp.d.length; break; }
      }
      if (descLen > 0) {
        if (desk) visible = Math.max(2, Math.floor((box.clientHeight - 136) / 44));
        else visible = descLen > 60 ? 3 : 4;
        start = winTop('p', S.pi, n, Math.min(visible, n), ch.url + ':' + S.day + ':' + inEpg, desk && inEpg ? undefined : 1);
      }
    }
    var need = n ? Math.max(0, Math.min(n, start + visible) - start) : 0;
    var pool = ensureDetPool(need), e = epgFor(ch), p = e ? progAt(e, now) : -1;

    if (desk) {
      pool.nowDiv.style.display = 'none';
      pool.nameDiv.style.display = 'none';
      pool.dph.style.display = '';
      var dk = (ch.catchupDays || 0) + '|' + (S.epg ? 1 : 0) + '|' + (isNew('grid') ? 1 : 0);
      if (pool.dphKey !== dk) {
        pool.dphKey = dk;
        pool.dph.innerHTML = '<b>Программа</b>' + (ch.catchupDays ? '<span>записи за ' + plural(ch.catchupDays, 'день', 'дня', 'дней') + '</span>' : '') +
          (S.epg ? '<span class="btn sm" data-a="grid">' + svg('grid') + 'Сетка</span>' + newTag('grid') : '');
      }
    } else {
      pool.dph.style.display = 'none';
      pool.nowDiv.style.display = '';
      pool.nameDiv.style.display = '';
      if (ch.catchupDays) {
        pool.badge.style.display = '';
        var bt = 'Архив · ' + ch.catchupDays + ' дн';
        if (pool.badge.textContent !== bt) pool.badge.textContent = bt;
      } else pool.badge.style.display = 'none';
      var nt = p >= 0 ? e.t[p] : ch.group;
      if (pool.nowT.textContent !== nt) pool.nowT.textContent = nt;
      if (pool.nameDiv.textContent !== ch.name) pool.nameDiv.textContent = ch.name;
    }

    if (!n) {
      pool.tabs.style.display = 'none';
      pool.dateDiv.style.display = 'none';
      pool.newline.style.display = 'none';
      pool.prs.style.display = 'none';
      pool.fadeB.style.display = 'none';
      var eh = epgBusy ? '<div class="status"><span class="spin"></span>' + esc(S.epgStatus || 'Загружаю программу…') + '</div>'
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
    if (desk) {
      pool.dateDiv.style.display = 'none';
      pool.newline.style.display = 'none';
      pool.tabs.style.display = '';
      var tk = S.days.join(',') + '|' + di + '|' + dayStart(now);
      if (pool.tabsKey !== tk) {
        pool.tabsKey = tk;
        while (pool.tabNodes.length < S.days.length) {
          var tn = document.createElement('span');
          tn.setAttribute('data-a', 'day');
          pool.tabNodes.push(tn);
          pool.tabs.appendChild(tn);
        }
        for (var k = 0; k < pool.tabNodes.length; k++) {
          var tab = pool.tabNodes[k];
          if (k >= S.days.length) { tab.style.display = 'none'; continue; }
          tab.style.display = '';
          tab.className = 'tab' + (k === di ? ' act' : '');
          tab.setAttribute('data-v', String(k));
          tab.textContent = dayTab(S.days[k], now);
        }
      }
    } else {
      pool.tabs.style.display = 'none';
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
    }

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
      row.live.style.display = desk && isNow ? '' : 'none';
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
    var a = activePlaylist(), many = S.playlists.length > 1, now = Date.now(), d = new Date(now), desk = deskMode();
    var hk = (S.zone === 'head' ? S.hi : -1) + '|' + (many ? 1 : 0) + '|' + (a ? a.name : 'IPTV') + '|' + S.channels.length + '|' + (desk ? 1 : 0) + '|' + (isNew('playlists') ? 1 : 0) + '|' + Math.floor(now / MIN);
    if (headKey === hk) return;
    headKey = hk;
    $('gtitle').className = (S.zone === 'head' && S.hi === 0 ? 'sel' : '') + (many ? ' many' : '');
    cls($('ggrid'), 'sel', S.zone === 'head' && S.hi === 1);
    cls($('gset'), 'sel', S.zone === 'head' && S.hi === 2);
    if (!$('ggrid').innerHTML) $('ggrid').innerHTML = svg('guide');
    $('gtitle').innerHTML = svg('list') + '<span class="t">' + esc(a ? a.name : 'IPTV') + '</span>' + (desk && a ? '<span class="n"> · ' + S.channels.length + '</span>' : '') +
      (many ? svg('chevron-down', 'chev') : '') + newTag('playlists');
    $('gclock').innerHTML = '<b>' + clock(now) + '</b><span>' + dateText(now) + ' ' + d.getFullYear() + '<br>' + WDAYS[d.getDay()] + '</span>';
  }

  function renderHints() {
    var h = '', z = S.zone, ch = S.list[S.ci];
    if (z === 'channels') {
      h = (ch ? hint('ok', 'Смотреть', 'ok') + hint('hold', favWord(ch), 'ctx') : '') + (ch && S.prog.length ? hint('r', 'Программа', 'right') : '') +
        hint('l', 'Меню', 'left') + hint('0–9', 'Номер') + (S.ci === 0 && !deskMode() ? hint('u', 'Настройки') : '') + hint('back', 'Закрыть', 'back');
    } else if (z === 'groups') {
      h = hint('ud', 'Раздел') + hint('ok', 'Открыть', 'ok') + hint('u', S.playlists.length > 1 ? 'сверху Плейлист' : 'сверху Сетка и настройки') + hint('back', 'Закрыть', 'back');
    } else if (z === 'epg') {
      h = hint('ud', 'Передачи') + hint('ok', 'Смотреть', 'ok') + hint('u', 'сверху День') + hint('l', 'К каналам', 'left') + hint('back', 'Закрыть', 'back');
    } else if (z === 'date') {
      h = hint('lr', 'День') + hint('d', 'К передачам', 'down') + (deskMode() ? '' : hint('u', 'Настройки')) + hint('back', 'К передачам', 'back');
    } else if (z === 'head') {
      var hBack = S.headFrom === 'channels' ? 'К каналам' : S.headFrom === 'date' ? 'К передачам' : 'К меню';
      h = hint('ok', S.hi === 0 ? 'Сменить плейлист' : S.hi === 1 ? 'Сетка телепрограммы' : 'Настройки', 'ok') + hint('lr', 'Выбор') + hint('d', hBack, 'down') + hint('back', hBack, 'back');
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
    cls(g, 'srch', deskMode() && S.menuId === 'search');
    cls(document.body, 'srch', deskMode() && S.menuId === 'search');
    if (all || parts.details || parts.list || parts.hints) syncEpg();
    if (all || parts.head) renderHead();
    if (all || parts.menu) renderMenu();
    if (all || parts.list) { if (deskMode()) renderRows(); else renderTiles(); }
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
    if (deskMode()) { S.zone = 'play'; renderGuide(); return; }
    S.zone = 'play';
    show('guide', false);
  }

  /** Программа канала в гиде: фокус на текущей передаче (жёлтая, GUIDE, ▶ в плеере, «Программа канала»). */
  function showProgramme(ch, at) {
    if (!shown('guide') || deskMode() && S.zone === 'play') openGuide('channels');
    var i = S.list.indexOf(ch);
    if (i < 0) { selectMenu('all'); i = S.list.indexOf(ch); }
    S.ci = Math.max(0, i);
    S.zone = 'channels';
    S.epgPin = ch;
    progKey = '';
    if (!loadProg(ch)) { renderGuide(); toast(epgBusy ? 'Телепрограмма ещё загружается…' : 'Для этого канала телепрограммы нет'); return false; }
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
    if (deskMode()) renderGuide();
  }

  function chooseChannel() {
    var ch = S.list[S.ci];
    if (ch) tuneTo(ch, S.list, S.menuId);
  }

  function chooseProgramme() {
    var p = S.prog[S.pi], ch = S.epgCh, now = Date.now();
    if (!p || !ch) return;
    if (p.s <= now && p.e > now) tuneTo(ch, S.list.indexOf(ch) >= 0 ? S.list : null, S.list.indexOf(ch) >= 0 ? S.menuId : 'all');
    else if (p.e <= now && p.arch) { closeLayers(); play(ch, p); if (deskMode()) renderGuide(); }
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
    if (S.zone === 'grid') renderGrid();
  }

  function shiftDay(dir) {
    var i = S.days.indexOf(S.day) + dir;
    if (i < 0 || i >= S.days.length) return;
    loadProg(S.epgCh, S.days[i]);
    renderGuide({ details: 1 });
  }

  function keyGroups(code) {
    // На ТВ «Настройки» — шестерёнка в шапке, в меню их нет; на компьютере — последний пункт и «Плагины»
    var last = S.menu.length - 1 + (deskMode() ? 1 : -1);
    if (code === KEY.UP) {
      if (S.gi > 0) S.gi--;
      else if (!deskMode()) { S.headFrom = 'groups'; S.zone = 'head'; S.hi = S.playlists.length > 1 ? 0 : 1; renderGuide(); return; }
      else if (S.playlists.length > 1) { S.headFrom = 'groups'; S.zone = 'head'; S.hi = 0; renderGuide(); return; }
      else return;
    } else if (code === KEY.DOWN) { if (S.gi < last) S.gi++; else return; }
    else if (code === KEY.CH_UP) S.gi = Math.max(0, S.gi - GROUP_ROWS);
    else if (code === KEY.CH_DOWN) S.gi = Math.min(last, S.gi + GROUP_ROWS);
    else if (code === KEY.ENTER || code === KEY.RIGHT) {
      var m = S.menu[S.gi];
      if (!m) { if (code === KEY.ENTER) openSetup('plugins'); return; }
      if (m.id === 'settings') { if (code === KEY.ENTER) openSetup(); return; }
      if (m.id === 'search') { openSearch(); return; }
      selectMenu(m.id);
      if (!S.list.length) { renderGuide(); return; } // пустой раздел — фокус остаётся в меню
      S.zone = 'channels';
      renderGuide();
      return;
    } else return;
    // При движении по разделам сразу показываем их каналы
    var cur = S.menu[S.gi];
    if (cur && !cur.action) { S.menuId = cur.id; S.list = cur.list; S.ci = Math.max(0, S.list.indexOf(S.cur)); if (cur.id === 'recent') markSeen('recent'); }
    renderGuideSoon({ menu: 1, list: 1, details: 1 });
  }

  function keyChannels(code) {
    var n = S.list.length;
    if (code === KEY.UP) {
      if (S.ci > 0) S.ci--;
      else if (!deskMode()) { S.headFrom = 'channels'; S.zone = 'head'; S.hi = 2; renderGuide(); return; }
      else return;
    }
    else if (code === KEY.DOWN) { if (S.ci < n - 1) S.ci++; else return; }
    else if (code === KEY.CH_UP) S.ci = Math.max(0, S.ci - 7);
    else if (code === KEY.CH_DOWN) S.ci = Math.min(n - 1, S.ci + 7);
    else if (code === KEY.LEFT) { S.zone = 'groups'; S.gi = menuIndex(S.menuId); renderGuide(); return; }
    else if (code === KEY.RIGHT) {
      if (deskMode()) { S.epgPin = S.list[S.ci]; progKey = ''; syncEpg(); }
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
      else if (code === KEY.RIGHT) { if (S.hi < 2 && !deskMode()) { S.hi++; renderGuide({ head: 1, hints: 1 }); } }
      else if (code === KEY.ENTER) headPress(S.hi);
    } else if (z === 'groups') keyGroups(code);
    else if (z === 'channels') keyChannels(code);
    else if (z === 'epg') keyEpg(code);
    else if (z === 'date') {
      if (code === KEY.UP) { if (!deskMode()) { S.headFrom = 'date'; S.zone = 'head'; S.hi = 2; renderGuide(); } }
      else if (code === KEY.LEFT) shiftDay(-1);
      else if (code === KEY.RIGHT) shiftDay(1);
      else if (code === KEY.DOWN) { S.zone = 'epg'; S.pi = 0; renderGuide({ details: 1, hints: 1 }); }
    }
  }

  /** Кнопки шапки гида: плейлист, сетка телепрограммы, настройки. */
  function headPress(i) {
    if (i === 2) openSetup();
    else if (i === 1) openGrid(S.list[S.ci] || S.cur);
    else openPlaylistMenu(deskMode() ? { x: 248, y: 44, cursor: true } : null);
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
  var P = { state: null, stateBtn: 0, code: 0, started: false, bufs: [], lastWarn: 0, trouble: false, forcedHls: false,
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
          cls(document.body, 'av', true);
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

  /** Заставка и энергосбережение: пока поток идёт, держим экран активным (Samsung appcommon + Electron powerSaveBlocker). */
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
    try {
      if (window.__iptvDesktop && window.__iptvDesktop.setPowerSave) window.__iptvDesktop.setPowerSave(want);
    } catch (e2) { /* не Electron */ }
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

  // ---------- заголовки активного потока для Electron (Windows / Linux / macOS) ----------
  function syncDesktopHeaders(ch, url) {
    if (!window.__iptvDesktop || !window.__iptvDesktop.setStreamHeaders) return;
    var exclude = epgCandidateUrls();
    for (var i = 0; i < S.playlists.length; i++) {
      if (S.playlists[i].url) exclude.push(S.playlists[i].url);
    }
    try {
      window.__iptvDesktop.setStreamHeaders({
        url: url,
        userAgent: ch.userAgent || '',
        referrer: ch.referrer || '',
        headers: ch.headers || null,
        excludeUrls: exclude
      });
    } catch (e) { /* не Electron */ }
  }

  function clearDesktopHeaders() {
    if (!window.__iptvDesktop || !window.__iptvDesktop.clearStreamHeaders) return;
    try { window.__iptvDesktop.clearStreamHeaders(); } catch (e) {}
  }

  function clearStallWatch() {
    if (P.stallTimer) { clearInterval(P.stallTimer); P.stallTimer = null; }
  }

  function startStallWatch(seq) {
    clearStallWatch();
    P.stallN = 0;
    P.lastPos = -1;
    P.lastPlayMs = -1;
    P.lastProgressAt = Date.now();
    var threshold = S.bufMode === 'large' ? 14000 : 10000;
    P.stallTimer = setInterval(function () {
      if (seq !== playSeq || !S.cur || paused || document.hidden) return;
      if (P.state === 'error' || P.state === 'denied') return;
      var now = Date.now();
      if (!av) {
        var curT = video.currentTime || 0;
        if (curT > 0 && curT !== P.lastPos) {
          P.lastPos = curT;
          P.lastProgressAt = now;
          P.stallN = 0;
          return;
        }
      } else {
        var avPos = position();
        if (avPos > 0 && avPos !== P.lastPos) {
          P.lastPos = avPos;
          P.lastProgressAt = now;
          P.stallN = 0;
          return;
        }
      }
      var stalled = P.state === 'loading' || P.state === 'buffer' || (P.started && !av && video.readyState < 3);
      if (!stalled) { P.lastProgressAt = now; return; }
      if (now - P.lastProgressAt < threshold) return;
      P.trouble = true;
      if (P.stallN === 0 && !av) {
        P.stallN = 1;
        P.lastProgressAt = now - Math.floor(threshold / 2);
        if (hls) {
          try {
            if (!S.arch && typeof hls.liveSyncPosition === 'number' && hls.liveSyncPosition > 0 && Math.abs(hls.liveSyncPosition - (video.currentTime || 0)) > 6) {
              video.currentTime = hls.liveSyncPosition;
            }
            hls.startLoad();
          } catch (eH) {}
          return;
        }
        try {
          if (!S.arch && video.buffered && video.buffered.length) {
            var bend = video.buffered.end(video.buffered.length - 1);
            if (bend - (video.currentTime || 0) > 1) video.currentTime = Math.max(0, bend - 0.5);
          }
          var pr = video.play();
          if (pr && pr['catch']) pr['catch'](function () {});
        } catch (eV) {}
        return;
      }
      clearStallWatch();
      playFailed(S.cur, 0);
    }, 2500);
  }

  function hlsConfig(isArchive) {
    var large = S.bufMode === 'large';
    var low = LITE || WEBOS || TIZEN;
    var loadPolicy = {
      default: {
        maxTimeToFirstByteMs: 10000,
        maxLoadTimeMs: 15000,
        timeoutRetry: { maxNumRetry: 3, retryDelayMs: 1000, maxRetryDelayMs: 4000 },
        errorRetry: { maxNumRetry: 3, retryDelayMs: 1000, maxRetryDelayMs: 4000 }
      }
    };
    return {
      enableWorker: !LITE,
      lowLatencyMode: false,
      backBufferLength: isArchive ? (low ? 15 : 30) : (low ? 10 : 20),
      maxBufferLength: low ? (large ? 22 : 14) : (large ? 35 : 20),
      maxMaxBufferLength: low ? (large ? 35 : 24) : (large ? 60 : 40),
      maxBufferSize: (low ? (large ? 30 : 20) : (large ? 65 : 45)) * 1000 * 1000,
      maxBufferHole: 0.5,
      nudgeOffset: 0.15,
      nudgeMaxRetry: 5,
      liveSyncDurationCount: large ? 4 : 3,
      liveMaxLatencyDurationCount: large ? 12 : 8,
      maxLiveSyncPlaybackRate: 1.05,
      startFragPrefetch: true,
      manifestLoadPolicy: loadPolicy,
      playlistLoadPolicy: loadPolicy,
      fragLoadPolicy: {
        default: {
          maxTimeToFirstByteMs: 10000,
          maxLoadTimeMs: 20000,
          timeoutRetry: { maxNumRetry: 4, retryDelayMs: 1000, maxRetryDelayMs: 4000 },
          errorRetry: { maxNumRetry: 4, retryDelayMs: 1000, maxRetryDelayMs: 6000 }
        }
      }
    };
  }

  function stopPlayer() {
    playSeq++;
    screenSaver(false);
    clearDesktopHeaders();
    clearTimeout(retryTimer); retryTimer = null;
    clearTimeout(P.imgTimer); P.imgTimer = null;
    clearStallWatch();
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
    P.mediaRecovers = 0;
    P.mediaRecoverAt = 0;
    P.netRecoverAt = 0;
    setState('loading');
    startStallWatch(seq);
    if (av) {
      try {
        av.open(url);
        // Все опциональные вызовы AVPlay выполняются строго в IDLE (после open и до prepareAsync),
        // каждый в отдельном try/catch, чтобы несовместимая прошивка не ломала воспроизведение.
        avSetDisplayRect(S.aspect);
        try { av.setBufferingParam('PLAYER_BUFFER_FOR_PLAY', 'PLAYER_BUFFER_SIZE_IN_SECOND', S.bufMode === 'large' ? 4 : 2); } catch (eBp1) {}
        try { av.setBufferingParam('PLAYER_BUFFER_FOR_RESUME', 'PLAYER_BUFFER_SIZE_IN_SECOND', S.bufMode === 'large' ? 8 : 4); } catch (eBp2) {}
        try { av.setTimeoutForBuffering(15); } catch (eBt) {}
        avApplyDisplayMethod(S.aspect);
        if (ch.userAgent) { try { av.setStreamingProperty('USER_AGENT', ch.userAgent); } catch (eUa) {} }
        if (ch.headers && (ch.headers.Cookie || ch.headers.cookie)) {
          try { av.setStreamingProperty('COOKIE', ch.headers.Cookie || ch.headers.cookie); } catch (eCk) {}
        }
        av.setListener({
          onbufferingstart: function () { if (seq !== playSeq) return; buffering(); },
          onbufferingprogress: function () { if (seq !== playSeq) return; },
          onbufferingcomplete: function () {
            if (seq !== playSeq) return;
            P.lastProgressAt = Date.now(); P.stallN = 0;
            if (P.state === 'buffer' || P.state === 'loading') setState(null);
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
      syncDesktopHeaders(ch, url);
      applyVideoAspect();
      var isHls = P.forcedHls || looksLikeHlsUrl(url);
      if (!nativeHls && isHls && window.Hls && window.Hls.isSupported()) {
        hls = new window.Hls(hlsConfig(!!S.arch));
        hls.on(window.Hls.Events.ERROR, function (ev, data) {
          if (seq !== playSeq || !data) return;
          var code = data.response && data.response.code ? data.response.code : 0;
          if (!data.fatal) {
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
              P.trouble = true;
              try {
                if (P.mediaRecovers === 2 && hls.swapAudioCodec) hls.swapAudioCodec();
                hls.recoverMediaError();
              } catch (eMed) { playFailed(ch, 0); }
              return;
            }
          } else if (data.type === window.Hls.ErrorTypes.NETWORK_ERROR) {
            if (now - P.netRecoverAt > 12000) {
              P.netRecoverAt = now;
              P.trouble = true;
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
    P.stallN = 0;
    P.lastProgressAt = Date.now();
    setState(null);
    hideSplash();
    if (P.trouble) { P.trouble = false; toast('Связь восстановлена', 'ok'); }
    // Звук идёт, кадров нет дольше 5 с — говорим об этом (только там, где видео — обычный <video>)
    clearTimeout(P.imgTimer);
    if (!av) P.imgTimer = setTimeout(function () {
      if (P.started && !P.state && !video.paused && video.videoWidth === 0 && video.currentTime > 0) setState('noimage');
    }, 5000);
  }

  function buffering() {
    if (!P.started || paused) return;
    var now = Date.now();
    setState('buffer');
    P.bufs.push(now);
    while (P.bufs.length && now - P.bufs[0] > 60000) P.bufs.shift();
    if (P.bufs.length >= 3 && now - P.lastWarn > 5 * 60000) {
      P.lastWarn = now; P.bufs = []; P.trouble = true;
      toast('Поток часто останавливается. Проверьте интернет или выберите другой канал', 'warn', null, 6000);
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
    clearStallWatch();
    P.trouble = true;
    if (code === 401 || code === 403 || code === 404 || code === 410) {
      P.code = code; hideSplash(); setState('denied'); return;
    } // автоповторов нет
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
    if (S.arch && resumeArchSec > 0 && !av) {
      var target = resumeArchSec;
      resumeArchSec = 0;
      try { video.currentTime = Math.max(0, Math.min(archLength() || target, target)); } catch (e) {}
    }
  });
  video.addEventListener('playing', function () { if (S.cur) playing(); });
  video.addEventListener('pause', function () { screenSaver(false); });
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

  window.addEventListener('focus', function () {
    if (S.cur && P.started && !paused && !P.state && !document.hidden) {
      try { if (window.__iptvDesktop && window.__iptvDesktop.setPowerSave) window.__iptvDesktop.setPowerSave(true); } catch (e) {}
    }
  });
  window.addEventListener('online', function () {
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
    if (pos) return pos;
    return deskMode() ? { x: lastMouse.x, y: lastMouse.y, cursor: true } : { x: 1240, y: 200 };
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
    S.epgPin = null;
    if (deskMode()) setTimeout(deskBar, 0);
    S.sel = null;
    show('zap', false);
    if (S.cur && S.cur.url !== ch.url) S.prev = S.cur; // для кнопки «предыдущий канал»
    S.cur = ch;
    S.arch = programme || null;
    retries = 0;
    P.forcedHls = false;
    P.bufs = [];
    resumeArchSec = 0;
    resumePaused = false;
    if (!programme) save('last', ch.url);
    addRecent(ch);
    S.menu[2] && (S.menu[2].list = recentList());
    cls(document.body, 'arch', !!S.arch);
    renderArchTag();
    start();
    showInfo();
  }
  function retryPlay() { if (S.cur) { retries = 0; P.forcedHls = false; start(); } }
  function goLive() { if (S.cur) { play(S.cur, null); toast('Прямой эфир'); } }
  function playPrev() { if (S.prev) { var ch = findByUrl(S.prev.url) || S.prev; closeCtl(); play(ch, null); if (deskMode()) renderGuide(); } }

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
    if (!paused) P.lastProgressAt = Date.now();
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
    if (deskMode()) { deskBar(); deskShowBar(); }
    else showInfo();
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
    if (deskMode()) renderGuide();
  }

  // ---------- состояния плеера: загрузка, буфер, ошибки (SPEC 4.4) ----------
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
    var row = '<div class="srow">' + logoHtml(ch) + '<span class="no">' + ch.number + '</span><span class="nm">' + esc(ch.name) + '</span></div>';
    var html = '';
    if (name === 'loading' || name === 'buffer') {
      html = '<div class="mid"><span class="spin big"></span><div class="scap">Подгружаем поток…</div></div>' + (name === 'loading' ? row : '');
    } else {
      var title, text, icon = 'alert', buttons;
      if (name === 'error') {
        icon = 'warning'; title = 'Канал не включился';
        text = 'Нет связи с сервером провайдера. ' + (PC ? 'Enter — повторить, ←→ — выбор, ↑↓ — другой канал.' : 'OK — выбрать, ◀▶ — кнопки, ▲▼ — другой канал.');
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
      html = '<div class="box">' + row + svg(icon, 'big ' + (name === 'error' ? 'warn' : 'err')) + '<div class="st">' + title + '</div><div class="sx">' + text + '</div><div class="btns">';
      for (var i = 0; i < buttons.length; i++) html += '<span class="btn' + (i === P.stateBtn ? ' sel' : '') + '" data-a="' + buttons[i][0] + '" data-sb="' + i + '">' + buttons[i][1] + '</span>';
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

  // ---------- инфо о канале (OSD), верхняя строка ----------
  function archText() { return S.arch ? 'Запись · ' + whenText(S.arch.s, Date.now()) : ''; }
  function renderArchTag() {
    var html = '';
    if (S.arch) html += '<span class="tag">' + svg('history') + archText() + '</span>';
    if (paused) html += '<span class="pz">Пауза</span>';
    $('archTag').innerHTML = html;
  }
  function renderOsd() {
    var ch = S.sel || S.cur;
    if (!ch) return;
    var now = Date.now(), arch = !S.sel && S.arch, e = epgFor(ch), p = e ? progAt(e, now) : -1, line;
    if (arch) {
      var len = Math.max(1, archLength());
      line = '<span class="tm">' + clock(arch.s) + ' – ' + clock(arch.e) + '</span><span class="tt">' + esc(arch.t) + '</span>' +
        '<span class="bar rec"><i style="width:' + Math.min(100, Math.round(position() * 100 / len)) + '%"></i></span>';
    } else if (p >= 0) {
      line = '<span class="tm">' + clock(e.s[p]) + ' – ' + clock(e.e[p]) + '</span><span class="tt">' + esc(e.t[p] || 'Без названия') + '</span>' + bar(e.s[p], e.e[p], now, 'lv');
    } else line = '<span class="tm">' + (epgBusy ? 'Телепрограмма загружается…' : 'Для этого канала нет телепрограммы') + '</span>';
    var arrows = !arch && !deskMode(), html = (arrows ? '<span class="oa l" data-a="left" role="button" aria-label="Список каналов" title="Список каналов">' + svg('chevron-left') + '</span>' : '') + logoHtml(ch, 'big') +
      '<div class="num">' + svg('chevron-up') + '<b>' + numText(ch.number) + '</b>' + svg('chevron-down') + '</div>' +
      '<div class="tx"><div class="grp">' + esc(ch.group) + (arch ? '<span class="tag">' + svg('history') + archText() + '</span>' : '<span class="live"><i></i>Эфир</span>') + '</div>' +
      '<div class="nm">' + esc(ch.name) + '</div><div class="line">' + line + '</div></div>' +
      (!deskMode() ? '<span class="ost" data-a="stream" role="button" aria-label="Параметры потока" title="Параметры потока">' + svg('frame') + '</span>' : '') +
      (arrows ? '<span class="oa r" data-a="right" role="button" aria-label="Программа канала" title="Программа канала">' + svg('chevron-right') + '</span>' : '');
    if (html !== osdHtml) { osdHtml = html; $('osd').innerHTML = html; }
  }
  var osdHtml = '';
  function renderTopRight() {
    var el = $('topRight');
    if (shown('ctl')) el.innerHTML = '<div class="hints">' + (P.bi < 0 ? hint('lr', 'Перемотка') + hint('ok', P.scrub !== null ? 'Перейти' : paused ? 'Продолжить' : 'Пауза', 'ok') + hint('d', 'Кнопки', 'down')
      : hint('lr', 'Выбор') + hint('ok', 'Нажать', 'ok') + hint('u', 'Шкала', 'up')) + hint('back', 'Скрыть', 'back') + '</div>';
    else if (PC && isFull()) el.innerHTML = '<div class="hints">' + fullHints() + '</div>';
    else el.innerHTML = '<span class="clk">' + clock(Date.now()) + '</span>';
    cls(el, 'on', shown('ctl') || shown('osd') && !shown('vol'));
  }
  function showInfo() {
    if (!S.cur || !playerZone()) return;
    if (shown('ctl') && !deskMode()) { renderTopRight(); return; } // у записи панель сама показывает канал и передачу
    renderOsd();
    show('osd', true); show('shadeB', true);
    renderTopRight();
    clearTimeout(P.infoTimer);
    if (!(S.arch && paused)) P.infoTimer = setTimeout(hideInfo, 5000);
  }
  function hideInfo() {
    clearTimeout(P.infoTimer);
    show('osd', false);
    if (!shown('ctl')) show('shadeB', false);
    renderTopRight();
  }
  function playerZone() { return S.zone === 'play' || S.zone === 'ctl' || deskMode() && S.zone !== 'dialog'; }
  setInterval(function () {
    if (shown('osd')) { renderOsd(); renderTopRight(); }
    if (shown('ctl') && S.arch) renderTimeline();
    if (deskMode()) deskTick();
  }, 1000);

  // ---------- панель записи: шкала с перемоткой и кнопки (как в YouTube для ТВ) ----------
  // Фокус P.bi = -1 — на шкале: ◀▶ двигают метку (шаг растёт, пока держите кнопку), через 0,8 с
  // или по OK запись переходит туда. ▼ — к кнопкам «−30 с», «Пауза», «+30 с», «Параметры потока», «Вернуться в эфир».
  function ctlButtons() {
    return [
      { id: 'rew', icon: 'rewind', t: '−30 с', off: position() < 1 },
      { id: 'pause', icon: paused ? 'play' : 'pause', t: paused ? 'Продолжить' : 'Пауза', big: true },
      { id: 'fwd', icon: 'forward', t: '+30 с', off: archLength() - position() < 30 },
      { id: 'stream', icon: 'frame', t: 'Параметры потока' },
      { id: 'live', icon: 'back', t: 'Вернуться в эфир', text: 'Вернуться в эфир' }];
  }
  function renderCtl() {
    var b = P.btns = ctlButtons(), html = '', ch = S.cur, a = S.arch;
    if (!a || !ch) return;
    if (P.bi >= b.length) P.bi = b.length - 1;
    while (P.bi >= 0 && b[P.bi] && b[P.bi].off) P.bi--;
    var foc = S.zone === 'ctl', bar = foc && P.bi < 0;
    var len = Math.max(1, archLength()), pos = Math.min(len, P.scrub !== null ? P.scrub : position()), buf = 0, pc = pos * 100 / len;
    try { if (!av && video.buffered.length) buf = video.buffered.end(video.buffered.length - 1); } catch (e) { buf = 0; }
    for (var i = 0; i < b.length; i++) {
      html += '<span role="button" aria-label="' + b[i].t + '" title="' + b[i].t + '" class="cb' + (i === P.bi && foc ? ' sel' : '') + (b[i].off ? ' off' : '') + (b[i].big ? ' big' : '') +
        (b[i].text ? ' live' : '') + '" data-z="ctl" data-i="' + i + '">' + svg(b[i].icon) + (b[i].text || '') + '</span>';
    }
    // Keep the control pane mounted; update only the moving progress values below.
    var layout = '<div class="pt"><b>' + esc(ch.name) + '</b> · ' + archText() + '</div><div class="pn">' + esc(a.t) + '</div>' +
      '<div class="sb' + (bar ? ' on' : '') + '" data-a="seek" role="slider" aria-label="Перемотка"><i class="bf"></i>' +
      '<i class="fl"></i><i class="th"></i>' + (bar ? '<span class="bub"></span>' : '') + '</div>' +
      '<div class="st"><span></span><span></span></div><div class="br">' + html + '</div>';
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
        var sbW = sb.clientWidth || 1728, bubW = bub.offsetWidth || 120;
        if (sbW > bubW) {
          var bx = Math.max(bubW / 2, Math.min(sbW - bubW / 2, sbW * pc / 100));
          bub.style.left = Math.round(bx) + 'px';
        } else {
          bub.style.left = Math.max(4, Math.min(96, pc)) + '%';
        }
      }
    }
    var times = el.querySelectorAll('.st span');
    if (times.length > 1) {
      times[0].textContent = duration(pos) + ' / ' + duration(len);
      times[1].textContent = '−' + duration(len - pos);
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
    show('ctl', true); show('shadeB', true); show('shadeT', true);
    renderCtl();
    armCtl();
  }
  function closeCtl() {
    clearTimeout(P.ctlTimer);
    clearTimeout(P.scrubTimer);
    P.scrub = null;
    if (!shown('ctl')) return;
    show('ctl', false); show('shadeT', false);
    cls(document.body, 'ctl', false);
    if (S.zone === 'ctl') S.zone = 'play';
    if (!shown('osd')) show('shadeB', false);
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
    if (id === 'rew') { seek(-30); renderCtl(); }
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
      else if (code === KEY.DOWN) { scrubCommit(); P.bi = 1; renderCtl(); }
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
  function showDeskVol(visible) {
    if (!deskMode() || !DESK_BAR || !DESK_BAR.volOsd) return;
    var ov = DESK_BAR.volOsd;
    if (!visible) {
      if (S.muted) {
        ov.className = 'dvol-osd on muted';
        ov.innerHTML = svg('mute') + '<span>Без звука</span>';
      } else {
        ov.className = 'dvol-osd';
        ov.innerHTML = '';
      }
      return;
    }
    ov.className = 'dvol-osd on' + (S.muted ? ' muted' : '');
    ov.innerHTML = svg(S.muted ? 'mute' : 'volume') +
      '<span class="dvbar"><i style="width:' + (S.muted ? 0 : S.vol) + '%"></i></span>' +
      '<span class="dvn">' + (S.muted ? '0%' : S.vol + '%') + '</span>';
  }
  function showVol() {
    var el = $('vol');
    markSeen('volume');
    if (VOL.level) {
      el.className = 'on' + (S.muted ? ' muted' : '');
      el.innerHTML = svg(S.muted ? 'mute' : 'volume') + '<span class="t">' + (S.muted ? 'Без звука' : 'Громкость') + '</span><span class="bar"><i style="width:' + S.vol + '%"></i></span><span class="n">' + S.vol + '</span>';
      showDeskVol(true);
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
    showDeskVol(false);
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
    closeCtl();
    show('grid', false); show('searchScr', false); show('pop', false);
    if (!deskMode()) show('guide', false);
    hideInfo();
    S.zone = 'play';
  }
  /** Перерисовывает слой, в котором сейчас фокус. */
  function renderZone() {
    var z = S.zone;
    if (inGuide() || deskMode() && z === 'play') renderGuide();
    else if (z === 'grid') renderGrid();
    else if (z === 'search' || z === 'results') renderSearch();
    else if (z === 'setup' || z === 'pane') renderSetup();
    else if (z === 'ctl') renderCtl();
    else if (z === 'ctx' || z === 'plm') { renderPop(); renderHints(); }
  }

  // ---------- сетка «каналы × время» (SPEC 3.4) ----------
  // В DOM только видимые ячейки (не больше 40), координаты абсолютные. Фокус помнит «колонку времени» (ft):
  // при переходе между каналами он встаёт на передачу, которая идёт в то же время.
  var G = { list: [], group: 'all', row: 0, t0: 0, ft: 0, back: 'play', head: -1, rows: 6, span: 150, colw: 380, w: 1348 };
  function half(t) { return Math.floor(t / (30 * MIN)) * 30 * MIN; }
  function gridDays(now) { var d = dayStart(now); return [d - DAY, d, d + DAY, d + 2 * DAY]; }

  function openGrid(ch) {
    if (!S.channels.length) return;
    if (!S.epg) { toast(epgBusy ? 'Телепрограмма ещё загружается…' : 'Телепрограмма не загружена'); return; }
    var back = S.zone === 'ctl' || S.zone === 'ctx' ? (shown('guide') && !deskMode() ? 'channels' : 'play') : S.zone;
    var g = load('group', 'all'), list = listOf(g), now = Date.now();
    ch = ch || S.cur;
    if (!list || list.indexOf(ch) < 0) { g = 'all'; list = S.channels; }
    closeCtl(); hideInfo(); show('pop', false);
    if (!deskMode()) show('guide', false); // гид под сеткой не просвечивает; вернётся по «Назад»
    G.back = back === 'grid' ? G.back : back;
    G.list = list; G.group = g;
    G.row = Math.max(0, list.indexOf(ch));
    G.t0 = half(now) - 30 * MIN; G.ft = now; G.head = -1;
    S.zone = 'grid';
    markSeenLater('grid');
    show('grid', true);
    renderGrid();
  }
  function closeGrid() {
    show('grid', false);
    S.zone = G.back === 'grid' ? 'play' : G.back;
    if (inGuide() && !deskMode()) show('guide', true);
    if (S.zone === 'play') showInfo();
    renderZone();
  }
  /** Номер передачи канала, которая стоит в «колонке времени»; -1 — программы нет. */
  function gridProg(ch) {
    var e = epgFor(ch);
    if (!e || !e.s.length) return -1;
    var lo = 0, hi = e.s.length - 1, found = 0;
    while (lo <= hi) { var mid = (lo + hi) >> 1; if (e.s[mid] <= G.ft) { found = mid; lo = mid + 1; } else hi = mid - 1; }
    // Между передачами дыра или программа ещё не началась — берём ближайшую в окне
    if (e.e[found] <= G.t0 && found + 1 < e.s.length) found++;
    return e.e[found] > G.t0 && e.s[found] < G.t0 + G.span * MIN ? found : -1;
  }
  function gridStatus(s, e, arch, now) {
    if (s <= now && e > now) return 'идёт сейчас, до ' + clock(e);
    if (s > now) {
      var m = Math.round((s - now) / MIN);
      return m <= 180 ? 'начнётся через ' + m + ' мин' : dayTitle(s, now).toLowerCase();
    }
    return dayDiff(s, now) === 0 ? (arch ? 'запись есть' : 'сегодня') : (dayDiff(s, now) === -1 ? 'вчера' : dateText(s)) + (arch ? ' · запись есть' : '');
  }

  var GRID_POOL = null;
  function ensureGridPool() {
    if (GRID_POOL) return GRID_POOL;
    var root = $('grid');
    root.innerHTML = '';
    var grh = document.createElement('div'); grh.className = 'grh';
    var hTitle = document.createElement('b'); hTitle.textContent = 'Телепрограмма';
    var hNew = document.createElement('span'); hNew.className = 'new'; hNew.textContent = 'новое';
    var tabsBox = document.createElement('div'); tabsBox.className = 'tabs';
    var dayTabs = [];
    for (var d = 0; d < 4; d++) {
      var dt = document.createElement('span');
      dt.setAttribute('data-z', 'gridh');
      dt.setAttribute('data-i', String(d));
      dayTabs.push(dt);
      tabsBox.appendChild(dt);
    }
    var grpTab = document.createElement('span');
    grpTab.setAttribute('data-z', 'gridh');
    grpTab.setAttribute('data-i', '4');
    grpTab.innerHTML = 'Группа<b></b>' + svg('chevron-down');
    var grpName = grpTab.getElementsByTagName('b')[0];
    tabsBox.appendChild(grpTab);
    var clk = document.createElement('span'); clk.className = 'clk';
    grh.appendChild(hTitle); grh.appendChild(hNew); grh.appendChild(tabsBox); grh.appendChild(clk);

    var grf = document.createElement('div'); grf.className = 'grf';
    var fl1 = document.createElement('div'); fl1.className = 'l1';
    var fl2 = document.createElement('div'); fl2.className = 'l2';
    grf.appendChild(fl1); grf.appendChild(fl2);

    var grb = document.createElement('div'); grb.className = 'grb';
    var grs = document.createElement('div'); grs.className = 'grs'; grs.style.marginLeft = G.colw + 'px';
    var scaleMarks = [];
    for (var m = 0; m < 8; m++) {
      var sm = document.createElement('span');
      scaleMarks.push(sm);
      grs.appendChild(sm);
    }
    grb.appendChild(grs);

    var rows = [], r, cIdx;
    for (r = 0; r < 10; r++) {
      var grr = document.createElement('div'); grr.className = 'grr';
      var grc = document.createElement('div'); grc.className = 'grc'; grc.style.width = G.colw + 'px';
      grc.setAttribute('data-z', 'grid'); grc.setAttribute('data-v', 'ch');
      var rno = document.createElement('span'); rno.className = 'no';
      var rlogo = createLogoNode('');
      var rnm = document.createElement('span'); rnm.className = 'nm';
      grc.appendChild(rno); grc.appendChild(rlogo); grc.appendChild(rnm);
      var grl = document.createElement('div'); grl.className = 'grl';
      grl.style.width = G.w + 'px'; grl.style.height = '103px';
      var rCells = [];
      for (cIdx = 0; cIdx < 12; cIdx++) {
        var cel = document.createElement('div');
        cel.setAttribute('data-z', 'grid');
        cel.style.display = 'none';
        var t1 = document.createElement('span'); t1.className = 't1';
        var t2 = document.createElement('span'); t2.className = 't2';
        var pg = document.createElement('i'); pg.className = 'pg';
        cel.appendChild(t1); cel.appendChild(t2); cel.appendChild(pg);
        grl.appendChild(cel);
        rCells.push({ el: cel, t1: t1, t2: t2, pg: pg, t1Key: '', t2Key: '' });
      }
      grr.appendChild(grc); grr.appendChild(grl);
      grb.appendChild(grr);
      rows.push({ el: grr, grc: grc, grl: grl, no: rno, logo: rlogo, nm: rnm, cells: rCells });
    }
    var nowLine = document.createElement('div'); nowLine.className = 'grn';
    nowLine.appendChild(document.createElement('i'));
    grb.appendChild(nowLine);

    var hintsEl = document.createElement('div'); hintsEl.className = 'hints';
    root.appendChild(grh); root.appendChild(grf); root.appendChild(grb); root.appendChild(hintsEl);
    GRID_POOL = {
      hNew: hNew, dayTabs: dayTabs, grpTab: grpTab, grpName: grpName, clk: clk,
      fl1: fl1, fl2: fl2, grs: grs, scaleMarks: scaleMarks, rows: rows, nowLine: nowLine,
      hintsEl: hintsEl, hintsHtml: ''
    };
    return GRID_POOL;
  }

  function renderGrid() {
    var now = Date.now(), n = G.list.length, i, k, desk = deskMode();
    if (desk) {
      var gw = Math.max(640, (window.innerWidth || 1280) - 48);
      var gh = Math.max(360, (window.innerHeight || 720) - 184);
      G.colw = gw < 820 ? 180 : 220;
      G.w = Math.max(420, gw - G.colw);
      G.span = 180;
      G.rows = Math.max(4, Math.min(10, Math.floor((gh - 34) / 56)));
    } else {
      G.rows = 6; G.span = 150; G.colw = 380; G.w = 1348;
    }
    var gap = desk ? 4 : 8, rowH = desk ? 55 : 103;
    var t1 = G.t0 + G.span * MIN, scale = G.w / G.span / MIN;
    var pool = ensureGridPool();
    var days = gridDays(now), curDay = dayStart(G.ft);

    pool.grs.style.marginLeft = G.colw + 'px';
    pool.hNew.style.display = isNew('grid') ? '' : 'none';
    for (k = 0; k < pool.dayTabs.length; k++) {
      var tab = pool.dayTabs[k];
      tab.className = 'tab' + (days[k] === curDay ? ' act' : '') + (G.head === k ? ' sel' : '');
      var dtxt = dayTab(days[k], now);
      if (tab.textContent !== dtxt) tab.textContent = dtxt;
    }
    pool.grpTab.className = 'tab grp' + (G.head === days.length ? ' sel' : '');
    var gTitle = menuTitle(G.group);
    if (pool.grpName.textContent !== gTitle) pool.grpName.textContent = gTitle;
    var clkStr = clock(now);
    if (pool.clk.textContent !== clkStr) pool.clk.textContent = clkStr;

    var fch = G.list[G.row], fe = fch ? epgFor(fch) : null, fp = fch ? gridProg(fch) : -1;
    var line = fch ? fch.number + ' · ' + fch.name + (fp >= 0 ? ' · ' + clock(fe.s[fp]) + '–' + clock(fe.e[fp]) + ' · ' + gridStatus(fe.s[fp], fe.e[fp], !!fch.catchupDays && fe.s[fp] >= now - fch.catchupDays * DAY, now) : '') : '';
    var line2 = fp >= 0 ? (fe.t[fp] || 'Без названия') : (fch ? 'Нет телепрограммы' : '');
    if (pool.fl1.textContent !== line) pool.fl1.textContent = line;
    if (pool.fl2.textContent !== line2) pool.fl2.textContent = line2;

    var smIdx = 0;
    for (var t = G.t0; t < t1 && smIdx < pool.scaleMarks.length; t += 30 * MIN, smIdx++) {
      var sm = pool.scaleMarks[smIdx];
      sm.style.display = '';
      sm.style.left = Math.round((t - G.t0) * scale) + 'px';
      var st = clock(t);
      if (sm.textContent !== st) sm.textContent = st;
    }
    for (; smIdx < pool.scaleMarks.length; smIdx++) pool.scaleMarks[smIdx].style.display = 'none';

    var top = winTop('gr', G.row, n, Math.min(G.rows, n), G.group + ':' + n);
    for (var rIdx = 0; rIdx < pool.rows.length; rIdx++) {
      var row = pool.rows[rIdx];
      i = top + rIdx;
      if (rIdx >= G.rows || i >= n) { row.el.style.display = 'none'; continue; }
      var c = G.list[i], e = epgFor(c), cur = S.cur && c.url === S.cur.url;
      row.el.style.display = '';
      row.el.className = 'grr' + (cur ? ' play' : '');
      row.grc.style.width = G.colw + 'px';
      row.grl.style.width = G.w + 'px';
      row.grl.style.height = rowH + 'px';
      row.grc.setAttribute('data-i', String(i));
      var numStr = String(c.number);
      if (row.no.textContent !== numStr) row.no.textContent = numStr;
      bindLogoNode(row.logo, c);
      if (row.nm.textContent !== c.name) row.nm.textContent = c.name;

      var used = 0;
      if (e) {
        var lo = 0, hi = e.s.length - 1, first = e.s.length;
        while (lo <= hi) { var mid = (lo + hi) >> 1; if (e.e[mid] > G.t0) { first = mid; hi = mid - 1; } else lo = mid + 1; }
        var sel = i === G.row && G.head < 0 ? gridProg(c) : -1;
        for (k = first; k < e.s.length && e.s[k] < t1 && used < row.cells.length; k++) {
          var s = Math.max(e.s[k], G.t0), en = Math.min(e.e[k], t1), w = Math.round((en - s) * scale) - gap;
          if (w < 4) continue;
          var slot = row.cells[used++];
          var past = e.e[k] <= now, isNow = e.s[k] <= now && e.e[k] > now, arch = past && !!c.catchupDays && e.s[k] >= now - c.catchupDays * DAY;
          var wide = desk ? w >= 115 : w >= 230, mid2 = desk ? w >= 72 : w >= 160, minArch = desk ? 26 : 44;
          slot.el.style.display = '';
          slot.el.setAttribute('data-i', String(i));
          slot.el.setAttribute('data-v', String(k));
          slot.el.className = 'cell' + (k === sel ? ' sel' : '') + (past ? ' past' : '') + (isNow ? ' now' : '') + (e.s[k] < G.t0 ? ' cut' : '');
          slot.el.style.left = Math.round((s - G.t0) * scale) + 'px';
          slot.el.style.width = w + 'px';
          if (wide) {
            var t1Html = (arch ? svg('history') : '') + (e.s[k] < G.t0 ? '← ' : '') + esc(e.t[k] || 'Без названия');
            if (slot.t1Key !== t1Html) { slot.t1Key = t1Html; slot.t1.innerHTML = t1Html; }
            slot.t1.style.display = '';
            var t2Txt = clock(e.s[k]) + '–' + clock(e.e[k]);
            slot.t2.className = 't2';
            if (slot.t2Key !== 'p:' + t2Txt) { slot.t2Key = 'p:' + t2Txt; slot.t2.textContent = t2Txt; }
            slot.t2.style.display = '';
          } else if (mid2) {
            slot.t1.style.display = 'none';
            var m2Html = (arch ? svg('history') : '') + 'до ' + clock(e.e[k]);
            slot.t2.className = 't2 only';
            if (slot.t2Key !== 'h:' + m2Html) { slot.t2Key = 'h:' + m2Html; slot.t2.innerHTML = m2Html; }
            slot.t2.style.display = '';
          } else if (arch && w >= minArch) {
            slot.t1.style.display = 'none';
            var icHtml = svg('history');
            slot.t2.className = 't2 only';
            if (slot.t2Key !== 'h:' + icHtml) { slot.t2Key = 'h:' + icHtml; slot.t2.innerHTML = icHtml; }
            slot.t2.style.display = '';
          } else {
            slot.t1.style.display = 'none';
            slot.t2.style.display = 'none';
          }
          if (isNow) {
            slot.pg.style.display = '';
            slot.pg.style.width = Math.max(0, Math.min(100, (now - s) * 100 / Math.max(1, en - s))) + '%';
          } else slot.pg.style.display = 'none';
        }
      }
      if (!used) {
        var noneSlot = row.cells[0];
        used = 1;
        noneSlot.el.style.display = '';
        noneSlot.el.setAttribute('data-i', String(i));
        noneSlot.el.setAttribute('data-v', '-1');
        noneSlot.el.className = 'cell none' + (i === G.row && G.head < 0 ? ' sel' : '');
        noneSlot.el.style.left = '0px';
        noneSlot.el.style.width = (G.w - gap) + 'px';
        var noneTxt = 'Нет телепрограммы — канал можно смотреть, расписания нет';
        if (noneSlot.t1Key !== 'none') { noneSlot.t1Key = 'none'; noneSlot.t1.textContent = noneTxt; }
        noneSlot.t1.style.display = '';
        noneSlot.t2.style.display = 'none';
        noneSlot.pg.style.display = 'none';
      }
      for (var u = used; u < row.cells.length; u++) row.cells[u].el.style.display = 'none';
    }

    if (now >= G.t0 && now < t1) {
      pool.nowLine.style.display = '';
      pool.nowLine.style.left = (G.colw + Math.round((now - G.t0) * scale)) + 'px';
    } else {
      pool.nowLine.style.display = 'none';
    }

    var hh = hint('ud', 'Каналы') + hint('lr', 'Время') + hint('ok', 'Включить канал', 'ok') + hint('hold', favWord(G.list[G.row]), 'ctx') + (PC ? '' : hint('CH±', 'Страница')) + hint('back', 'Закрыть', 'back');
    if (pool.hintsHtml !== hh) { pool.hintsHtml = hh; pool.hintsEl.innerHTML = hh; }
  }
  var gridQueued = false;
  function renderGridSoon() { if (!gridQueued) { gridQueued = true; raf(function () { gridQueued = false; if (S.zone === 'grid') renderGrid(); }); } }

  function gridMove(dir) {
    var ch = G.list[G.row], e = epgFor(ch), p = gridProg(ch), step = 30 * MIN, now = Date.now();
    var minT = dayStart(now) - 14 * DAY, maxT = dayStart(now) + 3 * DAY;
    if (!e || p < 0) {
      // у канала нет программы — двигаем само окно
      if (G.t0 + dir * step < minT || G.t0 + dir * step > maxT) return;
      G.t0 += dir * step; G.ft += dir * step;
      return;
    }
    var q = p + dir;
    if (q < 0 || q >= e.s.length) return;
    if (dir > 0) {
      while (e.s[q] >= G.t0 + (G.span - 30) * MIN) G.t0 += 60 * MIN;
      G.ft = Math.max(e.s[q], G.t0) + MIN;
    } else {
      if (e.s[q] < G.t0) G.t0 = half(Math.max(e.s[q], e.e[q] - 90 * MIN));
      G.ft = Math.max(e.s[q], G.t0) + MIN;
    }
  }
  function gridChoose() {
    var ch = G.list[G.row], e = epgFor(ch), p = ch ? gridProg(ch) : -1, now = Date.now();
    if (!ch) return;
    if (p >= 0 && e.e[p] <= now && ch.catchupDays && e.s[p] >= now - ch.catchupDays * DAY) {
      closeLayers();
      play(ch, { s: e.s[p], e: e.e[p], t: e.t[p] || 'Без названия' });
      if (deskMode()) renderGuide();
    } else tuneTo(ch, G.list, G.group);
  }
  function gridGroupMenu() {
    var items = [{ t: 'Все каналы', icon: G.group === 'all' ? 'check' : '', a: function () { gridGroup('all'); } }];
    S.menu.forEach(function (m) {
      if (m.id.indexOf('g:') === 0) items.push({ t: m.title, sub: String(m.list.length), icon: G.group === m.id ? 'check' : '', a: function () { gridGroup(m.id); } });
    });
    if (items.length > 9) items = items.slice(0, 9); // меню целиком помещается на экран
    var gpos = { x: 1160, y: 126 };
    if (deskMode()) {
      var gr = GRID_POOL && GRID_POOL.grpTab && GRID_POOL.grpTab.getBoundingClientRect ? GRID_POOL.grpTab.getBoundingClientRect() : null;
      gpos = gr && gr.width ? { x: Math.round(gr.left), y: Math.round(gr.bottom + 6), cursor: true }
        : { x: Math.min((window.innerWidth || 1280) - 260, 560), y: 58, cursor: true };
    }
    openPop('ctx', 'Группа', items, gpos, 0);
  }
  function gridGroup(id) {
    var keep = G.list[G.row];
    G.group = id; G.list = listOf(id) || S.channels;
    G.row = Math.max(0, G.list.indexOf(keep));
    G.head = -1;
  }
  function gridDay(k) {
    var now = Date.now(), days = gridDays(now), d = days[k], tod = G.ft - dayStart(G.ft);
    if (d === undefined) return;
    G.ft = d === dayStart(now) ? now : d + tod;
    G.t0 = half(G.ft) - 30 * MIN;
  }
  function keyGrid(code) {
    var n = G.list.length, tabs = gridDays(Date.now()).length;
    if (G.head >= 0) {
      if (code === KEY.LEFT) G.head = Math.max(0, G.head - 1);
      else if (code === KEY.RIGHT) G.head = Math.min(tabs, G.head + 1);
      else if (code === KEY.DOWN) G.head = -1;
      else if (code === KEY.ENTER) { if (G.head === tabs) { gridGroupMenu(); return; } gridDay(G.head); G.head = -1; }
      else return;
      renderGrid();
      return;
    }
    if (code === KEY.UP) { if (G.row > 0) G.row--; else { G.head = Math.max(0, gridDays(Date.now()).indexOf(dayStart(G.ft))); renderGrid(); return; } }
    else if (code === KEY.DOWN) { if (G.row < n - 1) G.row++; else return; }
    else if (code === KEY.CH_UP) G.row = Math.max(0, G.row - G.rows);
    else if (code === KEY.CH_DOWN) G.row = Math.min(n - 1, G.row + G.rows);
    else if (code === KEY.LEFT) gridMove(-1);
    else if (code === KEY.RIGHT) gridMove(1);
    else return;
    renderGridSoon();
  }

  // ---------- поиск (SPEC 3.5) ----------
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
    if (deskMode()) { deskSearch(text); return; }
    var back = inGuide() ? 'groups' : 'play';
    closeLayers();
    Q.back = back;
    Q.q = text || ''; Q.en = false; Q.kr = 0; Q.kc = 0; Q.i = 0;
    S.zone = 'search';
    show('guide', false);
    show('searchScr', true);
    runSearch();
    renderSearch();
  }
  function closeSearch() {
    show('searchScr', false);
    Q.q = ''; Q.items = []; // истории запросов нет
    if (Q.back === 'groups') { S.zone = 'play'; openGuide('groups'); S.gi = 0; renderGuide(); }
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
      return chRow(v, i, 'results', sel, { name: num ? esc(v.name) : hl(v.name, Q.re), no: num ? '<em>' + trim(Q.q) + '</em>' + String(v.number).substr(trim(Q.q).length) : '', nobar: true, star: deskMode() });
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
    if (deskMode()) { deskRenderSearch(); return; }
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
      else if (v.rec) { closeLayers(); play(v.ch, { s: v.s, e: v.e, t: v.t || 'Без названия' }); if (deskMode()) renderGuide(); }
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
  function openPage() { window.open('https://github.com/' + REPO + '/releases/latest', '_blank'); updateLater(); }
  /** Обновление, которое приложение не может поставить само: меняется сам пакет, а не только его содержимое. */
  function manualDialog() {
    if (PC) {
      openDialog({ title: 'Вышла версия ' + S.update, onBack: updateLater,
        text: 'Это обновление меняет саму программу, поэтому его нужно скачать: откройте страницу загрузки и запустите новый файл вместо старого. Каналы и настройки сохранятся.',
        buttons: [{ t: 'Открыть страницу загрузки', primary: true, a: openPage }, { t: 'Позже', a: updateLater }] });
    } else {
      openDialog({ title: 'Вышла версия ' + S.update, onBack: updateLater,
        text: 'Это обновление меняет сам пакет приложения, поэтому на телевизоре ' + PLATFORM_NAME + ' его нужно поставить с компьютера — так же, как в первый раз. Каналы и настройки сохранятся.',
        buttons: [{ t: 'Понятно', primary: true, a: updateLater }] });
    }
  }
  function updateFailed(reason) {
    U.xhr = null;
    var buttons = [{ t: 'Повторить', primary: true, a: startUpdate }];
    if (PC) buttons.push({ t: 'Открыть страницу загрузки', a: openPage });
    buttons.push({ t: 'Отмена', a: updateLater });
    openDialog({ title: 'Не удалось обновиться', onBack: updateLater, buttons: buttons,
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

  // ---------- настройки: разделы и панель (SPEC 5, 6) ----------
  // Панель раздела — список элементов: строки, поля, кнопки. У каждого номер ряда r: ▲▼ ходят по рядам, ◀▶ — внутри ряда.
  var ST = { cat: 0, view: 'playlists', i: 0, back: 'play', items: [], form: null, plug: -1, busy: null, pending: null, ret: null };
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

  function openSetup(view) {
    var back = inGuide() || S.zone === 'plm' || shown('guide') && !deskMode() ? 'guide' : 'play';
    if (!activePlaylist()) { openOnboarding(); return; }
    closeLayers();
    if (!deskMode()) show('guide', false);
    hideSplash(true);
    ST.back = back;
    ST.view = view || 'playlists'; ST.cat = catOf(ST.view); ST.i = 0; ST.form = null;
    S.zone = view ? 'pane' : 'setup';
    if (ST.view === 'playlists') markSeenLater('playlists');
    cls(document.body, 'setup', true);
    show('setup', true);
    renderSetup();
  }
  function closeSetup() {
    finalizeDelete();
    if (S.pluginsDirty) { reloadForPlugins(); return; }
    show('setup', false);
    cls(document.body, 'setup', false);
    S.zone = 'play';
    if (ST.back === 'guide' && !deskMode()) { openGuide('head'); S.hi = 2; S.headFrom = S.headFrom || 'groups'; renderGuide(); }
    else if (ST.back === 'guide' && deskMode()) { S.zone = 'groups'; S.gi = menuIndex('settings'); renderGuide(); }
    else { showInfo(); renderZone(); }
  }
  function reloadForPlugins() {
    // Плагины подключаются при запуске, поэтому после изменений перезапускаем приложение
    toast('Перезапускаю, чтобы применить плагины…', 'wait');
    setTimeout(function () { window.location.reload(); }, 600);
  }
  function setView(view, focus) {
    ST.view = view; ST.cat = catOf(view); ST.i = focus || 0;
    S.zone = 'pane';
    renderSetup();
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

  /** Собирает элементы панели для текущего вида. head — заголовок и пояснение. */
  function paneItems() {
    var v = ST.view, items = [], head = '', now = Date.now(), a = activePlaylist(), r = 0;
    function row(o) { o.type = 'row'; o.r = r++; items.push(o); }
    if (v === 'playlists') {
      head = '<div class="ph1">Плейлисты' + newTag('playlists') + '</div><div class="lead">Каналы берутся из активного плейлиста. Переключить его можно и в гиде — сверху слева.</div>';
      S.playlists.forEach(function (p) {
        var bad = p.lastError && !(p.id === S.activePl && S.channels.length);
        row({ icon: 'list', nm: p.name, ds: bad ? p.lastError.message + ' · ' + whenText(p.lastError.time, now) : midCut(p.url, 46), val: plStatus(p), chev: true,
          a: function () { openForm(p); }, hold: function () { playlistMenu(p); }, pl: p });
      });
      row({ icon: 'plus', nm: 'Добавить плейлист', ds: 'По ссылке от провайдера', a: function () { openForm(null); } });
      items.push({ type: 'html', html: '<div class="gt">Список каналов</div>' });
      row({ icon: 'refresh', nm: 'Обновить каналы', ds: refreshBusy ? 'Обновляем список…' : 'Активный плейлист' + (a && a.updated ? ' · обновлён ' + whenText(a.updated, now) : ''), spin: refreshBusy,
        a: function () { refresh(true); renderSetup(); } });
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
      head = '<div class="ph1">Плагины</div><div class="lead">Плагин меняет список каналов или адрес потока. Работают по порядку — сверху вниз. Плагин ставится по ссылке на его файл; каталога плагинов нет.</div>';
      S.plugins.forEach(function (p, i) {
        row({ order: i + 1, nm: plugName(p), ds: (p.version ? 'Версия ' + p.version + (p.description ? ' · ' : '') : '') + (p.description || (p.version ? '' : midCut(p.url, 46))), val: plugStatus(p), chev: true,
          a: function () { ST.plug = i; setView('plugin', 0); }, hold: function () { pluginMenu(i); }, del: function () { askDeletePlugin(i); } });
      });
      row({ icon: 'plus', nm: 'Добавить плагин', ds: 'По ссылке на файл .js', a: function () { ST.form = { url: '', err: '', busy: false }; setView('plugadd', 0); } });
      items.push({ type: 'html', html: '<div class="banner">' + svg('info') + '<span><b>На Samsung, LG и компьютерах изменения применятся, когда вы выйдете из раздела</b>' +
        '<small>Приложение перезапустит плагины — это займёт секунду.</small></span></div>' });
    } else if (v === 'plugin') {
      var p = S.plugins[ST.plug], n = S.plugins.length;
      if (!p) return { head: '', items: [] };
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
      var f = ST.form;
      head = '<div class="ph1">Добавить плагин</div>';
      items.push({ type: 'field', r: 0, id: 'f_purl', label: 'Ссылка на файл плагина', key: 'url', ph: 'https://…/plugin.js', err: f.err, help: 'Файл .js, который написан для IPTV (API версии 1)' });
      items.push({ type: 'html', html: '<div class="warnbox">' + svg('shield') + '<span><b>Ставьте плагины только из источников, которым доверяете</b>' +
        '<small>Плагин видит список каналов и адреса потоков и может их менять: например, отправить поток через чужой сервер. Ещё он может показывать уведомления и хранить свои данные на устройстве.</small></span></div>' });
      items.push({ type: 'btn', r: 1, t: f.busy ? 'Загружаю плагин…' : 'Установить', primary: true, spin: f.busy, a: function () { addPlugin(); } });
    } else if (v === 'plform') {
      var fm = ST.form, pl = fm.pl, dirty = formDirty();
      head = '<div class="ph1">' + esc(pl ? pl.name : 'Новый плейлист') + '</div>' + (pl ? '<div class="lead">' + (pl.count ? chCount(pl.count) + ' · ' : '') +
        (pl.updated ? 'обновлён ' + whenText(pl.updated, now) + ' · ' : '') + (pl.id === S.activePl ? 'активный' : 'не активный') + '</div>' : '');
      items.push({ type: 'field', r: 0, id: 'f_name', label: 'Название', key: 'name', max: 40, help: 'Пусто — имя сервера из ссылки' });
      items.push({ type: 'field', r: 1, id: 'f_url', label: 'Ссылка на плейлист', key: 'url', ph: 'http://… .m3u или .m3u8', err: fm.err,
        help: fm.err ? fm.err + (S.channels.length ? ' Работает прежний список: ' + chCount(S.channels.length) + '.' : '') : 'Новая ссылка заменит список только после проверки' });
      items.push({ type: 'field', r: 2, id: 'f_epg', label: 'Ссылка на телепрограмму', key: 'epgUrl', ph: 'Необязательно — если провайдер дал отдельную ссылку', help: 'Если пусто — берём ссылку из самого плейлиста (url-tvg)' });
      items.push({ type: 'btn', r: 3, t: fm.busy ? 'Проверяем ссылку…' : 'Проверить и сохранить', primary: true, spin: fm.busy, off: !dirty && !fm.busy, id: 'f_save', a: function () { checkAndSave(); } });
      if (pl) items.push({ type: 'btn', r: 3, t: 'Удалить плейлист', icon: 'trash', danger: true, off: pl.id === S.activePl, a: function () { askDeletePlaylist(pl); } });
      items.push({ type: 'html', html: '<div class="note" id="f_note">' + (pl && pl.id === S.activePl ? 'Сначала сделайте активным другой' : '') + '</div>' +
        '<div class="dirty" id="f_dirty"' + (dirty ? '' : ' style="display:none"') + '>Есть несохранённые изменения</div>' });
    }
    return { head: head, items: items };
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
      } else if (it.type === 'field') {
        var f = ST.form || {};
        html += '<div class="lbl">' + it.label + '</div><input id="' + it.id + '" class="field' + sel + (it.err ? ' err' : '') + '"' + at + ' type="text" autocomplete="off" spellcheck="false" placeholder="' + esc(it.ph || '') + '"' +
          (it.max ? ' maxlength="' + it.max + '"' : '') + (f.busy ? ' disabled' : '') + ' data-k="' + it.key + '" value="' + esc(f[it.key] || '') + '">' +
          '<div class="help' + (it.err ? ' err' : '') + '">' + (it.err ? svg('alert') : '') + esc(it.help || '') + '</div>';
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
    else if (v === 'plform') h = ST.form.err ? hint('ok', 'Клавиатура', 'ok') + hint('ud', 'Поля') + hint('back', 'Отменить изменения', 'back') : hint('ud', 'Поля') + hint('ok', 'Изменить / нажать', 'ok') + hint('back', 'Отменить', 'back');
    else if (v === 'plugadd') h = hint('ud', 'Поля') + hint('ok', 'Изменить / нажать', 'ok') + hint('back', 'Отменить', 'back');
    else if (v === 'plugin') h = hint('lr', 'Кнопки') + hint('ok', 'Нажать', 'ok') + hint('back', 'К списку', 'back');
    else if (v === 'plugins') h = hint('ok', 'Открыть', 'ok') + (cur && cur.hold ? hint('hold', 'Вкл/выкл · Удалить', 'ctx') : '') + hint('back', 'Закрыть', 'back');
    else if (v === 'playlists') h = hint('ok', 'Открыть', 'ok') + (cur && cur.hold ? hint('hold', 'Сделать активным · Обновить · Удалить', 'ctx') : '') + hint('l', 'Разделы', 'left') + hint('back', 'Назад', 'back');
    else h = hint('ud', 'Выбор') + hint('ok', 'Открыть / Переключить', 'ok') + hint('l', 'Разделы', 'left') + hint('back', 'Назад', 'back');
    $('setup').innerHTML = '<div class="top"><b>Настройки</b><span>' + headDate(Date.now()) + '</span></div>' +
      '<div class="cats" role="listbox">' + cats + '</div><div class="pane" id="pane">' + html + '</div><div class="hints">' + h + '</div>';
    // Панель длиннее экрана — подвигаем её так, чтобы элемент в фокусе был виден
    var pe = $('pane'), se = pe.querySelector('.sel');
    if (se && se.offsetTop + se.offsetHeight > pe.clientHeight) pe.scrollTop = se.offsetTop + se.offsetHeight - pe.clientHeight + 24;
  }

  function paneMove(code) {
    var items = ST.items, cur = items[ST.i], i;
    if (!cur) { if (code === KEY.LEFT) { S.zone = 'setup'; renderSetup(); } return; }
    if (code === KEY.UP || code === KEY.DOWN) {
      var dir = code === KEY.UP ? -1 : 1;
      for (i = ST.i + dir; i >= 0 && i < items.length; i += dir) if (items[i].r !== cur.r && !items[i].off) {
        // в ряду кнопок встаём на первую доступную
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
    if (it.type === 'field') { var el = $(it.id); if (el && !el.disabled) el.focus(); return; }
    if (it.a) it.a();
  }
  function keySetup(code, e) {
    var active = document.activeElement;
    if (active && active.tagName === 'INPUT' && has(active, 'field')) {
      // Идёт ввод: системная клавиатура телевизора или клавиатура компьютера
      if (code === KEY.ENTER || code === KEY.IME_DONE || code === KEY.DOWN) { active.blur(); paneMove(KEY.DOWN); if (e.preventDefault) e.preventDefault(); }
      else if (code === KEY.UP) { active.blur(); paneMove(KEY.UP); if (e.preventDefault) e.preventDefault(); }
      else if (code === KEY.IME_CANCEL) active.blur();
      return;
    }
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
    ST.cat = i; ST.view = CATS[i].id; ST.i = 0;
    if (ST.view === 'playlists') markSeenLater('playlists');
    renderSetup();
  }
  function backSetup() {
    var active = document.activeElement, v = ST.view;
    if (active && active.tagName === 'INPUT' && has(active, 'field')) { active.blur(); return; }
    if (S.zone === 'setup') { closeSetup(); return; }
    if (v === 'plform') {
      var f = ST.form;
      if (f.busy) { if (f.xhr) { try { f.xhr.abort(); } catch (e) { /* уже завершён */ } } f.busy = false; f.xhr = null; renderSetup(); return; } // проверка отменена, изменения остаются в форме
      if (formDirty()) toast('Изменения не сохранены');
      backToList('playlists', f.pl ? S.playlists.indexOf(f.pl) : S.playlists.length);
    } else if (v === 'plugadd') {
      if (ST.form.busy) { if (ST.form.xhr) { try { ST.form.xhr.abort(); } catch (e2) { /* уже завершён */ } } ST.form.busy = false; renderSetup(); return; }
      backToList('plugins', S.plugins.length);
    } else if (v === 'plugin') backToList('plugins', ST.plug);
    else if (v === 'plugins' && S.pluginsDirty) { finalizeDelete(); reloadForPlugins(); }
    else { finalizeDelete(); S.zone = 'setup'; renderSetup(); }
  }
  function backToList(view, focus) { ST.form = null; setView(view, Math.max(0, focus)); }

  // ---------- форма плейлиста: новая ссылка заменяет список только после проверки (SPEC 5.3) ----------
  function openForm(pl) {
    ST.form = { pl: pl, name: pl ? pl.name : '', url: pl ? pl.url : '', epgUrl: pl ? pl.epgUrl || '' : '', err: '', busy: false, xhr: null };
    setView('plform', 0);
  }
  function formDirty() {
    var f = ST.form, pl = f && f.pl;
    if (!f) return false;
    if (!pl) return !!(trim(f.name) || trim(f.url) || trim(f.epgUrl));
    return trim(f.name) !== pl.name || trim(f.url) !== pl.url || trim(f.epgUrl) !== (pl.epgUrl || '');
  }
  function formInput(el) {
    var f = ST.form, k = el.getAttribute('data-k');
    if (!f || !k) return;
    f[k] = el.value;
    if (ST.view !== 'plform') return;
    // Без полной перерисовки: поле в фокусе нельзя пересоздавать
    var d = formDirty();
    if ($('f_dirty')) $('f_dirty').style.display = d ? '' : 'none';
    if ($('f_save')) cls($('f_save'), 'off', !d);
    for (var i = 0; i < ST.items.length; i++) if (ST.items[i].id === 'f_save') ST.items[i].off = !d;
  }
  function formError(text) {
    var f = ST.form;
    f.busy = false; f.xhr = null; f.err = text;
    ST.i = 1; // фокус на поле ссылки
    renderSetup();
  }
  function checkAndSave() {
    var f = ST.form, pl = f.pl, url = trim(f.url), epgUrl = trim(f.epgUrl), name = trim(f.name).substr(0, 40) || hostOf(url) || 'Плейлист';
    if (f.busy) return;
    if (!/^https?:\/\//i.test(url)) { formError('Ссылка должна начинаться с http:// или https://'); return; }
    f.err = '';
    function done(text, parsed) {
      var isNew = !pl, active;
      if (isNew) { pl = { id: newPlaylistId(), name: name, url: url, epgUrl: epgUrl, updated: 0, count: 0, lastError: null }; S.playlists.push(pl); }
      active = pl.id === S.activePl || !S.activePl;
      var epgChanged = (pl.epgUrl || '') !== epgUrl;
      pl.name = name; pl.url = url; pl.epgUrl = epgUrl;
      if (text !== null && parsed) { pl.updated = Date.now(); pl.count = parsed.channels.length; pl.lastError = null; }
      if (!S.activePl) S.activePl = pl.id;
      savePlaylists();
      if (active) {
        syncActive();
        if (text !== null && parsed) { cancelRefresh(); abortEpg(); saveM3uCache(pl.id, text); S.epg = null; applyPlaylist(parsed, false); loadEpg(true); }
        else if (epgChanged) { abortEpg(); S.epg = null; loadEpg(true); }
      }
      toast('Плейлист «' + name + '» сохранён' + (pl.count ? ' · ' + chCount(pl.count) : ''), 'ok');
      backToList('playlists', S.playlists.indexOf(pl));
    }
    if (pl && pl.url === url) { done(null, null); return; } // ссылка не менялась — проверять нечего
    f.busy = true;
    renderSetup();
    f.xhr = fetchText(url, function (text) {
      if (ST.form !== f || !f.busy) return;
      parseM3UAsync(text, function (parsed) {
        if (ST.form !== f || !f.busy) return;
        if (!parsed.channels.length) { formError(linkError('', -3)); return; }
        f.busy = false;
        done(text, parsed);
      });
    }, function (reason, status) { if (ST.form === f && f.busy) formError(linkError(reason, status)); });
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
      { t: 'Изменить', icon: 'edit', a: function () { openForm(pl); } },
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
        else { pl.count = n; pl.updated = Date.now(); pl.lastError = null; toast('Список обновлён · ' + chCount(n), 'ok'); }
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
  /** Где открыть меню удержания: справа от строки в фокусе (на компьютере — у курсора). */
  function popAtFocus() {
    if (deskMode()) return { x: lastMouse.x, y: lastMouse.y, cursor: true };
    var el = document.querySelector('#pane .sel'), y = 300;
    if (el) y = Math.min(640, 150 + el.offsetTop - $('pane').scrollTop);
    return { x: 1240, y: y };
  }

  // ---------- плагины: установка, включение, удаление (SPEC 6) ----------
  function addPlugin() {
    var f = ST.form, url = rawUrl(f.url);
    if (f.busy) return;
    function fail(text) { f.busy = false; f.err = text; ST.i = 0; renderSetup(); }
    if (!/^https?:\/\//i.test(url)) { fail('Ссылка должна начинаться с http:// или https://'); return; }
    for (var i = 0; i < S.plugins.length; i++) if (S.plugins[i].url === url) { fail('Этот плагин уже добавлен'); return; }
    f.busy = true; f.err = '';
    renderSetup();
    f.xhr = fetchText(url, function (code) {
      if (ST.form !== f || !f.busy) return;
      var index = S.plugins.length, before = PL.list().length;
      var ok = runPlugin(code, index, true), after = PL.list().length;
      var meta = PL.list().filter(function (m) { return m.source === index; })[0];
      // Изоляция проверки: откатываем временную регистрацию из живого рантайма в любом исходе
      if (PL.rollbackSource) PL.rollbackSource(index);
      if (!ok || !meta || after === before) { fail('В этом файле нет плагина: не найден вызов IPTV.plugin({ id: … })'); return; }
      S.plugins.push({ url: url, enabled: true, code: code, id: meta.id, name: meta.name, version: meta.version, description: meta.description, author: meta.author,
        hasPlaylist: !!meta.hasPlaylist, hasStream: !!meta.hasStream, lastError: null });
      save('plugins', S.plugins);
      S.pluginsDirty = true;
      toast('Плагин «' + meta.name + '» добавлен. Применится, когда вы выйдете из раздела', 'ok');
      backToList('plugins', index);
    }, function (reason) { if (ST.form === f && f.busy) fail('Не удалось загрузить плагин: ' + reason); });
  }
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
    // Фокус — на следующем плагине, если его нет — на предыдущем, если список пуст — на «Добавить плагин»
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

  // ---------- первый запуск (SPEC 3.11, O1/O2) ----------
  var OB = { i: 0, url: '', err: '', busy: false, xhr: null };
  function openOnboarding() {
    closeLayers();
    if (!deskMode()) show('guide', false);
    show('setup', false);
    hideSplash(true);
    S.zone = 'onb';
    OB.i = 0; OB.err = ''; OB.busy = false;
    show('onb', true);
    renderOnb();
  }
  function renderOnb() {
    var html;
    if (OB.busy) {
      html = '<div class="load"><span class="spin big"></span><div class="h">Загружаем каналы</div><div class="x">' + esc(hostOf(OB.url)) + ' · обычно это занимает несколько секунд</div>' +
        '<div class="x">Первый канал включится сам. Телепрограмма догрузится потом.</div></div>';
    } else {
      html = '<div class="wrap"><div class="h">Добро пожаловать</div><div class="x">Вставьте ссылку на плейлист от вашего провайдера — и можно смотреть.</div>' +
        '<div class="lbl">Ссылка на плейлист</div><input id="f_onb" class="field' + (OB.i === 0 ? ' sel' : '') + (OB.err ? ' err' : '') + '" data-z="onb" data-i="0" type="text" autocomplete="off" spellcheck="false" placeholder="http://… .m3u или .m3u8" value="' + esc(OB.url) + '">' +
        '<div class="help' + (OB.err ? ' err' : '') + '">' + (OB.err ? svg('alert') + esc(OB.err) : 'Ссылка должна начинаться с http:// или https://') + '</div>' +
        '<div class="btns"><span class="btn primary' + (OB.i === 1 ? ' sel' : '') + '" data-z="onb" data-i="1">Открыть</span></div>' +
        '<div class="x small">' + (PC ? 'Ссылку можно вставить из буфера обмена: Ctrl+V.' : 'Нажмите OK на поле — откроется клавиатура телевизора.') + '</div></div>';
    }
    $('onb').innerHTML = html;
    if (!OB.busy && PC && OB.i === 0 && $('f_onb')) $('f_onb').focus();
  }
  function onbFailed(text) { OB.busy = false; OB.err = text; OB.i = 0; renderOnb(); }
  function closeOnboarding() { show('onb', false); S.zone = 'play'; }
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
        var pl = { id: newPlaylistId(), name: hostOf(url) || 'Мой плейлист', url: url, epgUrl: '', updated: Date.now(), count: parsed.channels.length, lastError: null };
        S.playlists.push(pl); S.activePl = pl.id;
        savePlaylists(); syncActive();
        saveM3uCache(pl.id, text);
        OB.busy = false;
        closeOnboarding();
        applyPlaylist(parsed, true);
        loadEpg(true);
        if (deskMode()) renderGuide();
      });
    }, function (reason, status) { if (OB.busy) onbFailed(linkError(reason, status)); });
  }
  function keyOnb(code, e) {
    var active = document.activeElement, typing = active && active.id === 'f_onb';
    if (OB.busy) return;
    if (typing) {
      if (code === KEY.ENTER || code === KEY.IME_DONE) { active.blur(); if (e.preventDefault) e.preventDefault(); onbOpen(); }
      else if (code === KEY.DOWN) { active.blur(); OB.i = 1; renderOnb(); }
      else if (code === KEY.IME_CANCEL) active.blur();
      return;
    }
    if (code === KEY.UP) { OB.i = 0; renderOnb(); }
    else if (code === KEY.DOWN) { OB.i = 1; renderOnb(); }
    else if (code === KEY.ENTER) { if (OB.i === 0) { if ($('f_onb')) $('f_onb').focus(); } else onbOpen(); }
  }

  // ---------- заставка ----------
  var splashGone = false, bornAt = Date.now();
  function hideSplash(now) {
    if (splashGone) return;
    var wait = 1500 - (Date.now() - bornAt);
    if (!now && wait > 0) { setTimeout(hideSplash, wait); return; }
    splashGone = true;
    cls($('splash'), now ? 'gone' : 'off', true);
    setTimeout(function () { cls($('splash'), 'gone', true); }, 400);
    showInfo();
    bootReport();
    if (S.update && S.zone === 'play') updateDialog();
  }

  // ---------- пульт и клавиатура ----------
  var enterTimer = null, holdZone = '', lastBack = 0, swallowEnter = false;
  var STUB = { preventDefault: function () {}, repeat: false };
  var HOLD = { channels: 1, results: 1, grid: 1, pane: 1, play: 1 };

  function exitApp() {
    stopPlayer();
    try {
      if (TIZEN) window.tizen.application.getCurrentApplication().exit();
      else if (!PC) window.close();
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
    if (deskMode()) { deskBar(); renderGuide(); }
    else openGuide();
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
    if (z === 'grid') { if (G.head >= 0) { G.head = -1; renderGrid(); } else closeGrid(); return; }
    if (z === 'results') { S.zone = 'search'; renderSearch(); return; }
    if (z === 'search') { closeSearch(); return; }
    if (z === 'setup' || z === 'pane') { backSetup(); return; }
    if (z === 'onb') {
      var a = document.activeElement;
      if (a && a.id === 'f_onb' && !PC) { a.blur(); return; }
      if (OB.busy) { if (OB.xhr) { try { OB.xhr.abort(); } catch (e) { /* уже завершён */ } } OB.busy = false; renderOnb(); return; }
      exitApp(); return;
    }
    if (z === 'date') { S.zone = 'epg'; renderGuide(); return; }
    if (z === 'head') { leaveHead(); return; }
    if (deskMode()) { deskBack(); return; }
    if (inGuide()) { closeGuide(); showInfo(); return; }
    if (S.arch) { goLive(); return; }
    if (isFull()) { toggleFull(); return; }
    if (shown('osd') && !P.state && Date.now() - lastBack >= 2000) { hideInfo(); lastBack = 0; return; }
    if (PC) return; // окно клавишей Esc не закрываем
    if (Date.now() - lastBack < 2000) { exitApp(); return; }
    lastBack = Date.now();
    toast('Нажмите «Назад» ещё раз, чтобы выйти');
  }

  function digitOf(code, e) {
    if (e && (e.shiftKey || e.ctrlKey || e.altKey || e.metaKey)) return -1;
    return code >= 48 && code <= 57 ? code - 48 : code >= 96 && code <= 105 ? code - 96 : -1;
  }
  /** Буква с клавиатуры компьютера — сразу начинаем поиск. У пультов таких кнопок нет. */
  function letterOf(e) {
    var k = e && e.key;
    return k && k.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey && /[a-zа-яё]/i.test(k) ? k : '';
  }

  /** Канал под фокусом в текущем слое (для зелёной, жёлтой и меню действий). */
  function focusedChannel() {
    var z = S.zone;
    if (z === 'channels') return S.list[S.ci];
    if (z === 'epg' || z === 'date') return S.epgCh;
    if (z === 'grid') return G.list[G.row];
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
    else if (z === 'grid') gridChoose();
    else if (z === 'pane') paneOk();
    else if (z === 'play') playOk();
  }
  /** Удержание OK (650 мс): меню действий. */
  /** Удержание OK: канал сразу в избранное или из него (меню действий — правой кнопкой мыши и клавишей «Меню»). */
  function holdOk(z) {
    var ch = focusedChannel();
    if (z === 'pane') { var it = ST.items[ST.i]; if (it && it.hold) it.hold(); else paneOk(); return; }
    if (!ch) return;
    toggleFav(ch);
  }
  /** Меню действий с каналом: «Смотреть», избранное, программа, сетка. */
  function channelMenu(z) {
    var ch = focusedChannel();
    if (z === 'pane') { holdOk(z); return; }
    if (!ch) return;
    if (z === 'play') { openGuide(); openChannelMenu(S.cur, null, 'guide'); }
    else if (z === 'channels') openChannelMenu(ch, deskMode() ? { x: lastMouse.x, y: lastMouse.y, cursor: true } : null, 'guide');
    else if (z === 'results') openChannelMenu(ch, deskMode() ? { x: lastMouse.x, y: lastMouse.y, cursor: true } : { x: 1180, y: 330 }, 'results');
    else if (z === 'grid') openChannelMenu(ch, deskMode() ? { x: lastMouse.x, y: lastMouse.y, cursor: true } : { x: 500, y: 330 }, 'grid');
  }

  /** Кнопки, которые работают одинаково и в эфире, и в гиде: цветные, «Гид», «Список каналов». */
  function shortcut(code) {
    var ch = focusedChannel();
    if (code === KEY.RED) openSearch();
    else if (code === KEY.GREEN) { if (ch) toggleFav(ch); }
    else if (code === KEY.YELLOW || code === KEY.GUIDE) { if (ch) showProgramme(ch); }
    else if (code === KEY.BLUE) openSetup();
    else if (code === KEY.CH_LIST) { if (inGuide() && !deskMode()) { closeGuide(); showInfo(); } else openGuide(); }
    else if (code === KEY.MUTE) toggleMute();
    else if (code === KEY.VOL_UP) setVolume(S.vol + 5);
    else if (code === KEY.VOL_DOWN) setVolume(S.vol - 5);
    else if (code === KEY.AUDIO) { if (S.cur) openAudioMenu(); }
    else if (code === KEY.SUBTITLE) { if (S.cur) openSubtitleMenu(); }
    else if (code === KEY.ASPECT) cycleAspect();
    else if (code === KEY.TOOLS || (!PC && code === KEY.MENU && (S.zone === 'play' || S.zone === 'ctl'))) { if (S.cur) openStreamOptions(); }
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

    var digit = digitOf(code, e), letter = letterOf(e);
    if (digit >= 0) { typeDigit(digit); return; }
    if (PC && code === 77 && !e.ctrlKey && !e.altKey && !e.metaKey && e.key && /^m$/i.test(e.key)) { toggleMute(); return; }
    if (PC && code === 70 && !e.ctrlKey && !e.altKey && !e.metaKey && e.key && /^f$/i.test(e.key)) { if (e.preventDefault) e.preventDefault(); toggleFull(); return; }
    if (shortcut(code)) return;
    if (code === KEY.SPACE && deskMode()) { togglePause(); return; }
    if (letter && PC && S.channels.length) { if (e.preventDefault) e.preventDefault(); openSearch(letter); return; }
    if (PC && (code === KEY.MENU || code === KEY.F10 && e.shiftKey)) { if (HOLD[z]) channelMenu(z); return; }
    if (inGuide()) {
      if (code === KEY.ENTER && z === 'channels') { armHold(e); return; }
      keyGuide(code);
      return;
    }
    if (z === 'grid') { if (code === KEY.ENTER && G.head < 0) armHold(e); else keyGrid(code); return; }
    if (z === 'ctl' && keyCtl(code)) return;
    // Плеер
    if (P.state === 'error' && !S.arch) {
      if (code === KEY.RIGHT) { P.stateBtn = 1; updateStateSel(); return; }
      if (code === KEY.LEFT && P.stateBtn === 1) { P.stateBtn = 0; updateStateSel(); return; }
    }
    if (deskMode() && code === KEY.ENTER) { if (stateAction()) return; togglePause(); deskShowBar(); return; }
    if (code === KEY.ENTER) armHold(e);
    else if (code === KEY.LEFT) { if (S.arch) { if (deskMode()) seek(-30); else archKey(-1); } else if (deskMode()) deskFocus('channels'); else openGuide(); }
    else if (code === KEY.RIGHT) { if (S.arch) { if (deskMode()) seek(30); else archKey(1); } else if (S.cur) showProgramme(S.cur); }
    else if (code === KEY.UP || code === KEY.CH_UP) zap(1);
    else if (code === KEY.DOWN || code === KEY.CH_DOWN) zap(-1);
    else if (code === KEY.INFO) { if (shown('osd')) hideInfo(); else showInfo(); }
    else if (code === KEY.PRE_CH || code === KEY.BKSP) playPrev();
    else if (code === KEY.STOP) stopToGuide();
    else if (code === KEY.PLAY || code === KEY.PAUSE || code === KEY.PLAY_PAUSE || code === KEY.SPACE) { togglePause(); if (S.arch && !deskMode()) openCtl('bar'); }
    else if (code === KEY.REW) { if (S.arch) { if (deskMode()) seek(-30); else archKey(-1); } }
    else if (code === KEY.FF) { if (S.arch) { if (deskMode()) seek(30); else archKey(1); } }
  }
  /** Удержание OK: существующий механизм — таймер на нажатии, короткое действие на отпускании. */
  function armHold(e) {
    if (enterTimer || e.repeat) return;
    holdZone = S.zone === 'ctl' ? 'play' : S.zone;
    if (e === STUB) { shortOk(holdZone); return; }
    enterTimer = setTimeout(function () { enterTimer = -1; if (S.zone === holdZone || holdZone === 'play' && S.zone === 'ctl') holdOk(holdZone); }, 650);
  }

  document.addEventListener('keydown', function (e) {
    var code = e.keyCode, a = document.activeElement, typing = isEditableTarget(a) || isEditableTarget(e.target);
    if (code === KEY.EXIT) { e.preventDefault(); exitApp(); return; }
    if (code === KEY.BACK_LG) code = KEY.BACK;
    if (code === KEY.PAGE_UP) code = KEY.CH_UP;
    if (code === KEY.PAGE_DOWN) code = KEY.CH_DOWN;
    if (code >= KEY.LEFT && code <= KEY.DOWN) { cls(document.body, 'mouse', false); cls(document.body, 'keys', true); }
    if (code === KEY.BACK || code === KEY.ESC) { e.preventDefault(); if (typing && a && a.id === 'q') deskQKey(code, e); else onBack(); return; }
    if (!splashGone && S.zone !== 'onb') return;
    if (typing) {
      if (S.zone === 'pane' || S.zone === 'setup') keySetup(code, e);
      else if (S.zone === 'onb') keyOnb(code, e);
      else if (a && a.id === 'q') deskQKey(code, e);
      return;
    }
    if (PC && code === KEY.F11) { e.preventDefault(); toggleFull(); return; }
    if (code === KEY.ENTER && swallowEnter) return;
    if (code === KEY.TAB) { e.preventDefault(); if (S.zone === 'dialog') keyDialog(code); else if (deskMode()) deskTab(e.shiftKey ? -1 : 1); return; }
    if (code >= KEY.LEFT && code <= KEY.DOWN || code === KEY.SPACE || code === KEY.BKSP) e.preventDefault();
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

  document.addEventListener('input', function (e) {
    var el = e.target;
    if (!el || el.tagName !== 'INPUT') return;
    if (el.id === 'f_onb') OB.url = el.value;
    else if (el.id === 'q') deskQInput();
    else formInput(el);
  });
  document.addEventListener('focusin', function (e) {
    var el = e.target, i = el && el.getAttribute ? el.getAttribute('data-i') : null;
    if (!el || el.tagName !== 'INPUT' || i === null) return;
    if (S.zone === 'pane' || S.zone === 'setup') { if (S.zone !== 'pane' || ST.i !== +i) { S.zone = 'pane'; ST.i = +i; cls(el, 'sel', true); } }
    else if (S.zone === 'onb') OB.i = 0;
  });

  // ---------- мышь, указка пульта и сенсорный экран ----------
  var lastMouse = { x: 960, y: 540 }, SC = { s: 1, x: 0, y: 0 }, overCtl = false;
  function stageW() { return deskMode() ? window.innerWidth : 1920; }
  function stageH() { return deskMode() ? window.innerHeight : 1080; }
  function closest(el, attr) {
    while (el && el !== document) { if (el.getAttribute && el.getAttribute(attr) !== null) return el; el = el.parentNode; }
    return null;
  }
  function inside(el, id) {
    while (el && el !== document) { if (el.id === id) return true; el = el.parentNode; }
    return false;
  }
  function insideClass(el, name) {
    while (el && el !== document) { if (el.className && has(el, name)) return true; el = el.parentNode; }
    return false;
  }
  /** Какой слой сейчас верхний: указка и мышь работают только с ним. */
  function topLayer(z) {
    var cur = S.zone;
    if (N.on) return z === 'num';
    if (cur === 'dialog') return z === 'dialog';
    if (cur === 'ctx' || cur === 'plm') return z === cur;
    if (cur === 'onb') return z === 'onb';
    if (cur === 'setup' || cur === 'pane') return z === 'setup' || z === 'pane';
    if (cur === 'search' || cur === 'results') return z === 'search' || z === 'results';
    if (cur === 'grid') return z === 'grid' || z === 'gridh';
    return z === 'groups' || z === 'channels' || z === 'epg' || z === 'date' || z === 'head' || z === 'ctl';
  }
  /** Ставит фокус на элемент под указкой. Возвращает true, если фокус изменился. */
  function setFocus(z, i, v) {
    var changed = true;
    if (z === 'groups') {
      changed = S.zone !== z || S.gi !== i; S.zone = z; S.gi = i;
      var m = S.menu[i];
      if (changed && m && !m.action) { S.menuId = m.id; S.list = m.list; S.ci = Math.max(0, S.list.indexOf(S.cur)); }
    }
    else if (z === 'channels') { changed = S.zone !== z || S.ci !== i; S.zone = z; S.ci = i; }
    else if (z === 'epg') { changed = S.zone !== z || S.pi !== i; S.zone = z; S.pi = i; }
    else if (z === 'date') { changed = S.zone !== z; S.zone = z; }
    else if (z === 'head') { changed = S.zone !== z || S.hi !== i; S.zone = z; S.hi = i; }
    else if (z === 'ctx' || z === 'plm') { changed = M.i !== i; if (!M.items[i] || M.items[i].off) return false; M.i = i; }
    else if (z === 'ctl') { changed = S.zone !== z || P.bi !== i; if (P.btns[i] && P.btns[i].off) return false; if (S.zone === 'play') S.zone = 'ctl'; P.bi = i; }
    else if (z === 'grid') {
      var ch = G.list[i], e = ch ? epgFor(ch) : null, k = parseInt(v, 10), ft = e && k >= 0 && e.s[k] !== undefined ? Math.max(e.s[k], G.t0) + MIN : G.ft;
      changed = G.row !== i || G.ft !== ft || G.head >= 0; G.row = i; G.ft = ft; G.head = -1;
    }
    else if (z === 'gridh') { changed = G.head !== i; G.head = i; }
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
    else if (z === 'onb') { if (document.activeElement && document.activeElement.id === 'f_onb') return; renderOnb(); }
    else if (z === 'pane') { if (document.activeElement && document.activeElement.tagName === 'INPUT') return; renderSetup(); }
    else renderZone();
  }
  /** Щелчок или OK указки по элементу слоя. */
  function activate(z, i, v, target) {
    if (z === 'groups') keyGroups(KEY.ENTER);
    else if (z === 'channels') chooseChannel();
    else if (z === 'epg') chooseProgramme();
    else if (z === 'head') headPress(i);
    else if (z === 'ctx' || z === 'plm') popChoose();
    else if (z === 'ctl') ctlPress(i);
    else if (z === 'grid') { if (v === 'ch') tuneTo(G.list[i], G.list, G.group); else gridChoose(); }
    else if (z === 'gridh') keyGrid(KEY.ENTER);
    else if (z === 'search') kbPress();
    else if (z === 'results') resultChoose();
    else if (z === 'setup') { if (ST.cat !== i || S.zone !== 'setup') { S.zone = 'setup'; pickCat(i); if (S.zone === 'setup') renderSetup(); } }
    else if (z === 'pane') { if (target && target.tagName === 'INPUT') return; paneOk(); }
    else if (z === 'dialog') { var b = D.buttons[i]; if (b && !D.busy) b.a(); }
    else if (z === 'num') numCommit();
    else if (z === 'onb') { if (i === 1) onbOpen(); }
  }

  var nativeFull = false;
  function isFull() { var d = document; return !!(d.fullscreenElement || d.webkitFullscreenElement || nativeFull); }
  /** В полном экране компьютера справа сверху — подсказки клавиш. */
  function fullHints() { return hint('back', 'Выйти из полного экрана', 'back') + hint('ud', 'Каналы') + hint('Space', 'Пауза') + (VOL.mute ? hint('M', 'Без звука') : ''); }
  function toggleFull() {
    var d = document, el = d.documentElement;
    try {
      if (isFull()) {
        if (d.fullscreenElement || d.webkitFullscreenElement) (d.exitFullscreen || d.webkitExitFullscreen).call(d);
        else if (window.__iptvDesktop && window.__iptvDesktop.exitFullscreen) window.__iptvDesktop.exitFullscreen();
      } else {
        (el.requestFullscreen || el.webkitRequestFullscreen).call(el);
      }
    } catch (e) { /* без полноэкранного режима */ }
  }
  window.__iptvToggleFull = toggleFull;
  window.__iptvSyncFull = function (on) {
    var prev = nativeFull;
    nativeFull = !!on;
    if (prev !== nativeFull) onFullChange();
  };

  /** Действие подсказки или кнопки: то же, что соответствующая кнопка пульта. */
  function act(name, el) {
    var z = S.zone;
    if (name === 'back') onBack();
    else if (name === 'ok') { if (N.on) numCommit(); else if (T.action) toastAct(); else if (z === 'ctl') ctlPress(P.bi); else if (HOLD[z]) shortOk(z); else handleKey(KEY.ENTER, STUB); }
    else if (name === 'ctx') { if (HOLD[z]) holdOk(z); }
    else if (name === 'left') handleKey(KEY.LEFT, STUB);
    else if (name === 'right') handleKey(KEY.RIGHT, STUB);
    else if (name === 'down') handleKey(KEY.DOWN, STUB);
    else if (name === 'toast') toastAct();
    else if (name === 'retry') retryPlay();
    else if (name === 'guide') openGuide();
    else if (name === 'stream') { if (S.cur) openStreamOptions(); }
    else if (name === 'refresh') refresh(true);
    else if (name === 'editlink') { openSetup('playlists'); var a = activePlaylist(); if (a) openForm(a); }
    else if (name === 'fav') { var row = closest(el, 'data-i'), list = row && row.getAttribute('data-z') === 'results' ? null : S.list; var c = list ? list[+row.getAttribute('data-i')] : focusedChannel(); if (c) toggleFav(c); }
    else if (name === 'day') { loadProg(S.epgCh, S.days[+el.getAttribute('data-v')]); renderGuide(); }
    else if (name === 'seek') { var r = el.getBoundingClientRect(), x = lastClick.x; seekTo((x - r.left) / Math.max(1, r.width) * archLength()); armCtl(); }
    else deskAct(name, el);
  }

  var DRAG = { kind: '', el: null, moved: false, seekSec: null, suppressClick: false };
  function dragPct(el, clientX) {
    var r = el.getBoundingClientRect();
    return Math.max(0, Math.min(1, (clientX - r.left) / Math.max(1, r.width)));
  }
  function applyDrag(clientX) {
    if (!DRAG.kind || !DRAG.el) return;
    var pct = dragPct(DRAG.el, clientX);
    if (DRAG.kind === 'vol') {
      setVolume(pct * 100);
      if (deskMode()) { deskBar(); deskShowBar(); }
    } else if (DRAG.kind === 'seek' && S.arch) {
      var len = Math.max(1, archLength());
      DRAG.seekSec = pct * len;
      if (deskMode() && DESK_BAR && DESK_BAR.mode === 'arch') {
        DESK_BAR.pFill.style.width = (pct * 100) + '%';
        DESK_BAR.pLeft.textContent = duration(DRAG.seekSec);
        DESK_BAR.pRight.textContent = '−' + duration(Math.max(0, len - DRAG.seekSec));
        deskShowBar();
      } else if (shown('ctl')) {
        P.scrub = DRAG.seekSec;
        renderCtl();
        armCtl();
      }
    }
  }
  function endDrag() {
    if (!DRAG.kind) return;
    var kind = DRAG.kind, sec = DRAG.seekSec, moved = DRAG.moved;
    DRAG.kind = ''; DRAG.el = null; DRAG.moved = false; DRAG.seekSec = null;
    if (kind === 'seek' && sec !== null && S.arch) {
      P.scrub = null;
      seekTo(sec);
      if (deskMode()) deskBar();
      else if (shown('ctl')) { renderCtl(); armCtl(); }
    }
    if (moved) {
      DRAG.suppressClick = true;
      setTimeout(function () { DRAG.suppressClick = false; }, 0);
    }
  }
  document.addEventListener('mousedown', function (e) {
    if (e.button !== 0 || !splashGone) return;
    var a = closest(e.target, 'data-a'), name = a ? a.getAttribute('data-a') : '';
    if (name === 'd-vol' && VOL.level) {
      if (e.preventDefault) e.preventDefault();
      DRAG.kind = 'vol'; DRAG.el = a; DRAG.moved = false; DRAG.seekSec = null;
      applyDrag(e.clientX);
    } else if (name === 'seek' && S.arch) {
      if (e.preventDefault) e.preventDefault();
      DRAG.kind = 'seek'; DRAG.el = a; DRAG.moved = false; DRAG.seekSec = null;
      applyDrag(e.clientX);
    }
  });
  window.addEventListener('mousemove', function (e) {
    if (DRAG.kind) { DRAG.moved = true; applyDrag(e.clientX); }
  });
  window.addEventListener('mouseup', endDrag);
  window.addEventListener('blur', endDrag);

  var mouseTimer = null, lastXY = '', lastClick = { x: 0, y: 0 };
  function pointerIdle() {
    if (overCtl || DRAG.kind) { mouseTimer = setTimeout(pointerIdle, 1500); return; }
    cls(document.body, 'idle', true);
    if (S.zone === 'play' || S.zone === 'ctl') cls(document.body, 'mouse', false);
  }
  document.addEventListener('mousemove', function (e) {
    if (DRAG.kind) return;
    var xy = e.screenX + ':' + e.screenY;
    if (xy === lastXY) return; // некоторые телевизоры шлют событие и без движения
    lastXY = xy;
    lastMouse.x = (e.clientX - SC.x) / SC.s; lastMouse.y = (e.clientY - SC.y) / SC.s;
    cls(document.body, 'mouse', true); cls(document.body, 'keys', false); cls(document.body, 'idle', false);
    clearTimeout(mouseTimer);
    mouseTimer = setTimeout(pointerIdle, 4000);
    overCtl = inside(e.target, 'ctl');
    if (!splashGone) return;
    if (deskMode()) { deskMove(e); return; }
    // Указка (Magic Remote) и мышь в режиме ТВ: фокус следует за указкой
    var el = closest(e.target, 'data-z');
    if (el) {
      var z = el.getAttribute('data-z'), i = +el.getAttribute('data-i');
      if (topLayer(z) && setFocus(z, i, el.getAttribute('data-v'))) renderFocus(z);
    } else if (S.zone === 'play' && PC) {
      if (S.arch) { openCtl(); P.bi = -1; renderCtl(); }
      else if (!shown('osd')) showInfo();
      else { clearTimeout(P.infoTimer); P.infoTimer = setTimeout(hideInfo, 5000); }
    }
    if (S.zone === 'ctl') armCtl();
  });
  document.addEventListener('click', function (e) {
    if (DRAG.suppressClick) { DRAG.suppressClick = false; return; }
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
    if (deskMode()) { deskClick(e); return; }
    if (S.zone === 'ctl') closeCtl();
    else if (S.zone === 'play') {
      if (PC) { if (S.arch) openCtl('bar'); else if (shown('osd')) hideInfo(); else showInfo(); }
      else playOk();
    }
  });
  document.addEventListener('contextmenu', function (e) {
    e.preventDefault();
    if (!splashGone) return;
    var el = closest(e.target, 'data-z'), z = el ? el.getAttribute('data-z') : '', i = el ? +el.getAttribute('data-i') : -1, pos = { x: lastMouse.x, y: lastMouse.y, cursor: true };
    if (S.zone === 'ctx' || S.zone === 'plm') closePop();
    if (z && !topLayer(z)) return;
    if (z === 'channels') { S.ci = i; S.zone = z; renderGuide(); openChannelMenu(S.list[i], pos, 'guide'); }
    else if (z === 'grid') { setFocus(z, i, el.getAttribute('data-v')); renderGrid(); openChannelMenu(G.list[i], pos, 'grid'); }
    else if (z === 'results') { Q.i = i; S.zone = z; var c = focusedChannel(); if (c) openChannelMenu(c, pos, 'results'); }
    else if (z === 'pane') { ST.i = i; S.zone = z; renderSetup(); var it = ST.items[i]; if (it && it.hold) { lastMouse.x = pos.x; it.hold(); } }
    else if (!z && (S.zone === 'play' || S.zone === 'ctl') && S.cur && (e.target === video || e.target.id === 'shadeB' || e.target.id === 'state' || e.target.id === 'dplayer' || e.target.id === 'dctl' || e.target === document.body)) openChannelMenu(S.cur, pos, 'play');
  });
  document.addEventListener('dblclick', function (e) {
    if (!PC || !splashGone) return;
    var z = S.zone;
    if (z === 'dialog' || z === 'ctx' || z === 'plm' || z === 'onb' || z === 'setup' || z === 'pane' || z === 'grid' || z === 'search' || z === 'results') return;
    if (closest(e.target, 'data-a') || closest(e.target, 'data-z') || inside(e.target, 'pop')) return;
    var cur = e.target;
    while (cur && cur !== document) {
      var cn = cur.className;
      if (typeof cn === 'string' && /(^|\s)(dpanel|btns|box|cb|db|dbt|sb|vs|tr)(\s|$)/.test(cn)) return;
      cur = cur.parentNode;
    }
    var t = e.target;
    if (t === video || t.id === 'shadeB' || t.id === 'shadeT' || t.id === 'dplayer' || t.id === 'dctl' || t.id === 'stage' || (deskMode() && inPlayer(e.clientX, e.clientY))) {
      toggleFull();
    }
  });
  document.addEventListener('wheel', function (e) {
    var d = e.deltaY > 0 ? 1 : -1, t = e.target;
    if (inside(t, 'pop')) return;
    if (inside(t, 'gchs')) {
      if (deskMode()) return; // в оконном режиме нативный плавный скролл со скроллбаром
      if (S.zone === 'channels') keyChannels(d > 0 ? KEY.DOWN : KEY.UP);
    }
    else if (inside(t, 'gmenu')) { tops.g = (tops.g || 0) + d; renderGuide(); }
    else if (inside(t, 'gdet')) { tops.p = (tops.p || 0) + d * 2; renderGuide(); }
    else if (inside(t, 'grid') && S.zone === 'grid') {
      if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) { G.t0 += d * 30 * MIN; G.ft += d * 30 * MIN; }
      else tops.gr = (tops.gr || 0) + d;
      renderGrid();
    }
    else if (inside(t, 'pane')) { if (!deskMode()) $('pane').scrollTop += d * 80; }
    else if (inside(t, 'searchScr')) { var sr = document.querySelector('#searchScr .sr'); if (sr) sr.scrollTop += d * 104; }
    else if (VOL.level && !inside(t, 'setup') && !inside(t, 'dialog') && !inside(t, 'onb') && !inside(t, 'grid') &&
      ((deskMode() && inPlayer(e.clientX, e.clientY)) || (PC && !deskMode() && (S.zone === 'play' || S.zone === 'ctl')))) {
      if (e.preventDefault) e.preventDefault();
      setVolume((S.muted ? 0 : S.vol) + (e.deltaY < 0 ? 5 : -5));
      if (deskMode()) deskBar();
    }
  });

  // ---------- режим окна: компьютер (SPEC 7.6) ----------
  // Окно не масштабируется как холст телевизора: шапка, разделы, список каналов, плеер с программой,
  // настройки, сетка и диалоги работают в нативных CSS px окна. В полном экране — ТВ-вид (fit()).
  var DK = { bar: 0, barTimer: null, side: false, wcls: '' };
  function deskMode() { return PC && !isFull(); }

  function deskWidthClass(w) { return w >= 1680 ? 'w1680' : w >= 1360 ? 'w1360' : w >= 1024 ? 'w1024' : 'w640'; }

  /** Раскладка окна: классы ширины, видео в прямоугольнике плеера, модалки в нативных CSS px без transform: scale. */
  function deskLayout() {
    var b = document.body, w = window.innerWidth || 1280, h = window.innerHeight || 720, wc = deskWidthClass(w);
    cls(b, 'desk', true);
    if (DK.wcls !== wc) { if (DK.wcls) cls(b, DK.wcls, false); cls(b, wc, true); DK.wcls = wc; }
    show('guide', true);
    // Читаем геометрию правой колонки один раз ДО записи стилей (без forced reflow)
    var gr = $('gright').getBoundingClientRect();
    var dpW = gr.width || w, dpL = gr.left, dpT = gr.top;
    // Плеер 16:9, но не выше 62 % окна: под ним должна поместиться программа
    var dpH = Math.max(120, Math.round(Math.min(dpW * 9 / 16, (h - 48) * 0.62)));
    $('dplayer').style.height = dpH + 'px';
    // Слой плеера — ТВ-холст 1920×1080, вписанный в прямоугольник плеера
    var s = Math.min(dpW / 1920, dpH / 1080), st = $('stage');
    st.style.left = Math.round(dpL + (dpW - 1920 * s) / 2) + 'px';
    st.style.top = Math.round(dpT + (dpH - 1080 * s) / 2) + 'px';
    st.style.webkitTransform = st.style.transform = 'scale(' + s + ')';
    var bar = $('dctl');
    bar.style.left = Math.round(dpL) + 'px'; bar.style.top = Math.round(dpT) + 'px';
    bar.style.width = Math.round(dpW) + 'px'; bar.style.height = Math.round(dpH) + 'px';
    // Настройки, сетка, диалоги и первый запуск — в нативных CSS px окна (без размытия scale)
    ['grid', 'setup', 'onb', 'dialog'].forEach(function (id) {
      var el = $(id);
      el.style.webkitTransform = el.style.transform = '';
      el.style.left = '0'; el.style.top = '0';
    });
    var k = Math.min(w / 1920, h / 1080), x = Math.round((w - 1920 * k) / 2), y = Math.round((h - 1080 * k) / 2);
    var ss = $('searchScr');
    ss.style.webkitTransform = ss.style.transform = 'scale(' + k + ')';
    ss.style.left = x + 'px'; ss.style.top = y + 'px';
    DK.k = 1; DK.x = 0; DK.y = 0;
    if (splashGone || S.channels.length) {
      progKey = '';
      renderGuide();
      deskBar();
      if (S.zone === 'grid') renderGrid();
    }
  }
  /** Снимает настройки режима окна перед полным экраном (там — масштаб ТВ-холста). */
  function deskReset() {
    var b = document.body;
    cls(b, 'desk', false);
    if (DK.wcls) { cls(b, DK.wcls, false); DK.wcls = ''; }
    ['stage', 'grid', 'setup', 'onb', 'dialog', 'searchScr', 'dctl'].forEach(function (id) {
      var el = $(id);
      el.style.webkitTransform = el.style.transform = '';
      el.style.left = el.style.top = el.style.width = el.style.height = '';
    });
    if (inGuide() || S.zone === 'search' || S.zone === 'results') { S.zone = 'play'; if (S.menuId === 'search') S.menuId = load('group', 'all'); }
    show('guide', false);
  }

  // ---------- плеер в окне: инфо и панель по движению мыши ----------
  var DESK_BAR = null, deskClockStr = '';
  function makeDeskBtn(act, icon, title, key) {
    var sp = document.createElement('span');
    sp.className = 'db';
    sp.setAttribute('role', 'button');
    sp.setAttribute('tabindex', '-1');
    sp.setAttribute('aria-label', title);
    sp.setAttribute('data-a', act);
    sp.setAttribute('data-tip', title + (key ? ' · ' + key : ''));
    sp.innerHTML = svg(icon);
    sp._icon = icon;
    sp._title = title;
    return sp;
  }
  function updateDeskBtn(sp, icon, title, key, on, off) {
    sp.className = 'db' + (on ? ' on' : '') + (off ? ' off' : '');
    if (sp._title !== title) {
      sp._title = title;
      sp.setAttribute('aria-label', title);
      sp.setAttribute('data-tip', title + (key ? ' · ' + key : ''));
    }
    if (sp._icon !== icon) { sp._icon = icon; sp.innerHTML = svg(icon); }
  }
  function mountDeskBar(el, isArch) {
    el.innerHTML = '';
    var dtag = document.createElement('div'); dtag.className = 'dtag';
    var tagLive = document.createElement('span'); tagLive.className = 'live'; tagLive.innerHTML = '<i></i>Эфир';
    var tagArch = document.createElement('span'); tagArch.className = 'tag';
    var tagArchTxt = document.createTextNode('');
    tagArch.innerHTML = svg('history'); tagArch.appendChild(tagArchTxt);
    var tagPz = document.createElement('span'); tagPz.className = 'pz'; tagPz.textContent = 'Пауза';
    if (isArch) { dtag.appendChild(tagArch); dtag.appendChild(tagPz); }
    else { dtag.appendChild(tagLive); dtag.appendChild(tagPz); }

    var volOsd = document.createElement('div'); volOsd.className = 'dvol-osd';

    var dpanel = document.createElement('div'); dpanel.className = 'dpanel';
    var dprog = document.createElement('div'); dprog.className = 'dprog';
    var pLeft = document.createElement('span');
    var pTr = document.createElement('span'); pTr.className = 'tr';
    if (isArch) pTr.setAttribute('data-a', 'seek');
    var pFill = document.createElement('i'); if (!isArch) pFill.className = 'lv';
    pTr.appendChild(pFill);
    var pRight = document.createElement('span');
    dprog.appendChild(pLeft); dprog.appendChild(pTr); dprog.appendChild(pRight);

    var drow = document.createElement('div'); drow.className = 'drow';
    var bRew = null, bPause = null, bFwd = null, bPrev = null;
    if (isArch) {
      bRew = makeDeskBtn('d-rew', 'rewind', '−30 с', '←');
      bPause = makeDeskBtn('d-pause', 'pause', 'Пауза', 'Пробел');
      bFwd = makeDeskBtn('d-fwd', 'forward', '+30 с', '→');
      var bLive = document.createElement('span'); bLive.className = 'dbt'; bLive.setAttribute('data-a', 'd-live'); bLive.setAttribute('role', 'button');
      bLive.innerHTML = svg('back') + 'Вернуться в эфир';
      drow.appendChild(bRew); drow.appendChild(bPause); drow.appendChild(bFwd); drow.appendChild(bLive);
    } else {
      bPause = makeDeskBtn('d-pause', 'pause', 'Пауза', 'Пробел');
      var bList = makeDeskBtn('d-list', 'list', 'Каналы — список', '');
      var bUp = makeDeskBtn('d-up', 'chevron-up', 'Канал выше', '↑');
      var bDown = makeDeskBtn('d-down', 'chevron-down', 'Канал ниже', '↓');
      bPrev = makeDeskBtn('d-prev', 'previous', 'Предыдущий канал', 'Backspace');
      drow.appendChild(bPause); drow.appendChild(bList); drow.appendChild(bUp); drow.appendChild(bDown); drow.appendChild(bPrev);
    }
    var dt = document.createElement('span'); dt.className = 'dt';
    drow.appendChild(dt);

    var bMute = null, volFill = null, volKnob = null, volNew = null;
    if (VOL.level) {
      var dvol = document.createElement('span'); dvol.className = 'dvol';
      bMute = makeDeskBtn('d-mute', 'volume', 'Без звука', 'M');
      var vs = document.createElement('span'); vs.className = 'vs'; vs.setAttribute('data-a', 'd-vol');
      volFill = document.createElement('i'); volKnob = document.createElement('b');
      vs.appendChild(volFill); vs.appendChild(volKnob);
      volNew = document.createElement('span'); volNew.className = 'new'; volNew.textContent = 'новое';
      dvol.appendChild(bMute); dvol.appendChild(vs); dvol.appendChild(volNew);
      drow.appendChild(dvol);
    }
    var bStream = makeDeskBtn('d-stream', 'frame', 'Параметры потока', '');
    var bInfo = makeDeskBtn('d-info', 'info', 'О передаче', '');
    var bGrid = makeDeskBtn('d-grid', 'guide', 'Телепрограмма — сетка каналов', '');
    var bFav = makeDeskBtn('d-fav', 'star', 'В избранное', '');
    var bFull = makeDeskBtn('d-full', 'fullscreen', 'На весь экран', 'F / F11');
    drow.appendChild(bStream); drow.appendChild(bInfo); drow.appendChild(bGrid); drow.appendChild(bFav); drow.appendChild(bFull);

    dpanel.appendChild(dprog); dpanel.appendChild(drow);
    el.appendChild(dtag); el.appendChild(volOsd); el.appendChild(dpanel);
    DESK_BAR = {
      mode: isArch ? 'arch' : 'live',
      tagArchTxt: tagArchTxt, tagPz: tagPz, volOsd: volOsd, dprog: dprog, pLeft: pLeft, pFill: pFill, pRight: pRight,
      dt: dt, bRew: bRew, bPause: bPause, bFwd: bFwd, bPrev: bPrev,
      bMute: bMute, volFill: volFill, volKnob: volKnob, volNew: volNew, bGrid: bGrid, bFav: bFav
    };
  }
  function deskBar() {
    var ch = S.cur, el = $('dctl');
    if (!deskMode() || !ch) { DESK_BAR = null; el.innerHTML = ''; return; }
    var a = S.arch, mode = a ? 'arch' : 'live';
    if (!DESK_BAR || DESK_BAR.mode !== mode) mountDeskBar(el, !!a);
    var b = DESK_BAR, now = Date.now(), e = epgFor(ch), p = e ? progAt(e, now) : -1, fav = !!S.favs[ch.url];

    b.tagPz.style.display = paused ? '' : 'none';
    updateDeskBtn(b.bPause, paused ? 'play' : 'pause', paused ? 'Продолжить' : 'Пауза', 'Пробел', false, false);
    if (a) {
      var len = Math.max(1, archLength()), pos = Math.min(len, position());
      var at = archText();
      if (b.tagArchTxt.nodeValue !== at) b.tagArchTxt.nodeValue = at;
      b.dprog.style.display = '';
      var lt = duration(pos), rt = '−' + duration(len - pos);
      if (b.pLeft.textContent !== lt) b.pLeft.textContent = lt;
      b.pFill.style.width = (pos * 100 / len) + '%';
      if (b.pRight.textContent !== rt) b.pRight.textContent = rt;
      updateDeskBtn(b.bRew, 'rewind', '−30 с', '←', false, pos < 1);
      updateDeskBtn(b.bFwd, 'forward', '+30 с', '→', false, len - pos < 30);
    } else {
      if (p >= 0) {
        b.dprog.style.display = '';
        var sClk = clock(e.s[p]), eClk = clock(e.e[p]);
        if (b.pLeft.textContent !== sClk) b.pLeft.textContent = sClk;
        b.pFill.style.width = Math.max(0, Math.min(100, Math.round((now - e.s[p]) * 100 / Math.max(1, e.e[p] - e.s[p])))) + '%';
        if (b.pRight.textContent !== eClk) b.pRight.textContent = eClk;
      } else {
        b.dprog.style.display = 'none';
      }
      updateDeskBtn(b.bPrev, 'previous', 'Предыдущий канал', 'Backspace', false, !S.prev);
    }

    var line = ch.number + ' · ' + ch.name + (a ? ' · ' + a.t : p >= 0 ? ' · ' + e.t[p] : '');
    if (b.dt.textContent !== line) b.dt.textContent = line;
    if (b.bMute) {
      var vPct = (S.muted ? 0 : S.vol) + '%';
      updateDeskBtn(b.bMute, S.muted ? 'mute' : 'volume', S.muted ? 'Включить звук' : 'Без звука', 'M', S.muted, false);
      if (b.volFill.style.width !== vPct) b.volFill.style.width = vPct;
      if (b.volKnob.style.left !== vPct) b.volKnob.style.left = vPct;
      b.volNew.style.display = isNew('volume') ? '' : 'none';
    }
    updateDeskBtn(b.bGrid, 'guide', 'Телепрограмма — сетка каналов', '', false, !S.epg);
    updateDeskBtn(b.bFav, fav ? 'star-filled' : 'star', fav ? 'Убрать из избранного' : 'В избранное', '', fav, false);
  }
  /** Панель видна, пока двигают мышь над видео или курсор над панелью; через 4 с без движения прячется. */
  function deskShowBar() {
    if (!DESK_BAR) deskBar();
    cls($('dctl'), 'on', true);
    clearTimeout(DK.barTimer);
    DK.barTimer = setTimeout(function () { if (!overCtl && !paused && !DRAG.kind) cls($('dctl'), 'on', false); }, 4000);
  }
  function deskTick() {
    if (!S.cur) return;
    var clk = clock(Date.now());
    if (deskClockStr !== clk) { deskClockStr = clk; $('gclock').innerHTML = '<b>' + clk + '</b>'; }
    if (has($('dctl'), 'on') || S.arch) deskBar();
  }

  // ---------- поиск в шапке ----------
  function deskSearch(text) {
    var q = $('q');
    if (S.menuId !== 'search') DK.backGroup = S.menuId;
    S.menuId = 'search';
    Q.q = text || ''; Q.i = 0;
    q.value = Q.q;
    S.zone = 'search';
    runSearch();
    renderGuide();
    q.focus();
    try { q.setSelectionRange(q.value.length, q.value.length); } catch (e) { /* поле без выделения */ }
  }
  function deskQInput() {
    if (S.menuId !== 'search') { deskSearch($('q').value); return; }
    Q.q = $('q').value; Q.i = 0;
    clearTimeout(Q.timer);
    if (!trim(Q.q)) { runSearch(); renderGuide(); return; }
    Q.timer = setTimeout(function () { runSearch(); renderGuide(); }, 180);
  }
  function deskQKey(code, e) {
    if (code === KEY.ESC || code === KEY.BACK) { if ($('q').value) { $('q').value = ''; deskQInput(); } else deskCloseSearch(); return; }
    if (code === KEY.DOWN || code === KEY.ENTER) {
      if (e && e.preventDefault) e.preventDefault();
      clearTimeout(Q.timer); runSearch();
      if (Q.items.length) { S.zone = 'results'; $('q').blur(); renderGuide(); }
    }
  }
  function deskCloseSearch() {
    var q = $('q');
    q.value = ''; q.blur();
    Q.q = ''; Q.items = []; // истории запросов нет
    selectMenu(DK.backGroup && listOf(DK.backGroup) ? DK.backGroup : 'all');
    S.zone = 'channels';
    renderGuide();
    if (deskMode()) deskLayout();
  }
  /** Результаты поиска занимают место списка и плеера: каналы и группы слева, передачи и записи справа. */
  function deskRenderSearch() {
    var focus = S.zone === 'results', q = trim(Q.q), it = Q.items[Q.i], secs = 0, n = 0;
    Q.sections.forEach(function (s) { if (s.n) { secs++; n += s.n; } });
    var html = '<div class="dsh"><b>«' + esc(q) + '»</b><span>' + (q ? plural(n, 'результат', 'результата', 'результатов') + ' в ' + plural(secs, 'разделе', 'разделах', 'разделах') : '') + '</span></div>';
    if (!q) html += emptyState('search', 'Название, номер или передача', 'Начните печатать — результаты появятся здесь.');
    else html += '<div class="dsr" role="listbox">' + resultsHtml(focus) + '</div>';
    html += '<div class="hints">' + (focus ? hint('ok', it && it.type === 'prog' && it.v.rec ? 'Смотреть запись' : 'Смотреть', 'ok') + hint('hold', 'Действия', 'ctx') + hint('u', 'К полю', 'up')
      : hint('d', 'К результатам', 'down') + hint('ok', 'Смотреть', 'down')) + hint('back', 'Очистить', 'back') + '</div>';
    $('gchs').innerHTML = html;
    $('gcap').innerHTML = '';
    var se = $('gchs').querySelector('.sel'), box = $('gchs').querySelector('.dsr');
    if (se && box && se.offsetTop + se.offsetHeight > box.clientHeight + box.scrollTop) box.scrollTop = se.offsetTop + se.offsetHeight - box.clientHeight + 8;
    if (se && box && se.offsetTop < box.scrollTop) box.scrollTop = se.offsetTop - 8;
    if (S.zone === 'search' && document.activeElement !== $('q')) $('q').focus();
  }

  // ---------- клавиатура ----------
  var DZONES = ['head', 'groups', 'channels', 'play', 'epg'];
  /** Tab проходит зоны по порядку: шапка → разделы → список → плеер → программа. */
  function deskTab(dir) {
    var z = S.zone === 'search' || S.zone === 'results' ? 'head' : S.zone === 'date' ? 'epg' : S.zone, i = DZONES.indexOf(z);
    for (var k = 0; k < DZONES.length; k++) {
      i = (i + dir + DZONES.length) % DZONES.length;
      var t = DZONES[i];
      if (t === 'head') { $('q').focus(); S.zone = 'search'; if (S.menuId !== 'search') deskSearch(''); return; }
      if (t === 'channels' && !S.list.length) continue;
      if (t === 'epg' && !S.prog.length) continue;
      if (t === 'groups' && DK.wcls === 'w640') continue;
      deskFocus(t);
      return;
    }
  }
  function deskFocus(z) {
    if ($('q') === document.activeElement) $('q').blur();
    if (S.menuId === 'search' && z !== 'play') { deskCloseSearch(); }
    if (z === 'groups') S.gi = menuIndex(S.menuId);
    if (z === 'epg') { S.epgPin = S.list[S.ci] || S.cur; progKey = ''; syncEpg(); }
    S.zone = z;
    cls(document.body, 'keys', true);
    if (z === 'play') deskShowBar();
    renderGuide();
  }
  function deskBack() {
    if (S.menuId === 'search') { deskCloseSearch(); return; }
    if (DK.side) { deskSide(false); return; }
    if (S.zone !== 'play') { S.zone = 'play'; renderGuide(); }
  }
  /** Узкое окно: список каналов — панель поверх по кнопке «Каналы». */
  function deskSide(on) {
    DK.side = on;
    cls(document.body, 'side', on);
    if (on) { S.zone = 'channels'; renderGuide(); }
  }

  // ---------- мышь ----------
  function inPlayer(x, y) {
    var r = $('dplayer').getBoundingClientRect();
    return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  }
  function deskMove(e) {
    if (inPlayer(e.clientX, e.clientY)) deskShowBar();
    overCtl = inside(e.target, 'dctl') && (!!closest(e.target, 'data-a') || insideClass(e.target, 'dpanel'));
    var tip = closest(e.target, 'data-tip');
    clearTimeout(DK.tipTimer);
    var t = $('dtip');
    if (!tip) { cls(t, 'on', false); return; }
    // Подсказка кнопки — через 500 мс, в 8 px над кнопкой
    DK.tipTimer = setTimeout(function () {
      var r = tip.getBoundingClientRect();
      t.textContent = tip.getAttribute('data-tip');
      cls(t, 'on', true);
      t.style.left = Math.max(8, Math.min(window.innerWidth - t.offsetWidth - 8, r.left + r.width / 2 - t.offsetWidth / 2)) + 'px';
      t.style.top = (r.top - t.offsetHeight - 8) + 'px';
    }, 500);
  }
  function deskClick(e) {
    if (inPlayer(e.clientX, e.clientY)) { deskShowBar(); return; }
    if (DK.side && !inside(e.target, 'gmid')) deskSide(false);
  }
  function deskAct(name, el) {
    var ch = S.cur;
    deskShowBar();
    if (name === 'd-list') { if (DK.wcls === 'w640') deskSide(true); else deskFocus('channels'); }
    else if (name === 'd-up') zap(1);
    else if (name === 'd-down') zap(-1);
    else if (name === 'd-prev') playPrev();
    else if (name === 'd-stream') {
      var br = el && el.getBoundingClientRect ? el.getBoundingClientRect() : null;
      openStreamOptions(br ? { x: Math.round(br.left), y: Math.max(8, Math.round(br.top) - 180), cursor: true } : null);
    }
    else if (name === 'd-info') { if (ch) showProgramme(ch); }
    else if (name === 'd-grid' || name === 'grid') openGrid(S.epgCh || ch);
    else if (name === 'd-fav') { if (ch) toggleFav(ch); deskBar(); }
    else if (name === 'd-full') toggleFull();
    else if (name === 'd-mute') { toggleMute(); deskBar(); }
    else if (name === 'd-vol') { var r = el.getBoundingClientRect(); setVolume((lastClick.x - r.left) * 100 / Math.max(1, r.width)); deskBar(); }
    else if (name === 'd-pause') { togglePause(); deskBar(); }
    else if (name === 'd-rew') { seek(-30); deskBar(); }
    else if (name === 'd-fwd') { seek(30); deskBar(); }
    else if (name === 'd-live') goLive();
    else if (name === 'up') { S.zone = 'search'; renderGuide(); }
    else if (name === 'plm') openPlaylistMenu({ x: 248, y: 44, cursor: true });
    else if (name === 'side') deskSide(!DK.side);
  }
  document.addEventListener('fullscreenchange', onFullChange);
  document.addEventListener('webkitfullscreenchange', onFullChange);
  function onFullChange() {
    if (!PC) return;
    if (isFull()) { deskReset(); closeLayers(); fit(); showInfo(); }
    else { closeLayers(); fit(); }
  }

  // ---------- масштаб под окно ----------
  function fit() {
    var w = window.innerWidth || 1920, h = window.innerHeight || 1080, b = document.body;
    if (deskMode()) {
      SC.s = 1; SC.x = 0; SC.y = 0;
      b.style.webkitTransform = b.style.transform = '';
      b.style.left = b.style.top = '0';
      deskLayout();
      return;
    }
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
    if (inGuide() || deskMode()) { progKey = ''; renderGuide(); }
    else if (S.zone === 'grid') renderGrid();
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
  setInterval(function () { loadEpg(false); }, 3600000);
  preparePlayer(function () {
    var ap = activePlaylist();
    if (!ap) {
      openOnboarding();
    } else {
      var bootPlId = ap.id;
      loadM3uCache(bootPlId, function (cached) {
        if (!cached || S.channels.length || S.activePl !== bootPlId) return;
        parseM3UAsync(cached, function (parsed) {
          if (S.channels.length || S.activePl !== bootPlId || !parsed || !parsed.channels.length) return;
          applyPlaylist(parsed, false); // мгновенный старт с сохранённого списка
          loadEpgCache(bootPlId, function (cachedEpg) {
            if (S.activePl !== bootPlId || S.epg || !cachedEpg) return;
            S.epg = cachedEpg;
            epgLoaded();
          });
        });
      });
      refresh(false);
    }
    if (S.auto && Date.now() - load('updCheck', 0) > 3600000) checkUpdate(false);
  });
  // Запуск дошёл до конца — снимаем отметку загрузчика. Останется она, только если эта версия упала
  // при старте: тогда в следующий раз загрузчик вернётся к версии из пакета.
  try { window.localStorage.removeItem('iptv_bundleBoot'); } catch (e) { /* хранилище недоступно */ }
})();
