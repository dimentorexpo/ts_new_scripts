// ============================================================
// ChMAF — Проверка IP: город, провайдер, часовой пояс
// Ключ ipgeolocation.io хранится в браузере, а не в коде.
// ============================================================
(function () {
    'use strict';

    const KEY_STORE = 'ipGeoKey';
    const OUTER = {
        'check-host': (ip) => `https://check-host.net/ip-info?host=${ip}`,
        ipapi: (ip) => `https://ipapi.co/${ip}/`,
        'ip-api': (ip) => `https://ip-api.com/#${ip}`
    };

    createWindow('AF_IpCheck', 'winTopIpChk', 'winLeftIpChk', `
        <div class="cx" style="--w:410px">
            ${cxHead('pin', 'Проверка IP', [['cyber-key-btn', 'key', 'Ключ сервиса ipgeolocation.io']], 'cyber-hide-btn')}
            <div class="cx-c" id="ip-key-box" hidden>
                <span>Ключ ipgeolocation.io. Вставляется один раз, хранится только в этом браузере</span>
                <div class="cx-r nw">${cxField('key', 'id="ip-key" type="password" placeholder="Ключ"')}<button type="button" class="cx-b p" id="ip-key-save">Сохранить</button></div>
            </div>
            <div class="cx-r nw">${cxField('search', 'id="cyber-ip-input-field" spellcheck="false" placeholder="IP или текст с ним"')}<button type="button" class="cx-b p" id="cyber-get-info-btn">Проверить</button></div>
            <div id="ip-result"></div>
            <div class="cx-r"><span class="cx-m cx-sm">Сверить:</span>${[['check-host', 'Check-Host'], ['ipapi', 'IPapi'], ['ip-api', 'IP-API']].map(([v, t]) => `<button type="button" class="cx-b s" data-site="${v}">${t}</button>`).join('')}</div>
        </div>`);
    hideWindowOnDoubleClick('AF_IpCheck');
    hideWindowOnClick('AF_IpCheck', 'cyber-hide-btn');

    const $ = (id) => document.getElementById(id);
    const input = $('cyber-ip-input-field');
    const guard = cxGuard();
    let last = null;
    let found = []; // все IP из вставленного текста

    /** Все IP из любого вставленного текста: «IP: 1.2.3.4», «1.2.3.4:443», IPv6. Время «12:34:56» — не IP. */
    function extractIps(raw) {
        const text = String(raw ?? '');
        const v4 = text.match(/(?<![\d.])(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)(?![\d.]*\d)/g) || [];
        const v6 = (text.match(/(?<![\w:])[0-9a-f]*:[0-9a-f:]*(?![\w:])/gi) || []).filter((x) => {
            if (!/[0-9a-f]/i.test(x)) return false;
            try { return Boolean(new URL(`http://[${x}]/`)); } catch { return false; }
        });
        return [...new Set([...v4, ...v6])];
    }

    /** Адреса домашних и служебных сетей: города у них нет. */
    const isLocal = (ip) => /^(0|10|127)\.|^192\.168\.|^169\.254\.|^172\.(1[6-9]|2\d|3[01])\.|^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(ip)
        || /^(::1?$|fe[89ab]|f[cd])/i.test(ip);
    const LOCAL_NOTE = 'Это адрес внутри домашней или рабочей сети, город по нему не узнать. Попросите внешний IP, его показывает, например, 2ip.ru';

    /** Кнопки остальных адресов, если в тексте их было несколько. */
    const otherIps = (ip) => {
        const rest = found.filter((x) => x !== ip);
        return rest.length ? `<div class="cx-r" style="padding-top:8px"><span class="cx-m cx-sm">Ещё в тексте:</span>${rest.map((x) =>
            `<button type="button" class="cx-b s" data-ip="${chmafEsc(x)}">${chmafEsc(x)}</button>`).join('')}</div>` : '';
    };
    const say = (text, ip) => { $('ip-result').innerHTML = cxEmpty(text, 'bad') + otherIps(ip); };

    /** Сдвиг от UTC в минутах прямо сейчас, с летним временем. null — не узнали. */
    function zoneMinutes(zone) {
        try {
            const now = new Date();
            const part = (timeZone) => new Date(now.toLocaleString('en-US', { timeZone }));
            return Math.round((part(zone.name) - part('UTC')) / 60000);
        } catch { /* имени пояса нет — берём число из ответа */ }
        const hours = zone.is_dst ? zone.offset_with_dst ?? zone.offset : zone.offset;
        return hours == null || !Number.isFinite(Number(hours)) ? null : Math.round(Number(hours) * 60);
    }

    /** 90 → «1 ч 30 мин» */
    const span = (minutes) => [Math.floor(minutes / 60) && `${Math.floor(minutes / 60)} ч`, minutes % 60 && `${minutes % 60} мин`].filter(Boolean).join(' ');

    const showKey = (open) => { $('ip-key-box').hidden = !open; if (open) $('ip-key').focus(); };

    function render(data) {
        const loc = data.location || data;
        const asn = data.asn && typeof data.asn === 'object' ? data.asn : { as_number: data.asn, organization: data.organization };
        const zone = data.time_zone && typeof data.time_zone === 'object' ? data.time_zone : { name: data.time_zone };
        const country = loc.country_name || '';
        const city = loc.city || loc.state_prov || '';
        const place = [city, country].filter(Boolean).join(', ') || 'Место не определено';
        const provider = asn.organization || data.isp || 'не определён';
        const shift = zoneMinutes(zone);
        const offset = shift == null ? '' : `UTC${shift < 0 ? '−' : '+'}${Math.floor(Math.abs(shift) / 60)}${shift % 60 ? `:${String(Math.abs(shift) % 60).padStart(2, '0')}` : ''}`;
        const toMoscow = shift == null ? 0 : shift - 180;
        const clock = shift == null ? '' : `Сейчас там ${new Date(Date.now() + shift * 60000).toISOString().slice(11, 16)}, ${toMoscow ? `на ${span(Math.abs(toMoscow))} ${toMoscow > 0 ? 'больше' : 'меньше'}, чем в Москве` : 'как в Москве'}`;
        last = { ip: data.ip, place, text: `IP ${data.ip}: ${place}. Провайдер: ${provider}${offset ? `. Часовой пояс ${offset}` : ''}` };
        $('ip-result').innerHTML = `<div class="cx-c">
            <div class="cx-r nw"><b class="cx-g" style="font-size:19px">${chmafEsc(place)}</b><button type="button" class="cx-sq cx-mini" id="ip-copy" title="Скопировать результат" aria-label="Скопировать результат">${cxIcon('copy')}</button></div>
            <span>${chmafEsc(provider)} <span class="cx-m">${chmafEsc(asn.as_number || '')}</span></span>
            <div class="cx-r"><span class="cx-t bl">${chmafEsc(data.ip)}</span>${offset ? `<span class="cx-t" title="${chmafEsc(zone.name || '')}">${chmafEsc(offset)}</span>` : ''}
                ${loc.state_prov && loc.state_prov !== city ? `<span class="cx-m cx-sm">${chmafEsc(loc.state_prov)}</span>` : ''}</div>
            ${clock ? `<span>${clock}</span>` : ''}</div>${otherIps(data.ip)}`;
    }

    async function check() {
        const ips = extractIps(input.value);
        const ip = ips.find((x) => !isLocal(x)) || ips[0]; // внешний адрес полезнее домашнего
        if (!(ips.length === 1 && found.includes(ip))) found = ips; // по кнопке «Ещё в тексте» список остаётся
        const isMine = guard.next();
        if (!ip) { $('ip-result').innerHTML = cxEmpty('В этом тексте нет IP-адреса', 'bad'); input.focus(); return; }
        input.value = ip;
        if (isLocal(ip)) { say(LOCAL_NOTE, ip); return; }
        const key = readLocalStorage(KEY_STORE);
        if (!key) { showKey(true); $('ip-result').innerHTML = cxEmpty('Нужен ключ сервиса. Без него работают кнопки «Сверить»'); return; }
        $('ip-result').innerHTML = chmafSkeletons(3);
        try {
            const response = await chmafBgOk({
                action: 'getFetchRequest',
                fetchURL: `https://api.ipgeolocation.io/v3/ipgeo?apiKey=${encodeURIComponent(key)}&ip=${encodeURIComponent(ip)}`,
                requestOptions: { method: 'GET' }
            });
            if (!isMine()) return;
            const data = JSON.parse(response.fetchansver);
            if (data.message) throw new Error(data.message);
            render(data);
        } catch (error) {
            if (!isMine()) return;
            const status = Number(error.message.match(/^HTTP (\d{3})/)?.[1]);
            const text = status === 429 || /exceed|limit/i.test(error.message) ? 'Лимит проверок закончился. Проверьте адрес кнопками «Сверить» ниже'
                : status === 401 || status === 403 ? 'Сервис не принял ключ. Проверьте его'
                    : status === 423 ? LOCAL_NOTE
                        : `Не удалось проверить: ${status ? `сервис ответил ошибкой ${status}` : error.message}`;
            if (text.startsWith('Сервис не принял')) showKey(true);
            say(text, ip);
        }
    }

    $('cyber-get-info-btn').addEventListener('click', check);
    input.addEventListener('keydown', (event) => { if (event.key === 'Enter') check(); });
    $('cyber-key-btn').addEventListener('click', () => showKey($('ip-key-box').hidden));
    $('ip-key-save').addEventListener('click', () => {
        const key = $('ip-key').value.trim();
        if (!key) return;
        writeLocalStorage(KEY_STORE, key);
        $('ip-key').value = '';
        showKey(false);
        if (input.value.trim()) check(); else notify('Ключ сохранён', 'success');
    });
    $('AF_IpCheck').addEventListener('click', (event) => {
        const button = event.target.closest('button');
        if (button?.id === 'ip-copy') cxCopy(last.text);
        if (button?.dataset.ip) { input.value = button.dataset.ip; check(); }
        if (button?.dataset.site) {
            const ip = extractIps(input.value)[0];
            if (ip && isLocal(ip)) notify('Это адрес домашней сети, проверять его нет смысла', 'info');
            else if (ip) window.open(OUTER[button.dataset.site](encodeURIComponent(ip)), '_blank', 'noopener,noreferrer');
            else notify('Сначала введите IP', 'info');
        }
    });
    $('ip-result').innerHTML = cxEmpty('Вставьте IP из чата');
    localStorage.removeItem('ipHistory'); // историю адресов больше не храним
})();
