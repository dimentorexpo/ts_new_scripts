// ============================================================
// ChMAF — Проверка IP: город, провайдер, часовой пояс
// Ключ ipgeolocation.io хранится в браузере, а не в коде.
// ============================================================
(function () {
    'use strict';

    const KEY_STORE = 'ipGeoKey';
    const HISTORY_STORE = 'ipHistory';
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
            <div class="cx-li" id="ip-history"></div>
        </div>`);
    hideWindowOnDoubleClick('AF_IpCheck');
    hideWindowOnClick('AF_IpCheck', 'cyber-hide-btn');

    const $ = (id) => document.getElementById(id);
    const input = $('cyber-ip-input-field');
    const guard = cxGuard();
    let last = null;

    /** Достаёт IP из любого вставленного текста: «IP: 1.2.3.4», «1.2.3.4:443». */
    function extractIp(raw) {
        const text = String(raw ?? '');
        const v4 = text.match(/(?<![\d.])(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)(?![\d.])/);
        if (v4) return v4[0];
        return text.match(/[0-9a-f]{0,4}(?::[0-9a-f]{0,4}){2,7}/i)?.[0] || '';
    }

    const history = () => { const list = readJsonLocal(HISTORY_STORE, []); return Array.isArray(list) ? list : []; };
    function drawHistory() {
        const list = history();
        $('ip-history').innerHTML = list.length ? `<span class="cx-m cx-sm">Последние</span>${list.map((h) => `
            <button type="button" class="cx-b s" style="justify-content:flex-start" data-ip="${chmafEsc(h.ip)}"><b>${chmafEsc(h.ip)}</b><span class="cx-m cx-el">${chmafEsc(h.place)}</span></button>`).join('')}` : '';
    }

    const showKey = (open) => { $('ip-key-box').hidden = !open; if (open) $('ip-key').focus(); };

    function render(data) {
        const loc = data.location || data;
        const asn = data.asn && typeof data.asn === 'object' ? data.asn : { as_number: data.asn, organization: data.organization };
        const zone = data.time_zone && typeof data.time_zone === 'object' ? data.time_zone : { name: data.time_zone };
        const country = loc.country_name || '';
        const city = loc.city || loc.state_prov || '';
        const place = [city, country].filter(Boolean).join(', ') || 'Место не определено';
        const provider = asn.organization || data.isp || 'не определён';
        const offset = zone.offset == null ? '' : `UTC${Number(zone.offset) >= 0 ? '+' : ''}${zone.offset}`;
        last = { ip: data.ip, place, text: `IP ${data.ip}: ${place}. Провайдер: ${provider}${offset ? `. Часовой пояс ${offset}` : ''}` };
        $('ip-result').innerHTML = `<div class="cx-c">
            <div class="cx-r nw"><b class="cx-g" style="font-size:19px">${chmafEsc(place)}</b><button type="button" class="cx-sq cx-mini" id="ip-copy" title="Скопировать результат" aria-label="Скопировать результат">${cxIcon('copy')}</button></div>
            <span>${chmafEsc(provider)} <span class="cx-m">${chmafEsc(asn.as_number || '')}</span></span>
            <div class="cx-r"><span class="cx-t bl">${chmafEsc(data.ip)}</span>${offset ? `<span class="cx-t" title="${chmafEsc(zone.name || '')}">${chmafEsc(offset)}</span>` : ''}
                ${loc.state_prov && loc.state_prov !== city ? `<span class="cx-m cx-sm">${chmafEsc(loc.state_prov)}</span>` : ''}</div></div>`;
        writeLocalStorage(HISTORY_STORE, JSON.stringify([{ ip: data.ip, place }, ...history().filter((h) => h.ip !== data.ip)].slice(0, 5)));
        drawHistory();
    }

    async function check() {
        const ip = extractIp(input.value);
        const isMine = guard.next();
        if (!ip) { $('ip-result').innerHTML = cxEmpty('В этом тексте нет IP-адреса', 'bad'); input.focus(); return; }
        input.value = ip;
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
            const denied = /401|403/.test(error.message);
            if (denied) showKey(true);
            $('ip-result').innerHTML = cxEmpty(denied ? 'Сервис не принял ключ. Проверьте его' : `Не удалось проверить: ${error.message}`, 'bad');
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
            const ip = extractIp(input.value);
            if (ip) window.open(OUTER[button.dataset.site](encodeURIComponent(ip)), '_blank', 'noopener,noreferrer');
            else notify('Сначала введите IP', 'info');
        }
    });
    $('ip-result').innerHTML = cxEmpty('Вставьте IP из чата');
    drawHistory();
})();
