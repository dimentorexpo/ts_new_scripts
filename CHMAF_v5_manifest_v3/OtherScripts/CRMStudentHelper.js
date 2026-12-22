// ============================================================================
// CRMStudentHelper.js — полоса «Вспомогательная информация по У» на странице пользователя в CRM
// ----------------------------------------------------------------------------
// Где живёт: crm2.skyeng.ru/persons/{id}…  Вставляется сразу под верхним синим меню (crm-header).
// Показывается только для ученика и родителя (роль берётся из заголовка h1 страницы).
// Данные и правила — те же, что в AFStudentHelper.js (KC.html): КМ, отпуск, рассрочка, промокод,
// баланс и преподаватель по каждой рабочей услуге, уроки сегодня, задачи ТП Исход / 2ЛТП,
// шаблоны для ученика (чат и почта) с копированием в буфер обмена.
// Запросы идут напрямую из страницы (fetch + credentials), как в CRMbtns.js.
// Свёрнутая полоса показывает ключевые плашки (КМ, рассрочка, задачи, уроки сегодня).
// ============================================================================
(() => {
    'use strict';
    if (window.__CRM_STUDENT_HELPER__) return;
    window.__CRM_STUDENT_HELPER__ = true;

    const BLOCK_ID = 'chmaf-sth-block'; // у каждого расширения свой id, чтобы не трогать чужую полосу

    // Общие правила, запросы, шаблоны и стили — в StudentHelperCore.js (подключён раньше этого файла)
    const {
        buildCss, MAX_SERVICES, BACKEND, SOURCES, esc, roleLabel, ico, isEmpty, getJson, brandOf, categoryOf, 
        loadService, MISS, lessonSvcId, ts, applyLessons, todayLessons, ageOf, KLP_MAX_AGE, ADULT_AGE, promoBtn, 
        creditLate, creditDetail, crossChip, crossSellOf, fmtDate, chip, details, li, card, buildTemplates, tplGroups, 
        tplCards, LESSON_TYPES, hhmm, LESSON_LIVE_MIN, cdText, cdSpan, lessonsLevel, lessonsHeadline, lessonsChip, 
        LESSON_LVL_CLASS, liveNow, keyBtn, teacherLinks, loginLinkFor, sthToast, TASK_GROUPS, TASK_GROUP_TITLES, 
        TASK_DONE, linkify, groupKind
    } = window.chmafStudentCore({
        BLOCK_ID,
        getFrameDoc: () => getFrameDoc(),
        apiGet: (url) => apiGet(url)
    });

    const STYLE_ID = 'chmaf-sth-style';
    const HEADER_SEL = 'crm-header';
    const COLLAPSE_KEY = 'crmStudentHelperExpanded'; // '1' — полоса развёрнута (по умолчанию свёрнута)
    const TICK_MS = 700;
    const STABLE_TICKS = 2;   // сколько тиков подряд роль на странице должна быть одной и той же
    const MAX_CACHE = 40;     // сколько пользователей держим в памяти

    // ── Защита от конфликта с соседним расширением ──────────────────────────
    // На странице CRM одновременно могут работать CHMAF и CRMHelper, и оба рисуют такую полосу. Окружение у расширений изолированное,
    // а DOM общий, поэтому договариваемся через атрибуты <html>: кто первым занял — тот рисует, второй молчит (не рисует и не делает запросов).
    // Владелец продлевает бронь каждый такт; если его расширение выключили, бронь протухает через 4 с и полосу берёт второе.
    const OWNER = 'chmaf';
    const LOCK_ATTR = 'data-sth-owner', LOCK_TS_ATTR = 'data-sth-owner-ts', LOCK_TTL = 4000;
    function claimLock() {
        try {
            const el = document.documentElement, now = Date.now();
            const owner = el.getAttribute(LOCK_ATTR), ts = +el.getAttribute(LOCK_TS_ATTR) || 0;
            if (owner && owner !== OWNER && now - ts < LOCK_TTL) return false;
            el.setAttribute(LOCK_ATTR, OWNER); el.setAttribute(LOCK_TS_ATTR, String(now));
            return true;
        } catch { return true; }
    }

    // ── Кеш по пользователю ─────────────────────────────────────────────────
    // Ключ — ID из адреса /persons/{id}. Переход между страницами одного пользователя запросов не повторяет.
    const cache = new Map();
    const readExpanded = () => { try { return localStorage.getItem(COLLAPSE_KEY) === '1'; } catch { return false; } };
    const newEntry = () => ({ id: null, role: null, data: null, loading: false, pending: false, error: null, collapsed: !readExpanded(), reqToken: 0, tplBrand: null, tplOpen: null, tplFloat: false, tblOpen: null, mode: 'full' });
    let state = newEntry();
    let curMode = 'crm'; // для loadAll: полная загрузка + задачи + уроки сегодня
    // Режим по отделу оператора: пишет AFStudentHelper.js (AutoFAQ) в chrome.storage; 'off' — не показывать (Teachers Care и т.п.)
    let shared = null;
    try {
        chrome.storage.local.get('afSthShared', (r) => { shared = r?.afSthShared || null; });
        chrome.storage.onChanged.addListener((ch, area) => { if (area === 'local' && ch.afSthShared) shared = ch.afSthShared.newValue || null; });
    } catch { /* нет доступа к storage — показываем полный режим */ }
    let currentKey = null;
    let stab = { sig: '', n: 0 };

    function getEntry(key) {
        let e = cache.get(key);
        if (e) { cache.delete(key); } else { e = newEntry(); }
        cache.set(key, e); // перемещаем в конец (LRU)
        while (cache.size > MAX_CACHE) cache.delete(cache.keys().next().value);
        return e;
    }

    const personId = () => location.pathname.match(/^\/persons\/(\d+)/)?.[1] || null;

    const getFrameDoc = () => document;

    // Роль — по заголовку h1 страницы пользователя («Ученик» / «Родитель» / «Преподаватель»)
    function readRole() {
        for (const h of document.querySelectorAll('h1')) {
            const t = (h.textContent || '').trim().toLowerCase();
            if (t === 'ученик') return 'student';
            if (t === 'родитель') return 'parent';
            if (t === 'преподаватель') return 'teacher';
        }
        return '';
    }

    // На подстраницах (семья, услуги…) заголовка с ролью нет — берём тип пользователя из API (кеш по id)
    const apiRole = new Map(), apiRoleReq = new Set();
    function roleFor(id) {
        const r = readRole();
        if (r) return r;
        if (apiRole.has(id)) return apiRole.get(id);
        if (!apiRoleReq.has(id)) {
            apiRoleReq.add(id);
            getJson(SOURCES.person(id)).then((j) => { apiRole.set(id, String(j?.data?.type || 'unknown').toLowerCase()); }).catch(() => apiRoleReq.delete(id));
        }
        return '';
    }

    // Прямой запрос из страницы (host_permissions *.skyeng.ru), формат ответа как у фонового getFetchRequest
    async function apiGet(url) {
        const res = await fetch(url, { method: 'GET', credentials: 'include', headers: { accept: 'application/json, text/plain, */*' } });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return { fetchansver: await res.text() };
    }

    // ── Стили (вставляются в документ iframe) ───────────────────────────────
    const CSS = buildCss([
`    #${BLOCK_ID}{--bg:#2a303c;--line:rgba(255,255,255,.08);--txt:#e5e9f0;--mut:#9aa7bd;margin:0;padding:10px 18px 12px;background:linear-gradient(180deg,#2e3440,#2a303c);border-bottom:1px solid var(--line);font-family:Roboto,system-ui,sans-serif;color:var(--txt);font-size:13px;line-height:1.4;box-sizing:border-box}
`,
`    #${BLOCK_ID} .sth-body{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
`,
`    #${BLOCK_ID} .sth-card.wide{flex:1 1 100%}
    #${BLOCK_ID} .sth-card:not(.wide){flex:0 0 auto;padding:5px 10px;display:flex;align-items:center;gap:8px;border-radius:8px}
    #${BLOCK_ID} .sth-card:not(.wide) .sth-lbl{margin:0;white-space:nowrap}
    #${BLOCK_ID} .sth-card:not(.wide) .sth-sub{display:none}
`,
`    #${BLOCK_ID} .sth-mq{position:relative;display:block;overflow:hidden;max-width:280px;white-space:nowrap}
    #${BLOCK_ID} .sth-mqi{position:relative;display:inline-block;white-space:nowrap;animation:sthMq 24s ease-in-out infinite alternate}
    #${BLOCK_ID} .sth-mq:hover .sth-mqi{animation-play-state:paused}
    @keyframes sthMq{0%,12%{left:0;transform:translateX(0)}88%,100%{left:100%;transform:translateX(-100%)}}
    @media (prefers-reduced-motion:reduce){#${BLOCK_ID} .sth-mqi{animation:none}#${BLOCK_ID} .sth-mq{text-overflow:ellipsis}}
`,
`    #${BLOCK_ID} .sth-pv{display:inline-flex;align-items:center}
`,
`    #${BLOCK_ID}.tp .sth-body{display:grid;grid-template-columns:repeat(auto-fit,minmax(340px,1fr));gap:8px;align-items:start}
    #${BLOCK_ID}.tp.collapsed .sth-body{display:none}
    #${BLOCK_ID}.tp .sth-body:empty{display:none}
    #${BLOCK_ID}.tp .sth-card,#${BLOCK_ID}.tp .sth-card.wide,#${BLOCK_ID}.tp .sth-card:not(.wide){display:block;flex:none;grid-column:auto;padding:8px 12px;border-radius:10px}
    #${BLOCK_ID}.tp .sth-card:not(.wide) .sth-lbl{margin-bottom:3px}
    #${BLOCK_ID}.tp .sth-card:not(.wide) .sth-sub{display:block}
    #${BLOCK_ID}.tp .sth-card{min-width:0;overflow:hidden}
    #${BLOCK_ID}.tp .sth-list li{flex-wrap:wrap;gap:2px 10px}
    #${BLOCK_ID}.tp .sth-lsvc{word-break:break-all}
`,
`        #${BLOCK_ID}{position:relative;z-index:5;margin:0}
    #${BLOCK_ID} .sth-hchips{display:inline-flex;gap:6px;flex-wrap:wrap;align-items:center}
    #${BLOCK_ID} .sth-hchip{font-size:11.5px;font-weight:700;padding:2px 10px;border-radius:999px;border:1px solid;white-space:nowrap}
    #${BLOCK_ID} .sth-hchip.bad{color:#fecaca;background:rgba(239,68,68,.3);border-color:rgba(252,165,165,.7)}
    #${BLOCK_ID} .sth-hchip.warn{color:#fde68a;background:rgba(251,191,36,.18);border-color:rgba(251,191,36,.55)}
    #${BLOCK_ID} .sth-hchip.info{color:#bae6fd;background:rgba(56,189,248,.16);border-color:rgba(56,189,248,.5)}
    #${BLOCK_ID} .sth-role.cross{--ic:#fcd34d;color:#fde68a;background:linear-gradient(135deg,rgba(245,158,11,.28),rgba(249,115,22,.2));border-color:rgba(251,191,36,.6);box-shadow:0 0 8px rgba(245,158,11,.25)}
    #${BLOCK_ID} .sth-hchip.ok{color:#bbf7d0;background:rgba(34,197,94,.14);border-color:rgba(34,197,94,.4)}
    #${BLOCK_ID} .sth-tlink{color:inherit;text-decoration:none}
    #${BLOCK_ID} .sth-tlink:hover b{text-decoration:underline}
    #${BLOCK_ID}:not(.collapsed) .sth-body{max-height:60vh}
    #${BLOCK_ID} .sth-ov{position:fixed}
`,
``
    ]);

    function ensureStyle(doc) {
        if (doc.getElementById(STYLE_ID)) return;
        const st = doc.createElement('style');
        st.id = STYLE_ID;
        st.textContent = CSS;
        doc.head.appendChild(st);
    }

    function growUp(d) {
        if (!d || d.age == null || !d.services || shared?.kind === 'tp') return []; // только не ТП
        return d.services.filter((x) => {
            const k = String(x.key || '').toLowerCase();
            const klp = /(^|_)klp(_|$)/.test(k), jun = /(^|_)junior(_|$)/.test(k);
            return (klp && d.age >= KLP_MAX_AGE) || ((klp || jun) && d.age >= ADULT_AGE);
        });
    }

    function growCard(d) {
        const g = growUp(d);
        if (!g.length) return '';
        return card('warn', 'info', 'Нужно взросление', `Возраст: ${d.age}`, g.map((x) => `#${esc(x.id)} ${esc(x.key)}`).join('<br>'));
    }

    // ── /Кроссейл ────────────────────────────────────────────────────────────

    async function loadAll(id, mode = 'full') {
        const light = mode === 'tp';
        const extra = light; // уроки сегодня и задачи ТП — только в кратком режиме
        const personP = getJson(SOURCES.person(id)).catch(() => null);
        const listRes = await getJson(SOURCES.services(id));
        const everything = Array.isArray(listRes?.data) ? listRes.data : [];
        // В списке персоны есть и услуги, которые она только оплачивает (ученик другой человек) — их не берём
        const all = everything.filter((s) => {
            const sid = s.student?.general?.id;
            return sid === undefined || sid === null || String(sid) === String(id);
        });
        const foreign = everything.length - all.length;
        // «Закрытые»: lost или некорректные — по ним ничего не считаем (KC.html)
        const isClosed = (s) => s.stage === 'lost' || !isEmpty(s.incorrectnessReason);
        const open = all.filter((s) => !isClosed(s));
        const take = open.slice(0, MAX_SERVICES);
        const services = await Promise.all(take.map((b) => loadService(id, b, light)));
        // Комплектации (education-service-kits): код продукта-комплектации нужен для охвата кросселла (домашний лицей, самоподготовка и т.п.)
        try {
            const kr = await getJson(`${BACKEND}/v1/persons/${id}/education-service-kits/`);
            const kitOf = new Map();
            for (const k of (Array.isArray(kr?.data) ? kr.data : [])) {
                const code = String(k.productKit?.code || '');
                for (const es of (k.educationServices || [])) kitOf.set(String(es.id), code);
            }
            for (const x of services) x.kitCode = kitOf.get(String(x.id)) || '';
        } catch { /* не критично: охват считаем только по ключу услуги */ }
        // Уроки по ученику: история (прошедшие) и расписание (будущие). Сбой запроса = «неизвестно» (null)
        const [hr, fr] = await Promise.allSettled([getJson(SOURCES.history(id)), getJson(SOURCES.future(id))]);
        const arr = (r) => r.status === 'fulfilled' ? (Array.isArray(r.value?.data) ? r.value.data : []) : null;
        const futArr = arr(fr);
        applyLessons(services, arr(hr), futArr);
        // Только для ТП: уроки на сегодня и задачи ТП Исход / 2ЛТП
        let today = null, tasks = null;
        if (extra) {
            if (futArr) {
                // Начавшийся урок мог уже уйти из «будущих» в историю — берём его оттуда, пока он идёт
                const nowMs = Date.now(), seen = new Set(futArr.map((l) => l.startedAt + '|' + lessonSvcId(l)));
                const liveHist = (arr(hr) || []).filter((l) => ts(l) <= nowMs && ts(l) > nowMs - LESSON_LIVE_MIN * 6e4
                    && !MISS.includes(l.status) && !/cancel/i.test(l.status || '') && !seen.has(l.startedAt + '|' + lessonSvcId(l)));
                today = todayLessons(futArr.concat(liveHist));
                // Услуга и преподаватель: из урока, а если там пусто — из списка услуг ученика
                for (const l of today) {
                    const sv = services.find((x) => String(x.id) === l.sid);
                    if (sv) {
                        l.key = l.key || sv.key;
                        l.teacher = l.teacher || sv.teacherName || (sv.tempName ? sv.tempName + ' (врем.)' : '');
                    }
                }
            }
            try {
                const tr = await getJson(SOURCES.tasks(id));
                tasks = Array.isArray(tr?.data) ? tr.data : [];
            } catch { tasks = null; }
        }
        const person = await personP;
        const age = ageOf(person?.data?.birthday);
        return {
            today, tasks, age,
            totalCount: all.length,
            foreignCount: foreign,
            closedCount: all.length - open.length,
            skipped: open.length - take.length,
            services,
            crosssell: crossSellOf(services, open.length - take.length),
            brand: brandOf(services.map((x) => x.key))
        };
    }

    function renderTemplates(d) {
        const { br, list } = tplGroups(d);
        state.tpl = list; // для кнопок «Копировать»
        const km = list.length && list[0].title === 'На КМ';
        const hot = km ? 'tpl-km' : list.length ? 'tpl-hot' : 'mute';
        // По умолчанию раскрыт; оператор может свернуть, выбор запоминается для чата
        return `<div class="sth-card wide sth-tplbox ${hot}"><details class="sth-fold" data-k="tplOpen"${state.tplOpen !== false ? ' open' : ''}><summary class="sth-lbl">${ico('tag')}Шаблоны ученику (${list.length})</summary>
            <div class="sth-tpl-bar"><span class="sth-chip">${esc(d.brand)}</span><span class="sth-sub">бренд определён по услугам</span><button type="button" class="sth-float-btn">Поверх всего ⤢</button></div>
            <div class="sth-tpl-list">${tplCards(list, br, list.length <= 2)}</div></details></div>`;
    }
    // Отдельный блок шаблонов убран: шаблоны по услугам — кнопки в таблице, все вместе — окно «Шаблоны».
    // Для КМ шаблон относится ко всему ученику и в таблице места не имеет, поэтому показываем одну красную строку.
    function kmBanner(d) {
        const { br, list } = tplGroups(d);
        state.tpl = list;
        if (!(list.length && list[0].title === 'На КМ')) return '';
        return `<div class="sth-card wide sth-tplbox tpl-km"><div class="sth-tpl-list" style="max-height:none">${tplCards(list, br, true)}</div></div>`;
    }
    // Окно «поверх интерфейса»
    function renderOverlay(d) {
        const { br, list } = tplGroups(d);
        state.tpl = list;
        return `<div class="sth-ov"><div class="sth-ov-panel">
            <div class="sth-ov-h">${ico('tag')}<b>Шаблоны ученику (${list.length})</b><span class="sth-chip">${esc(d.brand)}</span><span class="sth-id">${esc(state.id || '')}</span>
                <span class="sth-spacer"></span><button type="button" class="sth-ov-close" title="Закрыть (Esc)">✕</button></div>
            <div class="sth-ov-list">${tplCards(list, br, list.length <= 2)}</div></div></div>`;
    }

    async function runLoginKey(doc, btn) {
        if (btn.classList.contains('busy')) return;
        const title = btn.dataset.t0 || btn.title;
        btn.dataset.t0 = title;
        const who = btn.dataset.who === 'teacher' ? 'Преподаватель' : 'Ученик';
        btn.classList.remove('done', 'err'); btn.classList.add('busy');
        const toast = sthToast(doc, { kind: 'busy', icon: 'key', title: 'Генерирую ссылку-логинер…', sub: `${who} · ID ${btn.dataset.uid}` });
        try {
            copyText(doc, await loginLinkFor(btn.dataset.uid));
            btn.classList.add('done'); btn.title = 'Ссылка-логинер скопирована';
            toast.update({ kind: 'ok', icon: 'ok', title: 'Ссылка-логинер скопирована', sub: `${who} · ID ${btn.dataset.uid} · действует 1 час`, ms: 3500 });
        } catch (error) {
            const msg = (error && error.message) || 'ошибка';
            btn.classList.add('err'); btn.title = 'Не удалось получить логинер: ' + msg;
            toast.update({ kind: 'err', icon: 'err', title: 'Не удалось получить ссылку', sub: `${msg}. Проверьте вход в id.skyeng.ru`, ms: 5500 });
        } finally {
            btn.classList.remove('busy');
            setTimeout(() => { btn.classList.remove('done', 'err'); btn.title = title; }, 2500);
        }
    }
    function lessonsCard(d) {
        if (!d.today) return card('wide mute', 'info', 'Уроки сегодня', 'Нет данных');
        if (!d.today.length) return card('wide ok', 'info', 'Уроки сегодня', 'Нет');
        const S = lessonsLevel(d.today);
        const rows = d.today.map((l, i) => {
            const p = S.ph[i];
            const badge = p === 'live' ? '<em class="sth-ph live">сейчас</em>'
                : p === 'soon' ? `<em class="sth-ph soon">через ${cdSpan('soon', l.at)}</em>`
                : p === 'done' ? '<em class="sth-ph done">прошёл</em>' : '';
            const svc = l.sid || l.key ? `${l.sid ? '#' + l.sid + ' ' : ''}${l.key || ''}`.trim() : 'услуга не указана';
            return `<li class="ph-${p}"><span>${badge}<b>${esc(hhmm(l.at))}</b> · ${esc(LESSON_TYPES[l.type] || l.type || '')} · <b class="sth-lsvc" title="${esc(svc)}">${esc(svc)}</b></span><b>${(l.teacher || l.tid) ? '<em class="sth-cap">Преподаватель</em>' : ''}${esc(l.teacher || 'без преподавателя')}${l.tid ? ` <span class="sth-tid" title="ID преподавателя">ID ${esc(l.tid)}</span>${keyBtn(l.tid, 'преподавателя')}${teacherLinks(l.tid)}` : ''}</b></li>`;
        });
        return card(`wide ${LESSON_LVL_CLASS[S.level]}`, 'clock', 'Уроки сегодня (МСК)', lessonsHeadline(S, d.today.length), '', `<ul class="sth-list sth-lessons">${rows.join('')}</ul>`);
    }

    function tasksCard(d) {
        if (!d.tasks) return card('wide mute', 'tag', 'Задачи ТП Исход / 2ЛТП', 'Нет данных');
        const mine = d.tasks.filter((t) => (TASK_GROUPS.test(t.operatorGroup?.name || '') || TASK_GROUP_TITLES.test(t.operatorGroup?.title || '')) && !TASK_DONE.test(t.status || ''));
        if (!mine.length) return card('wide ok', 'tag', 'Задачи ТП Исход / 2ЛТП', 'Нет');
        const waiting = mine.filter((t) => t.status === 'waiting').length;
        const rows = mine.map((t) => {
            const when = t.activeOn ? `${fmtDate(t.activeOn)} ${hhmm(t.activeOn)}` : '';
            const raw = String(t.extra?.comment || '').trim();
            const cm = raw.replace(/\s+/g, ' ');
            const long = cm.length > 140 || raw.includes('\n');
            return `<li class="sth-task ${groupKind(t)}" style="display:block"><div><span class="sth-grp ${groupKind(t)}">${groupKind(t) === 'out' ? ico('phoneOut') : groupKind(t) === 'l2' ? ico('layers2') : ''}${esc(t.operatorGroup?.title || t.operatorGroup?.name || '')}</span> <a class="sth-tlink" href="https://crm2.skyeng.ru/persons/${encodeURIComponent(t.userId || state.id || '')}/customer-support/task/${encodeURIComponent(t.id)}" target="_blank" rel="noopener" title="Открыть задачу в CRM"><b>#${esc(t.id)}</b></a> · ${esc(t.type?.label || t.type?.name || '')}</div>
                <div class="sth-tmeta">${t.status === 'waiting' ? '<span class="sth-wait">не взята в работу</span>' : t.status === 'processing' ? 'В работе у' : esc(t.status || '')}${t.operator?.name ? (t.status === 'processing' ? ' ' : ' · ') + esc(t.operator.name) : ''}${when ? ' · на ' + esc(when) : ''}${t.extra?.requestSubtopicLabel ? ' · ' + esc(t.extra.requestSubtopicLabel) : ''}</div>
                ${cm ? `<div class="sth-cm-short" style="color:var(--mut)">${esc(cm.length > 140 ? cm.slice(0, 138) + '…' : cm)}</div>
                    <div class="sth-cm-full">${linkify(raw)}</div>
                    ${long ? '<button type="button" class="sth-cm-toggle" data-more="Показать полностью" data-less="Свернуть">Показать полностью</button>' : ''}` : ''}</li>`;
        });
        return card('wide ' + (waiting ? 'bad' : 'warn'), 'tag', 'Задачи ТП Исход / 2ЛТП', waiting ? `Не взято в работу: ${waiting} из ${mine.length}` : `Активных: ${mine.length}`, '', `<ul class="sth-list">${rows.join('')}</ul>`);
    }

    function renderBody() {
        if (state.loading || state.pending) return `<div class="sth-load" style="grid-column:1/-1"><i class="sth-spin"></i>Загружаю данные ученика…</div>`;
        if (state.error) return `<div class="sth-err">Не удалось загрузить: ${esc(state.error)}</div>`;
        const d = state.data;
        if (!d) return '';
        const sv = d.services;
        if (!sv.length) {
            return card('mute', 'info', 'Услуги', 'Рабочих услуг нет', `всего: ${d.totalCount}, закрытых (lost / некорректных): ${d.closedCount}`)
                + (state.mode === 'tp' ? lessonsCard(d) + tasksCard(d) : '');
        }
        const unk = (x) => x && x.unknown;
        const foot = `всего услуг: ${d.totalCount}${d.closedCount ? `, закрытых: ${d.closedCount}` : ''}${d.skipped ? `, не показано: ${d.skipped}` : ''}${d.foreignCount ? `, чужих (оплачивает): ${d.foreignCount}` : ''}`;

        // 1. Кризисное сопровождение (сводка; по каждой услуге — в таблице)
        const km = sv.filter((x) => x.km);
        const kmCard = km.length
            ? card('bad km', 'shield', 'Кризисное сопровождение', `Да — на КМ: ${km.length} из ${sv.length}`, km.map((x) => `#${esc(x.id)}: ${esc(x.kmReason)}`).join('<br>'))
            : card('ok', 'shield', 'Кризисное сопровождение', 'Нет');

        // 2. Отпуск / каникулы
        const vac = sv.filter((x) => !unk(x.vacation) && x.vacation.active);
        const vacFut = sv.filter((x) => !unk(x.vacation) && x.vacation.future);
        const vacUnknown = sv.some((x) => unk(x.vacation));
        let vacCard;
        if (vac.length) {
            const v = vac[0].vacation;
            vacCard = card('warn vac', 'plane', 'Ученик в отпуске', esc(v.title) + (v.to ? ` до ${fmtDate(v.to)}` : ''), vac.map((x) => `#${esc(x.id)}`).join(', '));
        } else if (vacFut.length) {
            const v = vacFut[0].vacation;
            vacCard = card('ok', 'plane', 'Ученик в отпуске', 'Нет', `запланирован ${esc(v.title.toLowerCase())}: ${fmtDate(v.from)} — ${fmtDate(v.to)}`);
        } else {
            vacCard = card(vacUnknown ? 'mute' : 'ok', 'plane', 'Ученик в отпуске', vacUnknown ? 'Нет данных' : 'Нет');
        }

        // 3. Рассрочка
        const cr = sv.filter((x) => !unk(x.credit) && x.credit);
        const crUnknown = sv.some((x) => unk(x.credit));
        const crCard = cr.length
            ? (state.mode === 'tp'
                ? card((cr.some(creditLate) ? 'bad' : 'warn') + ' wide', 'coins', 'Рассрочка', cr.some(creditLate) ? 'Есть просроченный этап' : 'Активна', '', cr.map((x) => `<div class="sth-sub" style="display:block"><b>#${esc(x.id)}</b>${creditDetail(x)}</div>`).join(''))
                : card(cr.some(creditLate) ? 'bad' : 'warn', 'coins', 'Рассрочка', cr.some(creditLate) ? 'Просрочка' : 'Активна', cr.map((x) => `#${esc(x.id)}`).join(', ')))
            : card(crUnknown ? 'mute' : 'ok', 'coins', 'Рассрочка', crUnknown ? 'Нет данных' : 'Нет активной');

        if (state.mode === 'tp') return [kmCard, crCard, lessonsCard(d), tasksCard(d)].join('');

        // 4. Промокод
        const pr = sv.filter((x) => !unk(x.promo) && x.promo);
        const prUnknown = sv.some((x) => unk(x.promo));
        let prCard;
        if (pr.length) {
            const first = pr[0].promo;
            prCard = card(pr.some((x) => !x.promo.expired) ? 'ok' : 'warn', 'tag', 'Промокод',
                `<span class="sth-pv">${pr.some((x) => x.promo.bf) ? 'Чёрная пятница' : (first.name.length > 28
                    ? `<span class="sth-mq" title="${esc(first.name)}"><span class="sth-mqi">${esc(first.name)}</span></span>` : esc(first.name))}</span>`);
        } else {
            prCard = card(prUnknown ? 'mute' : 'ok', 'tag', 'Промокод', prUnknown ? 'Нет данных' : 'Нет активного');
        }

        // 5. Баланс (сводка)
        // 6. Преподаватели (сводка)
        const needT = sv.filter((x) => !x.noTeacherNeeded);
        const noT = needT.filter((x) => !x.hasTeacher);
        const tCard = card(noT.length ? 'warn' : 'ok', 'teacher', 'Преподаватели по услугам',
            noT.length ? `Не закреплен: ${noT.length} из ${needT.length}` : 'Закреплен по всем услугам',
            noT.some((x) => x.replacement) ? 'по части услуг подбор уже идёт' : '');

        // Таблица по каждой рабочей (не lost и не некорректной) услуге
        const cell = (text, cls = '') => `<td class="${cls}">${text}</td>`;
        const shown = sv.filter((x) => !x.noTeacherNeeded); // life_adult / self_study в таблицу не выводим
        // Для не-ТП: сверху услуги со свежим последним уроком, без уроков — внизу (порядок остальных сохраняется)
        if (shared?.kind !== 'tp') shown.sort((x, y) => (Date.parse(y.lessons?.last) || 0) - (Date.parse(x.lessons?.last) || 0));
        const hiddenN = sv.length - shown.length;
        const evAll = buildTemplates(d);
        state.tplEv = evAll;
        const evBr = d.brand === 'Skysmart' ? 'skysmart' : 'skyeng';
        const showLast = shared?.kind !== 'tp'; // колонка «Последний урок» — для всех отделов, кроме ТП
        const rows = shown.map((x) => {
            const mySvc = `#${x.id} ${x.title}`;
            const evCell = evAll.map((t, j) => ({ t, j })).filter(({ t }) => t.svc === mySvc)
                .map(({ t, j }) => `<button type="button" class="sth-evbtn" data-j="${j}" title="${esc(t.op)}">${esc(t.title)}</button>`).join('') || '<span class="sth-pill mute">—</span>';
            const bCls = x.balance === null ? 'zero' : x.balance <= 0 ? 'neg' : (x.balance < 5 && !x.corp) ? 'warn' : 'pos';
            const cat = categoryOf(x.key);
            const kmCell = x.km ? `<span class="sth-pill bad" title="${esc(x.kmReason)}">КМ</span>` : '<span class="sth-pill ok">нет</span>';
            let tCell;
            if (x.noTeacherNeeded && !x.hasTeacher) tCell = '<span class="sth-pill mute">не требуется</span>';
            else if (x.hasTeacher) tCell = `<span class="sth-pill ok">${esc(x.teacherName || (x.tempName ? 'врем.: ' + x.tempName : 'есть'))}</span>`;
            else if (x.replacement) tCell = '<span class="sth-pill warn">в подборе</span>';
            else tCell = '<span class="sth-pill bad">нет</span>';
            let vCell = '<span class="sth-pill mute">—</span>';
            if (unk(x.vacation)) vCell = '<span class="sth-pill mute">?</span>';
            else if (x.vacation.active) vCell = `<span class="sth-pill warn">${esc(x.vacation.title)}${x.vacation.to ? ' до ' + fmtDate(x.vacation.to) : ''}</span>`;
            else if (x.vacation.future) vCell = `<span class="sth-pill mute" title="${fmtDate(x.vacation.from)} — ${fmtDate(x.vacation.to)}">с ${fmtDate(x.vacation.from)}</span>`;
            let pCell = '<span class="sth-pill mute">—</span>';
            if (unk(x.promo)) pCell = '<span class="sth-pill mute">?</span>';
            else if (x.promo) pCell = `<span class="sth-pill ${x.promo.expired ? 'warn' : 'ok'}" title="${esc(x.promo.name)}">${x.promo.bf ? 'Чёрная пятница' : 'акция'}${x.promo.expiredAt ? ' до ' + fmtDate(x.promo.expiredAt) : ''}</span>`;
            if (x.promo && !unk(x.promo) && x.promo.offer) pCell += promoBtn(x.promo.offer);
            let cCell = '<span class="sth-pill mute">—</span>';
            if (unk(x.credit)) cCell = '<span class="sth-pill mute">?</span>';
            else if (x.credit) cCell = (creditLate(x) ? '<span class="sth-pill bad" title="Есть просроченный этап">просрочка</span>' : '<span class="sth-pill warn">активна</span>') + creditDetail(x);
            let apCell = '<span class="sth-pill mute" title="Не удалось проверить автоподбор">?</span>';
            if (x.ap && !x.ap.unknown) {
                apCell = x.ap.avail
                    ? `<span class="sth-pill ok" title="Автоподбор доступен">${ico('check')}доступен</span>${x.ap.link ? `<button type="button" class="sth-apcopy" data-link="${esc(x.ap.link)}" title="Скопировать ссылку на автоподбор">${ico('copy')}</button>` : ''}`
                    : `<span class="sth-pill warn sth-aphelp" title="${esc(x.ap.reasons.length ? 'Автоподбор недоступен: ' + x.ap.reasons.join('; ') : 'Автоподбор недоступен')}">${ico('help')}недоступен</span>`;
            }
            return `<tr>
                <td class="svc"><div class="svc-name" title="${esc(x.title)}"><a class="sth-lnk" href="https://crm2.skyeng.ru/persons/${encodeURIComponent(state.id || '')}/services/${encodeURIComponent(x.id)}" target="_blank" rel="noopener" title="Открыть услугу в CRM"><b>#${esc(x.id)}</b></a> ${esc(x.title)}<a class="sth-open" href="https://crm2.skyeng.ru/persons/${encodeURIComponent(state.id || '')}/services/${encodeURIComponent(x.id)}" target="_blank" rel="noopener" title="Открыть услугу в новой вкладке">${ico('ext')}Услуга</a></div>
                    <div class="svc-tags">${chip(brandOf([x.key]), 'brand')}${cat ? chip(cat) : ''}${x.corp ? chip('корп', 'corp') : ''}${x.stage ? chip(x.stage) : ''}</div></td>
                ${cell(x.balance === null ? '—' : esc(x.balance) + (x.balance === 0 && !unk(x.credit) && x.credit ? ' · рассрочка' : ''), 'bal ' + bCls)}
                ${cell(kmCell)}${cell(tCell)}${cell(vCell)}${cell(pCell)}${cell(cCell, 'cr')}${cell(apCell)}${showLast ? cell(x.lessons?.last ? `<span class="sth-pill ${new Date(x.lessons.last).getFullYear() < new Date().getFullYear() ? 'mute' : x.lessons.lastStatus === 'success' ? 'ok' : 'warn'}" title="Последний урок: ${x.lessons.lastStatus === 'success' ? 'проведён' : 'пропущен студентом'} (МСК)">${fmtDate(x.lessons.last)} ${esc(hhmm(x.lessons.last))} · ${x.lessons.lastStatus === 'success' ? 'Прошёл' : 'Пропущен студентом'}</span>` : '<span class="sth-pill mute">—</span>') : ''}${cell(evCell, 'ev')}
            </tr>`;
        }).join('');
        const table = `<div class="sth-card wide mute"><details class="sth-fold" data-k="tblOpen"${state.tblOpen !== false ? ' open' : ''}><summary class="sth-lbl">${ico('info')}По каждой рабочей услуге (${esc(foot)}${hiddenN ? esc(', скрыто (life/self/talks): ' + hiddenN) : ''})</summary>
            <div class="sth-tablewrap"><table class="sth-table"><thead><tr><th><span class="sth-th">${ico('layers2','c-layers2')}Услуга</span></th><th><span class="sth-th">${ico('wallet','c-wallet')}Баланс</span></th><th><span class="sth-th">${ico('shield','c-shield')}КМ</span></th><th><span class="sth-th">${ico('teacher','c-teacher')}Преподаватель</span></th><th><span class="sth-th">${ico('plane')}Отпуск</span></th><th><span class="sth-th">${ico('tag','c-tag')}Промокод</span></th><th><span class="sth-th">${ico('coins','c-coins')}Рассрочка</span></th><th><span class="sth-th">${ico('spark','c-spark')}Автоподбор</span></th>${showLast ? `<th><span class="sth-th">${ico('clock','c-clock')}Последний урок</span></th>` : ''}<th><span class="sth-th">${ico('doc','c-doc')}Шаблоны</span></th></tr></thead><tbody>${rows}</tbody></table></div></details></div>`;

        return [kmCard, vacCard, crCard, prCard, tCard, kmBanner(d), table].join('');
    }

    function copyText(doc, text) {
        const fallback = () => {
            const ta = doc.createElement('textarea');
            ta.value = text; ta.style.cssText = 'position:fixed;opacity:0;left:-999px';
            doc.body.appendChild(ta); ta.select();
            try { doc.execCommand('copy'); } catch { /* ignore */ }
            ta.remove();
        };
        try {
            if (navigator.clipboard?.writeText) navigator.clipboard.writeText(text).catch(fallback); else fallback();
        } catch { fallback(); }
    }

    // Плашки для свёрнутой полосы: главное видно без раскрытия
    function headChips(d) {
        if (!d || !d.services) return '';
        const out = [];
        const sv = d.services;
        const gu = growUp(d);
        if (gu.length) out.push(`<span class="sth-hchip warn" title="Возраст ${d.age}: услуги ${esc(gu.map((x) => x.key).join(', '))}">Нужно взросление</span>`);
        const km = sv.filter((x) => x.km);
        if (km.length) out.push(`<span class="sth-hchip bad" title="Кризисное сопровождение">КМ · ${km.length}</span>`);
        const cr = sv.filter((x) => x.credit && !x.credit.unknown);
        if (cr.length) out.push(cr.some(creditLate) ? '<span class="sth-hchip bad" title="Есть просроченный этап рассрочки">Рассрочка: просрочка</span>' : '<span class="sth-hchip warn" title="Есть активная рассрочка">Рассрочка</span>');
        const vac = sv.filter((x) => x.vacation && !x.vacation.unknown && x.vacation.active);
        if (vac.length) out.push(`<span class="sth-hchip warn" title="Ученик в отпуске">${esc(vac[0].vacation.title)}</span>`);
        if (d.today) out.push(d.today.length ? lessonsChip(d) : '<span class="sth-hchip ok" title="Уроки сегодня (МСК)">Уроки сегодня: 0</span>');
        if (d.tasks) {
            const mine = d.tasks.filter((t) => (TASK_GROUPS.test(t.operatorGroup?.name || '') || TASK_GROUP_TITLES.test(t.operatorGroup?.title || '')) && !TASK_DONE.test(t.status || ''));
            const wait = mine.filter((t) => t.status === 'waiting').length;
            if (mine.length) out.push(`<span class="sth-hchip ${wait ? 'bad' : 'warn'}" title="Задачи ТП Исход / 2ЛТП${wait ? ': не взято в работу ' + wait : ''}">Задачи ТП: ${mine.length}</span>`);
            else out.push('<span class="sth-hchip ok" title="Задачи ТП Исход / 2ЛТП">Задач ТП нет</span>');
        }
        return out.length ? `<span class="sth-hchips">${out.join('')}</span>` : '';
    }

    function renderBlock(doc) {
        let block = doc.getElementById(BLOCK_ID);
        const header = doc.querySelector(HEADER_SEL);
        if (!header) return;
        if (!block) {
            block = doc.createElement('div');
            block.id = BLOCK_ID;
            doc.addEventListener('keydown', (e) => {
                if (e.key === 'Escape' && state.tplFloat) { state.tplFloat = false; if (block.isConnected) renderBlock(doc); }
            });
            block.addEventListener('toggle', (e) => {
                const k = e.target?.dataset?.k;
                if (k) state[k] = e.target.open;
            }, true);
            block.addEventListener('click', (e) => {
                const cmt = e.target.closest('.sth-cm-toggle');
                if (cmt) {
                    const li = cmt.closest('li'); li.classList.toggle('open');
                    cmt.textContent = li.classList.contains('open') ? cmt.dataset.less : cmt.dataset.more;
                    return;
                }
                if (e.target.closest('a')) return; // клик по ссылке ничего не сворачивает
                if (e.target.closest('.sth-refresh')) { refresh(true); return; }
                if (e.target.closest('.sth-float-btn, .sth-tplbtn')) { e.stopPropagation(); state.tplFloat = true; renderBlock(doc); return; }
                if (e.target.closest('.sth-ov-close') || e.target.classList.contains('sth-ov')) { state.tplFloat = false; renderBlock(doc); return; }
                const po = e.target.closest('.sth-promoopen');
                if (po) {
                    copyText(doc, po.dataset.offer || '');
                    try { window.open('https://billing-marketing.skyeng.ru/promocode/list', '_blank', 'noopener'); } catch { /* ignore */ }
                    po.classList.add('done'); setTimeout(() => po.classList.remove('done'), 1500);
                    return;
                }
                const lk = e.target.closest('.sth-key');
                if (lk) { e.preventDefault(); e.stopPropagation(); runLoginKey(doc, lk); return; }
                const apc = e.target.closest('.sth-apcopy');
                if (apc) {
                    copyText(doc, apc.dataset.link || '');
                    apc.classList.add('done'); setTimeout(() => apc.classList.remove('done'), 1200);
                    return;
                }
                const ev = e.target.closest('.sth-evbtn');
                if (ev) {
                    const t = state.tplEv?.[+ev.dataset.j];
                    if (t) {
                        copyText(doc, t.text[state.data?.brand === 'Skysmart' ? 'skysmart' : 'skyeng']);
                        const old = ev.textContent; ev.classList.add('done'); ev.textContent = 'Скопировано';
                        setTimeout(() => { ev.classList.remove('done'); ev.textContent = old; }, 1200);
                    }
                    return;
                }
                const tg = e.target.closest('.sth-tpl-toggle');
                if (tg) { tg.closest('.sth-tpl').classList.toggle('open'); return; }
                const cp = e.target.closest('.sth-copy');
                if (cp) {
                    const t = state.tpl?.[+cp.dataset.i];
                    if (t) {
                        const br = state.data?.brand === 'Skysmart' ? 'skysmart' : 'skyeng';
                        copyText(doc, t.text[br]);
                        cp.classList.add('done'); const old = cp.textContent; cp.textContent = 'Скопировано';
                        setTimeout(() => { cp.classList.remove('done'); cp.textContent = old; }, 1200);
                    }
                    return;
                }
                if (e.target.closest('.sth-head')) {
                    state.collapsed = !state.collapsed; state.userToggled = true;
                    try { localStorage.setItem(COLLAPSE_KEY, state.collapsed ? '0' : '1'); } catch { /* ignore */ }
                    block.classList.toggle('collapsed', state.collapsed);
                }
            });
        }
        if (block.previousElementSibling !== header || !block.isConnected) {
            // Не чаще раза в 1.5 с: если Angular перестраивает разметку, не устраиваем «перетягивание» узла
            const now = Date.now();
            if (block.isConnected && now - (block._movedAt || 0) < 1500) return;
            block._movedAt = now;
            try { header.insertAdjacentElement('afterend', block); } catch { return; }
        }
        // Автосворачивание (пока пользователь не переключил вручную). Сама страница профиля: для всех раскрыто; остальные страницы пользователя (семья, услуги…): свёрнуто.
        // ТП: везде свёрнуто и раскрывается само, только если есть активная задача ТП Исход / 2ЛТП или КМ.
        const pk = /^\/persons\/\d+\/?$/.test(location.pathname) ? 'profile' : 'sub';
        if (state.pageKind !== pk) { state.pageKind = pk; state.userToggled = false; }
        if (!state.userToggled) {
            if (shared?.kind === 'tp') {
                const d = state.data;
                const tasks = (d?.tasks || []).filter((t) => (TASK_GROUPS.test(t.operatorGroup?.name || '') || TASK_GROUP_TITLES.test(t.operatorGroup?.title || '')) && !TASK_DONE.test(t.status || ''));
                state.collapsed = !(tasks.length || d?.services?.some((x) => x.km) || liveNow(d)); // и когда идёт урок
            } else state.collapsed = pk !== 'profile';
        }
        block.classList.toggle('collapsed', state.collapsed);
        block.classList.toggle('tp', state.mode === 'tp');
        block.classList.toggle('light', shared?.theme === 'light'); // краткий вид (ТП): карточки в несколько столбцов

        const role = roleLabel(state.role);
        const roleIco = role.kind === 'parent' ? 'users' : 'student';
        const html = `
            <div class="sth-head">
                <span class="sth-title">${ico('info')}Вспомогательная информация по У</span>
                <span class="sth-id" title="ID пользователя">${esc(state.id || '—')}</span>
                ${keyBtn(state.id, 'ученика')}
                ${state.role ? `<span class="sth-role ${role.kind}">${ico(roleIco)}${esc(role.text)}</span>` : ''}
                ${state.data?.services?.some((x) => x.corp) ? `<span class="sth-role corp" title="Есть корпоративная услуга: general.corporate или paymentAgreement.companyContract">${ico('tag')}Корпоративный</span>` : ''}
                ${headChips(state.data)}
                ${crossChip(state.data)}
                <span class="sth-spacer"></span>
                ${state.data && state.data.services?.length ? `<button class="sth-btn sth-tplbtn" type="button" title="Шаблоны для ученика (чат и почта)">${ico('tag')}Шаблоны</button>` : ''}
                <button class="sth-btn sth-refresh" type="button" title="Обновить данные">${ico('refresh')}</button>
                <span class="sth-btn sth-chev-wrap" style="border:0;background:none">${ico('chevron', 'sth-chev')}</span>
            </div>
            <div class="sth-body">${renderBody()}</div>
            ${state.tplFloat && state.data?.services ? renderOverlay(state.data) : ''}`;
        // Не трогаем DOM, если ничего не изменилось (иначе мигание и сброс раскрытого спойлера)
        if (block._html !== html) { block._html = html; block.innerHTML = html; }
    }

    // ── Жизненный цикл ──────────────────────────────────────────────────────
    async function refresh(force = false) {
        const entry = state;
        const doc = getFrameDoc();
        if (!doc || !entry.id) return;
        const token = ++entry.reqToken;
        entry.mode = curMode;
        entry.loading = true; entry.pending = false; entry.error = null;
        if (force) entry.data = null;
        renderBlock(doc);
        try {
            const data = await loadAll(entry.id, entry.mode);
            if (token !== entry.reqToken) return; // запись сброшена/перезапущена, пока грузили
            entry.data = data;
        } catch (e) {
            if (token !== entry.reqToken) return;
            entry.error = e?.message || 'ошибка запроса';
        } finally {
            if (token === entry.reqToken) {
                entry.loading = false;
                const d = getFrameDoc();
                if (d && state === entry) renderBlock(d);
            }
        }
    }

    function tick() {
        try { tickInner(); } catch (e) { console.warn('[CRMStudentHelper]', e); }
    }

    function tickInner() {
        const doc = document;
        const block = doc.getElementById(BLOCK_ID);
        const id = personId();
        const header = doc.querySelector(HEADER_SEL);
        // Не страница пользователя или шапка ещё не нарисована — полосы нет
        if (!id || !header) { block?.remove(); return; }
        if (!claimLock()) { block?.remove(); return; } // полосу уже рисует соседнее расширение

        // Только ученик и родитель; у преподавателя и при неизвестной роли полосы нет
        const role = roleFor(id);
        if (role !== 'student' && role !== 'parent') { block?.remove(); return; }
        if (shared?.mode === 'off') { block?.remove(); return; }
        block?.classList.toggle('light', shared?.theme === 'light');
        curMode = shared?.mode === 'tp' ? 'tp' : 'full';
        ensureStyle(doc);
        if (state.id && state.mode && state.mode !== curMode && !state.loading) { state.id = null; state.data = null; state.error = null; state.reqToken++; state.pending = true; }

        // Другой пользователь: берём его запись из кеша (или новую)
        if (id !== currentKey) {
            currentKey = id;
            state = getEntry(id);
            stab = { sig: '', n: 0 };
            if (!state.id) state.pending = true;
            else if (state.error && !state.loading) { refresh(); return; }
            renderBlock(doc);
        }

        // Роль на странице может ещё показывать предыдущего пользователя — верим после нескольких одинаковых тиков
        const sig = id + '|' + role;
        if (stab.sig === sig) stab.n++; else stab = { sig, n: 1 };
        const stable = stab.n >= STABLE_TICKS;

        if (!state.id || state.id !== id) {
            if (!stable) { if (!block) renderBlock(doc); return; }
            state.id = id; state.role = role; state.data = null; state.error = null; state.reqToken++;
            refresh();
            return;
        }
        // Переход между профилем и другими страницами пользователя без перезагрузки (Angular) — применяем правило сворачивания заново
        const curPk = /^\/persons\/\d+\/?$/.test(location.pathname) ? 'profile' : 'sub';
        if (state.pageKind && state.pageKind !== curPk) { renderBlock(doc); return; }
        if (role !== state.role) { state.role = role; renderBlock(doc); return; }
        // Angular мог пересоздать шапку и унести полосу — возвращаем на место (из кеша, без запросов)
        if (!block || block.previousElementSibling !== header) renderBlock(doc);
    }

    setInterval(tick, TICK_MS);

    // Уроки идут во времени: раз в 10 сек обновляем обратный отсчёт на месте, а при смене фазы урока перерисовываем блок
    let lessonSig = '';
    setInterval(() => {
        try {
            const doc = getFrameDoc();
            const d = state.data;
            if (!doc || !d || !d.today || !d.today.length) { lessonSig = ''; return; }
            const sig = lessonsLevel(d.today).ph.join(',');
            if (lessonSig && sig !== lessonSig && !state.loading) renderBlock(doc);
            lessonSig = sig;
            doc.querySelectorAll('#' + BLOCK_ID + ' .sth-cd').forEach((el) => { el.textContent = cdText(el.dataset.k, el.dataset.at); });
        } catch { /* не критично */ }
    }, 10000);

    tick();
})();
