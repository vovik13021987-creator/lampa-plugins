/*
 * phub.js — плагін Lampa: каталог відео 18+ з кількох сайтів (PornHub, XVideos, Eporner).
 * Для повнолітніх. Код — чистий ES5, щоб працювати на ТВ Samsung з Tizen 3.0.
 *
 * Сторінки сайтів читаються через ваш Cloudflare Worker (phub_worker.js), бо браузер ТВ
 * не може напряму читати чужі сайти (CORS).
 */
(function () {
  'use strict';

  if (window.__PHUB_PLUGIN__) return;
  window.__PHUB_PLUGIN__ = true;

  var PROXY = 'https://aged-scene-5d64.vovik13021987.workers.dev/?url=';
  var COMPONENT = 'phub';
  var MENU_TITLE = 'Відео 18+';
  var MIN_SECONDS = 300;          // відео коротше 5 хв не показуються
  var KEY_STREAM = 'phub_stream'; // 'direct' (напряму) або 'proxy' (через проксі)
  var KEY_SOURCE = 'phub_source';

  /* ───────────── допоміжне ───────────── */

  function store(key, def) {
    try { return Lampa.Storage.get(key, def); } catch (e) { return def; }
  }

  function save(key, value) {
    try { Lampa.Storage.set(key, value); } catch (e) { }
  }

  function noty(text) {
    try { Lampa.Noty.show(text); } catch (e) { }
  }

  function trim(s) {
    return String(s || '').replace(/^\s+|\s+$/g, '').replace(/\s+/g, ' ');
  }

  function enc(q) {
    return encodeURIComponent(q).replace(/%20/g, '+');
  }

  function absUrl(u, host) {
    u = String(u || '');
    if (u.indexOf('//') === 0) return 'https:' + u;
    if (u.charAt(0) === '/') return host + u;
    return u;
  }

  function proxify(url) {
    return PROXY + encodeURIComponent(url);
  }

  function viaProxy() {
    return store(KEY_STREAM, 'direct') === 'proxy';
  }

  function playUrl(url) {
    return viaProxy() ? proxify(url) : url;
  }

  function httpGet(url, ok, fail) {
    var x = new XMLHttpRequest();
    var done = false;
    function finish(fn, arg) { if (done) return; done = true; fn(arg); }
    x.open('GET', proxify(url), true);
    x.timeout = 25000;
    x.onreadystatechange = function () {
      if (x.readyState !== 4) return;
      if (x.status >= 200 && x.status < 300) finish(ok, x.responseText);
      else finish(fail, 'HTTP ' + x.status);
    };
    x.ontimeout = function () { finish(fail, 'timeout'); };
    x.send();
  }

  // «12:34», «1:02:03», «12 min», «1 h 5 min», «45 sec» -> секунди
  function parseDuration(t) {
    t = String(t || '').toLowerCase();
    var m = /(\d+):(\d+)(?::(\d+))?/.exec(t);
    if (m) {
      return m[3] !== undefined
        ? (+m[1]) * 3600 + (+m[2]) * 60 + (+m[3])
        : (+m[1]) * 60 + (+m[2]);
    }
    var h = /(\d+)\s*h/.exec(t), mi = /(\d+)\s*min/.exec(t), se = /(\d+)\s*sec/.exec(t);
    return (h ? (+h[1]) * 3600 : 0) + (mi ? (+mi[1]) * 60 : 0) + (se ? (+se[1]) : 0);
  }

  /* ───────────── фільтри ───────────── */

  // Ці відео й категорії не показуються. Слова шукаються в назві цілими словами;
  // щоб додати своє — допишіть його в список.
  var BLOCK_WORDS = [
    // транс / гей
    'gay', 'gays', 'gayporn', 'homosexual', 'bisexual', 'bi-?sexual',
    'trans', 'transgender', 'transsexual', 'transexual', 'trans-?girls?', 'trans-?women', 'trans-?woman',
    't-?girls?', 'tgirls?', 'shemales?', 'she-?males?', 'ladyboys?', 'lady-?boys?', 'tranny', 'trannies',
    'femboys?', 'crossdress\\w*', 'sissy', 'sissies', 'futa', 'futanari',
    // старші жінки
    'granny', 'grannies', 'grandma', 'grandmas', 'grandmother', 'grandmothers', 'gilfs?',
    'old\\s+(?:woman|women|lady|ladies|mom|moms|mother|bitch|slut|whore|pussy)', 'oldies',
    // азіатські
    'asian', 'asians', 'asia', 'japanese', 'japan', 'chinese', 'china', 'korean', 'korea', 'thai', 'thailand',
    'filipina', 'filipino', 'vietnamese', 'indonesian', 'oriental', 'jav', 'geisha',
    // VR / 360 / 3D
    'vr', 'vr[a-z0-9]+', '[a-z0-9]+vr', '360', '3d', 'sbs', 'side-?by-?side', 'virtual\\s+reality',
    'oculus', 'gear-?vr', 'cardboard', 'fisheye', '(?:180|360)\\s*(?:°|deg\\w*)', 'sexlikereal',
    // кирилиця
    'гей', 'гея', 'геї', 'геїв', 'геев', 'гомосексуал[а-яіїєґё]*', 'транс', 'трансгендер[а-яіїєґё]*',
    'трансик[а-яіїєґё]*', 'бабус[а-яіїєґё]*', 'бабушк[а-яіїєґё]*', 'бабк[а-яіїєґё]*', 'бабул[а-яіїєґё]*',
    'старух[а-яіїєґё]*', 'стара\\s+баба', 'старі\\s+баби', 'шемейл[а-яіїєґё]*', 'шимейл[а-яіїєґё]*',
    'леді-?бой[а-яіїєґё]*', 'фембой[а-яіїєґё]*', 'бісексуал[а-яіїєґё]*', 'бисексуал[а-яіїєґё]*',
    'азіат[а-яіїєґё]*', 'азиат[а-яіїєґё]*', 'япон[а-яіїєґё]*', 'китайськ[а-яіїєґё]*', 'китайц[а-яіїєґё]*',
    'корейськ[а-яіїєґё]*', 'кореянк[а-яіїєґё]*', 'тайськ[а-яіїєґё]*',
    'віртуальн[а-яіїєґё]*\\s+реальн[а-яіїєґё]*'
  ];

  var BLOCK_RE = new RegExp('(^|[^a-z0-9а-яіїєґё])(' + BLOCK_WORDS.join('|') + ')(?=$|[^a-z0-9а-яіїєґё])', 'i');

  // Вік 60+ у назві: «65 years old», «70yo», «80 y.o.» тощо.
  var AGE_RE = /(^|[^0-9])(6\d|7\d|8\d|9\d)\s*-?\s*(y\.?\s?o\.?|yo|yrs?|years?|year-old|р\.?|рок\w*|річн\w*|лет|літн\w*)(?=$|[^a-zа-яіїєґё])/i;

  function isBlocked(text) {
    text = String(text || '');
    return BLOCK_RE.test(text) || AGE_RE.test(text);
  }

  // true — відео показуємо
  function accept(title, seconds) {
    if (isBlocked(title)) return false;
    if (seconds > 0 && seconds < MIN_SECONDS) return false;
    return true;
  }

  /* ───────────── категорії ───────────── */

  var FALLBACK_CATS = ['amateur', 'anal', 'babe', 'bbw', 'big-ass', 'big-dick', 'big-tits', 'blonde',
    'blowjob', 'brunette', 'creampie', 'cumshot', 'ebony', 'hardcore', 'hentai', 'interracial',
    'latina', 'lesbian', 'masturbation', 'mature', 'milf', 'pov', 'redhead', 'threesome', 'vintage'];

  function slugTitle(slug) {
    var t = String(slug).replace(/-/g, ' ');
    return t.charAt(0).toUpperCase() + t.slice(1);
  }

  // Для сайтів без окремого розбору категорій: категорія = пошук за ключовим словом.
  function keywordCats() {
    var out = [];
    for (var i = 0; i < FALLBACK_CATS.length; i++) {
      var w = FALLBACK_CATS[i].replace(/-/g, ' ');
      if (isBlocked(w)) continue;
      out.push({ type: 'q', value: w, title: slugTitle(FALLBACK_CATS[i]) });
    }
    return out;
  }

  function searchTerm(st) {
    if (st.query) return st.query;
    if (st.cat && st.cat.type === 'q') return st.cat.value;
    return '';
  }

  function newDoc(html) {
    return new DOMParser().parseFromString(html, 'text/html');
  }

  /* ───────────── джерело: PornHub ───────────── */

  function extractJsonFrom(text, from) {
    var s = text.indexOf('{', from);
    if (s < 0) return null;
    var depth = 0, inStr = false, quote = '', esc = false, c, j;
    for (j = s; j < text.length; j++) {
      c = text.charAt(j);
      if (inStr) {
        if (esc) esc = false;
        else if (c === '\\') esc = true;
        else if (c === quote) inStr = false;
        continue;
      }
      if (c === '"' || c === "'") { inStr = true; quote = c; continue; }
      if (c === '{') depth++;
      else if (c === '}') {
        depth--;
        if (depth === 0) return text.substring(s, j + 1);
      }
    }
    return null;
  }

  function parseFlashvars(html) {
    var re = /flashvars_\d+\s*=\s*/g;
    var m;
    while ((m = re.exec(html))) {
      var raw = extractJsonFrom(html, m.index + m[0].length - 1);
      if (!raw) continue;
      try {
        var fv = JSON.parse(raw);
        if (fv && fv.mediaDefinitions) return fv;
      } catch (e) { }
    }
    return null;
  }

  function pickStreams(fv, host) {
    var defs = (fv && fv.mediaDefinitions) || [];
    var hls = [];
    var mp4api = '';
    for (var i = 0; i < defs.length; i++) {
      var d = defs[i];
      if (!d || !d.videoUrl) continue;
      if (d.format === 'hls') {
        var q = parseInt(d.quality, 10);
        hls.push({ q: isNaN(q) ? 0 : q, url: absUrl(d.videoUrl, host), kind: 'hls' });
      } else if (d.format === 'mp4') {
        mp4api = absUrl(d.videoUrl, host);
      }
    }
    hls.sort(function (a, b) { return b.q - a.q; });
    return { hls: hls, mp4api: mp4api };
  }

  var PH_FALLBACK_SLUGS = FALLBACK_CATS;
  var phCats = null;

  function phFallbackCats() {
    var out = [];
    for (var i = 0; i < PH_FALLBACK_SLUGS.length; i++) {
      if (isBlocked(PH_FALLBACK_SLUGS[i].replace(/-/g, ' '))) continue;
      out.push({ type: 'slug', value: PH_FALLBACK_SLUGS[i], title: slugTitle(PH_FALLBACK_SLUGS[i]) });
    }
    return out;
  }

  function phParseCategories(html) {
    var doc = newDoc(html);
    var links = doc.querySelectorAll('a[href]');
    var seen = {};
    var out = [];
    for (var i = 0; i < links.length; i++) {
      var a = links[i];
      var href = a.getAttribute('href') || '';
      var m = /\/video\?c=(\d+)(?:&|$)/.exec(href);
      var type = 'id';
      var value = m && m[1];
      if (!m) {
        m = /^\/categories\/([a-z0-9-]+)\/?(?:\?|$)/i.exec(href);
        type = 'slug';
        value = m && m[1].toLowerCase();
      }
      if (!value || seen[type + value]) continue;
      var img = a.querySelector('img');
      var title = trim(a.getAttribute('data-mxptext') || a.getAttribute('title') || a.textContent ||
        (img && img.getAttribute('alt')) || '');
      if (!title && type === 'slug') title = slugTitle(value);
      if (!title || title.length > 40) continue;
      if (isBlocked(title) || isBlocked(String(value).replace(/-/g, ' '))) continue;
      seen[type + value] = true;
      out.push({ type: type, value: value, title: title });
    }
    out.sort(function (a, b) { return a.title < b.title ? -1 : (a.title > b.title ? 1 : 0); });
    return out;
  }

  var PH = {
    id: 'ph',
    title: 'PornHub',
    host: 'https://www.pornhub.com',
    sorts: [
      { value: 'cm', title: 'Нове' },
      { value: 'mv', title: 'Найбільш переглядані' },
      { value: 'tr', title: 'Найкраще оцінені' },
      { value: 'ht', title: 'Гаряче зараз' }
    ],

    listUrl: function (st) {
      var h = this.host;
      var term = searchTerm(st);
      if (term) return h + '/video/search?search=' + enc(term) + '&page=' + st.page;
      if (st.cat) {
        var base = st.cat.type === 'slug'
          ? h + '/categories/' + st.cat.value + '?o=' + st.sort
          : h + '/video?c=' + st.cat.value + '&o=' + st.sort;
        return base + '&page=' + st.page;
      }
      return h + '/video?o=' + st.sort + '&page=' + st.page;
    },

    parseList: function (html) {
      var host = this.host;
      var doc = newDoc(html);
      var nodes = doc.querySelectorAll('li.pcVideoListItem, li.videoblock, li[data-video-vkey]');
      var seen = {};
      var out = [];
      var raw = 0;
      for (var i = 0; i < nodes.length; i++) {
        var li = nodes[i];
        var a = li.querySelector('a[href*="viewkey="]');
        if (!a) continue;
        var m = /viewkey=([A-Za-z0-9]+)/.exec(a.getAttribute('href') || '');
        var key = li.getAttribute('data-video-vkey') || (m && m[1]);
        if (!key || seen[key]) continue;
        seen[key] = true;
        raw++;

        var tEl = li.querySelector('span.title a') || li.querySelector('.title a');
        var title = trim((tEl && (tEl.getAttribute('title') || tEl.textContent)) || a.getAttribute('title') || '');

        var dEl = li.querySelector('.duration');
        var dur = dEl ? trim(dEl.textContent) : '';
        var seconds = parseDuration(dur);
        if (!accept(title, seconds)) continue;

        var img = li.querySelector('img');
        var thumb = '';
        if (img) {
          thumb = img.getAttribute('data-mediumthumb') || img.getAttribute('data-thumb_url') ||
            img.getAttribute('data-src') || img.getAttribute('src') || '';
        }
        if (thumb.indexOf('data:') === 0) thumb = '';

        out.push({ key: key, title: title, thumb: absUrl(thumb, host), duration: dur });
      }
      out.rawCount = raw;
      return out;
    },

    categories: function (cb) {
      if (phCats) { cb(phCats); return; }
      httpGet(this.host + '/categories', function (text) {
        var list = [];
        try { list = phParseCategories(text); } catch (e) { }
        phCats = list.length >= 5 ? list : phFallbackCats();
        cb(phCats);
      }, function () { cb(phFallbackCats()); });
    },

    resolve: function (item, cb) {
      var host = this.host;
      httpGet(host + '/view_video.php?viewkey=' + encodeURIComponent(item.key), function (html) {
        var fv = parseFlashvars(html);
        if (!fv) { cb('на сторінці немає даних відео (змінився формат сайту або вхід заблоковано)'); return; }
        var s = pickStreams(fv, host);
        function done(mp4) {
          var all = mp4.concat(s.hls);
          if (all.length) cb(null, all);
          else cb('немає доступних потоків');
        }
        if (!s.mp4api) { done([]); return; }
        httpGet(s.mp4api, function (json) {
          var arr = [];
          try { arr = JSON.parse(json); } catch (e) { }
          var mp4 = [];
          for (var i = 0; i < arr.length; i++) {
            if (arr[i] && arr[i].videoUrl) {
              var q = parseInt(arr[i].quality, 10);
              mp4.push({ q: isNaN(q) ? 0 : q, url: absUrl(arr[i].videoUrl, host), kind: 'mp4' });
            }
          }
          done(mp4);
        }, function () { done([]); });
      }, function (err) { cb(err); });
    }
  };

  /* ───────────── джерело: XVideos ───────────── */

  function prevMonth() {
    var d = new Date();
    var y = d.getFullYear();
    var m = d.getMonth();           // 0..11: це номер попереднього місяця (1..12)
    if (m === 0) { y--; m = 12; }
    return y + '-' + (m < 10 ? '0' + m : m);
  }

  var XV = {
    id: 'xv',
    title: 'XVideos',
    host: 'https://www.xvideos.com',
    sorts: [
      { value: 'uploaddate', title: 'Нове' },
      { value: 'rating', title: 'Найкраще' },
      { value: 'views', title: 'Популярне' }
    ],

    listUrl: function (st) {
      var h = this.host;
      var term = searchTerm(st);
      var p = st.page > 1 ? st.page - 1 : 0;
      if (term) return h + '/?k=' + enc(term) + '&sort=' + st.sort + (p ? '&p=' + p : '');
      if (st.sort === 'uploaddate') return h + '/new' + (p ? '/' + p : '');
      return h + '/best/' + prevMonth() + (p ? '/' + p : '');
    },

    parseList: function (html) {
      var host = this.host;
      var doc = newDoc(html);
      var nodes = doc.querySelectorAll('div.thumb-block');
      var seen = {};
      var out = [];
      var raw = 0;
      for (var i = 0; i < nodes.length; i++) {
        var b = nodes[i];
        var a = b.querySelector('a[href*="/video"]');
        if (!a) continue;
        var href = a.getAttribute('href') || '';
        if (!href || seen[href]) continue;
        seen[href] = true;
        raw++;

        var tEl = b.querySelector('p.title a') || a;
        var title = trim(tEl.getAttribute('title') || tEl.textContent || '');

        var dEl = b.querySelector('.duration');
        var dur = dEl ? trim(dEl.textContent) : '';
        var seconds = parseDuration(dur);
        if (!accept(title, seconds)) continue;

        var img = b.querySelector('img');
        var thumb = '';
        if (img) thumb = img.getAttribute('data-src') || img.getAttribute('data-thumb_url') || img.getAttribute('src') || '';
        if (thumb.indexOf('data:') === 0 || thumb.indexOf('blank') > -1) thumb = '';

        out.push({ key: href, url: absUrl(href, host), title: title, thumb: absUrl(thumb, host), duration: dur });
      }
      out.rawCount = raw;
      return out;
    },

    resolve: function (item, cb) {
      var host = this.host;
      httpGet(item.url, function (html) {
        var hls = /setVideoHLS\(\s*['"]([^'"]+)['"]/.exec(html);
        var hi = /setVideoUrlHigh\(\s*['"]([^'"]+)['"]/.exec(html);
        var lo = /setVideoUrlLow\(\s*['"]([^'"]+)['"]/.exec(html);
        var list = [];
        if (hi) list.push({ q: 720, url: absUrl(hi[1], host), kind: 'mp4' });
        if (lo) list.push({ q: 240, url: absUrl(lo[1], host), kind: 'mp4' });
        if (hls) list.push({ q: 0, url: absUrl(hls[1], host), kind: 'hls' });
        if (list.length) cb(null, list);
        else cb('на сторінці немає даних відео (змінився формат сайту)');
      }, function (err) { cb(err); });
    }
  };

  /* ───────────── джерело: Eporner ───────────── */

  // Хеш для запиту потоків: 4 блоки по 8 hex-символів -> base36
  function epHash(h) {
    var out = '';
    for (var i = 0; i < 32; i += 8) out += parseInt(h.substr(i, 8), 16).toString(36);
    return out;
  }

  var EP = {
    id: 'ep',
    title: 'Eporner',
    host: 'https://www.eporner.com',
    sorts: [
      { value: 'latest', title: 'Нове' },
      { value: 'most-popular', title: 'Популярне' },
      { value: 'top-rated', title: 'Найкраще' },
      { value: 'top-weekly', title: 'Топ тижня' },
      { value: 'longest', title: 'Найдовші' }
    ],

    listUrl: function (st) {
      var term = searchTerm(st) || 'all';
      return this.host + '/api/v2/video/search/?query=' + enc(term) + '&per_page=40&page=' + st.page +
        '&thumbsize=big&order=' + st.sort + '&gay=0&lq=0&format=json';
    },

    parseList: function (text) {
      var host = this.host;
      var data = null;
      try { data = JSON.parse(text); } catch (e) { }
      var arr = (data && data.videos) || [];
      var out = [];
      for (var i = 0; i < arr.length; i++) {
        var v = arr[i];
        if (!v || !v.id || !v.url) continue;
        var title = trim(v.title);
        var seconds = parseInt(v.length_sec, 10) || 0;
        if (!accept(title, seconds)) continue;
        var thumb = (v.default_thumb && v.default_thumb.src) || '';
        out.push({ key: String(v.id), url: v.url, title: title, thumb: absUrl(thumb, host), duration: String(v.length_min || '') });
      }
      out.rawCount = arr.length;
      return out;
    },

    resolve: function (item, cb) {
      var host = this.host;
      httpGet(item.url, function (html) {
        var m = /hash\s*[:=]\s*["']([0-9a-f]{32})["']/.exec(html);
        if (!m) { cb('на сторінці немає даних відео (змінився формат сайту)'); return; }
        var api = host + '/xhr/video/' + encodeURIComponent(item.key) + '?hash=' + epHash(m[1]) +
          '&domain=www.eporner.com&fallback=false&embed=false&supportedFormats=dash,mp4&_=' + (new Date().getTime());
        httpGet(api, function (json) {
          var data = null;
          try { data = JSON.parse(json); } catch (e) { }
          var src = (data && data.sources) || {};
          var list = [];
          for (var kind in src) {
            if (!Object.prototype.hasOwnProperty.call(src, kind)) continue;
            if (kind !== 'mp4' && kind !== 'hls') continue;
            var grp = src[kind];
            if (!grp || typeof grp !== 'object') continue;
            for (var fid in grp) {
              if (!Object.prototype.hasOwnProperty.call(grp, fid)) continue;
              var f = grp[fid];
              var u = f && (f.src || f.url);
              if (!u) continue;
              var qm = /(\d{3,4})p/.exec(fid) || /(\d{3,4})p/.exec((f && f.labelShort) || '');
              list.push({ q: qm ? parseInt(qm[1], 10) : 0, url: absUrl(u, host), kind: kind });
            }
          }
          if (list.length) cb(null, list);
          else cb('немає доступних потоків');
        }, function (err) { cb(err); });
      }, function (err) { cb(err); });
    }
  };

  var SOURCES = { ph: PH, xv: XV, ep: EP };
  var SOURCE_ORDER = ['ph', 'xv', 'ep'];
  var kwCatsCache = null;

  function loadCategories(src, cb) {
    if (src.categories) { src.categories(cb); return; }
    if (!kwCatsCache) kwCatsCache = keywordCats();
    cb(kwCatsCache);
  }

  /* ───────────── відтворення ───────────── */

  // Перевага: mp4 (нормальна перемотка) до 720p; далі HLS.
  function pick(list, kind, maxQ) {
    var best = null;
    for (var i = 0; i < list.length; i++) {
      var s = list[i];
      if (s.kind !== kind || s.q > maxQ) continue;
      if (!best || s.q > best.q) best = s;
    }
    return best;
  }

  function chooseDefault(list) {
    return pick(list, 'mp4', 720) || pick(list, 'mp4', 99999) || pick(list, 'hls', 720) || pick(list, 'hls', 99999) || list[0];
  }

  function startPlayer(item, list) {
    var best = chooseDefault(list);
    var sorted = list.slice().sort(function (a, b) { return b.q - a.q; });
    var quality = {};
    for (var i = 0; i < sorted.length; i++) {
      var label = (sorted[i].q ? sorted[i].q + 'p' : 'Auto') + (sorted[i].kind === 'hls' ? ' HLS' : '');
      if (quality[label]) label += ' ' + (i + 1);
      quality[label] = playUrl(sorted[i].url);
    }
    try {
      Lampa.Player.play({ url: playUrl(best.url), title: item.title || MENU_TITLE, quality: quality });
    } catch (e) {
      noty('Не вдалося запустити плеєр (' + (e && e.message) + ')');
    }
  }

  function playItem(item) {
    noty('Завантаження відео…');
    item.src.resolve(item, function (err, list) {
      if (err) { noty(item.src.title + ': ' + err); return; }
      startPlayer(item, list);
    });
  }

  if (window.__PHUB_TEST_MODE__) {
    window.__PHUB_TEST__ = {
      isBlocked: isBlocked, accept: accept, parseDuration: parseDuration, epHash: epHash,
      parseFlashvars: parseFlashvars, pickStreams: pickStreams, chooseDefault: chooseDefault,
      SOURCES: SOURCES, keywordCats: keywordCats, extractJsonFrom: extractJsonFrom
    };
  }

  /* ───────────── компонент (екран каталогу) ───────────── */

  function PhubComponent(object) {
    var self = this;
    var scroll = new Lampa.Scroll({ mask: true, over: true, step: 250 });
    var html = $('<div class="phub"></div>');
    var head = $('<div class="phub__head"></div>');
    var grid = $('<div class="phub__grid"></div>');
    var last = null;
    var count = 0;
    var page = 0;
    var loading = false;
    var ended = false;
    var query = '';
    var cat = null;
    var active = false;
    var srcId = store(KEY_SOURCE, 'ph');
    if (!SOURCES[srcId]) srcId = 'ph';
    var sort = SOURCES[srcId].sorts[0].value;

    function src() { return SOURCES[srcId]; }

    function sortTitle() {
      var list = src().sorts;
      for (var i = 0; i < list.length; i++) if (list[i].value === sort) return list[i].title;
      return list[0].title;
    }

    function button(text, fn) {
      var b = $('<div class="simple-button selector"></div>').text(text);
      b.on('hover:enter', fn);
      return b;
    }

    // Lampa задає висоту прокручуваного блоку через клас layer--wheight (scroll.minus()).
    function fixLayer() {
      try { Lampa.Layer.update(html); } catch (e) { }
    }

    function refocus() {
      if (!active) return;
      try { Lampa.Controller.toggle('content'); } catch (e) { }
    }

    function message(text) {
      grid.append($('<div class="phub__msg"></div>').text(text));
    }

    function buildHead() {
      head.empty();

      head.append(button('Джерело: ' + src().title, function () {
        var items = [];
        for (var i = 0; i < SOURCE_ORDER.length; i++) {
          items.push({ title: SOURCES[SOURCE_ORDER[i]].title, value: SOURCE_ORDER[i], selected: SOURCE_ORDER[i] === srcId });
        }
        Lampa.Select.show({
          title: 'Джерело',
          items: items,
          onSelect: function (a) {
            if (a.value !== srcId) {
              srcId = a.value;
              save(KEY_SOURCE, srcId);
              query = '';
              cat = null;
              sort = src().sorts[0].value;
              reload();
            } else refocus();
          },
          onBack: function () { refocus(); }
        });
      }));

      head.append(button('Пошук', function () {
        Lampa.Input.edit({ free: true, title: 'Пошук', nosave: true, value: query }, function (val) {
          if (val) { query = String(val); cat = null; reload(); }
          else refocus();
        });
      }));

      head.append(button('Категорії: ' + (cat ? cat.title : 'усі'), function () {
        noty('Завантаження категорій…');
        loadCategories(src(), function (cats) {
          var items = [{ title: 'Усі категорії', value: '', selected: !cat }];
          for (var i = 0; i < cats.length; i++) {
            items.push({
              title: cats[i].title,
              value: i,
              selected: !!cat && cat.type === cats[i].type && cat.value === cats[i].value
            });
          }
          Lampa.Select.show({
            title: 'Категорії',
            items: items,
            onSelect: function (a) {
              cat = (a.value === '' || a.value === undefined) ? null : cats[a.value];
              query = '';
              reload();
            },
            onBack: function () { refocus(); }
          });
        });
      }));

      head.append(button(query ? 'Результати: ' + query : 'Сортування: ' + sortTitle(), function () {
        var items = [];
        var list = src().sorts;
        for (var i = 0; i < list.length; i++) {
          items.push({ title: list[i].title, value: list[i].value, selected: list[i].value === sort });
        }
        Lampa.Select.show({
          title: 'Сортування',
          items: items,
          onSelect: function (a) { query = ''; sort = a.value; reload(); },
          onBack: function () { refocus(); }
        });
      }));

      head.append(button('Відео: ' + (viaProxy() ? 'через проксі' : 'напряму'), function () {
        save(KEY_STREAM, viaProxy() ? 'direct' : 'proxy');
        buildHead();
        refocus();
        noty(viaProxy() ? 'Відео піде через проксі (повільніше, але працює, якщо посилання прив\u2019язані до IP)' : 'Відео піде напряму (швидше)');
      }));
    }

    function addCards(list) {
      for (var i = 0; i < list.length; i++) {
        (function (item) {
          var card = $(
            '<div class="phub-card selector">' +
              '<div class="phub-card__view"><img class="phub-card__img" alt=""><div class="phub-card__time"></div></div>' +
              '<div class="phub-card__title"></div>' +
            '</div>');
          card.find('.phub-card__title').text(item.title);
          if (item.duration) card.find('.phub-card__time').text(item.duration);
          else card.find('.phub-card__time').remove();
          var img = card.find('img')[0];
          if (item.thumb && img) img.src = item.thumb;
          var index = count++;
          card.on('hover:focus', function () {
            last = card[0];
            scroll.update(card, true);
            if (index >= count - 8) loadMore(false);
          });
          card.on('hover:enter', function () { playItem(item); });
          grid.append(card);
        })(list[i]);
      }
    }

    function loadMore(first) {
      if (loading || ended) return;
      loading = true;
      page++;
      var s = src();
      var url = s.listUrl({ sort: sort, query: query, cat: cat, page: page });
      httpGet(url, function (text) {
        loading = false;
        if (s !== src()) return;   // за цей час змінили джерело
        var list = [];
        try { list = s.parseList(text); } catch (e) { }
        if (!list.length && list.rawCount > 0 && page < 60) {
          // усі відео сторінки відфільтровано — одразу беремо наступну
          loadMore(first);
          return;
        }
        if (!list.length) {
          ended = true;
          if (first) message('Нічого не знайдено (або сайт повернув сторінку в іншому форматі).');
        } else {
          for (var i = 0; i < list.length; i++) list[i].src = s;
          addCards(list);
        }
        if (first) {
          self.activity.loader(false);
          self.activity.toggle();
          refocus();
        }
        fixLayer();
      }, function (err) {
        loading = false;
        if (s !== src()) return;
        page--;
        if (first) {
          message(s.title + ': не вдалося завантажити список (' + err + ').');
          self.activity.loader(false);
          self.activity.toggle();
          refocus();
        } else {
          noty(s.title + ': не вдалося підвантажити (' + err + ')');
        }
      });
    }

    function reload() {
      grid.empty();
      last = null;
      count = 0;
      page = 0;
      ended = false;
      loading = false;
      buildHead();
      self.activity.loader(true);
      loadMore(true);
    }

    this.create = function () {
      self.activity.loader(true);
      buildHead();
      scroll.append(head);
      scroll.append(grid);
      if (typeof scroll.minus === 'function') scroll.minus();
      else html.addClass('phub--fixed');
      // дотягнули до кінця (колесо, дотик, пульт) — вантажимо наступну сторінку
      scroll.onEnd = function () { loadMore(false); };
      html.append(scroll.render());
      fixLayer();
      loadMore(true);
      return self.render();
    };

    this.render = function () { return html; };

    this.start = function () {
      if (Lampa.Activity.active().activity !== self.activity) return;
      active = true;
      Lampa.Controller.add('content', {
        toggle: function () {
          Lampa.Controller.collectionSet(scroll.render());
          Lampa.Controller.collectionFocus(last || false, scroll.render());
        },
        left: function () {
          if (Navigator.canmove('left')) Navigator.move('left');
          else Lampa.Controller.toggle('menu');
        },
        right: function () { Navigator.move('right'); },
        up: function () {
          if (Navigator.canmove('up')) Navigator.move('up');
          else Lampa.Controller.toggle('head');
        },
        down: function () { if (Navigator.canmove('down')) Navigator.move('down'); },
        back: function () { Lampa.Activity.backward(); }
      });
      Lampa.Controller.toggle('content');
      fixLayer();
    };

    this.pause = function () { active = false; };
    this.stop = function () { active = false; };
    this.back = function () { Lampa.Activity.backward(); };

    this.destroy = function () {
      active = false;
      try { scroll.destroy(); } catch (e) { }
      html.remove();
    };
  }

  /* ───────────── стилі, меню ───────────── */

  function injectStyle() {
    if (document.getElementById('phub-style')) return;
    var st = document.createElement('style');
    st.id = 'phub-style';
    st.appendChild(document.createTextNode([
      '.phub--fixed,.phub--fixed .scroll{height:100vh}',
      '.phub__head{display:flex;flex-wrap:wrap;padding:3.6em 1.5em 1em}',
      '.phub__head .simple-button{margin:0 .7em .5em 0}',
      '.phub__grid{display:flex;flex-wrap:wrap;padding:0 1em 2em}',
      '.phub__msg{width:100%;padding:2em 1.5em;font-size:1.1em;opacity:.85}',
      '.phub-card{width:25%;box-sizing:border-box;padding:0 .5em;margin-bottom:1.3em}',
      '.phub-card__view{position:relative;padding-bottom:56.25%;background:#222;border-radius:.6em;overflow:hidden;transition:transform .15s}',
      '.phub-card__img{position:absolute;top:0;left:0;width:100%;height:100%;object-fit:cover}',
      '.phub-card__time{position:absolute;right:.4em;bottom:.4em;padding:.1em .45em;border-radius:.3em;background:rgba(0,0,0,.72);color:#fff;font-size:.8em}',
      '.phub-card__title{margin-top:.45em;font-size:.9em;line-height:1.3;max-height:2.6em;overflow:hidden}',
      '.phub-card.focus .phub-card__view{box-shadow:0 0 0 .22em #fff;transform:scale(1.03)}',
      '@media (max-width:900px){.phub-card{width:50%}}'
    ].join('\n')));
    (document.head || document.documentElement).appendChild(st);
  }

  function openMain() {
    Lampa.Activity.push({ url: '', title: MENU_TITLE, component: COMPONENT, page: 1 });
  }

  function addMenuItem() {
    if (window.$ && $('.menu .menu__item[data-action="phub"]').length) return;
    var item = $(
      '<li class="menu__item selector" data-action="phub">' +
        '<div class="menu__ico"><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M10 8.5L16 12L10 15.5Z" fill="currentColor"/></svg></div>' +
        '<div class="menu__text">' + MENU_TITLE + '</div>' +
      '</li>');
    item.on('hover:enter', openMain);
    $('.menu .menu__list').eq(0).append(item);
  }

  function init() {
    try {
      Lampa.Component.add(COMPONENT, PhubComponent);
      injectStyle();
      addMenuItem();
    } catch (e) {
      noty('Помилка запуску плагіна — ' + (e && e.message));
    }
  }

  if (window.Lampa) {
    if (window.appready) init();
    else {
      Lampa.Listener.follow('app', function (e) {
        if (e.type === 'ready') init();
      });
    }
  }
})();
