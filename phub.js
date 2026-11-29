/*
 * phub.js — плагін Lampa: перегляд відео з PornHub (каталог, пошук, відтворення HLS).
 * Лише для повнолітніх. Код — чистий ES5, щоб працювати на ТВ Samsung з Tizen 3.0.
 *
 * Працює через вбудований проксі (Cloudflare Worker із файлу phub_worker.js),
 * бо браузер ТВ не може напряму читати сторінки чужого сайту (CORS).
 */
(function () {
  'use strict';

  if (window.__PHUB_PLUGIN__) return;
  window.__PHUB_PLUGIN__ = true;

  var HOST = 'https://www.pornhub.com';
  var PROXY = 'https://aged-scene-5d64.vovik13021987.workers.dev/?url=';
  var COMPONENT = 'phub';

  var SORTS = [
    { value: 'cm', title: 'Нове' },
    { value: 'mv', title: 'Найбільш переглядані' },
    { value: 'tr', title: 'Найкраще оцінені' },
    { value: 'ht', title: 'Гаряче зараз' }
  ];

  /* ───────────── допоміжне ───────────── */

  function store(key, def) {
    try { return Lampa.Storage.get(key, def); } catch (e) { return def; }
  }

  function noty(text) {
    try { Lampa.Noty.show(text); } catch (e) { }
  }

  function trim(s) {
    return String(s || '').replace(/^\s+|\s+$/g, '').replace(/\s+/g, ' ');
  }

  function absUrl(u) {
    u = String(u || '');
    if (u.indexOf('//') === 0) return 'https:' + u;
    if (u.charAt(0) === '/') return HOST + u;
    return u;
  }

  function proxify(url) {
    return PROXY + encodeURIComponent(url);
  }

  function httpGet(url, ok, fail) {
    var p = proxify(url);
    var x = new XMLHttpRequest();
    var done = false;
    function finish(fn, arg) { if (done) return; done = true; fn(arg); }
    x.open('GET', p, true);
    x.timeout = 25000;
    x.onreadystatechange = function () {
      if (x.readyState !== 4) return;
      if (x.status >= 200 && x.status < 300) finish(ok, x.responseText);
      else finish(fail, 'HTTP ' + x.status);
    };
    x.ontimeout = function () { finish(fail, 'timeout'); };
    x.send();
  }

  /* ───────────── розбір сторінок ───────────── */

  // Запасний список категорій (за slug), якщо сторінку /categories розібрати не вдалося.
  // Фільтр: ці відео й категорії не показуються. Слова шукаються в назві цілими словами;
  // щоб додати своє — допишіть його в список.
  var BLOCK_RE = new RegExp('(^|[^a-z0-9а-яіїєґё])(' + [
    'gay', 'gays', 'gayporn', 'homosexual', 'bisexual', 'bi-?sexual',
    'trans', 'transgender', 'transsexual', 'transexual', 'trans-?girls?', 'trans-?women', 'trans-?woman',
    't-?girls?', 'tgirls?', 'shemales?', 'she-?males?', 'ladyboys?', 'lady-?boys?', 'tranny', 'trannies',
    'femboys?', 'crossdress\\w*', 'sissy', 'sissies', 'futa', 'futanari',
    'granny', 'grannies', 'grandma', 'grandmas', 'grandmother', 'grandmothers', 'gilfs?',
    'old\\s+(?:woman|women|lady|ladies|mom|moms|mother|bitch|slut|whore|pussy)', 'oldies',
    'гей', 'гея', 'геї', 'геїв', 'геев', 'гомосексуал[а-яіїєґё]*', 'транс', 'трансгендер[а-яіїєґё]*', 'трансик[а-яіїєґё]*',
    'бабус[а-яіїєґё]*', 'бабушк[а-яіїєґё]*', 'бабк[а-яіїєґё]*', 'бабул[а-яіїєґё]*', 'старух[а-яіїєґё]*', 'стара\\s+баба', 'старі\\s+баби',
    'шемейл[а-яіїєґё]*', 'шимейл[а-яіїєґё]*', 'леді-?бой[а-яіїєґё]*', 'фембой[а-яіїєґё]*', 'бісексуал[а-яіїєґё]*', 'бисексуал[а-яіїєґё]*'
  ].join('|') + ')(?=$|[^a-z0-9а-яіїєґё])', 'i');

  // Вік 60+ у назві: «65 years old», «70yo», «80 y.o.» тощо.
  var AGE_RE = /(^|[^0-9])(6\d|7\d|8\d|9\d)\s*-?\s*(y\.?\s?o\.?|yo|yrs?|years?|year-old|р\.?|рок\w*|річн\w*|лет|літн\w*)(?=$|[^a-zа-яіїєґё])/i;

  function isBlocked(text) {
    text = String(text || '');
    return BLOCK_RE.test(text) || AGE_RE.test(text);
  }

  var FALLBACK_CATS = ['amateur', 'anal', 'asian', 'babe', 'bbw', 'big-ass', 'big-dick', 'big-tits', 'blonde',
    'blowjob', 'brunette', 'creampie', 'cumshot', 'ebony', 'hardcore', 'hentai', 'interracial', 'japanese',
    'latina', 'lesbian', 'masturbation', 'mature', 'milf', 'pov', 'redhead', 'threesome', 'vintage'];

  var catsCache = null;

  function slugTitle(slug) {
    var t = String(slug).replace(/-/g, ' ');
    return t.charAt(0).toUpperCase() + t.slice(1);
  }

  function fallbackCats() {
    var out = [];
    for (var i = 0; i < FALLBACK_CATS.length; i++) {
      out.push({ type: 'slug', value: FALLBACK_CATS[i], title: slugTitle(FALLBACK_CATS[i]) });
    }
    return out;
  }

  function parseCategories(html) {
    var doc = new DOMParser().parseFromString(html, 'text/html');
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

  function loadCategories(cb) {
    if (catsCache) { cb(catsCache); return; }
    httpGet(HOST + '/categories', function (text) {
      var list = [];
      try { list = parseCategories(text); } catch (e) { }
      catsCache = list.length >= 5 ? list : fallbackCats();
      cb(catsCache);
    }, function () {
      cb(fallbackCats());
    });
  }

  function listUrl(sort, query, page, cat) {
    if (query) {
      return HOST + '/video/search?search=' + encodeURIComponent(query).replace(/%20/g, '+') + '&page=' + page;
    }
    if (cat) {
      var base = cat.type === 'slug' ? HOST + '/categories/' + cat.value + '?o=' + sort : HOST + '/video?c=' + cat.value + '&o=' + sort;
      return base + '&page=' + page;
    }
    return HOST + '/video?o=' + sort + '&page=' + page;
  }

  function parseList(html) {
    var doc = new DOMParser().parseFromString(html, 'text/html');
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
      var title = (tEl && (tEl.getAttribute('title') || tEl.textContent)) || a.getAttribute('title') || '';

      var img = li.querySelector('img');
      var thumb = '';
      if (img) {
        thumb = img.getAttribute('data-mediumthumb') || img.getAttribute('data-thumb_url') ||
          img.getAttribute('data-src') || img.getAttribute('src') || '';
      }
      if (thumb.indexOf('data:') === 0) thumb = '';

      if (isBlocked(title)) continue;

      var dEl = li.querySelector('.duration');
      out.push({
        key: key,
        title: trim(title),
        thumb: absUrl(thumb),
        duration: dEl ? trim(dEl.textContent) : ''
      });
    }
    out.rawCount = raw;
    return out;
  }

  // Повертає текст JSON-об'єкта, що починається з першої «{» після позиції from.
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

  function pickStreams(fv) {
    var defs = (fv && fv.mediaDefinitions) || [];
    var hls = [];
    var mp4api = '';
    for (var i = 0; i < defs.length; i++) {
      var d = defs[i];
      if (!d || !d.videoUrl) continue;
      if (d.format === 'hls') {
        var q = parseInt(d.quality, 10);
        hls.push({ q: isNaN(q) ? 0 : q, url: absUrl(d.videoUrl) });
      } else if (d.format === 'mp4') {
        mp4api = absUrl(d.videoUrl);
      }
    }
    hls.sort(function (a, b) { return b.q - a.q; });
    return { hls: hls, mp4api: mp4api };
  }

  if (window.__PHUB_TEST_MODE__) {
    window.__PHUB_TEST__ = { extractJsonFrom: extractJsonFrom, parseFlashvars: parseFlashvars, pickStreams: pickStreams, listUrl: listUrl, parseCategories: parseCategories, isBlocked: isBlocked, proxify: proxify };
  }

  /* ───────────── відтворення ───────────── */

  // Потоки йдуть через проксі: посилання на відео часто прив'язані до IP.
  function streamUrl(url) {
    return proxify(url);
  }

  function startPlayer(item, list) {
    // list: [{q:1080, url:'...'}] від найкращої до найгіршої
    var best = list[0];
    var quality = {};
    for (var i = 0; i < list.length; i++) {
      quality[(list[i].q ? list[i].q + 'p' : 'auto') + (quality[list[i].q + 'p'] ? '_' + i : '')] = streamUrl(list[i].url);
    }
    try {
      Lampa.Player.play({ url: streamUrl(best.url), title: item.title || 'PornHub', quality: quality });
    } catch (e) {
      noty('PornHub: не вдалося запустити плеєр (' + (e && e.message) + ')');
    }
  }

  function playItem(item) {
    noty('PornHub: завантаження відео…');
    var page = HOST + '/view_video.php?viewkey=' + encodeURIComponent(item.key);
    httpGet(page, function (html) {
      var fv = parseFlashvars(html);
      if (!fv) { noty('PornHub: на сторінці немає даних відео (змінився формат сайту або вхід заблоковано)'); return; }
      var s = pickStreams(fv);
      if (s.hls.length) { startPlayer(item, s.hls); return; }
      if (s.mp4api) {
        httpGet(s.mp4api, function (json) {
          var arr = [];
          try { arr = JSON.parse(json); } catch (e) { }
          var list = [];
          for (var i = 0; i < arr.length; i++) {
            if (arr[i] && arr[i].videoUrl) {
              var q = parseInt(arr[i].quality, 10);
              list.push({ q: isNaN(q) ? 0 : q, url: absUrl(arr[i].videoUrl) });
            }
          }
          list.sort(function (a, b) { return b.q - a.q; });
          if (list.length) startPlayer(item, list);
          else noty('PornHub: немає доступних потоків');
        }, function (err) { noty('PornHub: помилка (' + err + ')'); });
        return;
      }
      noty('PornHub: немає доступних потоків');
    }, function (err) {
      noty('PornHub: помилка (' + err + ')');
    });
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
    var query = object.query || '';
    var sort = object.sort || 'cm';
    var cat = null;
    var active = false;

    function sortTitle() {
      for (var i = 0; i < SORTS.length; i++) if (SORTS[i].value === sort) return SORTS[i].title;
      return SORTS[0].title;
    }

    function button(text, fn) {
      var b = $('<div class="simple-button selector"></div>').text(text);
      b.on('hover:enter', fn);
      return b;
    }

    // Lampa задає висоту прокручуваного блоку через клас layer--wheight (scroll.minus()).
    // Без цього блок росте за вміст і нижче екрана нічого не прокручується.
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
      head.append(button('Пошук', function () {
        Lampa.Input.edit({ free: true, title: 'Пошук', nosave: true, value: query }, function (val) {
          if (val) { query = String(val); cat = null; reload(); }
          else refocus();
        });
      }));
      head.append(button('Категорії: ' + (cat ? cat.title : 'усі'), function () {
        noty('PornHub: завантаження категорій…');
        loadCategories(function (cats) {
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
        for (var i = 0; i < SORTS.length; i++) {
          items.push({ title: SORTS[i].title, value: SORTS[i].value, selected: SORTS[i].value === sort });
        }
        Lampa.Select.show({
          title: 'Сортування',
          items: items,
          onSelect: function (a) { query = ''; sort = a.value; reload(); },
          onBack: function () { refocus(); }
        });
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
      httpGet(listUrl(sort, query, page, cat), function (text) {
        loading = false;
        var list = [];
        try { list = parseList(text); } catch (e) { }
        if (!list.length && list.rawCount > 0 && page < 60) {
          // усі відео сторінки відфільтровано — одразу беремо наступну
          loadMore(first);
          return;
        }
        if (!list.length) {
          ended = true;
          if (first) message('Нічого не знайдено (або сайт повернув сторінку в іншому форматі).');
        } else {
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
        page--;
        if (first) {
          message('Не вдалося завантажити список (' + err + ').');
          self.activity.loader(false);
          self.activity.toggle();
          refocus();
        } else {
          noty('PornHub: не вдалося підвантажити (' + err + ')');
        }
      });
    }

    function reload() {
      grid.empty();
      last = null;
      count = 0;
      page = 0;
      ended = false;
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

  /* ───────────── стилі, меню, налаштування ───────────── */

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
    Lampa.Activity.push({ url: '', title: 'PornHub', component: COMPONENT, page: 1, sort: 'cm' });
  }

  function addMenuItem() {
    if (window.$ && $('.menu .menu__item[data-action="phub"]').length) return;
    var item = $(
      '<li class="menu__item selector" data-action="phub">' +
        '<div class="menu__ico"><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M10 8.5L16 12L10 15.5Z" fill="currentColor"/></svg></div>' +
        '<div class="menu__text">PornHub</div>' +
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
      noty('PornHub: помилка запуску плагіна — ' + (e && e.message));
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
