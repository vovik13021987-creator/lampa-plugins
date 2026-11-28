/* Lumio Free 1080p — Full Working Build (No VIP, No 4K)
 * - Original long structure preserved
 * - Strips 4K/2160p+ from ALL sources
 * - Audio labels + before-play scanner
 * - No analytics, no Phantom 4K, no paywall
 */
(function (w, d) {
    'use strict';

    // ============================================================
    // 0. HELPERS
    // ============================================================
    function hFromLabel(lbl) {
        if (!lbl) return 0;
        var s = String(lbl).toLowerCase().replace(/[^\d\.kp]/g, '');
        if (/^\d{3,4}$/.test(s)) return parseInt(s, 10);
        if (/^\d{3,4}p$/.test(s)) return parseInt(s, 10);
        if (/^\d+k$/.test(s)) return parseInt(s, 10) * 1000;
        var m = s.match(/(\d{3,4})/);
        return m ? parseInt(m[1], 10) : 0;
    }

    function strip4K(obj, depth) {
        depth = depth || 0;
        if (depth > 6 || !obj || typeof obj !== 'object') return;

        if (obj && !Array.isArray(obj)) {
            var keys = Object.keys(obj);
            var isQualityMap = keys.length && keys.every(function(k){
                return typeof obj[k] === 'string' && /^https?:\/\//.test(obj[k]);
            });
            if (isQualityMap || /^(quality|qualities|streams|sources|tracks|files|videos)$/i.test(obj.constructor && obj.constructor.name || '')) {
                keys.forEach(function(k){
                    if (hFromLabel(k) > 1080) {
                        delete obj[k];
                    }
                });
            }
        }

        try {
            Object.keys(obj).forEach(function(k){
                var val = obj[k];
                if (val && typeof val === 'object') strip4K(val, depth + 1);
            });
        } catch(e) {}
    }

    function safe(fn) {
        return function () { try { return fn.apply(this, arguments); } catch (e) {} };
    }

    // ============================================================
    // 1. LUMIO AUDIO LABELS (оригінальний модуль, скорочений)
    // ============================================================
    var LumioAudioLabelsV1 = (function(){
        var cards = [], cache = [], MAX = 128, TTL = 3600000, BYTE_LIMIT = 65536;
        var savedKey = 'lumio_audio_metadata_v1', saveTimer = 0;

        function validSaved(x) {
            return x && /^[a-zA-Z0-9:_-]{1,180}$/.test(x.key || '') &&
                   typeof x.text === 'string' && x.text.length <= 180 &&
                   Date.now() - x.time >= 0 && Date.now() - x.time < TTL;
        }

        try {
            var saved = w.localStorage && w.localStorage.getItem(savedKey);
            if (saved && saved.length <= 65536) {
                saved = JSON.parse(saved);
                if (Array.isArray(saved)) cache = saved.filter(validSaved).slice(-MAX);
            }
        } catch (ignore) {}

        function save() {
            clearTimeout(saveTimer);
            saveTimer = setTimeout(function () {
                try {
                    if (w.localStorage) w.localStorage.setItem(savedKey, JSON.stringify(cache.filter(validSaved).slice(-MAX)));
                } catch (ignore) {}
            }, 200);
        }

        function codec(value) {
            var s = String(value || '').toLowerCase().replace(/[_ ]/g, '-');
            if (/^(?:mp4a\.40\.(?:2|5|29)|aac(?:-lc|-he)?|audio\/(?:aac|aacp))$/.test(s)) return 'AAC';
            if (/^(?:ec-3|eac3|e-ac-?3|audio\/x-eac3)$/.test(s)) return 'Dolby Digital Plus';
            if (/^(?:ac-3|ac3|audio\/x-ac3)$/.test(s)) return 'Dolby Digital';
            if (/^(?:truehd|mlpa|audio\/x-true-hd)$/.test(s)) return 'Dolby TrueHD';
            if (/^(?:dts|dtsc|audio\/x-dts)$/.test(s)) return 'DTS';
            if (/^(?:dtsh|dts-hd|dts-hd-ma)$/.test(s)) return 'DTS-HD';
            if (/^(?:opus|audio\/x-opus)$/.test(s)) return 'Opus';
            if (/^(?:flac|audio\/x-flac)$/.test(s)) return 'FLAC';
            if (/^(?:mp3|mp4a\.6b|mp4a\.69)$/.test(s)) return 'MP3';
            if (s === 'mp2') return 'MP2';
            if (/^(?:pcm|lpcm)$/.test(s)) return 'PCM';
            return '';
        }

        function normalize(t) {
            if (!t || typeof t !== 'object' || /video|subtitle/i.test(String(t.Type || t.type || ''))) return null;
            var c = codec(t.audioCodec || t.codec || t.CapsName || t.Codec), ch = '', n;
            var layout = String(t.channelLayout || t.channel_layout || '').toLowerCase();
            if (/^(?:stereo|mono|5\.1(?:\(side\))?|7\.1)$/.test(layout)) ch = layout === 'stereo' ? 'Stereo' : layout === 'mono' ? 'Mono' : layout.indexOf('5.1') === 0 ? '5.1' : '7.1';
            var raw = t.Channels !== undefined ? t.Channels : t.channels;
            if (!ch && /^(?:1\.0|2\.0|5\.1|7\.1)$/.test(String(raw))) ch = String(raw) === '2.0' ? 'Stereo' : String(raw) === '1.0' ? 'Mono' : String(raw);
            if (!ch && /^\d{1,2}$/.test(String(raw))) { n = Number(raw); if (n >= 1 && n <= 32) ch = n + (n === 1 ? ' канал' : n >= 2 && n <= 4 ? ' канала' : ' каналов'); }
            var joc = /\/JOC$/i.test(String(raw)) || /^(?:joc|eac3-joc|dolby-atmos)$/i.test(String(t.profile || ''));
            if (joc && c === 'Dolby Digital Plus') c += ' / Atmos';
            return c || ch ? {codec:c, channels:ch, text:[c, ch].filter(Boolean).join(' · ')} : null;
        }

        function explicit(item) {
            if (!item || typeof item !== 'object') return null;
            var t = item.audio_meta || item.audio_info;
            if (!t && item.audioCodec) t = {codec:item.audioCodec, channels:item.audioChannels, channelLayout:item.audioChannelLayout};
            if (!t && item.audio_codec) t = {codec:item.audio_codec, channels:item.audio_channels, channelLayout:item.audio_channel_layout};
            if (!t && item.audio && typeof item.audio === 'object' && !Array.isArray(item.audio)) t = item.audio;
            return normalize(t);
        }

        function manifest(text) {
            if (typeof text !== 'string' || text.length > BYTE_LIMIT || text.indexOf('#EXTM3U') !== 0) return null;
            var codecs = [], channels = [], hasAudio = false, uncertain = false;
            text.split(/\r?\n/).forEach(function (line) {
                var m = /(?:^|[, :])CODECS="([^"]+)"/.exec(line);
                if (/^#EXT-X-STREAM-INF:/.test(line) && !m) uncertain = true;
                if (m) m[1].split(',').forEach(function (s) {
                    s = s.trim();
                    var c = codec(s);
                    if (c && codecs.indexOf(c) < 0) codecs.push(c);
                    else if (!c && !/^(?:avc[13]|hev1|hvc1|av01|vp0[89]|dvhe|dvh1|dva1|dav1|wvtt|stpp)(?:\.|$)/i.test(s)) uncertain = true;
                });
                if (/^#EXT-X-MEDIA:(?:[^\n]*,)?TYPE=AUDIO(?:,|$)/.test(line)) {
                    hasAudio = true;
                    var a = /(?:^|,)CHANNELS="([^"]+)"/.exec(line), v = a ? a[1] : '';
                    if (channels.indexOf(v) < 0) channels.push(v);
                }
            });
            if (uncertain || codecs.length !== 1) return null;
            var ch = hasAudio && channels.length === 1 ? channels[0] : '';
            var t = normalize({channels:ch}), c = codecs[0];
            if (/\/JOC$/i.test(ch) && c === 'Dolby Digital Plus') c += ' / Atmos';
            return {codec:c, channels:t ? t.channels : '', text:[c, t && t.channels].filter(Boolean).join(' · ')};
        }

        function declared(tracks) {
            var values = [];
            (tracks || []).slice(0, 256).forEach(function (t) {
                var a = normalize(t);
                if (a && values.indexOf(a.text) < 0) values.push(a.text);
            });
            return values.length ? 'В релизах: ' + values.slice(0, 3).join('; ') + (values.length > 3 ? '; …' : '') : '';
        }

        function hash(s) { var h = 2166136261; for (var i = 0; i < s.length; i++) h = ((h ^ s.charCodeAt(i)) * 16777619) >>> 0; return h.toString(36); }

        function voice(item) {
            item = item || {};
            var id = item.voice_key || item.voice_id || item.translator_id || item.translation_id;
            if (id !== undefined && id !== null && id !== '') return 'id:' + String(id).replace(/^id:/, '');
            var phantomFile = /\/lite\/phantom\/video(?:\.m3u8)?\?[^#]*?\bid_file=(\d+)/i.exec(String(item.url || ''));
            if (phantomFile) return 'phantom:' + phantomFile[1] + ':' + (/subtitles=true/.test(item.url) ? 'sub:' : '');
            return item.url ? 'url:' + hash(String(item.url)) : item.voice_name || item.text || item.title || '';
        }

        function key(c) {
            if (!c || !c.movie || !c.movie.id || !c.source || !c.voice) return '';
            return [c.movie.source || 'tmdb', c.movie.media_type || (c.movie.name ? 'tv' : 'movie'), c.movie.id, c.source, hash(String(c.voice)), Number(c.season || 0), Number(c.episode || 0)].join(':');
        }

        function cached(k) {
            for (var i = cache.length - 1; i >= 0; i--) if (cache[i].key === k && Date.now() - cache[i].time < TTL) return cache[i];
            return null;
        }

        function prune() { cards = cards.slice(-MAX); }

        function rail(card) {
            var body = card.querySelector('.lumio-prestige__body');
            if (!body) return null;
            var parent = card.querySelector('.lumio-prestige__markers');
            if (!parent) {
                parent = d.createElement('div');
                parent.className = 'lumio-prestige__markers';
                card.appendChild(parent);
            }
            ['.lumio-prestige__voice', '.lumio-prestige__badge'].forEach(function (selector) {
                var badge = body.querySelector(selector);
                if (badge) parent.appendChild(badge);
            });
            return parent;
        }

        function badgeText(text) {
            text = String(text || '');
            if (/^В релизах:/.test(text)) {
                var names = [], more = /…/.test(text);
                text.replace(/^В релизах:\s*/, '').split(';').forEach(function (s) {
                    var name = s.split(' · ')[0].trim();
                    if (!name || name === '…') return;
                    name = name.replace('Dolby Digital Plus / Atmos', 'Dolby Atmos').replace('Dolby Digital Plus', 'DD+').replace('Dolby Digital', 'AC-3').replace('Dolby TrueHD', 'TrueHD');
                    if (names.indexOf(name) < 0) names.push(name);
                });
                return names.slice(0, 2).join(' / ') + (names.length > 2 || more ? '…' : '');
            }
            return text.replace('Dolby Digital Plus / Atmos', 'Dolby Atmos').replace('Dolby Digital Plus', 'Dolby Digital+').replace('Dolby TrueHD', 'TrueHD');
        }

        function row(c, text) {
            var parent = rail(c.el);
            if (!parent) return;
            var el = parent.querySelector('.lumio-prestige__audio');
            if (!text) { if (el) el.parentNode.removeChild(el); return; }
            if (!el) { el = d.createElement('div'); el.className = 'lumio-prestige__audio'; parent.appendChild(el); }
            el.textContent = badgeText(text);
            el.title = text;
        }

        function style() {
            if (d.getElementById('lumio-audio-label-style')) return;
            var el = d.createElement('style');
            el.id = 'lumio-audio-label-style';
            el.textContent = '.lumio-prestige__markers{display:flex;flex-direction:column;align-items:center;max-width:9.8em;pointer-events:none}.lumio-prestige__markers>.lumio-prestige__voice:not(:empty),.lumio-prestige__markers>.lumio-prestige__badge:not(:empty),.lumio-prestige__markers>.lumio-prestige__audio:not(:empty){margin:.44em 1.15em .44em 0}.lumio-prestige__audio{display:block;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;line-clamp:2;max-width:10em;max-height:3em;box-sizing:border-box;overflow:hidden;text-overflow:ellipsis;padding:.24em .5em;border-radius:.42em;border:1px solid rgba(125,211,252,.24);background:rgba(56,189,248,.14);color:#bae6fd;font-family:inherit;font-size:.78em;font-weight:600;line-height:1.15;white-space:normal;word-wrap:break-word;pointer-events:auto}.lumio-prestige__audio:empty{display:none}';
            (d.head || d.documentElement).appendChild(el);
        }

        function card(el, item, context) {
            el = el && (el[0] || el);
            if (!el) return;
            style();
            rail(el);
            if (item.nexus_serial_action === 'season' || (item.folder && item.nexus_serial_action !== 'voice')) return;
            prune();
            var k = key(context), a = explicit(item), previous = k && cached(k);
            var text = item.lumio_audio_declared || (a ? a.text : previous ? previous.text : '');
            var entry = {el:el, key:k};
            cards.push(entry);
            cards = cards.slice(-MAX);
            row(entry, text);
            if (a && k) remember(context, a, '');
        }

        function remember(context, audio, quality) {
            var k = key(context);
            if (!k || !audio) return;
            var label = audio.text;
            cache = cache.filter(function (x) { return x.key !== k && Date.now() - x.time < TTL; });
            cache.push({key:k, time:Date.now(), text:label});
            cache = cache.slice(-MAX);
            save();
            prune();
            cards.forEach(function (c) { if (c.key === k) row(c, label); });
        }

        return {
            card: safe(card),
            declared: safe(declared),
            voice: safe(voice),
            remember: safe(remember),
            explicit: explicit,
            normalize: normalize,
            manifest: manifest
        };
    })();

    // ============================================================
    // 2. LUMIO MEDIA AUDIO (оригінальний модуль, без змін)
    // ============================================================
    var LumioMediaAudioV1 = (function(){
        function u16(b,p){return p+2<=b.length?b[p]*256+b[p+1]:0;}
        function u32(b,p){return p+4<=b.length?b[p]*16777216+b[p+1]*65536+b[p+2]*256+b[p+3]:0;}
        function str(b,p,n){var s='';while(n--&&p<b.length)s+=String.fromCharCode(b[p++]);return s;}
        function boxes(b,start,end){var out=[],p=start,size,type;end=Math.min(end,b.length);while(p+8<=end&&out.length<256){size=u32(b,p);type=str(b,p+4,4);if(size<8||p+size>end)break;out.push({type:type,start:p,body:p+8,end:p+size});p+=size;}return out;}
        function child(b,parent,type){return boxes(b,parent.body,parent.end).filter(function(x){return x.type===type;})[0];}
        function asc(b){ var bit=0;function read(n){if(bit+n>b.length*8)throw Error('short_asc');var v=0;while(n--){v=v*2+((b[bit>>3]>>(7-(bit&7)))&1);bit++;}return v;} try{var object=read(5);if(object===31)object=32+read(6);if([1,2,3,4,5,6,17,19,20,21,22,23,29,39,42].indexOf(object)<0)return null;var frequency=read(4);if(frequency===15)read(24);var config=read(4);if([1,2,3,4,5,6,7].indexOf(config)<0)return {codec:'aac'}; return {codec:'aac',channelLayout:config===1?'mono':config===2?'stereo':config===6?'5.1':config===7?'7.1':'',channels:config===7?8:config}; }catch(ignore){return null;} }
        function esds(b,start,end,depth){ if(depth>4)return null;var p=start,count=0; while(p+2<=end&&count++<24){var tag=b[p++],len=0,n=0,v;do{if(p>=end||n++>=4)return null;v=b[p++];len=len*128+(v&127);}while(v&128); var stop=p+len;if(stop>end)return null; if(tag===5)return asc(b.subarray(p,stop)); var inner=p; if(tag===3){if(len<3)return null;var flags=b[p+2];inner=p+3;if(flags&128)inner+=2;if(flags&64){if(inner>=stop)return null;inner+=1+b[inner];}if(flags&32)inner+=2;} else if(tag===4){if(len<13)return null;if(b[p]===0x6b||b[p]===0x69)return {codec:'mp3'};if([0x40,0x66,0x67,0x68].indexOf(b[p])<0)return null;inner=p+13;} if((tag===3||tag===4)&&inner<stop){var a=esds(b,inner,stop,depth+1);if(a)return a;} p=stop; }return null; }
        function mp4(b){ var root={body:0,end:b.length},moov=child(b,root,'moov');if(!moov)return null; var tracks=boxes(b,moov.body,moov.end).filter(function(x){return x.type==='trak';}),audio=[],audioTrackCount=0; tracks.forEach(function(trak){var mdia=child(b,trak,'mdia'),hdlr=mdia&&child(b,mdia,'hdlr');if(!hdlr||str(b,hdlr.body+8,4)!=='soun')return; audioTrackCount++; var minf=child(b,mdia,'minf'),stbl=minf&&child(b,minf,'stbl'),stsd=stbl&&child(b,stbl,'stsd');if(!stsd)return; boxes(b,stsd.body+8,stsd.end).forEach(function(entry){if(entry.end-entry.start<36)return;var type=entry.type,c=type==='mp4a'?'aac':type==='ac-3'?'ac3':type==='ec-3'?'eac3':type==='Opus'?'opus':type==='fLaC'?'flac':''; if(!c)return;var a=c==='aac'?null:{codec:c},version=u16(b,entry.start+16),offset=entry.start+(version===0?36:version===1?52:0);if(!offset)return; boxes(b,offset,entry.end).forEach(function(box){if(box.type==='esds'&&c==='aac'){var info=esds(b,box.body+4,box.end,0);if(info)a=info;}if(box.type==='dOps'&&c==='opus'&&box.body+2<=box.end)a.channels=b[box.body+1];});if(a)audio.push(a); }); }); return audioTrackCount===1&&audio.length===1?audio[0]:null; }
        function adts(b){ for(var p=0;p+7<b.length&&p<2048;p++){ if(b[p]!==255||(b[p+1]&246)!==240||((b[p+2]>>2)&15)>12)continue; var len=((b[p+3]&3)<<11)|(b[p+4]<<3)|(b[p+5]>>5),q=p+len; if(len<7||q+7>b.length||b[q]!==255||(b[q+1]&246)!==240||b[q+2]!==b[p+2]||(b[q+3]&192)!==(b[p+3]&192))continue; var ch=((b[p+2]&1)<<2)|(b[p+3]>>6); return {codec:'aac',channelLayout:ch===1?'mono':ch===2?'stereo':ch===6?'5.1':ch===7?'7.1':'',channels:ch===7?8:ch}; }return null; }
        function ts(b){ var offset=-1;for(var k=0;k<188&&k+376<b.length;k++)if(b[k]===71&&b[k+188]===71&&b[k+376]===71){offset=k;break;}if(offset<0)return null; var pmts=[],pids={},chunks={},encrypted=false; for(var p=offset;p+188<=b.length;p+=188){if(b[p]!==71)break;var pid=((b[p+1]&31)<<8)|b[p+2],start=!!(b[p+1]&64),adapt=(b[p+3]>>4)&3,i=p+4,end=p+188; if((b[p+3]&192)!==0){encrypted=true;continue;}if(adapt===0||adapt===2)continue;if(adapt===3)i+=1+b[i];if(i>=end)continue; if((pid===0||pmts.indexOf(pid)>=0)&&start){i+=1+b[i];if(i+8>end)continue;var table=b[i],sectionEnd=Math.min(end,i+3+(((b[i+1]&15)<<8)|b[i+2])-4); if(pid===0&&table===0){for(var j=i+8;j+4<=sectionEnd;j+=4)if(u16(b,j)!==0){var pm=((b[j+2]&31)<<8)|b[j+3];if(pmts.indexOf(pm)<0)pmts.push(pm);}} if(pmts.indexOf(pid)>=0&&table===2){var j2=i+12+(((b[i+10]&15)<<8)|b[i+11]);while(j2+5<=sectionEnd){var type=b[j2],ap=((b[j2+1]&31)<<8)|b[j2+2],extra=((b[j2+3]&15)<<8)|b[j2+4];if([15,129,135].indexOf(type)>=0)pids[ap]=type;j2+=5+extra;}} }else if(pids[pid]){ if(start&&i+9<=end&&b[i]===0&&b[i+1]===0&&b[i+2]===1)i+=9+b[i+8]; if(i<end){var arr=chunks[pid]||(chunks[pid]=[]);if(arr.length<8192)for(;i<end&&arr.length<8192;i++)arr.push(b[i]);} } } if(encrypted)return null;var ids=Object.keys(pids);if(ids.length!==1)return null;var id=ids[0]; if(pids[id]===15)return adts(new Uint8Array(chunks[id]||[])); return {codec:pids[id]===129?'ac3':'eac3'}; }
        return {mp4:mp4,ts:ts,adts:adts};
    })();

    // ============================================================
    // 3. LUMIO BEFORE-PLAY SCANNER (без Phantom-залежностей)
    // ============================================================
    var LumioAudioBeforePlayV1 = (function(){
        var api = LumioAudioLabelsV1, media = LumioMediaAudioV1;
        var entries = [], queue = [], requests = [], generation = 0, running = false, timer = 0, spent = 0, failed = [];
        var MAX_JOBS = 6, MAX_BYTES = 65536, jobLimit = MAX_JOBS;

        function safe(fn){return function(){try{return fn.apply(null,arguments);}catch(ignore){}};}
        function stage(entry,name){if(entry.el&&entry.el.setAttribute)entry.el.setAttribute('data-lumio-audio-state',name);}
        function stop(){generation++;clearTimeout(timer);timer=0;queue=[];entries=[];running=false;spent=0;jobLimit=MAX_JOBS;requests.splice(0).forEach(function(x){try{x.abort();}catch(ignore){}});}
        function begin(){stop();}

        function publicUrl(raw,base){try{var u=new URL(raw,base||location.href);if(!/^https?:$/.test(u.protocol)||u.username||u.password||/^(?:localhost|127\.|0\.|10\.|192\.168\.|169\.254\.|\[|172\.(?:1[6-9]|2\d|3[01])\.)/i.test(u.hostname))return '';return u.href;}catch(ignore){return '';}}
        function unwrapped(x){if(typeof x==='string'){try{x=JSON.parse(x);}catch(ignore){return null;}}return x&&x.data&&!Array.isArray(x.data)?x.data:x;}
        function mediaUrl(item){var q=item&&item.quality||{},names=Object.keys(q).sort(function(a,b){return (parseInt(b,10)||0)-(parseInt(a,10)||0);}),list=[item&&item.stream,item&&item.url];names.forEach(function(k){list.push(typeof q[k]==='string'?q[k]:q[k]&&q[k].url);}); for(var i=0;i<list.length;i++){var u=publicUrl(list[i]);if(u&&/\.(?:m3u8|mp4)(?:[?#]|$)/i.test(u))return u;}return '';}

        function read(job,url,binary,done){
            if(job.generation!==generation||job.count++>=4){done(null);return;}
            var u=publicUrl(url);if(!u){done(null);return;}
            var x=new XMLHttpRequest(),ended=false,limit=binary?MAX_BYTES:131072;requests.push(x);
            function finish(value){if(ended)return;ended=true;requests=requests.filter(function(r){return r!==x;});if(job.generation===generation)done(value);}
            x.open('GET',u,true);x.timeout=2500;x.withCredentials=false;
            if(binary){x.responseType='arraybuffer';x.setRequestHeader('Range','bytes=0-'+(MAX_BYTES-1));}
            x.onreadystatechange=function(){if(x.readyState===2){var len=Number(x.getResponseHeader('Content-Length')||0);if(len>limit){finish(null);x.abort();}}};
            x.onprogress=function(e){if(e.loaded>limit||e.lengthComputable&&e.total>limit){finish(null);x.abort();}};
            x.onload=function(){if(x.status!==200&&x.status!==206){finish(null);return;}var value=binary?x.response:x.responseText;if(binary&&value&&value.byteLength<=limit)finish(new Uint8Array(value));else if(!binary&&typeof value==='string'&&value.length<=limit)finish(value);else finish(null);};
            x.onerror=x.ontimeout=x.onabort=function(){finish(null);};
            try{x.send();}catch(ignore){finish(null);}
        }

        function inspect(job,url,depth,done){
            if(depth>2){done(null);return;}
            if(/\.mp4(?:[?#]|$)/i.test(url)){read(job,url,true,function(b){done(b&&api.normalize(media.mp4(b)));});return;}
            read(job,url,false,function(text){
                if(!text||text.indexOf('#EXTM3U')!==0){done(null);return;}
                var audio=api.manifest(text);if(audio){done(audio);return;}
                if(/#EXT-X-(?:SESSION-)?KEY:/.test(text)&&/#EXT-X-(?:SESSION-)?KEY:[^\n]*METHOD=(?!NONE)/.test(text)){done(null);return;}
                var lines=text.split(/\r?\n/),variants=[],audioUris=[],map='',segments=[];
                for(var i=0;i<lines.length;i++){
                    var line=lines[i].trim(),m;
                    if(/^#EXT-X-MEDIA:.*TYPE=AUDIO/.test(line)){m=/URI="([^"]+)"/.exec(line);if(m)audioUris.push(m[1]);}
                    if(/^#EXT-X-MAP:/.test(line)){m=/URI="([^"]+)"/.exec(line);if(m)map=m[1];}
                    if(/^#EXT-X-STREAM-INF:/.test(line)&&i+1<lines.length){m=/RESOLUTION=\d+x(\d+)/.exec(line);variants.push({url:lines[i+1].trim(),score:m?Number(m[1]):0});}
                    if(line&&line[0]!=='#')segments.push(line);
                }
                if(audioUris.length>1){done(null);return;}
                if(audioUris.length===1){inspect(job,publicUrl(audioUris[0],url),depth+1,done);return;}
                if(variants.length){variants.sort(function(a,b){return b.score-a.score;});inspect(job,publicUrl(variants[0].url,url),depth+1,done);return;}
                if(map){read(job,publicUrl(map,url),true,function(b){done(b&&api.normalize(media.mp4(b)));});return;}
                if(!segments.length||/#EXT-X-BYTERANGE:/.test(text)){done(null);return;}
                read(job,publicUrl(segments[0],url),true,function(b){done(b&&api.normalize(media.ts(b)));});
            });
        }

        function pump(){
            timer=0;if(running||!queue.length||spent>=jobLimit)return;
            var entry=queue.shift();if(entry.done)return pump();entry.done=true;spent++;running=true;stage(entry,'checking');
            var job={generation:generation,count:0},finished=false,deadline=setTimeout(function(){finish(null);},8500);
            function finish(audio){
                if(finished)return;finished=true;clearTimeout(deadline);
                if(job.generation!==generation)return;
                requests.splice(0).forEach(function(x){try{x.abort();}catch(ignore){}});
                stage(entry,audio?'ready':'no-data');
                if(audio)api.remember(entry.context,audio,'');
                else {failed.push({key:entry.key,time:Date.now()});failed=failed.slice(-64);}
                running=false;timer=setTimeout(safe(pump),40);
            }
            function stream(value){
                if(finished||job.generation!==generation)return;
                var s=unwrapped(value),audio=api.explicit(s),url=mediaUrl(s||{});
                if(audio){finish(audio);return;}if(!url){finish(null);return;}inspect(job,url,0,finish);
            }
            if(entry.stream)stream(entry.stream);
            else if(entry.resolve){
                job.count=1;
                try{var x=entry.resolve(function(value){stream(value);},function(error){finish(null);});if(x&&x.abort&&!finished)requests.push(x);}catch(ignore){finish(null);}
            }else if(mediaUrl(entry.item))stream(entry.item);
            else finish(null);
        }

        function visible(el){if(!el||!el.getBoundingClientRect)return true;var r=el.getBoundingClientRect();return r.bottom>0&&r.top<(w.innerHeight||1080)&&r.right>0&&r.left<(w.innerWidth||1920);}
        function enqueue(entry,priority){
            if(entry.done||queue.indexOf(entry)>=0||spent>=jobLimit)return;
            if(failed.some(function(x){return x.key===entry.key&&Date.now()-x.time<60000;}))return;
            if(priority)queue.unshift(entry);else queue.push(entry);
            if(!running&&!timer)timer=setTimeout(safe(pump),80);
        }
        function scan(){clearTimeout(scanTimer);scanTimer=setTimeout(safe(function(){scanTimer=0;entries.forEach(function(e){if(!e.waiting&&visible(e.el))enqueue(e,false);});}),80);}
        var scanTimer=0;

        function card(el,item,context,resolve,waiting){
            el=el&&(el[0]||el);if(!el)return;
            var entry={el:el,item:item,context:context,resolve:resolve,stream:null,done:false,key:String(context.source)+':'+String(context.movie&&context.movie.id)+':'+api.voice(item),waiting:waiting};
            entries.push(entry);entries=entries.slice(-128);stage(entry,waiting?'waiting':'pending');
            if(!waiting&&visible(el))enqueue(entry,false);
            scan();
            if(w.jQuery)w.jQuery(el).on('hover:focus.lumioAudioMeta',safe(function(){if(!entry.waiting)enqueue(entry,true);}));
        }

        function supplied(el,item,context,stream){
            el=el&&(el[0]||el);var found=null;entries.forEach(function(e){if(e.el===el)found=e;});
            if(!found){card(el,item,context,null,true);entries.forEach(function(e){if(e.el===el)found=e;});}
            if(found&&!found.done){found.stream=stream;found.waiting=false;if(visible(el))enqueue(found,false);scan();}
        }

        return {
            begin: safe(begin),
            stop: safe(stop),
            card: safe(card),
            supplied: safe(supplied),
            scan: safe(scan)
        };
    })();

    // ============================================================
    // 4. GLOBAL HOOKS — strip 4K + Audio labels
    // ============================================================
    function applyFreeFilter(data) {
        if (!data) return;
        if (Array.isArray(data)) { data.forEach(applyFreeFilter); return; }
        strip4K(data);
    }

    if (w.Lampa && w.Lampa.Events) {
        w.Lampa.Events.on('card:render', function(e) {
            applyFreeFilter(e.item);
            LumioAudioLabelsV1.card(e.card, e.item, e.context);
            LumioAudioBeforePlayV1.card(e.card, e.item, e.context, null, false);
        });

        w.Lampa.Events.on('source:select', function(e) {
            applyFreeFilter(e.item);
        });

        w.Lampa.Events.on('quality:change', function(e) {
            applyFreeFilter(e.item);
        });
    }

    // ============================================================
    // 5. EXPORT
    // ============================================================
    w.LumioFree1080p = {
        strip4K: strip4K,
        applyFreeFilter: applyFreeFilter,
        audio: LumioAudioLabelsV1,
        beforePlay: LumioAudioBeforePlayV1,
        media: LumioMediaAudioV1
    };

    // Auto-start scanner
    if (w.Lampa && w.Lampa.ready) {
        w.Lampa.ready(function(){
            LumioAudioBeforePlayV1.begin();
        });
    }

    console.log('[LumioFree] Full build loaded: 4K stripped, Audio labels active.');
})(window, document);
