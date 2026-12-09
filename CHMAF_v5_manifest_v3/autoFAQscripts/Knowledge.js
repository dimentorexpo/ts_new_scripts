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
    const RECHECK_MS = 10 * 60 * 1000;

    const state = {
        sections: [],            // [{id,title,version,cases:[...] }]
        byId: new Map(),         // caseId → case (+ section)
        section: null,           // id выбранного раздела | 'fav' | 'recent'
        caseId: null,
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
    const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const norm = (s) => String(s || '').toLocaleLowerCase('ru').replace(/ё/g, 'е');

    // ───────── Сеть ─────────
    function bgFetch(url, asDataUrl = false) {
        return new Promise((resolve, reject) => {
            try {
                chrome.runtime.sendMessage(
                    asDataUrl
                        ? { action: 'kbFetchDataUrl', fetchURL: url }
                        : { action: 'getFetchRequest', fetchURL: url, requestOptions: { credentials: 'include', headers: { Accept: 'application/json' } } },
                    (resp) => {
                        if (chrome.runtime.lastError) return reject(new Error(chrome.runtime.lastError.message));
                        if (!resp?.success) return reject(new Error(resp?.error || 'нет ответа'));
                        resolve(asDataUrl ? resp.dataUrl : resp.fetchansver);
                    }
                );
            } catch (e) { reject(e); }
        });
    }
    async function api(path) {
        const text = await bgFetch(BASE + path);
        if (/^\s*</.test(text)) throw new Error('Confluence вернул страницу входа — авторизуйтесь в Confluence');
        return JSON.parse(text);
    }

    // ───────── Разбор страницы Confluence на кейсы ─────────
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
            const text = textOf(box);
            if (!text && !box.querySelector('img,table')) return;
            if (!from && text.length < 40 && !box.querySelector('img,table')) return;
            cases.push({
                id: `${pageId}:${cases.length}`,
                title: title || 'Общее',
                group,
                anchor: anchor || '',
                html: box.innerHTML,
                text: text.slice(0, 20000),
                steps: box.querySelectorAll('ol > li').length,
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

    async function loadCache() {
        const cache = await storageGet();
        if (cache?.sections?.length) {
            state.sections = cache.sections;
            state.lastCheck = 0; // проверить свежесть при открытии
            indexSections();
            return true;
        }
        return false;
    }

    function saveCache() {
        storageSet({
            ts: Date.now(),
            sections: state.sections.map((s) => ({
                id: s.id, title: s.title, version: s.version,
                cases: (s.cases || []).map(({ id, title, group, anchor, html, text, steps }) => ({ id, title, group, anchor, html, text, steps })),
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
            const fresh = (list.results || []).map((p) => ({ id: String(p.id), title: p.title, version: p.version?.number || 0 }));
            const old = new Map(state.sections.map((s) => [s.id, s]));
            const toLoad = fresh.filter((f) => force || !old.get(f.id) || old.get(f.id).version !== f.version || !old.get(f.id).cases);
            let done = 0;
            const next = fresh.map((f) => old.get(f.id) && !toLoad.includes(f) ? old.get(f.id) : { ...f, cases: old.get(f.id)?.cases || null });
            state.sections = next;
            const queue = [...toLoad];
            const worker = async () => {
                while (queue.length) {
                    const f = queue.shift();
                    const sec = state.sections.find((s) => s.id === f.id);
                    try {
                        const page = await api(`/rest/api/content/${f.id}?expand=body.view,version`);
                        sec.cases = kbParsePage(page.body?.view?.value || '', BASE, f.id);
                        sec.version = page.version?.number || f.version;
                    } catch (e) {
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
            state.lastCheck = Date.now();
            if (toLoad.length) saveCache();
            const total = state.byId.size;
            setStatus('ok', toLoad.length ? `Обновлено разделов: ${toLoad.length} · кейсов: ${total}` : `Актуально · кейсов: ${total}`);
        } catch (e) {
            console.warn('[KB] синхронизация:', e);
            setStatus('error', state.sections.length
                ? `Нет связи с Confluence — показан сохранённый вариант (${e.message})`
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
@media (prefers-reduced-motion:reduce){.kb-win *{animation:none!important;transition:none!important}}
`;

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
  <div class="kb-head chmaf-drag-handle" id="knw_drag_handle">
    <div class="kb-logo"><i>📚</i>База знаний</div>
    <label class="kb-search" id="kb-searchwrap">${ICON.search}
      <input id="kb-search" type="search" autocomplete="off" spellcheck="false" placeholder="Поиск по всем кейсам: «кнопка входа», «403», «автоплатёж»…">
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
        win: $('AF_Knowledge'), nav: $('kb-nav'), list: $('kb-list'), reader: $('kb-reader'),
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
    const terms = () => norm(state.query).split(/\s+/).filter((t) => t.length > 1);

    function snippet(c, ts) {
        const text = c.text;
        const low = norm(text);
        let pos = -1;
        for (const t of ts) { pos = low.indexOf(t); if (pos >= 0) break; }
        if (pos < 0) return esc(text.slice(0, 140));
        const from = Math.max(0, pos - 50);
        let s = esc((from ? '…' : '') + text.slice(from, from + 170));
        for (const t of ts) {
            const re = new RegExp(`(${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/е/g, '[её]')})`, 'giu');
            s = s.replace(re, '<mark>$1</mark>');
        }
        return s;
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
            `<button class="kb-nb${state.section === key ? ' on' : ''}" data-sec="${esc(key)}"><span class="e">${emoji}</span><span class="t">${esc(title)}</span>${count != null ? `<span class="c">${count}</span>` : ''}</button>`;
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
        if (withSection && sec) meta.push(`<em>${esc(splitEmoji(sec.title).join(' ').trim())}</em>`);
        if (c.group && !withSection) { /* группа уже в заголовке группы */ } else if (c.group) meta.push(`<em>${esc(c.group)}</em>`);
        if (c.steps) meta.push(`<em class="ck">☑ ${c.steps} шаг.</em>`);
        const fav = state.favs.includes(c.id);
        return `<button class="kb-it${state.caseId === c.id ? ' on' : ''}" data-case="${esc(c.id)}">
<span class="tt">${ts && ts.length ? snippetTitle(c.title, ts) : esc(c.title)}</span>
${meta.length ? `<span class="mt">${meta.join('')}</span>` : ''}
${ts && ts.length ? `<span class="sn">${snippet(c, ts)}</span>` : ''}
<span class="kb-star${fav ? ' on' : ''}" data-star="${esc(c.id)}" title="${fav ? 'Убрать из избранного' : 'В избранное'}">★</span></button>`;
    }
    function snippetTitle(title, ts) {
        let s = esc(title);
        for (const t of ts) s = s.replace(new RegExp(`(${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/е/g, '[её]')})`, 'giu'), '<mark>$1</mark>');
        return s;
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
                : `<div class="kb-empty"><b>🔍</b>Ничего не нашлось.<br>Попробуйте другое слово или короче: «оплат», «звук», «вход».</div>`;
        } else if (state.section === 'fav' || state.section === 'recent' || state.section === 'home') {
            const ids = state.section === 'recent' ? state.recent : state.favs;
            listItems = ids.map((id) => state.byId.get(id)).filter(Boolean);
            title = state.section === 'recent' ? 'Недавние' : (state.section === 'fav' ? 'Избранное' : 'Избранное');
            sub = listItems.length ? String(listItems.length) : '';
            html = listItems.length
                ? listItems.map((c) => itemHtml(c, null, true)).join('')
                : `<div class="kb-empty"><b>${state.section === 'recent' ? '🕘' : '⭐'}</b>${state.section === 'recent'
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
                if (!sec.cases.length) html = '<div class="kb-empty"><b>📭</b>Раздел пуст или не загрузился.</div>';
            }
        }
        kbdIndex = -1;
        dom.list.innerHTML = `<div class="kb-lh"><b>${esc(title)}</b><span>${esc(sub)}</span></div>${html}`;
    }

    // ───────── Читалка ─────────
    function renderWelcome() {
        const cards = state.sections.map((s) => {
            const [e, t] = splitEmoji(s.title);
            return `<button class="kb-card" data-sec="${esc(s.id)}"><span class="e">${e}</span><b>${esc(t)}</b><span>${s.cases ? s.cases.length + ' кейс.' : 'загрузка…'}</span></button>`;
        }).join('');
        dom.reader.innerHTML = `<div class="kb-welcome">
<h2>Чем помочь?</h2>
<p>Все кейсы из раздела «Кейсы и их обработка» — прямо здесь, без переходов в Confluence. Ищите по любому слову из текста, отмечайте шаги диагностики и закрепляйте частые кейсы.</p>
<div class="kb-cards">${cards || '<div class="kb-skel" style="height:90px"></div>'.repeat(4)}</div>
<div class="kb-tips"><span><kbd>/</kbd> поиск</span><span><kbd>↑</kbd><kbd>↓</kbd> по списку</span><span><kbd>Enter</kbd> открыть</span><span><kbd>Esc</kbd> назад / закрыть</span><span>клик по <code style="font-size:11px">коду</code> — копирует</span></div></div>`;
    }

    function highlight(root, ts) {
        if (!ts.length) return;
        const re = new RegExp(`(${ts.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/е/g, '[её]')).join('|')})`, 'giu');
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        const nodes = [];
        while (walker.nextNode()) if (re.test(walker.currentNode.textContent)) nodes.push(walker.currentNode);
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
        if (first) {
            first.closest('details')?.setAttribute('open', '');
            requestAnimationFrame(() => first.scrollIntoView({ block: 'center' }));
        }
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

    function renderReader() {
        const c = state.byId.get(state.caseId);
        if (!c) { renderWelcome(); return; }
        const sec = sectionOf(c);
        const fav = state.favs.includes(c.id);
        dom.reader.innerHTML = `<div class="kb-rh">
<div class="kb-bc"><span>${esc(sec ? splitEmoji(sec.title).join(' ') : '')}</span>${c.group ? `<span>${esc(c.group)}</span>` : ''}</div>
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
                const u = new URL(a.href);
                const pid = u.searchParams.get('pageId');
                if (u.origin === BASE && pid && secIds.has(pid)) { a.classList.add('kb-int'); a.dataset.page = pid; a.dataset.anchor = decodeURIComponent(u.hash.slice(1)); }
            } catch { /* пропуск */ }
        });

        imgObserver?.disconnect();
        imgObserver = new IntersectionObserver((ents) => ents.forEach((e) => { if (e.isIntersecting) { loadImg(e.target); imgObserver.unobserve(e.target); } }), { root: dom.reader, rootMargin: '400px' });
        art.querySelectorAll('img[data-kbsrc]').forEach((img) => imgObserver.observe(img));

        dom.reader.scrollTop = 0;
        highlight(art, terms());
    }

    function openCase(id) {
        const c = state.byId.get(id);
        if (!c) return;
        state.caseId = id;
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

    function selectSection(id, anchor) {
        state.section = id;
        state.query = '';
        dom.search.value = '';
        dom.searchWrap.classList.remove('has');
        if (anchor) {
            const c = state.sections.find((s) => s.id === id)?.cases?.find((x) => x.anchor === anchor);
            if (c) state.caseId = c.id;
        }
        renderAll();
        if (anchor && state.caseId) renderReader();
    }

    function renderAll() {
        renderNav();
        renderList();
        if (!state.caseId || !state.byId.has(state.caseId)) { state.caseId = null; renderWelcome(); }
        else if (!dom.reader.querySelector('#kb-art')) renderReader();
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
        searchT = setTimeout(() => {
            state.query = dom.search.value.trim();
            renderList();
            if (state.caseId && dom.reader.querySelector('#kb-art')) renderReader();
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
        if (e.key === '/' && !editable) { e.preventDefault(); dom.search.focus(); dom.search.select(); return; }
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
