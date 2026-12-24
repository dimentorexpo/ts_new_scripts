// ============================================================
// ChMAF — Статус уроков преподавателя за день или период
// ============================================================
(function () {
    'use strict';

    const API = 'https://timetable.skyeng.ru/api/teachers/search';
    const MSK = 'Europe/Moscow';
    let guard = null;
    let lessons = null;   // последняя загрузка: из неё без запроса работают фильтры
    let filter = '';      // выбранный статус: сохраняется при смене дня, сбрасывается с новым преподавателем
    let filterTone = '';
    let shown = [];       // уроки на экране — их и копируем
    let loadedAt = 0;
    let loadedTeacher = '';
    let autoDay = '';     // день, который окно поставило само
    const FRESH = 5 * 60 * 1000;

    const $ = (id) => document.getElementById(`gls-${id}`);
    const dayValue = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const msk = (value, options) => new Date(value).toLocaleString('ru-RU', { timeZone: MSK, ...options });
    const stamp = (value) => (value ? msk(value, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '');

    /** Граница дня по Москве в формате API: «ДД-ММ-ГГГГ чч:мм:сс» по UTC. */
    function apiDate(day, endOfDay) {
        const iso = new Date(`${day}T${endOfDay ? '23:59:59' : '00:00:00'}+03:00`).toISOString();
        return `${iso.slice(8, 10)}-${iso.slice(5, 7)}-${iso.slice(0, 4)} ${iso.slice(11, 19)}`;
    }

    function statusOf(item) {
        const code = item.classStatus?.status;
        if (item.isVacation) return ['vac', 'Отпуск'];
        if (item.removedAt && !code) return ['gone', 'Удалён'];
        if (CX_LESSON_STATUS[code]) return CX_LESSON_STATUS[code];
        if (code) return ['none', code];
        const start = new Date(item.startAt).getTime();
        const end = item.endAt ? new Date(item.endAt).getTime() : start + 50 * 60 * 1000;
        if (Date.now() >= start && Date.now() <= end) return ['live', 'Идёт сейчас'];
        if (isSubstitute(item)) return ['sub', 'Замена'];
        return Date.now() < start ? ['plan', 'Запланирован'] : ['none', 'Нет статуса'];
    }

    const isSubstitute = (item) => Boolean(item.isSubstituteTeacher) ||
        (Array.isArray(item.classProperties) && item.classProperties.some((p) => p?.propertyId === 'is_substitute_teacher'));

    /** Ответ API → уроки. Отказ сервера и форма входа — это ошибка, а не «уроков нет». */
    function parseClasses(raw) {
        const data = cxParse(raw, 'timetable.skyeng.ru');
        const answer = Array.isArray(data) ? data[0] : data;
        cxRefusal(answer);
        if (!Array.isArray(answer?.result)) throw new Error('непонятный ответ сервера');
        return answer.result[0]?.classes || [];
    }

    const message = (text, tone) => { shown = []; $('totals').replaceChildren(); $('content').innerHTML = cxEmpty(text, tone); };
    const START = 'Введите ID преподавателя. Если открыт чат, ID подставится сам';

    function render() {
        if (!lessons) return;
        const student = $('student-id').value.trim();
        const list = lessons.filter((l) => !student || l.id === student || l.groupId === student);
        const counts = new Map();
        for (const l of list) counts.set(l.status, { tone: l.tone, n: (counts.get(l.status)?.n || 0) + 1 });
        if (filter && !counts.has(filter)) counts.set(filter, { tone: filterTone, n: 0 });
        const groups = list.filter((l) => l.groupId).length;
        $('totals').innerHTML = [...counts].sort((a, b) => b[1].n - a[1].n).map(([label, c]) =>
            `<button type="button" class="cx-t cx-tb cx-ls s-${c.tone}" data-status="${chmafEsc(label)}" aria-pressed="${filter === label}">${chmafEsc(label)} ${c.n}</button>`).join('') +
            (groups ? `<span class="cx-t">Групповых ${groups}</span>` : '') +
            `<span class="cx-g"></span><button type="button" class="cx-b s" data-act="copy-list" title="Скопировать показанные уроки: дата, время по Москве, ID и статус — без имён">${cxIcon('copy')}Скопировать список</button>`;

        shown = list.filter((l) => !filter || l.status === filter);
        if (!shown.length) {
            $('totals').querySelector('[data-act]')?.remove();
            $('content').innerHTML = cxEmpty(filter && list.length ? `Уроков со статусом «${filter}» за этот период нет`
                : student ? `Уроков с ID ${student} за этот период нет` : 'Уроков нет');
            return;
        }
        let day = '';
        const many = $('date-from').value !== $('date-to').value;
        $('content').innerHTML = shown.map((l) => {
            const title = msk(l.item.startAt, { weekday: 'long', day: 'numeric', month: 'long' });
            const head = many && title !== day ? `<b style="padding:8px 2px 2px">${title}</b>` : '';
            day = title;
            const s = l.item.classStatus;
            const facts = [
                isSubstitute(l.item) && l.status !== 'Замена' && 'замена',
                l.item.type === 'regular' ? 'регулярный' : l.item.type === 'single' ? 'разовый' : l.item.type,
                s?.createdAt && `отметили ${stamp(s.createdAt)}`, s?.createdByUserId && `кто: ${s.createdByUserId}`,
                l.item.removedAt && `удалили ${stamp(l.item.removedAt)}`
            ].filter(Boolean).join(' · ');
            const id = l.groupId || l.id;
            return `${head}<div class="cx-row" style="align-items:flex-start">
                <b style="font-variant-numeric:tabular-nums">${msk(l.item.startAt, { hour: '2-digit', minute: '2-digit' })}</b>
                ${l.groupId ? cxIcon('users') : cxWho('student')}
                <span class="cx-g"><span>${chmafEsc(l.name)}</span><br><span class="cx-m cx-sm">${chmafEsc(facts)}</span>
                    ${s?.comment ? `<br><span class="cx-sm" style="overflow-wrap:anywhere">${chmafEsc(s.comment)}</span>` : ''}</span>
                <span class="cx-t cx-ls s-${l.tone}">${chmafEsc(l.status)}</span>
                ${id ? `<button type="button" class="cx-sq cx-mini" data-copy="${chmafEsc(id)}" title="Скопировать ID ${chmafEsc(id)}" aria-label="Скопировать ID">${cxIcon('copy')}</button>
                <button type="button" class="cx-sq cx-mini" data-${l.groupId ? 'group' : 'open'}="${chmafEsc(id)}" title="${l.groupId ? 'Состав группы' : 'Открыть в CRM'}" aria-label="Открыть">${cxIcon('open')}</button>` : ''}
            </div>`;
        }).join('');
    }

    function copyList() {
        const day = (value) => value.split('-').reverse().join('.');
        const [from, to] = [day($('date-from').value), day($('date-to').value)];
        const rows = shown.map((l) => `${msk(l.item.startAt, { day: '2-digit', month: '2-digit' })} ${msk(l.item.startAt, { hour: '2-digit', minute: '2-digit' })} — ` +
            `${l.groupId ? `группа ${l.groupId} — ` : l.id ? `ученик ${l.id} — ` : ''}${l.status}`);
        cxCopy([`Преподаватель ${loadedTeacher}, ${from === to ? from : `${from}–${to}`}, время московское`, ...rows].join('\n'), `Скопировано уроков: ${shown.length}`);
    }

    async function load() {
        clearTimeout(datesTimer);
        const teacher = $('teacher-id').value.trim();
        const [from, to] = [$('date-from').value, $('date-to').value];
        const isMine = guard.next();
        lessons = null;
        loadedAt = 0;
        if (!/^\d+$/.test(teacher)) return message('Введите числовой ID преподавателя', 'bad');
        if (!from || !to || from > to) return message('Проверьте даты: начало не может быть позже конца', 'bad');

        $('totals').replaceChildren();
        $('content').innerHTML = chmafSkeletons(5);
        const body = new URLSearchParams({ from: apiDate(from, false), to: apiDate(to, true), offset: '0' });
        body.append('filters[teacherIds][]', teacher);
        body.append('callback', 'getJSONP');
        try {
            const response = await chmafBgOk({
                action: 'getFetchRequest',
                fetchURL: API,
                requestOptions: { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: body.toString(), credentials: 'include' }
            });
            if (!isMine()) return; // уже другой день или преподаватель
            const classes = parseClasses(response.fetchansver);
            if (loadedTeacher !== teacher) filter = '';
            loadedTeacher = teacher;
            loadedAt = Date.now();
            if (!classes.length) return message('Уроков за этот период нет');
            lessons = classes.map((item) => {
                const groupId = item.groupId ? String(item.groupId) : '';
                const id = String(item.studentId || '');
                const person = [item.student?.user?.name, item.student?.user?.surname].filter(Boolean).join(' ');
                const [tone, status] = statusOf(item);
                return { item, id, groupId, tone, status, name: groupId ? `${item.group?.name || 'Группа'} · ${groupId}` : id ? `${person || 'Ученик'} · ${id}` : item.isVacation ? 'Отпуск' : 'Без ученика' };
            }).sort((a, b) => new Date(a.item.startAt) - new Date(b.item.startAt));
            render();
        } catch (error) {
            if (!isMine()) return;
            console.error('[LessonStatus]', error);
            message(`Не удалось загрузить: ${error.message}`, 'bad');
        }
    }

    function shift(days) {
        for (const id of ['date-from', 'date-to']) {
            const d = new Date(`${$(id).value || dayValue(new Date())}T00:00:00`);
            d.setDate(d.getDate() + days);
            $(id).value = dayValue(d);
        }
        if ($('teacher-id').value.trim()) load();
    }
    const today = () => { autoDay = $('date-from').value = $('date-to').value = dayValue(new Date()); };
    function week() {
        const from = new Date();
        from.setDate(from.getDate() - 6);
        $('date-from').value = dayValue(from);
        $('date-to').value = dayValue(new Date());
    }

    let datesTimer = 0;
    /** Дату сменили: вторую подтягиваем, если период вывернулся, и ищем. */
    function onDate(changed, other) {
        clearTimeout(datesTimer);
        if (!(Number($(changed).value.slice(0, 4)) >= 2000)) return; // год ещё печатают
        datesTimer = setTimeout(() => {
            if (!$(other).value || $('date-from').value > $('date-to').value) $(other).value = $(changed).value;
            if ($('teacher-id').value) load();
        }, 600);
    }

    function clear() {
        guard.cancel();
        clearTimeout(datesTimer);
        lessons = null;
        loadedAt = 0;
        filter = '';
        today();
        $('teacher-id').value = $('student-id').value = '';
        message(START);
        $('teacher-id').focus();
    }

    function create() {
        createWindow('AF_LessonStatus', 'winTopLessonStatus', 'winLeftLessonStatus', `
            <div class="cx" style="--w:700px">
                ${cxHead('chart', 'Статус уроков', [['gls-clear', 'clear', 'Очистить']], 'gls-hide')}
                <div class="cx-r">
                    <button type="button" class="cx-sq" id="gls-prev-day" title="День назад" aria-label="День назад">${cxIcon('left')}</button>
                    ${cxField('', 'type="date" id="gls-date-from" aria-label="С"')}<span class="cx-m">–</span>${cxField('', 'type="date" id="gls-date-to" aria-label="По"')}
                    <button type="button" class="cx-sq" id="gls-next-day" title="День вперёд" aria-label="День вперёд">${cxIcon('right')}</button>
                    <button type="button" class="cx-b" id="gls-today">Сегодня</button>
                    <button type="button" class="cx-b" id="gls-week" title="Последние 7 дней вместе с сегодняшним">Неделя</button>
                </div>
                <div class="cx-r">
                    ${cxField('alien', 'id="gls-teacher-id" inputmode="numeric" placeholder="ID преподавателя"')}
                    ${cxField('grad', 'id="gls-student-id" inputmode="numeric" placeholder="ID ученика или группы" title="Фильтр по уже загруженным урокам"')}
                    <button type="button" class="cx-b p" id="gls-search">Найти</button>
                </div>
                <div class="cx-r" id="gls-totals"></div>
                <div class="cx-li cx-scroll" id="gls-content" style="--mh:min(440px, 52vh)"></div>
            </div>`);
        guard = cxGuard();
        hideWindowOnDoubleClick('AF_LessonStatus');
        $('hide').addEventListener('click', toggle);
        $('clear').addEventListener('click', clear);
        $('search').addEventListener('click', load);
        $('prev-day').addEventListener('click', () => shift(-1));
        $('next-day').addEventListener('click', () => shift(1));
        $('today').addEventListener('click', () => { today(); if ($('teacher-id').value.trim()) load(); });
        $('week').addEventListener('click', () => { week(); if ($('teacher-id').value) load(); });
        $('date-from').addEventListener('change', () => onDate('date-from', 'date-to'));
        $('date-to').addEventListener('change', () => onDate('date-to', 'date-from'));
        for (const id of ['teacher-id', 'student-id']) $(id).addEventListener('input', () => { // до фильтра: он читает уже чистое поле
            const clean = $(id).value.replace(/\D/g, '');
            if (clean !== $(id).value) $(id).value = clean;
        });
        $('teacher-id').addEventListener('keydown', (e) => { if (e.key === 'Enter') load(); });
        $('teacher-id').addEventListener('paste', () => requestAnimationFrame(() => { if ($('teacher-id').value.trim()) load(); }));
        $('student-id').addEventListener('input', render);
        $('totals').addEventListener('click', (e) => {
            if (e.target.closest('[data-act="copy-list"]')) { copyList(); return; }
            const status = e.target.closest('[data-status]')?.dataset.status;
            if (!status) return;
            filter = filter === status ? '' : status;
            filterTone = lessons?.find((l) => l.status === status)?.tone || filterTone;
            render();
        });
        $('content').addEventListener('click', (e) => {
            const { copy, open, group } = e.target.closest('button')?.dataset || {};
            if (copy) cxCopy(copy, 'ID скопирован');
            if (open) window.open(`https://crm2.skyeng.ru/persons/${encodeURIComponent(open)}`, '_blank', 'noopener');
            if (group) window.cxOpenGroup?.(group);
        });
        $('teacher-id').addEventListener('cx-cleared', () => {
            guard.cancel();
            lessons = null;
            loadedAt = 0;
            loadedTeacher = '';
            message(START);
        });
        today();
        message(START);
    }

    function toggle() {
        if (!document.getElementById('AF_LessonStatus')) create();
        const open = cxToggle('AF_LessonStatus');
        if (!open) {
            // Настройка «Не очищать LessonInfo» выключена — при закрытии убираем результат
            if (localStorage.getItem('clearlessoninfo') === '0') { guard.cancel(); lessons = null; loadedAt = 0; message(START); }
            return;
        }
        // Окно открыли на следующий день, а дату не трогали — показываем уже новый
        if (autoDay && autoDay !== dayValue(new Date()) && $('date-from').value === autoDay && $('date-to').value === autoDay) today();
        cxAutofill($('teacher-id'), cxChatUser().teacherId);
        const teacher = $('teacher-id').value;
        if (teacher && (teacher !== loadedTeacher || Date.now() - loadedAt > FRESH)) load();
        else $('teacher-id').focus();
    }
    window.getbutLessonInfoButtonPress = toggle;
})();
