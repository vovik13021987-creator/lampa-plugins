(function () {
    'use strict';

    if (window.lampa_multi_balancer_v2) return;
    window.lampa_multi_balancer_v2 = true;

    var SOURCES = [
        {
            id: 'online_mod',
            name: 'Online Mod (HDRezka, Filmix, Kinobase, Lumex, Collaps)',
            url: 'https://nb557.github.io/plugins/online_mod.js',
            active: true
        },
        {
            id: 'bwa_prestige',
            name: 'BWA Prestige (Collaps, HDVB, Alloha, Kinotochka)',
            url: 'https://bwa.to/plugins/prestige.js',
            active: false
        },
        {
            id: 'bwa_ua',
            name: 'BWA UA (Українські джерела)',
            url: 'https://bwa.to/plugins/ua.js',
            active: false
        },
        {
            id: 'modss',
            name: 'Modss / Lampa Stream',
            url: 'https://lampa.stream/modss',
            active: false
        },
        {
            id: 'showy',
            name: 'Showy Online',
            url: 'https://showy.online/m.js',
            active: false
        },
        {
            id: 'amikdn',
            name: 'Amikdn Online Pack',
            url: 'https://amikdn.github.io/online.js',
            active: false
        },
        {
            id: 'bdvburik',
            name: 'Bdvburik Online',
            url: 'https://bdvburik.github.io/online.js',
            active: false
        }
    ];

    function storageKey(id) {
        return 'mb2_src_' + id;
    }

    function isEnabled(src) {
        try {
            if (window.Lampa && Lampa.Storage) {
                var val = Lampa.Storage.get(storageKey(src.id), null);
                if (val !== null && val !== undefined) {
                    return val === true || val === 'true';
                }
            }
        } catch (e) {}
        return !!src.active;
    }

    function loadScript(url) {
        return new Promise(function (resolve) {
            try {
                if (document.querySelector('script[data-mb2="' + url + '"]')) {
                    resolve();
                    return;
                }
                var script = document.createElement('script');
                script.src = url;
                script.async = true;
                script.setAttribute('data-mb2', url);
                script.onload = function () { resolve(); };
                script.onerror = function () {
                    console.warn('MB2: помилка завантаження ' + url);
                    resolve();
                };
                (document.head || document.documentElement).appendChild(script);
            } catch (e) {
                resolve();
            }
        });
    }

    function loadSources() {
        var activeUrls = SOURCES.filter(isEnabled).map(function (s) { return s.url; });
        if (!activeUrls.length) return;

        if (window.Lampa && Lampa.Utils && typeof Lampa.Utils.putScriptAsync === 'function') {
            Lampa.Utils.putScriptAsync(activeUrls, function () {
                console.log('MB2: завантажено джерел:', activeUrls.length);
            });
        } else {
            activeUrls.reduce(function (p, url) {
                return p.then(function () { return loadScript(url); });
            }, Promise.resolve());
        }
    }

    function registerSettings() {
        if (!window.Lampa || !Lampa.SettingsApi) return;

        Lampa.SettingsApi.addComponent({
            component: 'mb2_settings',
            name: 'Онлайн Балансери',
            icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="5 3 19 12 5 21 5 3"></polygon></svg>'
        });

        Lampa.SettingsApi.addParam({
            component: 'mb2_settings',
            param: { name: 'mb2_hint', type: 'title' },
            field: { name: 'Вмикайте 1–2 плагіни одночасно (після зміни перезапустіть Lampa)' }
        });

        SOURCES.forEach(function (src) {
            Lampa.SettingsApi.addParam({
                component: 'mb2_settings',
                param: {
                    name: storageKey(src.id),
                    type: 'trigger',
                    default: src.active
                },
                field: {
                    name: src.name,
                    description: src.url
                }
            });
        });
    }

    function boot() {
        registerSettings();
        loadSources();
    }

    if (window.appready) {
        boot();
    } else if (window.Lampa && Lampa.Listener) {
        Lampa.Listener.follow('app', function (e) {
            if (e.type === 'ready') boot();
        });
    }
})();
