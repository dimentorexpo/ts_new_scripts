/**
 * Timetable.js — «Расписание преподавателя»: неделя сеткой (МСК), занятия, свободные слоты и постоянные уроки.
 * Перенесено из ChMAF. Данные: timetable.skyeng.ru/api/v3/teacher/search (через bg.js, с cookie оператора).
 */
(function () {
'use strict';

/** Переключатель из кнопок. items: [[значение, подпись]]. */
const seg = (id, items, active) => `<div class="crm-seg" id="${id}" role="group">${items.map(([v, t]) =>
    `<button type="button" data-v="${v}" class="${v === active ? 'is-active' : ''}" aria-pressed="${v === active}">${t}</button>`).join('')}</div>`;
const empty = (text, tone = '') => `<div class="crm-empty${tone === 'bad' ? ' is-error' : ''}">${crmEsc(text)}</div>`;
/** Ответ нужен, только если он на последний запрос. */
function guard() {
    let version = 0;
    return { next() { const my = ++version; return () => my === version; }, cancel() { version++; } };
}

// Статусы занятий timetable: код → [цвет, подпись]. Цвета s-* заданы в styles.css
const LESSON_STATUS = {
    success: ['ok', 'Прошёл'],
    moved: ['moved', 'Перенесён'],
    cancelled: ['cancel', 'Отменён'],
    canceled_by_student: ['cancel', 'Отменён учеником'],
    canceled_not_paid: ['cancel', 'Отменён: нет оплаты'],
    failed_by_student: ['missS', 'Пропущен учеником'],
    failed_by_teacher: ['missT', 'Пропущен преподавателем']
};

const html = `
    ${crmWinHeader({ icon: '📅', title: 'Расписание <span id="inputTeachInfo" class="crm-hint"></span>', tools: crmToolButton('tt-refresh', crmIcon('refresh', 15), 'Обновить'), closeId: 'hideshowtimetable' })}
    <div class="crm-body">
        <div class="crm-row is-wrap">
            <button type="button" class="crm-icon-btn is-boxed" id="tt-prev-week" title="Предыдущая неделя" aria-label="Предыдущая неделя">${crmIcon('back', 15)}</button>
            <button type="button" class="crm-btn" id="tt-this-week" title="Вернуться к текущей неделе"><span id="tt-week"></span></button>
            <button type="button" class="crm-icon-btn is-boxed" id="tt-next-week" title="Следующая неделя" aria-label="Следующая неделя">${crmIcon('next', 15)}</button>
            <input class="crm-input crm-mono" id="tt-teacher-id" inputmode="numeric" placeholder="ID преподавателя" autocomplete="off">
            <input class="crm-input" id="tt-viz-search" placeholder="Имя, ID или группа" autocomplete="off">
            <button type="button" class="crm-btn crm-btn-primary" id="tt-load-btn">Загрузить</button>
        </div>
        <div class="crm-row is-wrap" id="tt-legend"></div>
        <div id="tt-result-table"></div>
        <div id="tt-details" hidden></div>
    </div>`;

const win = createWindowCRM('AF_TimetableUI', 'winTopTimetableUI', 'winLeftTimetableUI', html);
win.style.width = '1050px';
hideWindowOnDoubleClick('AF_TimetableUI');
hideWindowOnClick('AF_TimetableUI', 'hideshowtimetable');

const ttEl = (id) => document.getElementById(id);
const ttArray = (value) => (Array.isArray(value) ? value : []);
const ttGuard = guard();
const ttState = { week: 0, asked: false, tab: 'week', lessons: [], slots: [], regular: [], filter: null, open: null, loadedId: '', loadedAt: 0 };

const TT_DAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
const TT_HOUR = 60 * 60 * 1000;
const TT_MIN_FREE = 25;               // самый короткий урок, мин: меньший остаток слота не показываем
const TT_FRESH = 5 * 60 * 1000;       // старше — при открытии окна обновляем
const ttPad = (n) => String(n).padStart(2, '0');

// ── Время: всё показываем по Москве ─────────────────────────
/** Дата API → «московская» дата, поля которой читаются через getUTC*. */
function ttMsk(value) {
    const ms = value ? new Date(value).getTime() : NaN;
    return Number.isFinite(ms) ? new Date(ms + 3 * TT_HOUR) : null;
}
const ttTime = (value) => { const d = ttMsk(value); return d ? `${ttPad(d.getUTCHours())}:${ttPad(d.getUTCMinutes())}` : '—'; };
const ttDate = (value) => { const d = ttMsk(value); return d ? `${ttPad(d.getUTCDate())}.${ttPad(d.getUTCMonth() + 1)}.${d.getUTCFullYear()}` : '—'; };

/** Регулярные занятия приходят как «T<часы от начала недели>:<минуты>:00» по UTC. */
function ttWeekly(value) {
    const match = String(value ?? '').match(/T(\d+):(\d+):/);
    if (!match) return null;
    const hours = Number(match[1]) + 3;
    return { day: Math.floor(hours / 24) % 7, time: `${ttPad(hours % 24)}:${match[2]}`, min: (hours % (7 * 24)) * 60 + Number(match[2]) };
}

/** Понедельник 00:00 и воскресенье 23:59:59 по Москве. */
function getWeekDates(offset = 0) {
    const today = new Date(Date.now() + 3 * TT_HOUR);
    const monday = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - (today.getUTCDay() + 6) % 7 + offset * 7);
    const api = (ms) => new Date(ms - 3 * TT_HOUR).toISOString().slice(0, 19) + '+00:00';
    return {
        days: TT_DAYS.map((_, i) => new Date(monday + i * 24 * TT_HOUR)),
        apiFrom: api(monday),
        apiTo: api(monday + 7 * 24 * TT_HOUR - 1000)
    };
}

function updateWeekDisplay() {
    const { days } = getWeekDates(ttState.week);
    const fmt = (d) => d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', timeZone: 'UTC' });
    const [a, b] = [days[0], days[6]];
    ttEl('tt-week').textContent = a.getUTCMonth() === b.getUTCMonth() ? `${a.getUTCDate()}–${fmt(b)}` : `${fmt(a)} – ${fmt(b)}`;
}

function ttMessage(text, tone = '') {
    ttEl('tt-legend').replaceChildren();
    ttEl('tt-details').hidden = true;
    ttEl('tt-result-table').innerHTML = empty(text, tone);
}

// ── Запрос ──────────────────────────────────────────────────
async function loadTimetable() {
    const teacherId = ttEl('tt-teacher-id').value.trim();
    if (!/^[1-9]\d{0,14}$/.test(teacherId)) {
        ttGuard.cancel(); // ответ прошлого запроса не должен заменить это сообщение
        ttEl('tt-load-btn').disabled = false;
        ttEl('inputTeachInfo').textContent = '';
        ttMessage('Введите числовой ID преподавателя', 'bad');
        return;
    }

    const dates = getWeekDates(ttState.week);
    const isMine = ttGuard.next();
    const button = ttEl('tt-load-btn');
    ttState.asked = true;
    button.disabled = true;
    if (ttState.loadedId !== teacherId) ttEl('inputTeachInfo').textContent = `· ${teacherId}`;
    ttState.loadedAt = 0;
    ttEl('tt-legend').replaceChildren();
    ttEl('tt-details').hidden = true;
    ttEl('tt-result-table').innerHTML = '<div class="crm-loading"><span class="crm-spinner"></span>Загружаю расписание…</div>';

    try {
        const raw = await crmRequest('https://timetable.skyeng.ru/api/v3/teacher/search', {
                method: 'POST',
                credentials: 'include',
                referrer: 'https://timetable.skyeng.ru/',
                headers: { accept: 'application/json, text/plain, */*', 'content-type': 'application/json; charset=UTF-8' },
                body: JSON.stringify({
                    timetableFrom: dates.apiFrom,
                    timetableTo: dates.apiTo,
                    serviceTypeKey: null,
                    timeRanges: [],
                    expressions: [],
                    teacherIds: [Number(teacherId)],
                    isComplexSearch: false,
                    intensity: null,
                    customFilters: { includeTeachersWhoClosedSpecificSlots: false },
                    page: 1,
                    pageSize: 15,
                    orderByProperty: 'by_rating_small_package'
                })
            });
        if (!isMine()) return; // уже другая неделя или другой преподаватель
        if (/^\s*</.test(raw)) throw new Error('войдите в timetable.skyeng.ru и повторите');
        ttAccept(typeof raw === 'string' ? JSON.parse(raw) : raw, teacherId);
    } catch (error) {
        if (!isMine()) return;
        console.error('[Timetable] Расписание не загрузилось:', error);
        ttMessage(`Не удалось загрузить: ${error.message}`, 'bad');
    } finally {
        if (isMine()) button.disabled = false;
    }
}

function ttStatusOf(item) {
    if (item.isVacation) return ['vac', 'Отпуск'];
    const known = LESSON_STATUS[item.classStatus?.status];
    if (known) return known;
    if (item.removedAt && !item.classStatus) return ['gone', 'Удалён'];

    const now = Date.now();
    const start = new Date(item.startAt).getTime();
    const end = new Date(item.endAt).getTime();
    if (now >= start && now <= end) return ['live', 'Идёт сейчас'];
    if (ttIsSubstitute(item)) return ['sub', 'Замена'];
    if (now > end) return ['none', 'Нет статуса'];
    return ['plan', 'Запланирован'];
}

const ttIsSubstitute = (item) => Boolean(item.isSubstituteTeacher) ||
    ttArray(item.classProperties).some((p) => p?.propertyId === 'is_substitute_teacher');

/** Ответ API → плоские списки, с которыми работает сетка. */
function ttAccept(rawData, teacherId) {
    let data = rawData;
    if (Array.isArray(data)) data = data[0]?.result?.[0] || data[0];
    else if (data?.result) data = data.result[0];
    if (!data || typeof data !== 'object') throw new Error('преподаватель не найден или ответ непонятен');

    const lesson = (item, place, status) => {
        const isGroup = Boolean(item.groupId);
        const person = [item.student?.user?.name, item.student?.user?.surname].filter(Boolean).join(' ');
        return {
            ...place, item, isGroup,
            id: String(item.groupId || item.studentId || item.student?.user?.id || ''),
            name: isGroup ? (item.group?.name || 'Группа') : (person || 'Ученик'),
            tone: status[0], status: status[1]
        };
    };
    // Сервер присылает и занятия за пределами недели — берём только её
    const weekFrom = getWeekDates(ttState.week).days[0].getTime();
    const weekTo = weekFrom + 7 * 24 * TT_HOUR;
    const dated = (item) => {
        const start = ttMsk(item.startAt)?.getTime();
        if (start == null) return null;
        const end = ttMsk(item.endAt)?.getTime() ?? start;
        const range = { from: start / 60000, to: end / 60000, end: ttTime(item.endAt) };
        if (start < weekFrom && end > weekFrom) return { ...range, day: 0, time: '00:00' }; // отпуск, начавшийся раньше
        if (start < weekFrom || start >= weekTo) return null;
        return { ...range, day: (new Date(start).getUTCDay() + 6) % 7, time: ttTime(item.startAt) };
    };
    const weekly = (item) => {
        const start = ttWeekly(item.startAt);
        if (!start) return null;
        const end = ttWeekly(item.endAt);
        const to = end ? end.min + (end.min < start.min ? 7 * 24 * 60 : 0) : start.min;
        return { day: start.day, time: start.time, end: end?.time || '—', from: start.min, to };
    };
    const place = (list, where, make) => ttArray(list).map((item) => { const p = where(item); return p && make(item, p); }).filter(Boolean);
    const slot = (item, p) => ({ ...p, blocked: ttArray(item.types).some((t) => String(t).includes('no_new')), types: ttArray(item.types).join(', ') });

    /* У постоянного урока запись на конкретный день появляется, только когда ему поставили статус
       или перенесли его. Остальные уроки недели строим из постоянного расписания сами. */
    const upcomingRegular = (known) => {
        const thisWeek = known.map((item) => ({ item, at: dated(item) })).filter((x) => x.at);
        const recorded = new Set(thisWeek.map((x) => String(x.item.classRegularId || '')));
        const vacations = thisWeek.filter((x) => x.item.isVacation).map((x) => x.at);
        return ttArray(data.classesRegular).flatMap((item) => {
            const at = weekly(item);
            if (!at || recorded.has(String(item.id))) return [];
            const start = weekFrom - 3 * TT_HOUR + at.from * 60000;
            const end = start + (at.to - at.from) * 60000;
            if (start < Date.parse(item.firstExemplarOn) || start > Date.parse(item.lastExemplarOn)) return []; // ещё не начался или уже закончился
            const mskMinutes = (ms) => (ms + 3 * TT_HOUR) / 60000;
            if (vacations.some((v) => v.from < mskMinutes(end) && v.to > mskMinutes(start))) return [];
            return [{ ...item, id: null, classRegularId: item.id, type: 'regular', startAt: new Date(start).toISOString(), endAt: new Date(end).toISOString() }];
        });
    };

    const all = [...ttArray(data.classes), ...ttArray(data.futureSingleClasses)];
    const seen = new Set();
    const unique = all.filter((i) => i?.id == null || (!seen.has(i.id) && seen.add(i.id))); // одно занятие бывает в обоих списках

    ttState.lessons = place([...unique, ...upcomingRegular(unique)], dated, (i, p) => lesson(i, p, ttStatusOf(i)));
    ttState.slots = place(data.singleSlots, dated, slot);
    ttState.regular = place(data.classesRegular, weekly, (i, p) => lesson(i, p, ['plan', 'Постоянное']));
    ttState.regularSlots = place(data.regularSlots, weekly, slot);
    ttState.filter = null;
    ttState.open = null;
    ttState.loadedId = teacherId;
    ttState.loadedAt = Date.now();

    const name = [data.user?.name, data.user?.surname].filter(Boolean).join(' ');
    ttEl('inputTeachInfo').textContent = `· ${name ? `${name}, ` : ''}${teacherId}`;
    ttDraw();
    if (ttState.week === 0) ttScrollToNow();
}

// ── Отрисовка ───────────────────────────────────────────────
/** Свободные части слота: занятия вырезаем, остаток короче самого короткого урока отбрасываем. */
function ttFreeParts(slot, busy) {
    let parts = [[slot.from, slot.to]];
    for (const l of busy) {
        parts = parts.flatMap(([from, to]) => (l.to <= from || l.from >= to ? [[from, to]] : [[from, l.from], [l.to, to]].filter(([a, b]) => b > a)));
    }
    if (parts.length === 1 && parts[0][0] === slot.from && parts[0][1] === slot.to) return parts; // не занят — показываем любой длины
    return parts.filter(([from, to]) => to - from >= TT_MIN_FREE);
}
const ttClock = (minutes) => { const m = ((minutes % 1440) + 1440) % 1440; return `${ttPad(Math.floor(m / 60))}:${ttPad(m % 60)}`; };

/** Прокручивает сетку к текущему часу и сегодняшнему дню. */
function ttScrollToNow() {
    const scroll = ttEl('tt-result-table').querySelector('.tt-scroll');
    if (!scroll || ttState.tab !== 'week') return;
    const now = ttTime(Date.now() - TT_HOUR); // час назад: видно и урок, который идёт сейчас
    const row = [...scroll.querySelectorAll('.tt-hour')].find((el) => el.textContent >= now);
    const day = scroll.querySelector('.tt-day.now');
    const box = scroll.getBoundingClientRect();
    if (row && now < '23') scroll.scrollTop += row.getBoundingClientRect().top - box.top - (day?.offsetHeight || 0);
    if (day) scroll.scrollLeft += day.getBoundingClientRect().left - box.left - 60;
}

function ttDraw() {
    const weekTab = ttState.tab === 'week';
    const lessons = weekTab ? ttState.lessons : ttState.regular;
    const slots = weekTab ? ttState.slots : ttState.regularSlots;

    // Отменённые и перенесённые занятия время освобождают
    const busy = lessons.filter((l) => !['cancel', 'gone', 'moved'].includes(l.tone));
    const free = slots.map((slot) => {
        const parts = ttFreeParts(slot, busy);
        const whole = parts.length === 1 && parts[0][0] === slot.from && parts[0][1] === slot.to;
        return { ...slot, parts, kind: slot.blocked ? 'no' : whole ? 'open' : 'part' };
    }).filter((s) => s.parts.length);
    const freeCount = (kind) => free.filter((s) => s.kind === kind).length;
    const old = ttEl('tt-result-table').querySelector('.tt-scroll');
    const scrolled = old && [old.scrollTop, old.scrollLeft];

    const counts = new Map();
    for (const l of lessons) counts.set(l.status, { tone: l.tone, n: (counts.get(l.status)?.n || 0) + 1 });
    ttEl('tt-legend').innerHTML =
        seg('tt-tabs', [['week', `Эта неделя · ${ttState.lessons.length}`], ['regular', `Постоянные · ${ttState.regular.length}`]], ttState.tab) +
        (weekTab ? [...counts].sort((a, b) => b[1].n - a[1].n).map(([label, c]) =>
            `<button type="button" class="tt-chip is-button s-${c.tone}" data-status="${crmEsc(label)}" aria-pressed="${ttState.filter === label}" title="Показать только эти занятия">${crmEsc(label)} ${c.n}</button>`).join('') : '') +
        [['open', 'ok', 'Открыто', 'Слот свободен целиком'], ['part', 'bl', 'Частично', `Часть слота занята, свободно от ${TT_MIN_FREE} минут`], ['no', 'wr', 'Без новых', 'Свободно, но не для новых учеников']]
            .map(([kind, tone, label, hint]) => (freeCount(kind) ? `<span class="tt-chip is-${tone}" title="${hint}">${label} ${freeCount(kind)}</span>` : '')).join('');

    const root = ttEl('tt-result-table');
    if (!lessons.length && !free.length) {
        root.innerHTML = empty(weekTab ? 'На этой неделе занятий и открытых слотов нет' : 'Постоянных занятий нет');
        return;
    }

    const cells = new Map();
    const put = (day, time, html) => cells.set(`${day} ${time}`, (cells.get(`${day} ${time}`) || '') + html);
    lessons.forEach((l, i) => put(l.day, l.time,
        `<button type="button" class="tt-les s-${l.tone}" data-i="${i}" title="${crmEsc(`${l.name} · ${l.time}–${l.end}`)}">` +
        `<b>${crmEsc(l.name)}</b><span>${l.isGroup ? 'Группа ' : ''}${crmEsc(l.id || 'без ID')}</span><span>${crmEsc(weekTab ? l.status : `до ${l.end}`)}</span></button>`));
    free.forEach((s) => {
        const whole = s.parts.length === 1 && s.parts[0][0] === s.from && s.parts[0][1] === s.to;
        const label = { open: 'Открыт', part: 'Частично', no: 'Без новых' }[s.kind];
        const when = whole ? `до ${s.end}` : s.parts.map(([from, to]) => `${ttClock(from)}–${ttClock(to)}`).join('<br>');
        put(s.day, s.time, `<div class="tt-free ${s.kind}" title="${crmEsc(`Слот ${s.time}–${s.end}${s.types ? ` · ${s.types}` : ''}`)}">${label}<br>${when}</div>`);
    });

    const times = [...new Set([...lessons, ...free].map((x) => x.time))].sort();
    const { days } = getWeekDates(ttState.week);
    const today = new Date(Date.now() + 3 * TT_HOUR).toISOString().slice(0, 10);
    // В «Постоянных» дат нет — отмечаем сегодняшний день недели
    const isToday = (i) => (weekTab ? days[i] : getWeekDates(0).days[i]).toISOString().slice(0, 10) === today;
    const now = (i) => (isToday(i) ? ' now' : '');
    const head = TT_DAYS.map((d, i) => weekTab
        ? `<div class="tt-day${now(i)}">${d}<small>${days[i].getUTCDate()}.${ttPad(days[i].getUTCMonth() + 1)}</small></div>`
        : `<div class="tt-day${now(i)}">${d}</div>`).join('');
    root.innerHTML = `<div class="tt-scroll"><div class="tt-grid"><div class="tt-day"><small>МСК</small></div>${head}${times.map((time) =>
        `<div class="tt-hour">${time}</div>${TT_DAYS.map((_, day) => `<div class="tt-cell${now(day)}">${cells.get(`${day} ${time}`) || ''}</div>`).join('')}`).join('')}</div></div>`;
    const scroll = root.querySelector('.tt-scroll');
    if (scrolled) [scroll.scrollTop, scroll.scrollLeft] = scrolled;
    ttNowLine();
    ttDim();
    ttShowDetails();
}

/** Линия текущего времени (МСК). Строки разной высоты и идут с пропусками, поэтому место считаем между соседними. */
function ttNowLine() {
    const grid = ttEl('tt-result-table').querySelector('.tt-grid');
    if (!grid) return;
    grid.querySelector('.tt-nowline')?.remove();
    if (ttState.tab === 'week' && ttState.week !== 0) return; // чужая неделя — «сейчас» в ней нет
    const mins = (text) => Number(text.slice(0, 2)) * 60 + Number(text.slice(3, 5));
    const now = mins(ttTime(Date.now()));
    const rows = [...grid.querySelectorAll('.tt-hour')];
    let i = rows.length - 1;
    while (i >= 0 && mins(rows[i].textContent) > now) i--;
    if (i < 0 || !rows[i].offsetHeight) return; // раньше первой строки или окно скрыто
    const row = rows[i], next = rows[i + 1];
    const from = mins(row.textContent);
    const to = next ? mins(next.textContent) : from + 30;
    if (now >= to) return; // позже последней строки
    // Время строки отмечает середина его подписи, а не верхний край: иначе в 10:32 линия выглядит выше «10:30»
    const style = getComputedStyle(row);
    const mark = parseFloat(style.paddingTop) + parseFloat(style.fontSize) * .65;
    const top = row.offsetTop + mark;
    const bottom = next ? next.offsetTop + mark : row.offsetTop + row.offsetHeight;
    const line = document.createElement('div');
    line.className = 'tt-nowline';
    line.style.top = `${top + (bottom - top) * (now - from) / (to - from)}px`;
    grid.appendChild(line);
}
setInterval(ttNowLine, 30000);

/** Поиск и выбранный статус не убирают занятия, а приглушают остальные: сетка не прыгает. */
function ttDim() {
    const query = ttEl('tt-viz-search').value.trim().toLowerCase();
    const list = ttState.tab === 'week' ? ttState.lessons : ttState.regular;
    ttEl('tt-result-table').querySelectorAll('.tt-les').forEach((el) => {
        const l = list[el.dataset.i];
        const text = [l.name, l.id, l.status, l.item.educationServiceId, l.item.serviceTypeKey, l.item.id].join(' ').toLowerCase();
        el.classList.toggle('dim', (query && !text.includes(query)) || (ttState.filter && l.status !== ttState.filter) || false);
        el.classList.toggle('sel', l === ttState.open);
    });
}

function ttShowDetails() {
    const box = ttEl('tt-details');
    const l = ttState.open;
    box.hidden = !l;
    if (!l) return;
    const { item } = l;
    const when = item.classStatus?.createdAt
        ? `${item.classStatus.status === 'moved' ? 'Перенесли' : 'Статус поставлен'} ${ttDate(item.classStatus.createdAt)} в ${ttTime(item.classStatus.createdAt)}`
        : item.removedAt ? `Удалили ${ttDate(item.removedAt)} в ${ttTime(item.removedAt)}` : '';
    const facts = [
        item.serviceTypeKey, item.educationServiceId && !l.isGroup && `услуга ${item.educationServiceId}`,
        item.type === 'single' ? 'разовое' : item.type === 'regular' ? 'регулярное' : item.type,
        ttIsSubstitute(item) && 'замена', item.createdByUserId && `создал ${item.createdByUserId}`,
        item.firstExemplarOn && `с ${ttDate(item.firstExemplarOn)}`
    ].filter(Boolean).join(' · ');
    box.innerHTML = `<div class="tt-card"><div class="crm-row is-wrap">${crmEmojiIcon(l.isGroup ? '👥' : '🎓', 16)}<b>${crmEsc(l.name)}</b>
        <span class="crm-hint">${TT_DAYS[l.day]}, ${l.time}–${l.end}</span><span class="tt-chip s-${l.tone}">${crmEsc(l.status)}</span><span class="crm-grow"></span>
        ${l.id ? `<button type="button" class="crm-btn crm-btn-sm" data-act="copy">${crmIcon('copy', 14)}${crmEsc(l.id)}</button>
        <button type="button" class="crm-btn crm-btn-sm" data-act="open">${crmIcon('external', 14)}${l.isGroup ? 'Состав группы' : 'CRM'}</button>` : ''}</div>
        <span class="crm-hint">${crmEsc(facts)}</span>
        ${item.classStatus?.comment ? `<span>${crmEsc(item.classStatus.comment)}</span>` : ''}
        ${when ? `<span class="crm-hint">${when} (МСК)</span>` : ''}</div>`;
}

// ── События ─────────────────────────────────────────────────
function changeWeek(offset) {
    ttState.week = offset;
    updateWeekDisplay();
    ttGuard.cancel(); // ответ прошлой недели больше не нужен
    ttEl('tt-load-btn').disabled = false;
    if (ttState.asked) loadTimetable();
}
ttEl('tt-prev-week').addEventListener('click', () => changeWeek(ttState.week - 1));
ttEl('tt-next-week').addEventListener('click', () => changeWeek(ttState.week + 1));
ttEl('tt-this-week').addEventListener('click', () => changeWeek(0));
ttEl('tt-load-btn').addEventListener('click', loadTimetable);
ttEl('tt-refresh').addEventListener('click', loadTimetable);
ttEl('tt-teacher-id').addEventListener('input', (event) => {
    const clean = event.target.value.replace(/\D/g, '');
    if (clean !== event.target.value) event.target.value = clean;
});
ttEl('tt-teacher-id').addEventListener('keydown', (event) => { if (event.key === 'Enter') loadTimetable(); });
ttEl('tt-viz-search').addEventListener('input', ttDim);
ttEl('tt-legend').addEventListener('click', (event) => {
    const tab = event.target.closest('[data-v]');
    const chip = event.target.closest('[data-status]');
    if (tab) Object.assign(ttState, { tab: tab.dataset.v, filter: null, open: null });
    else if (chip) ttState.filter = ttState.filter === chip.dataset.status ? null : chip.dataset.status;
    else return;
    ttDraw();
});
ttEl('tt-result-table').addEventListener('click', (event) => {
    const el = event.target.closest('.tt-les');
    if (!el) return;
    const l = (ttState.tab === 'week' ? ttState.lessons : ttState.regular)[el.dataset.i];
    ttState.open = ttState.open === l ? null : l;
    ttDim();
    ttShowDetails();
});
async function copyId(id) {
    if (await crmCopy(id)) crmToast('ID скопирован', 'success', { duration: 1800 });
    else crmToast('Не удалось скопировать ID', 'error');
}
/** «Состав группы» из GrList.js. */
function openGroup(groupId) {
    const box = document.getElementById('AF_GrList');
    if (!box) return;
    crmShowWindow(box);
    ttEl('idgrouptolist').value = groupId;
    ttEl('getidgrouptolist').click();
}
ttEl('tt-details').addEventListener('click', (event) => {
    const act = event.target.closest('[data-act]')?.dataset.act;
    const l = ttState.open;
    if (act === 'copy') copyId(l.id);
    if (act !== 'open') return;
    if (l.isGroup) openGroup(l.id);
    else window.open(`https://crm2.skyeng.ru/persons/${encodeURIComponent(l.id)}`, '_blank', 'noopener');
});

updateWeekDisplay();
const TT_START = 'Введите ID преподавателя. Из открытой карточки преподавателя он подставится сам';
ttMessage(TT_START);

let autoId = '';
/** ID из открытой карточки преподавателя, если поле пустое или там прошлая подстановка. true — значение изменилось. */
function autofillTeacher() {
    const box = ttEl('tt-teacher-id');
    const teacher = [...document.querySelectorAll('h1')].some((h) => h.textContent.trim().toLowerCase() === 'преподаватель') ||
        Boolean(document.querySelector('div[data-qa="is-teacher-badge"]'));
    const id = teacher ? crmPersonIdFromUrl() : '';
    if (!id || (box.value && box.value !== autoId) || box.value === id) return false;
    box.value = autoId = id;
    return true;
}

ttEl('btnTimetableCRM').onclick = () => {
    if (!crmToggleWindow(win)) return;
    updateWeekDisplay();
    ttNowLine(); // пока окно было скрыто, линия не двигалась
    const changed = autofillTeacher();
    const stale = ttState.asked && ttEl('tt-teacher-id').value && Date.now() - ttState.loadedAt > TT_FRESH;
    if (changed || stale) loadTimetable();
};
})();
