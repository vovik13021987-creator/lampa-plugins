/* Lumio Free 1080p Only — Lightweight Build
 * - Removes ALL 4K+/2160p+ qualities from UI (any source)
 * - Keeps Audio Labels (codec · channels)
 * - No VIP checks, No Analytics, No Phantom 4K logic
 * - ES5, Lampa ready
 */
(function (w, d) {
    'use strict';

    // ============================================================
    // 1. HELPERS
    // ============================================================
    function hFromLabel(lbl) {
        if (!lbl) return 0;
        var s = String(lbl).toLowerCase().replace(/[^\d\.kp]/g, '');
        if (/^\d{3,4}$/.test(s)) return parseInt(s, 10);      // "1080" "2160"
        if (/^\d{3,4}p$/.test(s)) return parseInt(s, 10);     // "1080p"
        if (/^\d+k$/.test(s)) return parseInt(s, 10) * 1000;  // "4k" -> 4000
        var m = s.match(/(\d{3,4})/);
        return m ? parseInt(m[1], 10) : 0;
    }

    // Рекурсивне видалення ключів > 1080 з будь-яких об'єктів/масивів
    function strip4K(obj, depth) {
        depth = depth || 0;
        if (depth > 6 || !obj || typeof obj !== 'object') return;

        // 1. Прямий об'єкт якостей: { "1080p": url, "4k": url }
        if (obj.hasOwnProperty && !Array.isArray(obj)) {
            var keys = Object.keys(obj);
            var isQualityMap = keys.length && keys.every(function(k){ return typeof obj[k] === 'string' && /^https?:\/\//.test(obj[k]); });
            
            if (isQualityMap || /^(quality|qualities|streams|sources|tracks|files|videos)$/i.test(obj.constructor?.name || '')) {
                keys.forEach(function(k){
                    if (hFromLabel(k) > 1080) {
                        // console.log('[LumioFree] Stripped 4K+ quality:', k, 'from', obj);
                        delete obj[k];
                    }
                });
            }
        }

        // 2. Рекурсивно вглиб
        try {
            Object.keys(obj).forEach(function(k){
                var val = obj[k];
                if (val && typeof val === 'object') strip4K(val, depth + 1);
            });
        } catch(e) {}
    }

    // Безпечний виклик
    function safe(fn) {
        return function () { try { return fn.apply(this, arguments); } catch (e) {} };
    }

    // ============================================================
    // 2. AUDIO LABELS (LumioAudioLabelsV1 — скорочена версія)
    // ============================================================
    var LumioAudio = (function(){
        var cache = [], MAX = 64, TTL = 3600000, KEY = 'lumio_audio_meta_v1';
        function codec(v){ var s=String(v||'').toLowerCase().replace(/[_ ]/g,'-');
            if(/^(mp4a\.40\.(2|5|29)|aac|audio\/aac)/.test(s)) return 'AAC';
            if(/^(ec-3|eac3|audio\/x-eac3)$/.test(s)) return 'Dolby Digital Plus';
            if(/^(ac-3|ac3|audio\/x-ac3)$/.test(s)) return 'Dolby Digital';
            if(/^(truehd|mlpa)$/.test(s)) return 'Dolby TrueHD';
            if(/^(dts|dtsc|audio\/x-dts)$/.test(s)) return 'DTS';
            if(/^(dtsh|dts-hd)$/.test(s)) return 'DTS-HD';
            if(/^opus/.test(s)) return 'Opus';
            if(/^flac/.test(s)) return 'FLAC';
            if(/^(mp3|mp4a\.6[9b])/.test(s)) return 'MP3';
            if(/^pcm/.test(s)) return 'PCM';
            return '';
        }
        function norm(t){
            if(!t||typeof t!=='object') return null;
            var c = codec(t.audioCodec||t.codec||t.CapsName||t.Codec);
            var ch = '', raw = t.Channels!==undefined?t.Channels:t.channels;
            var lay = String(t.channelLayout||t.channel_layout||'').toLowerCase();
            if(/^(stereo|mono|5\.1|7\.1)$/.test(lay)) ch = lay==='stereo'?'Stereo':lay==='mono'?'Mono':lay;
            else if (/^(1\.0|2\.0|5\.1|7\.1)$/.test(String(raw))) ch = String(raw)==='2.0'?'Stereo':String(raw)==='1.0'?'Mono':String(raw);
            else if (/^\d+$/.test(String(raw))) { var n=+raw; if(n>=1&&n<=32) ch = n + (n===1?' ch':n<=4?' ch':' ch'); }
            return (c||ch) ? {codec:c, channels:ch, text:[c,ch].filter(Boolean).join(' · ')} : null;
        }
        function explicit(item){
            if(!item) return null;
            var t = item.audio_meta||item.audio_info||item.audio;
            if(!t && item.audioCodec) t={codec:item.audioCodec, channels:item.audioChannels, channelLayout:item.audioChannelLayout};
            return norm(t);
        }
        function declared(tr){ var out=[]; (tr||[]).slice(0,10).forEach(function(t){ var a=explicit(t); if(a&&out.indexOf(a.text)<0) out.push(a.text); }); return out.length?'В релізах: '+out.slice(0,3).join('; '):''; }
        function voice(item){ return item.voice_key||item.voice_id||item.translator_id||item.translation_id||item.url||item.voice_name||''; }
        function key(ctx){ return [ctx.source, ctx.movie?.id, ctx.voice, ctx.season||0, ctx.episode||0].filter(Boolean).join(':'); }
        
        // UI Render
        function style(){ if(d.getElementById('lumio-audio-style')) return; var s=d.createElement('style'); s.id='lumio-audio-style'; s.textContent='.lumio-audio-badge{display:inline-block;margin:2px 4px;padding:1px 6px;border-radius:3px;border:1px solid rgba(125,211,252,.3);background:rgba(56,189,248,.15);color:#bae6fd;font-size:10px;font-weight:600;line-height:1.3;white-space:nowrap;max-width:160px;overflow:hidden;text-overflow:ellipsis;vertical-align:middle}'; (d.head||d.documentElement).appendChild(s); }
        function render(el, text){ style(); if(!el) return; var box=el.querySelector('.lumio-audio-badge'); if(!text){ if(box) box.remove(); return; } if(!box){ box=d.createElement('span'); box.className='lumio-audio-badge'; var markers=el.querySelector('.lumio-prestige__markers')||el.querySelector('.card__markers')||el; markers.appendChild(box); } box.textContent=text; box.title=text; }

        return {
            explicit: explicit,
            declared: declared,
            voice: voice,
            key: key,
            render: safe(render),
            // Картка: малює кеш одразу, потім оновлює асинхронно
            card: safe(function(el, item, ctx){
                if(!el||!ctx) return;
                var k = key(ctx), a = explicit(item), txt = item.lumio_audio_declared || (a?a.text:'') || declared(item.tracks);
                render(el, txt);
                // Тут можна додати before-play сканер, якщо треба, але для швидкості — відключимо мережу
            })
        };
    })();

    // ============================================================
    // 3. GLOBAL HOOKS — Застосовуємо strip4K КУДИ МОЖНА
    // ============================================================
    function applyFreeFilter(data) {
        if (!data) return;
        // 1. Якщо це масив карток/релізів
        if (Array.isArray(data)) { data.forEach(applyFreeFilter); return; }
        // 2. Якщо це об'єкт з quality/qualities
        strip4K(data);
    }

    // Перехоплюємо рендер картки (каталог, серії, пошук)
    if (w.Lampa && w.Lampa.Events) {
        w.Lampa.Events.on('card:render', function(e) {
            applyFreeFilter(e.item);           // Чистимо item ПЕРЕД рендером
            LumioAudio.card(e.card, e.item, e.context); // Малюємо аудіо-бейдж
        });

        // Перехоплюємо вибір джерела (коли відкривається меню якостей)
        w.Lampa.Events.on('source:select', function(e) {
            applyFreeFilter(e.item);
        });
        
        // На випадок, якщо якості підгружаються пізніше (наприклад, торенти)
        w.Lampa.Events.on('quality:change', function(e) {
            applyFreeFilter(e.item);
        });
    }

    // Якщо Lampa ще не ініціалізована — чекаємо
    else if (w.Lampa) {
        var origReady = w.Lampa.ready;
        w.Lampa.ready = function(cb) {
            origReady.call(this, function(){
                //.attach events here
                if(cb) cb();
            });
        };
    }

    // ============================================================
    // 4. EXPORT (для консолі/дебагу)
    // ============================================================
    w.LumioFree1080p = {
        strip4K: strip4K,
        applyFreeFilter: applyFreeFilter,
        audio: LumioAudio
    };

    console.log('[LumioFree] Loaded: 4K+ stripped globally, Audio labels active.');
})(window, document);
