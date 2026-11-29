(function () {
    'use strict';

    if (window.multi_balancer_plugin_loaded) return;
    window.multi_balancer_plugin_loaded = true;

    // Список 20 популярних джерел та збірок балансерів для Lampa
    var SOURCES = [
        { id: 'online_mod', name: 'Online Mod (HDRezka, Filmix, Kinobase, Lumex)', url: 'https://nb557.github.io/plugins/online_mod.js', active: true },
        { id: 'modss', name: 'Modss / Lampa Stream (Мульти-балансер)', url: 'http://lampa.stream/modss', active: true },
        { id: 'bwa_prestige', name: 'BWA Prestige (Collaps, HDVB, Alloha, Kinotochka)', url: 'https://bwa.to/plugins/prestige.js', active: true },
        { id: 'bwa_rc', name: 'BWA RC (Резервна гілка балансерів)', url: 'https://bwa.to/rc', active: false },
        { id: 'showy', name: 'Showy (Онлайн балансер)', url: 'http://showy.online/m.js', active: true },
        { id: 'skaz_onlines', name: 'Skaz Onlines (Збірка балансерів)', url: 'http://skaz.tv/onlines.js', active: false },
        { id: 'skaz_vcdn', name: 'Skaz VCDN (VideoCDN потоки)', url: 'http://skaz.tv/vcdn.js', active: false },
        { id: 'smotret24', name: 'Smotret24 (FullHD без реєстрації)', url: 'http://smotret24.ru/online.js', active: true },
        { id: 'kinobase', name: 'Kinobase / Kinoplay', url: 'https://kinoplay.top/online.js', active: false },
        { id: 'rezka_direct', name: 'HDRezka Direct Mod', url: 'https://lampaplugins.github.io/store/rezka.js', active: false },
        { id: 'filmix_mod', name: 'Filmix Mod', url: 'https://lampaplugins.github.io/store/filmix.js', active: false },
        { id: 'collaps_mod', name: 'Collaps / Kodik', url: 'https://bwa.to/plugins/collaps.js', active: false },
        { id: 'lumex_mod', name: 'Lumex / VideoCDN', url: 'https://bwa.to/plugins/lumex.js', active: false },
        { id: 'tsarea', name: 'TSArea Online (Збірка джерел)', url: 'http://tsarea.tv/online.js', active: false },
        { id: 'lampa_mx', name: 'Lampa MX Online', url: 'http://lampa.mx/online.js', active: false },
        { id: 'cub_online', name: 'CUB Online Stream', url: 'http://cub.red/plugin/online', active: false },
        { id: 'free_online', name: 'Free Online Pack (Збірний)', url: 'https://amikdn.github.io/online.js', active: false },
        { id: 'uakino', name: 'UAKino / Eneyida (Українські джерела)', url: 'https://bwa.to/plugins/ua.js', active: true },
        { id: 'anime_pack', name: 'Kodik / Anilibria (Аніме та серіали)', url: 'https://bwa.to/plugins/anime.js', active: false },
        { id: 'reserve_pack', name: 'Резервний мульти-балансер', url: 'https://bdvburik.github.io/online.js', active: false }
    ];

    function getStorageKey(id) {
        return 'mb_source_' + id;
    }

    function isSourceEnabled(source) {
        var val = Lampa.Storage.get(getStorageKey(source.id), null);
        if (val === null) return source.active;
        return val === true || val === 'true';
    }

    // Завантаження активних джерел
    function loadActiveSources() {
        var urlsToLoad = [];
        SOURCES.forEach(function (src) {
            if (isSourceEnabled(src)) {
                urlsToLoad.push(src.url);
            }
        });

        if (urlsToLoad.length > 0 && Lampa.Utils && Lampa.Utils.putScriptAsync) {
            Lampa.Utils.putScriptAsync(urlsToLoad, function () {
                console.log('MultiBalancer: завантажено джерел — ' + urlsToLoad.length);
            });
        }
    }

    // Додавання меню в Налаштування Lampa
    function addSettings() {
        if (!Lampa.SettingsApi) return;

        Lampa.SettingsApi.addComponent({
            component: 'multi_balancer',
            name: 'Топ-20 Балансерів',
            icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="5 3 19 12 5 21 5 3"></polygon></svg>'
        });

        Lampa.SettingsApi.addParam({
            component: 'multi_balancer',
            param: {
                name: 'mb_info',
                type: 'title'
            },
            field: {
                name: 'Увімкніть потрібні джерела (перезапустіть Lampa після змін)'
            }
        });

        SOURCES.forEach(function (src) {
            Lampa.SettingsApi.addParam({
                component: 'multi_balancer',
                param: {
                    name: getStorageKey(src.id),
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

    function init() {
        addSettings();
        loadActiveSources();
    }

    if (window.appready) {
        init();
    } else {
        Lampa.Listener.follow('app', function (e) {
            if (e.type === 'ready') init();
        });
    }
})();
