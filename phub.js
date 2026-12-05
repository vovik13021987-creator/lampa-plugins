(function () {
  'use strict';

  if (window.__PHUB_SIMPLE__) return;
  window.__PHUB_SIMPLE__ = true;

  var PROXY = 'https://aged-scene-5d64.vovik13021987.workers.dev/?url=';
  var HOST = 'https://www.pornhub.com';
  var COMP = 'phub';
  var TITLE = 'PornHub';

  function pUrl(u) {
    return PROXY + encodeURIComponent(u);
  }

  function abs(u) {
    u = String(u || '');
    if (!u) return '';
    if (u.indexOf('//') === 0) return 'https:' + u;
    if (u.charAt(0) === '/') return HOST + u;
    return u;
  }

  function req(url, ok, err) {
    var x = new XMLHttpRequest();
    x.open('GET', pUrl(url), true);
    x.timeout = 20000;
    x.onreadystatechange = function () {
      if (x.readyState !== 4) return;
      if (x.status >= 200 && x.status < 300) ok(x.responseText);
      else err('HTTP ' + x.status);
    };
    x.ontimeout = function () { err('timeout'); };
    x.onerror = function () { err('network'); };
    x.send();
  }

  function parseCards(html) {
    var doc = new DOMParser().parseFromString(html, 'text/html');
    var nodes = doc.querySelectorAll('li[data-video-vkey], li.pcVideoListItem, div.videoBox');
    var out = [];
    var seen = {};
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      var a = el.querySelector('a[href*="viewkey="]');
      if (!a) continue;
      var m = /viewkey=([A-Za-z0-9]+)/.exec(a.getAttribute('href') || '');
      var key = el.getAttribute('data-video-vkey') || (m && m[1]);
      if (!key || seen[key]) continue;
      seen[key] = true;

      var tEl = el.querySelector('span.title a') || el.querySelector('.title a') || a;
      var name = String((tEl && (tEl.getAttribute('title') || tEl.textContent)) || key).replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, '');

      var img = el.querySelector('img');
      var thumb = img ? (img.getAttribute('data-mediumthumb') || img.getAttribute('data-src') || img.getAttribute('src') || '') : '';
      if (thumb.indexOf('data:') === 0) thumb = '';

      out.push({ key: key, title: name, thumb: abs(thumb) });
    }
    return out;
  }

  function extractFv(html) {
    var re = /flashvars_\d+\s*=\s*/g;
    var m;
    while ((m = re.exec(html))) {
      var start = html.indexOf('{', m.index + m[0].length - 1);
      if (start < 0) continue;
      var depth = 0, str = false, q = '', esc = false;
      for (var i = start; i < html.length; i++) {
        var c = html.charAt(i);
        if (str) {
          if (esc) esc = false;
          else if (c === '\\') esc = true;
          else if (c === q) str = false;
          continue;
        }
        if (c === '"' || c === "'") { str = true; q = c; continue; }
        if (c === '{') depth++;
        else if (c === '}') {
          depth--;
          if (depth === 0) {
            try {
              var obj = JSON.parse(html.substring(start, i + 1));
              if (obj && obj.mediaDefinitions) return obj;
            } catch (e) {}
            break;
          }
        }
      }
    }
    return null;
  }

  function playVideo(item) {
    try { Lampa.Noty.show('Завантаження...'); } catch (e) {}
    req(HOST + '/view_video.php?viewkey=' + encodeURIComponent(item.key), function (html) {
      var fv = extractFv(html);
      var defs = (fv && fv.mediaDefinitions) || [];
      var streams = [];
      var mp4Apis = [];

      for (var i = 0; i < defs.length; i++) {
        var d = defs[i];
        if (!d || !d.videoUrl) continue;
        var u = abs(d.videoUrl);
        var q = parseInt(d.quality, 10) || 0;
        if (d.format === 'hls') {
          streams.push({ q: q, url: pUrl(u), title: (q ? q + 'p ' : '') + 'HLS' });
        } else if (d.format === 'mp4') {
          if (u.indexOf('.mp4') !== -1 && u.indexOf('get_media') === -1) {
            streams.push({ q: q, url: pUrl(u), title: (q ? q + 'p ' : '') + 'MP4' });
          } else {
            mp4Apis.push({ q: q, url: u });
          }
        }
      }

      function finishPlay() {
        if (!streams.length) {
          try { Lampa.Noty.show('Немає потоків'); } catch (e) {}
          return;
        }
        streams.sort(function (a, b) { return b.q - a.q; });
        var qual = {};
        for (var i = 0; i < streams.length; i++) {
          var lbl = streams[i].title;
          if (qual[lbl]) lbl += ' #' + (i + 1);
          qual[lbl] = streams[i].url;
        }
        Lampa.Player.play({
          url: streams[0].url,
          title: item.title,
          quality: qual
        });
      }

      if (!mp4Apis.length) {
        finishPlay();
        return;
      }

      var left = mp4Apis.length;
      for (var j = 0; j < mp4Apis.length; j++) {
        (function (api) {
          req(api.url, function (json) {
            try {
              var arr = JSON.parse(json);
              for (var k = 0; k < arr.length; k++) {
                if (arr[k] && arr[k].videoUrl) {
                  var q2 = parseInt(arr[k].quality, 10) || api.q || 0;
                  streams.push({ q: q2, url: pUrl(abs(arr[k].videoUrl)), title: (q2 ? q2 + 'p ' : '') + 'MP4' });
                }
              }
            } catch (e) {}
            left--;
            if (left <= 0) finishPlay();
          }, function () {
            left--;
            if (left <= 0) finishPlay();
          });
        })(mp4Apis[j]);
      }
    }, function (err) {
      try { Lampa.Noty.show('Помилка: ' + err); } catch (e) {}
    });
  }

  function PhubView() {
    var self = this;
    var scroll = new Lampa.Scroll({ mask: true, over: true, step: 250 });
    var wrap = $('<div style="padding:3.5em 1.5em 2em;"></div>');
    var grid = $('<div style="display:flex;flex-wrap:wrap;"></div>');
    var page = 1;
    var busy = false;
    var last = null;

    function loadPage() {
      if (busy) return;
      busy = true;
      req(HOST + '/video?o=cm&page=' + page, function (html) {
        busy = false;
        var list = parseCards(html);
        for (var i = 0; i < list.length; i++) {
          (function (it) {
            var card = $('<div class="selector" style="width:25%;box-sizing:border-box;padding:0.5em;">' +
              '<div style="position:relative;padding-bottom:56.25%;background:#222;border-radius:0.5em;overflow:hidden;">' +
              (it.thumb ? '<img src="' + it.thumb + '" style="position:absolute;top:0;left:0;width:100%;height:100%;object-fit:cover;">' : '') +
              '</div>' +
              '<div style="margin-top:0.4em;font-size:0.9em;max-height:2.6em;overflow:hidden;">' + it.title + '</div>' +
              '</div>');
            card.on('hover:focus', function () {
              last = card[0];
              scroll.update(card, true);
            });
            card.on('hover:enter', function () {
              playVideo(it);
            });
            grid.append(card);
          })(list[i]);
        }
        page++;
        self.activity.loader(false);
        self.activity.toggle();
        try { Lampa.Controller.toggle('content'); } catch (e) {}
      }, function (err) {
        busy = false;
        grid.append('<div style="padding:1em;">Помилка списку: ' + err + '</div>');
        self.activity.loader(false);
        self.activity.toggle();
      });
    }

    this.create = function () {
      self.activity.loader(true);
      wrap.append(grid);
      scroll.append(wrap);
      if (typeof scroll.minus === 'function') scroll.minus();
      scroll.onEnd = loadPage;
      loadPage();
      return scroll.render();
    };

    this.start = function () {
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
    };

    this.pause = function () {};
    this.stop = function () {};
    this.back = function () { Lampa.Activity.backward(); };
    this.destroy = function () {
      try { scroll.destroy(); } catch (e) {}
    };
  }

  function addMenu() {
    if ($('.menu .menu__item[data-action="phub"]').length) return;
    var li = $('<li class="menu__item selector" data-action="phub">' +
      '<div class="menu__ico"><svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg></div>' +
      '<div class="menu__text">' + TITLE + '</div>' +
      '</li>');
    li.on('hover:enter', function () {
      Lampa.Activity.push({ url: '', title: TITLE, component: COMP, page: 1 });
    });
    $('.menu .menu__list').eq(0).append(li);
  }

  function startPlugin() {
    Lampa.Component.add(COMP, PhubView);
    addMenu();
  }

  if (window.Lampa) {
    if (window.appready) startPlugin();
    else {
      Lampa.Listener.follow('app', function (e) {
        if (e.type === 'ready') startPlugin();
      });
    }
  }
})();
