// ============================================================================
// AFStudentHelper.js — блок «Вспомогательная информация по У» в окне тикета
// ----------------------------------------------------------------------------
// Где живёт: новый фронт AutoFAQ (iframe [class^="NEW_FRONTEND"]), вставляется
//            между шапкой диалога (кнопки «Вернуть / Действия / …») и сообщениями.
// Правила и поля сверены с KC.html («Маркеры ученика», Суфлёр 1.5.6):
//   • ID ученика — из двух мест интерфейса (UserInfo_UserIdContainer и переменная id),
//     роль — переменная userType (student → Ученик, parent → Родитель);
//   • список услуг   GET backend.skyeng.ru/api/persons/{id}/education-services/
//   • карточка услуги GET backend.skyeng.ru/api/students/{id}/education-services/{sid}/general/
//     (stage, isOnCrisisSupport, operatorNote, teacher/temporaryTeacher/teachers[],
//      isTeacherReplacementInProgress, corporate, paymentAgreement.companyContract …)
//   • промокод  GET backend.skyeng.ru/api/v2/students/education-services/{sid}/promocode/active/
//   • рассрочка GET backend.skyeng.ru/api/v2/students/education-services/{sid}/credit/active/
//   • отпуск    GET student-vacation.skyeng.ru/api/v1/education-services/{sid}/student-vacations/current-or-future
//   404 у промокода/рассрочки/отпуска = «нет». Запросы идут через фон расширения.
// ============================================================================
(() => {
    'use strict';
    if (window.__AF_STUDENT_HELPER__) return;
    window.__AF_STUDENT_HELPER__ = true;

    const BLOCK_ID = 'af-sth-block';

    // Общие правила, запросы, шаблоны и стили — в StudentHelperCore.js (подключён раньше этого файла)
    const {
        buildCss, MAX_SERVICES, BACKEND, SOURCES, esc, roleLabel, ico, isEmpty, getJson, brandOf, categoryOf, 
        loadService, MISS, lessonSvcId, ts, applyLessons, todayLessons, ageOf, KLP_MAX_AGE, ADULT_AGE, promoBtn, 
        creditLate, creditDetail, crossChip, crossSellOf, fmtDate, chip, details, li, card, buildTemplates, tplGroups, 
        tplCards, hhmm, LESSON_LIVE_MIN, cdText, lessonsLevel, lessonsHeadline, lessonsChip, LESSON_LVL_CLASS, 
        lessonRowInfo, liveNow, keyBtn, teacherLinks, loginLinkFor, sthToast, TASK_GROUPS, TASK_GROUP_TITLES, 
        TASK_DONE, linkify, groupKind
    } = window.chmafStudentCore({
        BLOCK_ID,
        getFrameDoc: () => getFrameDoc(),
        apiGet: (url) => apiGet(url)
    });

    const STYLE_ID = 'af-sth-style';
    const FRAME_SEL = window.CHMAF_SELECTORS?.iframeBroad || '[class^="NEW_FRONTEND"]';
    const HEADER_SEL = '[class*="ConversationScreen_Header"]';
    const TICK_MS = 700;
    const ERROR_RETRY_MS = 30000; // после ошибки автоповтор не чаще раза в 30 с (тик остаётся 700 мс)
    const STABLE_TICKS = 2;   // сколько тиков подряд DOM должен показывать одного и того же ученика, прежде чем ему верить
    const MAX_CACHE = 40;     // сколько чатов держим в памяти

    // ── Кеш по чату ─────────────────────────────────────────────────────────
    // Ключ — хеш чата из адресной строки (/tickets/assigned/{uuid}). Оператор ведёт несколько
    // чатов сразу: данные каждого хранятся отдельно, при возврате в чат запросов нет.
    const cache = new Map();
    const newEntry = () => ({ id: null, role: null, data: null, loading: false, pending: false, error: null, errorAt: 0, collapsed: false, reqToken: 0, tplBrand: null, tplOpen: null, tplFloat: false, tblOpen: null });
    let state = newEntry();
    let curMode = 'full'; // 'tp' — краткая панель для ТП, 'full' — полная      // запись текущего чата (на неё смотрят renderBody/renderBlock)
    let currentKey = null;
    let stab = { sig: '', n: 0 };
    let staleId = null;          // ученик предыдущего чата: пока DOM показывает его же, чат мог ещё не перерисоваться
    let escListener = null;      // { doc, fn }: keydown для Escape — один на документ, снимается при пересоздании блока

    function getEntry(key) {
        let e = cache.get(key);
        if (e) { cache.delete(key); } else { e = newEntry(); }
        cache.set(key, e); // перемещаем в конец (LRU)
        while (cache.size > MAX_CACHE) cache.delete(cache.keys().next().value);
        return e;
    }

    const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
    function chatKey() {
        const m = location.pathname.match(UUID_RE) || location.hash.match(UUID_RE);
        return m ? m[0].toLowerCase() : 'no-chat';
    }

    function getFrameDoc() {
        const f = document.querySelector(FRAME_SEL);
        try { return f?.contentDocument || f?.contentWindow?.document || null; } catch { return null; }
    }

    // Обход открытых shadow-root: селектор ищется и внутри них
    function deepQueryAll(root, selector) {
        const out = [...root.querySelectorAll(selector)];
        root.querySelectorAll('*').forEach((el) => {
            if (el.shadowRoot) out.push(...deepQueryAll(el.shadowRoot, selector));
        });
        return out;
    }

    function readVariable(doc, key) {
        const items = deepQueryAll(doc, 'dl[class*="Variables_Item"]');
        for (const dl of items) {
            const k = dl.querySelector('dt')?.textContent.replace(/:\s*$/, '').trim();
            if (k === key) return dl.querySelector('dd')?.textContent.trim() || '';
        }
        return '';
    }

    function readStudentIds(doc) {
        const ids = [];
        const box = deepQueryAll(doc, '[class*="UserInfo_UserIdContainer"]')[0];
        const a = box?.textContent.match(/\d{3,}/)?.[0];
        if (a) ids.push(a);
        const b = readVariable(doc, 'id').match(/^\d{3,}$/)?.[0];
        if (b) ids.push(b);
        return ids;
    }

    function apiGet(url) {
        const test = window.AFStudentHelperTest?.fetch;
        if (test) return test(url);
        const payload = { action: 'getFetchRequest', fetchURL: url, requestOptions: { method: 'GET', credentials: 'include', headers: { accept: 'application/json, text/plain, */*' } } };
        if (typeof sendMessageAsync === 'function') return sendMessageAsync(payload);
        return new Promise((resolve, reject) => {
            try {
                chrome.runtime.sendMessage(payload, (r) => (chrome.runtime.lastError ? reject(chrome.runtime.lastError) : resolve(r)));
            } catch (e) { reject(e); }
        });
    }

    // ── Стили (вставляются в документ iframe) ───────────────────────────────
    const CSS = buildCss([
`    #${BLOCK_ID}{--bg:#2a303c;--line:rgba(255,255,255,.08);--txt:#e5e9f0;--mut:#9aa7bd;margin:0;padding:10px 18px 12px;flex:0 0 auto;position:relative;z-index:2;background:linear-gradient(180deg,#2e3440,#2a303c);border-bottom:1px solid var(--line);font-family:Roboto,system-ui,sans-serif;color:var(--txt);font-size:13px;line-height:1.4;box-sizing:border-box}
`,
`    #${BLOCK_ID} .sth-body{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:8px;margin-top:10px}
`,
`    #${BLOCK_ID} .sth-card.wide{grid-column:1/-1}
`,
``,
`    #${BLOCK_ID} .sth-hchips{display:inline-flex;gap:6px;flex-wrap:wrap;align-items:center}
    #${BLOCK_ID} .sth-hchip{font-size:11.5px;font-weight:700;padding:2px 10px;border-radius:999px;border:1px solid;white-space:nowrap}
    #${BLOCK_ID} .sth-hchip.bad{color:#fecaca;background:rgba(239,68,68,.3);border-color:rgba(252,165,165,.7)}
    #${BLOCK_ID} .sth-hchip.warn{color:#fde68a;background:rgba(251,191,36,.18);border-color:rgba(251,191,36,.55)}
    #${BLOCK_ID} .sth-hchip.ok{color:#bbf7d0;background:rgba(34,197,94,.14);border-color:rgba(34,197,94,.45)}
    #${BLOCK_ID}.light .sth-hchip.ok{color:#15803d;background:rgba(22,163,74,.1);border-color:rgba(22,163,74,.4)}
    #${BLOCK_ID} .sth-hchip.info{color:#bae6fd;background:rgba(56,189,248,.16);border-color:rgba(56,189,248,.5)}
    #${BLOCK_ID} .sth-role.cross{--ic:#fcd34d;color:#fde68a;background:linear-gradient(135deg,rgba(245,158,11,.28),rgba(249,115,22,.2));border-color:rgba(251,191,36,.6);box-shadow:0 0 8px rgba(245,158,11,.25)}
    /* Компактный вид: строка-заголовок живёт в верхней полосе AutoFAQ (над колонкой чата), раскрытая часть — над кнопками чата */
    #${BLOCK_ID}{padding:6px 12px 8px}
    #${BLOCK_ID}.sth-lift{z-index:auto}
    #${BLOCK_ID}.sth-lift .sth-head{position:fixed;top:var(--sth-top);left:var(--sth-left);width:var(--sth-w);height:40px;z-index:90;padding:0 4px}
    #${BLOCK_ID}.sth-lift.collapsed{padding:0;border-bottom:0}
    #${BLOCK_ID}.sth-lift .sth-body{margin-top:0}
    #${BLOCK_ID}:not(.tp) .sth-body{display:flex;flex-wrap:wrap;gap:6px;max-height:40vh;overflow:auto}
    #${BLOCK_ID}:not(.tp).collapsed .sth-body{display:none}
    #${BLOCK_ID}:not(.tp) .sth-card.wide{flex:1 1 100%;padding:6px 10px}
    #${BLOCK_ID}:not(.tp) .sth-card:not(.wide){flex:0 0 auto;padding:4px 10px;display:flex;align-items:center;gap:8px;border-radius:8px}
    #${BLOCK_ID}:not(.tp) .sth-card:not(.wide) .sth-lbl{margin:0;white-space:nowrap}
    #${BLOCK_ID}:not(.tp) .sth-card:not(.wide) .sth-sub{display:none}
    #${BLOCK_ID}.tp .sth-body{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
    #${BLOCK_ID}.tp .sth-body:empty{display:none}
    #${BLOCK_ID}.tp.collapsed .sth-body{display:none}
    #${BLOCK_ID}.tp .sth-card.wide{flex:1 1 100%}
    #${BLOCK_ID}.tp .sth-card:not(.wide){flex:0 0 auto;padding:5px 10px;display:flex;align-items:center;gap:8px;border-radius:8px}
    #${BLOCK_ID}.tp .sth-card:not(.wide) .sth-lbl{margin:0;white-space:nowrap}
    #${BLOCK_ID}.tp .sth-card:not(.wide) .sth-sub{display:none}
`,
``,
``,
`    #${BLOCK_ID}.ny .sth-head .sth-title::before{content:'❄';color:#bae6fd;text-shadow:0 0 6px rgba(186,230,253,.7)}
`
    ]);

    function ensureStyle(doc) {
        if (doc.getElementById(STYLE_ID)) return;
        const st = doc.createElement('style');
        st.id = STYLE_ID;
        st.textContent = CSS;
        doc.head.appendChild(st);
    }

    function growCard(d) {
        if (!d || d.age == null || !d.services || operatorKind() === 'tp') return '';
        const g = d.services.filter((x) => {
            const k = String(x.key || '').toLowerCase();
            const klp = /(^|_)klp(_|$)/.test(k), jun = /(^|_)junior(_|$)/.test(k);
            return (klp && d.age >= KLP_MAX_AGE) || ((klp || jun) && d.age >= ADULT_AGE);
        });
        if (!g.length) return '';
        return card('warn', 'info', 'Нужно взросление', `Возраст: ${d.age}`, g.map((x) => `#${esc(x.id)} ${esc(x.key)}`).join('<br>'));
    }

    // ── /Кроссейл ────────────────────────────────────────────────────────────

    async function loadAll(id, mode = 'full') {
        const light = mode === 'tp';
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
        if (light) {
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
            age,
            today, tasks,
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
                ${state.mode === 'tp' ? tpChips(state.data) : ''}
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
        // Компактно и только если уроки сегодня есть. Цвет: красный — урок идёт, жёлтый — впереди, серый — все прошли
        if (!d.today) return card('mute', 'info', 'Уроки сегодня', 'Нет данных'); // как в CRM, но компактно
        if (!d.today.length) return card('ok', 'info', 'Уроки сегодня', 'Нет');
        const S = lessonsLevel(d.today);
        const tip = d.today.map((l, i) => `${hhmm(l.at)}${{ live: ' (идёт сейчас)', soon: ' (скоро)', done: ' (прошёл)', later: '' }[S.ph[i]]} · ${lessonRowInfo(l)}`).join('\n');
        const all = d.today.slice(0, 5).map((l, i) => `<div class="sth-trow ph-${S.ph[i]}"><b>${esc(hhmm(l.at))}</b>${l.teacher || l.tid ? ' <em class="sth-cap">Преподаватель</em>' : ''}${l.teacher ? esc(l.teacher) : ''}${l.tid ? ` <span class="sth-tid" title="ID преподавателя">ID ${esc(l.tid)}</span>${keyBtn(l.tid, 'преподавателя')}${teacherLinks(l.tid)}` : ''}</div>`).join('');
        return `<div class="sth-card ${LESSON_LVL_CLASS[S.level]}" title="${esc(tip)}"><div class="sth-lbl">${ico('clock')}Уроки сегодня (МСК)</div><div class="sth-val">${lessonsHeadline(S, d.today.length)}</div>${all}</div>`;
    }

    function tasksCard(d) {
        if (!d.tasks) return card('mute', 'tag', 'Задачи ТП Исход / 2ЛТП', 'Нет данных');
        const mine = d.tasks.filter((t) => (TASK_GROUPS.test(t.operatorGroup?.name || '') || TASK_GROUP_TITLES.test(t.operatorGroup?.title || '')) && !TASK_DONE.test(t.status || ''));
        if (!mine.length) return card('ok', 'tag', 'Задачи ТП Исход / 2ЛТП', 'Нет');
        const waiting = mine.filter((t) => t.status === 'waiting').length;
        const rows = mine.map((t) => {
            const when = t.activeOn ? `${fmtDate(t.activeOn)} ${hhmm(t.activeOn)}` : '';
            const raw = String(t.extra?.comment || '').trim();
            const cm = raw.replace(/\s+/g, ' ');
            const long = cm.length > 140 || raw.includes('\n');
            return `<li class="sth-task ${groupKind(t)}" style="display:block"><div><span class="sth-grp ${groupKind(t)}">${groupKind(t) === 'out' ? ico('phoneOut') : groupKind(t) === 'l2' ? ico('layers2') : ''}${esc(t.operatorGroup?.title || t.operatorGroup?.name || '')}</span> <b>#${esc(t.id)}</b> · ${esc(t.type?.label || t.type?.name || '')}</div>
                <div class="sth-tmeta">${t.status === 'waiting' ? '<span class="sth-wait">не взята в работу</span>' : t.status === 'processing' ? 'В работе у' : esc(t.status || '')}${t.operator?.name ? (t.status === 'processing' ? ' ' : ' · ') + esc(t.operator.name) : ''}${when ? ' · на ' + esc(when) : ''}${t.extra?.requestSubtopicLabel ? ' · ' + esc(t.extra.requestSubtopicLabel) : ''}</div>
                ${cm ? `<div class="sth-cm-short" style="color:var(--mut)">${esc(cm.length > 140 ? cm.slice(0, 138) + '…' : cm)}</div>
                    <div class="sth-cm-full">${linkify(raw)}</div>
                    ${long ? '<button type="button" class="sth-cm-toggle" data-more="Показать полностью" data-less="Свернуть">Показать полностью</button>' : ''}` : ''}</li>`;
        });
        return card('wide ' + (waiting ? 'bad' : 'warn'), 'tag', 'Задачи ТП Исход / 2ЛТП', waiting ? `Не взято в работу: ${waiting} из ${mine.length}` : `Активных: ${mine.length}`, '', `<ul class="sth-list">${rows.join('')}</ul>`);
    }

    const tpTasks = (d) => (d?.tasks || []).filter((t) => (TASK_GROUPS.test(t.operatorGroup?.name || '') || TASK_GROUP_TITLES.test(t.operatorGroup?.title || '')) && !TASK_DONE.test(t.status || ''));
    // Плашки в заголовке (краткий режим ТП): видно главное, пока панель свёрнута
    function tpChips(d) {
        if (!d || !d.services) return '';
        const out = [];
        const km = d.services.filter((x) => x.km);
        if (km.length) out.push(`<span class="sth-hchip bad" title="Кризисное сопровождение">КМ · ${km.length}</span>`);
        if (d.services.some((x) => x.credit && !x.credit.unknown)) out.push(d.services.some(creditLate) ? '<span class="sth-hchip bad" title="Есть просроченный этап рассрочки">Рассрочка: просрочка</span>' : '<span class="sth-hchip warn" title="Есть активная рассрочка">Рассрочка</span>');
        if (d.today) out.push(d.today.length ? lessonsChip(d) : '<span class="sth-hchip ok" title="Уроки сегодня (МСК)">Уроки сегодня: 0</span>'); // как в CRM
        const mine = tpTasks(d), wait = mine.filter((t) => t.status === 'waiting').length;
        if (mine.length) out.push(`<span class="sth-hchip ${wait ? 'bad' : 'warn'}" title="Задачи ТП Исход / 2ЛТП${wait ? ': не взято в работу ' + wait : ''}">Задачи ТП: ${mine.length}</span>`);
        else if (d.tasks) out.push('<span class="sth-hchip ok" title="Задачи ТП Исход / 2ЛТП">Задач ТП нет</span>'); // как в CRM
        return out.length ? `<span class="sth-hchips">${out.join('')}</span>` : '';
    }

    function renderBody() {
        if (state.loading || state.pending) return `<div class="sth-load" style="grid-column:1/-1"><i class="sth-spin"></i>Загружаю данные ученика…</div>`;
        if (state.error) return `<div class="sth-err">Не удалось загрузить: ${esc(state.error)}</div>`;
        const d = state.data;
        if (!d) return '';
        const sv = d.services;
        if (!sv.length) {
            return (state.mode === 'tp' ? '' : card('mute', 'info', 'Услуги', 'Рабочих услуг нет', `всего: ${d.totalCount}, закрытых (lost / некорректных): ${d.closedCount}`))
                + (state.mode === 'tp' ? lessonsCard(d) + tasksCard(d) : '');
        }
        const unk = (x) => x && x.unknown;
        const foot = `всего услуг: ${d.totalCount}${d.closedCount ? `, закрытых: ${d.closedCount}` : ''}${d.skipped ? `, не показано: ${d.skipped}` : ''}${d.foreignCount ? `, чужих (оплачивает): ${d.foreignCount}` : ''}`;

        // 1. Кризисное сопровождение (сводка; по каждой услуге — в таблице)
        const km = sv.filter((x) => x.km);
        const kmCard = km.length
            ? card('bad km', 'shield', 'Кризисное сопровождение', `Да — на КМ: ${km.length} из ${sv.length}`, km.map((x) => `#${esc(x.id)}: ${esc(x.kmReason)}`).join('<br>'))
            : card('ok', 'shield', 'Кризисное сопровождение', 'Нет', `по ${sv.length} рабочим услугам`);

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
                pr.some((x) => x.promo.bf) ? 'Активен: Чёрная пятница' : 'Активен',
                esc(first.name.length > 60 ? first.name.slice(0, 58) + '…' : first.name));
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
        if (operatorKind() !== 'tp') shown.sort((x, y) => (Date.parse(y.lessons?.last) || 0) - (Date.parse(x.lessons?.last) || 0));
        const hiddenN = sv.length - shown.length;
        const evAll = buildTemplates(d);
        state.tplEv = evAll;
        const evBr = d.brand === 'Skysmart' ? 'skysmart' : 'skyeng';
        const showLast = operatorKind() !== 'tp'; // колонка «Последний урок» — для всех отделов, кроме ТП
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

        return [growCard(d), kmCard, vacCard, crCard, prCard, tCard, kmBanner(d), table].join('');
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
            const nav = doc.defaultView?.navigator;
            if (nav?.clipboard?.writeText) nav.clipboard.writeText(text).catch(fallback); else fallback();
        } catch { fallback(); }
    }

    function renderBlock(doc) {
        let block = doc.getElementById(BLOCK_ID);
        const header = doc.querySelector(HEADER_SEL);
        if (!header) return;
        if (!block) {
            block = doc.createElement('div');
            block.id = BLOCK_ID;
            // Блок пересоздан (React унёс шапку/сменился документ): снимаем прежний
            // keydown-листенер, иначе они копились на документе при каждом пересоздании
            if (escListener) {
                try { escListener.doc.removeEventListener('keydown', escListener.fn); } catch { /* ignore */ }
            }
            const fn = (e) => {
                if (e.key === 'Escape' && state.tplFloat) { state.tplFloat = false; if (block.isConnected) renderBlock(doc); }
            };
            escListener = { doc, fn };
            doc.addEventListener('keydown', fn);
            block.addEventListener('toggle', (e) => {
                const k = e.target?.dataset?.k;
                if (k) state[k] = e.target.open;
            }, true);
            block.addEventListener('click', (e) => {
                if (e.target.closest('.sth-dbg')) {
                    e.stopPropagation();
                    const next = dbgMode() === 'tp' ? 'full' : dbgMode() === 'full' ? '' : 'tp';
                    try { next ? localStorage.setItem(DBG_KEY, next) : localStorage.removeItem(DBG_KEY); } catch { /* ignore */ }
                    tick();
                    return;
                }
                const cmt = e.target.closest('.sth-cm-toggle');
                if (cmt) {
                    const li = cmt.closest('li'); li.classList.toggle('open');
                    cmt.textContent = li.classList.contains('open') ? cmt.dataset.less : cmt.dataset.more;
                    return;
                }
                if (e.target.closest('a')) return; // клик по ссылке (CRM, услуга, «Подробнее») ничего не сворачивает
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
                    block.classList.toggle('collapsed', state.collapsed);
                }
            });
        }
        if (block.nextElementSibling !== header || !block.isConnected) {
            // Не чаще раза в 1.5 с: если React постоянно перестраивает шапку, не устраиваем «перетягивание» узла
            const now = Date.now();
            if (block.isConnected && now - (block._movedAt || 0) < 1500) return;
            block._movedAt = now;
            try { header.insertAdjacentElement('beforebegin', block); } catch { return; }
        }
        // ТП: по умолчанию свёрнуто, раскрывается само, только если есть активная задача ТП Исход / 2ЛТП (пока пользователь не переключил вручную)
        if (state.mode === 'tp' && !state.userToggled) state.collapsed = !(tpTasks(state.data).length || liveNow(state.data)); // и когда идёт урок
        block.classList.toggle('collapsed', state.collapsed);
        block.classList.toggle('tp', state.mode === 'tp');
        block.classList.toggle('light', themeLight());
        block.classList.toggle('ny', nyOn());

        const role = roleLabel(state.role);
        const roleIco = role.kind === 'parent' ? 'users' : 'student';
        const html = `
            <div class="sth-head">
                <span class="sth-title">${ico('info')}Вспомогательная информация по У</span>
                <span class="sth-id" title="ID ученика">${esc(state.id || '—')}</span>
                ${keyBtn(state.id, 'ученика')}
                ${state.role ? `<span class="sth-role ${role.kind}">${ico(roleIco)}${esc(role.text)}</span>` : ''}
                ${state.data?.services?.some((x) => x.corp) ? `<span class="sth-role corp" title="Есть корпоративная услуга: general.corporate или paymentAgreement.companyContract">${ico('tag')}Корпоративный</span>` : ''}
                ${state.mode === 'tp' ? tpChips(state.data) : ''}
                ${crossChip(state.data)}
                <a class="sth-crm" href="https://crm2.skyeng.ru/persons/${encodeURIComponent(state.id || '')}" target="_blank" rel="noopener" title="Открыть ученика в CRM">CRM ↗</a>
                <span class="sth-spacer"></span>
                ${state.mode !== 'tp' && state.data && state.data.services?.length ? `<button class="sth-btn sth-tplbtn" type="button" title="Шаблоны поверх интерфейса">${ico('tag')}Шаблоны</button>` : ''}
                <button class="sth-btn sth-refresh" type="button" title="Обновить данные">${ico('refresh')}</button>
                <span class="sth-btn sth-chev-wrap" style="border:0;background:none">${ico('chevron', 'sth-chev')}</span>
            </div>
            <div class="sth-body">${renderBody()}</div>
            ${state.tplFloat && state.data?.services ? renderOverlay(state.data) : ''}`;
        // Не трогаем DOM, если ничего не изменилось (иначе мигание и сброс раскрытого спойлера)
        if (block._html !== html) {
            block._html = html; block.innerHTML = html;
            // Пояснения карточек скрыты в компактном виде — показываем их во всплывающей подсказке
            block.querySelectorAll('.sth-card:not(.wide)').forEach((c) => {
                const sub = c.querySelector('.sth-sub');
                if (sub && !c.title) c.title = sub.textContent.trim();
            });
        }
        liftHead(doc, block);
    }

    // Строку-заголовок ставим в верхнюю полосу AutoFAQ, ровно над колонкой чата.
    // Нет полосы — блок остаётся обычным (заголовок внутри блока).
    function liftHead(doc, block) {
        const bar = doc.querySelector('header[class*="Layout_Header"]');
        const col = block?.parentElement;
        if (!bar || !col || !block.isConnected) { block?.classList.remove('sth-lift'); return; }
        const hr = bar.getBoundingClientRect(), cr = col.getBoundingClientRect();
        const um = bar.querySelector('[class*="user-menu"]');
        const right = Math.min(cr.right, um ? um.getBoundingClientRect().left - 12 : cr.right);
        if (hr.height < 40 || right - cr.left < 320) { block.classList.remove('sth-lift'); return; }
        block.style.setProperty('--sth-top', Math.round(hr.top + (hr.height - 40) / 2) + 'px');
        block.style.setProperty('--sth-left', Math.round(cr.left) + 'px');
        block.style.setProperty('--sth-w', Math.round(right - cr.left) + 'px');
        block.classList.add('sth-lift');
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
            entry.errorAt = Date.now(); // автоповтор (tickInner) — не раньше чем через ERROR_RETRY_MS
        } finally {
            if (token === entry.reqToken) {
                entry.loading = false;
                // Результат всегда сохраняется в записи своего чата; перерисовываем, только если чат ещё открыт
                const d = getFrameDoc();
                if (d && state === entry) renderBlock(d);
            }
        }
    }

    function tick() {
        try { tickInner(); } catch (e) { console.warn('[AFStudentHelper]', e); }
    }

    // Отдел оператора: 'tp' | 'tc' (Teachers Care) | 'other' (КЦ, Prem, Sales…) | null (ещё не определён)
    const T0 = Date.now();
    const kindOf = (str) => /^Teachers\s*Care/i.test(str) ? 'tc' : /^ТП/i.test(str) ? 'tp' : 'other';
    function operatorKind() {
        let sec = '';
        try { sec = typeof getOpSection === 'function' ? getOpSection() : ''; } catch { /* ignore */ }
        if (sec) return kindOf(sec);
        const nm = document.querySelector(window.CHMAF_SELECTORS?.operatorName || '.user_menu-dropdown-user_name')?.textContent?.trim() || '';
        if (nm) return kindOf(nm);
        return null;
    }
    // Режим панели по отделам (Settings): 'tp' — краткая, 'full' — полная, 'off' — не показывать. Teachers Care — всегда off.
    const DBG_KEY = 'afStudentHelperDebugMode'; // '' (авто) | 'tp' | 'full' — ручное переключение для отладки
    const dbgMode = () => ''; // отладочное переключение убрано
    const pickMode = (key, def) => { try { const v = localStorage.getItem(key); return v === 'tp' || v === 'full' || v === 'off' ? v : def; } catch { return def; } };
    function deptMode(kind) {
        if (kind === 'tc') return 'off';
        if (kind === 'tp') {
            let legacy = null; try { legacy = localStorage.getItem('afStudentHelperTP') === '1' ? 'full' : null; } catch { /* ignore */ }
            return pickMode('afSthModeTP', legacy || 'tp');
        }
        return pickMode('afSthModeOther', 'full');
    }
    // Общая настройка для модуля на странице CRM (другой origin → через chrome.storage)
    let lastShared = '';
    // Тема панели (Настройки → «Отдел»): 'dark' (по умолчанию) | 'light'
    // Новогоднее оформление панели (настройка «Новый год → Панель по ученику», см. NewYear.js)
    function nyOn() { try { return !!window.chmafNY?.active('panel'); } catch { return false; } }
    window.addEventListener('chmaf:ny-applied', () => { try { getFrameDoc()?.getElementById(BLOCK_ID)?.classList.toggle('ny', nyOn()); } catch { /* ignore */ } });
    function themeLight() { try { return localStorage.getItem('afSthTheme') === 'light'; } catch { return false; } }
    function syncShared(kind, mode) {
        try {
            if (!kind || typeof chrome === 'undefined' || !chrome.storage?.local) return;
            const m = dbgMode() || deptMode(kind);
            const th = themeLight() ? 'light' : 'dark';
            const v = JSON.stringify({ kind, mode: m, theme: th });
            if (v === lastShared) return;
            lastShared = v;
            chrome.storage.local.set({ afSthShared: { kind, mode: m, theme: th } });
        } catch { /* ignore */ }
    }
    function viewMode() {
        const kind = operatorKind();
        if (kind) syncShared(kind);
        const dbg = dbgMode();
        if (dbg) return dbg;
        if (kind) return deptMode(kind);
        return Date.now() - T0 > 15000 ? 'full' : null; // подождём, чтобы ТП не увидел полную панель на старте
    }

    function tickInner() {
        const doc = getFrameDoc();
        if (!doc || !doc.body) return;
        const header = doc.querySelector(HEADER_SEL);
        const block = doc.getElementById(BLOCK_ID);

        // Не на экране диалога — блок убираем
        if (!header) { block?.remove(); return; }
        const mode = viewMode();
        if (!mode || mode === 'off') { block?.remove(); return; }
        curMode = mode;
        ensureStyle(doc);

        // Панель нужна только для ученика/родителя. Нет текста userType или teacher — панели нет вовсе.
        const role = (readVariable(doc, 'userType') || '').trim().toLowerCase();
        if (role !== 'student' && role !== 'parent') { block?.remove(); return; }

        const ids = readStudentIds(doc);
        const id = ids[0] || null;
        if (!id) { block?.remove(); return; }

        // Переключение чата: берём запись этого чата (из кеша или новую)
        const key = chatKey();
        if (key !== currentKey) {
            staleId = state.id;
            currentKey = key;
            state = getEntry(key);
            stab = { sig: '', n: 0 };
            if (!state.id) state.pending = true;
            // Ошибка в кеше чата: автоповтор только после паузы ERROR_RETRY_MS,
            // иначе refresh() уходил каждый тик (шторм запросов). Пока пауза не
            // прошла — ниже просто показываем кешированные данные/ошибку.
            else if (state.error && !state.loading && Date.now() - (state.errorAt || 0) >= ERROR_RETRY_MS) { refresh(); return; }
            renderBlock(doc); // сразу показываем данные нового чата (кеш или «загрузка»), а не старого
        }

        // Режим сменился (например, ТП включил полную панель) — данные другого состава, грузим заново
        if (state.id && state.mode && state.mode !== curMode && !state.loading) { state.id = null; state.data = null; state.error = null; state.reqToken++; state.pending = true; }

        // DOM после смены чата может ещё показывать предыдущего ученика — верим ему после нескольких одинаковых тиков
        const sig = id + '|' + role;
        if (stab.sig === sig) stab.n++; else stab = { sig, n: 1 };
        // Если DOM показывает того же ученика, что и в прошлом чате, ждём дольше: возможно, это ещё старая разметка
        const need = (!state.id && id === staleId) ? STABLE_TICKS * 3 : STABLE_TICKS;
        const stable = stab.n >= need;

        if (!state.id || state.id !== id) {
            if (!stable) { if (!block) renderBlock(doc); return; }
            // Новый чат или в чате сменился ученик: сбрасываем запись и грузим
            if (state.id && ids.length > 1 && ids[0] !== ids[1]) console.warn('[AFStudentHelper] ID в двух местах не совпадает:', ids);
            state.id = id; state.role = role; state.data = null; state.error = null; state.reqToken++;
            staleId = null;
            refresh();
            return;
        }
        if (role !== state.role) { state.role = role; renderBlock(doc); return; }
        // React мог пересоздать шапку и унести блок — возвращаем на место (из кеша, без запросов)
        if (!block || block.nextElementSibling !== header) renderBlock(doc);
        else liftHead(doc, block); // колонку могли растянуть сплиттером — подгоняем заголовок
    }

    // Тестовый хук (используется только если страница задала window.AFStudentHelperTest)
    if (window.AFStudentHelperTest) window.AFStudentHelperTest.api = { loadAll, renderBody, get state() { return state; }, cache, tick };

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

    // Режим для страницы CRM синхронизируем независимо от экрана диалога (иначе смена настройки в Settings доходит до CRM только после открытия чата)
    setInterval(() => { try { const k = operatorKind(); if (k) syncShared(k); const b = getFrameDoc()?.getElementById(BLOCK_ID); if (b) b.classList.toggle('light', themeLight()); } catch { /* ignore */ } }, 1500);
    tick();
})();
