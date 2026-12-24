/**
 * JiraSearch.js — «Поиск в Jira»: пресеты JQL, поиск по слову или номеру задачи,
 * избранное, вставка ссылки в поле «Ссылка на Jira» задачи CRM, Support Tab +1.
 *
 * Ответ issueNav/issueTable — HTML-таблица внутри JSON: читаем её построчно (parseRows),
 * прежний разбор регулярными выражениями (parseLegacy) — запасной.
 */
(function () {
    'use strict';

    const JIRA = 'https://jira.skyeng.link';
    const PAGE_SIZE = 50;
    const FAV_KEY = 'jiraFavsV2';           // новое избранное: [{id, key, title}]
    const LEGACY_FAV_KEY = 'bugsarray';     // старое: массив HTML-строк (не удаляется)
    const RECENT_KEY = 'jiraRecentQueries'; // история поисковых запросов
    const RECENT_MAX = 8;
    const HELP_URL = 'https://confluence.skyeng.link/pages/viewpage.action?pageId=316713627#id-%F0%9F%A7%A9%D0%A0%D0%B0%D1%81%D1%88%D0%B8%D1%80%D0%B5%D0%BD%D0%B8%D0%B5CRMHelper-%F0%9F%94%8E%D0%9F%D0%BE%D0%B8%D1%81%D0%BA%D0%B2Jira';

    /* ---------- JQL ---------- */

    const escapeJql = (s) => String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
    const textClause = (t) => (t ? ` AND text ~ "${escapeJql(t)}"` : '');

    const PRESETS = [
        { id: 'defaultQuery', icon: 'list', label: 'Основной', jql: (t) => `issuetype in (Bug, Task) AND status != closed AND Reports > 0${textClause(t)} ORDER BY updated` },
        { id: 'ZBPQuery', icon: 'bugoff', label: 'Zero Bug', jql: (t) => `issuetype in (Bug, Task) AND status = closed AND resolution in ("Won't Fix", "Won't Do") AND Reports >= 0 AND created >= 2022-01-01${textClause(t)} ORDER BY updated` },
        { id: 'freshQuery', icon: 'spark', label: 'Свежие', jql: (t) => `issuetype in (Bug, Task) AND status != closed AND Reports >= 0${textClause(t)} ORDER BY Created` },
        { id: 'customQuery', icon: 'code', label: 'Свой JQL', custom: true },
        { id: 'PSquery', icon: 'support', label: 'PS', jql: (t) => `project = PS${textClause(t)} ORDER BY Created` },
        { id: 'getiosbugs', icon: 'apple', label: 'iOS', runNow: true, jql: (t) => `issuetype in (Bug, Task) AND status != closed AND Reports > 0${textClause('ios')}${textClause(t)} ORDER BY updated` },
        { id: 'getandroidbugs', icon: 'phone', label: 'Android', runNow: true, jql: (t) => `issuetype in (Bug, Task) AND status != closed AND Reports > 0${textClause('android')}${textClause(t)} ORDER BY updated` },
        { id: 'favouriteBugs', icon: 'star', label: 'Избранное', favourites: true }
    ];
    // Иконки вкладок: один размер, одна толщина линии, у каждой свой цвет.
    const PRESET_ICONS = {
        list: ['#8fb4ff', '<path d="M9 6h11M9 12h11M9 18h11"/><path d="M4.5 6h.01M4.5 12h.01M4.5 18h.01" stroke-width="3"/>'],
        bugoff: ['#f07a7e', '<path d="M8.5 7.5a3.5 3.5 0 0 1 7 0"/><rect x="7" y="7.5" width="10" height="12.5" rx="5"/><path d="M7 11.5L3.5 9.5M7 15H3M8 18l-3.5 2.5M17 11.5l3.5-2M17 15h4M16 18l3.5 2.5M3.5 3.5l17 17"/>'],
        spark: ['#4fd69a', '<path d="M11 4l1.9 5.1L18 11l-5.1 1.9L11 18l-1.9-5.1L4 11l5.1-1.9z"/><path d="M19 3v4M17 5h4M19.5 17.5v3M18 19h3"/>'],
        code: ['#a99cff', '<path d="M8.5 6.5L3 12l5.5 5.5M15.5 6.5L21 12l-5.5 5.5"/>'],
        support: ['#f2a65a', '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3.8"/><path d="M5.7 5.7l3.6 3.6M14.7 14.7l3.6 3.6M18.3 5.7l-3.6 3.6M9.3 14.7l-3.6 3.6"/>'],
        apple: ['#e6ebf2', '<path d="M12 7.5c-1.6-1-3-1.3-4.3-.9C5.300 7.300 4 9.600 4 12.300 4 16.500 6.700 21 9.400 21c1 0 1.600-.5 2.600-.5s1.600.5 2.600.5c2.700 0 5.400-4.500 5.400-8.700 0-2.700-1.300-5-3.700-5.700-1.300-.4-2.700-.1-4.300.9z"/><path d="M12 7.500c0-2.300 1-4 3-5"/>'],
        phone: ['#a5d84a', '<rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M12 18h.01" stroke-width="2.800"/>'],
        star: ['#f5c84c', '<path d="M12 3.2l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 17l-5.4 2.9 1.1-6.1-4.5-4.2 6.1-.8z"/>']
    };
    const presetIcon = (name) => {
        const [color, paths] = PRESET_ICONS[name];
        return `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
    };
    const presetById = new Map(PRESETS.map((p) => [p.id, p]));

    /* ---------- Разметка ---------- */

    const html = `
        ${crmWinHeader({
            icon: '🔎',
            title: 'Поиск в Jira',
            tools: '<span class="crm-pill" id="searchjiratknstatus" title="Вход в Jira">проверка…</span>' +
                   crmToolButton('RefreshJiraStatus', crmIcon('refresh', 15), 'Проверить вход в Jira') +
                   crmToolButton('ClearJiraData', crmIcon('clear', 15), 'Очистить результаты') +
                   crmToolButton('jirainstr', crmIcon('help', 15), 'Инструкция'),
            closeId: 'hideMej'
        })}
        <div class="crm-body">
            <div class="jira-tabs" id="control_jira_search" role="tablist">
                ${PRESETS.map((p) => `<button type="button" id="${p.id}" role="tab">${presetIcon(p.icon)}<span>${p.label}</span></button>`).join('')}
            </div>

            <div id="fields_jira_search" style="margin-top:10px">
                <div class="crm-input-group">
                    <input class="crm-input" id="testJira" placeholder="Слово для поиска или номер задачи (PS-1234)" autocomplete="off">
                    <button type="button" class="crm-btn crm-btn-primary" id="getJiraTasks" title="Enter — найти. Номер задачи открывает её карточку">Найти</button>
                </div>
                <div class="jira-under">
                    <div class="crm-recent crm-hidden" id="jiraRecent"></div>
                    <button type="button" class="jira-jql-toggle" id="jiraJqlToggle" aria-expanded="false" aria-controls="JQLquery"></button>
                </div>
                <textarea class="crm-textarea is-mono crm-hidden" id="JQLquery" rows="3" style="margin-top:8px" placeholder="JQL-запрос. Ctrl+Enter — найти" aria-label="JQL-запрос" spellcheck="false" title="Правка запроса переключает на «Свой JQL»"></textarea>
            </div>

            <div id="jira_tasks_box" style="margin-top:12px">
                <div class="jira-list" id="issuetable"></div>
                <div class="jira-list crm-hidden" id="favouriteissuetable"></div>
                <div class="crm-hint" id="foundIssuesAmount" style="margin-top:6px"></div>
                <div class="jira-pages" id="pagesSwitcher"></div>
            </div>
        </div>`;

    createWindowCRM('AF_Jira', 'winTopJira', 'winLeftJira', html);
    const win = document.getElementById('AF_Jira');
    win.style.width = '700px';
    hideWindowOnDoubleClick('AF_Jira');
    hideWindowOnClick('AF_Jira', 'hideMej');

    const $ = (id) => document.getElementById(id);
    const els = {
        jql: $('JQLquery'),
        text: $('testJira'),
        go: $('getJiraTasks'),
        list: $('issuetable'),
        favList: $('favouriteissuetable'),
        amount: $('foundIssuesAmount'),
        pages: $('pagesSwitcher'),
        fields: $('fields_jira_search'),
        token: $('searchjiratknstatus'),
        jqlToggle: $('jiraJqlToggle')
    };

    let activePreset = 'defaultQuery';
    let searchSeq = 0;
    let openedKey = ''; // задача, открытая по номеру из поля поиска

    /* ---------- Избранное ---------- */

    function migrateLegacyFavs() {
        let legacy;
        try { legacy = JSON.parse(localStorage.getItem(LEGACY_FAV_KEY) || '[]'); } catch (_) { legacy = []; }
        if (!Array.isArray(legacy)) return [];
        const parser = new DOMParser();
        return legacy.map((htmlStr) => {
            const doc = parser.parseFromString(String(htmlStr), 'text/html');
            const a = doc.querySelector('a[name="favbugs"], a');
            const idEl = doc.querySelector('[name="favissuemassive"]');
            const href = a ? a.getAttribute('href') || '' : '';
            const keyMatch = href.match(/browse\/([A-Z][A-Z0-9]+-\d+)/i);
            const text = a ? a.textContent.replace(/\s+/g, ' ').trim() : '';
            return {
                id: idEl ? idEl.textContent.trim() : '',
                key: keyMatch ? keyMatch[1] : '',
                title: text.replace(/^[A-Z][A-Z0-9]+-\d+\s*[–-]\s*/i, '')
            };
        }).filter((f) => f.key);
    }

    function loadFavs() {
        const raw = localStorage.getItem(FAV_KEY);
        if (raw === null) {
            const migrated = migrateLegacyFavs();
            localStorage.setItem(FAV_KEY, JSON.stringify(migrated));
            return migrated;
        }
        try {
            const parsed = JSON.parse(raw);
            return Array.isArray(parsed) ? parsed.filter((f) => f && f.key) : [];
        } catch (_) {
            return [];
        }
    }

    let favs = loadFavs();
    const saveFavs = () => localStorage.setItem(FAV_KEY, JSON.stringify(favs));
    const isFav = (key) => favs.some((f) => f.key === key);

    function toggleFav(item) {
        const remove = isFav(item.key);
        favs = loadFavs(); // список могла изменить другая вкладка
        if (remove) {
            favs = favs.filter((f) => f.key !== item.key);
            crmToast(`${item.key} убрана из избранного`, 'info', { duration: 1800 });
        } else {
            if (!isFav(item.key)) favs.push({ id: item.id, key: item.key, title: item.title });
            crmToast(`${item.key} в избранном`, 'success', { duration: 1800 });
        }
        saveFavs();
        syncFavs();
    }

    /** Звёзды в результатах и список «Избранное» — по текущему favs. */
    function syncFavs() {
        document.querySelectorAll('#AF_Jira .jira-row')
            .forEach((row) => row.querySelector('.jira-fav')?.classList.toggle('is-on', isFav(row.dataset.key)));
        if (activePreset === 'favouriteBugs') renderFavs();
    }

    // Избранное или историю изменили в другой вкладке
    window.addEventListener('storage', (e) => {
        if (e.key === FAV_KEY) { favs = loadFavs(); syncFavs(); }
        else if (e.key === RECENT_KEY) { recent = loadRecent(); renderRecent(); }
    });

    /* ---------- История запросов ---------- */

    function loadRecent() {
        try {
            const parsed = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
            return Array.isArray(parsed) ? parsed.filter((q) => typeof q === 'string' && q.trim()).slice(0, RECENT_MAX) : [];
        } catch (_) { return []; }
    }

    let recent = loadRecent();

    function saveRecent() {
        localStorage.setItem(RECENT_KEY, JSON.stringify(recent));
    }

    /** Запоминает запрос и обновляет чипы. */
    function addRecent(query) {
        const q = String(query || '').trim();
        if (q.length < 2) return; // «ДЗ» и подобные короткие запросы тоже запоминаем
        recent = [q, ...loadRecent().filter((x) => x !== q)].slice(0, RECENT_MAX);
        saveRecent();
        renderRecent();
    }

    function renderRecent() {
        const box = document.getElementById('jiraRecent');
        if (!recent.length) {
            box.classList.add('crm-hidden');
            box.innerHTML = '';
            return;
        }
        box.classList.remove('crm-hidden');
        box.innerHTML =
            '<span class="crm-recent-label">Недавние:</span>' +
            recent.map((q) => `<button type="button" class="crm-recent-chip" data-q="${crmEsc(q)}" title="Повторить поиск">${crmEsc(q)}</button>`).join('');
    }

    document.getElementById('jiraRecent').addEventListener('click', (e) => {
        const chip = e.target.closest('.crm-recent-chip');
        if (!chip) return;
        els.text.value = chip.dataset.q;
        if (presetById.get(activePreset)?.custom) selectPreset('defaultQuery'); // в «Своём JQL» слово не участвует
        search();
    });

    /* ---------- Отрисовка ---------- */

    const PRIORITY_COLORS = { blocker: 'var(--crm-bad)', critical: 'var(--crm-warn)', major: 'var(--crm-accent)', minor: '#8aa0b8', trivial: 'var(--crm-text-3)' };

    function highlight(text, query) {
        const q = String(query || '').trim();
        if (q.length < 2) return crmEsc(text);
        // Делим исходный текст и экранируем части: иначе «amp» нашлось бы внутри &amp;
        const re = new RegExp(`(${q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi');
        return String(text).split(re)
            .map((part, i) => (i % 2 ? `<mark class="crm-hit">${crmEsc(part)}</mark>` : crmEsc(part))).join('');
    }

    function rowHtml(item, query) {
        const priName = item.pic ? item.pic.split('/').pop().replace('.svg', '').toLowerCase() : '';
        const color = PRIORITY_COLORS[priName] || 'var(--crm-text-3)';
        return `
            <div class="jira-row" data-key="${crmEsc(item.key)}" data-id="${crmEsc(item.id || '')}" data-title="${crmEsc(item.title)}" style="--jira-pri:${color}">
                ${item.pic ? `<img data-src="${crmEsc(item.pic)}" alt="" title="${crmEsc(priName)}">` : ''}
                ${item.count !== undefined ? `<span class="crm-pill jira-count" title="Support Tab">${crmEsc(item.count)}</span>` : ''}
                <a class="jira-title" href="${JIRA}/browse/${encodeURIComponent(item.key)}" target="_blank" rel="noopener" title="${crmEsc(item.title)}">
                    <span class="jira-key">${crmEsc(item.key)}</span>${highlight(item.title, query)}
                </a>
                <span class="jira-actions">
                    <button type="button" class="crm-icon-btn" data-act="insert" title="Вставить ссылку в поле «Ссылка на Jira» задачи" aria-label="Вставить ссылку">${crmIcon('insert', 15)}</button>
                    ${item.id ? `<button type="button" class="crm-icon-btn" data-act="plus" title="Support Tab +1" aria-label="Support Tab +1">+1</button>` : ''}
                    <button type="button" class="crm-icon-btn jira-fav ${isFav(item.key) ? 'is-on' : ''}" data-act="fav" title="Избранное" aria-label="Избранное">${crmIcon('star', 15)}</button>
                </span>
            </div>`;
    }

    /* Иконки приоритетов лежат за авторизацией Jira — грузим через bg.js и кэшируем. */
    const priorityCache = new Map();

    function loadPriorityIcons(root) {
        root.querySelectorAll('img[data-src]').forEach((img) => {
            const url = img.dataset.src;
            if (!priorityCache.has(url)) {
                priorityCache.set(url, crmRequest(url, { method: 'GET', credentials: 'include' })
                    .then((svg) => `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(svg)))}`)
                    .catch(() => ''));
            }
            priorityCache.get(url).then((src) => { if (src) img.src = src; });
        });
    }

    function renderFavs() {
        els.favList.innerHTML = favs.length
            ? favs.map((f) => rowHtml(f, '')).join('')
            : `<div class="crm-empty">В избранном пусто. Нажмите ${crmIcon('star', 13)} у задачи в результатах поиска.</div>`;
    }

    function renderPages(total, start) {
        const pages = Math.ceil(total / PAGE_SIZE);
        if (pages <= 1) { els.pages.innerHTML = ''; return; }
        const current = Math.floor(start / PAGE_SIZE);
        // Первая, последняя и соседние с текущей: у широкого запроса страниц бывают сотни
        let prev = -1;
        els.pages.innerHTML = Array.from({ length: pages }, (_, i) => i)
            .filter((i) => i === 0 || i === pages - 1 || Math.abs(i - current) <= 2)
            .map((i) => {
                const gap = i - prev > 1 ? '<span class="crm-label">…</span>' : '';
                prev = i;
                return `${gap}<button type="button" class="crm-btn crm-btn-sm ${i === current ? 'is-active' : ''}" data-start="${i * PAGE_SIZE}">${i + 1}</button>`;
            }).join('');
    }

    /* ---------- Пресеты ---------- */

    function currentJql() {
        const preset = presetById.get(activePreset);
        if (!preset || preset.custom || preset.favourites) return els.jql.value.trim();
        return preset.jql(els.text.value.trim());
    }

    /* Текст запроса нужен редко — спрятан под кнопкой. В «Своём JQL» он виден всегда. */
    const JQL_OPEN_KEY = 'jiraJqlOpen';
    let jqlOpen = localStorage.getItem(JQL_OPEN_KEY) === '1';

    function syncJql() {
        const custom = !!presetById.get(activePreset)?.custom;
        const open = custom || jqlOpen;
        els.jql.classList.toggle('crm-hidden', !open);
        els.jqlToggle.classList.toggle('crm-hidden', custom);
        els.jqlToggle.textContent = open ? 'Скрыть JQL' : 'Показать JQL';
        els.jqlToggle.setAttribute('aria-expanded', String(open));
    }

    els.jqlToggle.onclick = () => {
        jqlOpen = !jqlOpen;
        try { localStorage.setItem(JQL_OPEN_KEY, jqlOpen ? '1' : '0'); } catch (_) { /* не критично */ }
        syncJql();
    };

    function selectPreset(id, { run = false } = {}) {
        const preset = presetById.get(id);
        if (!preset) return;
        activePreset = id;
        document.querySelectorAll('#control_jira_search button').forEach((b) => b.classList.toggle('is-active', b.id === id));

        const showFavs = !!preset.favourites;
        els.fields.classList.toggle('crm-hidden', showFavs);
        els.list.classList.toggle('crm-hidden', showFavs);
        els.amount.classList.toggle('crm-hidden', showFavs);
        els.pages.classList.toggle('crm-hidden', showFavs);
        els.favList.classList.toggle('crm-hidden', !showFavs);
        syncJql();

        if (showFavs) {
            renderFavs();
            return;
        }
        // В поле остался номер уже открытой задачи — к новому поиску он не относится
        if (run && openedKey && els.text.value.trim().toUpperCase() === openedKey) els.text.value = '';
        if (preset.custom) {
            els.jql.value = localStorage.getItem('customquery') || '';
        } else {
            els.jql.value = currentJql();
        }
        if (run) search({ allowKey: false });
    }

    /* ---------- Поиск ---------- */

    function requestOptions(jql, start) {
        return {
            headers: {
                __amdmodulename: 'jira/issue/utils/xsrf-token-header',
                accept: '*/*',
                'x-atlassian-token': 'no-check',
                'x-requested-with': 'XMLHttpRequest'
            },
            body: `startIndex=${start}&filterId=21266&jql=${encodeURIComponent(jql)}&layoutKey=list-view`,
            method: 'POST',
            credentials: 'include'
        };
    }

    const SUPPORT_FIELD = 'customfield_15410';

    /** HTML-таблица Jira → строки {key, id, title, count, pic}. */
    function parseIssueTable(t, start) {
        return parseRows(String(t.table || '')) || parseLegacy(t, start);
    }

    /** Каждая задача — из своей строки таблицы. null — разметка незнакомая. */
    function parseRows(table) {
        // <template>: картинки не грузятся, а строки <tr> разбираются и без обёртки <table>
        const box = document.createElement('template');
        box.innerHTML = table;
        const rows = [...box.content.querySelectorAll('tr[id^="issuerow"]')];
        if (!rows.length || !box.content.querySelector(`td.${SUPPORT_FIELD}`)) return null;

        const items = rows.map((tr) => {
            // У подзадачи в ячейке первой может стоять ссылка на родителя — берём ссылку на саму задачу
            const links = [...tr.querySelectorAll('td.summary a[href*="/browse/"]')];
            const link = links.find((a) => a.getAttribute('href').split(/[?#]/)[0].endsWith(`/${tr.dataset.issuekey}`)) || links[links.length - 1];
            const key = tr.dataset.issuekey || link?.getAttribute('href').match(/browse\/([A-Z][A-Z0-9_]*-\d+)/i)?.[1] || '';
            const count = parseFloat((tr.querySelector(`td.${SUPPORT_FIELD}`)?.textContent || '').replace(/[\s,]/g, ''));
            const pic = tr.querySelector('td.priority img')?.getAttribute('src') || '';
            return {
                key,
                id: tr.getAttribute('rel') || tr.id.replace('issuerow', ''),
                title: (link?.textContent || '').replace(/\s+/g, ' ').trim(),
                count: Number.isFinite(count) ? count : 0, // пустое поле = 0
                pic: priorityIcon(pic)
            };
        });
        return items.every((x) => x.key && x.title) ? items : null;
    }

    /** Адрес иконки приоритета, если это SVG самой Jira (другие bg.js не загрузит). */
    function priorityIcon(src) {
        const url = src.startsWith('/') ? JIRA + src : src;
        return url.startsWith(`${JIRA}/images/icons/`) && url.endsWith('.svg') ? url : '';
    }

    function parseLegacy(t, start) {
        const table = String(t.table || '');
        const keys = t.issueKeys || [];
        const ids = t.issueIds || [];
        const links = (table.match(/(\w+-\d+">.*?).<\/a>/gmi) || []).filter((_, i) => i % 2 !== 0);
        const numbers = table.match(/(">.)*?([0-9]+)\n/gm) || [];
        const pics = table.match(/https:\/\/jira\.skyeng\.link\/images\/icons\/priorities\/[^"'\s]*?\.svg/gm) || [];
        const rowIds = Array.from(table.matchAll(/<tr id="issuerow(\d+)"/g), (m) => m[1]);
        const decoder = document.createElement('textarea');

        return links.map((link, i) => {
            const m = link.match(/^(\w+-\d+)">([\s\S]*)<\/a>$/);
            decoder.innerHTML = m ? m[2] : link;              // Jira отдаёт экранированный текст
            const count = parseInt(String(numbers[i] || '').replace(/\D/g, ''), 10);
            return {
                key: keys[start + i] || (m ? m[1] : ''),
                id: rowIds[i] || ids[start + i] || '',
                title: decoder.value.replace(/\s+/g, ' ').trim(),
                count: Number.isNaN(count) ? 0 : count,
                pic: pics[i] || ''
            };
        }).filter((r) => r.key);
    }

    let shown = null; // { jql, query } — запрос, результаты которого на экране

    /** Сообщение вместо списка; итоги и страницы прошлого поиска убираем. */
    function showMessage(text, isError = false) {
        shown = null;
        els.list.innerHTML = `<div class="crm-empty${isError ? ' is-error' : ''}">${crmEsc(text)}</div>`;
        els.amount.textContent = '';
        els.pages.innerHTML = '';
    }

    const LOGIN_TEXT = 'Войдите в Jira: откройте jira.skyeng.link, авторизуйтесь и повторите.';

    /** JSON из Jira. Страница вместо данных — почти всегда истёкший вход. */
    async function jiraJson(url, options) {
        const res = await crmRequestFull(url, options);
        try {
            return JSON.parse(res.text);
        } catch (_) {
            const err = new Error('Jira вернула страницу вместо данных');
            err.login = crmIsLoginPage(res) || /^\s*</.test(res.text);
            throw err;
        }
    }

    const needsLogin = (e) => !!e.login || e.status === 401 || e.status === 403;

    /** Новый поиск по полям окна. allowKey: false — номер задачи в поле искать как обычный текст. */
    function search({ allowKey = true } = {}) {
        const query = els.text.value.trim();

        const custom = !!presetById.get(activePreset)?.custom;

        // Номер задачи — сразу открываем её карточку. В «Своём JQL» поле с текстом не участвует.
        if (allowKey && !custom && /^[A-Za-z][A-Za-z0-9]+-\d+$/.test(query)) {
            quickOpen(query.toUpperCase());
            return;
        }

        const jql = currentJql();
        if (!jql) {
            crmToast('Введите JQL-запрос', 'warning');
            return;
        }
        if (!custom) els.jql.value = jql;
        runSearch({ jql, query: custom ? '' : query }, 0);
    }

    /** Страница результатов. Листание передаёт сюда запрос с экрана, а не то, что сейчас в полях. */
    async function runSearch(request, start) {
        const { jql, query } = request;
        const seq = ++searchSeq;
        crmSetBusy(els.go, true);
        els.list.innerHTML = '<div class="crm-loading"><span class="crm-spinner"></span>Ищу задачи…</div>';

        try {
            const res = await jiraJson(`${JIRA}/rest/issueNav/1/issueTable`, requestOptions(jql, start));
            if (seq !== searchSeq) return;

            const t = res.issueTable || {};
            const rows = parseIssueTable(t, start);
            const total = Number.isFinite(t.total) ? t.total : (t.issueKeys || []).length;

            if (!rows.length) {
                showMessage('Задач не найдено. Попробуйте другое слово или пресет.');
                return;
            }

            shown = request;
            els.list.innerHTML = rows.map((r) => rowHtml(r, query)).join('');
            els.list.scrollTop = 0;
            loadPriorityIcons(els.list);
            els.amount.textContent = `Найдено задач: ${total}`;
            renderPages(total, start);
            addRecent(query);
        } catch (e) {
            if (seq !== searchSeq) return;
            showMessage(needsLogin(e) ? LOGIN_TEXT
                : e.status === 400 ? 'Jira не поняла запрос. Проверьте JQL.'
                    : `Поиск не выполнен: ${e.message}. Повторите попытку.`, true);
        } finally {
            if (seq === searchSeq) crmSetBusy(els.go, false);
        }
    }

    /** Задача по номеру — со Support Tab и приоритетом, чтобы работала и кнопка «+1». */
    async function quickOpen(key) {
        const seq = ++searchSeq;
        crmSetBusy(els.go, true);
        els.list.innerHTML = '<div class="crm-loading"><span class="crm-spinner"></span>Ищу задачу…</div>';
        try {
            const issue = await jiraJson(`${JIRA}/rest/api/2/issue/${encodeURIComponent(key)}?fields=summary,priority,${SUPPORT_FIELD}`,
                { method: 'GET', credentials: 'include', headers: { accept: 'application/json' } });
            if (seq !== searchSeq) return;
            const fields = issue.fields || {};
            const count = fields[SUPPORT_FIELD];
            openedKey = key;
            showMessage(''); // убираем итоги прошлого поиска
            els.list.innerHTML = rowHtml({
                key: String(issue.key || key),
                id: String(issue.id || ''),
                title: String(fields.summary || ''),
                count: count === undefined ? undefined : Number(count) || 0, // undefined — у проекта нет такого поля
                pic: priorityIcon(String(fields.priority?.iconUrl || ''))
            }, '');
            loadPriorityIcons(els.list);
        } catch (e) {
            if (seq !== searchSeq) return;
            if (e.status === 404) { // «windows-10» только похоже на номер
                crmToast(`Задачи ${key} нет или к ней нет доступа. Ищу по тексту.`, 'info');
                search({ allowKey: false });
            } else showMessage(needsLogin(e) ? LOGIN_TEXT : `Не удалось найти задачу: ${e.message}`, true);
        } finally {
            if (seq === searchSeq) crmSetBusy(els.go, false);
        }
    }

    /* ---------- Действия со строкой ---------- */

    /** Вставка ссылки в поле «Ссылка на Jira» открытой задачи CRM. */
    async function insertIntoCrm(key) {
        const url = `${JIRA}/browse/${key}`;
        const label = Array.from(document.querySelectorAll('mat-label')).find((el) => el.textContent.trim() === 'Ссылка на Jira');
        const input = label && label.closest('mat-form-field')?.querySelector('input');
        if (input) {
            const old = input.value.trim();
            if (old === url) {
                crmToast(`Ссылка на ${key} уже указана в задаче`, 'info', { duration: 2000 });
                return;
            }
            if (old && !(await crmConfirm({
                title: 'Заменить ссылку на Jira?',
                message: `Сейчас в задаче: ${old}\nБудет: ${url}`,
                okText: 'Заменить'
            }))) return;
            if (!input.isConnected) {
                crmToast('Задача в CRM обновилась, вставьте ссылку ещё раз', 'warning');
                return;
            }
            input.value = url;
            input.dispatchEvent(new Event('input', { bubbles: true }));
            input.dispatchEvent(new Event('change', { bubbles: true }));
            crmToast(`Ссылка на ${key} вставлена в задачу`, 'success', { duration: 2000 });
        } else if (await crmCopy(url)) {
            crmToast('Поле «Ссылка на Jira» не найдено — ссылка скопирована в буфер', 'info');
        } else {
            crmToast('Поле «Ссылка на Jira» не найдено, скопировать ссылку тоже не удалось', 'error');
        }
    }

    /** Форма правки задачи: { value, token }. Поле не нашлось или в нём не число — ошибка, записывать нельзя. */
    async function readSupportTab(issueId) {
        const form = await crmRequestJson(`${JIRA}/secure/AjaxIssueEditAction!default.jspa?decorator=none&issueId=${encodeURIComponent(issueId)}`, { method: 'GET', credentials: 'include' })
            .catch((e) => { throw e.status ? e : new Error('Jira не отдала форму — проверьте вход'); });

        const field = (Array.isArray(form.fields) ? form.fields : []).find((x) => x && x.id === SUPPORT_FIELD);
        const doc = new DOMParser().parseFromString(String((field && field.editHtml) || ''), 'text/html');
        const input = doc.getElementById(SUPPORT_FIELD) || doc.querySelector(`[name="${SUPPORT_FIELD}"]`);
        if (!input) throw new Error('поле Support Tab не найдено, значение не менялось');
        if (!form.atl_token) throw new Error('нет токена — войдите в Jira');

        const raw = (input.getAttribute('value') || '').replace(/\s/g, '');
        const number = /^(\d+)(?:[.,]0+)?$/.exec(raw);
        if (raw && !number) throw new Error(`в поле Support Tab не число («${raw}»), значение не менялось`);
        return { value: number ? Number(number[1]) : 0, token: form.atl_token };
    }

    /** Support Tab +1: читаем поле, сохраняем и перечитываем — успех только если Jira действительно записала. */
    async function increaseSupportTab(issueId) {
        const { value, token } = await readSupportTab(issueId);
        const next = value + 1;

        await crmRequest(`${JIRA}/secure/AjaxIssueAction.jspa?decorator=none`, {
            method: 'POST',
            headers: {
                'content-type': 'application/x-www-form-urlencoded; charset=UTF-8',
                'x-requested-with': 'XMLHttpRequest',
                'x-sitemesh-off': 'true'
            },
            body: new URLSearchParams({
                [SUPPORT_FIELD]: String(next),
                issueId: String(issueId),
                atl_token: token,
                singleFieldEdit: 'true',
                fieldsToForcePresent: SUPPORT_FIELD
            }).toString(),
            credentials: 'include'
        });

        const saved = (await readSupportTab(issueId)).value;
        if (saved < next) throw new Error(`Jira не сохранила значение (сейчас ${saved})`);
        return saved;
    }

    /* Кому сегодня уже добавляли +1 в этом браузере: { day, keys: [ключи задач] } */
    const PLUS_KEY = 'jiraPlusToday';

    function plusedToday() {
        const day = new Date().toDateString();
        try {
            const saved = JSON.parse(localStorage.getItem(PLUS_KEY) || 'null');
            if (saved && saved.day === day && Array.isArray(saved.keys)) return saved;
        } catch (_) { /* битое значение — начинаем заново */ }
        return { day, keys: [] };
    }

    function rememberPlus(key) {
        const today = plusedToday();
        if (!today.keys.includes(key)) today.keys.push(key);
        try { localStorage.setItem(PLUS_KEY, JSON.stringify(today)); } catch (_) { /* хранилище недоступно */ }
    }

    async function onRowAction(e) {
        const btn = e.target.closest('[data-act]');
        if (!btn) return;
        const row = btn.closest('.jira-row');
        const item = { key: row.dataset.key, id: row.dataset.id, title: row.dataset.title };

        if (btn.dataset.act === 'insert') insertIntoCrm(item.key);
        if (btn.dataset.act === 'fav') toggleFav(item);
        if (btn.dataset.act === 'plus') {
            if (btn.disabled) return;
            btn.disabled = true;
            try {
                if (plusedToday().keys.includes(item.key) && !(await crmConfirm({
                    title: `Ещё один +1 к ${item.key}?`,
                    message: 'Вы уже добавляли сегодня. Добавить ещё?',
                    okText: 'Добавить ещё',
                    danger: true
                }))) return;
                const value = await increaseSupportTab(item.id);
                rememberPlus(item.key);
                document.querySelectorAll(`#AF_Jira .jira-row[data-key="${CSS.escape(item.key)}"] .jira-count`)
                    .forEach((pill) => { pill.textContent = value; });
                crmToast(`Support Tab ${item.key}: ${value}`, 'success', { duration: 2500 });
            } catch (err) {
                crmToast(`Support Tab не увеличен: ${err.message}`, 'error');
            } finally {
                btn.disabled = false;
            }
        }
    }

    els.list.addEventListener('click', onRowAction);
    els.favList.addEventListener('click', onRowAction);

    /* ---------- Вход в Jira ---------- */

    async function checkToken() {
        els.token.textContent = 'проверка…';
        els.token.dataset.tone = '';
        try {
            const page = await crmRequest(`${JIRA}/`, { method: 'GET', credentials: 'include' });
            const loggedIn = /name="atlassian-token" content="[^"]*lin"/.test(page);
            els.token.textContent = loggedIn ? 'вход выполнен' : 'нет входа';
            els.token.dataset.tone = loggedIn ? 'ok' : 'bad';
            els.token.title = loggedIn ? 'Вы авторизованы в Jira' : 'Авторизуйтесь в jira.skyeng.link, иначе поиск не сработает';
        } catch (e) {
            els.token.textContent = 'нет связи';
            els.token.dataset.tone = 'bad';
            els.token.title = e.message;
        }
    }

    /* ---------- События ---------- */

    $('control_jira_search').addEventListener('click', (e) => {
        const btn = e.target.closest('button');
        if (!btn) return;
        const preset = presetById.get(btn.id);
        selectPreset(btn.id, { run: !!(preset && preset.runNow) });
    });

    els.text.addEventListener('input', () => {
        const preset = presetById.get(activePreset);
        if (preset && !preset.custom && !preset.favourites) els.jql.value = currentJql();
    });

    // Ручная правка JQL переключает на «Свой JQL» и сохраняет запрос.
    els.jql.addEventListener('input', () => {
        if (activePreset !== 'customQuery') {
            activePreset = 'customQuery';
            document.querySelectorAll('#control_jira_search button').forEach((b) => b.classList.toggle('is-active', b.id === 'customQuery'));
            syncJql();
        }
        localStorage.setItem('customquery', els.jql.value);
    });

    els.text.addEventListener('keydown', (e) => { if (e.key === 'Enter') search(); });
    els.jql.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); search(); }
    });
    els.go.addEventListener('click', () => search());
    // ПКМ по «Найти» — быстрый поиск задачи по номеру (как раньше).
    els.go.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        const q = els.text.value.trim();
        if (q) quickOpen(q.toUpperCase());
    });

    els.pages.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-start]');
        if (btn && !btn.classList.contains('is-active') && shown) runSearch(shown, Number(btn.dataset.start));
    });

    $('ClearJiraData').onclick = () => {
        searchSeq++;
        crmSetBusy(els.go, false);
        els.text.value = '';
        els.list.innerHTML = '';
        els.amount.textContent = '';
        els.pages.innerHTML = '';
        if (activePreset !== 'customQuery' && activePreset !== 'favouriteBugs') els.jql.value = currentJql();
    };
    $('RefreshJiraStatus').onclick = checkToken;
    $('jirainstr').onclick = () => window.open(HELP_URL, '_blank', 'noopener');

    $('jirafinder').onclick = () => {
        if (!crmToggleWindow(win)) return;
        checkToken();
        if (!els.jql.value) selectPreset(activePreset);
        renderRecent();
        els.text.focus();
    };

    selectPreset('defaultQuery');
    renderRecent();
})();
