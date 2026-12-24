// ============================================================================
// CRMStudentHelper.js — полоса «Вспомогательная информация по У» на странице пользователя в CRM
// ----------------------------------------------------------------------------
// Где живёт: crm2.skyeng.ru/persons/{id}…  Вставляется сразу под верхним синим меню (crm-header).
// Показывается только для ученика и родителя (роль берётся из заголовка h1 страницы).
// Данные и правила — те же, что в AFStudentHelper.js (KC.html): КМ, отпуск, рассрочка, промокод,
// баланс и преподаватель по каждой рабочей услуге, уроки сегодня, задачи ТП Исход / 2ЛТП,
// шаблоны для ученика (чат и почта) с копированием в буфер обмена.
// Запросы идут через bg.js (crmRequest). Отдел (ТП / другие) — crmGetDepartment, спрашивается при первом запуске.
// Свёрнутая полоса показывает ключевые плашки (КМ, рассрочка, задачи, уроки сегодня).
// ============================================================================
(() => {
    'use strict';
    if (window.__CRM_STUDENT_HELPER__) return;
    window.__CRM_STUDENT_HELPER__ = true;

    const BLOCK_ID = 'crmh-sth-block'; // у каждого расширения свой id, чтобы не трогать чужую полосу
    const HEADER_SEL = 'crm-header';
    const COLLAPSE_KEY = 'crmStudentHelperExpanded'; // '1' — полоса развёрнута (по умолчанию свёрнута)
    const TICK_MS = 700;
    const STABLE_TICKS = 2;   // сколько тиков подряд роль на странице должна быть одной и той же
    const MAX_CACHE = 40;     // сколько пользователей держим в памяти
    const CACHE_TTL_MS = 3 * 60 * 1000; // старше — обновляем в фоне
    const MAX_PARALLEL = 6;   // одновременных запросов к API
    const MAX_SERVICES = 8; // защита от лавины запросов у учеников с десятками услуг


    // ── Защита от конфликта с соседним расширением ──────────────────────────
    // На странице CRM одновременно могут работать CHMAF и CRMHelper, и оба рисуют такую полосу. Окружение у расширений изолированное,
    // а DOM общий, поэтому договариваемся через атрибуты <html>: кто первым занял — тот рисует, второй молчит (не рисует и не делает запросов).
    // Владелец продлевает бронь каждый такт; если его расширение выключили, бронь протухает через 4 с и полосу берёт второе.
    const OWNER = 'crmhelper';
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

    const BACKEND = 'https://backend.skyeng.ru/api';
    const SOURCES = {
        services: (id) => `${BACKEND}/persons/${id}/education-services/`,
        general: (id, sid) => `${BACKEND}/students/${id}/education-services/${sid}/general/`,
        promocode: (sid) => `${BACKEND}/v2/students/education-services/${sid}/promocode/active/`,
        person: (id) => `${BACKEND}/persons/${id}?crm2=true&debugParam=profile-page`,
        autoPlan: (sid) => `https://teachers-schedule.skyeng.ru/api/education-services/${sid}/auto-schedule/is-available/`,
        tasks: (id) => `https://customer-support.skyeng.ru/task/user/${id}`,
        history: (id) => `${BACKEND}/students/${id}/timetable/lessons-history/?page=0`,
        future: (id) => `${BACKEND}/students/${id}/timetable/future-lessons/`,
        credit: (sid) => `${BACKEND}/v2/students/education-services/${sid}/credit/active/`,
        vacation: (sid) => `https://student-vacation.skyeng.ru/api/v1/education-services/${sid}/student-vacations/current-or-future`
    };

    // Бренд по serviceTypeKey (KC.html): есть adult → Skyeng; иначе kids/junior/klp/… → Skysmart; иначе Skyeng
    const KIDS_MARKERS = ['kids', 'junior', 'klp', 'preschool', 'homeschool', 'skysmart', 'chess_kids', 'mini_course_kids', 'f2g_kids', 'computer_courses'];
    // КМ снято: «снят с КМ», «не на КМ», «КМ завершён», «КМ снято». «Не снят с КМ» и «КМ не завершён» сюда не попадают.
    const KM_OFF_RE = /(?<!(?:^|[^а-яё])не[ \t]+)(?<![а-яё])(?:снят[аоы]?|снял[аи]?)[ \t]+с[ \t]+(?:км|кризис[а-яё]*(?:[ \t]+сопровожд[а-яё]*)?)(?![а-яё])|(?<![а-яё])не[ \t]+на[ \t]+(?:км|кризис[а-яё]*(?:[ \t]+сопровожд[а-яё]*)?)(?![а-яё])|(?<![а-яё])(?:км|кризис[а-яё]*(?:[ \t]+сопровожд[а-яё]*)?)(?:[ \t]*[-–—:]?[ \t]*заверш[её]н[аоы]?|[ \t]+снято?)(?![а-яё])/gi;
    const KM_NOTE_RE = /(?<![а-яёa-z])км(?![а-яёa-z])|кризис|работе км/i;

    // ── Кеш по пользователю ─────────────────────────────────────────────────
    // Ключ — ID из адреса /persons/{id}. Переход между страницами одного пользователя запросов не повторяет.
    const cache = new Map();
    const readExpanded = () => { try { return localStorage.getItem(COLLAPSE_KEY) === '1'; } catch { return false; } };
    const newEntry = () => ({ id: null, role: null, data: null, loading: false, pending: false, error: null, collapsed: !readExpanded(), reqToken: 0, tplFloat: false, tplOpened: new Map(), openTasks: new Set(), tblOpen: null, mode: 'full', loadedAt: 0 });
    let state = newEntry();
    let curMode = 'crm'; // для loadAll: полная загрузка + задачи + уроки сегодня
    // Режим по отделу оператора. Отдел задаётся в расширении (crmGetDepartment из content.js:
    // спрашивается при первом запуске, меняется в «Настройках»): 'tp' — компактный вид для ТП,
    // 'other' — полный вид для других отделов. Выключатель в «Настройках» (crmsth_enabled = '0') — 'off'.
    // Пока отдел не выбран, полоса не показывается.
    const ENABLED_KEY = 'crmsth_enabled';
    let shared = null;
    function syncShared() {
        let enabled = true;
        try { enabled = localStorage.getItem(ENABLED_KEY) !== '0'; } catch { /* по умолчанию включено */ }
        if (!enabled) { shared = { mode: 'off' }; return; }
        const dept = typeof crmGetDepartment === 'function' ? crmGetDepartment() : null;
        let theme = 'dark'; try { theme = localStorage.getItem('crmsth_theme') === 'light' ? 'light' : 'dark'; } catch { /* тёмная */ }
        shared = dept === 'tp' ? { mode: 'tp', kind: 'tp', theme } : dept ? { mode: 'full', kind: 'other', theme } : null;
    }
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

    // ── Утилиты ──────────────────────────────────────────────────────────────
    const esc = crmEsc;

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
    const ROLE_RETRY_MS = 30000;
    const apiRole = new Map(), apiRoleReq = new Map(); // id → не запрашивать раньше этого времени
    function roleFor(id) {
        const r = readRole();
        if (r) return r;
        if (apiRole.has(id)) return apiRole.get(id);
        if (Date.now() >= (apiRoleReq.get(id) || 0)) {
            apiRoleReq.set(id, Infinity); // ждём ответ
            getJson(SOURCES.person(id)).then((j) => { apiRole.set(id, String(j?.data?.type || 'unknown').toLowerCase()); }).catch(() => apiRoleReq.set(id, Date.now() + ROLE_RETRY_MS));
        }
        return '';
    }

    function roleLabel(userType) {
        const t = String(userType || '').toLowerCase();
        if (t === 'student') return { text: 'Ученик', kind: 'student' };
        if (t === 'parent') return { text: 'Родитель', kind: 'parent' };
        return { text: userType || 'Тип не определён', kind: 'unknown' };
    }

    // Запрос через bg.js (crmRequest из content.js): со страницы CRM внутренние API режет CORS,
    // а service worker ходит с правами расширения (host_permissions *.skyeng.ru).
    const LOGIN_ERROR = 'Войдите в CRM заново';
    async function apiGet(url) {
        const opts = { method: 'GET', credentials: 'include', headers: { accept: 'application/json, text/plain, */*' } };
        await takeSlot();
        try {
            const res = await crmRequestFull(url, opts);
            if (/^\s*</.test(res.text)) throw new Error(crmIsLoginPage(res) ? LOGIN_ERROR : 'сервер вернул страницу вместо данных');
            return res.text;
        } catch (e) {
            if (e?.status === 401) throw new Error(LOGIN_ERROR);
            if (/Пустой ответ/.test(String(e?.message))) return ''; // пустое тело = «нет данных»
            throw e;
        } finally {
            freeSlot();
        }
    }

    // Не больше MAX_PARALLEL запросов одновременно: у ученика с 8 услугами их набирается несколько десятков
    let activeRequests = 0;
    const waiting = [];
    function takeSlot() {
        if (activeRequests < MAX_PARALLEL) { activeRequests++; return Promise.resolve(); }
        return new Promise((resolve) => waiting.push(resolve));
    }
    function freeSlot() {
        const next = waiting.shift();
        if (next) next(); // место сразу переходит следующему
        else activeRequests--;
    }

    // ── Иконки (stroke = currentColor, цвет через --ic) ─────────────────────
    const P = {
        crossUp: '<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
        info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8v.5"/>',
        shield: '<path d="M12 3l8 3v6c0 4.5-3.2 8-8 9-4.8-1-8-4.5-8-9V6l8-3z"/><path d="M12 8v4M12 15v.5"/>',
        coin: '<circle cx="12" cy="12" r="9"/><path d="M14.8 9.2c-.5-.8-1.5-1.2-2.8-1.2-1.7 0-2.8.8-2.8 2 0 3 5.6 1.4 5.6 4.2 0 1.2-1.1 2-2.8 2-1.3 0-2.4-.5-3-1.4M12 6v2M12 16v2"/>',
        plane: '<path d="M7 22h10" stroke="#fbbf24" stroke-width="2"/><path d="M12.6 22c-.3-4.2 0-8 1.2-12.2" stroke="#b45309" stroke-width="2.2" fill="none"/><path d="M13.6 9.6c-2.6-3.7-7.2-3.7-9.8-1 3.1-.9 6.4.1 9.8 1z" fill="#22c55e" stroke="#15803d" stroke-width="1"/><path d="M13.6 9.6c2.6-3.7 7.2-3.7 9.8-1-3.1-.9-6.4.1-9.8 1z" fill="#22c55e" stroke="#15803d" stroke-width="1"/><path d="M13.6 9.6c-1.7-2.6-1.7-5.3 0-8 1.7 2.7 1.7 5.4 0 8z" fill="#4ade80" stroke="#15803d" stroke-width="1"/><path d="M13.6 9.6c3.1.5 5.6 2.5 6.6 5.6-2.1-2.3-4.6-3.3-6.6-3.6z" fill="#16a34a" stroke="#15803d" stroke-width="1"/><path d="M13.6 9.6c-3.1.5-5.6 2.5-6.6 5.6 2.1-2.3 4.6-3.3 6.6-3.6z" fill="#16a34a" stroke="#15803d" stroke-width="1"/><circle cx="12.3" cy="11.2" r="1.1" fill="#92400e" stroke="none"/><circle cx="14.7" cy="11.4" r="1.1" fill="#92400e" stroke="none"/>',
        teacher: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0116 0"/>',
        coins: '<ellipse cx="9" cy="7" rx="6" ry="3"/><path d="M3 7v5c0 1.7 2.7 3 6 3s6-1.3 6-3V7M15 11c3.3 0 6 1.3 6 3v3c0 1.7-2.7 3-6 3-1.2 0-2.3-.2-3.2-.5"/>',
        tag: '<path d="M3 12V4h8l10 10-8 8L3 12z"/><circle cx="8" cy="8" r="1.4"/>',
        refresh: '<path d="M20 11a8 8 0 00-14.9-3M4 4v4h4M4 13a8 8 0 0014.9 3M20 20v-4h-4"/>',
        chevron: '<path d="M6 9l6 6 6-6"/>',
        check: '<path d="M5 12.5l4.5 4.5L19 7.5" stroke="#4ade80" stroke-width="3"/>',
        help: '<circle cx="12" cy="12" r="9"/><path d="M9.6 9.6a2.5 2.5 0 015 .6c0 1.7-2.6 2-2.6 3.6M12 17v.2"/>',
        copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 012-2h9"/>',
        spark: '<path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8L12 3z"/><path d="M19 15v4M17 17h4"/>',
        wallet: '<path d="M3 7a2 2 0 012-2h13v4"/><path d="M3 7v11a2 2 0 002 2h15a1 1 0 001-1v-9a1 1 0 00-1-1H5a2 2 0 01-2-2z"/><circle cx="16.5" cy="14.5" r="1.2"/>',
        key: '<circle cx="7.5" cy="15.5" r="5.5"/><path d="m21 2-9.6 9.6"/><path d="m15.5 7.5 3 3L22 7l-3-3"/>',
        crmUser: '<circle cx="12" cy="8" r="4.5"/><path d="M20 21a8 8 0 0 0-16 0"/>',
        trmCap: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10.5" r="2.2"/><path d="M5.8 16.5c.5-1.8 1.8-2.6 3.2-2.6s2.7.8 3.2 2.6"/><path d="M14.5 9h3.5"/><path d="M14.5 12.5h3.5"/><path d="M14.5 16h2"/>',
        clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
        doc: '<path d="M7 3h7l5 5v13H7a1 1 0 01-1-1V4a1 1 0 011-1z"/><path d="M14 3v5h5M9.5 13h6M9.5 17h6"/>',
        ext: '<path d="M14 4h6v6"/><path d="M20 4l-9 9"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
        phoneOut: '<path d="M22 16.9v3a2 2 0 01-2.2 2 19.8 19.8 0 01-8.6-3.1 19.5 19.5 0 01-6-6A19.8 19.8 0 012.1 4.2 2 2 0 014.1 2h3a2 2 0 012 1.7c.1 1 .4 1.9.7 2.8a2 2 0 01-.5 2.1L8.1 9.9a16 16 0 006 6l1.3-1.3a2 2 0 012.1-.4c.9.3 1.8.6 2.8.7a2 2 0 011.7 2zM15 3h6v6M21 3l-7 7"/>',
        layers2: '<path d="M12 2l9 5-9 5-9-5 9-5zM3 12l9 5 9-5M3 17l9 5 9-5"/>',
        student: '<path d="M2 9l10-5 10 5-10 5L2 9zM6 11.5V16c0 1.5 3 3 6 3s6-1.5 6-3v-4.5M22 9v6"/>',
        users: '<circle cx="9" cy="8" r="3.5"/><path d="M2 20a7 7 0 0114 0M16 4.5a3.5 3.5 0 010 7M18 20a7 7 0 00-3-5.7"/>'
    };
    const ico = (n, cls = '') => `<svg class="sth-i ${cls}" viewBox="0 0 24 24" aria-hidden="true">${P[n]}</svg>`;

    // ── Загрузка и разбор данных ────────────────────────────────────────────
    const toNum = (v) => (v === null || v === undefined || v === '' || isNaN(Number(v)) ? null : Number(v));
    const personName = (p) => {
        const g = p?.general || p || {};
        return [g.name, g.surname].filter(Boolean).join(' ').trim();
    };
    const isEmpty = (v) => v === null || v === undefined || v === '' || (Array.isArray(v) && !v.length);

    // Услуги без преподавателя по определению (life_adult, self_study и т.п.)
    const NO_TEACHER_RE = /life_adult|self_study|(^|_)self($|_)|(^|_)talks(_|$)/i;

    // GET → JSON. 404 даёт null («нет данных / нет сущности»), прочие ошибки пробрасываются
    async function getJson(url) {
        try {
            const text = await apiGet(url);
            return text ? JSON.parse(text) : null;
        } catch (e) {
            if (/HTTP 404/.test(String(e?.message))) return null;
            throw e;
        }
    }
    const settled = (r, fallback = null) => (r.status === 'fulfilled' ? { ok: true, v: r.value } : { ok: false, v: fallback, err: r.reason });

    function brandOf(keys) {
        const joined = keys.map((k) => String(k || '').toLowerCase());
        if (joined.some((k) => k.includes('adult'))) return 'Skyeng';
        if (joined.some((k) => KIDS_MARKERS.some((m) => k.includes(m)))) return 'Skysmart';
        return 'Skyeng';
    }
    function categoryOf(key) {
        const k = String(key || '').toLowerCase();
        for (const c of ['adult', 'junior', 'klp', 'kids']) if (k.includes(c)) return c;
        return '';
    }

    function vacationInfo(raw, stage) {
        const d = raw?.data ?? raw;
        const hasObj = d && typeof d === 'object';
        const now = Date.now();
        const st = hasObj ? String(d.state || '').toLowerCase() : '';
        const s = hasObj ? Date.parse(d.startsAt) : NaN;
        const e = hasObj ? Date.parse(d.endsAt) : NaN;
        const inRange = !isNaN(s) && !isNaN(e) && now >= s && now <= e;
        const active = st === 'started' || st === 'active' || (st === 'scheduled' && inRange) || stage === 'vacation';
        const future = !active && hasObj && st === 'scheduled' && !isNaN(s) && s > now;
        return {
            active, future,
            title: hasObj && d.type === 'school_break' ? 'Каникулы' : 'Отпуск',
            from: hasObj ? d.startsAt : null,
            to: hasObj ? d.endsAt : null
        };
    }

    /** КМ: флаг из CRM, а без него — отметка в заметке оператора (кроме «снят с КМ» и подобных). */
    function kmOf(src) {
        const kmReason = src.isOnCrisisSupport === true ? 'флаг «Кризисное сопровождение»'
            : KM_NOTE_RE.test(String(src.operatorNote || '').replace(KM_OFF_RE, ' ')) ? 'отметка в заметке оператора' : '';
        return { km: !!kmReason, kmReason };
    }
    /** Услуги сверх MAX_SERVICES в таблицу не попадают, но КМ проверяем и по ним. */
    async function loadKmOnly(studentId, base) {
        const known = kmOf(base);
        if (known.km) return { id: base.id, readOk: true, ...known };
        try {
            const v = await getJson(SOURCES.general(studentId, base.id));
            return { id: base.id, readOk: true, ...kmOf({ ...base, ...(v?.data ?? v ?? {}) }) };
        } catch { return { id: base.id, readOk: false, ...known }; }
    }
    // Сводка КМ по всем открытым услугам. unknown — подробности не загрузились, и признака КМ не видно
    const kmAll = (d) => [...(d?.services || []), ...(d?.kmRest || [])];
    const kmList = (d) => kmAll(d).filter((x) => x.km);
    const kmUnknown = (d) => kmAll(d).filter((x) => !x.km && x.readOk === false);

    async function loadService(studentId, base, light = false, details = true) {
        const sid = base.id;
        // Краткий режим (ТП): промокод и отпуск не нужны — не запрашиваем.
        // Свёрнутая полоса: промокод и автоподбор видны только в таблице — догрузим при раскрытии.
        const skip = Promise.resolve(null);
        const unknown = light ? skip : Promise.reject(new Error('не запрашивали'));
        unknown.catch(() => { /* результат разбирает allSettled ниже */ });
        const [gen, promo, credit, vac, ap] = (await Promise.allSettled([
            getJson(SOURCES.general(studentId, sid)),
            light || !details ? unknown : getJson(SOURCES.promocode(sid)),
            getJson(SOURCES.credit(sid)),
            light ? skip : getJson(SOURCES.vacation(sid)),
            light || !details ? unknown : getJson(SOURCES.autoPlan(sid))
        ])).map((r) => settled(r));

        const g = gen.ok ? (gen.v?.data ?? gen.v ?? {}) : {};
        const src = { ...base, ...g }; // general полнее списка (operatorNote, isTeacherReplacementInProgress …)
        const note = String(src.operatorNote || '');
        const { km, kmReason } = kmOf(src);
        // Корпоративная услуга: general.corporate не пустой ИЛИ paymentAgreement.companyContract не пустой
        // и/или договор компании в paymentAgreement (в «обычной» услуге оба поля пустые)
        const corp = !isEmpty(src.corporate) || !isEmpty(src.paymentAgreement?.companyContract) || !isEmpty(base.paymentAgreement?.companyContract);
        // Контракт для «Кроссейла»: тип в corporate.contract.paymentType (prepay / postpay / special_offer / partial_pay / corporate_special_offer)
        const cContract = src.corporate?.contract || src.paymentAgreement?.companyContract || null;
        const contractType = String(cContract?.paymentType || cContract?.type || '').toLowerCase();
        const cCompany = src.corporate || src.paymentAgreement?.company || {};
        // название контракта и компании + id компании и контракта (Rocket Cat = договор 3817 компании 5558)
        const contractTitle = `${cContract?.title || ''} ${cCompany.companyName || cCompany.name || ''} cid${cCompany.companyId || cCompany.id || ''} ctr${cContract?.id || ''}`;
        const contour = CS_CONTOUR_RE.test(note);
        const hasTeacher = !isEmpty(src.teacher) || !isEmpty(src.temporaryTeacher)
            || (Array.isArray(src.teachers) && src.teachers.some((t) => t && (t.id || t.teacherId)));

        const pd = promo.ok ? (promo.v?.data ?? null) : null;
        const promoName = pd?.promocode ? String(pd.promocode) : '';
        const promoExpired = pd?.expiredAt ? Date.parse(pd.expiredAt) < Date.now() : false;
        // data — массив рассрочек [{uuid, createdAt, stages:[{index, status, paymentDate, position}]}] (на случай одиночного объекта — обернём)
        const creditRaw = credit.ok ? (credit.v?.data ?? credit.v) : null;
        const creditItems = (Array.isArray(creditRaw) ? creditRaw : (creditRaw && typeof creditRaw === 'object' && (creditRaw.uuid || creditRaw.stages) ? [creditRaw] : []))
            .map((c) => ({ uuid: c.uuid || '', stages: Array.isArray(c.stages) ? c.stages : [] }));

        return {
            id: sid,
            key: src.serviceTypeKey || '',
            title: src.serviceTypeKey || '—',
            noTeacherNeeded: NO_TEACHER_RE.test(src.serviceTypeKey || ''),
            stage: src.stage,
            // Автоподбор (АП): доступен ли, ссылка в кабинет подбора и причины недоступности; сбой запроса = «неизвестно»
            ap: ap.ok ? (ap.v?.data ? { avail: ap.v.data.isAvailable === true, link: String(ap.v.data.linkToTas || ''), reasons: Array.isArray(ap.v.data.reasons) ? ap.v.data.reasons.map((r) => String(r).replace(/^\d+:\s*/, '')) : [] } : { unknown: true }) : { unknown: true },
            // Первая оплата: true/false, либо undefined, если поля нет
            firstPaid: typeof src.hasFirstPayment === 'boolean' ? src.hasFirstPayment : (typeof src.isFirstPaymentReceived === 'boolean' ? src.isFirstPaymentReceived : undefined),
            balance: toNum(src.balance),
            km, kmReason, corp, hasTeacher,
            contractType, contractTitle, companyId: String(cCompany.companyId || cCompany.id || ''), contour, readOk: gen.ok,
            teacherName: personName(src.teacher),
            tempName: personName(src.temporaryTeacher),
            replacement: src.isTeacherReplacementInProgress === true,
            vacation: vac.ok ? vacationInfo(vac.v, src.stage) : { unknown: true },
            promo: promo.ok ? (pd ? { name: promoName, expiredAt: pd.expiredAt, expired: promoExpired, offer: pd.promocodeOffer?.offerId ?? null, bf: /черн\S*\s+пятниц/i.test(promoName.toLowerCase().replace(/ё/g, 'е')) } : null) : { unknown: true },
            credit: credit.ok ? (creditItems.length ? { items: creditItems } : null) : { unknown: true }
        };
    }

    const MISS = ['missed_by_student', 'failed_by_student', 'did_not_get_through_student'];
    const lessonSvcId = (l) => String(l?.educationService?.id ?? l?.educationServiceId ?? '');
    const ts = (l) => Date.parse(l?.startedAt);
    function applyLessons(services, hist, fut) {
        const now = Date.now();
        const hasIds = (a) => a && a.some((l) => lessonSvcId(l));
        for (const x of services) {
            const mine = (a) => !a ? null : (hasIds(a) ? a.filter((l) => lessonSvcId(l) === String(x.id)) : a);
            const h = mine(hist), f = mine(fut);
            x.lessons = { known: !!(h && f) };
            if (f) {
                const up = f.filter((l) => ts(l) > now).sort((a, b) => ts(a) - ts(b));
                x.lessons.next = up[0]?.startedAt || null;
                x.lessons.hasRegular14 = up.some((l) => l.lessonType === 'regular' && ts(l) <= now + 14 * 864e5);
                x.lessons.upcoming = up.map((l) => l.startedAt);
            }
            if (h) {
                const past = h.filter((l) => l.lessonType === 'regular' && ts(l) <= now).sort((a, b) => ts(b) - ts(a));
                // Последний урок: прошедший со статусом «Прошёл» (success) или «Пропущен студентом» (missed_by_student); по странице 0 истории
                const done = h.filter((l) => ts(l) <= now && !isNaN(ts(l)) && (l.status === 'success' || l.status === 'missed_by_student')).sort((a, b) => ts(b) - ts(a));
                x.lessons.last = done[0]?.startedAt || null;
                x.lessons.lastStatus = done[0]?.status || null;
                x.lessons.missed2 = past.length >= 2 && MISS.includes(past[0].status) && MISS.includes(past[1].status);
            }
        }
    }

    const mskDay = (t) => new Date(t).toLocaleDateString('en-CA', { timeZone: 'Europe/Moscow' });
    function todayLessons(fut) {
        const day = mskDay(Date.now());
        return fut.filter((l) => !isNaN(ts(l)) && mskDay(ts(l)) === day)
            .sort((a, b) => ts(a) - ts(b))
            .map((l) => ({
                at: l.startedAt,
                type: l.lessonType,
                sid: String(l.educationService?.id ?? l.educationServiceId ?? ''),
                key: l.educationService?.serviceTypeKey || '',
                teacher: [l.teacher?.general?.name, l.teacher?.general?.surname].filter(Boolean).join(' '),
                tid: String(l.teacher?.general?.id ?? l.teacher?.id ?? l.teacherId ?? l.teacher?.userId ?? l.teacher?.general?.userId ?? '')
            }));
    }

    // Полных лет по дате рождения (YYYY-MM-DD); null — даты нет или она некорректна
    function ageOf(bd) {
        const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(bd || ''));
        if (!m) return null;
        const now = new Date();
        let a = now.getFullYear() - +m[1];
        if (now.getMonth() + 1 < +m[2] || (now.getMonth() + 1 === +m[2] && now.getDate() < +m[3])) a--;
        return a >= 0 && a < 120 ? a : null;
    }
    // «Нужно взросление»: КЛП с 9 полных лет; КЛП и junior с 18 полных лет
    const KLP_MAX_AGE = 9, ADULT_AGE = 18;
    function growUp(d) {
        if (!d || d.age == null || !d.services || shared?.kind === 'tp') return []; // только не ТП
        return d.services.filter((x) => {
            const k = String(x.key || '').toLowerCase();
            const klp = /(^|_)klp(_|$)/.test(k), jun = /(^|_)junior(_|$)/.test(k);
            return (klp && d.age >= KLP_MAX_AGE) || ((klp || jun) && d.age >= ADULT_AGE);
        });
    }
    // Кнопка: скопировать ID оффера промокода и открыть страницу проверки промокодов (оператор вставит ID в поле «Оффер»)
    const promoBtn = (offer) => offer ? `<button type="button" class="sth-promoopen" data-offer="${esc(offer)}" title="Скопировать ID оффера (${esc(offer)}) и открыть проверку промокодов">${ico('ext')}Оффер</button>` : '';
    // Рассрочка: этапы (оплачен / предстоит / просрочен, даты, суммы) и ссылка на саму рассрочку по UUID
    const fmtMoney = (n, cur) => `${Number(n).toLocaleString('ru-RU')} ${cur === 'RUB' ? '₽' : (cur || '')}`.trim();
    // Этап просрочен: не оплачен, а дата платежа по Москве уже прошла
    const mskToday = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Moscow' });
    const stageLate = (s, today = mskToday()) => s.status !== 'paid' && !/cancel|refund/i.test(String(s.status || '')) && !!s.paymentDate && String(s.paymentDate).slice(0, 10) < today;
    const creditLate = (x) => (x.credit?.items || []).some((it) => (it.stages || []).some((s) => stageLate(s)));
    function creditDetail(x) {
        const items = x.credit?.items || [];
        if (!items.length) return '';
        const today = mskToday();
        return items.map((it) => {
            const st = (it.stages || []).slice().sort((a, b) => (a.index || 0) - (b.index || 0));
            const paid = st.filter((s) => s.status === 'paid').length;
            const chips = st.map((s) => {
                const isPaid = s.status === 'paid';
                const late = stageLate(s, today);
                const cls = isPaid ? 'ok' : late ? 'bad' : s.status === 'upcoming' ? 'mute' : 'warn';
                const label = isPaid ? 'оплачен' : late ? 'просрочен (дата платежа прошла)' : s.status === 'upcoming' ? 'предстоит' : String(s.status || '');
                const pos = s.position || {};
                const tip = `Этап ${s.index}: ${label}${s.paymentDate ? ', ' + fmtDate(s.paymentDate) : ''}${pos.count ? ' · ' + pos.count + ' ур.' : ''}${pos.price ? ' · ' + fmtMoney(pos.price, pos.currency) : ''}`;
                return `<span class="sth-stg ${cls}" title="${esc(tip)}">${isPaid ? ico('check') : ''}${esc(fmtDate(s.paymentDate))}${pos.price ? ' · ' + esc(fmtMoney(pos.price, pos.currency)) : ''}</span>`;
            }).join('');
            const link = it.uuid ? `<a class="sth-open" href="https://billing-api.skyeng.ru/installments/view/${encodeURIComponent(it.uuid)}" target="_blank" rel="noopener" title="Открыть рассрочку">${ico('ext')}Рассрочка ${paid}/${st.length}</a>` : '';
            return `<div class="sth-inst">${link}<span class="sth-stgs">${chips}</span></div>`;
        }).join('');
    }

    function crossChip(d) {
        if (!d?.crosssell?.show) return '';
        const c = d.crosssell;
        return `<span class="sth-role cross" title="${esc('Можно предложить кросс-продажу. Живых услуг из охвата: ' + c.count + ' (' + c.items.join(', ') + ')')}">${ico('crossUp')}Кроссейл</span>`;
    }

    function growCard(d) {
        const g = growUp(d);
        if (!g.length) return '';
        return card('warn', 'info', 'Нужно взросление', `Возраст: ${d.age}`, g.map((x) => `#${esc(x.id)} ${esc(x.key)}`).join('<br>'));
    }

    // ── Кроссейл ─────────────────────────────────────────────────────────────
    // Бейдж «Кроссейл» (все отделы, включая ТП): у ученика 1–2 живые услуги из охвата.
    // Живая услуга — стадия не lost и не некорректная (остальные сюда не попадают: см. isClosed в loadAll).
    // Охват: по ключу услуги (STK, белый список семейств + токен f2f) без «чужих» токенов; тип контракта не важен —
    // корпоративные контракты (Corp, co-financing, International, RocketCat) тоже считаются.
    // Не показываем: ≥3 или 0 услуг из охвата; КМ / чужой контур (Awake, сопровождение, МС, ПМ в заметке оператора);
    // не прочитались данные по услугам.
    const CS_BLOCK_RE = /(^|_)(f2g|webinars?|web|group|homeschooling|lc|large|classes|trki|upsale|upsell|archive|skypro|mentor|coach|screening|hybrid|trial|test|tested|spam|life|talks|selfstudy|self|recorded)(_|$)/i;
    // Охват по ключу услуги (STK): белый список семейств (список F2F STK из DWH) минус «чужие» токены.
    const CS_SCOPE_RE = [
        /^(english|chinese|spanish|french|german|italian|turkish|japanese|korean|greek|portuguese)_(adult|junior|klp)_/,
        /^english_(for_[a-z]+|skyengtest)_/,
        /^b2g_courses_rfl_f2f/,
        /^mini_course_kids_(english|math|physics|chemistry|social_science|russian)/,
        /^(mathematics_kids|math_kids_premium|physics_kids_f2f|social_science_kids_f2f|russian_kids)/,
        /_exam_(premium|f2f)$|_exam_kids_premium$/,
        /^(mini_course_cc_.+_f2f|temp_profession_kids_.+_f2f|computer_courses_.+_kids_(f2f|premium)|(digital_literacy|python|programming|web_dev|making_games)_kids_f2f)$/,
        /^(mini_course_)?preschool_kids_f2f/,
        /^chess_(kids|adult)_f2f/
    ];
    function inScopeKey(key) {
        const k = String(key || '').toLowerCase();
        if (!k) return false;
        const t = k.replace(/web_dev/g, 'webdev').replace(/test_preparation/g, 'testprep');
        if (CS_BLOCK_RE.test(t) || /(^|_)pl$/.test(t)) return false;
        return CS_SCOPE_RE.some((r) => r.test(k)) || /(^|_)f2f(_|$)/.test(k);
    }
    const CS_CONTOUR_RE = /awake|сопровожд|(?<![а-яёa-z])(?<!задач[а-яё]*\s+на\s+)(?:мс|пм)(?![а-яёa-z])(?!\s*исход)/i;
    function crossSellOf(services, skipped) {
        if (!Array.isArray(services) || !services.length || skipped > 0) return { show: false, why: 'нет данных по услугам' };
        if (services.some((x) => x.readOk === false)) return { show: false, why: 'данные услуги не прочитались' };
        if (services.some((x) => x.km || x.contour)) return { show: false, why: 'КМ / чужой контур' };
        const live = [];
        for (const x of services) {
            const key = String(x.key || '').toLowerCase();
            const inScope = inScopeKey(key) && !(x.kitCode && CS_BLOCK_RE.test(String(x.kitCode).toLowerCase()));
            if (inScope) live.push(x);
        }
        return { show: live.length >= 1 && live.length <= 2, count: live.length, items: live.map((x) => `#${x.id} ${x.key}`) };
    }
    // ── /Кроссейл ────────────────────────────────────────────────────────────

    async function loadAll(id, mode = 'full', details = true) {
        const light = mode === 'tp';
        const extra = light; // уроки сегодня и задачи ТП — только в кратком режиме
        // Эти запросы друг от друга не зависят — отправляем сразу, сбой каждого разбираем отдельно
        const settle = (p) => p.then((value) => ({ status: 'fulfilled', value }), (reason) => ({ status: 'rejected', reason }));
        const listP = getJson(SOURCES.services(id));
        const personP = settle(getJson(SOURCES.person(id)));
        const kitsP = settle(getJson(`${BACKEND}/v1/persons/${id}/education-service-kits/`));
        const historyP = settle(getJson(SOURCES.history(id)));
        const futureP = settle(getJson(SOURCES.future(id)));
        const tasksP = extra ? settle(getJson(SOURCES.tasks(id))) : null;
        const listRes = await listP;
        const everything = Array.isArray(listRes?.data) ? listRes.data : [];
        // В списке персоны есть и услуги, которые она только оплачивает (ученик другой человек) — их не берём
        const all = everything.filter((s) => {
            const sid = s.student?.general?.id;
            return sid === undefined || sid === null || String(sid) === String(id);
        });
        // «Закрытые»: lost или некорректные — по ним ничего не считаем (KC.html)
        const isClosed = (s) => s.stage === 'lost' || !isEmpty(s.incorrectnessReason);
        const open = all.filter((s) => !isClosed(s));
        // Чьи открытые услуги оплачивает этот человек
        const mineSet = new Set(all), payeeMap = new Map();
        for (const s of everything) {
            if (!mineSet.has(s) && !isClosed(s)) payeeMap.set(String(s.student.general.id), personName(s.student));
        }
        const payees = [...payeeMap].map(([pid, name]) => ({ id: pid, name }));
        const take = open.slice(0, MAX_SERVICES);
        const [services, kmRest] = await Promise.all([
            Promise.all(take.map((b) => loadService(id, b, light, details))),
            Promise.all(open.slice(MAX_SERVICES).map((b) => loadKmOnly(id, b)))
        ]);
        // Комплектации (education-service-kits): код продукта-комплектации нужен для охвата кросселла (домашний лицей, самоподготовка и т.п.)
        const kits = await kitsP;
        if (kits.status === 'fulfilled') { // не критично: без комплектаций охват считаем только по ключу услуги
            const kitOf = new Map();
            for (const k of (Array.isArray(kits.value?.data) ? kits.value.data : [])) {
                const code = String(k.productKit?.code || '');
                for (const es of (k.educationServices || [])) kitOf.set(String(es.id), code);
            }
            for (const x of services) x.kitCode = kitOf.get(String(x.id)) || '';
        }
        // Уроки по ученику: история (прошедшие) и расписание (будущие). Сбой запроса = «неизвестно» (null)
        const [hr, fr] = await Promise.all([historyP, futureP]);
        const arr = (r) => r.status === 'fulfilled' ? (Array.isArray(r.value?.data) ? r.value.data : []) : null;
        const futArr = arr(fr);
        applyLessons(services, arr(hr), futArr);
        // Только для ТП: уроки на сегодня и задачи ТП Исход / 2ЛТП
        let today = null, tasks = null;
        if (extra) {
            if (futArr) {
                // Начавшиеся и прошедшие уроки уходят из «будущих» в историю — сегодняшние берём и оттуда
                const nowMs = Date.now(), seen = new Set(futArr.map((l) => l.startedAt + '|' + lessonSvcId(l)));
                const startedHist = (arr(hr) || []).filter((l) => ts(l) <= nowMs
                    && !MISS.includes(l.status) && !/cancel/i.test(l.status || '') && !seen.has(l.startedAt + '|' + lessonSvcId(l)));
                today = todayLessons(futArr.concat(startedHist));
                if (!today.length && !arr(hr)) today = null; // история не загрузилась: «уроков нет» утверждать нельзя
                // Услуга и преподаватель: из урока, а если там пусто — из списка услуг ученика
                for (const l of today || []) {
                    const sv = services.find((x) => String(x.id) === l.sid);
                    if (sv) {
                        l.key = l.key || sv.key;
                        l.teacher = l.teacher || sv.teacherName || (sv.tempName ? sv.tempName + ' (врем.)' : '');
                    }
                }
            }
            const tr = await tasksP;
            tasks = tr.status === 'fulfilled' ? (Array.isArray(tr.value?.data) ? tr.value.data : []) : null;
        }
        const person = await personP;
        const age = ageOf(person.status === 'fulfilled' ? person.value?.data?.birthday : null);
        return {
            details, today, tasks, age,
            totalCount: all.length,
            foreignCount: everything.length - all.length,
            closedCount: all.length - open.length,
            skipped: open.length - take.length,
            services, kmRest, payees,
            crosssell: crossSellOf(services, open.length - take.length),
            brand: brandOf(services.map((x) => x.key))
        };
    }

    // ── Отрисовка ───────────────────────────────────────────────────────────
    // Все даты полосы — по Москве, как и время уроков
    const fmtDate = (iso) => {
        const t = Date.parse(iso);
        return isNaN(t) ? '' : new Date(t).toLocaleDateString('ru-RU', { timeZone: 'Europe/Moscow', day: '2-digit', month: '2-digit', year: '2-digit' });
    };
    const chip = (text, cls = '') => `<span class="sth-chip ${cls}">${esc(text)}</span>`;
    const card = (cls, icon, label, val, sub = '', extra = '') => `<div class="sth-card ${cls}"><div class="sth-lbl">${ico(icon)}${label}</div><div class="sth-val">${val}</div>${sub ? `<div class="sth-sub">${sub}</div>` : ''}${extra}</div>`;

    // ── Шаблоны ученику (из KC.html) ────────────────────────────────────────
    const DOCS_URL = 'https://confluence.skyeng.link/pages/viewpage.action?pageId=442713904';
    const BF = {
        skyeng: 'У вас на балансе осталось мало уроков, давайте расскажу про наши спец предложения, как можно выгодней приобрести пакеты занятий:\n\nХватайте самую большую выгоду сезона, такая бывает только раз в году! Мы запустили акцию к Чёрной пятнице, чтобы вам было проще учиться и достигать своих целей: выйти на новый уровень в языке или начать изучать второй.\n\nПополните баланс уроков с промокодом ХВАТАЙ — и заберите до 25 уроков в подарок или скидку до 61%. Чем больше пакет занятий или чем дольше подписка на тариф, тем больше выгода.\n\nПромокод действует и на то направление, на котором вы уже занимаетесь, и на новые. Например, если вы изучаете английский и хотите начать французский или любой другой из 10 остальных языков, оплачивайте уроки с промокодом ХВАТАЙ и забирайте выгоду.\n\nПодробнее об условиях акции: https://helpcenter.skyeng.ru/article/2557',
        skysmart: 'На балансе у вашего ребёнка осталось мало уроков, давайте расскажу про наши спец предложения, как можно выгодней приобрести пакеты занятий:\n\nЛовите самую большую выгоду сезона, такая бывает только раз в году! Подтянуть оценки, выйти на пятёрки во второй четверти, уверенно подготовиться к экзаменам, открыть для себя программирование или даже перейти на семейное обучение — всё это возможно. Чтобы вашему ребёнку было проще, мы запустили акцию к Чёрной пятнице.\n\nПополните баланс уроков с промокодом ХВАТАЙ — и получите до 25 уроков в подарок, а на курсы программирования — скидку до 61%. Чем больше пакет занятий, тем больше выгода.\n\nПромокод действует и на то направление, на котором ребёнок уже занимается, и на новые: от репетиторов по школьным предметам до ИТ-курсов и подготовки к ОГЭ или ЕГЭ.\n\nПодробнее об условиях акции: https://helpcenter.skyeng.ru/article/2556'
    };
    const stripIntro = (t) => t.replace(/^[\s\S]*?\n\n/, '');

    // Какие шаблоны применимы к ученику. Возвращает массив {title, tone, op, svc, text:{skyeng,skysmart}}
    function buildTemplates(d) {
        const sv = d.services || [];
        const out = [];
        if (kmList(d).length) { // на КМ — только эта плашка
            out.push({ title: 'На КМ', tone: 'bad', svc: '', op: 'Ученик на КМ. Ничего не решай сам: собери, что сказал ученик, и передай КМ. Акции и подбор не предлагай.',
                text: { skyeng: 'Ваш вопрос уже в работе старшего менеджера. Я передам ему ваше сообщение, и он вернётся с ответом.', skysmart: 'Вопрос по занятиям ребёнка уже в работе старшего менеджера. Я передам ему ваше сообщение, и он вернётся с ответом.' } });
            return out;
        }
        const rank = (t) => /Чёрная пятница/.test(t) ? 0 : /отпуск|Каникулы/i.test(t) ? 1 : /Мало уроков|Баланс кончился/.test(t) ? 2 : /преподавател|подбор/i.test(t) ? 3 : 4;
        for (const x of sv) {
            if (x.readOk === false) continue; // подробности не загрузились — советовать не по чему
            if (x.noTeacherNeeded) continue; // life_adult / self_study / talks шаблонами не обслуживаем
            const from = out.length;
            const svc = `#${x.id} ${x.title}`;
            const b = x.balance;
            const known = (v) => v && !v.unknown;
            const bfActive = known(x.promo) && x.promo.bf && !x.promo.expired;
            const vacActive = known(x.vacation) && x.vacation.active;
            const creditOn = known(x.credit) && x.credit;
            const L = x.lessons || {};
            const nl = L.next ? `, которое состоится ${fmtLesson(L.next)}` : '';
            // Событие 5: отпуск
            if (vacActive) {
                const to = x.vacation.to ? fmtDate(x.vacation.to) : '';
                const sk = x.vacation.title === 'Каникулы';
                const endT = Date.parse(x.vacation.to);
                const after = (L.upcoming || []).find((iso) => isNaN(endT) || Date.parse(iso) > endT);
                if (L.known && !after) {
                    out.push({ title: 'Отпуск без урока', tone: 'act', svc, op: `${sk ? 'Каникулы' : 'Отпуск'}${to ? ' до ' + to : ''}, а урока после него нет. Предложи сразу поставить расписание.`,
                        text: {
                            skyeng: `Ваш отпуск заканчивается${to ? ' ' + to : ''}, а занятий после него пока нет. Давайте сразу поставим расписание, чтобы учёба продолжилась без паузы?`,
                            skysmart: `Перерыв в занятиях у ребёнка заканчивается${to ? ' ' + to : ''}, а уроков после него пока нет. Давайте сразу поставим расписание, чтобы учёба продолжилась без паузы?`
                        } });
                } else {
                    const nx = after ? ` Следующее занятие — ${fmtLesson(after)}.` : '';
                    out.push({ title: sk ? 'Каникулы' : 'В отпуске', tone: 'fact', svc, op: `Ученик в отпуске. Ничего не переноси, пока не попросит.${after ? '' : ' Дату следующего урока добавь вручную.'}`,
                        text: {
                            skyeng: `Вы в отпуске${to ? ' до ' + to : ''}.${nx} Если планы поменялись, напишите — поможем вернуться раньше.`,
                            skysmart: `У ребёнка ${sk ? 'каникулы' : 'перерыв в занятиях'}${to ? ' до ' + to : ''}.${nx} Если планы поменялись, напишите — поможем вернуться раньше.`
                        } });
                }
            }
            // Событие 2: Чёрная пятница (не КМ, не корп.)
            if (bfActive && !x.corp && b !== null) {
                if (b >= 0 && b <= 4) out.push({ title: 'Чёрная пятница · баланс 0–4', tone: 'act', svc, docs: true, op: `На балансе мало уроков (${b}). Расскажите про ЧП, промокод ХВАТАЙ. Ссылка в скрипте одна: Skyeng или Skysmart.`, text: { ...BF } });
                else if (b >= 5) out.push({ title: 'Чёрная пятница · баланс 5+', tone: 'act', svc, docs: true, op: 'Акция уже активирована. Расскажите про условия, промокод ХВАТАЙ. Без фразы «мало уроков».', text: { skyeng: stripIntro(BF.skyeng), skysmart: stripIntro(BF.skysmart) } });
            }
            // Событие 3: низкий баланс / баланс кончился
            if (b !== null) {
                if (b >= 1 && b <= 4 && !x.corp && !bfActive) {
                    const pr = known(x.promo) && x.promo && !x.promo.expired ? x.promo : null; // просроченный код клиенту не предлагаем
                    const code = pr?.name ? pr.name : '{промокод}';
                    const dt = pr?.expiredAt ? fmtDate(pr.expiredAt) : '{срок действия промокода}';
                    const tail = `дарю вам промокод «${code}». Он даёт до {сколько уроков в подарок} уроков за оплату от {за сколько оплаченных занятий} занятий, промо нужно активировать до оплаты, в окне промокодов. Промо активен до ${dt} включительно, не упустите выгоду.`;
                    out.push({ title: 'Мало уроков', tone: 'act', svc, op: `На балансе ${b} ур. Напомни пополнить заранее. Размер бонуса${pr?.name ? '' : ', промокод и срок'} спросим перед копированием.`,
                        text: { skyeng: `На балансе осталось ${b} ${plural(b)}. Чтобы занятия шли без перерыва, баланс можно пополнить заранее, ${tail}`, skysmart: `На балансе у ребёнка осталось ${b} ${plural(b)}. Чтобы занятия шли без перерыва, баланс можно пополнить заранее, ${tail}` } });
                } else if (b === 0 && !creditOn && !x.credit?.unknown && x.firstPaid !== false) { // оплаты ещё не было → «Оплаты нет», а не «Баланс кончился»
                    out.push({ title: 'Баланс кончился', tone: 'act', svc, op: 'На балансе 0 уроков. Не ставь занятие. Предложи оплату. Промокод корпоративным не предлагай.',
                        text: { skyeng: `На балансе сейчас 0 уроков. Успейте пополнить до следующего занятия${nl}. Если возникнут вопросы, пишите.`, skysmart: `На балансе у ребёнка сейчас 0 уроков. Успейте пополнить до следующего занятия${nl}. Если возникнут вопросы, пишите.` } });
                }
            }
            // Событие 4: пропустил 2 регулярных урока подряд (есть преподаватель, не отпуск, в графике на 14 дней есть regular)
            if (L.missed2 && x.hasTeacher && !vacActive && L.hasRegular14) {
                out.push({ title: 'Давно не был', tone: 'act', svc, op: 'Ученик пропустил 2 регулярных урока подряд. Узнай причину и предложи вернуться. Преподавателя не снимай.',
                    text: {
                        skyeng: 'Вижу, что вы пропустили два последних занятия. Всё ли в порядке? Давайте подберём удобное для вас время дополнительного урока, чтобы нагнать темп, или могу предложить пересмотреть график занятий.',
                        skysmart: 'Вижу, что ребёнок пропустил два последних занятия. Всё ли в порядке? Давайте подберём удобное время дополнительного урока, чтобы нагнать темп, или могу предложить пересмотреть график занятий.'
                    } });
            }
            // Событие 6: баланс есть, преподавателя нет
            if (b !== null && b > 0 && !x.hasTeacher && !x.noTeacherNeeded && !vacActive) {
                if (x.replacement) out.push({ title: 'Уже в подборе', tone: 'fact', svc, op: 'Подбор уже идёт. Второй не открывай. Скажи ученику, на каком он шаге.',
                    text: { skyeng: 'Мы уже подбираем вам преподавателя. Напишу, как только появится подходящий вариант.', skysmart: 'Мы уже подбираем преподавателя для ребёнка. Напишу, как только появится подходящий вариант.' } });
                else out.push({ title: 'Нет преподавателя', tone: 'act', svc, op: `Преподавателя нет, на балансе ${b} ур. Расскажи про самостоятельный подбор, ссылку спросим перед копированием.`,
                    text: {
                        skyeng: `У вас на балансе ${b} ${plural(b)}, а преподаватель пока не назначен.\nХочу рассказать про наш сервис самостоятельного подбора: вы можете самостоятельно выбрать преподавателя с удобным для вас расписанием. Для этого перейдите по ссылке ниже, укажите подходящие дни и время занятий и выберите преподавателя.\n\n{ссылка на самостоятельный подбор}\n\nЕсли вы хотите, чтобы мы помогли вам с подбором преподавателя, просто ответьте на пару вопросов.`,
                        skysmart: `У ребёнка на балансе ${b} ${plural(b)}, а преподаватель пока не назначен.\nХочу рассказать про наш сервис самостоятельного подбора: вы можете самостоятельно выбрать преподавателя с удобным расписанием. Для этого перейдите по ссылке ниже, укажите подходящие дни и время занятий и выберите преподавателя.\n\n{ссылка на самостоятельный подбор}\n\nЕсли вы хотите, чтобы мы помогли с подбором преподавателя, просто ответьте на пару вопросов.`
                    } });
            }
            // Порядок на панели: ЧП, отпуск, баланс, преподаватель, пропуски
            const mine = out.splice(from).sort((a, c) => rank(a.title) - rank(c.title));
            out.push(...mine);
        }
        return out;
    }
    const fmtLesson = (iso) => {
        const t = Date.parse(iso);
        return isNaN(t) ? '' : new Date(t).toLocaleString('ru-RU', { timeZone: 'Europe/Moscow', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).replace(',', '').replace('.', '');
    };
    function plural(n) { const m = n % 100, k = n % 10; return (m > 10 && m < 15) ? 'уроков' : k === 1 ? 'урок' : (k >= 2 && k <= 4) ? 'урока' : 'уроков'; }

    function tplGroups(d) {
        const br = d.brand === 'Skysmart' ? 'skysmart' : 'skyeng';
        // Одинаковые шаблоны по разным услугам склеиваем в одну строку с перечнем услуг
        const groups = new Map();
        for (const t of buildTemplates(d)) {
            const key = t.title + '\u0001' + t.text[br];
            const g = groups.get(key);
            if (g) { if (t.svc) g.svcs.push(t.svc); }
            else groups.set(key, { ...t, svcs: t.svc ? [t.svc] : [] });
        }
        return { br, list: [...groups.values()] };
    }
    const tplKey = (t) => `${t.title}|${t.svcs.join()}`;
    function tplCards(list, br, openAll) {
        const chipsOf = (g) => g.svcs.map((x) => {
            const m = /^#(\S+)\s+(.*)$/.exec(x) || [];
            const key = m[2] || x;
            const kind = /adult/i.test(key) ? 'ad' : /kids|junior|klp|preschool|homeschool|skysmart/i.test(key) ? 'kd' : '';
            return `<span class="sth-svc ${kind}" title="${esc(x)}">${m[1] ? `<i>#${esc(m[1])}</i>` : ''}<b>${esc(key)}</b></span>`;
        }).join('');
        if (!list.length) return `<div class="sth-sub">${state.data?.services?.some((x) => x.readOk === false) ? 'Данные по услугам не загрузились, поэтому шаблоны не подобраны.' : 'Сейчас нет применимых шаблонов (по услугам нет событий).'}</div>`;
        return list.map((t, i) => `<div class="sth-tpl ${t.tone}${(state.tplOpened.get(tplKey(t)) ?? openAll) ? ' open' : ''}" data-key="${esc(tplKey(t))}">
                <div class="sth-tpl-h"><b>${esc(t.title)}</b>
                    <span class="sth-tpl-act">${t.docs ? `<a href="${DOCS_URL}" target="_blank" rel="noopener">Подробнее</a>` : ''}
                    <button type="button" class="sth-tpl-toggle">Текст</button>
                    <button type="button" class="sth-copy" data-i="${i}">Копировать ученику</button></span></div>
                ${t.svcs.length ? `<div class="sth-tpl-svcs">${chipsOf(t)}</div>` : ''}
                <div class="sth-tpl-body"><div class="sth-tpl-op">${esc(g_op(t))}</div>
                <div class="sth-tpl-say">${esc(t.text[br])}</div></div></div>`).join('');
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
    // Для склеенной группы убираем из подсказки номера баланса конкретной услуги
    const g_op = (t) => t.svcs.length > 1 ? t.op.replace(/\s*\(\d+\)/, '') : t.op;

    const LESSON_TYPES = { regular: 'Регулярный', single: 'Одиночный', trial: 'Пробный' };
    const hhmm = (iso) => new Date(iso).toLocaleTimeString('ru-RU', { timeZone: 'Europe/Moscow', hour: '2-digit', minute: '2-digit' });

    // ---- Подсветка уроков сегодня: идёт сейчас (красный) / скоро и позже (жёлтый) / уже прошёл ----
    const LESSON_LIVE_MIN = 50;  // длительность обычного урока, мин (столько после старта он считается идущим)
    const LESSON_SHORT_MIN = 25; // длительность короткого урока (в ключе услуги есть «short»), мин
    const lessonDurMin = (l) => /short/i.test(String((l && l.key) || '')) ? LESSON_SHORT_MIN : LESSON_LIVE_MIN;
    const LESSON_SOON_MIN = 90;  // за сколько минут до старта урок считается «скоро» (жёлтый пульсирует)
    function lessonPhase(l, now = Date.now()) {
        const t = Date.parse(l && l.at);
        if (isNaN(t)) return 'later';
        if (now < t) return t - now <= LESSON_SOON_MIN * 6e4 ? 'soon' : 'later';
        return now < t + lessonDurMin(l) * 6e4 ? 'live' : 'done';
    }
    const minsText = (m) => m >= 60 ? `${Math.floor(m / 60)} ч${m % 60 ? ' ' + (m % 60) + ' мин' : ''}` : `${Math.max(m, 0)} мин`;
    // Текст обратного отсчёта; обновляется на месте раз в несколько секунд (см. lessonsTimer)
    function cdText(kind, iso, now = Date.now()) {
        const t = Date.parse(iso);
        if (isNaN(t)) return '';
        return kind === 'live' ? `идёт ${minsText(Math.floor((now - t) / 6e4))}` : minsText(Math.max(1, Math.ceil((t - now) / 6e4)));
    }
    const cdSpan = (kind, iso) => `<span class="sth-cd" data-k="${kind}" data-at="${esc(iso)}">${esc(cdText(kind, iso))}</span>`;
    function lessonsLevel(today, now = Date.now()) {
        const ph = today.map((l) => lessonPhase(l, now));
        const pick = (p) => today.filter((_, i) => ph[i] === p);
        const live = pick('live'), soon = pick('soon'), later = pick('later'), done = pick('done');
        return { ph, live, soon, later, done, level: live.length ? 'live' : soon.length ? 'soon' : later.length ? 'later' : 'done' };
    }
    // Главная строка карточки «Уроки сегодня»
    function lessonsHeadline(S, total) {
        if (S.level === 'live') return `Урок идёт сейчас · с ${esc(hhmm(S.live[0].at))} (${cdSpan('live', S.live[0].at)})`;
        if (S.level === 'soon') return `Скоро: ${esc(hhmm(S.soon[0].at))} · через ${cdSpan('soon', S.soon[0].at)}`;
        if (S.level === 'later') return `Сегодня ещё ${S.later.length} шт.: ${esc(S.later.map((l) => hhmm(l.at)).join(', '))}`;
        return total === 1 ? `Урок в ${esc(hhmm(S.done[0].at))} прошёл` : `Все ${total} прошли`;
    }
    function lessonsChip(d) {
        const S = lessonsLevel(d.today);
        const tipAll = `Уроки сегодня (МСК): ${d.today.map((l) => hhmm(l.at)).join(', ')}`;
        if (S.level === 'live') return `<span class="sth-hchip bad live" title="${esc(tipAll)}">Урок идёт сейчас</span>`;
        if (S.level === 'soon') return `<span class="sth-hchip warn soonp" title="${esc(tipAll)}">Урок через ${cdSpan('soon', S.soon[0].at)}</span>`;
        if (S.level === 'later') return `<span class="sth-hchip warn" title="${esc(tipAll)}">Уроки сегодня: ${d.today.length}</span>`;
        return `<span class="sth-hchip info" title="${esc(tipAll)}">Уроки сегодня: ${d.today.length}</span>`;
    }
    const LESSON_LVL_CLASS = { live: 'bad live', soon: 'warn soonp', later: 'warn', done: 'mute' };
    const liveNow = (d) => !!(d && d.today && d.today.length && lessonsLevel(d.today).live.length); // у ученика прямо сейчас идёт урок
    // ---- Ссылка-логинер (ключик у ID ученика и преподавателя) ----
    const keyBtn = (id, who) => /^\d+$/.test(String(id || ''))
        ? `<button type="button" class="sth-key" data-uid="${esc(id)}" data-who="${who === 'ученика' ? 'student' : 'teacher'}" title="Ссылка-логинер ${who}: сгенерировать и скопировать">${ico('key')}</button>` : '';
    // Быстрые ссылки на преподавателя: карточка в CRM и TRM 2.0
    const teacherLinks = (id) => /^\d+$/.test(String(id || ''))
        ? `<a class="sth-ext crm" href="https://crm2.skyeng.ru/persons/${id}" target="_blank" rel="noopener noreferrer" title="Открыть преподавателя в CRM" aria-label="CRM">${ico('crmUser')}</a><a class="sth-ext trm" href="https://trm.skyeng.ru/teacher/${id}" target="_blank" rel="noopener noreferrer" title="Открыть преподавателя в TRM 2.0" aria-label="TRM">${ico('trmCap')}</a>` : '';
    async function runLoginKey(btn) {
        if (btn.disabled) return;
        const who = btn.dataset.who === 'teacher' ? 'преподавателя' : 'ученика';
        const id = btn.dataset.uid;
        const ok = await crmConfirm({
            title: `Ссылка входа ${who}`,
            message: `ID ${id}. По ссылке любой войдёт в этот аккаунт без пароля в течение часа. Не отправляйте её в чаты.`,
            okText: 'Создать и скопировать'
        });
        if (!ok) return;
        btn.disabled = true;
        btn.classList.add('busy');
        try {
            await crmCopyLoginLink(id);
            btn.classList.add('done');
            crmToast(`ID ${id}, действует 1 час`, 'success', { title: `Ссылка входа ${who} скопирована` });
        } catch (error) {
            btn.classList.add('err');
            crmToast(`${error.message}. Проверьте вход в id.skyeng.ru`, 'error', { title: 'Не удалось получить ссылку' });
        } finally {
            btn.disabled = false;
            btn.classList.remove('busy');
            setTimeout(() => btn.classList.remove('done', 'err'), 2500);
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
    const TASK_GROUPS = /technical_support_(second_line|outgoing)/i;
    const TASK_GROUP_TITLES = /исход(?!ящ)|2-?я\s+линия|2\s*лтп/i; // «Исходящие звонки» (исход+ящ…) сюда намеренно не попадают
    const TASK_DONE = /^(completed|complete|done|closed|canceled|cancelled|resolved|finished)$/i;
    // Текст комментария с кликабельными ссылками (экранирование до разметки)
    const linkify = (t) => esc(t).replace(/https?:\/\/[^\s<]+/g, (u) => `<a href="${u}" target="_blank" rel="noopener">${u}</a>`);
    const groupKind = (t) => {
        const n = t.operatorGroup?.name || '', ti = t.operatorGroup?.title || '';
        if (/outgoing/i.test(n) || /исход(?!ящ)/i.test(ti)) return 'out';
        if (/second_line/i.test(n) || /2-?я\s+линия|2\s*лтп/i.test(ti)) return 'l2';
        return '';
    };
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
            const opened = state.openTasks.has(String(t.id));
            return `<li class="sth-task ${groupKind(t)}${opened ? ' open' : ''}" data-task="${esc(t.id)}" style="display:block"><div><span class="sth-grp ${groupKind(t)}">${groupKind(t) === 'out' ? ico('phoneOut') : groupKind(t) === 'l2' ? ico('layers2') : ''}${esc(t.operatorGroup?.title || t.operatorGroup?.name || '')}</span> <a class="sth-tlink" href="https://crm2.skyeng.ru/persons/${encodeURIComponent(t.userId || state.id || '')}/customer-support/task/${encodeURIComponent(t.id)}" target="_blank" rel="noopener" title="Открыть задачу в CRM"><b>#${esc(t.id)}</b></a> · ${esc(t.type?.label || t.type?.name || '')}</div>
                <div class="sth-tmeta">${t.status === 'waiting' ? '<span class="sth-wait">не взята в работу</span>' : t.status === 'processing' ? 'В работе у' : esc(t.status || '')}${t.operator?.name ? (t.status === 'processing' ? ' ' : ' · ') + esc(t.operator.name) : ''}${when ? ' · на ' + esc(when) : ''}${t.extra?.requestSubtopicLabel ? ' · ' + esc(t.extra.requestSubtopicLabel) : ''}</div>
                ${cm ? `<div class="sth-cm-short" style="color:var(--mut)">${esc(cm.length > 140 ? cm.slice(0, 138) + '…' : cm)}</div>
                    <div class="sth-cm-full">${linkify(raw)}</div>
                    ${long ? `<button type="button" class="sth-cm-toggle" data-more="Показать полностью" data-less="Свернуть">${opened ? 'Свернуть' : 'Показать полностью'}</button>` : ''}` : ''}</li>`;
        });
        return card('wide ' + (waiting ? 'bad' : 'warn'), 'tag', 'Задачи ТП Исход / 2ЛТП', waiting ? `Не взято в работу: ${waiting} из ${mine.length}` : `Активных: ${mine.length}`, '', `<ul class="sth-list">${rows.join('')}</ul>`);
    }

    function renderBody() {
        // Пока обновляем в фоне, показываем прежние данные
        if (!state.data && (state.loading || state.pending)) return `<div class="sth-load" style="grid-column:1/-1"><i class="sth-spin"></i>Загружаю данные ученика…</div>`;
        const d = state.data;
        if (!d) return state.error ? `<div class="sth-err">Не удалось загрузить: ${esc(state.error)}</div>` : '';
        const old = state.error ? `<div class="sth-old">Не удалось обновить: ${esc(state.error)}. Показаны прежние данные.</div>` : '';
        return old + renderData(d);
    }

    function renderData(d) {
        const sv = d.services;
        if (!sv.length) {
            const payeeLinks = d.payees.map((p) => `<a class="sth-open" href="https://crm2.skyeng.ru/persons/${encodeURIComponent(p.id)}" target="_blank" rel="noopener" title="Открыть ученика в CRM">${ico('ext')}${esc(p.name ? `${p.name} · ${p.id}` : p.id)}</a>`).join(' ');
            return (d.payees.length
                ? card('wide mute', 'users', 'Услуги', `Оплачивает услуги ${d.payees.length > 1 ? 'других учеников' : 'другого ученика'}`, '', `<div>${payeeLinks}</div>`)
                : card('mute', 'info', 'Услуги', 'Рабочих услуг нет', `всего: ${d.totalCount}, закрытых (lost / некорректных): ${d.closedCount}`))
                + (state.mode === 'tp' ? lessonsCard(d) + tasksCard(d) : '');
        }
        const unk = (x) => x && x.unknown;
        const foot = `всего услуг: ${d.totalCount}${d.closedCount ? `, закрытых: ${d.closedCount}` : ''}${d.skipped ? `, не показано: ${d.skipped}` : ''}${d.foreignCount ? `, чужих (оплачивает): ${d.foreignCount}` : ''}`;

        // 1. Кризисное сопровождение (сводка; по каждой услуге — в таблице)
        const km = kmList(d), kmUnk = kmUnknown(d);
        const kmCard = km.length
            ? card('bad km', 'shield', 'Кризисное сопровождение', `Да — на КМ: ${km.length} из ${kmAll(d).length}`, km.map((x) => `#${esc(x.id)}: ${esc(x.kmReason)}`).join('<br>'))
            : kmUnk.length
                ? card('mute', 'shield', 'Кризисное сопровождение', 'Нет данных', `не загрузились: ${kmUnk.map((x) => '#' + esc(x.id)).join(', ')}`)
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
        const tUnk = needT.filter((x) => !x.hasTeacher && x.readOk === false);
        const noT = needT.filter((x) => !x.hasTeacher && x.readOk !== false);
        const tCard = card(noT.length ? 'warn' : tUnk.length ? 'mute' : 'ok', 'teacher', 'Преподаватели по услугам',
            noT.length ? `Не закреплен: ${noT.length} из ${needT.length}` : tUnk.length ? `Нет данных: ${tUnk.length} из ${needT.length}` : 'Закреплен по всем услугам',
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
            const kmCell = x.km ? `<span class="sth-pill bad" title="${esc(x.kmReason)}">КМ</span>`
                : x.readOk === false ? '<span class="sth-pill mute" title="Подробности услуги не загрузились">?</span>' : '<span class="sth-pill ok">нет</span>';
            let tCell;
            if (x.noTeacherNeeded && !x.hasTeacher) tCell = '<span class="sth-pill mute">не требуется</span>';
            else if (x.hasTeacher) tCell = `<span class="sth-pill ok">${esc(x.teacherName || (x.tempName ? 'врем.: ' + x.tempName : 'есть'))}</span>`;
            else if (x.readOk === false) tCell = '<span class="sth-pill mute" title="Подробности услуги не загрузились">?</span>';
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
                ${cell(kmCell)}${cell(tCell)}${cell(vCell)}${cell(pCell)}${cell(cCell, 'cr')}${cell(apCell)}${showLast ? cell(x.lessons?.last ? `<span class="sth-pill ${mskDay(x.lessons.last).slice(0, 4) < mskDay(Date.now()).slice(0, 4) ? 'mute' : x.lessons.lastStatus === 'success' ? 'ok' : 'warn'}" title="Последний урок: ${x.lessons.lastStatus === 'success' ? 'проведён' : 'пропущен студентом'} (МСК)">${fmtDate(x.lessons.last)} ${esc(hhmm(x.lessons.last))} · ${x.lessons.lastStatus === 'success' ? 'Прошёл' : 'Пропущен студентом'}</span>` : '<span class="sth-pill mute">—</span>') : ''}${cell(evCell, 'ev')}
            </tr>`;
        }).join('');
        const table = `<div class="sth-card wide mute"><details class="sth-fold" data-k="tblOpen"${state.tblOpen !== false ? ' open' : ''}><summary class="sth-lbl">${ico('info')}По каждой рабочей услуге (${esc(foot)}${hiddenN ? esc(', скрыто (life/self/talks): ' + hiddenN) : ''})</summary>
            <div class="sth-tablewrap"><table class="sth-table"><thead><tr><th><span class="sth-th">${ico('layers2','c-layers2')}Услуга</span></th><th><span class="sth-th">${ico('wallet','c-wallet')}Баланс</span></th><th><span class="sth-th">${ico('shield','c-shield')}КМ</span></th><th><span class="sth-th">${ico('teacher','c-teacher')}Преподаватель</span></th><th><span class="sth-th">${ico('plane')}Отпуск</span></th><th><span class="sth-th">${ico('tag','c-tag')}Промокод</span></th><th><span class="sth-th">${ico('coins','c-coins')}Рассрочка</span></th><th><span class="sth-th">${ico('spark','c-spark')}Автоподбор</span></th>${showLast ? `<th><span class="sth-th">${ico('clock','c-clock')}Последний урок</span></th>` : ''}<th><span class="sth-th">${ico('doc','c-doc')}Шаблоны</span></th></tr></thead><tbody>${rows}</tbody></table></div></details></div>`;

        return [kmCard, vacCard, crCard, prCard, tCard, kmBanner(d), table].join('');
    }

    /** Копирует и отмечает кнопку. Если буфер недоступен — говорит об этом, а не показывает «Скопировано». */
    async function copyFrom(btn, text, label) {
        if (!(await crmCopy(text))) { crmToast('Не удалось скопировать', 'error'); return false; }
        // Повторный клик, пока висит «Скопировано»: исходную надпись берём из первого клика
        const old = btn._copyTimer ? btn._copyText : btn.textContent;
        clearTimeout(btn._copyTimer);
        btn._copyText = old;
        btn.classList.add('done');
        if (label) btn.textContent = label;
        btn._copyTimer = setTimeout(() => {
            btn._copyTimer = 0;
            btn.classList.remove('done');
            if (label) btn.textContent = old;
        }, 1200);
        return true;
    }

    // ── Незаполненные места шаблона: {промокод}, {ссылка …} ─────────────────
    const FIELD_RE = /\{([^{}\n]+)\}/g;

    /** Готовый текст копирует сразу; если в нём есть {поля} — сначала просит их заполнить. */
    async function copyTemplate(btn, title, text) {
        const names = [...new Set([...text.matchAll(FIELD_RE)].map((m) => m[1]))];
        const ready = names.length ? await fillTemplate(title, text, names) : text;
        if (ready !== null) copyFrom(btn, ready, 'Скопировано');
    }

    /** Окно с полями и предпросмотром. Промис: готовый текст или null, если отменили. */
    function fillTemplate(title, text, names) {
        return new Promise((resolve) => {
            const overlay = document.createElement('div');
            overlay.className = 'crm-scope crm-dialog-overlay';
            overlay.innerHTML = `
                <form class="crm-dialog crm-dialog-wide" role="dialog" aria-modal="true" aria-labelledby="sthFillTitle">
                    <div class="crm-dialog-body">
                        <div class="crm-dialog-title" id="sthFillTitle">Заполните шаблон «${esc(title)}»</div>
                        <div class="crm-dialog-fields">${names.map((n, i) => `
                            <label><span class="crm-label">${esc(n[0].toUpperCase() + n.slice(1))}</span><input class="crm-input" data-i="${i}" autocomplete="off" required></label>`).join('')}
                        </div>
                        <div class="crm-label" style="margin:12px 0 5px">Текст для ученика</div>
                        <div class="sth-fill-preview"></div>
                    </div>
                    <div class="crm-dialog-foot">
                        <button type="button" class="crm-btn" data-cancel>Отмена</button>
                        <button type="submit" class="crm-btn crm-btn-primary">Скопировать</button>
                    </div>
                </form>`;
            const inputs = [...overlay.querySelectorAll('input')];
            const preview = overlay.querySelector('.sth-fill-preview');
            const submit = overlay.querySelector('[type="submit"]');
            const valueOf = (name) => inputs[names.indexOf(name)].value.trim();

            const update = () => {
                preview.innerHTML = text.split(FIELD_RE)
                    .map((part, i) => (i % 2 ? `<mark>${esc(valueOf(part) || `{${part}}`)}</mark>` : esc(part))).join('');
                submit.disabled = names.some((n) => !valueOf(n));
            };
            const finish = (result) => { overlay.remove(); restoreFocus(); resolve(result); };
            const restoreFocus = crmModalKeys(overlay, () => finish(null));

            overlay.addEventListener('input', update);
            overlay.addEventListener('submit', (e) => {
                e.preventDefault();
                if (!submit.disabled) finish(text.replace(FIELD_RE, (_, name) => valueOf(name)));
            });
            overlay.querySelector('[data-cancel]').onclick = () => finish(null);
            update();
            document.body.appendChild(overlay);
            inputs[0].focus();
        });
    }

    // Плашки для свёрнутой полосы: главное видно без раскрытия
    function headChips(d) {
        if (!d || !d.services) return '';
        const out = [];
        const sv = d.services;
        const gu = growUp(d);
        if (gu.length) out.push(`<span class="sth-hchip warn" title="Возраст ${d.age}: услуги ${esc(gu.map((x) => x.key).join(', '))}">Нужно взросление</span>`);
        const km = kmList(d), kmUnk = kmUnknown(d);
        if (km.length) out.push(`<span class="sth-hchip bad" title="Кризисное сопровождение">КМ · ${km.length}</span>`);
        else if (kmUnk.length) out.push(`<span class="sth-hchip info" title="Не загрузились услуги: ${esc(kmUnk.map((x) => '#' + x.id).join(', '))}">КМ: нет данных</span>`);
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
        if (state.id && state.id !== personId()) return; // ответ пришёл, когда страницу ученика уже закрыли
        let block = doc.getElementById(BLOCK_ID);
        const header = doc.querySelector(HEADER_SEL);
        if (!header) return;
        if (!block) {
            block = doc.createElement('div');
            block.id = BLOCK_ID;
            block.addEventListener('toggle', (e) => {
                const k = e.target?.dataset?.k;
                if (k) state[k] = e.target.open;
            }, true);
            block.addEventListener('click', (e) => {
                const cmt = e.target.closest('.sth-cm-toggle');
                if (cmt) {
                    const li = cmt.closest('li'); li.classList.toggle('open');
                    const isOpen = li.classList.contains('open');
                    cmt.textContent = isOpen ? cmt.dataset.less : cmt.dataset.more;
                    state.openTasks[isOpen ? 'add' : 'delete'](li.dataset.task); // полоса перерисуется — останется раскрытым
                    return;
                }
                if (e.target.closest('a')) return; // клик по ссылке ничего не сворачивает
                if (e.target.closest('.sth-refresh')) { refresh(); return; }
                if (e.target.closest('.sth-tplbtn')) { e.stopPropagation(); state.tplFloat = true; renderBlock(doc); loadDetails(); return; }
                if (e.target.closest('.sth-ov-close') || e.target.classList.contains('sth-ov')) { state.tplFloat = false; renderBlock(doc); return; }
                const po = e.target.closest('.sth-promoopen');
                if (po) {
                    copyFrom(po, po.dataset.offer || '');
                    window.open('https://billing-marketing.skyeng.ru/promocode/list', '_blank', 'noopener');
                    return;
                }
                const lk = e.target.closest('.sth-key');
                if (lk) { e.preventDefault(); e.stopPropagation(); runLoginKey(lk); return; }
                const apc = e.target.closest('.sth-apcopy');
                if (apc) {
                    copyFrom(apc, apc.dataset.link || '');
                    return;
                }
                const ev = e.target.closest('.sth-evbtn');
                if (ev) {
                    const t = state.tplEv?.[+ev.dataset.j];
                    if (t) copyTemplate(ev, t.title, t.text[state.data?.brand === 'Skysmart' ? 'skysmart' : 'skyeng']);
                    return;
                }
                const tg = e.target.closest('.sth-tpl-toggle');
                if (tg) { const el = tg.closest('.sth-tpl'); state.tplOpened.set(el.dataset.key, el.classList.toggle('open')); return; }
                const cp = e.target.closest('.sth-copy');
                if (cp) {
                    const t = state.tpl?.[+cp.dataset.i];
                    if (t) copyTemplate(cp, t.title, t.text[state.data?.brand === 'Skysmart' ? 'skysmart' : 'skyeng']);
                    return;
                }
                if (e.target.closest('.sth-head')) {
                    state.collapsed = !state.collapsed; state.userToggled = true;
                    try { localStorage.setItem(COLLAPSE_KEY, state.collapsed ? '0' : '1'); } catch { /* ignore */ }
                    block.classList.toggle('collapsed', state.collapsed);
                    block.querySelector('.sth-chev-btn')?.setAttribute('aria-expanded', String(!state.collapsed));
                    loadDetails();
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
                state.collapsed = !(tasks.length || kmList(d).length || liveNow(d)); // и когда идёт урок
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
                ${state.data && state.loadedAt ? `<span class="sth-at" title="Время загрузки данных">обновлено в ${new Date(state.loadedAt).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}</span>` : ''}
                <button class="sth-btn sth-refresh${state.loading ? ' is-busy' : ''}" type="button" title="Обновить данные" aria-label="Обновить данные">${ico('refresh')}</button>
                <button class="sth-btn sth-chev-btn" type="button" aria-expanded="${!state.collapsed}" title="Свернуть или развернуть" aria-label="Свернуть или развернуть полосу">${ico('chevron', 'sth-chev')}</button>
            </div>
            <div class="sth-body">${renderBody()}</div>
            ${state.tplFloat && state.data?.services ? renderOverlay(state.data) : ''}`;
        // Не трогаем DOM, если ничего не изменилось (иначе мигание и сброс раскрытого спойлера)
        if (block._html !== html) { block._html = html; block.innerHTML = html; }
    }

    // Esc закрывает окно «Шаблоны». Обработчик один на страницу: полоса при переходах создаётся заново.
    document.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape' || e.defaultPrevented || !state.tplFloat || document.querySelector('.crm-dialog-overlay')) return;
        e.preventDefault();
        state.tplFloat = false;
        if (document.getElementById(BLOCK_ID)) renderBlock(document);
    });

    // ── Жизненный цикл ──────────────────────────────────────────────────────
    const isStale = (entry) => !!entry.data && !entry.loading && Date.now() - entry.loadedAt > CACHE_TTL_MS;
    /** Полосу раскрыли, а промокоды и автоподбор ещё не запрашивали. */
    function loadDetails() {
        if (state.data && !state.data.details && !state.loading && (!state.collapsed || state.tplFloat)) refresh();
    }

    async function refresh() {
        const entry = state;
        const doc = getFrameDoc();
        if (!doc || !entry.id) return;
        const token = ++entry.reqToken;
        entry.mode = curMode;
        entry.loading = true; entry.pending = false; entry.error = null;
        renderBlock(doc); // здесь же решается, свёрнута ли полоса
        const details = entry.mode === 'tp' || !entry.collapsed || entry.tplFloat;
        try {
            const data = await loadAll(entry.id, entry.mode, details);
            if (token !== entry.reqToken) return; // запись сброшена/перезапущена, пока грузили
            entry.data = data;
            entry.loadedAt = Date.now();
        } catch (e) {
            if (token !== entry.reqToken) return;
            entry.error = e?.message || 'ошибка запроса';
        } finally {
            if (token === entry.reqToken) {
                entry.loading = false;
                const d = getFrameDoc();
                if (d && state === entry) { renderBlock(d); if (!entry.error) loadDetails(); }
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

        // Полоса выключена или отдел не выбран — выходим до запроса роли
        syncShared();
        if (!shared || shared.mode === 'off') { block?.remove(); return; }

        // Только ученик и родитель; у преподавателя и при неизвестной роли полосы нет
        const role = roleFor(id);
        if (role !== 'student' && role !== 'parent') { block?.remove(); return; }
        block?.classList.toggle('light', shared.theme === 'light');
        curMode = shared?.mode === 'tp' ? 'tp' : 'full';
        if (state.id && state.mode && state.mode !== curMode && !state.loading) { state.id = null; state.data = null; state.error = null; state.reqToken++; state.pending = true; }

        // Другой пользователь: берём его запись из кеша (или новую)
        if (id !== currentKey) {
            currentKey = id;
            state = getEntry(id);
            stab = { sig: '', n: 0 };
            if (!state.id) state.pending = true;
            else if ((state.error || isStale(state)) && !state.loading) { refresh(); return; }
            renderBlock(doc);
            loadDetails();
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

    // Вернулись во вкладку, а данные устарели — обновляем
    document.addEventListener('visibilitychange', () => {
        if (!document.hidden && isStale(state) && state.id === personId() && document.getElementById(BLOCK_ID)) refresh();
    });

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
