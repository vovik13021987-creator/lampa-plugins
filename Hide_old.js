(function () {
    'use strict';

    // Ховати фільми й серіали, випущені раніше цього року
    var MIN_YEAR = 1990;

    function oldOn() {
        var v = Lampa.Storage.get('hide_old', 'true');
        return v === true || v === 'true';
    }

    function looksLikeMovie(v) {
        return v && typeof v === 'object' && v.id &&
            (v.title || v.name || v.original_title || v.original_name);
    }

    function fromValue(v) {
        if (looksLikeMovie(v)) return v;
        if (v && typeof v === 'object') {
            var sub = [v.data, v.card_data, v.item, v.card, v.movie];
            for (var i = 0; i < sub.length; i++) if (looksLikeMovie(sub[i])) return sub[i];
        }
        return null;
    }

    function cardData(el) {
        if (!el) return null;
        var found = null, k;
        try {
            var jd = $(el).data() || {};
            for (k in jd) { found = fromValue(jd[k]); if (found) return found; }
        } catch (e) {}
        for (k in el) {
            try { found = fromValue(el[k]); if (found) return found; } catch (e) {}
        }
        return null;
    }

    function isOld(d) {
        var date = d.release_date || d.first_air_date || '';
        var y = parseInt(String(date).slice(0, 4), 10);
        return !isNaN(y) && y > 0 && y < MIN_YEAR;
    }

    function sweep() {
        if (!oldOn()) return;
        $('.card').each(function () {
            var d = cardData(this);
            if (d && isOld(d)) $(this).remove();
        });
    }

    try {
        Lampa.SettingsApi.addParam({
            component: 'more',
            param: { name: 'hide_old', type: 'trigger', default: true },
            field: {
                name: 'Ховати старі фільми',
                description: 'Випущені раніше ' + MIN_YEAR + ' року'
            },
            onChange: function () { sweep(); }
        });
    } catch (e) {}

    var timer;
    function init() {
        new MutationObserver(function () {
            clearTimeout(timer);
            timer = setTimeout(sweep, 100);
        }).observe(document.body, { childList: true, subtree: true });
        sweep();
        setInterval(sweep, 1500);
    }

    if (window.appready) init();
    else Lampa.Listener.follow('app', function (e) { if (e.type === 'ready') init(); });
})();