/**
 * Knowledge.js — «База знаний»: статьи раздела TSUP «Кейсы и их обработка» прямо в окне расширения.
 * Источник: Confluence REST через bg.js (с cookie оператора, нужен вход в Confluence).
 * Окно: разделы → кейсы → читалка с чеклистами, полнотекстовый поиск, избранное, недавние.
 * Кэш: chrome.storage.local, обновление по версиям страниц. Стили — в CSS/styles.css (.kb-*).
 */
(function () {
    'use strict';

    if (document.getElementById('AF_Knowledge')) return;

    const BASE = 'https://confluence.skyeng.link';
    const ROOT_ID = '393525274';
    const ROOT_URL = `${BASE}/pages/viewpage.action?pageId=${ROOT_ID}`;
    const CACHE_KEY = 'kbCache_v2';
    const OLD_CACHE_KEY = 'kbCache_v1';     // прежний кэш: номера кейсов по порядку в статье
    const FAV_KEY = 'kbFavorites';
    const RECENT_KEY = 'kbRecent';
    const RECHECK_MS = 10 * 60 * 1000;

    const state = {
        sections: [],            // [{id,title,version,cases:[...] }]
        byId: new Map(),         // caseId → case (+ section)
        section: null,           // id выбранного раздела | 'fav' | 'recent'
        caseId: null,
        caseChanged: false,      // открытый кейс обновился — перерисовать читалку
        person: null,            // ученик, к которому относятся отметки чеклиста
        query: '',
        loading: false,
        lastCheck: 0,
        checks: new Map(),       // caseId → Set(индексы выполненных шагов)
        favs: readList(FAV_KEY),
        recent: readList(RECENT_KEY),
        imgCache: new Map(),
    };

    function readList(key) {
        try { const v = JSON.parse(localStorage.getItem(key) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; }
    }
    function writeList(key, list) {
        try { localStorage.setItem(key, JSON.stringify(list)); } catch { /* квота */ }
    }
    const esc = crmEsc;
    const norm = (s) => String(s || '').toLocaleLowerCase('ru').replace(/ё/g, 'е');

    // ───────── Сеть ─────────
    const KB_REQ = { method: 'GET', credentials: 'include', headers: { Accept: 'application/json' } };
    // Картинки Confluence отдаёт bg.js как data: URL (с cookie), иначе <img> без входа не загрузится
    function bgFetch(url, asDataUrl = false) {
        if (!asDataUrl) return crmRequest(url, KB_REQ);
        return new Promise((resolve, reject) => {
            try {
                chrome.runtime.sendMessage({ action: 'kbFetchDataUrl', fetchURL: url }, (resp) => {
                    if (chrome.runtime.lastError) return reject(new Error(crmBridgeError(chrome.runtime.lastError.message)));
                    if (!resp?.success) return reject(new Error(resp?.error || 'нет ответа'));
                    resolve(resp.dataUrl);
                });
            } catch (e) { reject(e); }
        });
    }
    async function api(path) {
        let text;
        try {
            text = await bgFetch(BASE + path);
        } catch (e) {
            e.login = e.status === 401 || e.status === 403;
            throw e;
        }
        if (/^\s*</.test(text)) throw Object.assign(new Error('страница входа вместо данных'), { login: true });
        return JSON.parse(text);
    }

    // ───────── Разбор страницы Confluence на кейсы ─────────

    /** Короткий отпечаток строки. */
    function hash(text) {
        let h = 5381;
        for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
        return (h >>> 0).toString(36);
    }

    /**
     * Постоянный ID кейса — от якоря или названия, а не от порядка в статье:
     * иначе после вставки нового кейса избранное указывало бы на соседний.
     */
    function caseId(pageId, c, taken) {
        const base = `${pageId}:h${hash(c.anchor || `${c.group}|${c.title}`)}`;
        let id = base;
        for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
        taken.add(id);
        return id;
    }

    const ANCHOR_SEL = '.confluence-anchor-link'; // пустая метка, на неё ведут ссылки внутри статей
    const PARSER_VERSION = 3; // изменился разбор статей — увеличить: сохранённая копия загрузится заново

    // Кейс = заголовок (h1 или h2) + всё до следующего заголовка того же или старшего уровня.
    // Range.cloneContents() корректно режет содержимое, даже если заголовок лежит внутри панели.
    function kbParsePage(html, base, pageId) {
        const doc = new DOMParser().parseFromString(String(html || ''), 'text/html');
        const body = doc.body;
        const abs = (u) => { try { return new URL(u, base).href; } catch { return ''; } };

        body.querySelectorAll('script,style,.toc-macro,.expand-control-icon,.aui-icon,colgroup').forEach((n) => n.remove());

        // раскрывающиеся блоки → <details>
        body.querySelectorAll('.expand-container').forEach((c) => {
            const det = doc.createElement('details');
            const sum = doc.createElement('summary');
            sum.textContent = (c.querySelector('.expand-control-text')?.textContent || 'Подробнее').trim();
            det.appendChild(sum);
            const content = c.querySelector('.expand-content');
            if (content) while (content.firstChild) det.appendChild(content.firstChild);
            c.replaceWith(det);
        });
        // инфо-макросы → выноски
        body.querySelectorAll('.confluence-information-macro').forEach((m) => {
            const cls = m.className;
            const type = /-warning/.test(cls) ? 'warning' : /-note/.test(cls) ? 'note' : /-tip/.test(cls) ? 'tip' : 'info';
            const box = doc.createElement('aside');
            box.setAttribute('data-callout', type);
            const t = m.querySelector(':scope > .title, :scope > p.title');
            if (t && t.textContent.trim()) {
                const h = doc.createElement('strong');
                h.className = 'kb-callout-title';
                h.textContent = t.textContent.trim();
                box.appendChild(h);
            }
            const b = m.querySelector('.confluence-information-macro-body') || m;
            while (b.firstChild) box.appendChild(b.firstChild);
            m.replaceWith(box);
        });
        // код
        body.querySelectorAll('.code.panel, .codeContent, pre.syntaxhighlighter-pre').forEach((c) => {
            if (!c.isConnected) return;
            const pre = doc.createElement('pre');
            const code = doc.createElement('code');
            code.textContent = (c.querySelector('pre') || c).textContent.replace(/\n+$/, '');
            pre.appendChild(code);
            (c.closest('.code.panel') || c).replaceWith(pre);
        });
        body.querySelectorAll('img').forEach((img) => {
            const src = img.getAttribute('data-image-src') || img.getAttribute('src') || '';
            if (/\/images\/icons\/|emoticons/.test(src)) { // смайлики Confluence → alt-текст
                img.replaceWith(doc.createTextNode(img.getAttribute('data-emoticon-name') ? '' : (img.getAttribute('alt') || '')));
                return;
            }
            img.setAttribute('src', abs(src));
        });
        body.querySelectorAll('a[href]').forEach((a) => a.setAttribute('href', abs(a.getAttribute('href'))));

        const cnt = (t) => body.getElementsByTagName(t).length;
        const h1 = cnt('h1'), h2 = cnt('h2');
        const caseTag = (h2 >= 3 && h2 > h1) ? 'H2' : (h1 ? 'H1' : (h2 ? 'H2' : ''));
        const groupTag = caseTag === 'H2' && h1 ? 'H1' : '';
        const marks = [...body.querySelectorAll(caseTag ? (groupTag ? 'h1,h2' : caseTag) : 'x-none')];

        const clean = (frag) => {
            const box = doc.createElement('div');
            box.appendChild(frag);
            box.querySelectorAll('h1,h2').forEach((h) => { const s = doc.createElement('h3'); s.innerHTML = h.innerHTML; s.id = h.id; h.replaceWith(s); });
            // пустые контейнеры (остатки разрезанных панелей)
            let changed = true;
            while (changed) {
                changed = false;
                box.querySelectorAll('div,p,span,section,td:only-child,tr:empty,aside,strong,em').forEach((e) => {
                    if (!e.textContent.replace(/[\s ​]/g, '') && !e.matches(ANCHOR_SEL) && !e.querySelector(`img,table,hr,pre,br~*,${ANCHOR_SEL}`)) {
                        if (e.tagName === 'TD') return;
                        e.remove(); changed = true;
                    }
                });
            }
            return box;
        };
        const textOf = (el) => el.textContent.replace(/[\s ]+/g, ' ').trim();

        const cases = [];
        const taken = new Set();
        let group = '';
        const pushCase = (title, anchor, from, to) => {
            const r = doc.createRange();
            if (from) r.setStartAfter(from); else r.setStart(body, 0);
            if (to) r.setEndBefore(to); else r.setEnd(body, body.childNodes.length);
            const box = clean(r.cloneContents());
            const text = textOf(box);
            if (!text && !box.querySelector('img,table')) return;
            if (!from && text.length < 40 && !box.querySelector('img,table')) return;
            const head = { title: title || 'Общее', group, anchor: anchor || '' };
            cases.push({
                id: caseId(pageId, head, taken),
                ...head,
                html: box.innerHTML,
                text: text.slice(0, 20000),
                // как в чеклисте читалки: только пункты списков верхнего уровня
                steps: [...box.querySelectorAll('ol')].filter((ol) => !ol.parentElement.closest('ol'))
                    .reduce((n, ol) => n + [...ol.children].filter((li) => li.tagName === 'LI').length, 0),
            });
        };

        if (!marks.length) { pushCase('', '', null, null); return cases; }
        pushCase('Общее и полезные ссылки', '', null, marks[0]);
        marks.forEach((m, i) => {
            const title = textOf(m).replace(/¶$/, '').trim();
            if (groupTag && m.tagName === groupTag) {
                group = title;
                // текст сразу под групповым заголовком (до первого кейса) — отдельный кейс-введение
                const next = marks[i + 1];
                if (next && next.tagName !== groupTag) {
                    const before = cases.length;
                    pushCase(title, m.id, m, next);
                    if (cases.length > before && cases[cases.length - 1].text.length < 60) cases.pop();
                }
                return;
            }
            pushCase(title, m.id, m, marks[i + 1] || null);
        });
        return cases;
    }

    // ───────── Кэш и синхронизация ─────────
    function storageGet(key) {
        return new Promise((r) => { try { chrome.storage.local.get(key, (v) => r(v?.[key] || null)); } catch { r(null); } });
    }
    function storageSet(val) {
        try { chrome.storage.local.set({ [CACHE_KEY]: val }, () => { void chrome.runtime.lastError; /* квота 10 МБ: без кэша просто загрузим заново */ }); } catch { /* контекст расширения потерян */ }
    }

    function indexSections() {
        state.byId.clear();
        for (const s of state.sections) {
            for (const c of s.cases || []) {
                c.sectionId = s.id;
                c._n = c._n || norm(`${c.title} ${c.group} ${c.text}`);
                c._t = c._t || norm(c.title);
                state.byId.set(c.id, c);
            }
        }
    }

    /** Кэш прежней версии: переводит избранное и недавние на новые ID, разделы помечает на перезагрузку. */
    async function migrateOldCache() {
        const old = await storageGet(OLD_CACHE_KEY);
        if (!old?.sections?.length) return null;
        const newIds = new Map();
        for (const s of old.sections) {
            const taken = new Set();
            for (const c of s.cases || []) {
                const id = caseId(s.id, c, taken);
                newIds.set(c.id, id);
                c.id = id;
            }
            s.version = 0;
        }
        const convert = (list) => [...new Set(list.map((id) => newIds.get(id) || id))];
        state.favs = convert(state.favs);
        state.recent = convert(state.recent);
        writeList(FAV_KEY, state.favs);
        writeList(RECENT_KEY, state.recent);
        try { chrome.storage.local.remove(OLD_CACHE_KEY); } catch { /* контекст расширения потерян */ }
        return old;
    }

    async function loadCache() {
        const cache = await storageGet(CACHE_KEY) || await migrateOldCache();
        if (cache?.sections?.length) {
            state.sections = cache.sections;
            if (cache.parser !== PARSER_VERSION) state.sections.forEach((s) => { s.version = 0; });
            state.lastCheck = 0; // проверить свежесть при открытии
            indexSections();
            return true;
        }
        return false;
    }

    function saveCache() {
        storageSet({
            ts: Date.now(),
            parser: PARSER_VERSION,
            sections: state.sections.map((s) => ({
                id: s.id, title: s.title, version: s.version,
                cases: (s.cases || []).map(({ id, title, group, anchor, html, text, steps }) => ({ id, title, group, anchor, html, text, steps })),
            })),
        });
    }

    /**
     * Кейсы, у которых сменился только ID: он зависит от якоря, а в якорь Confluence входит название страницы.
     * Пару ищем по группе и названию, затем по тексту; если подходящих несколько — не угадываем.
     */
    function renamedCases(was, now) {
        const wasIds = new Set(was.map((c) => c.id));
        const nowIds = new Set(now.map((c) => c.id));
        let gone = was.filter((c) => !nowIds.has(c.id));
        let added = now.filter((c) => !wasIds.has(c.id));
        const pairs = [];
        for (const keyOf of [(c) => `${c.group}|${c.title}`, (c) => c.text]) {
            for (const c of [...gone]) {
                const key = keyOf(c);
                const match = added.filter((x) => keyOf(x) === key);
                if (!key || match.length !== 1 || gone.filter((x) => keyOf(x) === key).length !== 1) continue;
                pairs.push([c, match[0]]);
                gone = gone.filter((x) => x !== c);
                added = added.filter((x) => x !== match[0]);
            }
        }
        return pairs;
    }

    /** Переносит избранное, недавние, отметки и открытый кейс на новый ID. */
    function moveCaseId(from, to) {
        const move = (key) => {
            const list = readList(key);
            if (!list.includes(from)) return list;
            const next = [...new Set(list.map((id) => (id === from ? to : id)))];
            writeList(key, next);
            return next;
        };
        state.favs = move(FAV_KEY);
        state.recent = move(RECENT_KEY);
        if (state.checks.has(from)) { state.checks.set(to, state.checks.get(from)); state.checks.delete(from); }
        if (state.caseId === from) { state.caseId = to; state.caseChanged = true; }
    }

    async function sync(force = false) {
        if (state.loading) return;
        if (!force && Date.now() - state.lastCheck < RECHECK_MS && state.sections.length) return;
        state.loading = true;
        setStatus('loading', state.sections.length ? 'Проверяю обновления…' : 'Загружаю базу знаний…');
        try {
            const list = await api(`/rest/api/content/${ROOT_ID}/child/page?limit=100&expand=version`);
            const fresh = (list.results || []).map((p) => ({ id: String(p.id), title: p.title, version: p.version?.number || 0 }));
            const old = new Map(state.sections.map((s) => [s.id, s]));
            const toLoad = fresh.filter((f) => force || !old.get(f.id) || old.get(f.id).version !== f.version || !old.get(f.id).cases);
            let done = 0;
            let failed = 0;
            let login = false;
            // До удачной загрузки у раздела остаётся прежняя версия — иначе после сбоя он считался бы свежим.
            const next = fresh.map((f) => ({ ...f, version: old.get(f.id)?.version || 0, cases: old.get(f.id)?.cases || null }));
            state.sections = next;
            const queue = [...toLoad];
            const worker = async () => {
                while (queue.length) {
                    const f = queue.shift();
                    const sec = state.sections.find((s) => s.id === f.id);
                    try {
                        const page = await api(`/rest/api/content/${f.id}?expand=body.view,version`);
                        const oldCases = sec.cases || [];
                        const before = new Map(oldCases.map((c) => [c.id, c.html]));
                        sec.cases = kbParsePage(page.body?.view?.value || '', BASE, f.id);
                        for (const [was, now] of renamedCases(oldCases, sec.cases)) {
                            before.set(now.id, was.text === now.text ? now.html : was.html);
                            moveCaseId(was.id, now.id);
                        }
                        sec.version = page.version?.number || f.version;
                        // Шаги изменившегося кейса могли сдвинуться — старые отметки к ним не подходят.
                        for (const c of sec.cases) {
                            if (before.get(c.id) === c.html) continue;
                            state.checks.delete(c.id);
                            if (c.id === state.caseId && before.has(c.id)) state.caseChanged = true;
                        }
                    } catch (e) {
                        failed++;
                        login = login || !!e.login;
                        console.warn('[KB] раздел не загрузился:', f.title, e.message);
                        if (!sec.cases) sec.cases = [];
                    }
                    done++;
                    setStatus('loading', `Загружаю разделы: ${done}/${toLoad.length}`);
                    indexSections();
                    renderAll();
                }
            };
            await Promise.all([worker(), worker(), worker()]);
            indexSections();
            state.lastCheck = failed ? 0 : Date.now(); // после сбоя проверим при следующем открытии
            if (toLoad.length) saveCache();
            const total = state.byId.size;
            if (failed) setStatus('error', `Не обновлено разделов: ${failed} из ${toLoad.length}.${login ? '' : ' Нажмите «Обновить»'} · кейсов: ${total}`, login);
            else setStatus('ok', toLoad.length ? `Обновлено разделов: ${toLoad.length} · кейсов: ${total}` : `Актуально · кейсов: ${total}`);
        } catch (e) {
            console.warn('[KB] синхронизация:', e);
            if (e.login) setStatus('error', state.sections.length ? 'Пока показан сохранённый вариант.' : '', true);
            else setStatus('error', state.sections.length
                ? `Нет связи с Confluence — показан сохранённый вариант (${e.message})`
                : `Не удалось загрузить: ${e.message}. Проверьте VPN.`);
        } finally {
            state.loading = false;
            renderAll();
        }
    }

    // ───────── Санитайзер содержимого ─────────
    const ALLOWED = new Set(['P', 'DIV', 'SPAN', 'BR', 'HR', 'H3', 'H4', 'H5', 'H6', 'STRONG', 'B', 'EM', 'I', 'U', 'S', 'DEL',
        'UL', 'OL', 'LI', 'BLOCKQUOTE', 'PRE', 'CODE', 'SUP', 'SUB', 'TABLE', 'THEAD', 'TBODY', 'TFOOT', 'TR', 'TH', 'TD',
        'A', 'IMG', 'DETAILS', 'SUMMARY', 'ASIDE', 'MARK']);
    const DROP = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'FORM', 'INPUT', 'BUTTON', 'SELECT', 'TEXTAREA', 'SVG', 'MATH', 'LINK', 'META', 'BASE', 'TEMPLATE', 'NOSCRIPT']);
    function safeUrl(raw, img) {
        try {
            const u = new URL(raw, BASE);
            return (img ? ['https:', 'http:'] : ['https:', 'http:', 'mailto:', 'tel:']).includes(u.protocol) ? u.href : null;
        } catch { return null; }
    }
    function sanitize(html) {
        const src = new DOMParser().parseFromString(String(html || ''), 'text/html');
        const copy = (n) => {
            if (n.nodeType === 3) return document.createTextNode(n.textContent);
            if (n.nodeType !== 1 || DROP.has(n.tagName)) return null;
            const el = ALLOWED.has(n.tagName) ? document.createElement(n.tagName.toLowerCase()) : document.createDocumentFragment();
            if (n.tagName === 'A') {
                const h = safeUrl(n.getAttribute('href'));
                if (h) { el.setAttribute('href', h); el.setAttribute('target', '_blank'); el.setAttribute('rel', 'noopener noreferrer'); }
            } else if (n.tagName === 'IMG') {
                const s = safeUrl(n.getAttribute('src'), true);
                if (!s) return null;
                el.setAttribute('data-kbsrc', s);
                el.setAttribute('alt', n.getAttribute('alt') || '');
            } else if (n.tagName === 'TD' || n.tagName === 'TH') {
                for (const a of ['colspan', 'rowspan']) { const v = +n.getAttribute(a); if (v >= 1 && v <= 20) el.setAttribute(a, String(v)); }
            } else if (n.tagName === 'ASIDE') {
                const t = n.getAttribute('data-callout');
                if (/^(info|note|warning|tip)$/.test(t)) el.setAttribute('data-callout', t);
            } else if (n.tagName === 'STRONG' && n.classList.contains('kb-callout-title')) {
                el.className = 'kb-callout-title';
            }
            if (n.id && el.nodeType === 1) el.dataset.kbid = n.id; // место для ссылок внутри статьи
            for (const c of n.childNodes) { const x = copy(c); if (x) el.appendChild(x); }
            return el;
        };
        const out = document.createDocumentFragment();
        for (const c of src.body.childNodes) { const x = copy(c); if (x) out.appendChild(x); }
        return out;
    }

    // ───────── Оформление ─────────
    // Стили лежат в CSS/styles.css (.kb-*), цвета берутся из --crm-*.

    const ICON = {
        search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
        refresh: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/></svg>',
        ext: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>',
        close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>',
        link: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></svg>',
        star: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/></svg>',
    };

    const markup = `
<div class="kb-win">
  <div class="kb-head crm-head">
    <div class="kb-logo"><span class="kb-logo-ico">${crmEmojiIcon('📚', 18)}</span>База знаний</div>
    <label class="kb-search" id="kb-searchwrap">${ICON.search}
      <input id="kb-search" type="search" autocomplete="off" spellcheck="false" placeholder="Поиск по всем кейсам: «кнопка входа», «403», «автоплатёж»…">
      <button class="kb-x" id="kb-clear" type="button" title="Очистить">✕</button><kbd>/</kbd>
    </label>
    <button class="kb-ibtn" id="kb-refresh" type="button" title="Обновить из Confluence" aria-label="Обновить из Confluence">${ICON.refresh}</button>
    <button class="kb-ibtn kb-close" id="kb-hide" type="button" title="Скрыть (Esc)" aria-label="Скрыть">${ICON.close}</button>
  </div>
  <div class="kb-body">
    <nav class="kb-nav" id="kb-nav"></nav>
    <div class="kb-list" id="kb-list"></div>
    <div class="kb-reader" id="kb-reader"></div>
  </div>
  <div class="kb-foot" id="kb-foot" data-s="idle"><span class="kb-dot"></span><span id="kb-status">—</span>
    <a href="${ROOT_URL}" target="_blank" rel="noopener noreferrer">Раздел в Confluence ↗</a></div>
</div>`;

    const win = createWindowCRM('AF_Knowledge', 'winTopKB', 'winLeftKB', markup);
    hideWindowOnDoubleClick('AF_Knowledge');

    const $ = (id) => document.getElementById(id);
    const dom = {
        nav: $('kb-nav'), list: $('kb-list'), reader: $('kb-reader'),
        search: $('kb-search'), searchWrap: $('kb-searchwrap'), foot: $('kb-foot'), status: $('kb-status'),
        refresh: $('kb-refresh'),
    };
    if (!dom.list) return;

    // ───────── Помощники ─────────
    function setStatus(s, text, login = false) {
        dom.foot.dataset.s = s;
        dom.status.textContent = text;
        if (login) {
            const a = document.createElement('a');
            a.href = ROOT_URL;
            a.target = '_blank';
            a.rel = 'noopener noreferrer';
            a.textContent = 'Войдите в Confluence';
            dom.status.prepend(a, ' и нажмите «Обновить». ');
        }
        dom.refresh.classList.toggle('spin', s === 'loading');
    }
    const toast = (text) => crmToast(text, 'info', { duration: 1800 });
    async function copy(text, what = 'Скопировано') {
        if (await crmCopy(text)) crmToast(what, 'success', { duration: 1800 });
        else crmToast('Не удалось скопировать', 'error');
    }
    function splitEmoji(title) {
        const m = String(title).match(/^(\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic})*)\s*(.*)$/u);
        return m ? [m[1], m[2]] : ['📄', title];
    }
    const ei = (e, s = 18) => crmEmojiIcon(e, s);
    const sectionOf = (c) => state.sections.find((s) => s.id === c.sectionId);
    const caseUrl = (c) => `${BASE}/pages/viewpage.action?pageId=${c.sectionId}${c.anchor ? '#' + encodeURIComponent(c.anchor) : ''}`;
    const terms = () => norm(state.query).split(/\s+/).filter((t) => t.length > 1);

    /** Текст с подсветкой слов. Делим исходный текст и экранируем части, иначе «mark» или «amp» нашлись бы в разметке. */
    function markTerms(text, ts) {
        const words = [...ts].sort((a, b) => b.length - a.length).map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/е/g, '[её]'));
        return String(text).split(new RegExp(`(${words.join('|')})`, 'giu'))
            .map((part, i) => (i % 2 ? `<mark>${esc(part)}</mark>` : esc(part))).join('');
    }

    function snippet(c, ts) {
        const text = c.text;
        const low = norm(text);
        let pos = -1;
        for (const t of ts) { pos = low.indexOf(t); if (pos >= 0) break; }
        if (pos < 0) return esc(text.slice(0, 140));
        const from = Math.max(0, pos - 50);
        return markTerms((from ? '…' : '') + text.slice(from, from + 170), ts);
    }

    function search() {
        const ts = terms();
        if (!ts.length) return [];
        const res = [];
        for (const c of state.byId.values()) {
            if (!ts.every((t) => c._n.includes(t))) continue;
            let score = 0;
            for (const t of ts) {
                if (c._t.includes(t)) score += 10;
                if (norm(c.group).includes(t)) score += 3;
                score += Math.min(5, c._n.split(t).length - 1);
            }
            if (state.favs.includes(c.id)) score += 2;
            res.push([score, c]);
        }
        return res.sort((a, b) => b[0] - a[0]).slice(0, 80).map((x) => x[1]);
    }

    // ───────── Навигация ─────────
    function renderNav() {
        const navBtn = (key, emoji, title, count) =>
            `<button class="kb-nb${state.section === key ? ' on' : ''}" data-sec="${esc(key)}"><span class="e">${ei(emoji, 18)}</span><span class="t">${esc(title)}</span>${count != null ? `<span class="c">${count}</span>` : ''}</button>`;
        let h = navBtn('home', '🧭', 'Главная', null);
        h += navBtn('fav', '⭐', 'Избранное', state.favs.filter((id) => state.byId.has(id)).length);
        h += navBtn('recent', '🕘', 'Недавние', state.recent.filter((id) => state.byId.has(id)).length);
        h += '<h6>Разделы</h6>';
        if (!state.sections.length) h += '<div class="kb-skel"></div><div class="kb-skel"></div><div class="kb-skel"></div>';
        for (const s of state.sections) {
            const [e, t] = splitEmoji(s.title);
            h += navBtn(s.id, e, t, s.cases ? s.cases.length : '…');
        }
        dom.nav.innerHTML = h;
    }

    // ───────── Список кейсов ─────────
    let listItems = [];
    let kbdIndex = -1;
    function itemHtml(c, ts, withSection) {
        const sec = sectionOf(c);
        const meta = [];
        if (withSection && sec) meta.push(`<em>${esc(splitEmoji(sec.title)[1])}</em>`);
        if (c.group && !withSection) { /* группа уже в заголовке группы */ } else if (c.group) meta.push(`<em>${esc(c.group)}</em>`);
        if (c.steps) meta.push(`<em class="ck">${c.steps} шаг.</em>`);
        const fav = state.favs.includes(c.id);
        return `<button class="kb-it${state.caseId === c.id ? ' on' : ''}" data-case="${esc(c.id)}">
<span class="tt">${ts && ts.length ? markTerms(c.title, ts) : esc(c.title)}</span>
${meta.length ? `<span class="mt">${meta.join('')}</span>` : ''}
${ts && ts.length ? `<span class="sn">${snippet(c, ts)}</span>` : ''}
<span class="kb-star${fav ? ' on' : ''}" data-star="${esc(c.id)}" title="${fav ? 'Убрать из избранного' : 'В избранное'}">★</span></button>`;
    }

    function renderList() {
        const ts = terms();
        let title = '', sub = '', html = '';
        listItems = [];
        if (ts.length) {
            listItems = search();
            title = 'Результаты поиска';
            sub = listItems.length ? `${listItems.length}` : '';
            html = listItems.length
                ? listItems.map((c) => itemHtml(c, ts, true)).join('')
                : `<div class="kb-empty"><b class="kb-eico">${ei('🔍', 32)}</b>Ничего не нашлось.<br>Попробуйте другое слово или короче: «оплат», «звук», «вход».</div>`;
        } else if (state.section === 'fav' || state.section === 'recent' || state.section === 'home') {
            const ids = state.section === 'recent' ? state.recent : state.favs;
            listItems = ids.map((id) => state.byId.get(id)).filter(Boolean);
            title = state.section === 'recent' ? 'Недавние' : (state.section === 'fav' ? 'Избранное' : 'Избранное');
            sub = listItems.length ? String(listItems.length) : '';
            html = listItems.length
                ? listItems.map((c) => itemHtml(c, null, true)).join('')
                : `<div class="kb-empty"><b class="kb-eico">${ei(state.section === 'recent' ? '🕘' : '⭐', 32)}</b>${state.section === 'recent'
                    ? 'Здесь появятся кейсы, которые вы открывали.'
                    : 'Нажмите ★ у кейса, чтобы закрепить его здесь.'}</div>`;
        } else {
            const sec = state.sections.find((s) => s.id === state.section);
            title = sec ? splitEmoji(sec.title)[1] : '';
            if (!sec || !sec.cases) {
                html = '<div class="kb-skel"></div>'.repeat(6);
            } else {
                listItems = sec.cases;
                sub = String(sec.cases.length);
                let g = null;
                for (const c of sec.cases) {
                    if (c.group !== g) { g = c.group; if (g) html += `<div class="kb-grp">${esc(g)}</div>`; }
                    html += itemHtml(c, null, false);
                }
                if (!sec.cases.length) html = `<div class="kb-empty"><b class="kb-eico">${ei('📭', 32)}</b>Раздел пуст или не загрузился.</div>`;
            }
        }
        kbdIndex = -1;
        dom.list.innerHTML = `<div class="kb-lh"><b>${esc(title)}</b><span>${esc(sub)}</span></div>${html}`;
    }

    // ───────── Читалка ─────────
    function renderWelcome() {
        const cards = state.sections.map((s) => {
            const [e, t] = splitEmoji(s.title);
            return `<button class="kb-card" data-sec="${esc(s.id)}"><span class="e">${ei(e, 26)}</span><b>${esc(t)}</b><span>${s.cases ? s.cases.length + ' кейс.' : 'загрузка…'}</span></button>`;
        }).join('');
        dom.reader.innerHTML = `<div class="kb-welcome">
<h2>Чем помочь?</h2>
<p>Все кейсы из раздела «Кейсы и их обработка» — прямо здесь, без переходов в Confluence. Ищите по любому слову из текста, отмечайте шаги диагностики и закрепляйте частые кейсы.</p>
<div class="kb-cards">${cards || '<div class="kb-skel" style="height:90px"></div>'.repeat(4)}</div>
<div class="kb-tips"><span><kbd>/</kbd> поиск</span><span><kbd>↑</kbd><kbd>↓</kbd> по списку</span><span><kbd>Enter</kbd> открыть</span><span><kbd>Esc</kbd> назад / закрыть</span><span>клик по <code style="font-size:11px">коду</code> — копирует</span></div></div>`;
    }

    /** Подсветка слов поиска; scroll — прокрутить к первому совпадению. */
    function highlight(root, ts, scroll = true) {
        if (!ts.length) return;
        const re = new RegExp(`(${ts.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/е/g, '[её]')).join('|')})`, 'giu');
        const has = new RegExp(re.source, 'iu'); // без «g»: такая проверка не помнит прошлую позицию
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        const nodes = [];
        while (walker.nextNode()) if (has.test(walker.currentNode.textContent)) nodes.push(walker.currentNode);
        let first = null;
        for (const n of nodes) {
            re.lastIndex = 0;
            const frag = document.createDocumentFragment();
            let last = 0;
            const s = n.textContent;
            s.replace(re, (m, _g, off) => {
                frag.appendChild(document.createTextNode(s.slice(last, off)));
                const mk = document.createElement('mark');
                mk.className = 'kb-hl';
                mk.textContent = m;
                frag.appendChild(mk);
                first = first || mk;
                last = off + m.length;
                return m;
            });
            frag.appendChild(document.createTextNode(s.slice(last)));
            n.replaceWith(frag);
        }
        if (first && scroll) {
            first.closest('details')?.setAttribute('open', '');
            requestAnimationFrame(() => first.scrollIntoView({ block: 'center' }));
        }
    }

    /** Новый запрос: меняем только подсветку, текст и прокрутку не трогаем. */
    function rehighlight() {
        const art = dom.reader.querySelector('#kb-art');
        if (!art) return;
        art.querySelectorAll('mark.kb-hl').forEach((m) => m.replaceWith(m.textContent));
        art.normalize();
        highlight(art, terms(), false);
    }

    let imgObserver = null;
    function loadImg(img) {
        const src = img.dataset.kbsrc;
        if (!src || img.dataset.state) return;
        img.dataset.state = 'loading';
        img.classList.add('kb-ld');
        const done = (url) => { img.src = url; img.classList.remove('kb-ld'); img.dataset.state = 'ok'; };
        if (state.imgCache.has(src)) return done(state.imgCache.get(src));
        if (!src.startsWith(BASE)) return done(src);
        bgFetch(src, true).then((url) => { state.imgCache.set(src, url); done(url); })
            .catch(() => { img.src = src; img.classList.remove('kb-ld'); img.dataset.state = 'direct'; });
    }

    function progress(c) {
        const box = dom.reader.querySelector('.kb-prog');
        if (!box) return;
        const total = c.steps;
        const n = (state.checks.get(c.id) || new Set()).size;
        box.querySelector('.bar i').style.width = `${total ? Math.round((n / total) * 100) : 0}%`;
        box.querySelector('.kb-pn').textContent = n === total ? `Все шаги пройдены (${total})` : `Чеклист: ${n} из ${total}`;
        box.classList.toggle('done', n === total);
    }

    /** keepPlace — тот же кейс с новым текстом: остаёмся там, где читали. */
    function renderReader(keepPlace = false) {
        const place = dom.reader.scrollTop;
        const c = state.byId.get(state.caseId);
        if (!c) { renderWelcome(); return; }
        const sec = sectionOf(c);
        const fav = state.favs.includes(c.id);
        dom.reader.innerHTML = `<div class="kb-rh">
<div class="kb-bc"><span>${esc(sec ? splitEmoji(sec.title)[1] : '')}</span>${c.group ? `<span>${esc(c.group)}</span>` : ''}</div>
<div class="kb-rt"><h2>${esc(c.title)}</h2><div class="kb-acts">
<button class="kb-ibtn${fav ? ' on' : ''}" data-act="fav" title="${fav ? 'Убрать из избранного' : 'В избранное'}">${ICON.star}</button>
<button class="kb-ibtn" data-act="link" title="Скопировать ссылку на кейс">${ICON.link}</button>
<a class="kb-ibtn" href="${esc(caseUrl(c))}" target="_blank" rel="noopener noreferrer" title="Открыть в Confluence">${ICON.ext}</a></div></div>
${c.steps ? `<div class="kb-prog"><span class="kb-pn"></span><span class="bar"><i></i></span><button data-act="reset" type="button">Сбросить</button></div>` : ''}
</div><article class="kb-art" id="kb-art"></article>`;
        const art = dom.reader.querySelector('#kb-art');
        art.appendChild(sanitize(c.html));

        // нумерованные списки верхнего уровня → чеклисты
        const checked = state.checks.get(c.id) || new Set();
        let idx = 0;
        art.querySelectorAll('ol').forEach((ol) => {
            if (ol.parentElement.closest('ol.kb-check')) return;
            ol.classList.add('kb-check');
            for (const li of ol.children) {
                if (li.tagName !== 'LI') continue;
                li.dataset.step = String(idx);
                if (checked.has(idx)) li.classList.add('ok');
                idx++;
            }
        });
        c.steps = idx;
        if (!idx) dom.reader.querySelector('.kb-prog')?.remove();
        else progress(c);

        art.querySelectorAll('pre').forEach((pre) => {
            const b = document.createElement('button');
            b.className = 'kb-copy';
            b.type = 'button';
            b.textContent = 'Копировать';
            b.dataset.act = 'copypre';
            pre.appendChild(b);
        });
        // ссылки на разделы базы — открываем внутри окна
        const secIds = new Set(state.sections.map((s) => s.id));
        art.querySelectorAll('a[href]').forEach((a) => {
            try {
                let u = new URL(a.href);
                // «#якорь» при разборе получил адрес главной Confluence — это место в этой же статье
                if (u.origin === BASE && u.pathname === '/' && !u.search && u.hash) {
                    u = new URL(`${BASE}/pages/viewpage.action?pageId=${c.sectionId}${u.hash}`);
                    a.href = u.href;
                }
                const pid = u.searchParams.get('pageId');
                if (u.origin === BASE && pid && secIds.has(pid)) { a.classList.add('kb-int'); a.dataset.page = pid; a.dataset.anchor = decodeURIComponent(u.hash.slice(1)); }
            } catch { /* пропуск */ }
        });

        imgObserver?.disconnect();
        imgObserver = new IntersectionObserver((ents) => ents.forEach((e) => { if (e.isIntersecting) { loadImg(e.target); imgObserver.unobserve(e.target); } }), { root: dom.reader, rootMargin: '400px' });
        art.querySelectorAll('img[data-kbsrc]').forEach((img) => imgObserver.observe(img));

        dom.reader.scrollTop = keepPlace ? place : 0;
        highlight(art, terms(), !keepPlace);
    }

    function openCase(id) {
        const c = state.byId.get(id);
        if (!c) return;
        state.caseId = id;
        state.recent = [id, ...readList(RECENT_KEY).filter((x) => x !== id)].slice(0, 20);
        writeList(RECENT_KEY, state.recent);
        dom.list.querySelectorAll('.kb-it.on').forEach((b) => b.classList.remove('on'));
        dom.list.querySelector(`.kb-it[data-case="${CSS.escape(id)}"]`)?.classList.add('on');
        renderReader();
        if (state.section === 'recent') renderList();
        renderNav();
    }

    function toggleFav(id) {
        const remove = state.favs.includes(id);
        const others = readList(FAV_KEY).filter((x) => x !== id); // список могла изменить другая вкладка
        state.favs = remove ? others : [id, ...others];
        writeList(FAV_KEY, state.favs);
        toast(state.favs.includes(id) ? 'Добавлено в избранное' : 'Убрано из избранного');
        syncFavs();
    }

    function syncFavs() {
        renderNav();
        renderList();
        dom.reader.querySelector('[data-act="fav"]')?.classList.toggle('on', state.favs.includes(state.caseId));
    }

    /** Кейс с этим якорем: сам заголовок кейса или метка внутри его текста. */
    function findAnchor(sectionId, anchor) {
        const cases = state.sections.find((s) => s.id === sectionId)?.cases || [];
        return cases.find((c) => c.anchor === anchor)
            || cases.find((c) => new DOMParser().parseFromString(c.html, 'text/html').getElementById(anchor));
    }

    function selectSection(id, anchor) {
        state.section = id;
        if (id === 'home') state.caseId = null; // на «Главной» — карточки разделов, а не прошлый кейс
        state.query = '';
        dom.search.value = '';
        dom.searchWrap.classList.remove('has');
        const target = anchor ? findAnchor(id, anchor) : null;
        renderAll();
        if (target) {
            openCase(target.id);
            if (target.anchor !== anchor) dom.reader.querySelector(`[data-kbid="${CSS.escape(anchor)}"]`)?.scrollIntoView({ block: 'start' });
        } else {
            rehighlight(); // поиск сброшен
            if (anchor) toast('Место по ссылке не найдено, открыт раздел');
        }
    }

    function renderAll() {
        renderNav();
        renderList();
        if (!state.caseId || !state.byId.has(state.caseId)) {
            if (state.caseId) toast('Открытый кейс удалили или переименовали в Confluence');
            state.caseId = null;
            renderWelcome();
        } else if (state.caseChanged) {
            state.caseChanged = false;
            renderReader(true);
            toast('Кейс обновился: показан новый текст');
        } else if (!dom.reader.querySelector('#kb-art')) renderReader();
    }

    // ───────── События ─────────
    dom.nav.addEventListener('click', (e) => {
        const b = e.target.closest('[data-sec]');
        if (b) selectSection(b.dataset.sec);
    });

    dom.list.addEventListener('click', (e) => {
        const star = e.target.closest('[data-star]');
        if (star) { e.stopPropagation(); toggleFav(star.dataset.star); return; }
        const it = e.target.closest('.kb-it');
        if (it) openCase(it.dataset.case);
    });

    dom.reader.addEventListener('click', (e) => {
        const card = e.target.closest('.kb-card');
        if (card) { selectSection(card.dataset.sec); return; }
        const act = e.target.closest('[data-act]')?.dataset.act;
        const c = state.byId.get(state.caseId);
        if (act === 'fav' && c) return toggleFav(c.id);
        if (act === 'link' && c) return copy(caseUrl(c), 'Ссылка на кейс скопирована');
        if (act === 'reset' && c) {
            state.checks.delete(c.id);
            dom.reader.querySelectorAll('li.ok').forEach((li) => li.classList.remove('ok'));
            return progress(c);
        }
        if (act === 'copypre') {
            const code = e.target.closest('pre')?.querySelector('code');
            return copy(code ? code.textContent : '', 'Код скопирован');
        }
        const int = e.target.closest('a.kb-int');
        if (int) {
            e.preventDefault();
            selectSection(int.dataset.page, int.dataset.anchor);
            return;
        }
        if (e.target.closest('a')) return;
        const code = e.target.closest('code');
        if (code && !code.closest('pre')) return copy(code.textContent.trim(), `Скопировано: ${code.textContent.trim().slice(0, 40)}`);
        const img = e.target.closest('img');
        if (img && img.src) {
            const lb = document.createElement('div');
            lb.className = 'kb-lb';
            const big = document.createElement('img');
            big.src = img.src;
            lb.appendChild(big);
            lb.addEventListener('click', () => lb.remove());
            document.body.appendChild(lb);
            return;
        }
        const li = e.target.closest('ol.kb-check > li');
        if (li && c && !e.target.closest('details > summary') && !window.getSelection()?.toString()) {
            const n = +li.dataset.step;
            const set = state.checks.get(c.id) || new Set();
            if (set.has(n)) set.delete(n); else set.add(n);
            state.checks.set(c.id, set);
            li.classList.toggle('ok', set.has(n));
            progress(c);
        }
    });

    let searchT = 0;
    dom.search.addEventListener('input', () => {
        dom.searchWrap.classList.toggle('has', !!dom.search.value);
        clearTimeout(searchT);
        searchT = setTimeout(applyQuery, 140);
    });
    function applyQuery() {
        clearTimeout(searchT);
        state.query = dom.search.value.trim();
        renderList();
        rehighlight();
    }
    $('kb-clear').addEventListener('click', (e) => {
        e.preventDefault();
        dom.search.value = '';
        dom.search.dispatchEvent(new Event('input'));
        dom.search.focus();
    });

    function moveKbd(d) {
        const items = [...dom.list.querySelectorAll('.kb-it')];
        if (!items.length) return;
        items[kbdIndex]?.classList.remove('kb-kbd');
        kbdIndex = (kbdIndex + d + items.length) % items.length;
        items[kbdIndex].classList.add('kb-kbd');
        items[kbdIndex].scrollIntoView({ block: 'nearest' });
    }
    dom.search.addEventListener('keydown', (e) => {
        // Нажали раньше, чем список обновился, — сначала обновляем, иначе открылся бы кейс из прошлого поиска
        if (['ArrowDown', 'ArrowUp', 'Enter'].includes(e.key) && dom.search.value.trim() !== state.query) applyQuery();
        if (e.key === 'ArrowDown') { e.preventDefault(); moveKbd(1); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); moveKbd(-1); }
        else if (e.key === 'Enter') {
            e.preventDefault();
            const items = [...dom.list.querySelectorAll('.kb-it')];
            const it = items[Math.max(0, kbdIndex)];
            if (it) openCase(it.dataset.case);
        }
    });

    dom.refresh.addEventListener('click', () => sync(true));

    const visible = () => win.style.display !== 'none';
    function closeWindow() {
        document.querySelector('.kb-lb')?.remove();
        crmHideWindow(win);
    }
    $('kb-hide').addEventListener('click', closeWindow);

    document.addEventListener('keydown', (e) => {
        if (!visible()) return;
        const a = document.activeElement;
        const inside = a && win.contains(a);
        // composedPath: у поля внутри shadow DOM (окно шаблонов) activeElement — только обёртка.
        const target = e.composedPath()[0];
        const editable = target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
        if (e.defaultPrevented || crmTopWindow() !== win || document.querySelector('.crm-dialog-overlay')) return;
        if (e.key === '/' && !editable) { e.preventDefault(); dom.search.focus(); dom.search.select(); return; }
        if (e.key !== 'Escape' || (editable && !inside)) return;
        const lb = document.querySelector('.kb-lb');
        if (lb) { lb.remove(); return; }
        if (dom.search.value) { dom.search.value = ''; dom.search.dispatchEvent(new Event('input')); return; }
        closeWindow();
    });

    // ───────── Отметки чеклиста — для одного ученика ─────────
    // Сбрасываем, когда открыта карточка другого ученика. Карточку закрыли, открыли преподавателя
    // или родителя — отметки остаются. Заголовок страницы меняется позже адреса, поэтому ждём три проверки подряд.
    const PERSON_TICKS = 3;
    let seen = { id: '', n: 0 };
    setInterval(() => {
        const id = crmPersonIdFromUrl();
        const student = id && id !== state.person &&
            [...document.querySelectorAll('h1')].some((h) => h.textContent.trim().toLowerCase() === 'ученик');
        if (!student) { seen = { id: '', n: 0 }; return; }
        seen = { id, n: seen.id === id ? seen.n + 1 : 1 };
        if (seen.n < PERSON_TICKS) return;

        const changed = !!state.person;
        state.person = id;
        if (!changed || ![...state.checks.values()].some((set) => set.size)) return;
        state.checks.clear();
        dom.reader.querySelectorAll('li.ok').forEach((li) => li.classList.remove('ok'));
        const c = state.byId.get(state.caseId);
        if (c) progress(c);
        if (visible()) toast('Открыт другой ученик: отметки чеклиста сброшены');
    }, 1000);

    let booted = false;
    async function boot() {
        if (!booted) {
            booted = true;
            if (state.section == null) state.section = 'home';
            renderAll();
            if (await loadCache()) {
                setStatus('ok', `Сохранённая копия · кейсов: ${state.byId.size}`);
                renderAll();
            }
        }
        sync(false);
    }

    // Избранное или недавние изменили в другой вкладке
    window.addEventListener('storage', (e) => {
        if (e.key === FAV_KEY) state.favs = readList(FAV_KEY);
        else if (e.key === RECENT_KEY) state.recent = readList(RECENT_KEY);
        else return;
        if (booted) syncFavs();
    });

    // Любое открытие окна (меню, crmShowWindow) запускает загрузку и фокус на поиск
    win.addEventListener('crm:shown', () => {
        boot();
        setTimeout(() => dom.search.focus(), 50);
    });
    $('knowledgebase').onclick = () => crmToggleWindow(win);
})();
