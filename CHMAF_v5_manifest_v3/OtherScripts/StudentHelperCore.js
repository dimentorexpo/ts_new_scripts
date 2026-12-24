// ============================================================================
// StudentHelperCore.js — общее ядро панели «Вспомогательная информация по У»
// ----------------------------------------------------------------------------
// Подключается перед AFStudentHelper.js (AutoFAQ) и перед CRMStudentHelper.js (CRM).
// Здесь только то, что в обоих файлах совпадало слово в слово: адреса запросов, правила
// (КМ, отпуск, рассрочка, промокод, кросс-сейл), шаблоны ученику, уроки, тосты, общие стили.
// Всё, что зависит от площадки (где стоит панель, режимы отделов, компактный вид, поиск ID),
// осталось в самих файлах. Правку общих правил достаточно сделать здесь один раз.
//
// env: BLOCK_ID — id панели на странице; getFrameDoc() — документ с панелью;
//      apiGet(url) — запрос к API, возвращает { fetchansver }.
// ============================================================================
'use strict';
window.chmafStudentCore = function chmafStudentCore({ BLOCK_ID, getFrameDoc, apiGet }) {
    const MAX_SERVICES = 8; // защита от лавины запросов у учеников с десятками услуг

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

    // ── КМ по заметке оператора ──────────────────────────────────────────────
    const KM_WORD = '(?<![а-яёa-z])км(?![а-яёa-z])';
    // КМ в прошлом: «не на КМ», «был на КМ», «снят с КМ», «КМ снят»
    // Сняли не с КМ, а что-то другое: «на КМ, снят преподаватель», «на КМ, снята рассрочка»
    const KM_OTHER = '(?:урок|занят|ур(?![а-яё])|оплат|бонус|баланс|препод|учител|заявк|слот|подпис|долг|брон|рассроч|график|скидк|доступ|блокиров|пауз|отпуск|каникул|тариф|услуг|пакет)';
    const KM_OFF = [
        new RegExp(`(?:^|[^а-яё])(?:не|был[аи]?|больше\\s+не)\\s+(?:на|в)\\s+(?:${KM_WORD}|кризис\\S*(?:\\s+сопровожд\\S*)?)`, 'gi'),
        new RegExp(`(?:снят[аы]?|сняли|убрали|выведен[аы]?)(?:\\s+\\S+){0,2}\\s+(?:с|со|из)\\s+(?:${KM_WORD}|кризис\\S*(?:\\s+сопровожд\\S*)?)`, 'gi'),
        new RegExp(`(?:${KM_WORD}|кризис\\S*(?:\\s+сопровожд\\S*)?)[\\s,:—-]*(?:уже\\s+)?(?:снят[аоы]?|сняли|убрали|завершен\\S*|завершён\\S*|закончен\\S*)(?![а-яё])(?!\\s+(?:\\d|(?:[а-яё]+\\s+)?${KM_OTHER}))`, 'gi'),
        // «На КМ с 10.12, снят 20.12»: снят сам ученик, а не урок или оплата
        new RegExp(`(?<!${KM_OTHER}[а-яё]*\\s+)(?<![а-яё])снята?(?![а-яё])(?!\\s+(?:(?:\\d+|[а-яё]+)\\s+)?${KM_OTHER})`, 'gi')
    ];

    /** На КМ ли ученик, если судить по заметке. Решает последнее упоминание: «был на КМ, снят, снова на КМ» — да. */
    function kmByNote(note) {
        let text = String(note || '').replace(/\d\s*км(?![а-яёa-z])/gi, ' '); // «5 км» — расстояние
        KM_OFF.forEach((re) => { text = text.replace(re, ' \u0001 '); });
        const on = [...text.matchAll(new RegExp(`${KM_WORD}|кризис`, 'gi'))].pop();
        return Boolean(on) && on.index > text.lastIndexOf('\u0001');
    }

    // ── Утилиты ──────────────────────────────────────────────────────────────
    const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

    function roleLabel(userType) {
        const t = String(userType || '').toLowerCase();
        if (t === 'student') return { text: 'Ученик', kind: 'student' };
        if (t === 'parent') return { text: 'Родитель', kind: 'parent' };
        return { text: userType || 'Тип не определён', kind: 'unknown' };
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

    function typeTitle(key) {
        try {
            if (typeof formatServiceType === 'function') {
                const r = formatServiceType(key);
                return r?.formattedText || key;
            }
        } catch { /* ignore */ }
        return key;
    }

    // GET → JSON. 404 даёт null («нет данных / нет сущности»), прочие ошибки пробрасываются
    async function getJson(url) {
        try {
            const res = await apiGet(url);
            const text = res?.fetchansver ?? '';
            if (!text) return null;
            if (/^\s*</.test(text)) throw new Error('нужно войти на crm2.skyeng.ru');
            const answer = JSON.parse(text);
            // Отказ в теле ответа — это «неизвестно», а не «нет»
            const refused = answer?.error || answer?.errors;
            if (refused && (!Array.isArray(refused) || refused.length)) {
                const first = Array.isArray(refused) ? refused[0] : refused;
                throw new Error(first?.message || (typeof first === 'string' ? first : 'сервер отказал'));
            }
            return answer;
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

    async function loadService(studentId, base, light = false) {
        const sid = base.id;
        // Краткий режим (ТП): промокод и отпуск не нужны — не запрашиваем
        const skip = Promise.resolve(null);
        const [gen, promo, credit, vac, ap] = (await Promise.allSettled([
            getJson(SOURCES.general(studentId, sid)),
            light ? skip : getJson(SOURCES.promocode(sid)),
            getJson(SOURCES.credit(sid)),
            light ? skip : getJson(SOURCES.vacation(sid)),
            light ? skip : getJson(SOURCES.autoPlan(sid))
        ])).map((r) => settled(r));

        const g = gen.ok ? (gen.v?.data ?? gen.v ?? {}) : {};
        const src = { ...base, ...g }; // general полнее списка (operatorNote, isTeacherReplacementInProgress …)
        const note = String(src.operatorNote || '');
        const byNote = kmByNote(note);
        const km = src.isOnCrisisSupport === true || byNote;
        const kmReason = src.isOnCrisisSupport === true ? 'флаг «Кризисное сопровождение»' : (byNote ? 'отметка в заметке оператора' : '');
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
            base, // исходная запись из списка: по ней перечитываем карточку, если она не загрузилась
            kmUnknown: !gen.ok && !km, // карточка не пришла — на КМ ли ученик, неизвестно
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

    /** Перечитывает только услуги, карточка которых не загрузилась. */
    async function retryFailed(d, studentId, light = false) {
        await Promise.all(d.services.map(async (x, i) => {
            if (x.readOk) return;
            const again = await loadService(studentId, x.base, light);
            d.services[i] = Object.assign(again, { lessons: x.lessons, kitCode: x.kitCode });
        }));
        d.crosssell = crossSellOf(d.services, d.skipped);
        d.brand = brandOf(d.services.map((x) => x.key));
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

    // Полных лет по дате рождения (YYYY-MM-DD); null — даты нет
    function ageOf(bd) {
        const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(bd || ''));
        if (!m) return null;
        const now = new Date();
        let a = now.getFullYear() - +m[1];
        if (now.getMonth() + 1 < +m[2] || (now.getMonth() + 1 === +m[2] && now.getDate() < +m[3])) a--;
        return a >= 0 && a < 120 ? a : null;
    }

    // «Нужно взросление» (только не ТП): КЛП с 9 полных лет; КЛП и junior с 18 полных лет
    const KLP_MAX_AGE = 9, ADULT_AGE = 18;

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
        // Для проверки на ТП: localStorage.setItem('afSthCrossTest','1') и перезагрузить страницу (снять: removeItem)
        let test = false; try { test = localStorage.getItem('afSthCrossTest') === '1'; } catch { /* ignore */ }
        if (!d?.crosssell?.show) return '';
        const c = d.crosssell;
        return `<span class="sth-role cross" title="${esc('Можно предложить кросс-продажу. Живых услуг из охвата: ' + c.count + ' (' + c.items.join(', ') + ')')}">${ico('crossUp')}Кроссейл</span>`;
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

    // ── Отрисовка ───────────────────────────────────────────────────────────
    const fmtDate = (iso) => {
        const t = Date.parse(iso);
        return isNaN(t) ? '' : new Date(t).toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', year: '2-digit' });
    };

    const chip = (text, cls = '') => `<span class="sth-chip ${cls}">${esc(text)}</span>`;

    const svcHead = (r) => `#${esc(r.id)} ${esc(r.title)}`;

    const details = (rows) => rows.length ? `<details class="sth-more"><summary>по услугам</summary><ul class="sth-list">${rows.join('')}</ul></details>` : '';

    const li = (r, right, cls = '', extraChips = '') => `<li title="${esc(r.title)}"><span>${svcHead(r)}${extraChips}</span><b class="${cls}">${right}</b></li>`;

    const card = (cls, icon, label, val, sub = '', extra = '') => `<div class="sth-card ${cls}"><div class="sth-lbl">${ico(icon)}${label}</div><div class="sth-val">${val}</div>${sub ? `<div class="sth-sub">${sub}</div>` : ''}${extra}</div>`;

    /** Карточка «Кризисное сопровождение»: да, нет или неизвестно — тогда с кнопкой «Повторить». */
    function kmCard(sv, okNote = '') {
        const label = 'Кризисное сопровождение';
        const km = sv.filter((x) => x.km), lost = sv.filter((x) => x.kmUnknown);
        if (km.length) return card('bad km', 'shield', label, `Да — на КМ: ${km.length} из ${sv.length}`, km.map((x) => `#${esc(x.id)}: ${esc(x.kmReason)}`).join('<br>'));
        if (lost.length) return card('warn', 'shield', label, 'Нет данных', `не загрузились: ${lost.map((x) => `#${esc(x.id)}`).join(', ')}`, againBtn);
        return card('ok', 'shield', label, 'Нет', okNote);
    }
    const againBtn = '<button type="button" class="sth-evbtn sth-again" title="Загрузить карточки услуг, которые не пришли">Повторить</button>';
    const kmPill = (x) => (x.km ? `<span class="sth-pill bad" title="${esc(x.kmReason)}">КМ</span>`
        : x.kmUnknown ? '<span class="sth-pill warn" title="Карточка услуги не загрузилась">?</span>' : '<span class="sth-pill ok">нет</span>');
    const kmUnknownChip = (sv) => (!sv.some((x) => x.km) && sv.some((x) => x.kmUnknown)
        ? '<span class="sth-hchip warn" title="Карточка услуги не загрузилась: раскройте панель и нажмите «Повторить»">КМ: нет данных</span>' : '');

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
        const km = sv.find((x) => x.km);
        if (km) { // на КМ — только эта плашка
            out.push({ title: 'На КМ', tone: 'bad', svc: '', op: 'Ученик на КМ. Ничего не решай сам: собери, что сказал ученик, и передай КМ. Акции и подбор не предлагай.',
                text: { skyeng: 'Ваш вопрос уже в работе старшего менеджера. Я передам ему ваше сообщение, и он вернётся с ответом.', skysmart: 'Вопрос по занятиям ребёнка уже в работе старшего менеджера. Я передам ему ваше сообщение, и он вернётся с ответом.' } });
            return out;
        }
        // На КМ ли ученик, неизвестно — не предлагаем ничего: КМ относится ко всему ученику
        if (sv.some((x) => x.kmUnknown)) return Object.assign(out, { hidden: true });
        const rank = (t) => /Чёрная пятница/.test(t) ? 0 : /отпуск|Каникулы/i.test(t) ? 1 : /Мало уроков|Баланс кончился/.test(t) ? 2 : /преподавател|подбор/i.test(t) ? 3 : 4;
        for (const x of sv) {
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
                    const pr = known(x.promo) && x.promo ? x.promo : null;
                    const code = pr?.name ? pr.name : 'ПРОМОКОД';
                    const dt = pr?.expiredAt ? fmtDate(pr.expiredAt) : 'ДАТА';
                    const tail = `дарю вам промокод «${code}». Он даёт до N уроков за оплату от N занятий, промо нужно активировать до оплаты, в окне промокодов. Промо активен до ${dt} включительно, не упустите выгоду.`;
                    out.push({ title: 'Мало уроков', tone: 'act', svc, op: `На балансе ${b} ур. Напомни пополнить заранее. Подставь размер бонуса (N)${pr?.name ? '' : ', промокод и срок'}.`,
                        text: { skyeng: `На балансе осталось ${b} ${plural(b)}. Чтобы занятия шли без перерыва, баланс можно пополнить заранее, ${tail}`, skysmart: `На балансе у ребёнка осталось ${b} ${plural(b)}. Чтобы занятия шли без перерыва, баланс можно пополнить заранее, ${tail}` } });
                } else if (b === 0 && !creditOn && x.firstPaid !== false) { // оплаты ещё не было → «Оплаты нет», а не «Баланс кончился»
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
                else out.push({ title: 'Нет преподавателя', tone: 'act', svc, op: `Преподавателя нет, на балансе ${b} ур. Расскажи про самостоятельный подбор и вставь ссылку вместо {ссылка…}.`,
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
        const all = buildTemplates(d);
        for (const t of all) {
            const key = t.title + '\u0001' + t.text[br];
            const g = groups.get(key);
            if (g) { if (t.svc) g.svcs.push(t.svc); }
            else groups.set(key, { ...t, svcs: t.svc ? [t.svc] : [] });
        }
        return { br, list: Object.assign([...groups.values()], { hidden: all.hidden }) };
    }

    function tplCards(list, br, openAll) {
        const chipsOf = (g) => g.svcs.map((x) => {
            const m = /^#(\S+)\s+(.*)$/.exec(x) || [];
            const key = m[2] || x;
            const kind = /adult/i.test(key) ? 'ad' : /kids|junior|klp|preschool|homeschool|skysmart/i.test(key) ? 'kd' : '';
            return `<span class="sth-svc ${kind}" title="${esc(x)}">${m[1] ? `<i>#${esc(m[1])}</i>` : ''}<b>${esc(key)}</b></span>`;
        }).join('');
        if (list.hidden) return `<div class="sth-sub">Шаблоны скрыты: карточка услуги не загрузилась, и неизвестно, на КМ ли ученик. ${againBtn}</div>`;
        if (!list.length) return '<div class="sth-sub">Сейчас нет применимых шаблонов (по услугам нет событий).</div>';
        return list.map((t, i) => `<div class="sth-tpl ${t.tone}${openAll ? ' open' : ''}">
                <div class="sth-tpl-h"><b>${esc(t.title)}</b>
                    <span class="sth-tpl-act">${t.docs ? `<a href="${DOCS_URL}" target="_blank" rel="noopener">Подробнее</a>` : ''}
                    <button type="button" class="sth-tpl-toggle">Текст</button>
                    <button type="button" class="sth-copy" data-i="${i}">Копировать ученику</button></span></div>
                ${t.svcs.length ? `<div class="sth-tpl-svcs">${chipsOf(t)}</div>` : ''}
                <div class="sth-tpl-body"><div class="sth-tpl-op">${esc(g_op(t))}</div>
                <div class="sth-tpl-say">${esc(t.text[br])}</div></div></div>`).join('');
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
        return `Все ${total} прошли`;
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

    function lessonRowInfo(l) {
        return `${LESSON_TYPES[l.type] || l.type || ''} · ${l.sid || l.key ? `${l.sid ? '#' + l.sid + ' ' : ''}${l.key || ''}`.trim() : 'услуга не указана'} · ${l.teacher || 'без преподавателя'}${l.tid ? ' (ID ' + l.tid + ')' : ''}`;
    }

    const liveNow = (d) => !!(d && d.today && d.today.length && lessonsLevel(d.today).live.length); // у ученика прямо сейчас идёт урок

    // ---- Ссылка-логинер (ключик у ID ученика и преподавателя) ----
    const keyBtn = (id, who) => /^\d+$/.test(String(id || ''))
        ? `<button type="button" class="sth-key" data-uid="${esc(id)}" data-who="${who === 'ученика' ? 'student' : 'teacher'}" title="Ссылка-логинер ${who}: сгенерировать и скопировать">${ico('key')}</button>` : '';

    // Быстрые ссылки на преподавателя: карточка в CRM и TRM 2.0
    const teacherLinks = (id) => /^\d+$/.test(String(id || ''))
        ? `<a class="sth-ext crm" href="https://crm2.skyeng.ru/persons/${id}" target="_blank" rel="noopener noreferrer" title="Открыть преподавателя в CRM" aria-label="CRM">${ico('crmUser')}</a><a class="sth-ext trm" href="https://trm.skyeng.ru/teacher/${id}" target="_blank" rel="noopener noreferrer" title="Открыть преподавателя в TRM 2.0" aria-label="TRM">${ico('trmCap')}</a>` : '';

    function loginLinkFor(userId) {
        return new Promise((resolve, reject) => {
            const timer = setTimeout(() => reject(new Error('таймаут')), 20000);
            const done = (fn, v) => { clearTimeout(timer); fn(v); };
            try {
                chrome.runtime.sendMessage({
                    action: 'getFetchRequest',
                    fetchURL: 'https://id.skyeng.ru/admin/auth/login-links',
                    requestOptions: {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                        body: new URLSearchParams({ 'login_link_form[id]': String(userId), 'login_link_form[target]': 'https://vimbox.skyeng.ru', 'login_link_form[lifetime]': '3600', 'login_link_form[create]': '' }).toString(),
                        credentials: 'include'
                    }
                }, (r) => {
                    if (chrome.runtime.lastError) return done(reject, new Error(chrome.runtime.lastError.message));
                    if (!r || !r.success) return done(reject, new Error((r && r.error) || 'ошибка запроса'));
                    const m = String(r.fetchansver || '').match(/https:\/\/id\.skyeng\.ru\/auth\/login-link\/[A-Za-z0-9_/-]+/g);
                    if (!m) return done(reject, new Error('ссылка не найдена'));
                    done(resolve, m[m.length - 1].replace(/["']+$/, ''));
                });
            } catch (error) { done(reject, error); }
        });
    }

    // ---- Тосты: небольшие уведомления снизу справа (не зависят от темы страницы) ----
    const TOAST_ICONS = {
        key: '<circle cx="7.5" cy="15.5" r="5.5"/><path d="m21 2-9.6 9.6"/><path d="m15.5 7.5 3 3L22 7l-3-3"/>',
        ok: '<path d="M20 6 9 17l-5-5"/>',
        err: '<circle cx="12" cy="12" r="9"/><path d="M12 8v5"/><path d="M12 16.5h.01"/>'
    };

    const toastSvg = (n) => `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${TOAST_ICONS[n]}</svg>`;

    function ensureToastStyle(doc) {
        if (doc.getElementById('sth-toast-css')) return;
        const st = doc.createElement('style');
        st.id = 'sth-toast-css';
        st.textContent = `
            #sth-toasts{position:fixed;right:18px;bottom:18px;z-index:2147483647;display:flex;flex-direction:column;gap:8px;pointer-events:none}
            .sth-toast{--tc:#fbbf24;position:relative;overflow:hidden;pointer-events:auto;display:flex;align-items:flex-start;gap:11px;width:max-content;min-width:270px;max-width:380px;padding:12px 15px 14px 12px;color:#edf2fb;background:rgba(15,23,42,.97);border:1px solid color-mix(in srgb,var(--tc) 55%,transparent);border-radius:14px;box-shadow:0 16px 44px rgba(3,9,22,.55),0 0 0 1px rgba(255,255,255,.04) inset,0 0 26px color-mix(in srgb,var(--tc) 22%,transparent);font:13px/1.35 Inter,'Segoe UI',system-ui,sans-serif;cursor:pointer;animation:sthToastIn .42s cubic-bezier(.2,1.25,.4,1) both}
            .sth-toast.ok{--tc:#4ade80}.sth-toast.err{--tc:#f87171}
            .sth-toast.out{animation:sthToastOut .26s ease forwards}
            .sth-toast-ico{flex:0 0 auto;width:32px;height:32px;display:flex;align-items:center;justify-content:center;border-radius:10px;color:var(--tc);background:color-mix(in srgb,var(--tc) 18%,transparent);border:1px solid color-mix(in srgb,var(--tc) 40%,transparent)}
            .sth-toast.busy .sth-toast-ico svg{animation:sthKeySpin 1s linear infinite}
            .sth-toast.ok .sth-toast-ico{animation:sthKeyPop .55s cubic-bezier(.3,1.7,.5,1)}
            .sth-toast.err .sth-toast-ico{animation:sthKeyShake .45s}
            .sth-toast-t{font-weight:700;color:#fff;letter-spacing:.1px}
            .sth-toast-s{margin-top:2px;color:#a6b4cb;font-size:12px;overflow-wrap:anywhere}
            .sth-toast-bar{position:absolute;left:0;bottom:0;height:3px;width:100%;background:var(--tc);transform-origin:left;animation:sthToastBar var(--d,3.5s) linear forwards}
            @keyframes sthToastIn{from{opacity:0;transform:translateX(34px) scale(.92)}to{opacity:1;transform:none}}
            @keyframes sthToastOut{to{opacity:0;transform:translateX(34px) scale(.94)}}
            @keyframes sthToastBar{to{transform:scaleX(0)}}
            @keyframes sthKeySpin{to{transform:rotate(360deg)}}
            @keyframes sthKeyPop{0%{transform:scale(.6) rotate(-25deg)}60%{transform:scale(1.18) rotate(8deg)}100%{transform:none}}
            @keyframes sthKeyShake{0%,100%{transform:none}20%{transform:translateX(-4px)}40%{transform:translateX(4px)}60%{transform:translateX(-3px)}80%{transform:translateX(3px)}}`;
        (doc.head || doc.documentElement).appendChild(st);
    }

    // Один тост на действие: сначала «busy», затем update() меняет его на успех или ошибку
    function sthToast(doc, o) {
        ensureToastStyle(doc);
        let wrap = doc.getElementById('sth-toasts');
        if (!wrap) { wrap = doc.createElement('div'); wrap.id = 'sth-toasts'; doc.body.appendChild(wrap); }
        const el = doc.createElement('div');
        let timer = null;
        const close = () => { clearTimeout(timer); el.classList.add('out'); setTimeout(() => el.remove(), 260); };
        const paint = (x) => {
            clearTimeout(timer);
            el.className = `sth-toast ${x.kind}`;
            el.innerHTML = `<div class="sth-toast-ico">${toastSvg(x.icon)}</div><div><div class="sth-toast-t">${esc(x.title)}</div>${x.sub ? `<div class="sth-toast-s">${esc(x.sub)}</div>` : ''}</div>${x.ms ? `<i class="sth-toast-bar" style="--d:${x.ms}ms"></i>` : ''}`;
            if (x.ms) timer = setTimeout(close, x.ms);
        };
        el.addEventListener('click', close);
        paint(o);
        wrap.appendChild(el);
        return { update: paint, close };
    }

    // ── Общее поведение панели: копирование, обновление, перерисовка ─────────
    const FRESH_MS = 5 * 60 * 1000;  // данные старше обновляем сами: задачи, уроки и рассрочка меняются
    const ERROR_RETRY_MS = 30000;    // после ошибки автоповтор не чаще раза в 30 с

    /** Копирует из документа, где стоит панель. true — действительно скопировано. */
    async function copyText(doc, text) {
        try {
            await doc.defaultView.navigator.clipboard.writeText(text);
            return true;
        } catch { /* браузер не дал — пробуем прежним способом */ }
        const ta = doc.createElement('textarea');
        ta.value = text; ta.style.cssText = 'position:fixed;opacity:0;left:-999px';
        doc.body.appendChild(ta); ta.select();
        try { return doc.execCommand('copy'); } catch { return false; } finally { ta.remove(); }
    }

    /** Копирует и отмечает кнопку. label — на время сменить подпись на «Скопировано». */
    async function copyFrom(doc, btn, text, label = false) {
        if (!text || !await copyText(doc, text)) {
            sthToast(doc, { kind: 'err', icon: 'err', title: 'Не удалось скопировать', sub: 'Щёлкните по странице и попробуйте ещё раз', ms: 4000 });
            return;
        }
        if (btn.classList.contains('done')) return;
        const old = btn.textContent;
        btn.classList.add('done');
        if (label) btn.textContent = 'Скопировано';
        setTimeout(() => { btn.classList.remove('done'); if (label) btn.textContent = old; }, 1200);
    }

    async function runLoginKey(doc, btn) {
        if (btn.classList.contains('busy')) return;
        const title = btn.dataset.t0 || btn.title;
        btn.dataset.t0 = title;
        const who = btn.dataset.who === 'teacher' ? 'Преподаватель' : 'Ученик';
        btn.classList.remove('done', 'err'); btn.classList.add('busy');
        const toast = sthToast(doc, { kind: 'busy', icon: 'key', title: 'Генерирую ссылку-логинер…', sub: `${who} · ID ${btn.dataset.uid}` });
        try {
            if (!await copyText(doc, await loginLinkFor(btn.dataset.uid))) throw new Error('браузер не дал скопировать, щёлкните по странице');
            btn.classList.add('done'); btn.title = 'Ссылка-логинер скопирована';
            toast.update({ kind: 'ok', icon: 'ok', title: 'Ссылка-логинер скопирована', sub: `${who} · ID ${btn.dataset.uid} · действует 1 час`, ms: 3500 });
        } catch (error) {
            const msg = (error && error.message) || 'ошибка';
            btn.classList.add('err'); btn.title = 'Не удалось получить логинер: ' + msg;
            toast.update({ kind: 'err', icon: 'err', title: 'Не удалось получить ссылку', sub: /браузер не дал/.test(msg) ? 'Браузер не дал скопировать. Щёлкните по странице и попробуйте ещё раз' : `${msg}. Проверьте вход в id.skyeng.ru`, ms: 5500 });
        } finally {
            btn.classList.remove('busy');
            setTimeout(() => { btn.classList.remove('done', 'err'); btn.title = title; }, 2500);
        }
    }
    /** Клики по кнопкам внутри панели. true — клик обработан. render — перерисовать, current — запись, открытая сейчас. */
    function panelClick(e, doc, state, render, current) {
        const again = e.target.closest('.sth-again');
        if (again) {
            e.stopPropagation();
            again.disabled = true; again.textContent = 'Загружаю…';
            const entry = state, data = entry.data;
            retryFailed(data, entry.id, entry.mode === 'tp').then(() => {
                if (entry.data !== data || current() !== entry) return;
                const block = doc.getElementById(BLOCK_ID);
                if (block) block._html = ''; // если опять не загрузилось, html прежний, а кнопку вернуть нужно
                render();
            });
            return true;
        }
        const po = e.target.closest('.sth-promoopen');
        if (po) {
            copyFrom(doc, po, po.dataset.offer);
            try { window.open('https://billing-marketing.skyeng.ru/promocode/list', '_blank', 'noopener'); } catch { /* ignore */ }
            return true;
        }
        const lk = e.target.closest('.sth-key');
        if (lk) { e.preventDefault(); e.stopPropagation(); runLoginKey(doc, lk); return true; }
        const apc = e.target.closest('.sth-apcopy');
        if (apc) {
            copyFrom(doc, apc, apc.dataset.link);
            return true;
        }
        const ev = e.target.closest('.sth-evbtn');
        if (ev) {
            const t = state.tplEv?.[+ev.dataset.j];
            if (t) copyFrom(doc, ev, t.text[state.data?.brand === 'Skysmart' ? 'skysmart' : 'skyeng'], true);
            return true;
        }
        const tg = e.target.closest('.sth-tpl-toggle');
        if (tg) { tg.closest('.sth-tpl').classList.toggle('open'); return true; }
        const cp = e.target.closest('.sth-copy');
        if (cp) {
            const t = state.tpl?.[+cp.dataset.i];
            if (t) copyFrom(doc, cp, t.text[state.data?.brand === 'Skysmart' ? 'skysmart' : 'skyeng'], true);
            return true;
        }
        return false;
    }

    const errorText = (e) => {
        const text = String(e?.message || '');
        return /HTTP 40[13]|not valid JSON|Unexpected token/i.test(text) ? 'нужно войти на crm2.skyeng.ru' : text || 'ошибка запроса';
    };

    /** Пора ли обновить открытую запись: устарела или прошлый раз был сбой. */
    function needsRefresh(state) {
        const now = Date.now();
        return !state.refreshing && !document.hidden && now - state.errorAt >= ERROR_RETRY_MS
            && Boolean(state.error || (state.data && now - state.loadedAt >= FRESH_MS));
    }

    /**
     * refresh(force, quiet). quiet — обновление само по себе: прежние данные остаются на экране, пока не придут новые.
     * Результат всегда сохраняется в своей записи; перерисовываем, только если она ещё открыта.
     */
    function makeRefresh({ getState, getMode, load, render }) {
        return async function refresh(force = false, quiet = false) {
            const entry = getState();
            const doc = getFrameDoc();
            if (!doc || !entry.id) return;
            const token = ++entry.reqToken;
            entry.mode = getMode();
            entry.refreshing = true;
            if (!quiet) {
                entry.loading = true; entry.pending = false; entry.error = null;
                if (force) entry.data = null;
                render(doc);
            }
            try {
                const data = await load(entry.id, entry.mode);
                if (token !== entry.reqToken) return; // запись сброшена или запрошена заново, пока грузили
                entry.data = data;
                entry.error = null;
                entry.loadedAt = Date.now();
            } catch (e) {
                if (token !== entry.reqToken) return;
                if (!quiet || !entry.data) entry.error = errorText(e); // при тихом обновлении старые данные лучше ошибки
                entry.errorAt = Date.now();
            } finally {
                if (token === entry.reqToken) {
                    entry.loading = false;
                    entry.refreshing = false;
                    const now = getFrameDoc();
                    if (now && getState() === entry) render(now);
                }
            }
        };
    }

    /** Меняет содержимое, сохраняя прокрутку. */
    function paint(block, html) {
        const areas = ['.sth-body', '.sth-ov-list', '.sth-tablewrap'].map((q) => [q, block.querySelector(q)?.scrollTop || 0, block.querySelector(q)?.scrollLeft || 0]);
        block._html = html; block.innerHTML = html;
        areas.forEach(([q, top, left]) => { const el = block.querySelector(q); if (el) { el.scrollTop = top; el.scrollLeft = left; } });
    }

    /** Время данных — в подсказку, мимо html: иначе каждое обновление перерисовывало бы всю панель. */
    function showTime(block, state) {
        const button = block.querySelector('.sth-refresh');
        if (!button) return;
        button.title = !state.loadedAt ? 'Обновить данные'
            : `Обновить. Данные за ${new Date(state.loadedAt).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}${state.errorAt > state.loadedAt ? ', обновить их не удалось' : ''}`;
    }

    const TASK_GROUPS = /technical_support_(second_line|outgoing)/i;

    const TASK_GROUP_TITLES = /исход(?!ящ)|2-?я\s+линия|2\s*лтп/i; // «Исходящие звонки» сюда намеренно не попадают

    const TASK_DONE = /^(completed|complete|done|closed|canceled|cancelled|resolved|finished)$/i;

    // Текст комментария с кликабельными ссылками (экранирование до разметки)
    const linkify = (t) => esc(t).replace(/https?:\/\/(?:&amp;|[^\s<&])*(?:&amp;|[^\s<&.,;:!?)\]»])/g, (u) => `<a href="${u}" target="_blank" rel="noopener">${u}</a>`);

    const groupKind = (t) => {
        const n = t.operatorGroup?.name || '', ti = t.operatorGroup?.title || '';
        if (/outgoing/i.test(n) || /исход(?!ящ)/i.test(ti)) return 'out';
        if (/second_line/i.test(n) || /2-?я\s+линия|2\s*лтп/i.test(ti)) return 'l2';
        return '';
    };

    // Общие стили. slots — вставки площадки; порядок правил важен, поэтому они стоят на своих местах
    const buildCss = (slots) => `
${slots[0]}    #${BLOCK_ID} *{box-sizing:border-box}
    #${BLOCK_ID} .sth-head{display:flex;align-items:center;gap:10px;cursor:pointer;user-select:none}
    #${BLOCK_ID} .sth-title{font-weight:700;font-size:13px;letter-spacing:.2px;display:flex;align-items:center;gap:7px}
    #${BLOCK_ID} .sth-title .sth-i{--ic:#7dd3fc}
    #${BLOCK_ID} .sth-id{font-family:ui-monospace,Consolas,monospace;font-size:12px;color:var(--mut);padding:1px 7px;border-radius:999px;background:rgba(255,255,255,.06)}
    #${BLOCK_ID} .sth-role{font-size:11px;font-weight:700;padding:2px 9px;border-radius:999px;display:inline-flex;align-items:center;gap:5px;border:1px solid}
    #${BLOCK_ID} .sth-role.student{--ic:#86efac;color:#86efac;background:rgba(134,239,172,.1);border-color:rgba(134,239,172,.35)}
    #${BLOCK_ID} .sth-role.parent{--ic:#fbbf24;color:#fbbf24;background:rgba(251,191,36,.1);border-color:rgba(251,191,36,.35)}
    #${BLOCK_ID} .sth-crm{font-size:12px;font-weight:600;color:#7dd3fc;text-decoration:none;padding:1px 9px;border-radius:999px;border:1px solid rgba(125,211,252,.4);background:rgba(125,211,252,.1)}
    #${BLOCK_ID} .sth-crm:hover,#${BLOCK_ID} .sth-lnk:hover b{text-decoration:underline}
    #${BLOCK_ID} .sth-lnk{color:inherit;text-decoration:none}
    #${BLOCK_ID} .sth-lnk b{color:#7dd3fc}
    #${BLOCK_ID} .sth-open{display:inline-flex;align-items:center;gap:4px;margin-left:6px;padding:1px 7px;border-radius:6px;border:1px solid rgba(125,211,252,.55);background:rgba(56,189,248,.12);color:#7dd3fc!important;font-size:11px;font-weight:600;text-decoration:none!important;white-space:nowrap;vertical-align:middle}
    #${BLOCK_ID} .sth-open:hover{background:rgba(56,189,248,.28);color:#e0f2fe!important}
    #${BLOCK_ID} .sth-open .sth-i{--ic:currentColor;width:13.8px;height:13.8px}
    #${BLOCK_ID} .sth-role.corp{--ic:#d8b4fe;color:#d8b4fe;background:rgba(192,132,252,.14);border-color:rgba(192,132,252,.5)}
    #${BLOCK_ID} .sth-role.unknown{--ic:#94a3b8;color:#94a3b8;background:rgba(148,163,184,.1);border-color:rgba(148,163,184,.3)}
    #${BLOCK_ID} .sth-spacer{flex:1}
    #${BLOCK_ID} .sth-btn{display:inline-grid;place-items:center;width:26px;height:26px;border-radius:8px;border:1px solid var(--line);background:rgba(255,255,255,.04);color:var(--mut);cursor:pointer;padding:0}
    #${BLOCK_ID} .sth-btn:hover{background:rgba(255,255,255,.1);color:var(--txt)}
    #${BLOCK_ID} .sth-btn .sth-i{--ic:currentColor;width:16.1px;height:16.1px}
    #${BLOCK_ID} .sth-chev{transition:transform .2s}
    #${BLOCK_ID}.collapsed .sth-chev{transform:rotate(-90deg)}
    #${BLOCK_ID}.collapsed .sth-body{display:none}
${slots[1]}    #${BLOCK_ID} .sth-card{padding:8px 10px;border-radius:10px;background:rgba(255,255,255,.03);border:1px solid var(--line);border-left:3px solid var(--ic,#64748b);min-width:0}
${slots[2]}    #${BLOCK_ID} .sth-card.ok{--ic:#4ade80}
    #${BLOCK_ID} .sth-card.warn{--ic:#fbbf24}
    #${BLOCK_ID} .sth-card.bad{--ic:#f87171}
    #${BLOCK_ID} .sth-card.mute{--ic:#64748b}
    #${BLOCK_ID} .sth-card.km{background:linear-gradient(135deg,#991b1b,#dc2626);border:1px solid #fca5a5;border-left:4px solid #fff;box-shadow:0 0 0 1px rgba(248,113,113,.35),0 4px 18px rgba(220,38,38,.45);animation:sthKmPulse 2.4s ease-in-out infinite}
    #${BLOCK_ID} .sth-card.bad.km .sth-lbl{color:#fee2e2!important}
    #${BLOCK_ID} .sth-card.bad.km .sth-val{color:#fff!important;font-size:14px;font-weight:800;letter-spacing:.2px;text-shadow:0 1px 2px rgba(0,0,0,.35)}
    #${BLOCK_ID} .sth-card.bad.km .sth-sub{color:#fecaca!important}
    #${BLOCK_ID} .sth-apcopy{display:inline-flex;align-items:center;justify-content:center;margin-left:6px;width:24px;height:22px;padding:0;border-radius:6px;border:1px solid rgba(167,139,250,.55);background:rgba(167,139,250,.14);color:#c4b5fd;cursor:pointer;vertical-align:middle}
    #${BLOCK_ID} .sth-apcopy .sth-i{--ic:currentColor;width:13px;height:13px}
    #${BLOCK_ID} .sth-apcopy:hover{background:rgba(167,139,250,.32)}
    #${BLOCK_ID} .sth-apcopy.done{background:rgba(74,222,128,.25);border-color:#4ade80;color:#86efac}
    #${BLOCK_ID} .sth-aphelp{cursor:help}
    #${BLOCK_ID} .sth-pill .sth-i{width:13px;height:13px;margin-right:3px}
${slots[3]}    #${BLOCK_ID} .sth-promoopen{display:inline-flex;align-items:center;gap:4px;margin-left:6px;padding:1px 8px;border-radius:6px;border:1px solid rgba(244,114,182,.6);background:rgba(244,114,182,.14);color:#f9a8d4;font-size:11px;font-weight:600;cursor:pointer;vertical-align:middle;white-space:nowrap}
    #${BLOCK_ID} .sth-promoopen .sth-i{--ic:currentColor;width:12px;height:12px;margin:0}
    #${BLOCK_ID} .sth-promoopen:hover{background:rgba(244,114,182,.32)}
    #${BLOCK_ID} .sth-promoopen.done{background:rgba(74,222,128,.25);border-color:#4ade80;color:#86efac}
${slots[4]}    #${BLOCK_ID} .sth-inst{display:flex;flex-wrap:wrap;align-items:center;gap:4px;margin-top:4px}
    #${BLOCK_ID} .sth-inst .sth-open{margin-left:0}
    #${BLOCK_ID} .sth-stgs{display:inline-flex;flex-wrap:wrap;gap:4px}
    #${BLOCK_ID} .sth-stg{display:inline-flex;align-items:center;gap:3px;padding:1px 7px;border-radius:999px;font-size:11px;font-weight:600;border:1px solid;white-space:nowrap}
    #${BLOCK_ID} .sth-stg .sth-i{width:11px;height:11px;margin:0}
    #${BLOCK_ID} .sth-stg.ok{color:#bbf7d0;background:rgba(34,197,94,.14);border-color:rgba(34,197,94,.45)}
    #${BLOCK_ID} .sth-stg.mute{color:#cbd5e1;background:rgba(148,163,184,.12);border-color:rgba(148,163,184,.4)}
    #${BLOCK_ID} .sth-stg.bad{color:#fecaca;background:rgba(239,68,68,.25);border-color:rgba(252,165,165,.6)}
    #${BLOCK_ID} .sth-stg.warn{color:#fde68a;background:rgba(251,191,36,.16);border-color:rgba(251,191,36,.5)}
    #${BLOCK_ID} .sth-table td.cr{white-space:normal;min-width:230px}
${slots[5]}    @keyframes sthLivePulse{0%,100%{box-shadow:0 0 0 1px rgba(248,113,113,.4),0 4px 14px rgba(220,38,38,.35)}50%{box-shadow:0 0 0 2px rgba(254,202,202,.6),0 4px 24px rgba(239,68,68,.75)}}
    @keyframes sthSoonPulse{0%,100%{box-shadow:0 0 0 1px rgba(251,191,36,.35),0 2px 10px rgba(245,158,11,.22)}50%{box-shadow:0 0 0 2px rgba(253,224,71,.55),0 3px 18px rgba(245,158,11,.55)}}
    #${BLOCK_ID} .sth-card.live{--ic:#fff;background:linear-gradient(135deg,#991b1b,#dc2626);border:1px solid #fca5a5;border-left:4px solid #fff;animation:sthLivePulse 1.8s ease-in-out infinite}
    #${BLOCK_ID} .sth-card.live .sth-lbl,#${BLOCK_ID} .sth-card.live .sth-val{color:#fff!important}
    #${BLOCK_ID} .sth-card.live .sth-val{font-size:14px;font-weight:800;text-shadow:0 1px 2px rgba(0,0,0,.35)}
    #${BLOCK_ID} .sth-card.live .sth-sub,#${BLOCK_ID} .sth-card.live .sth-list li{color:#fee2e2!important}
    #${BLOCK_ID} .sth-card.soonp{background:rgba(251,191,36,.13);border:1px solid rgba(251,191,36,.65);border-left:4px solid #f59e0b;animation:sthSoonPulse 2.4s ease-in-out infinite}
    #${BLOCK_ID} .sth-card.soonp .sth-val{font-weight:800}
    #${BLOCK_ID} .sth-hchip.live{color:#fff;background:linear-gradient(135deg,#b91c1c,#ef4444);border-color:#fecaca;font-weight:800;animation:sthLivePulse 1.8s ease-in-out infinite}
    #${BLOCK_ID} .sth-hchip.soonp{font-weight:800;animation:sthSoonPulse 2.4s ease-in-out infinite}
    #${BLOCK_ID} .sth-list li.ph-done{opacity:.5}
    #${BLOCK_ID} .sth-list li.ph-live{font-weight:800}
    #${BLOCK_ID} .sth-ph{display:inline-block;margin-right:6px;padding:0 6px;border-radius:999px;font-size:10px;font-style:normal;font-weight:800;letter-spacing:.3px;text-transform:uppercase;vertical-align:1px}
    #${BLOCK_ID} .sth-ph.live{color:#991b1b;background:#fff}
    #${BLOCK_ID} .sth-ph.soon{color:#78350f;background:#fcd34d}
    #${BLOCK_ID} .sth-ph.done{color:#94a3b8;background:rgba(148,163,184,.18)}
    #${BLOCK_ID}.light .sth-card.soonp{background:rgba(245,158,11,.16);border-color:rgba(217,119,6,.6);border-left-color:#d97706}
    #${BLOCK_ID}.light .sth-card.live:not(.km):not(.vac){background:linear-gradient(135deg,#991b1b,#dc2626);box-shadow:0 2px 12px rgba(220,38,38,.4)}
    #${BLOCK_ID}.light .sth-card.soonp:not(.km):not(.vac){background:#fffbeb}
    #${BLOCK_ID}.light .sth-hchip.live{color:#b91c1c;background:rgba(220,38,38,.14);border-color:rgba(220,38,38,.65)}
    #${BLOCK_ID}.light .sth-hchip.soonp{color:#92400e}
    #${BLOCK_ID}.light .sth-list li.ph-done{opacity:.55}
    #${BLOCK_ID}.light .sth-ph.done{color:#64748b;background:rgba(100,116,139,.14)}
    #${BLOCK_ID}.light .sth-ph.soon{color:#78350f;background:#fde68a}
    /* --- Уроки сегодня: читаемые строки и бейдж LIVE --- */
    #${BLOCK_ID} .sth-card.live .sth-lbl{display:flex;align-items:center;gap:6px;letter-spacing:.6px}
    #${BLOCK_ID} .sth-card.live .sth-lbl::after{content:'\\25CF  LIVE';margin-left:auto;padding:1px 8px;border-radius:999px;background:#fff;color:#b91c1c;font-size:10px;font-weight:800;letter-spacing:.8px;animation:sthLivePulse 1.8s ease-in-out infinite}
    #${BLOCK_ID} .sth-card.live .sth-val{font-size:15px;line-height:1.25;margin-top:2px}
    #${BLOCK_ID} .sth-card.live .sth-list{gap:5px;margin-top:8px}
    #${BLOCK_ID} .sth-card.live .sth-list li{align-items:center;padding:6px 10px;border-radius:9px;background:rgba(255,255,255,.14);border:1px solid rgba(255,255,255,.24)}
    #${BLOCK_ID} .sth-card.live .sth-list li.ph-live{background:rgba(255,255,255,.24);border-color:rgba(255,255,255,.7)}
    #${BLOCK_ID} .sth-card.live .sth-list li,#${BLOCK_ID} .sth-card.live .sth-list li *{color:#fff!important}
    #${BLOCK_ID} .sth-card.live .sth-list li.ph-done{opacity:.6}
    #${BLOCK_ID} .sth-card.live .sth-list li .sth-lsvc{padding:1px 7px;border-radius:6px;background:rgba(0,0,0,.3);font-size:11.5px}
    #${BLOCK_ID} .sth-card.live .sth-list li .sth-ph.live{color:#b91c1c!important;background:#fff}
    #${BLOCK_ID} .sth-card.live .sth-list li .sth-ph.soon{color:#78350f!important;background:#fcd34d}
    #${BLOCK_ID} .sth-card.live .sth-list li .sth-ph.done{color:#fee2e2!important;background:rgba(0,0,0,.25)}
    #${BLOCK_ID} .sth-card.soonp .sth-list{gap:5px;margin-top:8px}
    #${BLOCK_ID} .sth-card.soonp .sth-list li{align-items:center;padding:5px 10px;border-radius:9px;background:rgba(245,158,11,.14);border:1px solid rgba(245,158,11,.4)}
    #${BLOCK_ID}.light .sth-card.soonp .sth-list li,#${BLOCK_ID}.light .sth-card.soonp .sth-list li *:not(.sth-ph){color:#78350f}
    #${BLOCK_ID} .sth-card.soonp .sth-lsvc{padding:1px 7px;border-radius:6px;background:rgba(0,0,0,.2)}
    #${BLOCK_ID}.light .sth-card.soonp .sth-lsvc{background:rgba(245,158,11,.22)}
    #${BLOCK_ID} .sth-tid{display:inline-block;margin-left:4px;padding:0 6px;border-radius:6px;background:rgba(148,163,184,.2);font-family:ui-monospace,Consolas,monospace;font-size:11px;font-weight:700}
    #${BLOCK_ID} .sth-card.live .sth-tid{background:rgba(0,0,0,.3)}
    #${BLOCK_ID} .sth-key{display:inline-flex;align-items:center;justify-content:center;width:24px;height:22px;padding:0;margin-left:4px;border-radius:6px;border:1px solid rgba(245,179,0,.6);background:rgba(245,179,0,.14);color:#fbbf24;cursor:pointer;vertical-align:middle}
    #${BLOCK_ID} .sth-key .sth-i{--ic:currentColor;width:13px;height:13px}
    #${BLOCK_ID} .sth-key:hover{background:rgba(245,179,0,.32)}
    #${BLOCK_ID} .sth-key.busy{opacity:.55;pointer-events:none}
    #${BLOCK_ID} .sth-key.done{background:rgba(74,222,128,.25);border-color:#4ade80;color:#86efac}
    #${BLOCK_ID} .sth-key.err{background:rgba(248,113,113,.25);border-color:#f87171;color:#fca5a5}
    #${BLOCK_ID}.light .sth-key{color:#b45309;background:rgba(245,158,11,.12);border-color:rgba(217,119,6,.55)}
    #${BLOCK_ID}.light .sth-key.done{color:#15803d;background:rgba(22,163,74,.12);border-color:rgba(22,163,74,.5)}
    #${BLOCK_ID}.light .sth-key.err{color:#b91c1c;background:rgba(220,38,38,.1);border-color:rgba(220,38,38,.5)}
    #${BLOCK_ID} .sth-card.live .sth-key{background:rgba(255,255,255,.2);border-color:#fff;color:#fff!important}
    #${BLOCK_ID} .sth-trow{display:flex;align-items:center;flex-wrap:wrap;gap:4px;margin-top:3px;font-size:12px;font-weight:500}
    #${BLOCK_ID} .sth-trow.ph-done{opacity:.5}
    #${BLOCK_ID} .sth-card.live .sth-trow,#${BLOCK_ID} .sth-card.live .sth-trow *{color:#fff!important}
    #${BLOCK_ID} .sth-key{position:relative;transition:background-color .16s ease,border-color .16s ease,transform .16s ease}
    #${BLOCK_ID} .sth-key:hover{transform:translateY(-1px) rotate(-8deg)}
    #${BLOCK_ID} .sth-key.busy .sth-i{animation:sthKeySpin .9s linear infinite}
    #${BLOCK_ID} .sth-key.done{animation:sthKeyPop .55s cubic-bezier(.3,1.7,.5,1)}
    #${BLOCK_ID} .sth-key.err{animation:sthKeyShake .45s}
    #${BLOCK_ID} .sth-key::after{content:'';position:absolute;inset:-1px;border-radius:7px;border:2px solid currentColor;opacity:0;pointer-events:none}
    #${BLOCK_ID} .sth-key.done::after{animation:sthKeyRing .7s ease-out}
    @keyframes sthKeyRing{0%{opacity:.8;transform:scale(1)}100%{opacity:0;transform:scale(1.9)}}
    @keyframes sthKeySpin{to{transform:rotate(360deg)}}
    @keyframes sthKeyPop{0%{transform:scale(.6) rotate(-25deg)}60%{transform:scale(1.18) rotate(8deg)}100%{transform:none}}
    @keyframes sthKeyShake{0%,100%{transform:none}20%{transform:translateX(-4px)}40%{transform:translateX(4px)}60%{transform:translateX(-3px)}80%{transform:translateX(3px)}}
    #${BLOCK_ID} .sth-cap{display:inline-block;margin-right:6px;padding:0 8px;border-radius:999px;font-size:10px;font-style:normal;font-weight:700;letter-spacing:.4px;text-transform:uppercase;line-height:17px;color:#c4b5fd;background:rgba(167,139,250,.16);border:1px solid rgba(167,139,250,.5);vertical-align:1px}
    #${BLOCK_ID}.light .sth-cap{color:#6d28d9;background:rgba(124,58,237,.1);border-color:rgba(124,58,237,.45)}
    #${BLOCK_ID}.light .sth-card.soonp .sth-list li .sth-cap{color:#6d28d9}
    #${BLOCK_ID} .sth-card.live .sth-cap{background:rgba(255,255,255,.2);border-color:rgba(255,255,255,.65)}
    /* --- Капсула «Преподаватель» и ключик логинера: заметнее и аккуратнее --- */
    #${BLOCK_ID} .sth-cap,#${BLOCK_ID}.light .sth-cap{padding:0 10px;font-size:10.5px;line-height:18px;color:#fff;background:linear-gradient(135deg,#2563eb,#0ea5e9);border:1px solid rgba(255,255,255,.4);box-shadow:0 1px 6px rgba(37,99,235,.5)}
    #${BLOCK_ID} .sth-card.live .sth-cap,#${BLOCK_ID}.light .sth-card.live .sth-cap{background:linear-gradient(135deg,#15803d,#22c55e);border-color:#fff;box-shadow:0 1px 8px rgba(0,0,0,.35)}
    #${BLOCK_ID}.light .sth-card.soonp .sth-list li .sth-cap{color:#fff}
    #${BLOCK_ID} .sth-key,#${BLOCK_ID}.light .sth-key{width:26px;height:26px;margin-left:6px;border:0;border-radius:50%;color:#451a03;background:linear-gradient(135deg,#fde047,#f59e0b);box-shadow:0 2px 8px rgba(245,158,11,.5),inset 0 1px 0 rgba(255,255,255,.55)}
    #${BLOCK_ID} .sth-key .sth-i{width:15px;height:15px}
    #${BLOCK_ID} .sth-key:hover,#${BLOCK_ID}.light .sth-key:hover{background:linear-gradient(135deg,#fef08a,#fbbf24);box-shadow:0 3px 14px rgba(245,158,11,.75),inset 0 1px 0 rgba(255,255,255,.6);transform:scale(1.14) rotate(-14deg)}
    #${BLOCK_ID} .sth-key.done,#${BLOCK_ID}.light .sth-key.done{color:#052e16;background:linear-gradient(135deg,#86efac,#22c55e);box-shadow:0 2px 10px rgba(34,197,94,.6)}
    #${BLOCK_ID} .sth-key.err,#${BLOCK_ID}.light .sth-key.err{color:#fff;background:linear-gradient(135deg,#fb7185,#dc2626);box-shadow:0 2px 10px rgba(220,38,38,.6)}
    #${BLOCK_ID} .sth-key::after{border-radius:50%;inset:-2px}
    #${BLOCK_ID} .sth-card.live .sth-list li .sth-key{color:#451a03!important;background:linear-gradient(135deg,#fde047,#f59e0b)!important;box-shadow:0 0 0 2px rgba(255,255,255,.9),0 2px 10px rgba(0,0,0,.35)!important}
    #${BLOCK_ID} .sth-card.live .sth-list li .sth-key.done{color:#052e16!important;background:linear-gradient(135deg,#86efac,#22c55e)!important}
    #${BLOCK_ID} .sth-card.live .sth-list li .sth-key.err{color:#fff!important;background:linear-gradient(135deg,#fb7185,#991b1b)!important}
    /* Строка урока в две линии: сверху услуга (с многоточием), снизу преподаватель */
    #${BLOCK_ID} .sth-lessons li{flex-direction:column;align-items:stretch;gap:6px}
    #${BLOCK_ID} .sth-lessons li>span:first-child{display:flex;align-items:center;gap:6px;min-width:0;max-width:100%;overflow:hidden;white-space:nowrap}
    #${BLOCK_ID} .sth-lessons li>span:first-child .sth-lsvc{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;word-break:normal}
    #${BLOCK_ID} .sth-lessons li>b{display:flex;align-items:center;flex-wrap:wrap;gap:4px 6px}
    #${BLOCK_ID} .sth-lessons .sth-tid{margin-left:0}
    /* --- Красная карточка: ключик голубой (жёлтый на красном терялся) + строка урока строго в границах --- */
    #${BLOCK_ID} .sth-card.live .sth-key,#${BLOCK_ID} .sth-card.live .sth-list li .sth-key,#${BLOCK_ID} .sth-card.live .sth-trow .sth-key{color:#fff!important;background:linear-gradient(135deg,#38bdf8,#2563eb)!important;box-shadow:0 0 0 2px rgba(255,255,255,.92),0 2px 10px rgba(0,0,0,.4)!important}
    #${BLOCK_ID} .sth-card.live .sth-key.done,#${BLOCK_ID} .sth-card.live .sth-list li .sth-key.done,#${BLOCK_ID} .sth-card.live .sth-trow .sth-key.done{color:#052e16!important;background:linear-gradient(135deg,#86efac,#22c55e)!important}
    #${BLOCK_ID} .sth-card.live .sth-key.err,#${BLOCK_ID} .sth-card.live .sth-list li .sth-key.err,#${BLOCK_ID} .sth-card.live .sth-trow .sth-key.err{color:#fff!important;background:linear-gradient(135deg,#64748b,#0f172a)!important}
    #${BLOCK_ID} .sth-lessons{grid-template-columns:minmax(0,1fr)}
    #${BLOCK_ID} .sth-lessons li,#${BLOCK_ID}.tp .sth-lessons li{display:flex;flex-direction:column;flex-wrap:nowrap;align-items:stretch;justify-content:flex-start;gap:6px;width:100%;min-width:0;max-width:100%;box-sizing:border-box}
    #${BLOCK_ID} .sth-lessons li>b{justify-content:flex-start;min-width:0;text-align:left}
    /* --- Услуга (STK) переносится на новую строку целиком --- */
    #${BLOCK_ID} .sth-lessons li>span:first-child{flex-wrap:wrap;overflow:visible;white-space:normal;row-gap:4px}
    #${BLOCK_ID} .sth-lessons li>span:first-child .sth-lsvc{flex:1 1 100%;overflow:visible;text-overflow:clip;white-space:normal;overflow-wrap:anywhere;word-break:break-all;line-height:1.35}
    /* --- Ссылки CRM / TRM у преподавателя --- */
    #${BLOCK_ID} .sth-ext,#${BLOCK_ID}.light .sth-ext{display:inline-flex;align-items:center;justify-content:center;height:22px;padding:0 9px;border-radius:999px;font-size:10.5px;font-weight:800;letter-spacing:.5px;text-decoration:none;color:#fff;border:1px solid rgba(255,255,255,.4);transition:transform .16s ease,box-shadow .16s ease,filter .16s ease}
    #${BLOCK_ID} .sth-ext.crm{background:linear-gradient(135deg,#7c3aed,#a855f7);box-shadow:0 1px 6px rgba(124,58,237,.5)}
    #${BLOCK_ID} .sth-ext.trm{background:linear-gradient(135deg,#0d9488,#14b8a6);box-shadow:0 1px 6px rgba(13,148,136,.5)}
    #${BLOCK_ID} .sth-ext:hover{transform:translateY(-1px) scale(1.06);filter:brightness(1.12);color:#fff}
    #${BLOCK_ID} .sth-card.live .sth-ext,#${BLOCK_ID} .sth-card.live .sth-list li .sth-ext,#${BLOCK_ID} .sth-card.live .sth-trow .sth-ext{color:#fff!important;border-color:#fff;box-shadow:0 1px 8px rgba(0,0,0,.35)}
    /* --- CRM / TRM: круглые кнопки-иконки, как ключик --- */
    #${BLOCK_ID} .sth-ext,#${BLOCK_ID}.light .sth-ext{width:26px;height:26px;padding:0;border-radius:50%;border:0;box-shadow:0 2px 8px rgba(0,0,0,.28),inset 0 1px 0 rgba(255,255,255,.35)}
    #${BLOCK_ID} .sth-ext .sth-i{--ic:currentColor;width:15px;height:15px}
    #${BLOCK_ID} .sth-ext.crm{box-shadow:0 2px 8px rgba(124,58,237,.55),inset 0 1px 0 rgba(255,255,255,.35)}
    #${BLOCK_ID} .sth-ext.trm{box-shadow:0 2px 8px rgba(13,148,136,.55),inset 0 1px 0 rgba(255,255,255,.35)}
    #${BLOCK_ID} .sth-ext:hover{transform:scale(1.14) rotate(-10deg)}
    #${BLOCK_ID} .sth-card.live .sth-ext,#${BLOCK_ID} .sth-card.live .sth-list li .sth-ext,#${BLOCK_ID} .sth-card.live .sth-trow .sth-ext{border:0;box-shadow:0 0 0 2px rgba(255,255,255,.92),0 2px 10px rgba(0,0,0,.4)}
    @keyframes sthKmPulse{0%,100%{box-shadow:0 0 0 1px rgba(248,113,113,.35),0 4px 14px rgba(220,38,38,.35)}50%{box-shadow:0 0 0 2px rgba(254,202,202,.55),0 4px 22px rgba(239,68,68,.7)}}
    #${BLOCK_ID} .sth-card.vac{background:linear-gradient(135deg,#b45309,#f59e0b);border:1px solid #fde68a;border-left:4px solid #fff;box-shadow:0 0 0 1px rgba(251,191,36,.35),0 4px 18px rgba(245,158,11,.45)}
    #${BLOCK_ID} .sth-card.warn.vac .sth-lbl{color:#fffbeb!important}
    #${BLOCK_ID} .sth-card.warn.vac .sth-val{color:#fff!important;font-size:14px;font-weight:800;text-shadow:0 1px 2px rgba(0,0,0,.4)}
    #${BLOCK_ID} .sth-card.warn.vac .sth-sub{color:#fef3c7!important}
    #${BLOCK_ID} .sth-lbl{display:flex;align-items:center;gap:6px;color:var(--mut);font-size:11px;font-weight:600;text-transform:uppercase;letter-spacing:.5px;margin-bottom:3px}
    #${BLOCK_ID} .sth-lbl .sth-i{--ic:var(--ic)}
    #${BLOCK_ID} .sth-val{font-weight:700;font-size:13px}
    #${BLOCK_ID} .sth-card.ok .sth-val{color:#86efac}
    #${BLOCK_ID} .sth-card.warn .sth-val{color:#fcd34d}
    #${BLOCK_ID} .sth-card.bad .sth-val{color:#fca5a5}
    #${BLOCK_ID} .sth-card.mute .sth-val{color:#94a3b8}
    #${BLOCK_ID} .sth-sub{color:var(--mut);font-size:11.5px;margin-top:2px;font-weight:400}
    #${BLOCK_ID} .sth-more{margin-top:4px}
    #${BLOCK_ID} .sth-more>summary{cursor:pointer;color:#7dd3fc;font-size:11.5px;list-style:none;user-select:none}
    #${BLOCK_ID} .sth-more>summary::-webkit-details-marker{display:none}
    #${BLOCK_ID} .sth-more>summary::before{content:'▸ ';font-size:10px}
    #${BLOCK_ID} .sth-more[open]>summary::before{content:'▾ '}
    #${BLOCK_ID} .sth-list{margin:4px 0 0;padding:0;list-style:none;display:grid;gap:2px}
    #${BLOCK_ID} .sth-list li{display:flex;justify-content:space-between;gap:10px;font-size:12px;font-weight:500}
    #${BLOCK_ID} .sth-list li span:first-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
    #${BLOCK_ID} .sth-list b{font-variant-numeric:tabular-nums}
    #${BLOCK_ID} .sth-list b.neg{color:#fca5a5}
    #${BLOCK_ID} .sth-list b.zero{color:#94a3b8}
    #${BLOCK_ID} .sth-list b.pos{color:#86efac}
    #${BLOCK_ID} .sth-list b.warn{color:#fcd34d}
    #${BLOCK_ID} .sth-tablewrap{overflow-x:auto;margin-top:6px}
    #${BLOCK_ID} .sth-table{width:100%;border-collapse:collapse;font-size:12px}
    #${BLOCK_ID} .sth-table th{text-align:left;font-size:10.5px;font-weight:600;text-transform:uppercase;letter-spacing:.4px;color:var(--mut);padding:2px 8px 6px 0;white-space:nowrap}
    #${BLOCK_ID} .sth-th{display:inline-flex;align-items:center;gap:5px;vertical-align:middle}
    #${BLOCK_ID} .sth-table td .sth-pill,#${BLOCK_ID} .sth-table td .sth-evbtn{vertical-align:middle}
    #${BLOCK_ID} .sth-table td.ev{display:table-cell}
    #${BLOCK_ID} .sth-table td{line-height:1.2}
    #${BLOCK_ID} .sth-table td .sth-pill{display:inline-flex;align-items:center;line-height:1.3;margin:0}
    #${BLOCK_ID} .sth-table td .sth-evbtn{margin:2px 5px 2px 0;line-height:1.3;vertical-align:middle}
    #${BLOCK_ID} .sth-table td.bal{line-height:1.3}
    #${BLOCK_ID} .sth-th .sth-i{--ic:#7dd3fc;width:14.9px;height:14.9px}
    #${BLOCK_ID} .sth-th .c-layers2{--ic:#60a5fa}
    #${BLOCK_ID} .sth-th .c-wallet{--ic:#fbbf24}
    #${BLOCK_ID} .sth-th .c-shield{--ic:#fb7185}
    #${BLOCK_ID} .sth-th .c-teacher{--ic:#c4b5fd}
    #${BLOCK_ID} .sth-th .c-tag{--ic:#f472b6}
    #${BLOCK_ID} .sth-th .c-coins{--ic:#facc15}
    #${BLOCK_ID} .sth-th .c-spark{--ic:#a78bfa}
    #${BLOCK_ID} .sth-th .c-clock{--ic:#38bdf8}
    #${BLOCK_ID} .sth-th .c-doc{--ic:#34d399}
    #${BLOCK_ID} .sth-i{filter:drop-shadow(0 1px 0 rgba(255,255,255,.28)) drop-shadow(0 2px 2px rgba(0,0,0,.65))}
    #${BLOCK_ID} .sth-th .sth-i{stroke-width:2.1;filter:drop-shadow(0 1px 0 rgba(255,255,255,.35)) drop-shadow(0 2px 2px rgba(0,0,0,.7)) drop-shadow(0 0 5px var(--ic))}
    #${BLOCK_ID} .sth-lbl .sth-i,#${BLOCK_ID} .sth-title .sth-i{stroke-width:2;filter:drop-shadow(0 1px 0 rgba(255,255,255,.3)) drop-shadow(0 2px 2px rgba(0,0,0,.65)) drop-shadow(0 0 4px var(--ic))}
    #${BLOCK_ID} .sth-table td{padding:6px 8px 6px 0;border-top:1px solid var(--line);vertical-align:middle;white-space:nowrap}
    #${BLOCK_ID} .sth-table td.svc{white-space:normal;min-width:190px;max-width:340px}
    #${BLOCK_ID} .svc-name{white-space:normal;word-break:break-all}
    #${BLOCK_ID} .sth-tplbox.tpl-hot{border-color:rgba(251,191,36,.55);border-left-color:#fbbf24;background:linear-gradient(135deg,rgba(251,191,36,.12),rgba(251,191,36,.03));box-shadow:0 0 0 1px rgba(251,191,36,.15),0 4px 16px rgba(251,191,36,.08)}
    #${BLOCK_ID} .sth-tplbox.tpl-km{border-color:rgba(248,113,113,.7);border-left-color:#f87171;background:linear-gradient(135deg,rgba(248,113,113,.2),rgba(248,113,113,.05));box-shadow:0 0 0 1px rgba(248,113,113,.25),0 4px 18px rgba(248,113,113,.15)}
    #${BLOCK_ID} .sth-tplbox.tpl-hot>details>summary{color:#fde68a;font-size:12.5px}
    #${BLOCK_ID} .sth-tplbox.tpl-km>details>summary{color:#fecaca;font-size:13px}
    #${BLOCK_ID} .sth-tplbox.tpl-km .sth-tpl-h b{color:#fecaca;font-size:14px}
    #${BLOCK_ID} .sth-tplbox .sth-tpl{background:rgba(0,0,0,.18)}
    #${BLOCK_ID} .sth-body{max-height:62vh;overflow:auto;padding-right:4px}
    #${BLOCK_ID} .sth-float-btn{margin-left:auto;border:1px solid var(--line);background:rgba(125,211,252,.12);color:#bae6fd;border-radius:8px;padding:3px 10px;font-size:12px;cursor:pointer}
    #${BLOCK_ID} .sth-tplbtn{width:auto;padding:0 10px;gap:6px;display:inline-flex;align-items:center;font-size:12px;color:#fde68a;border-color:rgba(251,191,36,.45);background:rgba(251,191,36,.1)}
    #${BLOCK_ID} .sth-ov{position:fixed;inset:0;z-index:2147483000;background:rgba(5,8,15,.6);display:flex;align-items:flex-start;justify-content:center;padding:4vh 16px;backdrop-filter:blur(2px)}
    #${BLOCK_ID} .sth-ov-panel{width:min(860px,100%);max-height:92vh;display:flex;flex-direction:column;background:#262c38;border:1px solid rgba(255,255,255,.14);border-radius:14px;box-shadow:0 20px 60px rgba(0,0,0,.6);padding:12px 14px}
    #${BLOCK_ID} .sth-ov-h{display:flex;align-items:center;gap:10px;margin-bottom:8px}
    #${BLOCK_ID} .sth-ov-h .sth-i{--ic:#fbbf24}
    #${BLOCK_ID} .sth-ov-close{width:28px;height:28px;border-radius:8px;border:1px solid var(--line);background:rgba(255,255,255,.06);color:var(--txt);cursor:pointer}
    #${BLOCK_ID} .sth-ov-list{overflow:auto;flex:1;min-height:0;padding-right:4px}
    #${BLOCK_ID}.collapsed .sth-ov{display:flex}
    #${BLOCK_ID} .sth-tpl-bar{display:flex;align-items:center;gap:10px;margin:8px 0}
    #${BLOCK_ID} .sth-tbrand{display:inline-flex;border:1px solid var(--line);border-radius:8px;overflow:hidden}
    #${BLOCK_ID} .sth-tbrand button{background:rgba(255,255,255,.04);color:var(--mut);border:0;padding:3px 12px;font-size:12px;cursor:pointer}
    #${BLOCK_ID} .sth-tbrand button.on{background:#3b82f6;color:#fff}
    #${BLOCK_ID} .sth-tpl{margin:6px 0;padding:8px 10px;border-radius:10px;background:rgba(255,255,255,.03);border:1px solid var(--line);border-left:3px solid #64748b}
    #${BLOCK_ID} .sth-tpl.bad{border-left-color:#f87171}
    #${BLOCK_ID} .sth-tpl.act{border-left-color:#fbbf24}
    #${BLOCK_ID} .sth-tpl.fact{border-left-color:#60a5fa}
    #${BLOCK_ID} .sth-tpl-h{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
    #${BLOCK_ID} .sth-tpl-h a{color:#7dd3fc;font-size:12px}
    #${BLOCK_ID} .sth-table td.ev{white-space:normal;min-width:180px}
    #${BLOCK_ID} .sth-evbtn{display:inline-block;margin:0 5px 4px 0;padding:3px 10px;border-radius:8px;border:1px solid rgba(251,191,36,.55);background:rgba(251,191,36,.16);color:#fde68a;font-size:12px;font-weight:600;cursor:pointer}
    #${BLOCK_ID} .sth-evbtn:hover{background:rgba(251,191,36,.3)}
    #${BLOCK_ID} .sth-evbtn.done{background:rgba(134,239,172,.25);border-color:rgba(134,239,172,.6);color:#bbf7d0}
    #${BLOCK_ID} .sth-lsvc{color:#e2e8f0;font-family:ui-monospace,Consolas,monospace;font-size:12px}
    #${BLOCK_ID} .sth-task{--g:100,116,139;--g1:#94a3b8;--g2:#64748b;--gt:#0f172a}
    #${BLOCK_ID} .sth-task.out{--g:52,211,153;--g1:#10b981;--g2:#047857;--gt:#ffffff}
    #${BLOCK_ID} .sth-task.l2{--g:56,189,248;--g1:#0ea5e9;--g2:#0369a1;--gt:#ffffff}
    #${BLOCK_ID} li.sth-task{position:relative;list-style:none;margin:8px 0;padding:10px 12px;border-radius:12px;border:1px solid rgba(var(--g),.45);background:linear-gradient(100deg,rgba(var(--g),.16),rgba(18,23,33,.96) 45%),#161b27;box-shadow:0 0 0 1px rgba(var(--g),.35);overflow:hidden}
    #${BLOCK_ID} li.sth-task::before{content:"";position:absolute;left:0;top:0;bottom:0;width:5px;background:linear-gradient(180deg,var(--g1),var(--g2));box-shadow:0 0 12px rgba(var(--g),.7)}
    #${BLOCK_ID} .sth-grp{display:inline-flex;align-items:center;gap:6px;padding:3px 12px 3px 9px;border-radius:999px;font-size:12.5px;font-weight:800;letter-spacing:.3px;text-transform:uppercase;color:var(--gt,#fff);text-shadow:0 1px 2px rgba(0,0,0,.45);background:linear-gradient(135deg,var(--g1,#64748b),var(--g2,#475569));box-shadow:0 2px 10px rgba(var(--g,100,116,139),.45);margin:0 6px 2px 0;vertical-align:middle}
    #${BLOCK_ID} .sth-grp .sth-i{--ic:currentColor;width:16.1px;height:16.1px}
    #${BLOCK_ID} li.sth-task,#${BLOCK_ID} li.sth-task b{color:#f8fafc}
    #${BLOCK_ID} li.sth-task .sth-tmeta,#${BLOCK_ID} li.sth-task .sth-cm-short{color:#dbe4f0 !important;font-size:12.5px}
    #${BLOCK_ID} li.sth-task .sth-cm-toggle{color:#e0f2fe;background:rgba(var(--g),.28);border-color:rgba(var(--g),.6)}
    #${BLOCK_ID} .sth-tmeta{margin-top:3px;color:var(--mut)}
    #${BLOCK_ID} .sth-wait{display:inline-block;padding:1px 9px;border-radius:999px;font-weight:700;font-size:11.5px;color:#fff;background:rgba(239,68,68,.55);border:1px solid rgba(252,165,165,.8)}
    #${BLOCK_ID} .sth-cm-full{display:none;white-space:pre-wrap;word-break:break-word;margin-top:4px;padding:7px 9px;border-radius:8px;background:rgba(0,0,0,.2);color:var(--txt);font-size:12.5px;max-height:320px;overflow:auto}
    #${BLOCK_ID} .sth-cm-full a{color:#7dd3fc}
    #${BLOCK_ID} li.open .sth-cm-full{display:block}
    #${BLOCK_ID} li.open .sth-cm-short{display:none}
    #${BLOCK_ID} .sth-cm-toggle{margin-top:4px;border:1px solid var(--line);background:rgba(125,211,252,.1);color:#bae6fd;border-radius:8px;padding:2px 10px;font-size:12px;cursor:pointer}
    #${BLOCK_ID} .sth-tpl-svcs{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0 2px}
    #${BLOCK_ID} .sth-svc{display:inline-flex;align-items:baseline;gap:6px;padding:3px 9px;border-radius:7px;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.12);border-left:3px solid #64748b;font-size:12.5px;line-height:1.3;max-width:100%}
    #${BLOCK_ID} .sth-svc.ad{border-left-color:#60a5fa}
    #${BLOCK_ID} .sth-svc.kd{border-left-color:#f472b6}
    #${BLOCK_ID} .sth-svc i{font-style:normal;font-family:ui-monospace,Consolas,monospace;font-size:11.5px;color:#94a3b8}
    #${BLOCK_ID} .sth-svc b{font-weight:600;color:#f1f5f9;word-break:break-all}
    #${BLOCK_ID} .sth-tpl-list{max-height:min(60vh,520px);overflow:auto;padding-right:4px}
    #${BLOCK_ID} .sth-tpl-act{margin-left:auto;display:inline-flex;align-items:center;gap:8px}
    #${BLOCK_ID} .sth-tpl-act .sth-copy{margin-top:0}
    #${BLOCK_ID} .sth-tpl-toggle{border:1px solid var(--line);background:rgba(255,255,255,.05);color:var(--mut);border-radius:8px;padding:3px 10px;font-size:12px;cursor:pointer}
    #${BLOCK_ID} .sth-tpl:not(.open) .sth-tpl-body{display:none}
    #${BLOCK_ID} .sth-tpl.open .sth-tpl-toggle{background:rgba(255,255,255,.14);color:var(--txt)}
    #${BLOCK_ID} .sth-tpl-op{color:var(--mut);font-size:12px;margin:4px 0}
    #${BLOCK_ID} .sth-tpl-say{white-space:pre-wrap;background:rgba(0,0,0,.18);border-radius:8px;padding:7px 9px;font-size:12.5px;}
    #${BLOCK_ID} .sth-copy{margin-top:6px;border:1px solid var(--line);background:rgba(125,211,252,.12);color:#bae6fd;border-radius:8px;padding:3px 12px;font-size:12px;cursor:pointer}
    #${BLOCK_ID} .sth-copy.done{background:rgba(134,239,172,.2);color:#bbf7d0}
    #${BLOCK_ID} .sth-fold>summary{cursor:pointer;list-style:none}
    #${BLOCK_ID} .sth-fold>summary::-webkit-details-marker{display:none}
    #${BLOCK_ID} .sth-fold>summary::after{content:'▾';float:right;color:var(--mut)}
    #${BLOCK_ID} .sth-fold[open]>summary::after{content:'▴'}
    #${BLOCK_ID} .svc-name b{color:#cbd5e1}
    #${BLOCK_ID} .svc-tags{margin-top:2px}
    #${BLOCK_ID} .svc-tags .sth-chip{margin:0 4px 0 0}
    #${BLOCK_ID} td.bal{font-weight:700;font-variant-numeric:tabular-nums}
    #${BLOCK_ID} td.bal.neg{color:#fca5a5} #${BLOCK_ID} td.bal.warn{color:#fcd34d} #${BLOCK_ID} td.bal.pos{color:#86efac} #${BLOCK_ID} td.bal.zero{color:#94a3b8}
    #${BLOCK_ID} .sth-pill{display:inline-block;padding:1px 8px;border-radius:999px;font-size:11px;font-weight:600;border:1px solid transparent}
    #${BLOCK_ID} .sth-pill.ok{color:#86efac;background:rgba(74,222,128,.1);border-color:rgba(74,222,128,.28)}
    #${BLOCK_ID} .sth-pill.warn{color:#fcd34d;background:rgba(251,191,36,.1);border-color:rgba(251,191,36,.3)}
    #${BLOCK_ID} .sth-pill.bad{color:#fca5a5;background:rgba(248,113,113,.12);border-color:rgba(248,113,113,.35)}
    #${BLOCK_ID} .sth-pill.mute{color:#94a3b8;background:rgba(148,163,184,.08);border-color:rgba(148,163,184,.2)}
    #${BLOCK_ID} .sth-chip{display:inline-block;margin-left:5px;padding:0 6px;border-radius:999px;font-size:10px;font-weight:700;letter-spacing:.3px;background:rgba(148,163,184,.14);color:#aab6c9;vertical-align:1px}
    #${BLOCK_ID} .sth-chip.brand{background:rgba(125,211,252,.14);color:#7dd3fc}
    #${BLOCK_ID} .sth-chip.corp{background:rgba(192,132,252,.16);color:#d8b4fe}
    #${BLOCK_ID} .sth-chip.bf{background:rgba(250,204,21,.16);color:#fde047}
    #${BLOCK_ID} .sth-i{width:17.2px;height:17.2px;flex:none;fill:none;stroke:var(--ic,currentColor);stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
    #${BLOCK_ID} .sth-load{display:flex;align-items:center;gap:8px;color:var(--mut);padding:8px 0 2px}
    #${BLOCK_ID} .sth-spin{width:16px;height:16px;border-radius:50%;border:2px solid rgba(125,211,252,.25);border-top-color:#7dd3fc;animation:sthSpin .8s linear infinite}
    #${BLOCK_ID} .sth-err{color:#fca5a5;padding:6px 0 0;grid-column:1/-1}
    @keyframes sthSpin{to{transform:rotate(360deg)}}
${slots[6]}    /* ── Светлая тема (включается классом .light на блоке; настройка в «Настройках») ── */
    #${BLOCK_ID}.light{--bg:#f8fafc;--line:rgba(15,23,42,.14);--txt:#1e293b;--mut:#64748b;background:linear-gradient(180deg,#ffffff,#f1f5f9);box-shadow:inset 0 -1px 0 rgba(15,23,42,.06)}
    #${BLOCK_ID}.light .sth-title .sth-i{--ic:#0369a1}
    #${BLOCK_ID}.light .sth-id{background:rgba(15,23,42,.06)}
    #${BLOCK_ID}.light .sth-role.student{--ic:#15803d;color:#15803d;background:rgba(22,163,74,.1);border-color:rgba(22,163,74,.4)}
    #${BLOCK_ID}.light .sth-role.parent{--ic:#b45309;color:#b45309;background:rgba(245,158,11,.12);border-color:rgba(217,119,6,.45)}
    #${BLOCK_ID}.light .sth-role.corp{--ic:#7e22ce;color:#7e22ce;background:rgba(147,51,234,.1);border-color:rgba(147,51,234,.4)}
    #${BLOCK_ID}.light .sth-role.unknown{--ic:#64748b;color:#475569;background:rgba(100,116,139,.1);border-color:rgba(100,116,139,.35)}
    #${BLOCK_ID}.light .sth-crm{color:#0369a1;border-color:rgba(2,132,199,.45);background:rgba(2,132,199,.08)}
    #${BLOCK_ID}.light .sth-lnk b{color:#0369a1}
    #${BLOCK_ID}.light .sth-open{color:#0369a1!important;border-color:rgba(2,132,199,.5);background:rgba(2,132,199,.08)}
    #${BLOCK_ID}.light .sth-open:hover{background:rgba(2,132,199,.2);color:#075985!important}
    #${BLOCK_ID}.light .sth-btn{background:#fff;box-shadow:0 1px 2px rgba(15,23,42,.08)}
    #${BLOCK_ID}.light .sth-btn:hover{background:#e2e8f0;color:#0f172a}
    #${BLOCK_ID}.light .sth-card:not(.km):not(.vac){background:#fff;box-shadow:0 1px 2px rgba(15,23,42,.06)}
    #${BLOCK_ID}.light .sth-card.ok{--ic:#16a34a}
    #${BLOCK_ID}.light .sth-card.warn{--ic:#d97706}
    #${BLOCK_ID}.light .sth-card.bad{--ic:#dc2626}
    #${BLOCK_ID}.light .sth-card.mute{--ic:#94a3b8}
    #${BLOCK_ID}.light .sth-card.ok .sth-val{color:#15803d}
    #${BLOCK_ID}.light .sth-card.warn .sth-val{color:#b45309}
    #${BLOCK_ID}.light .sth-card.bad .sth-val{color:#b91c1c}
    #${BLOCK_ID}.light .sth-card.mute .sth-val{color:#64748b}
    #${BLOCK_ID}.light .sth-card.km,#${BLOCK_ID}.light .sth-card.vac{box-shadow:0 2px 10px rgba(15,23,42,.18)}
    #${BLOCK_ID}.light .sth-more>summary{color:#0369a1}
    #${BLOCK_ID}.light .sth-list b.neg{color:#b91c1c}
    #${BLOCK_ID}.light .sth-list b.zero{color:#64748b}
    #${BLOCK_ID}.light .sth-list b.pos{color:#15803d}
    #${BLOCK_ID}.light .sth-list b.warn{color:#b45309}
    #${BLOCK_ID}.light td.bal.neg{color:#b91c1c}
    #${BLOCK_ID}.light td.bal.warn{color:#b45309}
    #${BLOCK_ID}.light td.bal.pos{color:#15803d}
    #${BLOCK_ID}.light td.bal.zero{color:#64748b}
    #${BLOCK_ID}.light .sth-th .sth-i{--ic:#0369a1}
    #${BLOCK_ID}.light .sth-th .c-layers2{--ic:#2563eb}
    #${BLOCK_ID}.light .sth-th .c-wallet{--ic:#d97706}
    #${BLOCK_ID}.light .sth-th .c-shield{--ic:#e11d48}
    #${BLOCK_ID}.light .sth-th .c-teacher{--ic:#7c3aed}
    #${BLOCK_ID}.light .sth-th .c-tag{--ic:#db2777}
    #${BLOCK_ID}.light .sth-th .c-coins{--ic:#ca8a04}
    #${BLOCK_ID}.light .sth-th .c-spark{--ic:#7c3aed}
    #${BLOCK_ID}.light .sth-th .c-clock{--ic:#0284c7}
    #${BLOCK_ID}.light .sth-th .c-doc{--ic:#059669}
    #${BLOCK_ID}.light .sth-i{filter:drop-shadow(0 1px 1px rgba(15,23,42,.25))}
    #${BLOCK_ID}.light .sth-th .sth-i,#${BLOCK_ID}.light .sth-lbl .sth-i,#${BLOCK_ID}.light .sth-title .sth-i{filter:drop-shadow(0 1px 1px rgba(15,23,42,.3))}
    #${BLOCK_ID}.light .sth-lsvc{color:#334155}
    #${BLOCK_ID}.light .svc-name b{color:#334155}
    #${BLOCK_ID}.light .sth-svc{background:#f1f5f9;border-color:rgba(15,23,42,.14)}
    #${BLOCK_ID}.light .sth-svc i{color:#64748b}
    #${BLOCK_ID}.light .sth-svc b{color:#0f172a}
    #${BLOCK_ID}.light .sth-pill.ok{color:#15803d;background:rgba(22,163,74,.1);border-color:rgba(22,163,74,.35)}
    #${BLOCK_ID}.light .sth-pill.warn{color:#b45309;background:rgba(245,158,11,.12);border-color:rgba(217,119,6,.4)}
    #${BLOCK_ID}.light .sth-pill.bad{color:#b91c1c;background:rgba(220,38,38,.1);border-color:rgba(220,38,38,.4)}
    #${BLOCK_ID}.light .sth-pill.mute{color:#64748b;background:rgba(100,116,139,.1);border-color:rgba(100,116,139,.3)}
    #${BLOCK_ID}.light .sth-chip{background:rgba(100,116,139,.14);color:#475569}
    #${BLOCK_ID}.light .sth-chip.brand{background:rgba(2,132,199,.12);color:#0369a1}
    #${BLOCK_ID}.light .sth-chip.corp{background:rgba(147,51,234,.12);color:#7e22ce}
    #${BLOCK_ID}.light .sth-chip.bf{background:rgba(234,179,8,.2);color:#854d0e}
    #${BLOCK_ID}.light .sth-stg.ok{color:#15803d;background:rgba(22,163,74,.1);border-color:rgba(22,163,74,.4)}
    #${BLOCK_ID}.light .sth-stg.mute{color:#475569;background:rgba(100,116,139,.1);border-color:rgba(100,116,139,.35)}
    #${BLOCK_ID}.light .sth-stg.bad{color:#b91c1c;background:rgba(220,38,38,.12);border-color:rgba(220,38,38,.5)}
    #${BLOCK_ID}.light .sth-stg.warn{color:#92400e;background:rgba(245,158,11,.16);border-color:rgba(217,119,6,.5)}
    #${BLOCK_ID}.light .sth-hchip.bad{color:#b91c1c;background:rgba(220,38,38,.12);border-color:rgba(220,38,38,.5)}
    #${BLOCK_ID}.light .sth-hchip.warn{color:#92400e;background:rgba(245,158,11,.16);border-color:rgba(217,119,6,.5)}
    #${BLOCK_ID}.light .sth-hchip.info{color:#0369a1;background:rgba(2,132,199,.1);border-color:rgba(2,132,199,.45)}
    #${BLOCK_ID}.light .sth-role.cross{--ic:#b45309;color:#92400e;background:linear-gradient(135deg,rgba(245,158,11,.18),rgba(249,115,22,.12));border-color:rgba(217,119,6,.5);box-shadow:none}
${slots[7]}    #${BLOCK_ID} .sth-role.cross{position:relative;overflow:hidden;background-size:200% 200%;animation:sthCrossGlow 2.6s ease-in-out infinite}
    #${BLOCK_ID} .sth-role.cross::after{content:'';position:absolute;top:0;left:-60%;width:40%;height:100%;background:linear-gradient(100deg,transparent,rgba(255,255,255,.45),transparent);transform:skewX(-20deg);animation:sthCrossShine 3.2s ease-in-out infinite;pointer-events:none}
    #${BLOCK_ID} .sth-role.cross .sth-i{animation:sthCrossArrow 1.6s ease-in-out infinite}
    @keyframes sthCrossGlow{0%,100%{box-shadow:0 0 4px rgba(245,158,11,.2);background-position:0% 50%}50%{box-shadow:0 0 12px rgba(249,115,22,.55);background-position:100% 50%}}
    @keyframes sthCrossShine{0%,55%{left:-60%}100%{left:130%}}
    @keyframes sthCrossArrow{0%,100%{transform:translate(0,0)}50%{transform:translate(1.5px,-1.5px)}}
    @media (prefers-reduced-motion:reduce){#${BLOCK_ID} .sth-role.cross,#${BLOCK_ID} .sth-role.cross::after,#${BLOCK_ID} .sth-role.cross .sth-i{animation:none}}
    #${BLOCK_ID}.light .sth-hchip.ok{color:#15803d;background:rgba(22,163,74,.1);border-color:rgba(22,163,74,.4)}
    #${BLOCK_ID}.light .sth-apcopy{color:#6d28d9;border-color:rgba(124,58,237,.5);background:rgba(124,58,237,.08)}
    #${BLOCK_ID}.light .sth-apcopy:hover{background:rgba(124,58,237,.2)}
    #${BLOCK_ID}.light .sth-apcopy.done,#${BLOCK_ID}.light .sth-promoopen.done{background:rgba(22,163,74,.15);border-color:#16a34a;color:#15803d}
    #${BLOCK_ID}.light .sth-promoopen{color:#be185d;border-color:rgba(219,39,119,.5);background:rgba(219,39,119,.08)}
    #${BLOCK_ID}.light .sth-promoopen:hover{background:rgba(219,39,119,.2)}
    #${BLOCK_ID}.light .sth-float-btn,#${BLOCK_ID}.light .sth-copy{color:#0369a1;background:rgba(2,132,199,.08)}
    #${BLOCK_ID}.light .sth-copy.done{background:rgba(22,163,74,.15);color:#15803d}
    #${BLOCK_ID}.light .sth-tplbtn{color:#92400e;border-color:rgba(217,119,6,.5);background:rgba(245,158,11,.14)}
    #${BLOCK_ID}.light .sth-tbrand button{background:#fff}
    #${BLOCK_ID}.light .sth-tbrand button.on{background:#2563eb;color:#fff}
    #${BLOCK_ID}.light .sth-tpl{background:#fff}
    #${BLOCK_ID}.light .sth-tpl-h a{color:#0369a1}
    #${BLOCK_ID}.light .sth-tpl-toggle{background:rgba(15,23,42,.04)}
    #${BLOCK_ID}.light .sth-tpl.open .sth-tpl-toggle{background:rgba(15,23,42,.12);color:var(--txt)}
    #${BLOCK_ID}.light .sth-tpl-say,#${BLOCK_ID}.light .sth-tplbox .sth-tpl{background:rgba(15,23,42,.05)}
    #${BLOCK_ID}.light .sth-tplbox.tpl-hot>details>summary{color:#92400e}
    #${BLOCK_ID}.light .sth-tplbox.tpl-km>details>summary,#${BLOCK_ID}.light .sth-tplbox.tpl-km .sth-tpl-h b{color:#991b1b}
    #${BLOCK_ID}.light .sth-evbtn{color:#92400e;border-color:rgba(217,119,6,.55);background:rgba(245,158,11,.16)}
    #${BLOCK_ID}.light .sth-evbtn:hover{background:rgba(245,158,11,.3)}
    #${BLOCK_ID}.light .sth-evbtn.done{color:#15803d;background:rgba(22,163,74,.15);border-color:rgba(22,163,74,.5)}
    #${BLOCK_ID}.light .sth-err{color:#b91c1c}
    #${BLOCK_ID}.light .sth-spin{border-color:rgba(2,132,199,.25);border-top-color:#0284c7}
    #${BLOCK_ID}.light li.sth-task{background:linear-gradient(100deg,rgba(var(--g),.16),#fff 45%),#fff}
    #${BLOCK_ID}.light li.sth-task,#${BLOCK_ID}.light li.sth-task b{color:#0f172a}
    #${BLOCK_ID}.light li.sth-task .sth-tmeta,#${BLOCK_ID}.light li.sth-task .sth-cm-short{color:#475569 !important}
    #${BLOCK_ID}.light li.sth-task .sth-cm-toggle{color:#0f172a;background:rgba(var(--g),.18)}
    #${BLOCK_ID}.light .sth-cm-full{background:rgba(15,23,42,.05)}
    #${BLOCK_ID}.light .sth-cm-full a{color:#0369a1}
    #${BLOCK_ID}.light .sth-cm-toggle{color:#0369a1;background:rgba(2,132,199,.08)}
    #${BLOCK_ID}.light .sth-ov{background:rgba(15,23,42,.35)}
    #${BLOCK_ID}.light .sth-ov-panel{background:#fff;border-color:rgba(15,23,42,.18);box-shadow:0 20px 60px rgba(15,23,42,.3)}
    #${BLOCK_ID}.light .sth-ov-h .sth-i{--ic:#d97706}
    #${BLOCK_ID}.light .sth-ov-close{background:rgba(15,23,42,.05)}
    `;

    return {
        buildCss,
        MAX_SERVICES, BACKEND, SOURCES, KIDS_MARKERS, kmByNote, esc, roleLabel, P, ico, toNum, personName, isEmpty, 
        NO_TEACHER_RE, typeTitle, getJson, settled, brandOf, categoryOf, vacationInfo, loadService, MISS, lessonSvcId, 
        ts, applyLessons, mskDay, todayLessons, ageOf, KLP_MAX_AGE, ADULT_AGE, promoBtn, fmtMoney, mskToday, stageLate, 
        creditLate, creditDetail, crossChip, CS_BLOCK_RE, CS_SCOPE_RE, inScopeKey, CS_CONTOUR_RE, retryFailed, kmCard, kmPill, kmUnknownChip, paint, showTime, panelClick, makeRefresh, needsRefresh, ERROR_RETRY_MS, crossSellOf, fmtDate, 
        chip, svcHead, details, li, card, DOCS_URL, BF, stripIntro, buildTemplates, fmtLesson, plural, tplGroups, 
        tplCards, g_op, LESSON_TYPES, hhmm, LESSON_LIVE_MIN, LESSON_SHORT_MIN, lessonDurMin, LESSON_SOON_MIN, 
        lessonPhase, minsText, cdText, cdSpan, lessonsLevel, lessonsHeadline, lessonsChip, LESSON_LVL_CLASS, 
        lessonRowInfo, liveNow, keyBtn, teacherLinks, loginLinkFor, TOAST_ICONS, toastSvg, ensureToastStyle, sthToast, 
        TASK_GROUPS, TASK_GROUP_TITLES, TASK_DONE, linkify, groupKind
    };
};
