/**
 * База знаний (inplace) — статьи раздела TSUP «Кейсы и их обработка» прямо в окне расширения.
 * Источник: Confluence REST (через bg.js → getFetchRequest, с cookie оператора).
 * Окно: разделы → кейсы → читалка с чеклистами, полнотекстовый поиск, избранное, недавние.
 * Кэш: chrome.storage.local, обновление по версиям страниц.
 * Публичный API сохранён: window.getknowledgeCenterButtonPress, окно #AF_Knowledge.
 */
(function () {
    'use strict';

    if (document.getElementById('AF_Knowledge')) return;

    const BASE = 'https://confluence.skyeng.link';
    const ROOT_ID = '393525274';
    const ROOT_URL = `${BASE}/pages/viewpage.action?pageId=${ROOT_ID}`;
    const CACHE_KEY = 'kbCache_v1';
    const FAV_KEY = 'kbFavorites';
    const RECENT_KEY = 'kbRecent';
    const SEEN_KEY = 'kbSeen';
    const SIZE_KEY = 'kbSize';
    const CACHE_V = 2;
    const RECHECK_MS = 10 * 60 * 1000;
    const FRESH_MS = 14 * 24 * 60 * 60 * 1000; // сколько кейс считается недавно обновлённым

    const state = {
        sections: [],            // [{id,title,version,cases:[...] }]
        byId: new Map(),         // caseId → case (+ section)
        section: null,           // id выбранного раздела | 'fav' | 'recent'
        caseId: null,
        query: '',
        loading: false,
        lastCheck: 0,
        checks: new Map(),       // «чат|кейс» → { html, done: Set(индексы выполненных шагов) }
        favs: readList(FAV_KEY),
        recent: readList(RECENT_KEY),
        imgCache: new Map(),
        seen: new Map(readList(SEEN_KEY)), // caseId → когда открыли обновлённый кейс
        hits: [],                // что подсвечивать: основы слов последнего поиска
        back: [],                // откуда пришли по внутренней ссылке
    };

    function readList(key) {
        try { const v = JSON.parse(localStorage.getItem(key) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; }
    }
    function writeList(key, list) {
        try { localStorage.setItem(key, JSON.stringify(list)); } catch { /* квота */ }
    }
    const esc = chmafEsc;
    const norm = (s) => String(s || '').toLocaleLowerCase('ru').replace(/ё/g, 'е');

    // ───────── Сеть ─────────
    async function bgFetch(url, asDataUrl = false) {
        const resp = await chmafBgOk(asDataUrl
            ? { action: 'kbFetchDataUrl', fetchURL: url }
            : { action: 'getFetchRequest', fetchURL: url, requestOptions: { credentials: 'include', headers: { Accept: 'application/json' } } });
        return asDataUrl ? resp.dataUrl : resp.fetchansver;
    }
    async function api(path) {
        const text = await bgFetch(BASE + path);
        if (/^\s*</.test(text)) throw new Error('Confluence вернул страницу входа — авторизуйтесь в Confluence');
        return JSON.parse(text);
    }

    // ───────── Разбор страницы Confluence на кейсы ─────────
    /**
     * id кейса — страница и заголовок. Раньше был порядковый номер: стоило вставить в раздел
     * новый кейс, и избранное с недавними начинали указывать на соседние.
     */
    function caseId(pageId, group, title, taken) {
        const slug = norm(`${group} ${title}`).replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 120);
        let id = `${pageId}:${slug || 'kejs'}~`;
        for (let n = 2; taken.some((c) => c.id === id); n++) id = `${pageId}:${slug}~${n}`;
        return id;
    }
    /** Шаги чеклиста: пункты списков верхнего уровня, вложенные не считаем — как в читалке. */
    function countSteps(root) {
        return [...root.querySelectorAll('ol > li')].filter((li) => !li.parentElement.parentElement?.closest('ol')).length;
    }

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
        body.querySelectorAll('a[href]').forEach((a) => {
            // Ссылка «#раздел» ведёт на эту же страницу, а не на главную Confluence
            const href = a.getAttribute('href');
            a.setAttribute('href', href.startsWith('#') ? `${base}/pages/viewpage.action?pageId=${pageId}${href}` : abs(href));
        });

        const cnt = (t) => body.getElementsByTagName(t).length;
        const h1 = cnt('h1'), h2 = cnt('h2');
        const caseTag = (h2 >= 3 && h2 > h1) ? 'H2' : (h1 ? 'H1' : (h2 ? 'H2' : ''));
        const groupTag = caseTag === 'H2' && h1 ? 'H1' : '';
        const marks = [...body.querySelectorAll(caseTag ? (groupTag ? 'h1,h2' : caseTag) : 'x-none')];

        const clean = (frag) => {
            const box = doc.createElement('div');
            box.appendChild(frag);
            box.querySelectorAll('h1,h2').forEach((h) => { const s = doc.createElement('h3'); s.innerHTML = h.innerHTML; h.replaceWith(s); });
            // пустые контейнеры (остатки разрезанных панелей)
            let changed = true;
            while (changed) {
                changed = false;
                box.querySelectorAll('div,p,span,section,td:only-child,tr:empty,aside,strong,em').forEach((e) => {
                    if (!e.textContent.replace(/[\s ​]/g, '') && !e.querySelector('img,table,hr,pre,br~*')) {
                        if (e.tagName === 'TD') return;
                        e.remove(); changed = true;
                    }
                });
            }
            return box;
        };
        const textOf = (el) => el.textContent.replace(/[\s ]+/g, ' ').trim();

        const cases = [];
        let group = '';
        const pushCase = (title, anchor, from, to) => {
            const r = doc.createRange();
            if (from) r.setStartAfter(from); else r.setStart(body, 0);
            if (to) r.setEndBefore(to); else r.setEnd(body, body.childNodes.length);
            const box = clean(r.cloneContents());
            // Между блоками нужен пробел: иначе «Причина» и «Ученик» слипались в одно слово
            const spaced = box.cloneNode(true);
            spaced.querySelectorAll('p,div,li,td,th,h3,h4,aside,details,summary,pre,br,.kb-callout-title').forEach((n) => n.after(' '));
            const text = textOf(spaced);
            if (!text && !box.querySelector('img,table')) return;
            if (!from && text.length < 40 && !box.querySelector('img,table')) return;
            cases.push({
                id: caseId(pageId, group, title || 'Общее', cases),
                title: title || 'Общее',
                group,
                anchor: anchor || '',
                html: box.innerHTML,
                text: text.slice(0, 20000),
                steps: countSteps(box),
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
    function storageGet() {
        return new Promise((r) => { try { chrome.storage.local.get(CACHE_KEY, (v) => r(v?.[CACHE_KEY] || null)); } catch { r(null); } });
    }
    function storageSet(val) {
        try { chrome.storage.local.set({ [CACHE_KEY]: val }); } catch { /* контекст расширения потерян */ }
    }

    let vocabulary = null; // все слова базы, для исправления опечаток

    function indexSections() {
        vocabulary = null;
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

    async function loadCache() {
        const cache = await storageGet();
        if (cache?.sections?.length) {
            state.sections = cache.sections;
            if (cache.v !== CACHE_V) migrate();
            state.lastCheck = 0; // проверить свежесть при открытии
            indexSections();
            return true;
        }
        return false;
    }

    /** Старый кэш: переводим номера кейсов в постоянные id вместе с избранным и недавними. */
    function migrate() {
        const map = new Map();
        for (const s of state.sections) {
            const taken = [];
            for (const c of s.cases || []) {
                const old = c.id;
                c.id = caseId(s.id, c.group, c.title, taken);
                map.set(old, c.id);
                taken.push(c);
            }
            s.version = 0; // перечитать: исправились ссылки внутри страниц и счёт шагов
        }
        const convert = (list) => [...new Set(list.map((id) => map.get(id) || id))];
        state.favs = convert(state.favs);
        state.recent = convert(state.recent);
        writeList(FAV_KEY, state.favs);
        writeList(RECENT_KEY, state.recent);
        saveCache();
    }

    /**
     * id кейса зависит от заголовка. Кейс переименовали — узнаём его по тексту и переносим
     * избранное, недавние и отметки, иначе он пропадал отовсюду. Возвращает Map(новый id → прежний).
     */
    function followRenamed(before, cases) {
        const renamed = new Map();
        const ids = new Set(cases.map((c) => c.id));
        const known = new Set((before || []).map((c) => c.id));
        const added = cases.filter((c) => !known.has(c.id));
        const wordSet = (c) => new Set(norm(c.text).match(/[\p{L}\p{N}]{3,}/gu) || []);

        for (const was of (before || []).filter((c) => !ids.has(c.id))) {
            const a = wordSet(was);
            let best = null, bestShare = 0.7; // общих слов должно быть не меньше 70 %
            for (const c of added) {
                if (renamed.has(c.id)) continue;
                const b = wordSet(c);
                const common = [...a].filter((w) => b.has(w)).length;
                const share = c.text === was.text ? 1 : common / (a.size + b.size - common || 1);
                if (share >= bestShare) { best = c; bestShare = share; }
            }
            if (best) renamed.set(best.id, was.id);
        }
        if (!renamed.size) return renamed;

        const toNew = new Map([...renamed].map(([now, was]) => [was, now]));
        const convert = (id) => toNew.get(id) || id;
        state.favs = [...new Set(state.favs.map(convert))];
        state.recent = [...new Set(state.recent.map(convert))];
        state.seen = new Map([...state.seen].map(([id, at]) => [convert(id), at]));
        state.checks = new Map([...state.checks].map(([key, value]) => {
            const at = key.indexOf('|') + 1;
            return [key.slice(0, at) + convert(key.slice(at)), value];
        }));
        state.back.forEach((step) => { step.id = convert(step.id); });
        state.caseId = state.caseId && convert(state.caseId);
        writeList(FAV_KEY, state.favs);
        writeList(RECENT_KEY, state.recent);
        writeList(SEEN_KEY, [...state.seen]);
        return renamed;
    }

    /** Отмечает кейсы, текст которых изменился с прошлой загрузки. */
    function markChanges(before, cases, renamed = new Map()) {
        if (!before?.length) return;
        const old = new Map(before.map((c) => [c.id, c]));
        for (const c of cases) {
            const was = old.get(c.id) || old.get(renamed.get(c.id));
            c.changedAt = was && was.text === c.text && was.title === c.title ? was.changedAt || 0 : Date.now();
            c.isNew = was ? Boolean(was.isNew && c.changedAt === was.changedAt) : true;
        }
    }
    const isFresh = (c) => Boolean(c.changedAt) && Date.now() - c.changedAt < FRESH_MS;
    const isUnseen = (c) => isFresh(c) && (state.seen.get(c.id) || 0) < c.changedAt;
    const freshCases = () => [...state.byId.values()].filter(isFresh).sort((a, b) => b.changedAt - a.changedAt);

    function saveCache() {
        storageSet({
            v: CACHE_V,
            ts: Date.now(),
            sections: state.sections.map((s) => ({
                id: s.id, title: s.title, version: s.version, when: s.when || '',
                cases: (s.cases || []).map(({ id, title, group, anchor, html, text, steps, changedAt, isNew }) => ({ id, title, group, anchor, html, text, steps, changedAt, isNew })),
            })),
        });
    }

    async function sync(force = false) {
        if (state.loading) return;
        if (!force && Date.now() - state.lastCheck < RECHECK_MS && state.sections.length) return;
        state.loading = true;
        setStatus('loading', state.sections.length ? 'Проверяю обновления…' : 'Загружаю базу знаний…');
        try {
            const list = await api(`/rest/api/content/${ROOT_ID}/child/page?limit=100&expand=version`);
            const fresh = (list.results || []).map((p) => ({ id: String(p.id), title: p.title, version: p.version?.number || 0, when: p.version?.when || '' }));
            // Без входа Confluence отвечает не ошибкой, а пустым списком: сохранённую копию им не затираем
            if (!fresh.length) throw new Error('Confluence вернул пустой список. Войдите в Confluence и нажмите «Обновить»');
            const old = new Map(state.sections.map((s) => [s.id, s]));
            const toLoad = fresh.filter((f) => force || !old.get(f.id) || old.get(f.id).version !== f.version || !old.get(f.id).cases);
            let done = 0;
            let failed = 0;
            // Новую версию записываем только после успешной загрузки: иначе раздел с ошибкой
            // считался бы свежим и больше не обновлялся
            const next = fresh.map((f) => old.get(f.id) && !toLoad.includes(f)
                ? Object.assign(old.get(f.id), { title: f.title, when: f.when })
                : { ...f, version: old.get(f.id)?.version || 0, cases: old.get(f.id)?.cases || null });
            state.sections = next;
            const queue = [...toLoad];
            const worker = async () => {
                while (queue.length) {
                    const f = queue.shift();
                    const sec = state.sections.find((s) => s.id === f.id);
                    try {
                        const page = await api(`/rest/api/content/${f.id}?expand=body.view,version`);
                        const cases = kbParsePage(page.body?.view?.value || '', BASE, f.id);
                        const renamed = followRenamed(sec.cases, cases);
                        if (sec.version) markChanges(sec.cases, cases, renamed); // 0 — кэш прежнего формата, сравнивать не с чем
                        sec.cases = cases;
                        sec.failed = false;
                        sec.version = page.version?.number || f.version;
                    } catch (e) {
                        console.warn('[KB] раздел не загрузился:', f.title, e.message);
                        failed++;
                        sec.failed = true;
                    }
                    done++;
                    setStatus('loading', `Загружаю разделы: ${done}/${toLoad.length}`);
                    indexSections();
                    renderAll();
                }
            };
            await Promise.all([worker(), worker(), worker()]);
            indexSections();
            state.lastCheck = failed ? 0 : Date.now(); // с ошибкой — попробуем снова при следующем открытии
            if (toLoad.length > failed) saveCache();
            const total = state.byId.size;
            if (failed) setStatus('error', `Не загрузилось разделов: ${failed}. Нажмите «Обновить», чтобы повторить`);
            else setStatus('ok', toLoad.length ? `Обновлено разделов: ${toLoad.length} · кейсов: ${total}` : `Актуально · кейсов: ${total}`);
        } catch (e) {
            console.warn('[KB] синхронизация:', e);
            setStatus('error', state.sections.length
                ? `Показана сохранённая копия. ${e.message}`
                : `Не удалось загрузить: ${e.message}. Проверьте VPN и вход в Confluence.`);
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
            for (const c of n.childNodes) { const x = copy(c); if (x) el.appendChild(x); }
            return el;
        };
        const out = document.createDocumentFragment();
        for (const c of src.body.childNodes) { const x = copy(c); if (x) out.appendChild(x); }
        return out;
    }

    // ───────── Оформление ─────────
    const KB_CSS = `
#AF_Knowledge{background:transparent!important;border:0!important;box-shadow:none!important;padding:0!important}
.kb-win{--kb-bg:#0f1623;--kb-pane:#131c2b;--kb-pane2:#172235;--kb-line:#26354d;--kb-text:#e2e8f0;--kb-dim:#8ea0bb;--kb-acc:#6f8cff;--kb-acc2:#38bdf8;
  width:min(1180px,calc(100vw - 24px));height:min(780px,calc(100vh - 40px));display:flex;flex-direction:column;overflow:hidden;
  color:var(--kb-text);font:13.5px/1.55 -apple-system,BlinkMacSystemFont,"Segoe UI Variable Text","Segoe UI",Roboto,Arial,sans-serif;
  background:radial-gradient(120% 70% at 100% 0%,rgba(111,140,255,.12),transparent 55%),radial-gradient(90% 60% at 0% 100%,rgba(56,189,248,.07),transparent 60%),var(--kb-bg);
  border:1px solid #2c3b55;border-radius:18px;box-shadow:0 30px 80px rgba(2,8,20,.6),inset 0 1px rgba(255,255,255,.05)}
.kb-win *{box-sizing:border-box}
.kb-win ::-webkit-scrollbar{width:9px;height:9px}.kb-win ::-webkit-scrollbar-thumb{background:#2a3a55;border-radius:9px;border:2px solid transparent;background-clip:padding-box}
.kb-win ::-webkit-scrollbar-thumb:hover{background:#3a4f73;background-clip:padding-box}.kb-win ::-webkit-scrollbar-track{background:transparent}
.kb-head{display:flex;align-items:center;gap:12px;padding:12px 14px;border-bottom:1px solid var(--kb-line);cursor:grab;flex:none}
.kb-head:active{cursor:grabbing}
.kb-logo{display:flex;align-items:center;gap:9px;font-weight:800;font-size:15px;white-space:nowrap;letter-spacing:.2px}
.kb-logo i{width:30px;height:30px;border-radius:9px;display:grid;place-items:center;font-style:normal;background:linear-gradient(135deg,#6f8cff,#38bdf8);box-shadow:0 6px 18px -6px #6f8cff}
.kb-search{flex:1;position:relative;max-width:560px;margin:0 auto;cursor:auto}
.kb-search input{width:100%;height:38px;padding:0 70px 0 38px;border-radius:11px;border:1px solid var(--kb-line);background:rgba(10,16,27,.7);color:var(--kb-text);font-size:14px;outline:none;transition:border-color .15s,box-shadow .15s}
.kb-search input::-webkit-search-cancel-button{display:none;-webkit-appearance:none}
.kb-search input:focus{border-color:var(--kb-acc);box-shadow:0 0 0 3px rgba(111,140,255,.2)}
.kb-search>svg{position:absolute;left:12px;top:11px;width:16px;height:16px;color:var(--kb-dim)}
.kb-search kbd{position:absolute;right:10px;top:9px;font:11px/18px inherit;padding:0 7px;border-radius:6px;border:1px solid var(--kb-line);color:var(--kb-dim);background:var(--kb-pane)}
.kb-search .kb-x{position:absolute;right:38px;top:7px;width:24px;height:24px;border:0;border-radius:6px;background:transparent;color:var(--kb-dim);cursor:pointer;display:none}
.kb-search.has .kb-x{display:block}.kb-search .kb-x:hover{color:#fff;background:#223047}
.kb-ibtn{width:34px;height:34px;flex:none;border-radius:10px;border:1px solid var(--kb-line);background:var(--kb-pane);color:#cbd5e1;cursor:pointer;display:grid;place-items:center;transition:background .15s,border-color .15s,transform .15s}
.kb-ibtn:hover{background:#1d2a40;border-color:#3a4d6e;color:#fff}.kb-ibtn svg{width:16px;height:16px}
.kb-ibtn.spin svg{animation:kbSpin 1s linear infinite}@keyframes kbSpin{to{transform:rotate(360deg)}}
.kb-close:hover{background:#3b1d24;border-color:#7f2d3a;color:#fecaca}
.kb-body{flex:1;min-height:0;display:grid;grid-template-columns:232px 330px 1fr}
.kb-nav,.kb-list{min-height:0;overflow:auto;border-right:1px solid var(--kb-line)}
.kb-nav{padding:10px 8px;background:rgba(10,16,27,.35)}
.kb-nav h6{margin:12px 10px 6px;font-size:10.5px;letter-spacing:1.2px;text-transform:uppercase;color:#64748b;font-weight:700}
.kb-nb{width:100%;display:flex;align-items:center;gap:9px;padding:8px 10px;border:0;border-radius:10px;background:transparent;color:#cbd5e1;font:inherit;font-size:13px;text-align:left;cursor:pointer;transition:background .12s,color .12s}
.kb-nb:hover{background:#18243a;color:#fff}
.kb-nb.on{background:linear-gradient(90deg,rgba(111,140,255,.24),rgba(111,140,255,.06));color:#fff;box-shadow:inset 0 0 0 1px rgba(111,140,255,.35)}
.kb-nb .e{width:22px;text-align:center;font-size:15px;flex:none}.kb-nb .t{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kb-nb .c{font-size:11px;color:var(--kb-dim);background:#1a2638;border-radius:20px;padding:0 7px;line-height:18px}
.kb-nb.on .c{background:rgba(111,140,255,.3);color:#fff}
.kb-list{padding:0 0 10px}
.kb-lh{position:sticky;top:0;z-index:2;padding:12px 14px 10px;background:linear-gradient(var(--kb-bg) 75%,transparent);display:flex;align-items:baseline;gap:8px}
.kb-lh b{font-size:14px;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.kb-lh span{font-size:11.5px;color:var(--kb-dim)}
.kb-grp{margin:10px 14px 4px;font-size:11px;font-weight:700;color:#7dd3fc;letter-spacing:.3px}
.kb-it{position:relative;display:block;width:calc(100% - 16px);margin:2px 8px;padding:9px 34px 9px 12px;border:1px solid transparent;border-radius:11px;background:transparent;color:var(--kb-text);text-align:left;font:inherit;cursor:pointer;transition:background .12s,border-color .12s}
.kb-it:hover,.kb-it.kb-kbd{background:#162135;border-color:#24344d}
.kb-it.on{background:linear-gradient(135deg,rgba(111,140,255,.2),rgba(56,189,248,.08));border-color:rgba(111,140,255,.45)}
.kb-it .tt{display:block;font-weight:600;font-size:13px;line-height:1.35}
.kb-it .mt{display:flex;gap:6px;flex-wrap:wrap;margin-top:4px;font-size:11px;color:var(--kb-dim)}
.kb-it .mt em{font-style:normal;padding:0 6px;border-radius:5px;background:#1b2840}
.kb-it .mt .ck{color:#86efac;background:rgba(34,197,94,.12)}
.kb-it .sn{display:block;margin-top:5px;font-size:12px;color:#9fb0c8;line-height:1.4;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.kb-it mark,.kb-art mark.kb-hl{background:rgba(250,204,21,.28);color:#fde68a;border-radius:3px;padding:0 1px}
.kb-star{position:absolute;right:8px;top:8px;width:22px;height:22px;border:0;border-radius:6px;background:transparent;color:#475569;cursor:pointer;font-size:14px;line-height:22px;opacity:0;transition:opacity .12s,color .12s}
.kb-it:hover .kb-star,.kb-star.on{opacity:1}.kb-star.on{color:#facc15}.kb-star:hover{color:#fde047;background:#22314a}
.kb-empty{padding:28px 18px;color:var(--kb-dim);text-align:center;font-size:13px;line-height:1.6}
.kb-empty b{display:block;font-size:30px;margin-bottom:6px}
.kb-skel{margin:6px 8px;height:52px;border-radius:11px;background:linear-gradient(90deg,#141e2f 0,#1c2a41 50%,#141e2f 100%);background-size:200% 100%;animation:kbSk 1.2s infinite}
@keyframes kbSk{to{background-position:-200% 0}}
.kb-reader{min-height:0;overflow:auto;position:relative}
.kb-rh{position:sticky;top:0;z-index:3;padding:16px 24px 12px;background:linear-gradient(var(--kb-bg) 80%,rgba(15,22,35,0));}
.kb-bc{font-size:11.5px;color:var(--kb-dim);display:flex;gap:6px;flex-wrap:wrap}.kb-bc span+span::before{content:"›";margin-right:6px;color:#475569}
.kb-rt{display:flex;align-items:flex-start;gap:10px;margin-top:4px}
.kb-rt h2{flex:1;margin:0;font-size:19px;line-height:1.3;font-weight:800;color:#f8fafc}
.kb-acts{display:flex;gap:6px;flex:none}
.kb-acts .kb-ibtn.on{color:#facc15;border-color:#6b5a1e;background:#2a2412}
.kb-prog{margin-top:10px;display:flex;align-items:center;gap:10px;font-size:12px;color:var(--kb-dim)}
.kb-prog .bar{flex:1;height:6px;border-radius:6px;background:#1b2840;overflow:hidden}
.kb-prog .bar i{display:block;height:100%;width:0;border-radius:6px;background:linear-gradient(90deg,#22c55e,#4ade80);transition:width .25s}
.kb-prog button{border:1px solid var(--kb-line);background:var(--kb-pane);color:#cbd5e1;border-radius:8px;padding:2px 9px;font:inherit;font-size:11.5px;cursor:pointer}
.kb-prog button:hover{color:#fff;border-color:#3a4d6e}
.kb-prog.done{color:#86efac}
.kb-art{padding:4px 24px 40px;font-size:13.8px;line-height:1.65;color:#d6deea;max-width:900px}
.kb-art p{margin:0 0 10px}.kb-art h3,.kb-art h4{margin:20px 0 8px;color:#f1f5f9;font-size:15px}.kb-art h4{font-size:14px}
.kb-art a{color:#8fb1ff;text-decoration:none;border-bottom:1px solid rgba(143,177,255,.3)}.kb-art a:hover{color:#bcd0ff;border-color:#bcd0ff}
.kb-art a.kb-int{color:#7dd3fc;border-bottom-style:dashed}
.kb-art ul,.kb-art ol{margin:0 0 12px;padding-left:22px}.kb-art li{margin:3px 0}
.kb-art code{font:12.5px/1.4 ui-monospace,SFMono-Regular,Consolas,monospace;background:#1b2740;border:1px solid #273856;border-radius:6px;padding:1px 6px;color:#fbcfe8;cursor:copy}
.kb-art code:hover{border-color:#6f8cff}
.kb-art pre{position:relative;margin:0 0 12px;padding:12px 14px;border-radius:10px;background:#0b111c;border:1px solid #23324a;overflow:auto}
.kb-art pre code{background:none;border:0;padding:0;color:#e2e8f0;cursor:text;white-space:pre}
.kb-copy{position:absolute;top:8px;right:8px;border:1px solid #2c3d5a;background:#16223a;color:#cbd5e1;border-radius:7px;padding:2px 9px;font-size:11px;cursor:pointer}
.kb-copy:hover{color:#fff;border-color:#6f8cff}
.kb-art table{width:100%;border-collapse:separate;border-spacing:0;margin:0 0 14px;border:1px solid #26364f;border-radius:10px;overflow:hidden;font-size:13px}
.kb-art th{background:#18253b;color:#e2e8f0;text-align:left;font-weight:700}
.kb-art th,.kb-art td{padding:8px 10px;border-bottom:1px solid #22314a;border-right:1px solid #22314a;vertical-align:top}
.kb-art tr:last-child td{border-bottom:0}.kb-art td:last-child,.kb-art th:last-child{border-right:0}
.kb-art tr:nth-child(even) td{background:rgba(255,255,255,.015)}
.kb-art img{max-width:100%;height:auto;border-radius:10px;border:1px solid #26364f;margin:6px 0;cursor:zoom-in;background:#121a29;min-height:40px;min-width:80px}
.kb-art img.kb-ld{opacity:.4}
.kb-art details{margin:0 0 10px;border:1px solid #26364f;border-radius:10px;background:rgba(19,28,43,.6);overflow:hidden}
.kb-art summary{cursor:pointer;padding:9px 12px;font-weight:600;color:#c7d2fe;list-style:none;display:flex;align-items:center;gap:8px}
.kb-art summary::-webkit-details-marker{display:none}
.kb-art summary::before{content:"";width:7px;height:7px;border-right:2px solid currentColor;border-bottom:2px solid currentColor;transform:rotate(-45deg);transition:transform .15s;flex:none}
.kb-art details[open]>summary::before{transform:rotate(45deg)}
.kb-art details[open]>summary{border-bottom:1px solid #22314a}
.kb-art details>:not(summary){margin-left:12px;margin-right:12px}.kb-art details>:nth-child(2){margin-top:10px}
.kb-art aside{--c:#38bdf8;margin:0 0 12px;padding:10px 14px 10px 40px;border-radius:10px;position:relative;background:color-mix(in srgb,var(--c) 9%,transparent);border:1px solid color-mix(in srgb,var(--c) 35%,transparent)}
.kb-art aside::before{content:"i";position:absolute;left:12px;top:11px;width:18px;height:18px;border-radius:50%;background:var(--c);color:#0b111c;font:800 12px/18px Georgia,serif;text-align:center}
.kb-art aside[data-callout=warning]{--c:#f87171}.kb-art aside[data-callout=warning]::before{content:"!";font-family:inherit}
.kb-art aside[data-callout=note]{--c:#fbbf24}.kb-art aside[data-callout=note]::before{content:"!";font-family:inherit}
.kb-art aside[data-callout=tip]{--c:#4ade80}.kb-art aside[data-callout=tip]::before{content:"✓";font-family:inherit}
.kb-art aside>:last-child{margin-bottom:0}.kb-callout-title{display:block;margin-bottom:4px;color:#f1f5f9}
.kb-art ol.kb-check{list-style:none;padding-left:0;counter-reset:kbst}
.kb-art ol.kb-check>li{counter-increment:kbst;position:relative;margin:6px 0;padding:8px 12px 8px 44px;border-radius:10px;border:1px solid #22314a;background:rgba(19,28,43,.55);cursor:pointer;transition:background .15s,border-color .15s,opacity .15s}
.kb-art ol.kb-check>li:hover{border-color:#34507a;background:#16223a}
.kb-art ol.kb-check>li::before{content:counter(kbst);position:absolute;left:10px;top:8px;width:22px;height:22px;border-radius:7px;border:1.5px solid #3d5275;color:#93a4bf;font-size:11.5px;font-weight:700;line-height:19px;text-align:center;transition:all .15s}
.kb-art ol.kb-check>li.ok{border-color:rgba(74,222,128,.35);background:rgba(34,197,94,.07)}
.kb-art ol.kb-check>li.ok::before{content:"✓";background:#22c55e;border-color:#22c55e;color:#04210f}
.kb-art ol.kb-check>li.ok>*:not(ol):not(ul),.kb-art ol.kb-check>li.ok{color:#9fb3a8}
.kb-welcome{padding:40px 36px;max-width:720px}
.kb-welcome h2{margin:0 0 8px;font-size:22px;color:#f8fafc}.kb-welcome p{color:#9fb0c8;margin:0 0 18px}
.kb-cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:10px}
.kb-card{padding:14px;border-radius:13px;border:1px solid #24344d;background:linear-gradient(160deg,#162135,#111a2a);cursor:pointer;text-align:left;color:var(--kb-text);font:inherit;transition:transform .15s,border-color .15s,box-shadow .15s}
.kb-card:hover{transform:translateY(-2px);border-color:#3f5a8a;box-shadow:0 10px 24px -12px #6f8cff}
.kb-card .e{font-size:22px}.kb-card b{display:block;margin:6px 0 2px;font-size:13.5px}.kb-card span{font-size:11.5px;color:var(--kb-dim)}
.kb-tips{margin-top:20px;display:flex;flex-wrap:wrap;gap:8px 16px;font-size:12px;color:#7c8ca6}.kb-tips kbd{border:1px solid var(--kb-line);border-radius:5px;padding:0 6px;background:var(--kb-pane);color:#cbd5e1;font:11px/18px inherit}
.kb-foot{flex:none;display:flex;align-items:center;gap:8px;padding:6px 14px;border-top:1px solid var(--kb-line);font-size:11.5px;color:var(--kb-dim)}
.kb-dot{width:8px;height:8px;border-radius:50%;background:#64748b;flex:none}
.kb-foot[data-s=ok] .kb-dot{background:#22c55e;box-shadow:0 0 8px #22c55e}.kb-foot[data-s=loading] .kb-dot{background:#38bdf8;animation:kbPulse 1s infinite}
.kb-foot[data-s=error] .kb-dot{background:#f87171}.kb-foot[data-s=error]{color:#fca5a5}
@keyframes kbPulse{50%{opacity:.3}}
.kb-foot a{margin-left:auto;color:var(--kb-dim);text-decoration:none}.kb-foot a:hover{color:#fff}
.kb-toast{position:absolute;left:50%;bottom:44px;transform:translate(-50%,10px);padding:7px 14px;border-radius:9px;background:#1e2b44;border:1px solid #3a4f73;color:#e2e8f0;font-size:12.5px;opacity:0;pointer-events:none;transition:all .2s;z-index:10}
.kb-toast.on{opacity:1;transform:translate(-50%,0)}
.kb-lb{position:fixed;inset:0;z-index:2147483000;background:rgba(3,7,15,.86);display:grid;place-items:center;cursor:zoom-out;backdrop-filter:blur(4px)}
.kb-lb img{max-width:94vw;max-height:92vh;border-radius:12px;box-shadow:0 20px 70px #000}
/* ===== Палитра и размеры, общие с остальными окнами ===== */
.kb-win{--kb-bg:#111827;--kb-pane:#182335;--kb-pane2:#1a2536;--kb-line:#2f3d54;--kb-text:#edf2fb;--kb-dim:#a6b4cb;--kb-acc:#829fff;--kb-acc2:#7293ed;
  position:relative;font-family:Inter,"Segoe UI",Roboto,Arial,sans-serif;resize:both;min-width:min(700px,calc(100vw - 24px));min-height:420px;max-width:calc(100vw - 16px);max-height:calc(100vh - 16px);container-type:inline-size;
  background:radial-gradient(circle at 95% 0%,rgba(105,137,238,.13),transparent 40%),var(--kb-bg);border-color:#344258}
.kb-win svg.k{width:18px;height:18px;flex:none;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.kb-logo{font-weight:700;letter-spacing:0}.kb-logo i{background:linear-gradient(135deg,#547ce1,#3a5bb5);box-shadow:none;color:#fff}
.kb-search input{background:#0d1625;border-color:#3a4961}
.kb-body{grid-template-columns:236px 336px minmax(0,1fr)}
.kb-nav h6{font-size:12px;letter-spacing:0;text-transform:none;color:var(--kb-dim);font-weight:600}
.kb-nb{gap:10px;padding:7px 9px}.kb-nb .c,.kb-lh span,.kb-it .mt,.kb-bc,.kb-foot,.kb-grp,.kb-card span,.kb-copy{font-size:12px}
.kb-nb .c.new{color:#fff;background:#4268c9}
.kb-nb.on{background:rgba(66,104,201,.38);box-shadow:none}
.kb-ico{--c:#a9c0ff;display:grid;place-items:center;flex:none;width:28px;height:28px;border-radius:8px;color:var(--c);background:color-mix(in srgb,var(--c) 15%,transparent);font-size:15px}
.kb-nb .kb-ico svg.k{width:17px;height:17px}
.kb-it{padding:10px 36px 10px 12px}.kb-it .tt{font-size:14px}.kb-it .sn{font-size:13px;color:#b4c1d6}
.kb-it.on{background:rgba(66,104,201,.32);border-color:#7293ed}
.kb-it .mt em{display:inline-flex;align-items:center;gap:4px;padding:1px 7px;background:rgba(148,163,184,.13)}
.kb-it .mt .ck{color:#a7f3c9;background:rgba(34,197,94,.13)}.kb-it .mt .up{color:#cfdcff;background:rgba(66,104,201,.45)}
.kb-it .kb-star{color:#7485a0}.kb-star svg.k{width:15px;height:15px;display:block;margin:auto}.kb-star.on svg.k{fill:currentColor}
.kb-note{margin:0 14px 8px;padding:8px 11px;color:#fde08a;background:rgba(245,158,11,.12);border:1px solid rgba(245,158,11,.3);border-radius:9px;font-size:13px;line-height:1.45}
.kb-empty b{font-size:0;color:#7485a0}.kb-empty b svg.k{width:34px;height:34px}
.kb-empty button,.kb-find button,.kb-toc button{font:inherit;cursor:pointer}
.kb-empty button{margin-top:12px;padding:7px 14px;color:#fff;background:#4268c9;border:1px solid #7293ed;border-radius:9px;font-weight:600}
.kb-rh{padding:14px 24px 10px;background:var(--kb-bg);border-bottom:1px solid var(--kb-line)}
.kb-rt h2{font-size:20px;font-weight:700;text-wrap:balance}
.kb-acts .kb-ibtn.on{color:#facc15}.kb-acts .kb-ibtn[data-act=focus].on{color:#fff;background:#4268c9;border-color:#7293ed}
.kb-toc{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}
.kb-toc button{max-width:220px;padding:3px 10px;overflow:hidden;color:#d5e0f3;background:rgba(148,163,184,.12);border:1px solid rgba(148,163,184,.22);border-radius:8px;font-size:12.5px;font-weight:500;text-overflow:ellipsis;white-space:nowrap}
.kb-toc button::before{content:"";display:inline-block;width:7px;height:7px;margin-right:6px;border-radius:50%;background:var(--c,#94a3b8)}
.kb-toc button:hover{color:#fff;border-color:#7799e2}
.kb-find{display:flex;align-items:center;gap:6px;margin-top:10px;color:#fde68a;font-size:12.5px}
.kb-find button{display:grid;place-items:center;width:26px;height:26px;color:#fde68a;background:rgba(250,204,21,.1);border:1px solid rgba(250,204,21,.28);border-radius:7px}
.kb-find button:hover{background:rgba(250,204,21,.22)}.kb-find svg.k{width:14px;height:14px}
.kb-art{padding:18px 24px 40px;font-size:14.5px;color:#dbe3ef}
.kb-art mark.kb-hl.now{background:#facc15;color:#1b1300}
.kb-art summary .kb-tpl{margin-left:auto;padding:3px 10px;color:#fff;background:#4268c9;border:1px solid #7293ed;border-radius:7px;font:600 12px Inter,"Segoe UI",sans-serif;cursor:pointer}
.kb-art summary .kb-tpl:hover{background:#547ce1}
.kb-art .kb-flash{animation:kbFlash 1.4s ease-out}@keyframes kbFlash{0%{box-shadow:0 0 0 3px #829fff}100%{box-shadow:0 0 0 3px transparent}}
.kb-card{display:flex;align-items:center;gap:12px;padding:13px;background:var(--kb-pane2)}.kb-card:hover{box-shadow:none;background:#20304a}
.kb-card .kb-ico{width:40px;height:40px;border-radius:11px;font-size:20px}.kb-card .kb-ico svg.k{width:22px;height:22px}
.kb-card b{margin:0 0 2px;font-size:14px;line-height:1.3}
.kb-cards{grid-template-columns:repeat(auto-fill,minmax(230px,1fr))}
.kb-welcome p{color:#b4c1d6;font-size:14px}.kb-tips{color:var(--kb-dim)}
.kb-foot{padding-right:26px}
.kb-focus .kb-body{grid-template-columns:minmax(0,1fr)}.kb-focus :is(.kb-nav,.kb-list){display:none}.kb-focus .kb-art{margin:0 auto}
.kb-it .kb-star.on{color:#facc15}.kb-card .kb-ico{color:var(--c)}.kb-search input{font-family:inherit}.kb-it .mt em{max-width:100%}
@container (max-width:980px){.kb-body{grid-template-columns:62px 290px minmax(0,1fr)}.kb-nb{justify-content:center}.kb-nb :is(.t,.c:not(.new)),.kb-nav h6{display:none}.kb-nb .c.new{position:absolute;right:2px;top:0}.kb-nb{position:relative}.kb-art,.kb-rh{padding-left:16px;padding-right:16px}}
@container (max-width:760px){.kb-logo{font-size:0;gap:0}.kb-body{grid-template-columns:62px 230px minmax(0,1fr)}}
.kb-lb button{position:absolute;top:50%;display:grid;place-items:center;width:44px;height:44px;color:#fff;background:rgba(27,40,60,.85);border:1px solid #3c4d68;border-radius:50%;cursor:pointer}
.kb-lb svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
@media (prefers-reduced-motion:reduce){.kb-win *{animation:none!important;transition:none!important}}
`;

    const ICON = {
        search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
        refresh: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/></svg>',
        ext: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>',
        close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>',
        link: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></svg>',
        back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>',
        wide: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5"/></svg>',
        star: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/></svg>',
    };

    const kIcon = (body) => `<svg class="k" viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;
    const K = {
        book: '<path d="M4 5.5A2.5 2.5 0 016.5 3H20v15H6.5A2.5 2.5 0 004 20.5zM4 20.5A2.5 2.5 0 006.5 21H20v-3M8.5 7.5h7M8.5 11h5"/>',
        home: '<path d="M4 11l8-7 8 7v8a1.5 1.5 0 01-1.5 1.5h-13A1.5 1.5 0 014 19zM10 20.5V14h4v6.5"/>',
        star: '<path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1.1 5.9-5.3-2.9-5.3 2.9 1.1-5.9-4.3-4.1 5.9-.8z"/>',
        clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3.5 2"/>',
        fresh: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M12 9l1 2 2 1-2 1-1 2-1-2-2-1 2-1z"/>',
        find: '<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/>',
        box: '<path d="M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8"/>',
        check: '<path d="M5 12.5l4.5 4.5L19 7"/>',
        up: '<path d="M6 15l6-6 6 6"/>',
        down: '<path d="M6 9l6 6 6-6"/>',
    };
    const K_HOME = K.home;
    // Прежние эмодзи (настройка «Новые иконки → База знаний» = выкл). ★ — текстом: он красится в «избранное»
    Object.entries({ book: '📚', home: '🧭', star: '★', clock: '🕘', find: '🔍', box: '📭' })
        .forEach(([name, emoji]) => { K[name] = emojiMark('know', emoji) + K[name]; });
    // Раздел узнаём по названию; незнакомый останется с эмодзи из Confluence
    const SECTION_ICONS = [
        [/подключени/i, '#fbbf24', '<path d="M13 3L5 13.5h6L10 21l8-10.5h-6z"/>', 'Подключение к уроку'],
        [/личн\S* кабинет/i, '#7dd3fc', K_HOME, 'Личный кабинет'],
        [/оплат/i, '#4ade80', '<rect x="3" y="6" width="18" height="13" rx="2.5"/><path d="M3 10.5h18M7 15h3"/>', 'Оплата'],
        [/(^|\s)дз(\s|$)|домашн/i, '#fdba74', '<path d="M6 3.5h9l4 4v13H6zM15 3.5v4h4M9 12h6M9 16h4"/>', 'Домашние задания'],
        [/мобильн|приложени/i, '#c4b5fd', '<rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18.5h2"/>', 'Мобильное приложение'],
        [/авториз/i, '#facc15', '<rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8 10.5V8a4 4 0 018 0v2.5M12 14.5v2"/>', 'Авторизация'],
        [/связ/i, '#fb7185', '<rect x="3" y="7" width="12" height="10" rx="2.5"/><path d="M15 11l6-3v8l-6-3z"/>', 'Связь на уроке'],
        [/функционал/i, '#5eead4', '<path d="M10 4.5a2 2 0 014 0V7h4.5v4.5H16a2 2 0 000 4h2.5V20H14v-2.500a2 2 0 00-4 0V20H5.500V7H10z"/>', 'Функции на уроке'],
        [/отзыв|пожелани/i, '#f9a8d4', '<path d="M4 5h16v11H11l-4.500 4V16H4zM8 9h8M8 12h5"/>'],
        [/обучени/i, '#93c5fd', '<path d="M2.500 9.500L12 5l9.500 4.500L12 14zM6.500 11.500V16c3 2.500 8 2.500 11 0v-4.500M21.500 9.500V15"/>', 'Страница «Обучение»'],
        [/прочее/i, '#cbd5e1', '<path d="M5 5h5v5H5zM14 5h5v5h-5zM5 14h5v5H5zM14 14h5v5h-5z"/>'],
    ];
    /** Короткое название: «Проблемы с…» в узкой колонке обрезалось на самом важном. */
    function shortTitle(title) {
        const text = splitEmoji(title)[1];
        const rule = SECTION_ICONS.find(([re]) => re.test(text));
        // Под одно правило попали два раздела — короткие названия совпали бы, оставляем полные
        const same = rule ? state.sections.filter((s) => rule[0].test(splitEmoji(s.title)[1])).length : 0;
        return rule?.[3] && same === 1 ? rule[3] : text;
    }
    function sectionIcon(title) {
        const [emoji, text] = splitEmoji(title);
        const known = SECTION_ICONS.find(([re]) => re.test(text));
        return known
            ? `<span class="kb-ico" style="--c:${known[1]}">${kIcon(emojiMark('know', esc(emoji)) + known[2])}</span>`
            : `<span class="kb-ico">${esc(emoji)}</span>`;
    }

    const markup = `
<div class="kb-win">
  <div class="kb-head chmaf-drag-handle" id="knw_drag_handle">
    <div class="kb-logo"><i>${kIcon(K.book)}</i>База знаний</div>
    <label class="kb-search" id="kb-searchwrap">${ICON.search}
      <input id="kb-search" type="search" autocomplete="off" spellcheck="false" placeholder="Поиск по всем кейсам: кнопка входа, 403, автоплатёж">
      <button class="kb-x" id="kb-clear" type="button" title="Очистить">✕</button><kbd>/</kbd>
    </label>
    <button class="kb-ibtn" id="kb-refresh" type="button" title="Обновить из Confluence">${ICON.refresh}</button>
    <button class="kb-ibtn kb-close" id="hideMeKnowledge" type="button" title="Закрыть (Esc)">${ICON.close}</button>
  </div>
  <div class="kb-body">
    <nav class="kb-nav" id="kb-nav"></nav>
    <div class="kb-list" id="kb-list"></div>
    <div class="kb-reader" id="kb-reader"></div>
  </div>
  <div class="kb-foot" id="kb-foot" data-s="idle"><span class="kb-dot"></span><span id="kb-status">—</span>
    <a href="${ROOT_URL}" target="_blank" rel="noopener noreferrer">Раздел в Confluence ↗</a></div>
  <div class="kb-toast" id="kb-toast"></div>
</div>`;

    if (!document.getElementById('kb-styles')) {
        const st = document.createElement('style');
        st.id = 'kb-styles';
        st.textContent = KB_CSS;
        document.head.appendChild(st);
    }
    createWindow('AF_Knowledge', 'winTopKnwoledge', 'winLeftKnwoledge', markup);

    const $ = (id) => document.getElementById(id);
    const dom = {
        win: $('AF_Knowledge'), root: $('AF_Knowledge')?.querySelector('.kb-win'), nav: $('kb-nav'), list: $('kb-list'), reader: $('kb-reader'),
        search: $('kb-search'), searchWrap: $('kb-searchwrap'), foot: $('kb-foot'), status: $('kb-status'),
        refresh: $('kb-refresh'), toast: $('kb-toast'),
    };
    if (!dom.win || !dom.list) return;

    // ───────── Помощники ─────────
    function setStatus(s, text) {
        dom.foot.dataset.s = s;
        dom.status.textContent = text;
        dom.refresh.classList.toggle('spin', s === 'loading');
    }
    let toastT = 0;
    function toast(text) {
        dom.toast.textContent = text;
        dom.toast.classList.add('on');
        clearTimeout(toastT);
        toastT = setTimeout(() => dom.toast.classList.remove('on'), 1600);
    }
    async function copy(text, what = 'Скопировано') {
        try { await navigator.clipboard.writeText(text); toast(`✓ ${what}`); }
        catch { toast('Не удалось скопировать'); }
    }
    function splitEmoji(title) {
        const m = String(title).match(/^(\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic})*)\s*(.*)$/u);
        return m ? [m[1], m[2]] : ['📄', title];
    }
    const sectionOf = (c) => state.sections.find((s) => s.id === c.sectionId);
    const caseUrl = (c) => `${BASE}/pages/viewpage.action?pageId=${c.sectionId}${c.anchor ? '#' + encodeURIComponent(c.anchor) : ''}`;
    const words = (query) => norm(query).split(/[^\p{L}\p{N}_.-]+/u).filter((t) => t.length > 1);
    const reEsc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

    /** Основа слова, чтобы «оплата» находила и «оплаты», и «оплатой». */
    function stem(word) {
        if (!/^[а-я]{5,}$/.test(word)) return word;
        const cut = word.replace(/(?:иями|ями|ами|ого|его|ому|ему|ыми|ими|ется|ются|ится|ться|ать|ять|ить|еть|ой|ей|ий|ый|ая|яя|ое|ее|ые|ие|ия|ию|ии|ов|ев|ам|ям|ах|ях|ом|ем|ую|юю|[ыиаяоеуюьй])$/, '');
        return cut.length >= 4 ? cut : word;
    }
    const EN = '`qwertyuiop[]asdfghjkl;\'zxcvbnm,.';
    const RU = 'ёйцукенгшщзхъфывапролджэячсмитьбю';
    const swapLayout = (text) => [...text.toLowerCase()].map((ch) => {
        const en = EN.indexOf(ch);
        const ru = RU.indexOf(ch);
        return en >= 0 ? RU[en] : ru >= 0 ? EN[ru] : ch;
    }).join('');

    /** Отличаются ли слова не больше чем на max правок (перестановка соседних букв — одна правка). */
    function near(a, b, max) {
        if (Math.abs(a.length - b.length) > max) return Infinity;
        let prev2 = [], prev = Array.from({ length: b.length + 1 }, (_, i) => i);
        for (let i = 1; i <= a.length; i++) {
            const row = [i];
            for (let j = 1; j <= b.length; j++) {
                row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
                if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], prev2[j - 2] + 1);
            }
            if (Math.min(...row) > max) return Infinity;
            [prev2, prev] = [prev, row];
        }
        return prev[b.length] <= max ? prev[b.length] : Infinity;
    }
    function fixTypo(word) {
        if (word.length < 4) return word;
        if (!vocabulary) {
            vocabulary = new Map();
            for (const c of state.byId.values()) {
                for (const w of c._n.match(/[а-яa-z]{4,}/g) || []) vocabulary.set(w, (vocabulary.get(w) || 0) + 1);
            }
        }
        // Сравниваем основы: окончание не должно считаться опечаткой
        const root = stem(word);
        const max = root.length > 6 ? 2 : 1;
        let best = word, bestD = Infinity, bestN = 0;
        for (const [w, n] of vocabulary) {
            const d = near(root, stem(w), max);
            if (d < bestD || (d === bestD && d !== Infinity && n > bestN)) { best = w; bestD = d; bestN = n; }
        }
        return best;
    }

    /** Кейсы, где есть все слова (или хотя бы часть, если partial). */
    function match(list, partial = false) {
        const ts = list.map((t) => ({ t, s: stem(t) }));
        const res = [];
        for (const c of state.byId.values()) {
            const found = ts.filter(({ s }) => c._n.includes(s));
            if (!found.length || (!partial && found.length < ts.length)) continue;
            let score = found.length * 20;
            const group = norm(c.group);
            for (const { t, s } of found) {
                if (c._t.includes(s)) score += 10;
                if (group.includes(s)) score += 3;
                if (c._n.includes(t)) score += 2;
                score += Math.min(5, c._n.split(s).length - 1);
            }
            if (c._n.includes(list.join(' '))) score += 12; // фраза целиком
            if (state.favs.includes(c.id)) score += 2;
            res.push([score, c]);
        }
        return res.sort((x, y) => y[0] - x[0]).slice(0, 80).map((x) => x[1]);
    }

    /** Поиск: точный → другая раскладка → опечатки → часть слов. note объясняет, что подставили. */
    function search() {
        const list = words(state.query);
        state.hits = list.map(stem);
        if (!list.length) return { items: [], note: '' };

        let items = match(list);
        if (items.length) return { items, note: '' };

        const attempts = [words(swapLayout(state.query)), list.map((t) => ([...state.byId.values()].some((c) => c._n.includes(stem(t))) ? t : fixTypo(t)))];
        for (const attempt of attempts) {
            if (!attempt.length || attempt.join() === list.join()) continue;
            items = match(attempt);
            if (items.length) {
                state.hits = attempt.map(stem);
                return { items, note: `Показаны результаты для «${attempt.join(' ')}»` };
            }
        }
        if (list.length > 1) {
            items = match(list, true);
            if (items.length) return { items, note: 'Всех слов сразу нигде нет. Показаны кейсы, где есть часть из них' };
        }
        return { items: [], note: '' };
    }

    /** Одно выражение на все слова: по очереди подсветка портила собственные теги <mark>. */
    function hitRegExp(ts) {
        if (!ts.length) return null;
        const parts = [...ts].sort((a, b) => b.length - a.length)
            .map((t) => reEsc(t).replace(/е/g, '[её]') + (/^[а-я]{4,}$/.test(t) ? '[а-яё]*' : ''));
        return new RegExp(`(${parts.join('|')})`, 'giu');
    }
    function marked(text, ts) {
        const re = hitRegExp(ts);
        if (!re) return esc(text);
        return String(text).split(re).map((part, i) => (i % 2 ? `<mark>${esc(part)}</mark>` : esc(part))).join('');
    }
    function snippet(c, ts) {
        const low = norm(c.text);
        const found = ts.map((t) => low.indexOf(t)).filter((p) => p >= 0);
        const from = found.length ? Math.max(0, Math.min(...found) - 50) : 0;
        return marked((from ? '…' : '') + c.text.slice(from, from + 170), ts);
    }

    // ───────── Навигация ─────────
    function renderNav() {
        const navBtn = (key, icon, title, count, isNew = false) =>
            `<button class="kb-nb${state.section === key ? ' on' : ''}" data-sec="${esc(key)}" title="${esc(title)}">${icon}<span class="t">${esc(title)}</span>${count != null ? `<span class="c${isNew ? ' new' : ''}">${count}</span>` : ''}</button>`;
        const ico = (name, color) => `<span class="kb-ico" style="--c:${color}">${kIcon(K[name])}</span>`;
        const fresh = freshCases();
        const unseen = fresh.filter(isUnseen).length;
        let h = navBtn('home', ico('home', '#a9c0ff'), 'Главная', null);
        h += navBtn('fav', ico('star', '#facc15'), 'Избранное', state.favs.filter((id) => state.byId.has(id)).length);
        h += navBtn('recent', ico('clock', '#7dd3fc'), 'Недавние', state.recent.filter((id) => state.byId.has(id)).length);
        if (fresh.length) h += navBtn('fresh', ico('fresh', '#86efac'), 'Обновлённые', unseen || fresh.length, unseen > 0);
        h += '<h6>Разделы</h6>';
        if (!state.sections.length) h += '<div class="kb-skel"></div><div class="kb-skel"></div><div class="kb-skel"></div>';
        for (const s of state.sections) {
            h += navBtn(s.id, sectionIcon(s.title), shortTitle(s.title), s.cases ? s.cases.length : s.failed ? '!' : '…');
        }
        dom.nav.innerHTML = h;
    }

    // ───────── Список кейсов ─────────
    let listItems = [];
    let kbdIndex = -1;
    function itemHtml(c, ts, withSection) {
        const sec = sectionOf(c);
        const meta = [];
        if (withSection && sec) meta.push(`<em>${esc(shortTitle(sec.title))}</em>`);
        if (c.group && !withSection) { /* группа уже в заголовке группы */ } else if (c.group) meta.push(`<em>${esc(c.group)}</em>`);
        if (isFresh(c)) meta.push(`<em class="up">${c.isNew ? 'новый' : 'обновлён'} ${shortDate(c.changedAt)}</em>`);
        if (c.steps) meta.push(`<em class="ck">${plural(c.steps, 'шаг', 'шага', 'шагов')}</em>`);
        const fav = state.favs.includes(c.id);
        return `<button class="kb-it${state.caseId === c.id ? ' on' : ''}" data-case="${esc(c.id)}">
<span class="tt">${marked(c.title, ts || [])}</span>
${meta.length ? `<span class="mt">${meta.join('')}</span>` : ''}
${ts && ts.length ? `<span class="sn">${snippet(c, ts)}</span>` : ''}
<span class="kb-star${fav ? ' on' : ''}" data-star="${esc(c.id)}" title="${fav ? 'Убрать из избранного' : 'В избранное'}">${kIcon(K.star)}</span></button>`;
    }
    const shortDate = (value) => new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short' }).format(new Date(value)).replace('.', '');
    function plural(n, one, few, many) {
        const d = n % 10, h = n % 100;
        return `${n} ${d === 1 && h !== 11 ? one : d >= 2 && d <= 4 && (h < 12 || h > 14) ? few : many}`;
    }

    const emptyHtml = (icon, text) => `<div class="kb-empty"><b>${kIcon(K[icon])}</b>${text}</div>`;

    function renderList() {
        const top = dom.list.scrollTop;
        const focusId = dom.list.querySelector('.kb-kbd')?.dataset.case;
        let title = '', sub = '', html = '';
        listItems = [];
        state.hits = [];
        if (words(state.query).length) {
            const { items, note } = search();
            listItems = items;
            title = 'Результаты поиска';
            html = (note ? `<div class="kb-note">${esc(note)}</div>` : '') + (items.length
                ? items.map((c) => itemHtml(c, state.hits, true)).join('')
                : emptyHtml('find', 'Ничего не нашлось.<br>Попробуйте другое слово или короче: «оплат», «звук», «вход».'));
        } else if (['fav', 'recent', 'home', 'fresh'].includes(state.section)) {
            const kind = state.section === 'home' ? 'fav' : state.section;
            listItems = kind === 'fresh'
                ? freshCases()
                : (kind === 'recent' ? state.recent : state.favs).map((id) => state.byId.get(id)).filter(Boolean);
            title = { fav: 'Избранное', recent: 'Недавние', fresh: 'Обновлённые за 2 недели' }[kind];
            html = listItems.length
                ? listItems.map((c) => itemHtml(c, null, true)).join('')
                : {
                    fav: emptyHtml('star', 'Нажмите на звезду у кейса, чтобы закрепить его здесь.'),
                    recent: emptyHtml('clock', 'Здесь появятся кейсы, которые вы открывали.'),
                    fresh: emptyHtml('fresh', 'За две недели изменений не было.'),
                }[kind];
        } else {
            const sec = state.sections.find((s) => s.id === state.section);
            title = sec ? splitEmoji(sec.title)[1] : '';
            if (sec?.failed && !sec.cases) {
                html = emptyHtml('box', 'Раздел не загрузился. Проверьте VPN и вход в Confluence.<br><button type="button" data-retry>Повторить</button>');
            } else if (!sec || !sec.cases) {
                html = '<div class="kb-skel"></div>'.repeat(6);
            } else {
                listItems = sec.cases;
                let g = null;
                for (const c of sec.cases) {
                    if (c.group !== g) { g = c.group; if (g) html += `<div class="kb-grp">${esc(g)}</div>`; }
                    html += itemHtml(c, null, false);
                }
                if (!sec.cases.length) html = emptyHtml('box', 'В разделе пока нет кейсов.');
            }
        }
        sub = listItems.length ? String(listItems.length) : '';
        kbdIndex = listItems.findIndex((c) => c.id === focusId);
        dom.list.innerHTML = `<div class="kb-lh"><b>${esc(title)}</b><span>${esc(sub)}</span></div>${html}`;
        dom.list.querySelectorAll('.kb-it')[kbdIndex]?.classList.add('kb-kbd');
        dom.list.scrollTop = top;
    }

    // ───────── Читалка ─────────
    function renderWelcome() {
        const cards = state.sections.map((s) => {
            const count = s.cases ? plural(s.cases.length, 'кейс', 'кейса', 'кейсов') : s.failed ? 'не загрузился' : 'загрузка…';
            return `<button class="kb-card" data-sec="${esc(s.id)}">${sectionIcon(s.title)}<div><b>${esc(shortTitle(s.title))}</b><span>${count}</span></div></button>`;
        }).join('');
        dom.reader.innerHTML = `<div class="kb-welcome">
<h2>Чем помочь?</h2>
<p>Ищите по любому слову из кейса: опечатки, формы слов и забытую раскладку поиск поймёт сам.</p>
<div class="kb-cards">${cards || '<div class="kb-skel" style="height:90px"></div>'.repeat(4)}</div>
<div class="kb-tips"><span><kbd>/</kbd> поиск</span><span><kbd>↑</kbd><kbd>↓</kbd> по списку</span><span><kbd>Enter</kbd> открыть</span><span><kbd>Esc</kbd> назад / закрыть</span><span>клик по <code style="font-size:11px">коду</code> — копирует</span></div></div>`;
    }

    /** Подсвечивает найденное. jump — перейти к первому совпадению (при открытии, но не при наборе). */
    function highlight(root, ts, jump) {
        root.querySelectorAll('mark.kb-hl').forEach((m) => m.replaceWith(m.textContent));
        root.normalize();
        const re = hitRegExp(ts);
        if (re) {
            const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, (n) =>
                (n.parentElement.closest('.kb-copy,.kb-tpl') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT));
            const nodes = [];
            while (walker.nextNode()) nodes.push(walker.currentNode);
            for (const n of nodes) {
                const parts = n.textContent.split(re);
                if (parts.length < 2) continue;
                n.replaceWith(...parts.map((part, i) => {
                    if (!(i % 2)) return part;
                    const mk = document.createElement('mark');
                    mk.className = 'kb-hl';
                    mk.textContent = part;
                    return mk;
                }));
            }
        }
        const total = root.querySelectorAll('mark.kb-hl').length;
        const bar = dom.reader.querySelector('.kb-find');
        bar.hidden = !total;
        bar.style.display = total ? '' : 'none';
        bar.dataset.i = '-1';
        bar.querySelector('span').textContent = `Совпадений: ${total}`;
        if (total && jump) stepHit(1);
    }

    /** Прокрутка читалки с учётом закреплённой шапки. */
    function scrollToNode(node, flash = false) {
        for (let d = node.closest('details'); d; d = d.parentElement.closest('details')) d.open = true;
        const head = dom.reader.querySelector('.kb-rh').offsetHeight;
        dom.reader.scrollTop += node.getBoundingClientRect().top - dom.reader.getBoundingClientRect().top - head - 24;
        if (flash) {
            node.classList.remove('kb-flash');
            void node.offsetWidth;
            node.classList.add('kb-flash');
        }
    }
    function stepHit(d) {
        const bar = dom.reader.querySelector('.kb-find');
        const all = [...dom.reader.querySelectorAll('mark.kb-hl')];
        if (!all.length) return;
        const i = (+bar.dataset.i + d + all.length) % all.length;
        all.forEach((m, n) => m.classList.toggle('now', n === i));
        bar.dataset.i = String(i);
        bar.querySelector('span').textContent = `${i + 1} из ${all.length}`;
        scrollToNode(all[i]);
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

    /** Отметки шагов — свои у каждого чата. Текст кейса поменялся — отметки сбрасываем: шаги могли сдвинуться. */
    let checksChat = '';
    function currentChat() {
        try { return getChatId() || ''; } catch { return ''; }
    }
    function doneSteps(c, create = false) {
        checksChat = currentChat();
        const key = `${checksChat}|${c.id}`;
        let entry = state.checks.get(key);
        if (entry && entry.html !== c.html) { state.checks.delete(key); entry = null; }
        if (!entry && create) {
            entry = { html: c.html, done: new Set() };
            state.checks.set(key, entry);
            if (state.checks.size > 200) state.checks.delete(state.checks.keys().next().value);
        }
        return entry?.done || new Set();
    }
    function paintSteps(c) {
        const done = doneSteps(c);
        dom.reader.querySelectorAll('li[data-step]').forEach((li) => li.classList.toggle('ok', done.has(+li.dataset.step)));
        progress(c);
    }

    function progress(c) {
        const box = dom.reader.querySelector('.kb-prog');
        if (!box) return;
        const total = c.steps;
        const n = doneSteps(c).size;
        box.querySelector('.bar i').style.width = `${total ? Math.round((n / total) * 100) : 0}%`;
        box.querySelector('.kb-pn').textContent = n === total ? `Все шаги пройдены (${total})` : `Чеклист: ${n} из ${total}`;
        box.classList.toggle('done', n === total);
    }

    /** id страницы из любого вида ссылки Confluence: ?pageId=, /pages/ID/…, /display/TSUP/Название. */
    function pageIdOf(url) {
        const id = url.searchParams.get('pageId') || url.pathname.match(/\/pages\/(\d+)(?:\/|$)/)?.[1];
        if (id) return id;
        const name = url.pathname.match(/^\/display\/[^/]+\/(.+)$/)?.[1];
        if (!name) return '';
        const title = norm(decodeURIComponent(name.replace(/\+/g, ' '))).trim();
        return state.sections.find((s) => norm(s.title).trim() === title)?.id || '';
    }

    /** Текст блока с переносами строк — для копирования шаблонов. */
    function plainText(root) {
        const box = root.cloneNode(true);
        box.querySelectorAll('summary,button').forEach((n) => n.remove());
        box.querySelectorAll('br').forEach((n) => n.replaceWith('\n'));
        box.querySelectorAll('li').forEach((n) => n.prepend('• '));
        box.querySelectorAll('p,h3,h4').forEach((n) => n.append(n.closest('li') ? '\n' : '\n\n'));
        box.querySelectorAll('div,li,tr').forEach((n) => n.append('\n'));
        return box.textContent.replace(/[ \t\u00a0]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
    }

    /** Готовый текст — в поле ответа расширения, ниже уже набранного. */
    function toAnswer(text) {
        const field = document.getElementById('inp');
        const panel = document.getElementById('AF_helper');
        if (!field || !panel) { toast('Панель шаблонов ещё не загрузилась'); return; }
        window.afSyncDraft?.(); // чат могли сменить только что
        field.value = field.value.trim() ? `${field.value.trimEnd()}\n\n${text}` : text;
        field.dispatchEvent(new Event('input', { bubbles: true }));
        if (getComputedStyle(panel).display === 'none') document.getElementById('scriptBut')?.click();
        toast(currentChat() ? '✓ Текст в поле ответа' : '✓ Текст в поле ответа. Чат не выбран');
    }

    function renderToc(art) {
        const color = { warning: '#f87171', note: '#fbbf24', tip: '#4ade80', info: '#38bdf8' };
        const heads = [...art.querySelectorAll('h3,h4,.kb-callout-title')].filter((n) => n.textContent.trim() && !n.closest('details,table'));
        if (heads.length < 3) return;
        dom.reader.querySelector('.kb-toc').replaceChildren(...heads.slice(0, 12).map((head) => {
            const b = document.createElement('button');
            const box = head.closest('aside');
            b.type = 'button';
            b.textContent = b.title = head.textContent.trim();
            if (box) b.style.setProperty('--c', color[box.dataset.callout] || color.info);
            b.addEventListener('click', () => scrollToNode(box && head.classList.contains('kb-callout-title') ? box : head, true));
            return b;
        }));
    }

    function renderReader({ keepScroll = false } = {}) {
        const c = state.byId.get(state.caseId);
        if (!c) { renderWelcome(); return; }
        const top = dom.reader.scrollTop;
        state.shown = c.title + c.html;
        const sec = sectionOf(c);
        const fav = state.favs.includes(c.id);
        dom.reader.innerHTML = `<div class="kb-rh">
<div class="kb-bc"><span>${esc(sec ? splitEmoji(sec.title)[1] : '')}</span>${c.group ? `<span>${esc(c.group)}</span>` : ''}${isFresh(c) ? `<span>${c.isNew ? 'новый кейс' : 'обновлён'} ${shortDate(c.changedAt)}</span>` : sec?.when ? `<span>раздел правили ${shortDate(sec.when)}</span>` : ''}</div>
<div class="kb-rt">${state.back.length ? `<button class="kb-ibtn" data-act="back" title="Назад к предыдущему кейсу (Alt+←)">${ICON.back}</button>` : ''}<h2>${esc(c.title)}</h2><div class="kb-acts">
<button class="kb-ibtn${fav ? ' on' : ''}" data-act="fav" title="${fav ? 'Убрать из избранного' : 'В избранное'}">${ICON.star}</button>
<button class="kb-ibtn${dom.root.classList.contains('kb-focus') ? ' on' : ''}" data-act="focus" title="Только текст: скрыть разделы и список">${ICON.wide}</button>
<button class="kb-ibtn" data-act="link" title="Скопировать ссылку на кейс">${ICON.link}</button>
<a class="kb-ibtn" href="${esc(caseUrl(c))}" target="_blank" rel="noopener noreferrer" title="Открыть в Confluence">${ICON.ext}</a></div></div>
${c.steps ? `<div class="kb-prog"><span class="kb-pn"></span><span class="bar"><i></i></span><button data-act="reset" type="button">Сбросить</button></div>` : ''}
<div class="kb-toc"></div>
<div class="kb-find" hidden><span></span><button type="button" data-act="hitprev" title="Предыдущее совпадение">${kIcon(K.up)}</button><button type="button" data-act="hitnext" title="Следующее совпадение">${kIcon(K.down)}</button></div>
</div><article class="kb-art" id="kb-art"></article>`;
        const art = dom.reader.querySelector('#kb-art');
        art.appendChild(sanitize(c.html));

        // нумерованные списки верхнего уровня → чеклисты
        const checked = doneSteps(c);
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
        // готовый текст для клиента под спойлером — копируется одной кнопкой
        art.querySelectorAll('details > summary').forEach((sum) => {
            if (!/шаблон|текст (?:ответа|сообщения|письма)|скрипт|что ответить/i.test(sum.textContent)) return;
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'kb-tpl';
            b.dataset.act = 'copytpl';
            b.textContent = 'Копировать текст';
            const answer = b.cloneNode();
            answer.dataset.act = 'toanswer';
            answer.textContent = 'В ответ';
            answer.title = 'Вставить в поле ответа. Сам текст не отправится';
            answer.style.marginLeft = '6px';
            sum.append(b, answer);
        });
        // ссылки на разделы базы — открываем внутри окна
        const secIds = new Set(state.sections.map((s) => s.id));
        art.querySelectorAll('a[href]').forEach((a) => {
            try {
                const u = new URL(a.href);
                const pid = u.origin === BASE ? pageIdOf(u) : '';
                if (pid && secIds.has(pid)) { a.classList.add('kb-int'); a.dataset.page = pid; a.dataset.anchor = decodeURIComponent(u.hash.slice(1)); }
            } catch { /* пропуск */ }
        });

        imgObserver?.disconnect();
        imgObserver = new IntersectionObserver((ents) => ents.forEach((e) => { if (e.isIntersecting) { loadImg(e.target); imgObserver.unobserve(e.target); } }), { root: dom.reader, rootMargin: '400px' });
        art.querySelectorAll('img[data-kbsrc]').forEach((img) => imgObserver.observe(img));

        renderToc(art);
        dom.reader.scrollTop = keepScroll ? top : 0;
        highlight(art, state.hits, !keepScroll);
    }

    function openCase(id, { keepBack = false } = {}) {
        const c = state.byId.get(id);
        if (!c) return;
        if (!keepBack) state.back = [];
        state.caseId = id;
        if (isUnseen(c)) {
            state.seen.set(id, Date.now());
            writeList(SEEN_KEY, [...state.seen].filter(([key]) => !state.byId.has(key) || isFresh(state.byId.get(key))));
        }
        state.recent = [id, ...state.recent.filter((x) => x !== id)].slice(0, 20);
        writeList(RECENT_KEY, state.recent);
        dom.list.querySelectorAll('.kb-it.on').forEach((b) => b.classList.remove('on'));
        dom.list.querySelector(`.kb-it[data-case="${CSS.escape(id)}"]`)?.classList.add('on');
        renderReader();
        if (state.section === 'recent') renderList();
        renderNav();
    }

    function toggleFav(id) {
        state.favs = state.favs.includes(id) ? state.favs.filter((x) => x !== id) : [id, ...state.favs];
        writeList(FAV_KEY, state.favs);
        toast(state.favs.includes(id) ? '★ Добавлено в избранное' : 'Убрано из избранного');
        renderNav();
        renderList();
        if (state.caseId === id) {
            const b = dom.reader.querySelector('[data-act="fav"]');
            b?.classList.toggle('on', state.favs.includes(id));
        }
    }

    function selectSection(id) {
        state.section = id;
        state.query = '';
        dom.search.value = '';
        dom.searchWrap.classList.remove('has');
        dom.list.scrollTop = 0;
        renderAll();
    }

    /** Переход по ссылке внутри базы: открываем сам кейс и запоминаем, откуда пришли. */
    function followLink(pageId, anchor) {
        const cases = state.sections.find((s) => s.id === pageId)?.cases || [];
        const target = (anchor && cases.find((c) => c.anchor === anchor)) || cases[0];
        if (state.caseId) state.back.push({ id: state.caseId, section: state.section, query: state.query, top: dom.reader.scrollTop });
        selectSection(pageId);
        if (target) openCase(target.id, { keepBack: true });
    }
    function goBack() {
        const from = state.back.pop();
        if (!from) return;
        selectSection(from.section);
        state.query = dom.search.value = from.query;
        dom.searchWrap.classList.toggle('has', !!from.query);
        renderList();
        openCase(from.id, { keepBack: true });
        dom.reader.scrollTop = from.top;
    }

    function renderAll() {
        renderNav();
        renderList();
        if (!state.caseId || !state.byId.has(state.caseId)) { state.caseId = null; renderWelcome(); }
        else if (!dom.reader.querySelector('#kb-art')) renderReader();
        // Открытый кейс обновился в Confluence — показываем новый текст на том же месте
        else if (state.shown !== state.byId.get(state.caseId).title + state.byId.get(state.caseId).html) renderReader({ keepScroll: true });
    }

    // ───────── События ─────────
    dom.nav.addEventListener('click', (e) => {
        const b = e.target.closest('[data-sec]');
        if (b) selectSection(b.dataset.sec);
    });

    dom.list.addEventListener('click', (e) => {
        const star = e.target.closest('[data-star]');
        if (star) { e.stopPropagation(); toggleFav(star.dataset.star); return; }
        if (e.target.closest('[data-retry]')) { sync(true); return; }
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
            doneSteps(c, true).clear();
            return paintSteps(c);
        }
        if (act === 'back') return goBack();
        if (act === 'hitnext') return stepHit(1);
        if (act === 'hitprev') return stepHit(-1);
        if (act === 'focus') {
            e.target.closest('button').classList.toggle('on', dom.root.classList.toggle('kb-focus'));
            return;
        }
        if (act === 'copytpl') {
            e.preventDefault(); // не раскрывать спойлер
            return copy(plainText(e.target.closest('details')), 'Текст скопирован');
        }
        if (act === 'toanswer') {
            e.preventDefault();
            return toAnswer(plainText(e.target.closest('details')));
        }
        if (act === 'copypre') {
            const code = e.target.closest('pre')?.querySelector('code');
            return copy(code ? code.textContent : '', 'Код скопирован');
        }
        const int = e.target.closest('a.kb-int');
        if (int) {
            e.preventDefault();
            followLink(int.dataset.page, int.dataset.anchor);
            return;
        }
        if (e.target.closest('a')) return;
        const code = e.target.closest('code');
        if (code && !code.closest('pre')) return copy(code.textContent.trim(), `Скопировано: ${code.textContent.trim().slice(0, 40)}`);
        const img = e.target.closest('img');
        if (img && img.src) {
            const images = [...dom.reader.querySelectorAll('#kb-art img')];
            const lb = document.createElement('div');
            lb.className = 'kb-lb';
            const big = document.createElement('img');
            let at = images.indexOf(img);
            const show = (d) => {
                at = (at + d + images.length) % images.length;
                loadImg(images[at]);
                // Картинка из закрытого спойлера могла ещё не загрузиться
                if (images[at].src) big.src = images[at].src;
                else images[at].addEventListener('load', () => { if (images[at].src) big.src = images[at].src; }, { once: true });
            };
            show(0);
            lb.appendChild(big);
            if (images.length > 1) {
                for (const [d, side, icon, title] of [[-1, 'left', '<path d="M15 5l-7 7 7 7"/>', 'Предыдущая'], [1, 'right', '<path d="M9 5l7 7-7 7"/>', 'Следующая']]) {
                    const b = document.createElement('button');
                    b.type = 'button';
                    b.title = title;
                    b.style[side] = '20px';
                    b.innerHTML = `<svg viewBox="0 0 24 24">${icon}</svg>`;
                    b.addEventListener('click', (ev) => { ev.stopPropagation(); show(d); });
                    lb.appendChild(b);
                }
            }
            lb.kbShow = show;
            lb.addEventListener('click', () => lb.remove());
            document.body.appendChild(lb);
            return;
        }
        const li = e.target.closest('ol.kb-check > li');
        if (li && c && !e.target.closest('details > summary') && !window.getSelection()?.toString()) {
            const n = +li.dataset.step;
            const set = doneSteps(c, true);
            if (set.has(n)) set.delete(n); else set.add(n);
            li.classList.toggle('ok', set.has(n));
            progress(c);
        }
    });

    let searchT = 0;
    dom.search.addEventListener('input', () => {
        dom.searchWrap.classList.toggle('has', !!dom.search.value);
        clearTimeout(searchT);
        searchT = setTimeout(() => {
            state.query = dom.search.value.trim();
            dom.list.scrollTop = 0;
            renderList();
            // Кейс не перерисовываем: пока ищут следующий, место в открытом не теряется
            const art = dom.reader.querySelector('#kb-art');
            if (state.caseId && art) highlight(art, state.hits, false);
        }, 140);
    });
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

    const visible = () => dom.win.style.display !== 'none';
    function closeWindow() {
        dom.win.style.display = 'none';
        document.querySelector('.kb-lb')?.remove();
        document.getElementById('knowledgeCenter')?.classList.remove('active');
    }
    $('hideMeKnowledge').addEventListener('click', closeWindow);

    document.addEventListener('keydown', (e) => {
        if (!visible()) return;
        const a = document.activeElement;
        const inside = a && dom.win.contains(a);
        const editable = a && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName));
        const lbOpen = document.querySelector('.kb-lb');
        if (lbOpen && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { lbOpen.kbShow(e.key === 'ArrowLeft' ? -1 : 1); return; }
        if (e.altKey && e.key === 'ArrowLeft' && (inside || a === document.body) && state.back.length) { e.preventDefault(); goBack(); return; }
        // По клавише, а не по символу: в русской раскладке на ней точка
        if (e.code === 'Slash' && !e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey && !editable) { e.preventDefault(); dom.search.focus(); dom.search.select(); return; }
        if (e.key !== 'Escape' || (editable && !inside)) return;
        const lb = document.querySelector('.kb-lb');
        if (lb) { lb.remove(); return; }
        if (dom.search.value) { dom.search.value = ''; dom.search.dispatchEvent(new Event('input')); return; }
        closeWindow();
    });

    // окно большое — следим, чтобы оно помещалось на экране
    function fitToScreen() {
        const r = dom.win.getBoundingClientRect();
        let top = r.top, left = r.left;
        if (r.right > innerWidth - 8) left = Math.max(8, innerWidth - r.width - 8);
        if (r.bottom > innerHeight - 8) top = Math.max(8, innerHeight - r.height - 8);
        if (left < 8) left = 8;
        if (top < 8) top = 8;
        if (top !== r.top || left !== r.left) { dom.win.style.top = `${top}px`; dom.win.style.left = `${left}px`; }
    }

    // Размер окна меняется за правый нижний угол и запоминается
    try {
        const [w, h] = JSON.parse(localStorage.getItem(SIZE_KEY) || '[]');
        if (w > 0 && h > 0) { dom.root.style.width = `${w}px`; dom.root.style.height = `${h}px`; }
    } catch { /* размер по умолчанию */ }
    let sizeT = 0;
    new ResizeObserver(() => {
        if (!visible() || !dom.root.style.width) return;
        clearTimeout(sizeT);
        sizeT = setTimeout(() => writeList(SIZE_KEY, [parseInt(dom.root.style.width, 10), parseInt(dom.root.style.height, 10) || dom.root.offsetHeight]), 300);
    }).observe(dom.root);

    // Открыли другой чат — показываем его отметки в том же кейсе
    setInterval(() => {
        const c = visible() && state.caseId && state.byId.get(state.caseId);
        if (c?.steps && currentChat() !== checksChat) paintSteps(c);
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

    window.getknowledgeCenterButtonPress = () => {
        if (visible()) { closeWindow(); return; }
        dom.win.style.display = '';
        document.getElementById('knowledgeCenter')?.classList.add('active');
        requestAnimationFrame(fitToScreen);
        boot();
        setTimeout(() => dom.search.focus(), 50);
    };
    if (visible()) boot();
})();
